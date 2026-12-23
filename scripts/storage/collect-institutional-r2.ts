import {createHash,randomUUID} from 'node:crypto'
import {z} from 'zod'
import {collectionUrl,configureCollectionBudget,CollectionBudgetExceeded,parsePage,readCollectionPage,type Task} from '../../packages/collectors/camara/index.ts'
import {r2InstitutionalCheckpoint,r2PageWriter} from '../../packages/scout/r2-first.ts'
import type {StoredObject} from './ingest-manifest.ts'

const maxBytes=128*1024*1024
const maxPages=16_384
const pagesPerRun=4
const manifestReserve=16*1024
const sourceLimit=2*1024*1024
const id=z.string().regex(/^[1-9]\d{0,12}$/)
const voteId=z.string().regex(/^\d{1,14}-\d{1,10}$/)
const digest=z.string().regex(/^[a-f0-9]{64}$/)
const pageNo=z.number().int().min(1).max(100000)
const yearNo=z.number().int().min(2023).max(2100)
const pointer=z.object({revision:z.string().uuid(),sha256:digest}).strict()
const cursor=z.object({
 version:z.literal(1),years:z.array(yearNo).min(1).max(4),yearIndex:z.number().int().min(0).max(3),
 lane:z.number().int().min(0).max(5),currentRoster:pageNo.nullable(),roster:pageNo.nullable(),
 owners:z.array(id).max(1200),ownerIndex:z.number().int().min(0).max(1200),ownerPage:pageNo,
 proposal:pageNo.nullable(),voteMonth:z.number().int().min(0).max(12),votePage:pageNo,
 pendingBallots:z.array(voteId).max(100),pages:z.number().int().min(0).max(maxPages),
 bytes:z.number().int().min(0).max(maxBytes),publications:z.array(pointer).max(maxPages)
}).strict().refine(c=>new Set(c.years).size===c.years.length&&c.yearIndex<c.years.length&&
 new Set(c.owners).size===c.owners.length&&c.ownerIndex<=c.owners.length&&
 new Set(c.pendingBallots).size===c.pendingBallots.length&&c.publications.length<=c.pages,'Checkpoint inconsistente')
type Cursor=z.infer<typeof cursor>
type Work={task:Task,page:number,lane:number}
type Page=Awaited<ReturnType<typeof projectInstitutionalPage>>
type Ports={
 read:()=>Promise<{etag:string,body:unknown}|null>
 save:(body:Cursor,etag:string|null)=>Promise<void>
 fetch:(task:Task,page:number)=>Promise<Page>
 write:(file:StoredObject)=>Promise<void>
}
const sha=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex')

function newYear(years:number[],yearIndex:number,now:Date){
 const year=years[yearIndex]!
 return {years,yearIndex,lane:0,currentRoster:year===now.getUTCFullYear()?1:null,roster:1,
  owners:[],ownerIndex:0,ownerPage:1,proposal:1,voteMonth:year===now.getUTCFullYear()?now.getUTCMonth()+1:12,
  votePage:1,pendingBallots:[]}
}
function yearsFor(now:Date){return [...new Set([now.getUTCFullYear(),now.getUTCFullYear()-1,2023,2024])].filter(y=>y>=2023&&y<=now.getUTCFullYear())}
function nextWork(c:Cursor,excluded=new Set<number>()):Work|null{
 const year=c.years[c.yearIndex]!
 for(let n=0;n<6;n++){
  const lane=(c.lane+n)%6
  if(excluded.has(lane))continue
  if(lane===0&&c.currentRoster)return {lane,task:{kind:'politician',year},page:c.currentRoster}
  if(lane===1&&c.roster)return {lane,task:{kind:'politician',year,roster:'period'},page:c.roster}
  if(lane===2&&c.proposal)return {lane,task:{kind:'proposal',year},page:c.proposal}
  if(lane===3&&c.ownerIndex<c.owners.length)return {lane,task:{kind:'proposal',year,owner:c.owners[c.ownerIndex]},page:c.ownerPage}
  // Only page through more votes after the current bounded nominal queue is served.
  if(lane===4&&c.voteMonth&&!c.pendingBallots.length)return {lane,task:{kind:'vote',year,month:c.voteMonth},page:c.votePage}
  if(lane===5&&c.pendingBallots.length)return {lane,task:{kind:'ballot',year,owner:c.pendingBallots[0]},page:1}
 }
 return null
}
function advance(c:Cursor,w:Work,p:Page):Cursor{
 const next=p.next?w.page+1:null
 const update={...c,lane:(w.lane+1)%6}
 switch(w.lane){
  case 0:return {...update,currentRoster:next}
  case 1:return {...update,roster:next,owners:[...new Set([...c.owners,...p.ids.map(v=>id.parse(v))])]}
  case 2:return {...update,proposal:next}
  case 3:return {...update,ownerIndex:next?c.ownerIndex:c.ownerIndex+1,ownerPage:next??1}
  case 4:return {...update,voteMonth:next?c.voteMonth:c.voteMonth-1,votePage:next??1,pendingBallots:p.ids.map(v=>voteId.parse(v))}
  case 5:return {...update,pendingBallots:c.pendingBallots.slice(1)}
  default:throw Error('Fila inválida')
 }
}

