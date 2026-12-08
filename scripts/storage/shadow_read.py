"""Read-only startup diagnostic. No HTTP endpoint, no writes to R2 or PostgreSQL."""
import argparse
import json
import os
import re
import resource
import io
import sys
import tempfile
import time
from decimal import Decimal
from pathlib import Path
from urllib.parse import quote
import duckdb
import boto3
from botocore.config import Config
from botocore.exceptions import ClientError, ConnectTimeoutError, ReadTimeoutError, EndpointConnectionError, ConnectionClosedError, SSLError, BotoCoreError
from expense_parquet import COLUMNS, NAMES, HASH, check, sha, normalize
from expense_catalog import create_catalog, COVERAGE

MAX_BYTES = 40*1024*1024
SAFE_KEY = re.compile(r"(?:catalogs/v1/camara/expense/sha256=[a-f0-9]{64}/catalog\.json|pilot/v1/camara/expense/year=202[3-6]/month=(?:0[1-9]|1[0-2])/sha256=[a-f0-9]{64}/(?:expenses\.parquet|manifest\.json))")

DETAIL_KEY = re.compile(r"details/v1/camara/expense/id=[a-f0-9]{64}/sha256=[a-f0-9]{64}/detail\.json")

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

def reader_client(config):
    endpoint,bucket,access,secret,_=config
    # Explicit credentials, region, endpoint, TLS and no proxy or ambient AWS configuration.
    return boto3.client("s3",endpoint_url=endpoint,region_name="auto",
        aws_access_key_id=access,aws_secret_access_key=secret,
        verify="/etc/ssl/certs/ca-certificates.crt",
        config=Config(signature_version="s3v4",s3={"addressing_style":"path"},
                      retries={"total_max_attempts":1,"mode":"standard"},
                      connect_timeout=5,read_timeout=12,proxies={}))

def guard_request(request, expected):
    # Botocore may otherwise re-resolve a bucket after a region/endpoint redirect.
    require(request.method=="GET" and request.url==expected,"SDK_REQUEST_SCOPE")

def fetch(config, client, key, digest, max_bytes, dest, expected_size=None, *, allow_detail=False):
    endpoint,bucket,_,_,_=config
    key_allowed = DETAIL_KEY.fullmatch(key) if allow_detail else SAFE_KEY.fullmatch(key)
    check(key_allowed and HASH.fullmatch(digest) and 0<max_bytes<=5*1024*1024,"invalid download scope")
    expected=endpoint+"/"+bucket+"/"+quote(key,safe="/")
    event="before-send.s3.GetObject"
    def guard(request, **kwargs):
        guard_request(request,expected)
    client.meta.events.register(event,guard,unique_id="observabr-r2-get-scope")
    body=None
    try:
        result=client.get_object(Bucket=bucket,Key=key)
        body=result["Body"]
        require(result.get("ResponseMetadata",{}).get("HTTPStatusCode")==200,"HTTP_UNEXPECTED_STATUS")
        size=result.get("ContentLength")
        require(type(size) is int and 0<size<=max_bytes and (expected_size is None or expected_size==size),"OBJECT_SIZE_MISMATCH")
        raw=body.read(max_bytes+1)
        require(len(raw)==size and len(raw)<=max_bytes,"OBJECT_SIZE_MISMATCH")
        require(sha(raw)==digest,"OBJECT_HASH_MISMATCH")
        with dest.open("xb") as output:
            output.write(raw)
    except ClientError as exc:
        code=exc.response.get("Error",{}).get("Code")
        status=exc.response.get("ResponseMetadata",{}).get("HTTPStatusCode")
        if code=="SignatureDoesNotMatch":
            reason="SDK_SIGNATURE_MISMATCH"
        elif code in ("InvalidAccessKeyId","InvalidToken","ExpiredToken"):
            reason="SDK_INVALID_CREDENTIAL"
        elif status in (401,403):
            reason="HTTP_ACCESS_DENIED"
        elif status==404:
            reason="HTTP_NOT_FOUND"
        elif status==429:
            reason="HTTP_RATE_LIMIT"
        elif isinstance(status,int) and 500<=status<=599:
            reason="HTTP_UPSTREAM"
        elif status==400:
            reason="HTTP_BAD_REQUEST"
        else:
            reason="HTTP_UNEXPECTED_STATUS"
        raise ShadowFailure(reason) from None
    except (ConnectTimeoutError,ReadTimeoutError):
        raise ShadowFailure("SDK_TIMEOUT") from None
    except SSLError:
        raise ShadowFailure("SDK_TLS") from None
    except (EndpointConnectionError,ConnectionClosedError):
        raise ShadowFailure("SDK_CONNECT") from None
    except BotoCoreError:
        raise ShadowFailure("SDK_TRANSPORT") from None
    finally:
        if body is not None:
            body.close()
        client.meta.events.unregister(event,unique_id="observabr-r2-get-scope")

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
    verify_recovered_catalog(catalog,recovered,root)
    return {"rows":expected_rows,"partitions":len(months),"pending":catalog["pending"],"historyGroups":len(histories),"duckdbHistoryMs":query_ms}

