"""Offline pilot: allowlisted fields, exact decimals, byte and row verification."""
import argparse
import datetime
import hashlib
import json
import os
import re
import tempfile
from decimal import Decimal
from pathlib import Path
import duckdb

COLUMNS = (
    ("id", "VARCHAR"), ("owner", "VARCHAR"), ("category", "VARCHAR"),
    ("year", "INTEGER"), ("month", "INTEGER"), ("document_date", "DATE"),
    ("collected_at", "VARCHAR"), ("verified_at", "VARCHAR"),
    ("raw_amount", "DECIMAL(18,2)"), ("amount", "DECIMAL(18,2)"),
    ("gross", "DECIMAL(18,2)"), ("withheld", "DECIMAL(18,2)"),
    ("financial_status", "VARCHAR"), ("evidence_sha256", "VARCHAR"),
    ("evidence_field", "VARCHAR"), ("api_url", "VARCHAR"),
    ("collector_version", "VARCHAR"), ("ceap_archive_sha256", "VARCHAR"),
    ("ceap_csv_sha256", "VARCHAR"), ("ceap_csv_record", "VARCHAR"),
)
NAMES = tuple(name for name, _ in COLUMNS)
HASH = re.compile(r"[0-9a-f]{64}")
MONEY = re.compile(r"-?\d{1,16}(?:\.\d{1,2})?")
MAX_ROWS = 5000
DENSE_DRY_RUN_ROWS = 10000
STAMP = re.compile(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z")


def check(condition, message):
    if not condition:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def money(value):
    if value is None:
        return None
    check(isinstance(value, str) and MONEY.fullmatch(value), "invalid exact money")
    return Decimal(value).quantize(Decimal("0.01"))


def normalize(payload, *, dense_dry_run=False):
    check(set(payload) == {"schemaVersion", "source", "kind", "year", "month", "rows"}, "unexpected envelope")
    year, month = payload["year"], payload["month"]
    check(payload["schemaVersion"] == 1 and payload["source"] == "camara" and payload["kind"] == "expense", "invalid dataset")
    check(type(year) is int and year in (2023, 2024, 2025, 2026) and type(month) is int and 1 <= month <= 12, "invalid scope")
    rows = payload["rows"]
    check(isinstance(rows, list) and 0 < len(rows) <= (DENSE_DRY_RUN_ROWS if dense_dry_run else MAX_ROWS), "row budget exceeded")
    result, ids = [], set()
    for row in rows:
        check(set(row) == set(NAMES), "unexpected projection columns")
        check(row["year"] == year and row["month"] == month, "out-of-scope row")
        check(isinstance(row["id"], str) and HASH.fullmatch(row["id"]) and row["id"] not in ids, "invalid or duplicate record ID")
        ids.add(row["id"])
        check(isinstance(row["owner"], str) and re.fullmatch(r"[0-9]{1,10}", row["owner"]), "invalid representative ID")
        check(isinstance(row["category"], str) and 0 < len(row["category"]) <= 500, "invalid category")
        check(not re.search(r"\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b", row["category"]), "unexpected personal identifier")
        check(isinstance(row["evidence_sha256"], str) and HASH.fullmatch(row["evidence_sha256"]), "invalid evidence hash")
        check(isinstance(row["evidence_field"], str) and re.fullmatch(r"/dados/\d+", row["evidence_field"]), "invalid evidence pointer")
        check(isinstance(row["api_url"], str) and re.fullmatch(
            r"https://dadosabertos\.camara\.leg\.br/api/v2/deputados/[0-9]+/despesas(?:\?[A-Za-z0-9=&%_.-]+)?", row["api_url"]), "invalid official API URL")
        check(row["api_url"].split("?")[0].endswith("/" + row["owner"] + "/despesas"), "API owner mismatch")
        check(isinstance(row["collector_version"], str) and re.fullmatch(r"[A-Za-z0-9._-]{1,64}", row["collector_version"]), "invalid collector version")
        for stamp in ("collected_at", "verified_at"):
            check(isinstance(row[stamp], str) and STAMP.fullmatch(row[stamp]), "invalid UTC timestamp")
        values = dict(row)
        for name in ("raw_amount", "amount", "gross", "withheld"):
            values[name] = money(row[name])
        values["document_date"] = datetime.date.fromisoformat(row["document_date"]) if row["document_date"] is not None else None
        status = row["financial_status"]
        check(status in ("verified", "source_consistent", "pending"), "invalid financial status")
        if status == "pending":
            check(values["amount"] is None, "pending amount must remain null")
        elif status == "source_consistent":
            check(values["raw_amount"] is not None and values["gross"] is not None and values["withheld"] is not None
                  and values["amount"] == values["raw_amount"] == values["gross"] - values["withheld"], "inconsistent financial components")
        else:
            check(values["raw_amount"] is not None and values["amount"] is not None, "missing verified amount")
        for name in ("ceap_archive_sha256", "ceap_csv_sha256"):
            if status == "verified":
                check(isinstance(row[name], str) and HASH.fullmatch(row[name]), "missing CEAP evidence")
            else:
                check(row[name] is None, "unexpected CEAP evidence")
        if status == "verified":
            check(isinstance(row["ceap_csv_record"], str) and re.fullmatch(r"[1-9][0-9]*", row["ceap_csv_record"]), "missing CEAP CSV pointer")
        else:
            check(row["ceap_csv_record"] is None, "unexpected CEAP pointer")
        result.append(tuple(values[name] for name in NAMES))
    return sorted(result, key=lambda row: row[0])


def create_parquet(source, output, *, dense_dry_run=False):
    check(source.stat().st_size <= 16*1024*1024, "JSON budget exceeded")
    raw = source.read_bytes()
    payload = json.loads(raw)
    expected = normalize(payload, dense_dry_run=dense_dry_run)
    output = output.resolve()
    output.mkdir(mode=0o700, exist_ok=False)
    previous = Path.cwd()
    try:
        os.chdir(output)
        with duckdb.connect(":memory:", config={"autoinstall_known_extensions": "false", "autoload_known_extensions": "false", "threads": "1", "memory_limit": "128MB"}) as db:
            db.execute("CREATE TABLE expenses (" + ", ".join(name + " " + typ for name, typ in COLUMNS) + ")")
            db.executemany("INSERT INTO expenses VALUES (" + ",".join("?" for _ in COLUMNS) + ")", expected)
            db.execute("COPY (SELECT * FROM expenses ORDER BY id) TO 'expenses.parquet' (FORMAT PARQUET, COMPRESSION ZSTD)")
            restored = db.execute("SELECT " + ",".join(NAMES) + " FROM read_parquet('expenses.parquet') ORDER BY id").fetchall()
            check(restored == expected, "Parquet row-by-row comparison failed")
            types = db.execute("DESCRIBE SELECT * FROM read_parquet('expenses.parquet')").fetchall()
            check([(r[0], r[1]) for r in types] == list(COLUMNS), "Parquet schema differs")
            count, distinct, pending, total, raw_total = db.execute(
                "SELECT count(*), count(DISTINCT id), count(*) FILTER (WHERE financial_status='pending'), sum(amount), sum(raw_amount) FROM read_parquet('expenses.parquet')"
            ).fetchone()
            check(count == distinct == len(expected), "Parquet count or uniqueness differs")
        parquet = Path("expenses.parquet").read_bytes()
        check(0 < len(parquet) <= 5*1024*1024, "Parquet byte budget exceeded")
        digest = sha(parquet)
        prefix = f"pilot/v1/camara/expense/year={payload['year']}/month={payload['month']:02d}/sha256={digest}"
        manifest = {
            "schemaVersion": 1, "source": "camara", "kind": "expense", "year": payload["year"], "month": payload["month"],
            "coverage": "partial_index_snapshot_not_official_complete", "format": "parquet", "compression": "zstd",
            "columns": dict(COLUMNS), "duckdbVersion": duckdb.__version__,
            "projectionSha256": sha(raw), "projectionBytes": len(raw), "parquetSha256": digest, "parquetBytes": len(parquet),
            "objectKey": prefix + "/expenses.parquet", "rows": count, "pending": pending,
            "sumPublished": None if total is None else str(total), "sumOriginal": None if raw_total is None else str(raw_total),
            "evidence": "references_only_originals_remain_in_postgresql", "identity": "observabr_records_id",
        }
        Path("manifest.json").write_text(json.dumps(manifest, sort_keys=True, separators=(",", ":")) + "\n", encoding="utf-8")
        print(f"PARQUET_EQUIVALENCE_OK rows={count} pending={pending} json_bytes={len(raw)} parquet_bytes={len(parquet)}")
    finally:
        os.chdir(previous)
    return manifest


def self_test():
    row = {
        "id": "a" * 64, "owner": "123", "category": "Categoria teste", "year": 2026, "month": 4,
        "document_date": "2026-04-01", "collected_at": "2026-04-01T00:00:00.000000Z", "verified_at": "2026-04-01T00:00:00.000000Z",
        "raw_amount": "-10.25", "amount": "10.25", "gross": "10.25", "withheld": "0.00", "financial_status": "verified",
        "evidence_sha256": "b" * 64, "evidence_field": "/dados/0", "api_url": "https://dadosabertos.camara.leg.br/api/v2/deputados/123/despesas?ano=2026",
        "collector_version": "1.0.0", "ceap_archive_sha256": "c" * 64, "ceap_csv_sha256": "d" * 64, "ceap_csv_record": "2",
    }
    pending = dict(row, id="e"*64, raw_amount="-9.00", amount=None, financial_status="pending",
                   ceap_archive_sha256=None, ceap_csv_sha256=None, ceap_csv_record=None)
    negative = dict(pending, id="f"*64, raw_amount="-2.50", gross="-2.50", amount="-2.50", financial_status="source_consistent")
    payload = {"schemaVersion": 1, "source": "camara", "kind": "expense", "year": 2026, "month": 4, "rows": [row, pending, negative]}
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        src = root / "input.json"
        src.write_text(json.dumps(payload), encoding="utf-8")
        a = create_parquet(src, root / "a")
        b = create_parquet(src, root / "b")
        check(a == b, "repeated export is not deterministic")
        check(a["rows"] == 3 and a["pending"] == 1 and a["sumPublished"] == "7.75" and a["sumOriginal"] == "-21.75", "fixture totals differ")
        for bad in (dict(payload, rows=[row, row]), dict(payload, rows=[dict(row, amount=10.25)]),
                    dict(payload, rows=[dict(pending, amount="9.00")]), dict(payload, rows=[dict(row, cpf="test")])):
            try:
                normalize(bad)
            except ValueError:
                continue
            raise ValueError("invalid fixture accepted")
        dense = [
            dict((row, pending, negative)[i % 3], id=f"{i:064x}")
            for i in range(DENSE_DRY_RUN_ROWS)
        ]
        src.write_text(json.dumps(dict(payload, rows=dense)), encoding="utf-8")
        try:
            create_parquet(src, root / "default-overflow")
        except ValueError as error:
            check(str(error) == "row budget exceeded", "wrong default limit rejection")
        else:
            raise ValueError("default export accepted the dense fixture")
        scaled = create_parquet(src, root / "dense", dense_dry_run=True)
        check(scaled["rows"] == DENSE_DRY_RUN_ROWS and scaled["pending"] == 3333
              and scaled["sumPublished"] == "25841.00"
              and scaled["sumOriginal"] == "-72503.00", "dense fixture totals differ")
        try:
            normalize(dict(payload, rows=[*dense, row]), dense_dry_run=True)
        except ValueError as error:
            check(str(error) == "row budget exceeded", "wrong dense limit rejection")
        else:
            raise ValueError("dense export accepted overflow")
    print("STORAGE_SELF_TEST_OK")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--dense-dry-run", action="store_true")
    parser.add_argument("--source", type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if args.self_test:
        self_test()
    else:
        check(args.source is not None and args.output is not None, "source/output required")
        create_parquet(args.source, args.output, dense_dry_run=args.dense_dry_run)
