import {createHash} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import type {FastifyBaseLogger,FastifyReply} from 'fastify'
import type pg from 'pg'
import {z} from 'zod'
const run=promisify(execFile)
const digest=z.string().regex(/^[a-f0-9]{64}$/)
const ownerId=z.string().regex(/^[1-9]\d{0,13}$/)
const snapshotLimit=8*1024*1024
const maxAge=24*60*60*1000
const money=z.string().regex(/^-?\d{1,38}(\.\d{1,2})?$/).nullable()
const record=z.object({kind:z.enum(['expense','politician']),id:z.string().min(1).max(250),
 owner:z.string().max(250).nullable(),date:z.iso.date().nullable(),title:z.string(),data:z.record(z.string(),z.json()),
 amount:money,raw_amount:money,financial_status:z.enum(['pending','verified','source_consistent']).nullable(),
 source_url:z.url({protocol:/^https$/}),api_url:z.url({protocol:/^https$/}).refine(v=>v.startsWith('https://dadosabertos.camara.leg.br/api/v2/')),
 sha256:digest,collected_at:z.iso.datetime(),verified_at:z.iso.datetime(),field:z.string(),collector_version:z.string()
}).strict()
const history=z.object({month:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),amount:z.string().regex(/^-?\d+(\.\d{1,2})?$/).nullable(),pending:z.number().int().nonnegative()}).strict()
const snapshot=z.object({version:z.literal(1),owner:ownerId,createdAt:z.iso.datetime(),
 person:record,expenses:z.array(record).max(4000),history:z.array(history).max(480)}).strict().superRefine((v,c)=>{
  if(v.person.id!==v.owner||v.person.kind!=='politician'||v.expenses.some(r=>r.kind!=='expense'||r.owner!==v.owner)||
   new Set(v.expenses.map(r=>r.id)).size!==v.expenses.length||new Set(v.history.map(r=>r.month)).size!==v.history.length)
   c.addIssue({code:'custom',message:'Snapshot de representante inconsistente'})
 })
export const mirrorPin=z.object({owner:ownerId,sha256:digest}).strict()
type Pin=z.infer<typeof mirrorPin>
type Snapshot=z.infer<typeof snapshot>
type ListQuery={kind?:string,owner?:string,q:string,sort?:string,voteId?:string,vote?:string,uf?:string,party?:string,from?:string,to?:string,year?:number,month?:number,category?:string,page:number}
export function packReplica(payload:unknown){
 const parsed=snapshot.parse(JSON.parse(JSON.stringify(payload)))
 const bytes=Buffer.from(JSON.stringify(parsed)+'\n')
 if(bytes.length>snapshotLimit)throw Error('Cópia acima do limite')
 return {bytes,owner:parsed.owner,sha256:createHash('sha256').update(bytes).digest('hex')}
}
export function restoreReplica(bytes:Buffer,pin:Pin){
 if(!bytes.length||bytes.length>snapshotLimit||createHash('sha256').update(bytes).digest('hex')!==pin.sha256)throw Error('Cópia inválida')
 const parsed=snapshot.parse(JSON.parse(bytes.toString('utf8')))
 if(parsed.owner!==pin.owner)throw Error('Escopo inválido')
 return parsed
}
export function replicaEligible(q:ListQuery){
 return q.kind==='expense'&&!!q.owner&&!q.q&&!q.voteId&&!q.vote&&!q.uf&&!q.party&&!q.year&&!q.month&&!q.category&&(!q.sort||q.sort==='date-desc')
}
export function pageFromReplica(replica:Snapshot,q:ListQuery){
 if(!replicaEligible(q)||q.owner!==replica.owner)return undefined
 // SQL already ordered the snapshot (including its database collation).
 const rows=replica.expenses.filter(r=>(!q.from||!!r.date&&r.date>=q.from)&&(!q.to||!!r.date&&r.date<=q.to))
 return {items:rows.slice((q.page-1)*25,q.page*25),total:rows.length}
}
export function isDataUnavailable(error:unknown){
 const e=error as {code?:string,message?:string}
 return !!e && (/^(?:08\w{3}|57P0[123]|53300|57014|ECONNREFUSED|ECONNRESET|EPIPE|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|ENOTFOUND)$/.test(e?.code??'')||
   /^(Query read timeout|Connection terminated unexpectedly|timeout exceeded when trying to connect|Connection terminated due to connection timeout)$/.test(e?.message??''))
}
export function markReplica(reply:FastifyReply,replica:Snapshot){
 reply.header('X-Observa-Data-Mode','replica')
 reply.header('X-Observa-Snapshot-At',replica.createdAt)
 reply.header('Cache-Control','no-store')
}
export type ReadReplica=(owner?:string)=>Snapshot|undefined
export function currentReplica(value:Snapshot|undefined,owner?:string,now=Date.now()){
 if(!value||(owner!==undefined&&value.owner!==owner))return undefined
 const age=now-Date.parse(value.createdAt)
 return age>=-60_000&&age<=maxAge?value:undefined
}
export async function availabilityQuery<T extends pg.QueryResultRow>(db:pg.Pool,text:string,values:unknown[],covered:boolean){
 return covered?db.query<T>({text,values,query_timeout:1800} as pg.QueryConfig):db.query<T>(text,values)
}
export function createReadReplica(env:NodeJS.ProcessEnv=process.env){
 const abort=new AbortController()
 let active:Snapshot|undefined,task:Promise<void>|undefined
 return {
  read:(owner?:string)=>currentReplica(active,owner),
  start(log:FastifyBaseLogger){
   if(task||abort.signal.aborted||!env.R2_REPLICA_PIN)return
   task=(async()=>{try{
    const pin=mirrorPin.parse(JSON.parse(env.R2_REPLICA_PIN!))
    const {stdout}=await run('/usr/bin/python3',['scripts/storage/read_owner_replica.py'],{encoding:'buffer',
     env:{PATH:'/usr/bin:/bin',LANG:'C.UTF-8',PYTHONPATH:'/opt/observabr-storage',
      AWS_CONFIG_FILE:'/dev/null',AWS_SHARED_CREDENTIALS_FILE:'/dev/null',AWS_EC2_METADATA_DISABLED:'true',
      R2_ENDPOINT:env.R2_ENDPOINT,R2_BUCKET:env.R2_BUCKET,R2_REGION:env.R2_REGION,R2_ACCESS_KEY_ID:env.R2_ACCESS_KEY_ID,
      R2_SECRET_ACCESS_KEY:env.R2_SECRET_ACCESS_KEY,R2_REPLICA_PIN:JSON.stringify(pin)},
     timeout:25000,maxBuffer:snapshotLimit,signal:abort.signal})
    const value=restoreReplica(stdout,pin)
    if(!currentReplica(value))throw Error('Snapshot expirado')
    if(!abort.signal.aborted){active=value;log.info({records:value.expenses.length},'R2_OWNER_REPLICA_READY')}
   }catch{if(!abort.signal.aborted)log.warn('R2_OWNER_REPLICA_UNAVAILABLE')}})()
  },
  async close(){abort.abort();await task;active=undefined}
 }
}
