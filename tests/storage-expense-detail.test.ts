import {test} from 'node:test'
import assert from 'node:assert/strict'
import type pg from 'pg'
import {app} from '../apps/api/app.ts'
import {packDetail,verifyDetail} from '../apps/api/storage-expense-detail.ts'
const id='a'.repeat(64)
const detail={kind:'expense',id,owner:'123',title:'Despesa teste',date:'2026-05-02',
 amount:'30.00',raw_amount:'30.00',financial_status:'source_consistent',
 data:{category:'Internet',source:{name:'Câmara'}},source_url:'https://www.camara.leg.br/example',
 api_url:'https://dadosabertos.camara.leg.br/api/v2/deputados/123/despesas',
 sha256:'b'.repeat(64),field:'/dados/0',collector_version:'1.0.0',
 collected_at:'2026-05-03T00:00:00.000Z',verified_at:'2026-05-03T00:00:00.000Z'}
const pack=packDetail(detail)
test('Detail archive rejects incorrect SHA, wrong ID, and unexpected fields',()=>{
 const pin={id,sha256:pack.sha256,mode:'compare'} as const
 assert.deepEqual(verifyDetail(pack.bytes,pin),detail)
 assert.throws(()=>verifyDetail(Buffer.concat([pack.bytes,Buffer.from(' ')]),pin))
 assert.throws(()=>verifyDetail(pack.bytes,{...pin,id:'c'.repeat(64)}))
 assert.throws(()=>packDetail({...detail,raw_document:'not part of this contract'}))
})
test('Existing public API uses both sources and never replaces a newer live record',async t=>{
 let live:undefined|typeof detail=detail
 let required=false, available=true, rejected=false
 const pool={async query(sql:string,args:unknown[]){
  if(sql.includes('from record_aliases'))return {rows:args[1]==='alias'? [{record_id:id}]:[]}
  if(rejected)throw Error('database unavailable')
  return {rows:live&&args[0]==='expense'&&args[1]===id?[live]:[]}
 }} as unknown as pg.Pool
 const api=await app(pool,undefined,key=>key===id?{required,detail:available?verifyDetail(pack.bytes,{id,sha256:pack.sha256,mode:'compare'}):undefined}:{required:false})
 t.after(()=>api.close())
 const get=(value=id,kind='expense')=>api.inject('/api/records/'+kind+'/'+value)
 const parity=await get('alias')
 assert.equal(parity.statusCode,200)
 assert.deepEqual(parity.json(),detail)
 assert.match(parity.headers['server-timing']?.toString()??'',/verified/)
 live={...detail,title:'Título corrigido'}
 const hot=await get()
 assert.deepEqual(hot.json(),live)
 assert.equal(hot.headers['server-timing'],undefined)
 live=undefined
 assert.equal((await get()).statusCode,404)
 required=true
 const cold=await get()
 assert.equal(cold.statusCode,200)
 assert.deepEqual(cold.json(),detail)
 assert.match(cold.headers['server-timing']?.toString()??'',/archived/)
 assert.equal((await get('unrelated')).statusCode,404)
 assert.equal((await get(id,'vote')).statusCode,404)
 rejected=true
 assert.equal((await get()).statusCode,503) // an outage is not archive membership
 rejected=false
 available=false
 assert.equal((await get()).statusCode,503)
})
