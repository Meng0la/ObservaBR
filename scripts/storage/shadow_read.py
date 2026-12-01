"""Read-only startup diagnostic. No HTTP endpoint, no writes to R2 or PostgreSQL."""
import argparse
import json
import os
import re
import resource
import subprocess
import sys
import tempfile
import time
from decimal import Decimal
from pathlib import Path
from urllib.parse import quote
import duckdb
from expense_parquet import COLUMNS, NAMES, HASH, check, sha, normalize
from expense_catalog import create_catalog, COVERAGE

MAX_BYTES = 40*1024*1024
SAFE_KEY = re.compile(r"(?:catalogs/v1/camara/expense/sha256=[a-f0-9]{64}/catalog\.json|pilot/v1/camara/expense/year=202[3-6]/month=(?:0[1-9]|1[0-2])/sha256=[a-f0-9]{64}/(?:expenses\.parquet|manifest\.json))")

class ShadowFailure(Exception):
    """Only fixed internal codes may cross the process boundary."""
    def __init__(self, code):
        self.code = code
        super().__init__(code)

STAGE = "configuration"

def stage(name):
    global STAGE
    STAGE = name

def require(condition, code):
    if not condition:
        raise ShadowFailure(code)

def configuration(env):
    endpoint = env.get("R2_ENDPOINT","")
    bucket = env.get("R2_BUCKET","")
    access = env.get("R2_ACCESS_KEY_ID","")
    secret = env.get("R2_SECRET_ACCESS_KEY","")
    digest = env.get("R2_CATALOG_SHA256","")
    require(re.fullmatch(r"https://[a-f0-9]{32}\.r2\.cloudflarestorage\.com",endpoint) and bucket=="observabr-data-lake" and env.get("R2_REGION")=="auto","CONFIG_ENDPOINT_BUCKET_REGION")
    require(re.fullmatch(r"[A-Za-z0-9]{16,128}",access) and re.fullmatch(r"[A-Za-z0-9+/=_-]{32,256}",secret),"CONFIG_READER_FORMAT")
    require(HASH.fullmatch(digest),"CONFIG_CATALOG_HASH")
    return endpoint,bucket,access,secret,digest

def fetch(config, key, digest, max_bytes, dest, expected_size=None):
    endpoint,bucket,access,secret,_=config
    check(SAFE_KEY.fullmatch(key) and HASH.fullmatch(digest) and 0<max_bytes<=5*1024*1024,"invalid download scope")
    url=endpoint+"/"+bucket+"/"+quote(key,safe="/")
    # curl's built-in SigV4 signer. Credentials passed via stdin, never argv/logs.
    credentials='user = "'+access+':'+secret+'"\n'
    args=["/usr/bin/curl","--disable","--config","-","--aws-sigv4","aws:amz:auto:s3",
          "--proto","=https","--noproxy","*","--path-as-is","--fail","--silent",
          "--connect-timeout","5","--max-time","12","--max-filesize",str(max_bytes),"--output",str(dest),"--write-out","%{http_code}",url]
    try:
        result=subprocess.run(args,input=credentials,text=True,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=15,env={"PATH":"/usr/bin:/bin","LANG":"C"})
    except subprocess.TimeoutExpired:
        raise ShadowFailure("CURL_TIMEOUT") from None
    except OSError:
        raise ShadowFailure("CURL_EXECUTION") from None
    # No raw curl output or server response body enters the application log.
    if result.stdout in ("401","403"):
        raise ShadowFailure("HTTP_ACCESS_DENIED")
    if result.stdout=="404":
        raise ShadowFailure("HTTP_NOT_FOUND")
    if result.stdout=="429":
        raise ShadowFailure("HTTP_RATE_LIMIT")
    if re.fullmatch(r"5[0-9]{2}",result.stdout):
        raise ShadowFailure("HTTP_UPSTREAM")
    if result.returncode:
        code={5:"CURL_DNS",6:"CURL_DNS",7:"CURL_CONNECT",28:"CURL_TIMEOUT",35:"CURL_TLS",60:"CURL_TLS",63:"CURL_SIZE_LIMIT"}.get(result.returncode,"CURL_OTHER")
        raise ShadowFailure(code)
    require(result.stdout=="200","HTTP_UNEXPECTED_STATUS")
    size=dest.stat().st_size
    require(0<size<=max_bytes and (expected_size is None or expected_size==size),"OBJECT_SIZE_MISMATCH")
    require(sha(dest.read_bytes())==digest,"OBJECT_HASH_MISMATCH")

