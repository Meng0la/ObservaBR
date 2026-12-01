"""Experimental history parity only. PostgreSQL remains the membership authority."""
import argparse
import csv
import json
import os
import re
import resource
import sys
import tempfile
import time
from decimal import Decimal
from pathlib import Path
import duckdb
import shadow_read as reader
from expense_cache import CONFIG, read_cache
from expense_parquet import HASH, MONEY, check

MAX_ROWS=50000
MAX_BYTES=16*1024*1024
GROUP_MONEY=re.compile(r"-?\d{1,24}(?:\.\d{1,2})?")
OWNER=re.compile(r"[0-9]{1,10}")
MONTH=re.compile(r"202[3-6]-(?:0[1-9]|1[0-2])")

def amount(value, pattern=MONEY):
    if value is None:
        return None
    reader.require(isinstance(value,str) and pattern.fullmatch(value),"HYBRID_INVALID_INPUT")
    return Decimal(value)

def hot_rows(rows):
    reader.require(isinstance(rows,list) and len(rows)<=MAX_ROWS,"HYBRID_INVALID_INPUT")
    result,seen=[],set()
    for row in rows:
        reader.require(isinstance(row,dict) and set(row)=={"id","owner","year","month","amount"},"HYBRID_INVALID_INPUT")
        id,owner,year,month=row["id"],row["owner"],row["year"],row["month"]
        reader.require(isinstance(id,str) and HASH.fullmatch(id) and id not in seen,"HYBRID_INVALID_INPUT")
        reader.require(isinstance(owner,str) and OWNER.fullmatch(owner) and type(year) is int and 2023<=year<=2026
                       and type(month) is int and 1<=month<=12,"HYBRID_INVALID_INPUT")
        seen.add(id)
        result.append((id,owner,year,month,amount(row["amount"])))
    return result

def reference_groups(rows):
    reader.require(isinstance(rows,list) and len(rows)<=MAX_ROWS,"HYBRID_INVALID_INPUT")
    result,seen=[],set()
    for row in rows:
        reader.require(isinstance(row,dict) and set(row)=={"owner","month","amount","pending"},"HYBRID_INVALID_INPUT")
        owner,month,pending=row["owner"],row["month"],row["pending"]
        reader.require(isinstance(owner,str) and OWNER.fullmatch(owner) and isinstance(month,str) and MONTH.fullmatch(month)
                       and type(pending) is int and 0<=pending<=MAX_ROWS and (owner,month) not in seen,"HYBRID_INVALID_INPUT")
        seen.add((owner,month))
        result.append((owner,month,amount(row["amount"],GROUP_MONEY),pending))
    return sorted(result,key=lambda r:(r[0],r[1]))

def load_hot(db,hot):
    """One typed bulk scan rather than an INSERT transaction per row."""
    reader.stage("hybrid_bulk_load")
    started=time.perf_counter()
    # All values have already passed strict ID, owner, scope and Decimal validation.
    # Empty CSV amounts are SQL NULL; zero remains 0.00, never an empty string.
    with tempfile.TemporaryDirectory(prefix="observabr-hot-") as tmp:
        path=Path(tmp)/"hot.csv"
        with path.open("x",encoding="utf-8",newline="") as stream:
            csv.writer(stream,lineterminator="\n").writerows(hot)
        reader.require(path.stat().st_size<=MAX_BYTES,"HYBRID_INVALID_INPUT")
        if hot:
            db.execute("""CREATE TABLE hot AS SELECT * FROM read_csv(?,header=false,auto_detect=false,
                delim=',',nullstr='',parallel=false,
                columns={'id':'VARCHAR','owner':'VARCHAR','year':'INTEGER','month':'INTEGER','amount':'DECIMAL(18,2)'})""",
                [str(path)])
        else:
            db.execute("CREATE TABLE hot(id VARCHAR,owner VARCHAR,year INTEGER,month INTEGER,amount DECIMAL(18,2))")
    count,unique=db.execute("SELECT count(*),count(DISTINCT id) FROM hot").fetchone()
    reader.require(count==unique==len(hot),"HYBRID_MEMBERSHIP_MISMATCH")
    return round((time.perf_counter()-started)*1000,2)

