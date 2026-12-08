"""Offline smoke test with actual Parquet encoding and verified fixture downloads."""
import hashlib
import json
import tempfile
from pathlib import Path
from expense_parquet import create_parquet
from history_canary import summarize

def sha(data):
    return hashlib.sha256(data).hexdigest()

def run():
    with tempfile.TemporaryDirectory() as work:
        root = Path(work)
        row = {"id":"a"*64,"owner":"123","category":"Teste","year":2026,"month":4,
               "document_date":"2026-04-01","collected_at":"2026-04-01T00:00:00.000000Z",
               "verified_at":"2026-04-01T00:00:00.000000Z","raw_amount":"-10.25",
               "amount":"10.25","gross":"10.25","withheld":"0.00","financial_status":"verified",
               "evidence_sha256":"b"*64,"evidence_field":"/dados/0",
               "api_url":"https://dadosabertos.camara.leg.br/api/v2/deputados/123/despesas?ano=2026",
               "collector_version":"1.0.0","ceap_archive_sha256":"c"*64,
               "ceap_csv_sha256":"d"*64,"ceap_csv_record":"2"}
        source = root / "projection.json"
        source.write_text(json.dumps({"schemaVersion":1,"source":"camara","kind":"expense",
                                      "year":2026,"month":4,"rows":[row]}))
        m = create_parquet(source,root/"encoded")
        raw = {p.name:p.read_bytes() for p in (root/"encoded").iterdir()}
        plan=[{"year":2026,"month":4,"parquet":m["parquetSha256"],"manifest":sha(raw["manifest.json"])}]
        def load(key,digest,limit,dest):
            content=raw[key.rsplit("/",1)[-1]]
            if len(content)>limit or sha(content)!=digest:
                raise ValueError("fixture integrity")
            dest.write_bytes(content)
        proof=root/"valid"
        proof.mkdir()
        assert summarize(proof,plan,load)==[("123","2026-04","10.25",0)]
        corrupted=root/"corrupted"
        corrupted.mkdir()
        raw["expenses.parquet"]=b"not a parquet file"
        try:
            summarize(corrupted,plan,load)
        except ValueError as exc:
            assert str(exc)=="fixture integrity"
        else:
            raise AssertionError("accepted corrupted Parquet")
    print("R2_HISTORY_CANARY_SELF_TEST_OK")

if __name__ == "__main__":
    run()
