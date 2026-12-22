import {createHash} from 'node:crypto'
import {z} from 'zod'
import {collectionUrl} from '../collectors/camara/index.ts'
import {resolveIdentity,type Member} from './identity.ts'
import {deputyId,indexUrl,type Page,source} from './search.ts'

const evidence=z.object({
 id:z.string().max(160),owner:deputyId,
 title:z.string().trim().min(1).max(120).regex(/^[\p{L}\p{M}\d /.,ºª()-]+$/u),
 date:z.iso.date().nullable(),api_url:z.url().max(500),source_url:z.url().max(500),
 sha256:z.string().regex(/^[a-f0-9]{64}$/),field:z.string().regex(/^\/dados\/(?:0|[1-9]\d{0,3})$/),
 collected_at:z.iso.datetime({offset:true}),verified_at:z.iso.datetime({offset:true}),
 collector_version:z.string().regex(/^[a-zA-Z0-9._/-]{1,80}$/)
})
const proposal=evidence.extend({kind:z.literal('proposal'),data:z.object({proposalId:deputyId,year:z.number().int().min(1900).max(2100)})})
const ballot=evidence.extend({kind:z.literal('ballot'),data:z.object({
 voteId:z.string().regex(/^\d{1,14}-\d{1,10}$/),vote:z.string().max(120),registered:z.string().max(60).nullable(),
 deputy:z.string().min(1).max(120),party:z.string().max(50).nullable(),uf:z.string().max(2).nullable()
})})
const indexed=z.discriminatedUnion('kind',[proposal,ballot])
type RecordRow=z.infer<typeof indexed>
type Kind=RecordRow['kind']
type Reason='invalid_evidence'|'source_mismatch'|'query_mismatch'|'identity_conflict'|'projection_conflict'

function validSource(row:RecordRow){
 if(Date.parse(row.verified_at)<Date.parse(row.collected_at))return false
 if(row.kind==='ballot'){
  const {voteId,registered,vote}=row.data
  const expected=collectionUrl({kind:'ballot',owner:voteId,year:2026}).href
  return row.api_url===expected&&row.source_url===expected&&row.id===[voteId,row.owner,registered??vote].join(':')&&row.title===vote
 }
 const {proposalId,year}=row.data
 const page=Number(new URL(row.api_url).searchParams.get('pagina'))
 if(!Number.isSafeInteger(page)||page<1||page>100000)return false
 const expected=collectionUrl({kind:'proposal',owner:row.owner,year},page).href
 return row.id===proposalId+':'+row.owner&&row.api_url===expected&&
  (row.source_url===expected||row.source_url==='https://dadosabertos.camara.leg.br/api/v2/proposicoes/'+proposalId)
}

function project(row:RecordRow,page:Page,member:Member){
 const identity=resolveIdentity(member,row.kind==='ballot'?{
  id:row.owner,name:row.data.deputy,uf:row.data.uf??undefined,party:row.data.party??undefined,office:'deputy'
 }:{id:row.owner,office:'deputy'})
 const documentKey=row.kind==='proposal'?'proposal:'+row.data.proposalId:'vote:'+row.data.voteId
 const association=row.kind+':'+row.id
 const revision=createHash('sha256').update(JSON.stringify([association,row.api_url,row.field,row.sha256])).digest('hex')
 return {documentKey,association,revision,kind:row.kind,owner:row.owner,title:row.title,eventDate:row.date,
  relation:row.kind==='proposal'?'indexed_author':'nominal_record',identity,
  evidence:{source:row.source_url,api:row.api_url,field:row.field,sourcePageSha256:row.sha256,
   collectedAt:row.collected_at,verifiedAt:row.verified_at,collector:row.collector_version,
   indexPageSha256:page.sha256,indexUrl:page.url,readAt:page.readAt,template:page.template,extractor:source.id}}
}

type Entry=ReturnType<typeof project>
type Decision='confirmed'|'incorrect'|'unresolved'
type Review={revision:string,decision:Decision,at:string}
export class Catalog {
 #entries=new Map<string,Entry>()
 #quarantine:{indexHash:string,offset:number,reason:Reason}[]=[]
 #review=new Set<string>()
 #history:Review[]=[]
 #seen=0
 #duplicates=0
 #documents=new Set<string>()
 #associations=new Set<string>()

 inspect(member:Member,kind:Kind,page:Page){
  if(page.items.length>25||this.#seen+page.items.length>500)throw Error('document_budget')
  if(page.url!==indexUrl({kind,owner:member.id}).href||page.template!==source.templates[kind]||
   !/^[a-f0-9]{64}$/.test(page.sha256)||!z.iso.datetime().safeParse(page.readAt).success)throw Error('index_context')
  for(const [offset,raw] of page.items.entries()){
   this.#seen++
   const reject=(reason:Reason)=>this.#quarantine.push({indexHash:page.sha256,offset,reason})
   const parsed=indexed.safeParse(raw)
   if(!parsed.success){reject('invalid_evidence');continue}
   const row=parsed.data
   if(row.kind!==kind){reject('query_mismatch');continue}
   if(!validSource(row)){reject('source_mismatch');continue}
   const item=project(row,page,member)
   if(item.identity.status==='discarded'){reject('identity_conflict');continue}
   const previous=this.#entries.get(item.revision)
   if(previous){
    if(previous.title!==item.title||previous.eventDate!==item.eventDate||
       previous.evidence.source!==item.evidence.source||JSON.stringify(previous.identity)!==JSON.stringify(item.identity)){
     this.#review.add(item.revision)
     reject('projection_conflict')
    }else this.#duplicates++
    continue
   }
   if(item.identity.needsReview||this.#associations.has(item.association))this.#review.add(item.revision)
   this.#entries.set(item.revision,item)
   this.#associations.add(item.association)
   this.#documents.add(item.documentKey)
  }
 }

 // Local adjudication only. Keep the decision trail and never publish a record.
 review(revision:string,decision:Decision){
  if(!this.#entries.has(revision)||!['confirmed','incorrect','unresolved'].includes(decision))throw Error('review_input')
  this.#history.push({revision,decision,at:new Date().toISOString()})
  if(decision==='unresolved')this.#review.add(revision)
  else this.#review.delete(revision)
 }
 snapshot(){
  return structuredClone({entries:[...this.#entries.values()],quarantine:this.#quarantine,
   review:[...this.#review],history:this.#history})
 }
 metrics(){
  const latest=new Map(this.#history.map(r=>[r.revision,r.decision]))
  const judged=[...latest].filter(([key,d])=>d!=='unresolved'&&!this.#review.has(key)&&this.#entries.get(key)?.identity.status==='confirmed')
  const incorrect=judged.filter(([,d])=>d==='incorrect').length
  const reasons:Partial<Record<Reason,number>>={}
  for(const {reason} of this.#quarantine)reasons[reason]=(reasons[reason]??0)+1
  return {
   inspected:this.#seen,documents:this.#documents.size,associations:this.#associations.size,revisions:this.#entries.size,
   duplicates:this.#duplicates,quarantined:this.#quarantine.length,reasons,pendingReview:this.#review.size,
   matchedById:[...this.#entries.values()].filter(i=>i.identity.status==='confirmed').length,
   reviewedConfirmedCandidates:judged.length,falsePositives:judged.length?incorrect:null,
   reviewedPrecision:judged.length?(judged.length-incorrect)/judged.length:null,
   projectedBytes:Buffer.byteLength(JSON.stringify(this.snapshot()))
  }
 }
}