def compare(paths,payload,cached_rows):
    reader.stage("hybrid_compare")
    started=time.perf_counter()
    reader.require(isinstance(payload,dict) and set(payload)=={"rows","reference"},"HYBRID_INVALID_INPUT")
    hot=hot_rows(payload["rows"])
    expected=reference_groups(payload["reference"])
    with duckdb.connect(":memory:",config=CONFIG) as db:
        bulk_load_ms=load_hot(db,hot)
        reader.stage("hybrid_merge")
        db.execute("CREATE TABLE cold AS SELECT id,owner,year,month,amount FROM read_parquet(?)",[paths])
        count,unique=db.execute("SELECT count(*),count(DISTINCT id) FROM cold").fetchone()
        reader.require(count==unique==cached_rows and count<=MAX_ROWS,"HYBRID_MEMBERSHIP_MISMATCH")
        db.execute("""CREATE TABLE matched AS SELECT h.id,h.owner,h.year,h.month,h.amount,
                     CASE WHEN c.id IS NULL THEN 'new'
                          WHEN h.owner IS NOT DISTINCT FROM c.owner AND h.year IS NOT DISTINCT FROM c.year
                           AND h.month IS NOT DISTINCT FROM c.month AND h.amount IS NOT DISTINCT FROM c.amount THEN 'unchanged'
                          ELSE 'updated' END AS state
                     FROM hot h LEFT JOIN cold c ON h.id=c.id""")
        counts=dict(db.execute("SELECT state,count(*) FROM matched GROUP BY state").fetchall())
        unchanged,updated,new=counts.get("unchanged",0),counts.get("updated",0),counts.get("new",0)
        cache_only=db.execute("SELECT count(*) FROM cold c ANTI JOIN hot h ON c.id=h.id").fetchone()[0]
        # No archive authority yet: suppress cache-only IDs, not assume they are deleted.
        db.execute("""CREATE VIEW merged AS
                      SELECT c.id,c.owner,c.year,c.month,c.amount FROM cold c JOIN matched h ON h.id=c.id WHERE h.state='unchanged'
                      UNION ALL SELECT id,owner,year,month,amount FROM matched WHERE state<>'unchanged'""")
        merged,distinct=db.execute("SELECT count(*),count(DISTINCT id) FROM merged").fetchone()
        reader.require(merged==distinct==len(hot) and unchanged+updated+cache_only==count
                       and unchanged+updated+new==len(hot),"HYBRID_MEMBERSHIP_MISMATCH")
        prepare_ms=round((time.perf_counter()-started)*1000,2)
        reader.stage("hybrid_group")
        started=time.perf_counter()
        actual=db.execute("""SELECT owner,printf('%04d-%02d',year,month) AS competency,sum(amount),
                           count(*) FILTER(WHERE amount IS NULL)
                           FROM merged GROUP BY owner,year,month ORDER BY owner,year,month""").fetchall()
        query_ms=round((time.perf_counter()-started)*1000,2)
        reader.require(actual==expected,"HYBRID_HISTORY_MISMATCH")
    return {"currentRows":len(hot),"cachedRows":count,"unchanged":unchanged,"updated":updated,"newRows":new,
            "cacheOnly":cache_only,"mergedRows":merged,"uniqueRows":distinct,"historyGroups":len(actual),
            "prepareMs":prepare_ms,"bulkLoadMs":bulk_load_ms,"queryMs":query_ms,"pythonPeakRssKiB":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss}

