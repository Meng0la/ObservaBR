import {test} from 'node:test'
import assert from 'node:assert/strict'
import {archiveTarget} from '../scripts/storage/archive-real.ts'
test('Archive target limits login, project, session port and verified TLS',()=>{
 const prefix='postgresql://observabr_archive_login.ajhvfqqooqamnoqxqnvh:fixture@aws-0-test.pooler.supabase.com'
 assert.equal(archiveTarget(prefix+':5432/postgres?sslmode=verify-full','live').database,'postgres')
 for(const invalid of [prefix+':6543/postgres?sslmode=verify-full',prefix+':5432/postgres?sslmode=require',
  prefix+':5432/postgres?sslmode=verify-full&options=bad',
  prefix.replace('observabr_archive_login','postgres')+':5432/postgres?sslmode=verify-full',
  prefix.replace('ajhvfqqooqamnoqxqnvh','other')+':5432/postgres?sslmode=verify-full'])
  assert.throws(()=>archiveTarget(invalid,'live'))
 assert.throws(()=>archiveTarget(prefix+':5432/postgres?sslmode=verify-full','fixture'))
 assert.equal(archiveTarget('postgresql://observabr_archive_fixture:fixture@127.0.0.1:55555/archive_source','fixture').port,55555)
})
