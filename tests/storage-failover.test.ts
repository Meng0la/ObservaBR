import {test} from 'node:test'
import assert from 'node:assert/strict'
import type pg from 'pg'
import {app} from '../apps/api/app.ts'
import {currentReplica,isDataUnavailable,packReplica,restoreReplica} from '../apps/api/storage-failover.ts'
const owner='123'
const fields={amount:null,raw_amount:null,financial_status:null,source_url:'https://www.camara.leg.br/a',api_url:'https://dadosabertos.camara.leg.br/api/v2/a',sha256:'a'.repeat(64),collected_at:'2026-06-01T00:00:00.000Z',verified_at:'2026-06-02T00:00:00.000Z',field:'/dados/0',collector_version:'1.0.0'}
const expenses=Array.from({length:30},(_,i)=>({...fields,kind:'expense',id:'exp'+i,owner,title:'Expense '+i,date:i===29?null:'2026-06-'+String(29-i).padStart(2,'0'),data:{month:6}}))
const person={...fields,kind:'politician',id:owner,owner:null,title:'Representante',date:null,data:{}}
const history=[{month:'2026-06',amount:'50.00',pending:2}]
const payload={version:1,owner,createdAt:new Date().toISOString(),person,expenses,history}
const data=packReplica(payload)
const pin={owner,sha256:data.sha256}
test('Replica integrity, freshness, and failure classification',()=>{
 const snapshot=restoreReplica(data.bytes,pin)
 assert.deepEqual(snapshot.expenses,expenses)
 assert.equal(currentReplica(snapshot,'999'),undefined)
 assert.equal(currentReplica(snapshot,owner,Date.now()+25*3600_000),undefined)
 assert.throws(()=>restoreReplica(Buffer.concat([data.bytes,Buffer.from('x')]),pin))
 assert.throws(()=>packReplica({...payload,expenses:[expenses[0],expenses[0]]}))
 assert.throws(()=>packReplica({...payload,expenses:[{...expenses[0],binary_document:'not public'}]}))
 assert.equal(isDataUnavailable({code:'57P01'}),true)
 assert.equal(isDataUnavailable({code:'42501'}),false)
})
test('Expense tab survives Supabase outage using only the exact verified scope; live resumes automatically',async t=>{
 let failure='',replicaAvailable=true
 const current={...expenses[0],title:'More recent'}
 const db={async query(stmt:string|{text:string},args:unknown[]){
  if(failure)throw Object.assign(Error('test DB error'),{code:failure})
  const sql=typeof stmt==='string'?stmt:stmt.text
  if(sql.includes('count(*)::int as total'))return {rows:[{total:1}]}
  if(sql.includes('as month,sum('))return {rows:history}
  if(sql.includes('from record_aliases'))return {rows:[]}
  if(sql.includes('from records')&&sql.includes('limit 25'))return {rows:[current]}
  if(sql.includes('from records'))return {rows:[args?.[0]==='politician'?person:current]}
  return {rows:[{}]}
 }} as unknown as pg.Pool
 const cache=restoreReplica(data.bytes,pin)
 const api=await app(db,undefined,undefined,o=>replicaAvailable?currentReplica(cache,o):undefined)
 t.after(()=>api.close())
 const path='/api/records?kind=expense&owner=123'
 const hit=()=>api.inject(path)
 const first=await hit()
 assert.deepEqual(first.json().items,[current])
 replicaAvailable=false
 assert.deepEqual((await hit()).json().items,[current]) // R2 failure while live PG is healthy
 failure='ECONNREFUSED'
 assert.equal((await hit()).statusCode,503) // both unavailable
 replicaAvailable=true
 const second=await hit()
 assert.equal(second.statusCode,200)
 assert.equal(second.headers['x-observa-data-mode'],'replica')
 assert.equal(second.headers['x-observa-snapshot-at'],payload.createdAt)
 assert.deepEqual(second.json(),{items:expenses.slice(0,25),total:30,page:1,pageSize:25})
 assert.deepEqual((await api.inject(path+'&page=2')).json().items,expenses.slice(25))
 assert.deepEqual((await api.inject(path+'&from=2026-06-28')).json().items,expenses.slice(0,2))
 for(const unsupported of [path+'&q=nome',path+'&sort=amount-desc',path+'&year=2026&month=6','/api/records?kind=expense','/api/history/999']){
  assert.equal((await api.inject(unsupported)).statusCode,503)
 }
 assert.deepEqual((await api.inject('/api/health')).json(),{status:'degraded',available:'replicated_expenses'})
 assert.deepEqual((await api.inject('/api/history/123')).json(),history)
 assert.deepEqual((await api.inject('/api/records/politician/123')).json(),person)
 assert.deepEqual((await api.inject('/api/records/expense/exp0')).json(),expenses[0])
 failure='42501'
 assert.equal((await hit()).statusCode,503)
 failure=''
 assert.deepEqual((await hit()).json().items,[current])
 assert.deepEqual((await api.inject('/api/health')).json(),{status:'ok'})
})