export async function projectInstitutionalPage(task:Task,page:number,read=readCollectionPage){
 if(task.kind==='expense')throw Error('Despesas usam o coletor próprio')
 const expected=collectionUrl(task,page).href
 const source=await read(task,page)
 if(source.page!==page||source.url!==expected||!source.raw.length||source.raw.length>sourceLimit)throw Error('Resposta fora do recorte')
 const parsed=parsePage(source.raw,task,page,expected)
 const limit=task.kind==='ballot'?1200:100
 if(parsed.sourceRows>limit||(parsed.next&&(task.kind==='ballot'||parsed.sourceRows===0)))throw Error('Paginação institucional inválida')
 const ids=parsed.records.map(r=>r.id)
 if(task.kind==='politician')ids.forEach(v=>id.parse(v))
 if(task.kind==='proposal'&&parsed.records.some(r=>Number(r.data.year)!==task.year))throw Error('Ano de proposição fora do recorte')
 if(task.kind==='vote'&&parsed.records.some(r=>r.date&&r.date.slice(0,7)!==task.year+'-'+String(task.month).padStart(2,'0')))throw Error('Data da votação fora do recorte')
 if(task.kind==='vote')ids.forEach(v=>voteId.parse(v))
 // Private evidence, never a public payload: original bytes and the approved
 // collector's projection are preserved together; every record keeps its field.
 const sourceSha256=sha(source.raw)
 const payload={version:1,source:'camara',task,page,url:expected,next:parsed.next,sourceSha256,
  rawBase64:source.raw.toString('base64'),observations:parsed.observations,records:parsed.records}
 const bytes=Buffer.from(JSON.stringify(payload)+'\n')
 const hash=sha(bytes)
 return {filename:'institutional-ingest-v1/'+task.kind+'/'+task.year+'/'+hash+'.json',bytes,sha256:hash,
  sourceSha256,rows:parsed.sourceRows,projected:parsed.records.length,next:parsed.next,ids}
}

