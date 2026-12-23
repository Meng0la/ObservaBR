import {createHash} from 'node:crypto'
import {lookup} from 'node:dns/promises'
import {Agent,request} from 'node:https'
import {setTimeout as sleep} from 'node:timers/promises'
import ipaddr from 'ipaddr.js'
import {z} from 'zod'

export const source={
 id:'observabr-camara-v1',origin:'https://observabr.onrender.com',path:'/api/records',
 templates:{politician:'directory-name-v1',proposal:'proposal-author-v1',ballot:'nominal-record-v1'},
 maxQueries:21,maxAttempts:24,maxBytes:4*1024*1024,maxPageBytes:256*1024,
 durationMs:120_000,timeoutMs:20_000,intervalMs:1000,maxCostBRL:0
} as const
export const deputyId=z.string().regex(/^[1-9]\d{0,12}$/)
const querySchema=z.union([
 z.object({kind:z.literal('politician')}).strict(),
 z.object({kind:z.enum(['proposal','ballot']),owner:deputyId}).strict()
])
export type SearchQuery=z.infer<typeof querySchema>
const envelope=z.object({items:z.array(z.unknown()).max(25),page:z.literal(1),pageSize:z.literal(25),total:z.number().int().nonnegative()})
export type Page=z.infer<typeof envelope>&{url:string,sha256:string,readAt:string,template:string}
export interface SearchProvider {
 readonly name:string
 search(query:SearchQuery):Promise<Page>
 usage():{queries:number,attempts:number,bytes:number,hits:number,elapsedMs:number,failures:Record<string,number>,open:boolean}
}
export function indexUrl(input:SearchQuery){
 const query=querySchema.parse(input)
 const url=new URL(source.path,source.origin)
 url.searchParams.set('kind',query.kind)
 if(query.kind!=='politician')url.searchParams.set('owner',query.owner)
 url.searchParams.set('sort',query.kind==='politician'?'name-asc':'date-desc')
 url.searchParams.set('page','1')
 return url
}

type Cause='busy'|'budget'|'open'|'throttled'|'http'|'unavailable'|'contract'|'network'|'timeout'|'address'|'bytes'
export class SearchFailure extends Error {
 readonly reason:Cause
 constructor(reason:Cause){super(reason);this.reason=reason}
}
export type Transport=(url:URL,signal:AbortSignal,consume:(size:number)=>void)=>Promise<Buffer>
export function allowedAddress(address:string){
 return ipaddr.isValid(address)&&ipaddr.process(address).range()==='unicast'
}

// Always use the approved index. No URL from search results reaches this transport.
const readIndex:Transport=async(url,signal,consume)=>{
 const addresses=await lookup(url.hostname,{family:4,all:true})
 if(!addresses.length||!addresses.every(a=>allowedAddress(a.address)))throw new SearchFailure('address')
 signal.throwIfAborted()
 const proxy=process.env.OBSERVABR_HTTPS_PROXY
 const agent=proxy?new Agent({proxyEnv:{HTTPS_PROXY:proxy},keepAlive:false}):false
 return new Promise<Buffer>((resolve,reject)=>{
  const req=request(url,{
   family:4,signal,agent,lookup:proxy?undefined:(_host,_options,callback)=>callback(null,addresses[0].address,4),
   headers:{Accept:'application/json','Accept-Encoding':'identity','User-Agent':'ObservaBR/Intelligence-Pilot-v1'}
  },response=>{
   const status=response.statusCode
   const stop=(reason:Cause)=>{reject(new SearchFailure(reason));response.destroy()}
   if(status===429||response.headers['retry-after'])return stop('throttled')
   if(status===502||status===503||status===504)return stop('unavailable')
   if(status!==200)return stop('http')
   if(!/^application\/json(?:\s*;|$)/i.test(response.headers['content-type']??'')||
      (response.headers['content-encoding']??'identity')!=='identity'||response.headers['x-observa-data-mode'])return stop('contract')
   const chunks:Buffer[]=[]
   response.on('data',(chunk:Buffer)=>{
    try{consume(chunk.length);chunks.push(chunk)}catch{stop('bytes')}
   })
   response.on('error',reject)
   response.on('end',()=>resolve(Buffer.concat(chunks)))
  })
  req.on('error',reject)
  req.end()
 })
}

