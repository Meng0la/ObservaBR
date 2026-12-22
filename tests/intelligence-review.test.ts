import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {ReviewOffice} from '../packages/intelligence/review.ts'
import {Catalog} from '../packages/intelligence/catalog.ts'
import {IndexProvider} from '../packages/intelligence/search.ts'
import {runPilot} from '../scripts/intelligence/pilot.ts'
import {command} from '../scripts/intelligence/admin.ts'

async function fixture(){
 const directory=Array.from({length:10},(_,i)=>({
  kind:'politician',id:String(i+1),title:'Deputada Teste',data:{uf:i===1?'RS':'MG',party:i===1?'B':'A'}
 }))
 const url='https://dadosabertos.camara.leg.br/api/v2/votacoes/12-1/votos'
 const row={kind:'ballot',owner:'1',id:'12-1:1:Sim',title:'Sim',date:'2026-01-13',
  data:{voteId:'12-1',vote:'Sim',deputy:'Deputada Teste',party:null,uf:null,registered:null},
  api_url:url,source_url:url,sha256:'a'.repeat(64),field:'/dados/0',collected_at:'2026-02-01T00:00:00Z',
  verified_at:'2026-02-02T00:00:00Z',collector_version:'v1'}
 const catalog=new Catalog()
 let time=Date.parse('2026-02-03T00:00:00Z')
 const report=await runPilot(new IndexProvider(async(u,_signal,consume)=>{
  const items=u.searchParams.get('kind')==='politician'?directory:
   u.searchParams.get('kind')==='ballot'&&u.searchParams.get('owner')==='1'?
    [row,{...row,sha256:'b'.repeat(64)},{unsafe:'secret'}]:[]
  const raw=Buffer.from(JSON.stringify({items,total:items.length,page:1,pageSize:25}))
  consume(raw.length)
  return raw
 },()=>time,async ms=>{time+=ms}),catalog)
 return {report,snapshot:catalog.snapshot()}
}

test('fila privada sobrevive a reabertura, preserva versões e registra decisões idempotentes',async t=>{
 const root=mkdtempSync(join(tmpdir(),'observabr-review-'))
 const file=join(root,'review.sqlite')
 const {report,snapshot}=await fixture()
 const first=new ReviewOffice(file)
 const run=first.save(report,snapshot)
 assert.equal(first.save(report,snapshot),run)
 assert.equal(first.list().length,1)
 first.close()
 const office=new ReviewOffice(file)
 t.after(()=>{office.close();rmSync(root,{recursive:true,force:true})})
 const item=office.view(run).queue[0]
 assert.ok(item)
 assert.equal(office.view(run).overview.current.reviewedPrecision,null)
 const request=randomUUID()
 const args=['decide',run,item.revision,'0','incorrect','different_person','a'.repeat(64),request]
 const event=command(office,args)
 assert.deepEqual(command(office,args),event)
 assert.throws(()=>command(office,[...args.slice(0,6),'b'.repeat(64),request]),/request_conflict/)
 assert.throws(()=>command(office,[...args.slice(0,-1),randomUUID()]),/stale_review/)
 assert.equal(office.view(run).queue.length,0)
 assert.equal(office.view(run).overview.current.falsePositives,1)
 command(office,['decide',run,item.revision,'1','unresolved','source_conflict','c'.repeat(64),randomUUID()])
 assert.equal(office.view(run).queue.length,1)
 assert.equal(office.view(run).overview.current.falsePositives,null)
 command(office,['decide',run,item.revision,'2','confirmed','official_id','c'.repeat(64),randomUUID()])
 assert.equal(office.view(run).history.length,3)
 assert.equal(office.view(run).overview.current.reviewedPrecision,1)
 assert.deepEqual(command(office,['status',run]),office.view(run).overview)
 assert.equal(office.view(run).overview.originalMetrics.pendingReview,1)
 assert.doesNotMatch(JSON.stringify(command(office,['quarantine',run])),/secret/)
 assert.doesNotMatch(JSON.stringify(command(office,['history',run])),/Deputada Teste/)
})

test('CLI administrativa rejeita contextos e referências inválidas sem gravar decisão',async t=>{
 const office=new ReviewOffice(':memory:')
 t.after(()=>office.close())
 const {report,snapshot}=await fixture()
 const run=office.save(report,snapshot)
 const item=office.view(run).queue[0]
 for(const input of [
  ['decide',run,item.revision,'0','confirmed','different_person','a'.repeat(64),randomUUID()],
  ['decide',run,item.revision,'0','confirmed','official_id','http://localhost/',randomUUID()],
  ['decide',run,'b'.repeat(64),'0','confirmed','official_id','a'.repeat(64),randomUUID()],
  ['status','../office'],['publish',run]
 ])assert.throws(()=>command(office,input))
 assert.deepEqual(office.view(run).history,[])
})
