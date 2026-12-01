"""Validate every partition before any remote publication."""
import argparse
import json
import re
from decimal import Decimal
from pathlib import Path
from expense_parquet import create_parquet, check

def convert(root, output):
    root, output = root.resolve(), output.resolve()
    plan = json.loads((root / "plan.json").read_text())
    check(isinstance(plan, list) and 0 < len(plan) <= 48, "invalid plan")
    output.mkdir(mode=0o700, exist_ok=False)
    manifests = []
    seen = set()
    for p in plan:
        key = p["key"]
        check(re.fullmatch(r"202[3-6]-(0[1-9]|1[0-2])", key) and key not in seen, "invalid partition key")
        check(key == f"{p['year']}-{p['month']:02d}", "scope mismatch")
        seen.add(key)
        m = create_parquet(root / (key + ".json"), output / key)
        check((m["year"], m["month"], m["rows"]) == (p["year"], p["month"], p["rows"]), "partition mismatch")
        manifests.append(m)
    rows = sum(m["rows"] for m in manifests)
    parquet = sum(m["parquetBytes"] for m in manifests)
    check(rows <= 50000 and parquet <= 40*1024*1024, "batch budget exceeded")
    def exact_sum(field):
        values = [Decimal(m[field]) for m in manifests if m[field] is not None]
        return str(sum(values, Decimal("0.00"))) if values else None
    report = {
        "partitions": len(manifests), "rows": rows,
        "pending": sum(m["pending"] for m in manifests),
        "projectionBytes": sum(m["projectionBytes"] for m in manifests),
        "parquetBytes": parquet,
        "sumPublished": exact_sum("sumPublished"), "sumOriginal": exact_sum("sumOriginal"),
        "coverage": "partial_index_snapshot_not_official_complete",
        "months": [{k:m[k] for k in ("year","month","rows","pending","parquetBytes","parquetSha256","objectKey")} for m in manifests],
    }
    (output / "batch-report.json").write_text(json.dumps(report, sort_keys=True, indent=2)+"\n")
    print(f"STORAGE_BATCH_EQUIVALENCE_OK partitions={len(manifests)} rows={rows} bytes={parquet}")

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--source", type=Path, required=True)
    p.add_argument("--output", type=Path, required=True)
    a = p.parse_args()
    convert(a.source, a.output)