export class IndexProvider implements SearchProvider {
 readonly name=source.id
 #transport:Transport
 #now:()=>number
 #pause:(ms:number)=>Promise<void>
 #started:number
 #next=0
 #attempts=0
 #queries=0
 #bytes=0
 #hits=0
 #busy=false
 #open=false
 #failed=0
 #failures:Record<string,number>={}
 #cache=new Map<string,Page>()
 constructor(transport:Transport=readIndex,now=Date.now,pause=(ms:number)=>sleep(ms)){
  this.#transport=transport
  this.#now=now
  this.#pause=pause
  this.#started=now()
 }
 usage(){
  return {queries:this.#queries,attempts:this.#attempts,bytes:this.#bytes,hits:this.#hits,
   elapsedMs:this.#now()-this.#started,failures:{...this.#failures},open:this.#open}
 }
 async search(query:SearchQuery):Promise<Page>{
  const url=indexUrl(query)
  if(this.#busy)throw new SearchFailure('busy')
  const cached=this.#cache.get(url.href)
  if(cached){this.#hits++;return structuredClone(cached)}
  if(this.#open)throw new SearchFailure('open')
  if(this.#queries>=source.maxQueries)throw new SearchFailure('budget')
  this.#busy=true
  this.#queries++
  const deadline=this.#started+source.durationMs
  try{
   for(let attempt=0;;attempt++){
    if(this.#attempts>=source.maxAttempts||this.#bytes>=source.maxBytes||this.#next>=deadline)throw new SearchFailure('budget')
    if(this.#next>this.#now())await this.#pause(this.#next-this.#now())
    const remaining=deadline-this.#now()
    if(remaining<=0)throw new SearchFailure('budget')
    this.#next=this.#now()+source.intervalMs
    this.#attempts++
    let size=0
    const signal=AbortSignal.timeout(Math.min(source.timeoutMs,remaining))
    let aborted:()=>void=()=>{}
    try{
     const timeout=new Promise<never>((_,reject)=>{
      aborted=()=>reject(new SearchFailure('timeout'))
      signal.addEventListener('abort',aborted,{once:true})
     })
     const bytes=await Promise.race([this.#transport(url,signal,n=>{
      size+=n
      this.#bytes+=n
      if(size>source.maxPageBytes||this.#bytes>source.maxBytes)throw new SearchFailure('bytes')
     }),timeout])
     let record
     try{
      if(size!==bytes.length)throw new SearchFailure('contract')
      record=envelope.parse(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)))
      if(record.items.length!==Math.min(25,record.total))throw new SearchFailure('contract')
     }catch{throw new SearchFailure('contract')}
     const page={...record,url:url.href,template:source.templates[query.kind],
      sha256:createHash('sha256').update(bytes).digest('hex'),readAt:new Date(this.#now()).toISOString()}
     this.#cache.set(url.href,page)
     this.#failed=0
     return structuredClone(page)
    }catch(error){
     const reason=error instanceof SearchFailure?error.reason:signal.aborted?'timeout':'network'
     this.#failures[reason]=(this.#failures[reason]??0)+1
     this.#failed++
     const transient=reason==='network'||reason==='timeout'||reason==='unavailable'
     if(!transient||this.#failed>=3)this.#open=true
     if(this.#open||attempt>0)throw new SearchFailure(reason)
     this.#next=this.#now()+2*source.intervalMs
    }finally{signal.removeEventListener('abort',aborted)}
   }
  }finally{this.#busy=false}
 }
}

// Separate read budget for comparing institutional IDs. No individual profile fetches.
export async function directoryPages(transport:Transport=readIndex,pause=(ms:number)=>sleep(ms)){
 const pages=[]
 let bytes=0,total:number|undefined
 const deadline=Date.now()+90000
 for(let n=1;n<=24;n++){
  if(n>1)await pause(1000)
  const url=indexUrl({kind:'politician'})
  url.searchParams.set('page',String(n))
  const remaining=deadline-Date.now()
  if(remaining<=0)throw new SearchFailure('timeout')
  const signal=AbortSignal.timeout(Math.min(remaining,15000))
  let size=0
  const timeout=new Promise<never>((_,reject)=>signal.addEventListener('abort',()=>reject(new SearchFailure('timeout')),{once:true}))
  const raw=await Promise.race([transport(url,signal,chunk=>{
    size+=chunk
    bytes+=chunk
    if(size>128*1024||bytes>1024*1024)throw new SearchFailure('bytes')
  }),timeout])
  if(raw.length!==size)throw new SearchFailure('contract')
  const result=envelope.extend({page:z.literal(n),total:z.number().int().min(1).max(600)})
    .parse(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)))
  total??=result.total
  if(result.total!==total||result.items.length!==Math.min(25,total-25*(n-1)))throw new SearchFailure('contract')
  pages.push({...result,url:url.href,sha256:createHash('sha256').update(raw).digest('hex'),readAt:new Date().toISOString()})
  if(n*25>=total)return {pages,bytes}
 }
 throw new SearchFailure('budget')
}
