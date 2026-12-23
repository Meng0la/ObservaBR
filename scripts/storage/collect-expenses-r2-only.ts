import {buildManifest,describePage,manifestLimit,type Receipt,type StoredObject} from './ingest-manifest.ts'
import {randomUUID} from 'node:crypto'
import initialRoster from './camara-expense-roster-2026.json' with {type:'json'}
import {z} from 'zod'
import {CollectionBudgetExceeded,configureCollectionBudget,readCollectionPage} from '../../packages/collectors/camara/index.ts'
import {r2ExpenseCheckpoint,r2PageWriter} from '../../packages/scout/r2-first.ts'
import {collectExpensePage} from './collect-expense-page.ts'

const maxBytes=256*1024*1024
const maxPages=32768
const pagesPerRun=8
const ownerSchema=z.string().regex(/^[1-9]\d{0,12}$/)
const publication=z.object({revision:z.string().uuid(),sha256:z.string().regex(/^[a-f0-9]{64}$/)}).strict()
const cursorSchema=z.object({
 publications:z.array(publication).max(maxPages).optional(),
 version:z.literal(1),revision:z.string().uuid(),year:z.number().int().min(2026).max(2100),
 owners:z.array(ownerSchema).max(1200),index:z.number().int().min(0),page:z.number().int().min(1).max(100000),
 bytes:z.number().int().min(0).max(maxBytes),pages:z.number().int().min(0).max(maxPages)
}).strict().refine(c=>new Set(c.owners).size===c.owners.length&&c.index<=c.owners.length&&(c.index<c.owners.length||c.page===1),'Checkpoint inconsistente')
type Cursor=z.infer<typeof cursorSchema>
type Archive=Awaited<ReturnType<typeof collectExpensePage>>
type Ports={
 read:()=>Promise<{etag:string,body:unknown}|null>
 save:(body:Cursor,etag:string|null)=>Promise<void>
 roster:(year:number)=>Promise<string[]>
 bootstrap?:(year:number)=>string[]|null
 fetch:(owner:string,year:number,page:number)=>Promise<Archive>
 write:(file:Archive)=>Promise<void>
 singlePage?:true
 writeManifest?:(file:StoredObject)=>Promise<void>
}

export async function runR2Only(p:Ports,year:number,deadline:number){
 const checkpoint=await p.read()
 const initial:Cursor=checkpoint?cursorSchema.parse(checkpoint.body):{
  version:1,revision:randomUUID(),year,owners:[],index:0,page:1,bytes:0,pages:0
 }
 if(initial.year>year)throw Error('Ano do checkpoint está no futuro')
 const reserve=p.writeManifest?manifestLimit:0
 if(initial.bytes+reserve>=maxBytes||initial.pages>=maxPages)return {status:'storage_guard',pages:0,rows:0}
 let c=initial
 if(c.index===c.owners.length){
  const owners=(!checkpoint?p.bootstrap?.(year):null)??await p.roster(year)
  if(!owners.length)throw Error('Lista oficial de deputados vazia')
  c=cursorSchema.parse({...c,year,owners,index:0,page:1})
 }
 const start=c
 const entries:Receipt[]=[]
 let pages=0,rows=0
 let failure:Error|undefined
 let status='ok'
 try{
  while(pages<(p.singlePage?1:pagesPerRun)&&c.index<c.owners.length){
   if(Date.now()>=deadline-(p.writeManifest?120_000:60_000)){status='time_guard';break}
   const file=await p.fetch(c.owners[c.index],c.year,c.page).catch(error=>{
    // Only a failed source read can defer a page; R2 write/readback still fails closed.
    if(pages>0&&isTransientSourceFailure(error))return null
    throw error
   })
   if(!file){status='source_deferred';break}
   if(c.bytes+file.bytes.length+reserve>maxBytes||c.pages>=maxPages){status='storage_guard';break}
   const receipt=p.writeManifest?describePage(file,c.owners[c.index],c.year,c.page):null
   await p.write(file)
   if(receipt)entries.push({...receipt,readBackAt:new Date().toISOString()})
   c={...c,index:file.next?c.index:c.index+1,page:file.next?c.page+1:1,bytes:c.bytes+file.bytes.length,pages:c.pages+1}
   pages++;rows+=file.rows
  }
 }catch(error){
  if(error instanceof CollectionBudgetExceeded)status='request_guard'
  else failure=Error('Coleta R2 interrompida; a última página sem confirmação não foi avançada',{cause:error})
 }
 let manifest:StoredObject|undefined
 if(pages>0){
  const revision=randomUUID()
  if(p.writeManifest){
   manifest=buildManifest(revision,checkpoint?initial.revision:null,start,c,entries,failure?'interrupted':status)
   // The revision becomes authoritative only after the conditional checkpoint write.
   await p.writeManifest(manifest)
   // Only a successful conditional save makes the new manifest visible. Keep the
   // complete prefix so a restarted reader can catch up without listing drafts.
   c={...c,bytes:c.bytes+manifest.bytes.length,
    publications:[...(c.publications??[]),{revision,sha256:manifest.sha256}]}
  }
  await p.save(cursorSchema.parse({...c,revision}),checkpoint?.etag??null)
 }
 if(failure)throw failure
 return {status,pages,rows,year:c.year,archivedBytes:c.bytes,archivedPages:c.pages,
  ...(manifest?{manifestSha256:manifest.sha256,manifestBytes:manifest.bytes.length,
   sourceRows:entries.reduce((n,e)=>n+e.sourceRows,0)}:{})}
}

