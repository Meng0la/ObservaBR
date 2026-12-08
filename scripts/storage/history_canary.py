"""Build an in-memory history index from explicitly pinned, private pilot objects."""
import json
import os
import sys
import tempfile
from pathlib import Path
import duckdb
import shadow_read as reader
from expense_cache import CONFIG
from expense_parquet import COLUMNS, HASH

def validate(plan):
    if not isinstance(plan, list) or not 1 <= len(plan) <= 5:
        raise ValueError("invalid plan")
    seen = set()
    for p in plan:
        if (not isinstance(p, dict) or set(p) != {"year","month","parquet","manifest"}
            or type(p["year"]) is not int or not 2023 <= p["year"] <= 2026
            or type(p["month"]) is not int or not 1 <= p["month"] <= 12
            or not all(isinstance(p[k],str) and HASH.fullmatch(p[k]) for k in ("parquet","manifest"))
            or (p["year"],p["month"]) in seen):
            raise ValueError("invalid partition")
        seen.add((p["year"],p["month"]))
    return plan

def summarize(root, plan, load):
    counts = 0
    paths = []
    with duckdb.connect(":memory:",config=CONFIG) as db:
        for p in validate(plan):
            year,month,digest = p["year"],p["month"],p["parquet"]
            prefix = f"pilot/v1/camara/expense/year={year}/month={month:02d}/sha256={digest}"
            folder = root / f"{year}-{month:02d}"
            folder.mkdir()
            path = folder / "expenses.parquet"
            manifest = folder / "manifest.json"
            load(prefix+"/manifest.json",p["manifest"],16384,manifest)
            m = json.loads(manifest.read_text())
            if (m["schemaVersion"],m["source"],m["kind"],m["columns"]) != (1,"camara","expense",dict(COLUMNS)):
                raise ValueError("invalid schema")
            if (m["year"],m["month"],m["parquetSha256"],m["objectKey"]) != (year,month,digest,prefix+"/expenses.parquet"):
                raise ValueError("invalid manifest")
            if type(m["parquetBytes"]) is not int or not 0 < m["parquetBytes"] <= 2*1024*1024:
                raise ValueError("invalid size")
            load(prefix+"/expenses.parquet",digest,m["parquetBytes"],path)
            if path.stat().st_size != m["parquetBytes"]:
                raise ValueError("size mismatch")
            total, distinct, pending, valid = db.execute("""select count(*),count(distinct id),
                count(*) filter(where amount is null),
                count(*) filter(where year=? and month=? and owner is not null and
                    case when financial_status='pending' then amount is null
                         when financial_status in ('verified','source_consistent') then amount is not null
                         else false end)
                from read_parquet(?)""",[year,month,str(path)]).fetchone()
            if not 0 < total <= 10000 or not total == distinct == valid == m["rows"] or pending != m["pending"]:
                raise ValueError("partition mismatch")
            counts += total
            paths.append(str(path))
        distinct,=db.execute("select count(distinct id) from read_parquet(?)",[paths]).fetchone()
        if distinct != counts:
            raise ValueError("duplicate records")
        return db.execute("""select owner,printf('%04d-%02d',year,month),cast(sum(amount) as varchar),
          count(*) filter(where amount is null) from read_parquet(?)
          group by owner,year,month order by owner,year,month""",[paths]).fetchall()

def main():
    raw = os.environ.get("R2_HISTORY_PARTITIONS","")
    if not 0 < len(raw) <= 2048:
        raise ValueError("invalid plan size")
    plan = validate(json.loads(raw))
    # Existing transport requires a nonempty digest as part of its config tuple.
    # No catalog is fetched by this canary; each object has its own pinned digest.
    config = reader.configuration(dict(os.environ,R2_CATALOG_SHA256=plan[0]["parquet"]))
    client = reader.reader_client(config)
    try:
        with tempfile.TemporaryDirectory(prefix="observabr-history-") as tmp:
            rows = summarize(Path(tmp),plan,lambda key,digest,limit,dest:
                reader.fetch(config,client,key,digest,limit,dest))
        print(json.dumps(rows,separators=(",",":")))
    finally:
        client.close()

if __name__ == "__main__":
    try:
        main()
    except Exception:
        print("R2_HISTORY_LOAD_FAILED",file=sys.stderr)
        sys.exit(1)
