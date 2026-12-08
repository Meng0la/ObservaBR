import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import type {FastifyBaseLogger} from 'fastify'

type HistoryRow={month:string,amount:string|null,pending:number}
type HistoryLookup=(owner:string,live:HistoryRow[])=>{rows:HistoryRow[],matches:number}
const execute=promisify(execFile)
const maxOutput=2*1024*1024

export function indexHistory(raw:unknown){
 if(!Array.isArray(raw)||raw.length<1||raw.length>50000)throw Error('Invalid history length')
 const owners=new Map<string,Map<string,HistoryRow>>()
 for(const row of raw){
  if(!Array.isArray(row)||row.length!==4)throw Error('Invalid history row')
  const [owner,month,amount,pending]=row
  if(typeof owner!=='string'||!/^[1-9][0-9]{0,13}$/.test(owner)||
     typeof month!=='string'||!/^202[3-6]-(0[1-9]|1[0-2])$/.test(month)||
     (amount!==null&&(typeof amount!=='string'||!/^-?[0-9]{1,38}\.[0-9]{2}$/.test(amount)))||
     !Number.isInteger(pending)||pending<0||pending>10000)throw Error('Invalid history values')
  let months=owners.get(owner)
  if(!months){months=new Map();owners.set(owner,months)}
  if(months.has(month))throw Error('Duplicate history month')
  months.set(month,{month,amount,pending})
 }
 const lookup:HistoryLookup=(owner,live)=>{
  const months=owners.get(owner)
  if(!months)return {rows:live,matches:0}
  let matches=0
  // PostgreSQL decides membership and freshness on this request. Never append archived-only groups.
  const rows=live.map(row=>{
   const cached=months.get(row.month)
   if(cached&&cached.amount===row.amount&&cached.pending===row.pending){
    matches++
    return cached
   }
   return row
  })
  return {rows,matches}
 }
 return lookup
}

export function createHistoryCanary(env:NodeJS.ProcessEnv=process.env){
 const abort=new AbortController()
 let ready:HistoryLookup|undefined, task:Promise<void>|undefined
 const lookup:HistoryLookup=(owner,live)=>ready?.(owner,live)??{rows:live,matches:0}
 return {
  lookup,
  start(log:FastifyBaseLogger){
   if(task||abort.signal.aborted||env.R2_HISTORY_CANARY!=='true'||!env.R2_HISTORY_PARTITIONS)return
   // Avoid competing with the other startup diagnostics on the free instance.
   if(env.R2_SHADOW_ENABLED==='true'||env.R2_CACHE_ENABLED==='true'){
    log.warn('R2_HISTORY_CANARY_SKIPPED')
    return
   }
   task=(async()=>{
    try{
     const {stdout}=await execute('/usr/bin/python3',['scripts/storage/history_canary.py'],{
      env:{PATH:'/usr/bin:/bin',LANG:'C.UTF-8',PYTHONPATH:'/opt/observabr-storage',
       AWS_CONFIG_FILE:'/dev/null',AWS_SHARED_CREDENTIALS_FILE:'/dev/null',AWS_EC2_METADATA_DISABLED:'true',
       R2_ENDPOINT:env.R2_ENDPOINT,R2_BUCKET:env.R2_BUCKET,R2_REGION:env.R2_REGION,
       R2_ACCESS_KEY_ID:env.R2_ACCESS_KEY_ID,R2_SECRET_ACCESS_KEY:env.R2_SECRET_ACCESS_KEY,
       R2_HISTORY_PARTITIONS:env.R2_HISTORY_PARTITIONS},
      signal:abort.signal,timeout:90_000,maxBuffer:maxOutput})
     const rows=JSON.parse(stdout)
     if(!abort.signal.aborted){
      ready=indexHistory(rows)
      log.info({groups:rows.length},'R2_HISTORY_CANARY_READY')
     }
    }catch{
     if(!abort.signal.aborted)log.warn('R2_HISTORY_CANARY_UNAVAILABLE')
    }
   })()
  },
  async close(){
   abort.abort()
   await task
   ready=undefined
  }
 }
}
export type {HistoryLookup,HistoryRow}
