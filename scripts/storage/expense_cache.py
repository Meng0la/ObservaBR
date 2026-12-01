"""Verified ephemeral snapshot cache; no public query route or mutable pointer."""
import argparse
import json
import os
import resource
import shutil
import stat
import sys
import tempfile
import time
from pathlib import Path

import duckdb
import shadow_read as reader
from expense_catalog import COVERAGE
from expense_parquet import COLUMNS, HASH, check, sha

MAX_CACHE = 40*1024*1024 + 48*16384 + 128*1024
CONFIG = {"autoinstall_known_extensions":"false","autoload_known_extensions":"false","threads":"1","memory_limit":"128MB"}
HISTORY_SQL = """SELECT owner,year,month,sum(amount),count(*) FILTER(WHERE financial_status='pending')
                 FROM read_parquet(?) GROUP BY owner,year,month ORDER BY owner,year,month"""

def file_bytes(path, limit, expected=None, digest=None):
    info=path.lstat()
    reader.require(stat.S_ISREG(info.st_mode) and 0<info.st_size<=limit
                   and (expected is None or info.st_size==expected),"OBJECT_SIZE_MISMATCH")
    raw=path.read_bytes()
    reader.require(len(raw)==info.st_size,"OBJECT_SIZE_MISMATCH")
    if digest is not None:
        reader.require(isinstance(digest,str) and HASH.fullmatch(digest) and sha(raw)==digest,"OBJECT_HASH_MISMATCH")
    return raw

def directory(path):
    reader.require(stat.S_ISDIR(path.lstat().st_mode),"CACHE_LAYOUT")

def read_cache(root,digest):
    reader.stage("cache_verify")
    reader.require(isinstance(digest,str) and HASH.fullmatch(digest),"CONFIG_CATALOG_HASH")
    directory(root)
    reader.require({p.name for p in root.iterdir()}=={"catalog.json","recovered"},"CACHE_LAYOUT")
    raw=file_bytes(root/"catalog.json",128*1024,digest=digest)
    catalog=json.loads(raw)
    check(catalog["schemaVersion"]==1 and catalog["dataset"]=="camara/expense" and catalog["coverage"]==COVERAGE
          and catalog["selection"]=="explicit_full_index_snapshot_one_version_per_competency" and catalog["columns"]==dict(COLUMNS),"invalid catalog")
    months=catalog["months"]
    check(isinstance(months,list) and 0<len(months)==catalog["partitions"]<=48 and type(catalog["rows"]) is int and 0<catalog["rows"]<=50000,"catalog budget")
    recovered=root/"recovered"
    directory(recovered)
    paths,seen=[],set()
    total=len(raw)
    for item in months:
        year,month=item["year"],item["month"]
        check(type(year) is int and 2023<=year<=2026 and type(month) is int and 1<=month<=12,"invalid scope")
        scope=f"{year}-{month:02d}"
        reader.require(scope not in seen,"CACHE_LAYOUT")
        seen.add(scope)
        folder=recovered/scope
        directory(folder)
        reader.require({p.name for p in folder.iterdir()}=={"expenses.parquet","manifest.json"},"CACHE_LAYOUT")
        pb,mb=item["parquetBytes"],item["manifestBytes"]
        check(type(pb) is int and 0<pb<=5*1024*1024 and type(mb) is int and 0<mb<=16384,"object budget")
        total+=pb+mb
        reader.require(total<=MAX_CACHE,"CACHE_SIZE_LIMIT")
        file_bytes(folder/"expenses.parquet",5*1024*1024,pb,item["parquetSha256"])
        file_bytes(folder/"manifest.json",16384,mb,item["manifestSha256"])
        paths.append(str(folder/"expenses.parquet"))
    reader.require({p.name for p in recovered.iterdir()}==seen,"CACHE_LAYOUT")
    return catalog,paths,total

def prepare(root,digest,recover):
    """Publish one verified directory via same-filesystem rename. No partial cache."""
    reader.stage("cache_prepare")
    directory(root)
    reader.require(HASH.fullmatch(digest) and not any(root.iterdir()),"CACHE_LAYOUT")
    target=root/digest
    staging=Path(tempfile.mkdtemp(prefix=".staging-",dir=root))
    try:
        recover(staging)
        catalog,paths,total=read_cache(staging,digest)
        reader.stage("catalog_rebuild")
        with tempfile.TemporaryDirectory(prefix="observabr-cache-verification-") as tmp:
            reader.verify_recovered_catalog(catalog,staging/"recovered",Path(tmp))
        reader.stage("cache_publish")
        # Node owns this private directory for the life of one instance.
        reader.require(not target.exists(),"CACHE_LAYOUT")
        staging.rename(target)
        return {"catalogSha256":digest,"rows":catalog["rows"],"partitions":catalog["partitions"],
                "pending":catalog["pending"],"cacheBytes":total}
    finally:
        if staging.exists():
            shutil.rmtree(staging)

