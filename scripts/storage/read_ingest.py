"""Read a bounded set of private ingest objects. stdout is a private pipe to Node."""
import base64
import hashlib
import json
import os
import re
import sys
from datetime import timezone
from pathlib import Path
from urllib.parse import parse_qsl

PREFIX = 'observabr-ingest-v1-camara-expense-'
KEY = re.compile(PREFIX + r'[1-9][0-9]{0,12}-2026-p[1-9][0-9]{0,4}-([a-f0-9]{64})\.json')
BATCH = json.loads(Path(__file__).with_name('expense-ingest-batch.json').read_text('utf8'))

def require(ok):
    if not ok:
        raise ValueError('batch rejected')

def stamp(date):
    return date.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')

def eligible(date):
    return BATCH['start'] <= stamp(date) <= BATCH['end']

def guard_list(request, expected):
    path, _, query = request.url.partition('?')
    params = parse_qsl(query, keep_blank_values=True)
    allowed = {'list-type':'2','prefix':PREFIX,'max-keys':'1000','encoding-type':'url'}
    require(request.method == 'GET' and path == expected and len(params) == len(dict(params)))
    require(all(allowed.get(k) == v for k,v in params) and dict(params).get('prefix') == PREFIX
            and dict(params).get('list-type') == '2')

def discover(client, bucket):
    result = client.list_objects_v2(Bucket=bucket, Prefix=PREFIX, MaxKeys=1000)
    require(result['IsTruncated'] is False and result['KeyCount'] == len(result['Contents']))
    return sorted(obj['Key'] for obj in result['Contents'] if eligible(obj['LastModified']))

def read_pages(client, bucket, keys, guard):
    require(len(keys) == BATCH['pages'] and keys == sorted(set(keys)))
    pages = []
    for key in keys:
        match = KEY.fullmatch(key)
        require(match)
        guard(key)
        obj = client.get_object(Bucket=bucket, Key=key)
        body = obj['Body']
        try:
            size = obj['ContentLength']
            require(obj['ResponseMetadata']['HTTPStatusCode'] == 200 and 0 < size <= 65536)
            require(eligible(obj['LastModified']))
            raw = body.read(size + 1)
            require(len(raw) == size and hashlib.sha256(raw).hexdigest() == match.group(1))
            pages.append(dict(key=key, archivedAt=stamp(obj['LastModified']),
                              payload=base64.b64encode(raw).decode('ascii')))
        finally:
            body.close()
    return pages

def main():
    import shadow_read as reader
    config = reader.configuration(dict(os.environ, R2_CATALOG_SHA256='0'*64))
    endpoint, bucket = config[:2]
    client = reader.reader_client(config)
    url = endpoint + '/' + bucket
    target = [None]
    try:
        client.meta.events.register('before-send.s3.GetObject',
            lambda request,**_:reader.guard_request(request, target[0]))
        client.meta.events.register('before-send.s3.ListObjectsV2',
            lambda request,**_:guard_list(request, url))
        keys = discover(client, bucket)
        def guard(key):
            target[0] = url + '/' + key
        print(json.dumps(read_pages(client, bucket, keys, guard)))
    finally:
        client.close()

if __name__ == '__main__':
    try:
        main()
    except Exception:
        print('R2_INGEST_READ_FAILED', file=sys.stderr)
        sys.exit(1)
