"""Offline contract tests. No AWS SDK or remote access required."""
import io
import json
import sys
import unittest
from types import SimpleNamespace
from datetime import datetime
from pathlib import Path
from hashlib import sha256

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts' / 'storage'))
import read_ingest as reader

stamp = datetime.fromisoformat('2026-12-23T16:20:05+00:00')
raw = b'{}'
keys = [f'{reader.PREFIX}999999-2026-p{n}-{sha256(raw).hexdigest()}.json' for n in range(1,9)]

class Store:
    truncated = False
    data = raw

    def list_objects_v2(self, **kwargs):
        assert kwargs == dict(Bucket='test', Prefix=reader.PREFIX, MaxKeys=1000)
        return dict(IsTruncated=self.truncated, KeyCount=9,
                    Contents=[dict(Key=k, LastModified=stamp) for k in keys] +
                    [dict(Key='older', LastModified=stamp.replace(day=22))])

    def get_object(self, Bucket, Key):
        assert Bucket == 'test' and Key in keys
        self.body = io.BytesIO(self.data)
        return dict(Body=self.body, ContentLength=len(self.data), LastModified=stamp,
                    ResponseMetadata=dict(HTTPStatusCode=200))

class Ingest(unittest.TestCase):
    def test_window_and_scope(self):
        client = Store()
        selected = reader.discover(client,'test')
        self.assertEqual(selected, keys)
        guarded = []
        self.assertEqual(len(reader.read_pages(client,'test',selected,guarded.append)),8)
        self.assertEqual(guarded, keys)
        self.assertTrue(client.body.closed)
        client.truncated = True
        with self.assertRaises(ValueError):
            reader.discover(client,'test')

    def test_corruption_and_limits(self):
        client = Store()
        for data in [b'[]', b'x'*65537]:
            client.data = data
            with self.assertRaises(ValueError):
                reader.read_pages(client,'test',keys,lambda k: None)
            self.assertTrue(client.body.closed)
        for invalid in [keys[:-1], [keys[0]]*8, ['../wrong']+keys[1:]]:
            with self.assertRaises(ValueError):
                reader.read_pages(client,'test',invalid,self.fail)

    def test_checkpoint_is_authoritative_and_resumable(self):
        checkpoint = 'control/expense-r2-only-v1.json'
        revision = '7adbc64b-eef8-416d-8c8a-36537f512dcb'
        path = 'control/expense-ingest-v1/' + revision + '.json'
        manifest = dict(kind='expense_ingest', revision=revision, version=1,
                        entries=[dict(filename=keys[0], pageSha256=sha256(raw).hexdigest(), bytes=len(raw))])
        objects = {path:json.dumps(manifest).encode(), keys[0]:raw}
        ref = dict(revision=revision, sha256=sha256(objects[path]).hexdigest())
        guarded = []
        class Reader:
            def get_object(self, Bucket, Key):
                assert Bucket == 'test' and Key == guarded[-1]
                payload = objects[Key]
                return dict(Body=io.BytesIO(payload), ContentLength=len(payload), LastModified=stamp,
                            ResponseMetadata=dict(HTTPStatusCode=200))
        def poll(offset=0, prefix=''):
            return reader.updates(Reader(), 'test', guarded.append, offset, prefix)
        objects[checkpoint] = b'{"version":1}'
        self.assertEqual(poll()['groups'], [])
        self.assertEqual(guarded, [checkpoint])
        objects[checkpoint] = json.dumps(dict(version=1,publications=[ref])).encode()
        first = poll()
        self.assertEqual(guarded[-3:], [checkpoint,path,keys[0]])
        self.assertEqual(first['groups'][0]['manifest'], manifest)
        self.assertEqual(poll(1,first['prefix'])['groups'], [])
        self.assertEqual(guarded[-1],checkpoint)
        with self.assertRaises(ValueError):
            poll(1, '0'*64)
        objects[path] += b' '
        with self.assertRaises(ValueError):
            poll()
        objects[checkpoint] = b'{"version":1}'
        with self.assertRaises(ValueError):
            poll(1,first['prefix'])

    def test_list_guard(self):
        endpoint = 'https://example.invalid/bucket'
        url = endpoint+'?list-type=2&prefix='+reader.PREFIX+'&max-keys=1000&encoding-type=url'
        reader.guard_list(SimpleNamespace(method='GET',url=url),endpoint)
        for invalid in [url+'&prefix=other',url.replace('bucket','other'),url.replace(reader.PREFIX,''),
                        url.replace('1000','5000')]:
            with self.assertRaises(ValueError):
                reader.guard_list(SimpleNamespace(method='GET',url=invalid),endpoint)

if __name__ == '__main__':
    unittest.main()
