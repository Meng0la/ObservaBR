import {createHash} from 'node:crypto'
import {z} from 'zod'
import {collectionUrl,type readCollectionPage} from '../collectors/camara/index.ts'
import {Catalog} from './catalog.ts'
import {uf,type Member} from './identity.ts'
import {deputyId,SearchFailure,type SearchProvider} from './search.ts'

export const limits={reference:513,batchSize:10,maxPages:7,maxRequests:9,
 maxBytes:1024*1024,maxPageBytes:160*1024,deadlineMs:230_000,maxInputBytes:512*1024} as const
const version='camara-current-roster-v1'
const current={kind:'politician',year:new Date().getUTCFullYear()} as const
const digest=z.string().regex(/^[a-f0-9]{64}$/)
const name=z.string().trim().min(1).max(120).regex(/^[\p{L}\p{M} .’'–-]+$/u)
const party=z.string().trim().min(1).max(45).regex(/^[\p{L}\p{M} .\d/-]+$/u)
const row=z.object({id:deputyId,name:name.nullable(),party:party.nullable(),uf:uf.nullable(),uriMatches:z.boolean()}).strict()
const envelope=z.object({
 dados:z.array(z.object({id:z.union([z.number().int().positive(),deputyId]),nome:z.unknown(),
  siglaUf:z.unknown(),siglaPartido:z.unknown(),uri:z.unknown()})).min(1).max(100),
 links:z.array(z.object({rel:z.string().max(40),href:z.string().max(512).optional()})).max(20)
})
const page=z.object({number:z.number().int().positive(),url:z.string().max(250),sha256:digest,
 readAt:z.iso.datetime(),bytes:z.number().int().min(1).max(limits.maxPageBytes),
 rows:z.array(row).min(1).max(100),next:z.boolean()}).strict()
const census=z.object({version:z.literal(version),pages:z.array(page).min(1).max(limits.maxPages)}).strict()
type Census=z.infer<typeof census>
const sha=(data:Buffer|string)=>createHash('sha256').update(data).digest('hex')
const pageUrl=(n:number)=>collectionUrl(current,n).href

function validateRoster(input:unknown){
 const snapshot=census.parse(input)
 let bytes=0
 for(const [i,p] of snapshot.pages.entries()){
  bytes+=p.bytes
  if(p.number!==i+1||p.url!==pageUrl(i+1)||p.next!==(i<snapshot.pages.length-1)||
     (p.next&&p.rows.length!==100)||bytes>limits.maxBytes)throw Error('incomplete_roster')
 }
 return snapshot
}

// Only bounded pages of the undated institutional directory. Never follow URLs in links.
export async function readRoster(read:typeof readCollectionPage){
 const pages:Census['pages']=[]
 let bytes=0
 for(let number=1;number<=limits.maxPages;number++){
  const {raw,url,page:received}=await read(current,number)
  bytes+=raw.length
  if(received!==number||url!==pageUrl(number)||raw.length>limits.maxPageBytes||bytes>limits.maxBytes)
   throw Error('invalid_source')
  const body=envelope.parse(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)))
  const nextLinks=body.links.filter(l=>l.rel==='next')
  const next=nextLinks.length===1
  if(nextLinks.length>1||(next&&body.dados.length!==100))throw Error('incomplete_roster')
  if(next){
   const target=new URL(nextLinks[0].href??'')
   if(target.origin!=='https://dadosabertos.camara.leg.br'||target.pathname!=='/api/v2/deputados'||
     target.searchParams.get('pagina')!==String(number+1)||target.username||target.password||target.hash)
    throw Error('invalid_source')
  }
  const rows=body.dados.map(person=>{
   const id=deputyId.parse(String(person.id))
   return {id,name:name.safeParse(person.nome).data??null,party:party.safeParse(person.siglaPartido).data??null,
    uf:uf.safeParse(person.siglaUf).data??null,uriMatches:person.uri==='https://dadosabertos.camara.leg.br/api/v2/deputados/'+id}
  })
  pages.push({number,url,sha256:sha(raw),readAt:new Date().toISOString(),bytes:raw.length,rows,next})
  if(!next)return validateRoster({version,pages})
 }
 throw Error('incomplete_roster')
}