def self_test():
    def row(id,owner,month,amount):
        return {"id":id*64,"owner":owner,"year":2026,"month":month,"amount":amount}
    def group(owner,month,amount,pending):
        return {"owner":owner,"month":f"2026-{month:02d}","amount":amount,"pending":pending}
    cold=[row("a","123",4,"10.25"),row("b","123",4,"-3.50"),row("c","123",4,None),
          row("d","123",4,"4.00"),row("e","321",5,"0.00"),row("f","123",4,"2.00")]
    hot=[cold[0],row("b","123",4,"-7.00"),row("c","123",4,"0.00"),row("e","321",5,None),
         row("f","321",6,"2.00"),row("9","123",4,None)]
    ref=[group("123",4,"3.25",1),group("321",5,None,1),group("321",6,"2.00",0)]
    with tempfile.TemporaryDirectory() as tmp:
        path=str(Path(tmp)/"cold.parquet")
        with duckdb.connect(":memory:",config=CONFIG) as db:
            db.execute("CREATE TABLE cold(id VARCHAR,owner VARCHAR,year INTEGER,month INTEGER,amount DECIMAL(18,2))")
            db.executemany("INSERT INTO cold VALUES (?,?,?,?,?)",hot_rows(cold))
            db.execute("COPY cold TO ? (FORMAT PARQUET)",[path])
        result=compare([path],{"rows":hot,"reference":ref},len(cold))
        check((result["unchanged"],result["updated"],result["newRows"],result["cacheOnly"],result["mergedRows"])==(1,4,1,1,6),"fixture counts differ")
        for invalid,code in [({"rows":hot+[hot[0]],"reference":ref},"HYBRID_INVALID_INPUT"),
                             ({"rows":hot,"reference":ref[:-1]},"HYBRID_HISTORY_MISMATCH"),
                             ({"rows":[dict(hot[0],amount="0.001")],"reference":[]},"HYBRID_INVALID_INPUT")]:
            try:
                compare([path],invalid,len(cold))
            except reader.ShadowFailure as e:
                check(e.code==code,"wrong hybrid diagnostic")
            else:
                raise ValueError("invalid hybrid accepted")
        check(compare([path],{"rows":[],"reference":[]},len(cold))["cacheOnly"]==len(cold),"cache-only leak")
        # Exercise the same bulk path at the maximum admitted snapshot size.
        # Reuse small cold fixture; the remaining IDs are new rows with an exact sum.
        extra=MAX_ROWS-len(hot)
        large=hot+[{"id":f"{i+100:064x}","owner":"555","year":2026,"month":7,"amount":"1.00"}
                   for i in range(extra)]
        large_ref=ref+[group("555",7,f"{extra}.00",0)]
        started=time.perf_counter()
        scaled=compare([path],{"rows":large,"reference":large_ref},len(cold))
        elapsed=round((time.perf_counter()-started)*1000)
        check(scaled["uniqueRows"]==MAX_ROWS and scaled["newRows"]==extra+1,"scale fixture membership")
        check(elapsed<60000,"scale fixture exceeded 60 s budget")
        print(f"R2_HYBRID_SCALE_OK rows={MAX_ROWS} elapsedMs={elapsed} bulkLoadMs={scaled['bulkLoadMs']}")
    print("R2_HYBRID_HISTORY_SELF_TEST_OK")

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--root",type=Path)
    p.add_argument("--snapshot",type=Path)
    p.add_argument("--self-test",action="store_true")
    a=p.parse_args()
    if a.self_test:
        self_test()
    else:
        try:
            reader.stage("hybrid_snapshot")
            digest=os.environ.get("R2_CATALOG_SHA256","")
            reader.require(HASH.fullmatch(digest) and a.root is not None and a.snapshot is not None,"HYBRID_INVALID_INPUT")
            reader.require(0<a.snapshot.stat().st_size<=MAX_BYTES,"HYBRID_INVALID_INPUT")
            catalog,paths,_=read_cache(a.root/digest,digest)
            metrics=compare(paths,json.loads(a.snapshot.read_text()),catalog["rows"])
            metrics["catalogSha256"]=digest
            print("R2_HYBRID_HISTORY_OK "+json.dumps(metrics,separators=(",",":")))
        except Exception as e:
            code=e.code if isinstance(e,reader.ShadowFailure) else "STAGE_FAILED"
            print("R2_SHADOW_FAILURE "+reader.STAGE+" "+code,file=sys.stderr)
            sys.exit(1)
