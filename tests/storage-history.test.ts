import {test} from 'node:test'
import assert from 'node:assert/strict'
import type pg from 'pg'
import {app} from '../apps/api/app.ts'
import {indexHistory} from '../apps/api/storage-history.ts'

const archived=[
 ['123','2026-03','10.00',0],['123','2026-04','20.00',0],
 ['123','2026-05',null,2],['123','2026-06','99.00',0],
 ['456','2026-03','100.00',0]
]
test('History endpoint serves only matching groups, preserving current and unavailable groups',async t=>{
 const live=[
  {month:'2026-03',amount:'10.00',pending:0},
  {month:'2026-04',amount:'21.00',pending:0},
  {month:'2026-05',amount:'0.00',pending:2},
  {month:'2026-07',amount:null,pending:1}
 ]
 const index=indexHistory(archived)
 const merged=index('123',live)
 assert.equal(merged.matches,1)
 assert.notEqual(merged.rows[0],live[0])
 assert.equal(merged.rows[1],live[1])
 const pool={async query(sql:string,args:string[]){
  assert.match(sql,/owner=\$1/)
  return {rows:args[0]==='123'?live:[]}
 }} as unknown as pg.Pool
 const api=await app(pool,index)
 t.after(()=>api.close())
 const hit=await api.inject('/api/history/123')
 assert.equal(hit.statusCode,200)
 assert.equal(hit.headers['server-timing'],'r2-history;desc="verified"')
 assert.deepEqual(hit.json(),live)
 const miss=await api.inject('/api/history/456')
 assert.equal(miss.statusCode,200)
 assert.equal(miss.headers['server-timing'],undefined)
 assert.deepEqual(miss.json(),[])
})
test('Corrupt archive index cannot be installed',()=>{
 assert.throws(()=>indexHistory([...archived,archived[0]]))
 assert.throws(()=>indexHistory([['123','2026-03',10,0]]))
 assert.throws(()=>indexHistory([['123','2026-03',null,-1]]))
 assert.throws(()=>indexHistory([['123','2026-13',null,1]]))
})
test('History endpoint retains the existing response while no archive is loaded',async t=>{
 const rows=[{month:'2026-03',amount:null,pending:2}]
 const api=await app({async query(){return {rows}}} as unknown as pg.Pool)
 t.after(()=>api.close())
 const response=await api.inject('/api/history/123')
 assert.equal(response.statusCode,200)
 assert.equal(response.headers['server-timing'],undefined)
 assert.deepEqual(response.json(),rows)
})