def parity(input_dir, catalog, recovered, root):
    check(catalog["schemaVersion"]==1 and catalog["dataset"]=="camara/expense" and catalog["coverage"]==COVERAGE
          and catalog["selection"]=="explicit_full_index_snapshot_one_version_per_competency" and catalog["columns"]==dict(COLUMNS),"invalid catalog contract")
    months=catalog["months"]
    plan=json.loads((input_dir/"plan.json").read_text())
    require(isinstance(months,list) and 0<len(months)==len(plan)==catalog["partitions"]<=48,"SNAPSHOT_PARTITION_COUNT")
    planned={(p["year"],p["month"]):p for p in plan}
    seen=set()
    expected_paths=[]
    expected_rows=0
    # Compare every field to the exact read-only PostgreSQL snapshot, not merely totals.
    with duckdb.connect(":memory:",config={"autoinstall_known_extensions":"false","autoload_known_extensions":"false","threads":"1","memory_limit":"128MB"}) as db:
        for m in months:
            year,month=m["year"],m["month"]
            check(type(year) is int and 2023<=year<=2026 and type(month) is int and 1<=month<=12,"invalid scope")
            key=(year,month)
            require(key not in seen and key in planned,"SNAPSHOT_SCOPE_MISMATCH")
            seen.add(key)
            scope=f"{year}-{month:02d}"
            source=input_dir/(scope+".json")
            check(source.stat().st_size<=16*1024*1024,"snapshot size exceeded")
            raw=source.read_bytes()
            require(sha(raw)==m["projectionSha256"],"SNAPSHOT_HASH_CHANGED")
            expected=normalize(json.loads(raw))
            require(len(expected)==m["rows"]==planned[key]["rows"],"SNAPSHOT_ROW_COUNT")
            path=recovered/scope/"expenses.parquet"
            actual=db.execute("SELECT "+",".join(NAMES)+" FROM read_parquet(?) ORDER BY id",[str(path)]).fetchall()
            require(actual==expected,"ROW_PARITY_MISMATCH")
            expected_paths.append(str(path))
            expected_rows+=len(expected)
        stage("duckdb_history")
        query="""SELECT owner,year,month,sum(amount),count(*) FILTER(WHERE financial_status='pending')
                 FROM read_parquet(?) GROUP BY owner,year,month ORDER BY owner,year,month"""
        started=time.perf_counter()
        histories=db.execute(query,[expected_paths]).fetchall()
        query_ms=round((time.perf_counter()-started)*1000,2)
        check(len(histories)>0 and expected_rows==catalog["rows"],"history aggregation mismatch")
    stage("catalog_rebuild")
    # Reconstruct the entire catalog from recovered objects and validate global uniqueness, sums and types.
    report={"coverage":COVERAGE,"months":[{"year":m["year"],"month":m["month"],"rows":m["rows"],"pending":m["pending"],
            "parquetBytes":m["parquetBytes"],"parquetSha256":m["parquetSha256"],"objectKey":m["parquetKey"]} for m in months],
            "partitions":catalog["partitions"],"rows":catalog["rows"],"pending":catalog["pending"],
            "parquetBytes":catalog["parquetBytes"],"sumPublished":catalog["sumPublished"],"sumOriginal":catalog["sumOriginal"]}
    report_path=root/"shadow-report.json"
    report_path.write_text(json.dumps(report))
    verified=root/"reconstructed.json"
    reconstructed=create_catalog(report_path,recovered,verified)
    check(reconstructed==catalog,"reconstructed catalog mismatch")
    return {"rows":expected_rows,"partitions":len(months),"pending":catalog["pending"],"historyGroups":len(histories),"duckdbHistoryMs":query_ms}

def run(input_dir):
    started=time.perf_counter()
    stage("configuration")
    config=configuration(os.environ)
    digest=config[-1]
    with tempfile.TemporaryDirectory(prefix="observabr-r2-shadow-") as tmp:
        root=Path(tmp)
        catalog_path=root/"catalog.json"
        stage("catalog_fetch")
        fetch(config,f"catalogs/v1/camara/expense/sha256={digest}/catalog.json",digest,128*1024,catalog_path)
        stage("catalog_decode")
        catalog=json.loads(catalog_path.read_text())
        months=catalog["months"]
        check(isinstance(months,list) and 0<len(months)==catalog["partitions"]<=48,"invalid catalog partitions")
        check(type(catalog["rows"]) is int and 0<catalog["rows"]<=50000,"catalog row budget")
        recovered=root/"recovered"
        recovered.mkdir(mode=0o700)
        total=0
        for m in months:
            stage("partition_plan")
            year,month=m["year"],m["month"]
            check(type(year) is int and 2023<=year<=2026 and type(month) is int and 1<=month<=12,"invalid scope")
            scope=f"{year}-{month:02d}"
            phash=m["parquetSha256"]
            check(isinstance(phash,str) and HASH.fullmatch(phash),"invalid Parquet hash")
            prefix=f"pilot/v1/camara/expense/year={year}/month={month:02d}/sha256={phash}"
            check(m["parquetKey"]==prefix+"/expenses.parquet" and m["manifestKey"]==prefix+"/manifest.json","key outside catalog scope")
            pb,mb=m["parquetBytes"],m["manifestBytes"]
            check(type(pb) is int and 0<pb<=5*1024*1024 and type(mb) is int and 0<mb<=16384,"object budget")
            total+=pb+mb
            check(total<=MAX_BYTES+48*16384,"batch byte budget")
            directory=recovered/scope
            directory.mkdir(mode=0o700)
            stage("parquet_fetch")
            fetch(config,m["parquetKey"],phash,pb,directory/"expenses.parquet",pb)
            stage("manifest_fetch")
            fetch(config,m["manifestKey"],m["manifestSha256"],mb,directory/"manifest.json",mb)
        stage("snapshot_compare")
        metrics=parity(input_dir,catalog,recovered,root)
        metrics.update({"catalogSha256":digest,"downloadBytes":total+catalog_path.stat().st_size,
                        "elapsedMs":round((time.perf_counter()-started)*1000),"pythonPeakRssKiB":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss})
        print("R2_SHADOW_OK "+json.dumps(metrics,separators=(",",":")))

