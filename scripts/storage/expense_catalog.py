"""Build an immutable candidate catalog from a single verified full-index snapshot."""
import argparse
import json
import re
import tempfile
from decimal import Decimal
from pathlib import Path
import duckdb
from expense_parquet import COLUMNS, NAMES, HASH, check, sha, create_parquet

COVERAGE = "partial_index_snapshot_not_official_complete"
MAX_PARQUET = 40 * 1024 * 1024
MAX_MANIFEST = 16384

def load_manifest(directory, expected):
    data = (directory / "manifest.json").read_bytes()
    check(0 < len(data) <= MAX_MANIFEST, "manifest byte budget")
    m = json.loads(data)
    check(m["schemaVersion"] == 1 and m["source"] == "camara" and m["kind"] == "expense"
          and m["coverage"] == COVERAGE and m["columns"] == dict(COLUMNS)
          and m["format"] == "parquet" and m["compression"] == "zstd", "invalid manifest")
    check(all(m[k] == expected[k] for k in ("year", "month", "rows", "pending", "parquetBytes", "parquetSha256", "objectKey")), "manifest/report mismatch")
    year, month, digest = m["year"], m["month"], m["parquetSha256"]
    check(type(year) is int and 2023 <= year <= 2026 and type(month) is int and 1 <= month <= 12 and HASH.fullmatch(digest), "invalid scope/hash")
    key = f"pilot/v1/camara/expense/year={year}/month={month:02d}/sha256={digest}/expenses.parquet"
    check(m["objectKey"] == key, "invalid object key")
    check(type(m["rows"]) is int and 0 < m["rows"] <= 5000 and type(m["pending"]) is int and 0 <= m["pending"] <= m["rows"], "invalid row count")
    parquet = directory / "expenses.parquet"
    check(parquet.stat().st_size == m["parquetBytes"] and 0 < m["parquetBytes"] <= 5*1024*1024, "invalid object size")
    check(sha(parquet.read_bytes()) == digest, "Parquet hash mismatch")
    return m, data, parquet

def create_catalog(report_path, recovered, output):
    report = json.loads(report_path.read_text())
    check(report["coverage"] == COVERAGE, "invalid coverage")
    months = report["months"]
    check(isinstance(months, list) and 0 < len(months) == report["partitions"] <= 48, "invalid partition count")
    entries, paths, seen = [], [], set()
    for item in months:
        year, month = item["year"], item["month"]
        check(type(year) is int and 2023 <= year <= 2026 and type(month) is int and 1 <= month <= 12, "invalid scope")
        scope = f"{year}-{month:02d}"
        check(scope not in seen, "duplicate competency")
        seen.add(scope)
        m, data, parquet = load_manifest(recovered / scope, item)
        paths.append(str(parquet.resolve()))
        entries.append({
            "year": year, "month": month, "rows": m["rows"], "pending": m["pending"],
            "parquetKey": m["objectKey"], "parquetSha256": m["parquetSha256"], "parquetBytes": m["parquetBytes"],
            "manifestKey": m["objectKey"].rsplit("/", 1)[0] + "/manifest.json",
            "manifestSha256": sha(data), "manifestBytes": len(data),
            "projectionSha256": m["projectionSha256"], "sumPublished": m["sumPublished"], "sumOriginal": m["sumOriginal"],
        })
    check(sum(e["parquetBytes"] for e in entries) == report["parquetBytes"] <= MAX_PARQUET, "batch size mismatch")
    # All input paths are derived from validated scope keys; no user-supplied SQL.
    with duckdb.connect(":memory:", config={"autoinstall_known_extensions":"false","autoload_known_extensions":"false","threads":"1","memory_limit":"128MB"}) as db:
        schema = db.execute("DESCRIBE SELECT * FROM read_parquet(?)", [paths]).fetchall()
        check([(r[0], r[1]) for r in schema] == list(COLUMNS), "schema mismatch")
        actual = db.execute("""SELECT year, month, count(*), count(*) FILTER (WHERE financial_status='pending'),
                              sum(amount), sum(raw_amount)
                              FROM read_parquet(?) GROUP BY year, month ORDER BY year, month""", [paths]).fetchall()
        entries.sort(key=lambda e: (e["year"], e["month"]))
        def decimal_or_none(value):
            return None if value is None else Decimal(value)
        expected = [(e["year"],e["month"],e["rows"],e["pending"],decimal_or_none(e["sumPublished"]),decimal_or_none(e["sumOriginal"])) for e in entries]
        check(actual == expected, "per-month DuckDB totals mismatch")
        rows, unique, pending, published, original = db.execute("""SELECT count(*), count(DISTINCT id),
            count(*) FILTER (WHERE financial_status='pending'), sum(amount), sum(raw_amount)
            FROM read_parquet(?)""", [paths]).fetchone()
        check(rows == unique == report["rows"] <= 50000 and pending == report["pending"], "global count/uniqueness mismatch")
        check(published == decimal_or_none(report["sumPublished"]) and original == decimal_or_none(report["sumOriginal"]), "global financial mismatch")
    catalog = {
        "schemaVersion":1,"dataset":"camara/expense","coverage":COVERAGE,
        "selection":"explicit_full_index_snapshot_one_version_per_competency",
        "columns":dict(COLUMNS),"rows":rows,"pending":pending,"partitions":len(entries),
        "parquetBytes":report["parquetBytes"],"manifestBytes":sum(e["manifestBytes"] for e in entries),
        "sumPublished":None if published is None else str(published),"sumOriginal":None if original is None else str(original),
        "months":entries,
    }
    raw = (json.dumps(catalog,sort_keys=True,separators=(",",":"))+"\n").encode()
    check(len(raw) <= 128*1024, "catalog size exceeded")
    output.write_bytes(raw)
    digest = sha(raw)
    print(f"STORAGE_CATALOG_OK partitions={len(entries)} rows={rows} unique={unique} sha256={digest}")
    return catalog