export async function runInstitutionalR2(p:Ports,deadline:number,now=new Date()){
 const checkpoint=await p.read()
 let c=checkpoint?cursor.parse(checkpoint.body):cursor.parse({version:1,...newYear(yearsFor(now),0,now),pages:0,bytes:0,publications:[]})
 if(c.years.some(y=>y>now.getUTCFullYear()))throw Error('Checkpoint no futuro')
 const receipts:{task:Task,page:number,filename:string,sha256:string,sourceSha256:string,bytes:number,rows:number,projected:number,next:boolean,confirmedAt:string}[]=[]
 let status='ok'
 let failed=false
 const deferred=new Set<number>()
 let phase='source'
 while(receipts.length<pagesPerRun){
  if(Date.now()>=deadline-90_000){status='time_guard';break}
  if(c.pages>=maxPages||c.bytes+manifestReserve>=maxBytes){status='storage_guard';break}
  let work=nextWork(c,deferred)
  if(!work){
   if(deferred.size)break
   const next=c.yearIndex+1
   c=cursor.parse({...c,...(next===c.years.length?newYear(yearsFor(now),0,now):newYear(c.years,next,now))})
   work=nextWork(c)
   if(!work)throw Error('Fila vazia')
  }
  try{
   phase='source'
   const file=await p.fetch(work.task,work.page)
   if(sha(file.bytes)!==file.sha256||!digest.safeParse(file.sourceSha256).success)throw Error('Hash inválido')
   if(c.bytes+file.bytes.length+manifestReserve>maxBytes){status='storage_guard';break}
   const following=cursor.parse({...advance(c,work,file),pages:c.pages+1,bytes:c.bytes+file.bytes.length})
   phase='archive'
   await p.write(file)
   receipts.push({task:work.task,page:work.page,filename:file.filename,sha256:file.sha256,sourceSha256:file.sourceSha256,
    bytes:file.bytes.length,rows:file.rows,projected:file.projected,next:file.next,confirmedAt:new Date().toISOString()})
   c=following
  }catch(error){
   if(phase==='source'&&error instanceof CollectionBudgetExceeded){status='request_guard';break}
   failed=true;status='interrupted'
   // A failed source must not make the other lanes starve. It does not advance
   // its page, and the run reports a failure even when later lanes succeed.
   if(phase==='source'){deferred.add(work.lane);continue}
   break
  }
 }
 if(receipts.length){
  const revision=randomUUID()
  const manifest={version:1,kind:'institutional_ingest',revision,previous:c.publications.at(-1)??null,
   commit:/^[a-f0-9]{40}$/.test(process.env.GITHUB_SHA??'')?process.env.GITHUB_SHA:null,status,failedLanes:[...deferred],receipts}
  const bytes=Buffer.from(JSON.stringify(manifest)+'\n')
  if(bytes.length>manifestReserve)throw Error('Manifesto excedeu o limite')
  const hash=sha(bytes)
  await p.write({filename:'control/institutional-ingest-v1/'+revision+'.json',bytes,sha256:hash})
  // Only a successful conditional save makes these receipts authoritative.
  await p.save(cursor.parse({...c,bytes:c.bytes+bytes.length,publications:[...c.publications,{revision,sha256:hash}]}),checkpoint?.etag??null)
 }
 const kinds=Object.fromEntries(['politician','proposal','vote','ballot'].map(k=>[k,receipts.filter(r=>r.task.kind===k).reduce((n,r)=>n+r.rows,0)]))
 return {status,failed,failedLanes:[...deferred],phase:failed?(deferred.size?'source':phase):null,pages:receipts.length,rows:receipts.reduce((n,r)=>n+r.rows,0),kinds,
  archivedBytes:c.bytes,archivedPages:c.pages,manifestSha256:c.publications.at(-1)?.sha256??null}
}

if(import.meta.main){
 const deadline=Date.now()+240_000
 configureCollectionBudget({deadline:deadline-90_000,maxRequests:12,maxBytes:6*1024*1024,attemptTimeoutMs:[30_000,40_000,50_000]})
 try{
  const checkpoint=r2InstitutionalCheckpoint()
  const result=await runInstitutionalR2({...checkpoint,fetch:projectInstitutionalPage,write:r2PageWriter()},deadline)
  console.log('OBSERVABR_R2_INSTITUTIONAL_SUMMARY='+JSON.stringify(result))
  if(result.failed||result.status==='storage_guard'||!result.pages)process.exitCode=1
 }catch{
  console.error('R2_INSTITUTIONAL_FAILED; nenhuma escrita no Supabase; checkpoint não confirmado preservado')
  process.exitCode=1
 }finally{configureCollectionBudget()}
}
