"""Check existing expense summary and history contracts against one verified snapshot.
Never serve these results or claim institutional coverage. No remote access."""
import argparse
import datetime
import json
import tempfile
from pathlib import Path
import duckdb
from expense_catalog import COVERAGE
from expense_parquet import HASH, check, sha
from hybrid_history import reference_groups
from expense_cache import CONFIG

def iso_millis(value):
    if value is None:
        return None
    parsed=datetime.datetime.fromisoformat(value.replace("Z","+00:00"))
    check(parsed.tzinfo is not None,"timestamp without timezone")
    return parsed.astimezone(datetime.timezone.utc).isoformat(timespec="milliseconds").replace("+00:00","Z")

def validate(catalog_path,root,reference_path):
    check(0<catalog_path.stat().st_size<=128*1024 and 0<reference_path.stat().st_size<=16*1024*1024,"reference budget")
    catalog=json.loads(catalog_path.read_text())
    reference=json.loads(reference_path.read_text())
    check(catalog["schemaVersion"]==1 and catalog["dataset"]=="camara/expense" and catalog["coverage"]==COVERAGE
          and 0<catalog["rows"]<=50000 and 0<len(catalog["months"])==catalog["partitions"]<=48,"catalog scope")
    check(set(reference)=={"schemaVersion","summary","history"} and reference["schemaVersion"]==1,"reference schema")
    paths,seen=[],set()
    for m in catalog["months"]:
        y,mo=m["year"],m["month"]
        check(type(y) is int and 2023<=y<=2026 and type(mo) is int and 1<=mo<=12,"competency")
        key=f"{y}-{mo:02d}"
        check(key not in seen and HASH.fullmatch(m["parquetSha256"]),"duplicate/hash")
        seen.add(key)
        path=root/key/"expenses.parquet"
        check(0<path.stat().st_size==m["parquetBytes"]<=5*1024*1024 and sha(path.read_bytes())==m["parquetSha256"],"Parquet integrity")
        paths.append(str(path))
    with duckdb.connect(":memory:",config=CONFIG) as db:
        n,links,last,first,end=db.execute("""SELECT count(DISTINCT id),count(owner),max(verified_at),
                       min(document_date),max(document_date) FROM read_parquet(?)""",[paths]).fetchone()
        actual={"kind":"expense","n":n,"links":links,"last":iso_millis(last),
                "from":str(first) if first is not None else None,"to":str(end) if end is not None else None}
        check(actual==reference["summary"] and n==catalog["rows"],"SUMMARY_EXPENSE_MISMATCH")
        history=db.execute("""SELECT owner,printf('%04d-%02d',year,month),sum(amount),
                       count(*) FILTER(WHERE amount IS NULL)
                       FROM read_parquet(?) GROUP BY owner,year,month ORDER BY owner,year,month""",[paths]).fetchall()
        check(history==reference_groups(reference["history"]),"HISTORY_REFERENCE_MISMATCH")
    print(f"STORAGE_ROUTE_REFERENCE_OK rows={n} historyGroups={len(history)} summaryExpense=true")
    return n,len(history)

def self_test():
    # Same columns and exact timestamp precision as the real v1 projection.
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp)
        scope=root/"2026-04"
        scope.mkdir()
        path=scope/"expenses.parquet"
        with duckdb.connect(":memory:",config=CONFIG) as db:
            db.execute("""CREATE TABLE t(id VARCHAR,owner VARCHAR,year INTEGER,month INTEGER,amount DECIMAL(18,2),
                         document_date DATE,verified_at VARCHAR)""")
            db.executemany("INSERT INTO t VALUES (?,?,?,?,?,?,?)",[
                ("a"*64,"123",2026,4,"10.25","2026-04-02","2026-04-03T00:00:00.123456Z"),
                ("b"*64,"123",2026,4,None,None,"2026-04-04T00:00:00.987654Z"),
                ("c"*64,"321",2026,4,"-2.00","2026-04-05","2026-04-04T00:00:00.111111Z")])
            db.execute("COPY t TO ? (FORMAT PARQUET)",[str(path)])
        catalog={"schemaVersion":1,"dataset":"camara/expense","coverage":COVERAGE,"rows":3,"partitions":1,
                 "months":[{"year":2026,"month":4,"parquetSha256":sha(path.read_bytes()),"parquetBytes":path.stat().st_size}]}
        ref={"schemaVersion":1,"summary":{"kind":"expense","n":3,"links":3,"last":"2026-04-04T00:00:00.987Z",
                                          "from":"2026-04-02","to":"2026-04-05"},
             "history":[{"owner":"123","month":"2026-04","amount":"10.25","pending":1},
                        {"owner":"321","month":"2026-04","amount":"-2.00","pending":0}]}
        c,r=root/"catalog.json",root/"reference.json"
        c.write_text(json.dumps(catalog))
        r.write_text(json.dumps(ref))
        check(validate(c,root,r)==(3,2),"fixture mismatch")
        for invalid in (dict(ref,summary=dict(ref["summary"],n=2)),dict(ref,history=ref["history"][:-1])):
            r.write_text(json.dumps(invalid))
            try:
                validate(c,root,r)
            except ValueError:
                continue
            raise ValueError("mismatched reference accepted")
    print("STORAGE_ROUTE_REFERENCE_SELF_TEST_OK")

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--catalog",type=Path)
    p.add_argument("--root",type=Path)
    p.add_argument("--reference",type=Path)
    p.add_argument("--self-test",action="store_true")
    a=p.parse_args()
    if a.self_test:
        self_test()
    else:
        check(all((a.catalog,a.root,a.reference)),"missing paths")
        validate(a.catalog,a.root,a.reference)
