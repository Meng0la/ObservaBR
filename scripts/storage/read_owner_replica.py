"""Retrieve exactly one pinned owner snapshot using the read-only S3 configuration."""
import json
import os
import re
import sys
from urllib.parse import quote
import shadow_read as reader
from expense_parquet import HASH, sha

def main():
    pin = json.loads(os.environ["R2_REPLICA_PIN"])
    owner,digest = pin["owner"],pin["sha256"]
    if not re.fullmatch(r"[1-9][0-9]{0,13}", owner) or not HASH.fullmatch(digest):
        raise ValueError("invalid pin")
    config=reader.configuration(dict(os.environ,R2_CATALOG_SHA256=digest))
    endpoint,bucket,*_=config
    key=f"replicas/v1/camara/owner={owner}/sha256={digest}/snapshot.json"
    expected=endpoint+"/"+bucket+"/"+quote(key,safe="/")
    client=reader.reader_client(config)
    body=None
    try:
        client.meta.events.register("before-send.s3.GetObject",lambda request,**_:reader.guard_request(request,expected))
        response=client.get_object(Bucket=bucket,Key=key)
        body=response["Body"]
        size=response["ContentLength"]
        if not 0 < size <= 8*1024*1024 or response["ResponseMetadata"]["HTTPStatusCode"]!=200:
            raise ValueError("invalid response")
        raw=body.read(size+1)
        if len(raw)!=size or sha(raw)!=digest:
            raise ValueError("snapshot integrity")
        sys.stdout.buffer.write(raw)
    finally:
        if body is not None: body.close()
        client.close()

if __name__=="__main__":
    try:
        main()
    except Exception:
        print("R2_OWNER_REPLICA_LOAD_FAILED",file=sys.stderr)
        sys.exit(1)
