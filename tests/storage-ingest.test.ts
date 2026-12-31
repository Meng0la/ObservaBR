import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {collectionUrl} from '../packages/collectors/camara/index.ts'
import {validateBatch,applyUpdates,dashboardArchive} from '../apps/api/storage-ingest.ts'
import {expenseFeed} from '../apps/api/storage-feed.ts'
import {round} from './fixtures/ingest-round.ts'

export const digest=(value:string|Buffer)=>createHash('sha256').update(value).digest('hex')
export const owner='999999'
export function fixture(){
 return Array.from({length:8},(_,i)=>{
  const page=i+1
  const url=collectionUrl({kind:'expense',owner,year:2026},page).href
  const records=Array.from({length:i===7?38:100},(_,j)=>({
   id:digest(String(i*100+j)),category:'Transporte de teste',month:page,date:'2026-0'+page+'-02',
   reportedNet:'10.00',gross:i===7&&j===37?'20.00':'10.00',withheld:'0',field:'/dados/'+j
  }))
  const payload=Buffer.from(JSON.stringify({version:1,source:'camara',kind:'expense',owner,year:2026,page,
   url,sourceSha256:digest('source'+page),next:true,records})+'\n')
  const filename='observabr-ingest-v1-camara-expense-'+owner+'-2026-p'+page+'-'+digest(payload)+'.json'
  return {key:filename,
   archivedAt:'2026-12-23T16:20:10Z',payload:payload.toString('base64')}
 })
}

function change(input:ReturnType<typeof fixture>,edit:(p:Record<string,any>)=>void){
 const file=input[0]
 const p=JSON.parse(Buffer.from(file.payload,'base64').toString())
 edit(p)
 const raw=Buffer.from(JSON.stringify(p))
 file.key=file.key.slice(0,-69)+digest(raw)+'.json'
 file.payload=raw.toString('base64')
 return input
}
test('valida as oito páginas e bloqueia troca de lote, corrupção e metadados indevidos',()=>{
 const input=fixture(),result=validateBatch(input)
 assert.equal(result.stats.candidates,738)
 assert.deepEqual(validateBatch(input,result.pin).stats,result.stats)
 assert.throws(()=>validateBatch(input.slice(1)))
 assert.throws(()=>validateBatch(input,'f'.repeat(64)))
 assert.throws(()=>validateBatch(input.toReversed()))
 for(const edit of [(p:any)=>p.url='https://example.org/',(p:any)=>p.records[0].supplier='privado',
    (p:any)=>p.records[0].gross='1.005',(p:any)=>p.records[0].month=13,
    (p:any)=>p.records.pop(),(p:any)=>p.records[1].field='/dados/0']){
  assert.throws(()=>validateBatch(change(fixture(),edit)))
 }
 input[0].archivedAt='2026-12-23T17:00:00Z'
 assert.throws(()=>validateBatch(input))
 const bad=fixture()
 bad[0].payload=bad[1].payload
 assert.throws(()=>validateBatch(bad))
})
test('conserva uma cópia idêntica e retém conflitos e famílias monetárias sem escolher valores',()=>{
 const {stats,pages}=validateBatch(change(fixture(),p=>{
  const rows=p.records
  rows[1].id=rows[0].id
  rows[3].id=rows[2].id
  rows[3].gross='11'
  rows[4].monetaryVariantOf=rows[5].id
 }))
 assert.deepEqual(stats,{projected:738,candidates:733,duplicates:1,quarantined:4})
 assert.equal(pages[0].rows.length,95)
 assert.equal(pages[0].rows[0].field,'/dados/0')
})

test('rodadas cumulativas deduplicam entre execuções e retêm conflitos sem alterar a visão anterior',async()=>{
 const base={batch:validateBatch(fixture()),offset:0,prefix:'',more:false}
 const a=applyUpdates(base,await round(0))
 const b=applyUpdates(a,await round(1))
 assert.equal(a.batch.stats.candidates,739)
 assert.equal(b.batch.stats.candidates,739)
 assert.equal(b.batch.stats.duplicates,1)
 const c=applyUpdates(b,await round(2,50,27))
 assert.equal(c.batch.stats.candidates,738)
 assert.equal(c.batch.stats.quarantined,2)
 assert.equal(a.batch.pages.at(-1)?.rows.length,1)
 assert.equal(base.batch.stats.candidates,738)
 const d=applyUpdates(c,await round(3,51))
 assert.equal(d.batch.stats.candidates,739)
 assert.equal(d.batch.pages.at(-1)?.run,'9003')
})