def verify_recovered_catalog(catalog,recovered,root):
    # Reconstruct the entire catalog from recovered objects and validate global uniqueness, sums and types.
    months=catalog["months"]
    report={"coverage":COVERAGE,"months":[{"year":m["year"],"month":m["month"],"rows":m["rows"],"pending":m["pending"],
            "parquetBytes":m["parquetBytes"],"parquetSha256":m["parquetSha256"],"objectKey":m["parquetKey"]} for m in months],
            "partitions":catalog["partitions"],"rows":catalog["rows"],"pending":catalog["pending"],
            "parquetBytes":catalog["parquetBytes"],"sumPublished":catalog["sumPublished"],"sumOriginal":catalog["sumOriginal"]}
    report_path=root/"shadow-report.json"
    report_path.write_text(json.dumps(report))
    verified=root/"reconstructed.json"
    reconstructed=create_catalog(report_path,recovered,verified)
    check(reconstructed==catalog,"reconstructed catalog mismatch")


def recover_catalog(config,client,root):
    digest=config[-1]
    catalog_path=root/"catalog.json"
    stage("catalog_fetch")
    fetch(config,client,f"catalogs/v1/camara/expense/sha256={digest}/catalog.json",digest,128*1024,catalog_path)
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
        fetch(config,client,m["parquetKey"],phash,pb,directory/"expenses.parquet",pb)
        stage("manifest_fetch")
        fetch(config,client,m["manifestKey"],m["manifestSha256"],mb,directory/"manifest.json",mb)
    return catalog,recovered,total+catalog_path.stat().st_size


def run(input_dir):
    started=time.perf_counter()
    stage("configuration")
    config=configuration(os.environ)
    digest=config[-1]
    client=reader_client(config)
    try:
        with tempfile.TemporaryDirectory(prefix="observabr-r2-shadow-") as tmp:
            root=Path(tmp)
            catalog,recovered,download_bytes=recover_catalog(config,client,root)
            stage("snapshot_compare")
            metrics=parity(input_dir,catalog,recovered,root)
            metrics.update({"catalogSha256":digest,"downloadBytes":download_bytes,
                            "elapsedMs":round((time.perf_counter()-started)*1000),"pythonPeakRssKiB":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss})
            print("R2_SHADOW_OK "+json.dumps(metrics,separators=(",",":")))
    finally:
        client.close()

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
        # SDK contract with synthetic credentials; Stubber makes no network requests.
        from botocore.stub import Stubber
        from botocore.response import StreamingBody
        from types import SimpleNamespace
        dummy_config=("https://"+("a"*32)+".r2.cloudflarestorage.com","observabr-data-lake","a"*32,"b"*64,"c"*64)
        key="catalogs/v1/camara/expense/sha256="+("c"*64)+"/catalog.json"
        client=reader_client(dummy_config)
        expected=dummy_config[0]+"/"+dummy_config[1]+"/"+quote(key,safe="/")
        guard_request(SimpleNamespace(method="GET",url=expected),expected)
        for method,url in [("PUT",expected),("GET","https://evil.example/"),("GET",expected+"/other")]:
            try:
                guard_request(SimpleNamespace(method=method,url=url),expected)
            except ShadowFailure as exc:
                check(exc.code=="SDK_REQUEST_SCOPE","wrong scope code")
            else:
                raise ValueError("unsafe request accepted")
        params={"Bucket":dummy_config[1],"Key":key}
        with Stubber(client) as stub:
            for status,code,expected_code in [(403,"AccessDenied","HTTP_ACCESS_DENIED"),(403,"SignatureDoesNotMatch","SDK_SIGNATURE_MISMATCH"),(400,"InvalidRequest","HTTP_BAD_REQUEST"),(404,"NoSuchKey","HTTP_NOT_FOUND")]:
                stub.add_client_error("get_object",service_error_code=code,http_status_code=status,expected_params=params)
                try:
                    fetch(dummy_config,client,key,"c"*64,100,root/"mock.json")
                except ShadowFailure as exc:
                    check(exc.code==expected_code,"wrong SDK diagnostic")
                else:
                    raise ValueError("invalid SDK response accepted")
            raw=b'{"test":true}'
            for digest,expected_code in [(sha(raw),None),("c"*64,"OBJECT_HASH_MISMATCH")]:
                stub.add_response("get_object",{"Body":StreamingBody(io.BytesIO(raw),len(raw)),"ContentLength":len(raw),"ResponseMetadata":{"HTTPStatusCode":200}},params)
                target=root/("good.json" if expected_code is None else "bad.json")
                try:
                    fetch(dummy_config,client,key,digest,100,target,len(raw))
                except ShadowFailure as exc:
                    check(exc.code==expected_code and not target.exists(),"wrong hash diagnostic")
                else:
                    check(expected_code is None and target.read_bytes()==raw,"SDK content mismatch")
            stub.assert_no_pending_responses()
        # Exercise actual SDK URL construction and signing up to (not including) network transport.
        def inspect_signed(request, **kwargs):
            guard_request(request,expected)
            check("Authorization" in request.headers,"SDK request was not signed")
            raise ShadowFailure("OFFLINE_SIGNING_OK")
        client.meta.events.register("before-send.s3.GetObject",inspect_signed)
        try:
            client.get_object(**params)
        except ShadowFailure as exc:
            check(exc.code=="OFFLINE_SIGNING_OK","wrong SDK canonical path")
        else:
            raise ValueError("offline signing test did not intercept request")
        finally:
            client.close()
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
