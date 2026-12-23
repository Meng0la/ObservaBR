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
KEY = re.compile(PREFIX + r'[1-9][0-9]{0,12}-20[0-9]{2}-p[1-9][0-9]{0,5}-([a-f0-9]{64})\.json')
BATCH = json.loads(Path(__file__).with_name('expense-ingest-batch.json').read_text('utf8'))

def require(ok):
    if not ok:
        raise ValueError('batch rejected')

def stamp(date):
    return date.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')

def eligible(date):
    return BATCH['start'] <= stamp(date) <= BATCH['end']

def guard_list(request, expected, token=None):
    path, _, query = request.url.partition('?')
    params = parse_qsl(query, keep_blank_values=True)
    allowed = {'list-type':'2','prefix':PREFIX,'max-keys':'1000','encoding-type':'url'}
    if token is not None:
        allowed['continuation-token'] = token
    require(request.method == 'GET' and path == expected and len(params) == len(dict(params)))
    require(all(allowed.get(k) == v for k,v in params) and dict(params).get('prefix') == PREFIX
            and dict(params).get('list-type') == '2')

def discover(client, bucket, guard=lambda token: None):
    # Bootstrap only. New rounds use the committed inventory, never a time window.
    keys, options = [], {}
    for _ in range(34):
        guard(options.get('ContinuationToken'))
        result = client.list_objects_v2(Bucket=bucket, Prefix=PREFIX, MaxKeys=1000, **options)
        require(result['KeyCount'] == len(result['Contents']) <= 1000)
        keys.extend(obj['Key'] for obj in result['Contents'] if eligible(obj['LastModified']))
        if result['IsTruncated'] is False:
            return sorted(keys)
        token = result.get('NextContinuationToken')
        require(isinstance(token, str) and 0 < len(token) <= 4096 and token != options.get('ContinuationToken'))
        options = {'ContinuationToken': token}
    raise ValueError('inventory limit')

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

def fetch_bytes(client, bucket, guard, name, limit, digest=None):
    guard(name)
    obj = client.get_object(Bucket=bucket, Key=name)
    body = obj['Body']
    try:
        size = obj['ContentLength']
        require(obj['ResponseMetadata']['HTTPStatusCode'] == 200 and 0 < size <= limit)
        raw = body.read(size + 1)
        require(len(raw) == size)
        if digest is not None:
            require(hashlib.sha256(raw).hexdigest() == digest)
        return raw, stamp(obj['LastModified'])
    finally:
        body.close()

def inventory_hash(refs):
    return hashlib.sha256(json.dumps(refs, sort_keys=True, separators=(',', ':')).encode()).hexdigest()

def updates(client, bucket, guard, offset, previous):
    raw, _ = fetch_bytes(client, bucket, guard, 'control/expense-r2-only-v1.json', 5*1024*1024)
    cursor = json.loads(raw)
    refs = cursor.get('publications', [])
    require(cursor['version'] == 1 and isinstance(refs, list) and 0 <= offset <= len(refs) <= 32768)
    require(not offset or inventory_hash(refs[:offset]) == previous)
    require(len({ref['revision'] for ref in refs}) == len(refs))
    groups = []
    for ref in refs[offset:offset+4]:
        revision, digest = ref['revision'], ref['sha256']
        require(re.fullmatch(r'[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}', revision))
        require(re.fullmatch('[0-9a-f]{64}', digest))
        filename = 'control/expense-ingest-v1/' + revision + '.json'
        data, _ = fetch_bytes(client, bucket, guard, filename, 8192, digest)
        manifest = json.loads(data)
        require(manifest['revision'] == revision and manifest['version'] == 1)
        require(manifest['kind'] == 'expense_ingest' and 1 <= len(manifest['entries']) <= 8)
        pages = []
        for entry in manifest['entries']:
            name = entry['filename']
            match = KEY.fullmatch(name)
            require(match and match.group(1) == entry['pageSha256'])
            payload, date = fetch_bytes(client, bucket, guard, name, 65536, match.group(1))
            require(len(payload) == entry['bytes'])
            pages.append(dict(key=name, archivedAt=date, payload=base64.b64encode(payload).decode('ascii')))
        groups.append(dict(manifest=manifest, pages=pages))
    end = offset + len(groups)
    return dict(offset=offset, more=end < len(refs), prefix=inventory_hash(refs[:end]), groups=groups)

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
        def guard(key):
            target[0] = url + '/' + key
        if 'R2_FEED_OFFSET' in os.environ:
            result = updates(client, bucket, guard, int(os.environ['R2_FEED_OFFSET']),
                             os.environ.get('R2_FEED_PREVIOUS', ''))
        else:
            token = [None]
            client.meta.events.register('before-send.s3.ListObjectsV2',
                lambda request,**_:guard_list(request, url, token[0]))
            keys = discover(client, bucket, lambda val: token.__setitem__(0, val))
            result = read_pages(client, bucket, keys, guard)
        print(json.dumps(result))
    finally:
        client.close()

if __name__ == '__main__':
    try:
        main()
    except Exception:
        print('R2_INGEST_READ_FAILED', file=sys.stderr)
        sys.exit(1)