test('falha do leitor, lote adulterado ou falha SQL mantém a última revisão e repete o mesmo cursor',async()=>{
 const initial=validateBatch(fixture())
 const offsets:number[]=[]
 let mode='ok'
 const feed=expenseFeed({
  bootstrap:async()=>initial,
  update:async previous=>{
   offsets.push(previous.offset)
   if(mode==='offline')throw Error()
   const next=await round(previous.offset,previous.offset+10)
   if(mode==='corrupt')next.groups[0].manifest.entries[0].sourceSha256='c'.repeat(64)
   return applyUpdates(previous,next)
  },
  check:async batch=>{if(mode==='database')throw Error();return batch.stats.candidates}
 },{info(){},warn(){}})
 try{
  await Promise.all([feed.refresh(),feed.refresh()])
  assert.deepEqual(offsets,[0])
  const accepted=feed.read()
  assert.equal(accepted?.stats.candidates,739)
  for(mode of ['offline','corrupt','database']){
   await feed.refresh()
   assert.equal(feed.read(),accepted)
  }
  mode='ok'
  await feed.refresh()
  assert.deepEqual(offsets,[0,1,1,1,1])
  assert.equal(feed.read()?.stats.candidates,740)
 }finally{await feed.close()}
 await feed.refresh()
 assert.equal(offsets.length,5)
})

test('recusa prefixo divergente, época incorreta, página trocada ou recibo incompleto',async()=>{
 const base={batch:validateBatch(fixture()),offset:0,prefix:'',more:false}
 const valid=await round(0)
 assert.throws(()=>applyUpdates(base,{...valid,offset:1}))
 const current=applyUpdates(base,valid)
 assert.throws(()=>applyUpdates(current,{offset:1,prefix:'f'.repeat(64),groups:[],more:false}))
 for(const field of ['owner','year','filename','sourceRows','pageSha256','bytes','url','projectedRows']){
  const candidate=structuredClone(valid)
  const entry=candidate.groups[0].manifest.entries[0]
  entry[field]=field==='url'?'https://example.invalid/':null
  assert.throws(()=>applyUpdates(base,candidate))
 }
})

test('relógio automático consulta em cinco minutos, recupera fila em dez segundos e encerra sem nova leitura',async t=>{
 const initial=validateBatch(fixture())
 const first=await round(0)
 first.more=true
 const second=await round(1,51)
 let polls=0
 t.mock.timers.enable({apis:['setTimeout']})
 const feed=expenseFeed({
  bootstrap:async()=>initial,
  update:async previous=>{
   polls++
   return polls===1?applyUpdates(previous,first):polls===2?applyUpdates(previous,second):previous
  },
  check:async candidate=>candidate.stats.candidates
 },{info(){},warn(){}})
 const flush=()=>new Promise<void>(resolve=>setImmediate(resolve))
 await feed.refresh()
 assert.equal(polls,1)
 assert.equal(feed.status(),'loading')
 assert.equal(feed.read()?.stats.candidates,739)
 t.mock.timers.tick(10000)
 await flush()
 assert.equal(polls,2)
 assert.equal(feed.read()?.stats.candidates,740)
 t.mock.timers.tick(299999)
 await flush()
 assert.equal(polls,2)
 t.mock.timers.tick(1)
 await flush()
 assert.equal(polls,3)
 await feed.close()
 t.mock.timers.tick(300000)
 await flush()
 assert.equal(polls,3)
})

test('falha na primeira carga ou entre blocos preserva apenas progresso validado',async t=>{
 const initial=validateBatch(fixture())
 const first=await round(0)
 first.more=true
 const second=await round(1,51)
 let boot=true,fail=true
 const feed=expenseFeed({
  bootstrap:async()=>{if(boot)throw Error();return initial},
  update:async previous=>applyUpdates(previous,previous.offset?second:first),
  check:async candidate=>{
   if(fail&&candidate.stats.candidates===740)throw Error()
   return candidate.stats.candidates
  }
 },{info(){},warn(){}})
 t.after(()=>feed.close())
 assert.equal(feed.status(),'loading')
 await feed.refresh()
 assert.equal(feed.status(),'unavailable')
 assert.equal(feed.read(),null)
 boot=false
 await feed.refresh()
 assert.equal(feed.status(),'loading')
 const checked=feed.read()
 assert.equal(checked?.stats.candidates,739)
 await feed.refresh()
 assert.equal(feed.status(),'unavailable')
 assert.equal(feed.read(),checked)
 fail=false
 await feed.refresh()
 assert.equal(feed.status(),'ready')
 assert.equal(feed.read()?.stats.candidates,740)
})

test('o filtro mensal é posterior à quarentena inclusive entre competências',()=>{
 const batch=validateBatch(change(fixture(),p=>{
  p.records[0].id=digest('100') // conflito com o primeiro registro de fevereiro
  p.records[1].monetaryVariantOf=digest('101')
 }))
 for(const month of [1,2]){
  const ids=dashboardArchive(batch,2026,month).args[0] as string[]
  assert.equal(ids.length,98)
  for(const key of ['100','101','1'])assert.ok(!ids.includes(digest(key)))
 }
 assert.deepEqual(dashboardArchive(batch,2026,12).args,[])
})

test('virada UTC aceita a competência nova sem perder histórico ou trocar a data documental',async t=>{
 t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-31T23:59:59Z')})
 const base={batch:validateBatch(fixture()),offset:0,prefix:'',more:false}
 t.mock.timers.tick(1000)
 const next=applyUpdates(base,await round(0,50,25,2027))
 assert.equal(next.batch.stats.candidates,739)
 assert.equal(next.batch.pages[0].year,2026)
 assert.equal(next.batch.pages.at(-1)?.year,2027)
 assert.equal(next.batch.pages.at(-1)?.rows[0].date,'2026-09-01')
})
