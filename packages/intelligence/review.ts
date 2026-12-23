import {createHash} from 'node:crypto'
import {closeSync,existsSync,lstatSync,mkdirSync,openSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {fileURLToPath} from 'node:url'
import {z} from 'zod'
import type {Catalog} from './catalog.ts'
import type {runPilot} from '../../scripts/intelligence/pilot.ts'

type Report=Awaited<ReturnType<typeof runPilot>>
type Snapshot=ReturnType<Catalog['snapshot']>
const hash=z.string().regex(/^[a-f0-9]{64}$/)
const decision=z.object({
 run:hash,revision:hash,expected:z.number().int().nonnegative(),request:z.uuid(),reference:hash,
 result:z.enum(['confirmed','incorrect','unresolved']),
 reason:z.enum(['official_id','different_person','source_conflict','insufficient_evidence'])
}).strict().refine(d=>d.result==='confirmed'?d.reason==='official_id':
 d.result==='incorrect'?d.reason==='different_person':d.reason==='source_conflict'||d.reason==='insufficient_evidence')
type Decision=z.infer<typeof decision>
type Event=Decision&{actor:string,at:string,sequence:number}
const digest=(value:string)=>createHash('sha256').update(value).digest('hex')

export function privatePath(name:'reviews.sqlite'|'speeches.sqlite'='reviews.sqlite'){
 if(name!=='reviews.sqlite'&&name!=='speeches.sqlite')throw Error('invalid_storage')
 const root=fileURLToPath(new URL('../../.tools',import.meta.url))
 const directory=join(root,'intelligence')
 const file=join(directory,name)
 for(const dir of [root,directory]){
  if(!existsSync(dir))mkdirSync(dir,{mode:0o700})
  const info=lstatSync(dir)
  if(!info.isDirectory()||info.isSymbolicLink())throw Error('unsafe_directory')
  if(dir===directory&&process.getuid&&(info.uid!==process.getuid()||(info.mode&0o077)!==0))throw Error('permissions')
 }
 if(!existsSync(file))closeSync(openSync(file,'wx',0o600))
 const info=lstatSync(file)
 if(!info.isFile()||info.nlink!==1||info.isSymbolicLink()||
  (process.getuid&&(info.uid!==process.getuid()||(info.mode&0o077)!==0)))throw Error('permissions')
 return file
}

// Only an operator on the local machine can open this file. There is no HTTP handler.
export class ReviewOffice {
 #db:DatabaseSync
 constructor(file=privatePath()){
  this.#db=new DatabaseSync(file,{allowExtension:false})
  this.#db.exec('PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000')
  this.#db.exec('CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY, captured TEXT NOT NULL, payload TEXT NOT NULL) STRICT')
  this.#db.exec('CREATE TABLE IF NOT EXISTS events(request TEXT PRIMARY KEY, run TEXT NOT NULL REFERENCES runs(id), revision TEXT NOT NULL, sequence INTEGER NOT NULL, payload TEXT NOT NULL, UNIQUE(run, revision, sequence)) STRICT')
 }
 close(){this.#db.close()}
 save(report:Report,snapshot:Snapshot){
  if(report.metrics.revisions!==snapshot.entries.length||snapshot.history.length)throw Error('invalid_snapshot')
  const payload=JSON.stringify({report,snapshot})
  const id=digest(payload)
  this.#db.prepare('INSERT INTO runs(id,captured,payload) VALUES(?,?,?) ON CONFLICT(id) DO NOTHING').run(id,report.readAt,payload)
  return id
 }
 list(){
  return this.#db.prepare('SELECT id,captured FROM runs ORDER BY captured DESC,id DESC LIMIT 50').all()
 }
 #load(run:string){
  const row=this.#db.prepare('SELECT payload FROM runs WHERE id=?').get(hash.parse(run))
  if(typeof row?.payload!=='string'||digest(row.payload)!==run)throw Error('snapshot_integrity')
  return JSON.parse(row.payload) as {report:Report,snapshot:Snapshot}
 }
 view(run:string){
  const {report,snapshot}=this.#load(run)
  const history=this.#db.prepare('SELECT payload FROM events WHERE run=? ORDER BY sequence,request').all(run)
   .map(row=>JSON.parse(String(row.payload)) as Event)
  const latest=new Map(history.map(e=>[e.revision,e]))
  const candidates=snapshot.entries.map(entry=>{
   const event=latest.get(entry.revision)
   const pending=event?event.result==='unresolved':snapshot.review.includes(entry.revision)
   return {...entry,pending,sequence:event?.sequence??0,decision:event?.result??null}
  })
  const judged=candidates.filter(item=>item.identity.status==='confirmed'&&(item.decision==='confirmed'||item.decision==='incorrect'))
  const wrong=judged.filter(item=>item.decision==='incorrect').length
  const queue=candidates.filter(item=>item.pending)
  const overview={run,readAt:report.readAt,usage:report.usage,coverage:report.coverage,completeQueries:report.completeQueries,
   processingMs:report.processingMs,providerCostBRL:report.providerCostBRL,originalMetrics:report.metrics,
   current:{pending:queue.length,events:history.length,reviewedConfirmedCandidates:judged.length,
    falsePositives:judged.length?wrong:null,reviewedPrecision:judged.length?(judged.length-wrong)/judged.length:null}}
  return {overview,candidates,queue,quarantine:snapshot.quarantine,history}
 }
 decide(input:Decision){
  const value=decision.parse(input)
  // Operational attribution only. The OS account and directory ACL remain the trust boundary.
  const profile=process.getuid?String(process.getuid()):homedir()
  if(!profile)throw Error('permissions')
  const actor=digest('observabr-review-v1/'+profile)
  this.#db.exec('BEGIN IMMEDIATE')
  try{
   const prior=this.#db.prepare('SELECT payload FROM events WHERE request=?').get(value.request)
   if(prior){
    const event=JSON.parse(String(prior.payload)) as Event
    if(event.actor!==actor||Object.keys(value).some(k=>event[k as keyof Decision]!==value[k as keyof Decision]))
     throw Error('request_conflict')
    this.#db.exec('COMMIT')
    return event
   }
   const item=this.view(value.run).candidates.find(c=>c.revision===value.revision)
   if(!item)throw Error('unknown_revision')
   if(item.sequence!==value.expected)throw Error('stale_review')
   const event:Event={...value,actor,sequence:item.sequence+1,at:new Date().toISOString()}
   this.#db.prepare('INSERT INTO events(request,run,revision,sequence,payload) VALUES(?,?,?,?,?)')
    .run(event.request,event.run,event.revision,event.sequence,JSON.stringify(event))
   this.#db.exec('COMMIT')
   return event
  }catch(error){this.#db.exec('ROLLBACK');throw error}
 }
}