const rosterEnvelope=z.object({
 dados:z.array(z.object({id:z.union([z.number().int().positive(),z.string()])})).max(100),
 links:z.array(z.object({rel:z.string()}))
})

export function rosterPage(raw:Buffer){
 const data=rosterEnvelope.parse(JSON.parse(raw.toString('utf8')))
 return {ids:data.dados.map(row=>ownerSchema.parse(String(row.id))),next:data.links.some(link=>link.rel==='next')}
}

async function roster(year:number){
 const task={kind:'politician',roster:'period',year} as const
 const ids=new Set<string>()
 for(let page=1;page<=12;page++){
  const data=await readCollectionPage(task,page)
  const result=rosterPage(data.raw)
  for(const id of result.ids)ids.add(id)
  if(!result.next)return [...ids].sort((a,b)=>Number(a)-Number(b))
 }
 throw Error('Cadastro excedeu o limite de páginas; coleta não avançou')
}

type Stage='checkpoint_read'|'roster'|'source_page'|'archive_write_readback'|'manifest_write_readback'|'checkpoint_save'
function safeFailure(error:unknown):string{
 for(let depth=0;depth<4&&error instanceof Error;depth++,error=error.cause){
  const code=(error as {code?:unknown}).code
  if(typeof code==='string'&&/^(EAI_AGAIN|ENOTFOUND|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EHOSTUNREACH|ABORT_ERR)$/.test(code))return code
  if(error instanceof CollectionBudgetExceeded)return 'source_budget'
  if(error.name==='AbortError'||error.name==='TimeoutError')return 'source_timeout'
  if(/^Câmara HTTP [1-5][0-9]{2}$/.test(error.message))return error.message
  if(/^(Competência inválida|Chaves ambíguas na página da Câmara|Envelope da Câmara inválido|Página fora do recorte|Quantidade fora do recorte)$/.test(error.message))return error.message
 }
 return 'no_detail'
}

function isTransientSourceFailure(error:unknown){
 return /^(?:source_timeout|ABORT_ERR|EAI_AGAIN|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EHOSTUNREACH|Câmara HTTP (?:429|500|502|503|504))$/.test(safeFailure(error))
}

if(import.meta.main){
 const deadline=Date.now()+240_000
 const enableManifest=process.env.OBSERVABR_R2_MANIFEST_ENABLED==='true'
 // Extra time for the manifest HEAD, conditional PUT and readback. No new source requests.
 configureCollectionBudget({deadline:deadline-(enableManifest?120_000:60_000),maxRequests:22,maxBytes:6*1024*1024,attemptTimeoutMs:[30_000,40_000,50_000]})
 let failedStage:Stage|undefined
 let failedReason:string|undefined
 const traced=async<T>(stage:Stage,read:()=>Promise<T>)=>{
  try{return await read()}catch(error){
   failedStage=stage
   failedReason=safeFailure(error)
   throw error
  }
 }
 const checkpoint=r2ExpenseCheckpoint(),write=r2PageWriter()
 try{
  const result=await runR2Only({
   bootstrap:year=>year===initialRoster.year&&Date.now()>=Date.parse(initialRoster.checkedOn)&&Date.now()-Date.parse(initialRoster.checkedOn)<14*86400_000?initialRoster.owners:null,
   read:()=>traced('checkpoint_read',checkpoint.read),
   save:(body,etag)=>traced('checkpoint_save',()=>checkpoint.save(body,etag)),
   roster:year=>traced('roster',()=>roster(year)),
   fetch:(owner,year,page)=>traced('source_page',()=>collectExpensePage(owner,year,page,readCollectionPage,true,true)),
   writeManifest:enableManifest?file=>traced('manifest_write_readback',()=>write(file)):undefined,
   write:file=>traced('archive_write_readback',()=>write(file))
  },new Date().getUTCFullYear(),deadline)
  console.log('OBSERVABR_R2_ONLY_SUMMARY='+JSON.stringify(result))
  if(result.status==='source_deferred')console.warn('::warning::Coleta parcial: '+(failedReason??'source_unavailable')+'; a próxima execução retoma a página não confirmada.')
  if(result.status==='storage_guard')process.exitCode=1
 }catch{
  console.error('R2_ONLY_FAILED stage='+ (failedStage??'state_validation')+' reason='+(failedReason??'no_detail')+'; nenhuma escrita no Supabase')
  process.exitCode=1
 }finally{configureCollectionBudget()}
}