def benchmark(root,digest):
    """Separate credential-free process, local-only SQL and repeatability test."""
    started=time.perf_counter()
    catalog,paths,total=read_cache(root/digest,digest)
    verify_ms=round((time.perf_counter()-started)*1000,2)
    reader.stage("cache_query")
    timings=[]
    with duckdb.connect(":memory:",config=CONFIG) as db:
        baseline=None
        for _ in range(3):
            started=time.perf_counter()
            result=db.execute(HISTORY_SQL,[paths]).fetchall()
            timings.append(round((time.perf_counter()-started)*1000,2))
            if baseline is None:
                baseline=result
            reader.require(result==baseline and bool(result),"CACHE_QUERY_MISMATCH")
        # A realistic, parameterized per-owner history lookup; no external input or SQL.
        owner=baseline[0][0]
        start=time.perf_counter()
        history=db.execute("""SELECT owner,year,month,sum(amount),count(*) FILTER(WHERE financial_status='pending')
            FROM read_parquet(?) WHERE owner=? GROUP BY owner,year,month ORDER BY owner,year,month""",[paths,owner]).fetchall()
        owner_ms=round((time.perf_counter()-start)*1000,2)
        reader.require(history==[r for r in baseline if r[0]==owner],"CACHE_QUERY_MISMATCH")
    return {"catalogSha256":digest,"rows":catalog["rows"],"partitions":catalog["partitions"],
            "pending":catalog["pending"],"cacheBytes":total,"historyGroups":len(baseline),
            "hashCheckMs":verify_ms,"firstQueryMs":timings[0],"repeatQueryMs":max(timings[1:]),
            "ownerQueryMs":owner_ms,"pythonPeakRssKiB":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss}

def self_test():
    from expense_parquet import create_parquet
    from expense_catalog import create_catalog
    row={"id":"a"*64,"owner":"123","category":"Teste","year":2026,"month":4,"document_date":"2026-04-01",
         "collected_at":"2026-04-01T00:00:00.000000Z","verified_at":"2026-04-01T00:00:00.000000Z",
         "raw_amount":"-10.25","amount":"10.25","gross":"10.25","withheld":"0.00","financial_status":"verified",
         "evidence_sha256":"b"*64,"evidence_field":"/dados/0","api_url":"https://dadosabertos.camara.leg.br/api/v2/deputados/123/despesas?ano=2026",
         "collector_version":"1.0.0","ceap_archive_sha256":"c"*64,"ceap_csv_sha256":"d"*64,"ceap_csv_record":"2"}
    with tempfile.TemporaryDirectory() as temp:
        root=Path(temp)
        def fixture(name,value):
            fixture_root=root/name
            fixture_root.mkdir()
            recovered=fixture_root/"recovered"
            recovered.mkdir()
            source=root/(name+".json")
            record=dict(row,amount=value,gross=value)
            source.write_text(json.dumps({"schemaVersion":1,"source":"camara","kind":"expense","year":2026,"month":4,"rows":[record]}))
            m=create_parquet(source,recovered/"2026-04")
            report=root/(name+"-report.json")
            report.write_text(json.dumps({"coverage":COVERAGE,"months":[m],"partitions":1,"rows":1,"pending":0,"parquetBytes":m["parquetBytes"],"sumPublished":value,"sumOriginal":"-10.25"}))
            create_catalog(report,recovered,fixture_root/"catalog.json")
            return fixture_root,sha((fixture_root/"catalog.json").read_bytes())
        old,a=fixture("old","10.25")
        new,b=fixture("new","20.25")
        check(a!=b,"version hash unchanged")
        def copy_fixture(source):
            return lambda stage: shutil.copytree(source,stage,dirs_exist_ok=True)
        def fails(fn,code):
            try:
                fn()
            except reader.ShadowFailure as e:
                check(e.code==code,"unexpected failure")
            else:
                raise ValueError("unsafe cache accepted")
        cache=root/"cache"
        cache.mkdir()
        fails(lambda:prepare(cache,b,copy_fixture(old)),"OBJECT_HASH_MISMATCH")
        check(not list(cache.iterdir()),"partial cache published")
        prepare(cache,a,copy_fixture(old))
        result=benchmark(cache,a)
        check(result["rows"]==1 and result["historyGroups"]==1,"local query mismatch")
        fails(lambda:prepare(cache,b,copy_fixture(new)),"CACHE_LAYOUT")
        # New instance starts empty and selects exactly the new hash, not the old cache.
        next_cache=root/"next"
        next_cache.mkdir()
        prepare(next_cache,b,copy_fixture(new))
        check(benchmark(next_cache,b)["catalogSha256"]==b,"wrong version")
        tamper=cache/a/"recovered"/"2026-04"/"expenses.parquet"
        raw=tamper.read_bytes()
        tamper.write_bytes(bytes([raw[0]^1])+raw[1:])
        fails(lambda:benchmark(cache,a),"OBJECT_HASH_MISMATCH")
        check(benchmark(next_cache,b)["rows"]==1,"cache versions mixed")
    print("R2_CACHE_SELF_TEST_OK")

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--mode",choices=["prepare","benchmark"])
    parser.add_argument("--root",type=Path)
    parser.add_argument("--self-test",action="store_true")
    args=parser.parse_args()
    if args.self_test:
        self_test()
    else:
        started=time.perf_counter()
        try:
            digest=os.environ.get("R2_CATALOG_SHA256","")
            reader.require(args.root is not None and HASH.fullmatch(digest),"CONFIG_CATALOG_HASH")
            if args.mode=="prepare":
                reader.stage("configuration")
                config=reader.configuration(os.environ)
                client=reader.reader_client(config)
                try:
                    metrics=prepare(args.root,digest,lambda stage:reader.recover_catalog(config,client,stage))
                finally:
                    client.close()
                tag="R2_CACHE_READY"
            elif args.mode=="benchmark":
                metrics=benchmark(args.root,digest)
                tag="R2_CACHE_BENCHMARK_OK"
            else:
                raise ValueError("mode required")
            metrics["elapsedMs"]=round((time.perf_counter()-started)*1000)
            print(tag+" "+json.dumps(metrics,separators=(",",":")))
        except Exception as exc:
            code=exc.code if isinstance(exc,reader.ShadowFailure) else "STAGE_FAILED"
            print("R2_SHADOW_FAILURE "+reader.STAGE+" "+code,file=sys.stderr)
            sys.exit(1)