def self_test():
    from expense_parquet import create_parquet
    row={"id":"a"*64,"owner":"123","category":"Teste","year":2026,"month":4,"document_date":"2026-04-01",
         "collected_at":"2026-04-01T00:00:00.000000Z","verified_at":"2026-04-01T00:00:00.000000Z",
         "raw_amount":"-10.25","amount":"10.25","gross":"10.25","withheld":"0.00","financial_status":"verified",
         "evidence_sha256":"b"*64,"evidence_field":"/dados/0","api_url":"https://dadosabertos.camara.leg.br/api/v2/deputados/123/despesas?ano=2026",
         "collector_version":"1.0.0","ceap_archive_sha256":"c"*64,"ceap_csv_sha256":"d"*64,"ceap_csv_record":"2"}
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp)
        source=root/"input"
        source.mkdir()
        recovered=root/"recovered"
        recovered.mkdir()
        src=source/"2026-04.json"
        src.write_text(json.dumps({"schemaVersion":1,"source":"camara","kind":"expense","year":2026,"month":4,"rows":[row]})+"\n")
        (source/"plan.json").write_text(json.dumps([{"year":2026,"month":4,"key":"2026-04","rows":1}]))
        m=create_parquet(src,recovered/"2026-04")
        report={"coverage":COVERAGE,"months":[m],"partitions":1,"rows":1,"pending":0,"parquetBytes":m["parquetBytes"],
                "sumPublished":"10.25","sumOriginal":"-10.25"}
        report_path=root/"report.json"
        report_path.write_text(json.dumps(report))
        catalog=create_catalog(report_path,recovered,root/"catalog.json")
        check(parity(source,catalog,recovered,root)["rows"]==1,"shadow fixture parity failed")
        src.write_text(src.read_text()+" ")
        try:
            parity(source,catalog,recovered,root)
        except ShadowFailure as exc:
            check(exc.code=="SNAPSHOT_HASH_CHANGED","wrong stale snapshot code")
        else:
            raise ValueError("stale snapshot accepted")
        try:
            configuration({"R2_ENDPOINT":"https://evil.example"})
        except ShadowFailure as exc:
            check(exc.code=="CONFIG_ENDPOINT_BUCKET_REGION","wrong endpoint code")
        else:
            raise ValueError("untrusted endpoint accepted")
        # Offline contract tests: no real secret, network, or response body.
        from unittest.mock import patch
        dummy_config=("https://"+("a"*32)+".r2.cloudflarestorage.com","observabr-data-lake","a"*32,"b"*64,"c"*64)
        key="catalogs/v1/camara/expense/sha256="+("c"*64)+"/catalog.json"
        for status,exit_code,expected_code in [("403",22,"HTTP_ACCESS_DENIED"),("404",22,"HTTP_NOT_FOUND"),("000",28,"CURL_TIMEOUT"),("000",60,"CURL_TLS"),("302",0,"HTTP_UNEXPECTED_STATUS")]:
            with patch("subprocess.run",return_value=subprocess.CompletedProcess([],exit_code,status)):
                try:
                    fetch(dummy_config,key,"c"*64,100,root/"mock.json")
                except ShadowFailure as exc:
                    check(exc.code==expected_code,"wrong transport diagnostic")
                else:
                    raise ValueError("invalid transport response accepted")
    print("R2_SHADOW_SELF_TEST_OK")

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--input",type=Path)
    p.add_argument("--self-test",action="store_true")
    a=p.parse_args()
    if a.self_test:
        self_test()
    else:
        try:
            check(a.input is not None,"input required")
            run(a.input)
        except Exception as exc:
            # All output fields originate from fixed internal stages/codes.
            code=exc.code if isinstance(exc,ShadowFailure) else "STAGE_FAILED"
            print("R2_SHADOW_FAILURE "+STAGE+" "+code,file=sys.stderr)
            sys.exit(1)