function prepare(input:unknown){
 const snapshot=validateRoster(input)
 const byId=new Map<string,Member|null>()
 let observations=0
 for(const p of snapshot.pages){
  for(const {id,name,uf,party,uriMatches} of p.rows){
   observations++
   // Repeated IDs can indicate a change during pagination. Keep every observation for review.
   byId.set(id,!byId.has(id)&&name&&uf&&party&&uriMatches?{id,name,uf,party}:null)
  }
 }
 const ids=[...byId.keys()].sort((a,b)=>Number(a)-Number(b))
 const batches=[]
 for(let i=0;i<ids.length;i+=limits.batchSize)batches.push(ids.slice(i,i+limits.batchSize))
 const rosterSha256=sha(JSON.stringify(snapshot))
 const pending=ids.filter(id=>!byId.get(id))
 const summary={rosterSha256,reference:limits.reference,uniqueIds:ids.length,observations,
  difference:ids.length-limits.reference,repeatObservations:observations-ids.length,
  needsReview:pending,batchCount:batches.length,batches}
 return {snapshot,byId,summary}
}

export function planRoster(input:unknown){
 return prepare(input).summary
}

export async function runRosterBatch(input:unknown,expected:string,count:number,batch:number,provider:SearchProvider){
 const {byId,summary}=prepare(input)
 if(digest.parse(expected)!==summary.rosterSha256||count!==summary.uniqueIds)throw Error('snapshot_mismatch')
 if(!Number.isSafeInteger(batch)||batch<1||batch>summary.batchCount)throw Error('invalid_batch')
 const ids=summary.batches[batch-1]
 const catalog=new Catalog()
 const queries=[]
 const pending:string[]=[]
 for(const owner of ids){
  const member=byId.get(owner)
  if(!member){pending.push(owner);continue}
  for(const kind of ['proposal','ballot'] as const){
   const query={kind,owner}
   try{
    const result=await provider.search(query)
    catalog.inspect(member,kind,result)
    queries.push({...query,rows:result.items.length,indexHash:result.sha256,readAt:result.readAt,totalAtRead:result.total})
   }catch(error){
    if(!(error instanceof SearchFailure))throw error
    queries.push({...query,failure:error.reason})
   }
  }
 }
 return {mode:'dry-run',rosterSha256:summary.rosterSha256,uniqueIds:summary.uniqueIds,
  batch,batchCount:summary.batchCount,ids,pending,queries,usage:provider.usage(),metrics:catalog.metrics(),
  completeQueries:pending.length===0&&queries.every(q=>!('failure' in q)),published:0,persistedBytes:0}
}

export function compareDirectory(snapshot:unknown,rows:unknown[]){
 const {summary}=prepare(snapshot)
 const official=new Set(summary.batches.flat())
 const indexed=new Map<string,string>()
 for(const item of rows){
  const row=z.object({kind:z.literal('politician'),id:deputyId,
   data:z.object({rosterMode:z.enum(['current','period']).nullish()})}).parse(item)
  if(indexed.has(row.id))throw Error('unstable_directory')
  indexed.set(row.id,row.data.rosterMode??'unknown')
 }
 const onlyInIndex=[...indexed].filter(([id])=>!official.has(id)).map(([id,mode])=>({id,mode}))
 const onlyInCensus=[...official].filter(id=>!indexed.has(id))
 return {rosterSha256:summary.rosterSha256,census:official.size,indexed:indexed.size,
  inBoth:official.size-onlyInCensus.length,onlyInIndex,onlyInCensus,
  historicalInCensus:[...official].filter(id=>indexed.get(id)==='period'),
  needsReview:summary.needsReview,write:false}
}

// Link each discrepancy to the observed field. Missing rows have no invented pointer.
type DirectoryPage={page:number,items:unknown[],url:string,sha256:string,readAt:string}
export function reviewDirectory(snapshot:Census,pages:DirectoryPage[]){
 const report=compareDirectory(snapshot,pages.flatMap(page=>page.items))
 const differences=new Set([...report.onlyInCensus,...report.onlyInIndex.map(row=>row.id)])
 const pending=new Set([...differences,...report.historicalInCensus,...report.needsReview])
 const reference=(page:Pick<DirectoryPage,'url'|'sha256'|'readAt'>,number:number,field:string)=>
  ({page:number,field,url:page.url,sha256:page.sha256,readAt:page.readAt})
 const indexed=pages.flatMap(page=>page.items.map((item,i)=>({
  id:z.object({id:deputyId}).parse(item).id,source:reference(page,page.page,'/items/'+i+'/id')
 })))
 const official=snapshot.pages.flatMap(page=>page.rows.map((row,i)=>({
  id:row.id,source:reference(page,page.number,'/dados/'+i+'/id')
 })))
 const review=[...pending].sort((a,b)=>Number(a)-Number(b)).map(id=>({
  id,official:official.filter(row=>row.id===id).map(row=>row.source),
  indexed:indexed.filter(row=>row.id===id).map(row=>row.source)
 }))
 return {...report,sameIds:differences.size===0,review}
}
