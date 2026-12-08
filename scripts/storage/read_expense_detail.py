"""Read a single pinned expense detail, privately (never from a browser URL)."""
import json
import os
import sys
import tempfile
from pathlib import Path
import shadow_read as reader
from expense_parquet import HASH

def main():
    pin = json.loads(os.environ["R2_EXPENSE_DETAIL_PIN"])
    entity,digest = pin["id"],pin["sha256"]
    if not HASH.fullmatch(entity) or not HASH.fullmatch(digest):
        raise ValueError("invalid pin")
    config = reader.configuration(dict(os.environ,R2_CATALOG_SHA256=digest))
    client = reader.reader_client(config)
    try:
        with tempfile.TemporaryDirectory(prefix="observabr-detail-") as root:
            target = Path(root)/"detail.json"
            key = f"details/v1/camara/expense/id={entity}/sha256={digest}/detail.json"
            reader.fetch(config,client,key,digest,64*1024,target,allow_detail=True)
            sys.stdout.buffer.write(target.read_bytes())
    finally:
        client.close()

if __name__ == "__main__":
    try:
        main()
    except Exception:
        print("R2_EXPENSE_DETAIL_LOAD_FAILED",file=sys.stderr)
        sys.exit(1)