def self_test():
    row = {
        "id":"a"*64,"owner":"123","category":"Teste","year":2026,"month":4,
        "document_date":"2026-04-01","collected_at":"2026-04-01T00:00:00.000000Z","verified_at":"2026-04-01T00:00:00.000000Z",
        "raw_amount":"-10.25","amount":"10.25","gross":"10.25","withheld":"0.00","financial_status":"verified",
        "evidence_sha256":"b"*64,"evidence_field":"/dados/0","api_url":"https://dadosabertos.camara.leg.br/api/v2/deputados/123/despesas?ano=2026",
        "collector_version":"1.0.0","ceap_archive_sha256":"c"*64,"ceap_csv_sha256":"d"*64,"ceap_csv_record":"2",
    }
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        recovered = root/"recovered"
        recovered.mkdir()
        def build(month, record):
            src = root/f"{month}.json"
            src.write_text(json.dumps({"schemaVersion":1,"source":"camara","kind":"expense","year":2026,"month":month,"rows":[record]}))
            return create_parquet(src,recovered/f"2026-{month:02d}")
        a = build(4,row)
        b = build(5,dict(row,id="e"*64,month=5))
        report = {"coverage":COVERAGE,"months":[a,b],"partitions":2,"rows":2,"pending":0,
                  "parquetBytes":a["parquetBytes"]+b["parquetBytes"],"sumPublished":"20.50","sumOriginal":"-20.50"}
        report_path=root/"report.json"
        report_path.write_text(json.dumps(report))
        out=root/"catalog.json"
        result=create_catalog(report_path,recovered,out)
        check(result["rows"]==2 and result["partitions"]==2,"fixture mismatch")
        original=out.read_bytes()
        create_catalog(report_path,recovered,out)
        check(out.read_bytes()==original,"non-deterministic catalog")
        for invalid in (dict(report,months=[a,a]),dict(report,rows=3),dict(report,sumPublished="20.51")):
            report_path.write_text(json.dumps(invalid))
            try:
                create_catalog(report_path,recovered,out)
            except ValueError:
                continue
            raise ValueError("invalid catalog accepted")
        report_path.write_text(json.dumps(report))
        parquet=recovered/"2026-04"/"expenses.parquet"
        parquet.write_bytes(parquet.read_bytes()+b"x")
        try:
            create_catalog(report_path,recovered,out)
        except ValueError:
            pass
        else:
            raise ValueError("corrupted Parquet accepted")
    print("CATALOG_SELF_TEST_OK")

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--self-test",action="store_true")
    parser.add_argument("--report",type=Path)
    parser.add_argument("--recovered",type=Path)
    parser.add_argument("--output",type=Path)
    args=parser.parse_args()
    if args.self_test:
        self_test()
    else:
        check(args.report is not None and args.recovered is not None and args.output is not None,"paths required")
        create_catalog(args.report,args.recovered,args.output)
