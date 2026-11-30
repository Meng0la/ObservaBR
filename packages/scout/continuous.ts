import type pg from 'pg'
import {generalBatch,type BatchConfig} from './general-batch.ts'

export type ContinuousConfig={
 batch:BatchConfig
 syncBatch:BatchConfig
 maxBatches:number
 maxTasks:number
 maxRequests:number
 maxSeconds:number
 intervalSeconds:number
 maxBackoffSeconds:number
}
export type BatchResult=Awaited<ReturnType<typeof generalBatch>>
export type ContinuousResult={mode:'BACKFILL'|'SYNC';status:'complete'|'budget'|'interrupted'|'waiting';batches:number;tasks:number;requests:number;records:number;newRecords:number;updatedRecords:number;evidenceDocuments:number;failures:number;permanentFailures:number;temporalCoverage:BatchResult['temporalCoverage'];durationMs:number;runs:string[]}

export function validateContinuous(c:ContinuousConfig){
 const limits:[string,number,number,number][]=[
  ['max-batches',c.maxBatches,1,100],['global-max-tasks',c.maxTasks,1,10000],
  ['global-max-requests',c.maxRequests,1,10000],['global-max-seconds',c.maxSeconds,1,21600],
  ['interval-seconds',c.intervalSeconds,0,300],['max-backoff-seconds',c.maxBackoffSeconds,1,1800]
 ]
 for(const [name,value,min,max] of limits)if(!Number.isSafeInteger(value)||value<min||value>max)throw Error(`Parâmetro --${name} deve ser um inteiro entre ${min} e ${max}; recebido: ${String(value)}`)
}

export async function backfillState(db:pg.PoolClient,c:BatchConfig){
 const result=await db.query(`select count(*)::int as pending,
  count(*) filter(where j.due_at<=now())::int as ready,
  greatest(0,coalesce(extract(epoch from min(j.due_at) filter(where j.due_at>now())),0))::int as wait_seconds
 from collection_jobs j
 left join collection_cycles active on active.id=j.cycle_id
 cross join lateral(select coalesce(active.mode,case when exists(
  select 1 from collection_cycles prior where prior.job_key=j.key and prior.completed_at is not null
 ) then 'refresh' else 'backfill' end) as mode) lane
 where j.kind=any($1::text[]) and j.task->>'year'=any($2::text[])
  and j.status in ('queued','failed','done') and lane.mode='backfill'
  and ($3::text is null or j.kind<>'vote' or j.task->>'month'=$3)
  and ($4::text is null or j.task->>'owner'=$4)`,[c.kinds,(c.years??[c.year]).map(String),c.month==null?null:String(c.month),c.owner??null])
 return result.rows[0] as {pending:number;ready:number;wait_seconds:number}
}

const delay=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms))
export async function continuousCollection(db:pg.PoolClient,c:ContinuousConfig,shouldStop=()=>false,run=generalBatch,wait=delay){
 validateContinuous(c)
 const started=Date.now(),deadline=started+c.maxSeconds*1000
 const total:ContinuousResult={mode:'BACKFILL',status:'complete',batches:0,tasks:0,requests:0,records:0,newRecords:0,updatedRecords:0,evidenceDocuments:0,failures:0,permanentFailures:0,temporalCoverage:[],durationMs:0,runs:[]}
 let consecutiveFailures=0
 while(!shouldStop()){
  const state=await backfillState(db,c.batch)
  const mode=state.pending>0?'BACKFILL':'SYNC';total.mode=mode
  if(mode==='BACKFILL'&&!state.ready){
   const remaining=Math.floor((deadline-Date.now())/1000)
   if(remaining<=0){total.status='budget';break}
   const seconds=Math.min(state.wait_seconds||c.intervalSeconds,c.maxBackoffSeconds,remaining)
   if(seconds<=0){total.status='waiting';break}
   await wait(seconds*1000);continue
  }
  const remainingTasks=Math.min(100,c.maxTasks-total.tasks)
  const remainingRequests=Math.min(100,c.maxRequests-total.requests)
  const remainingSeconds=Math.min(600,Math.floor((deadline-Date.now())/1000))
  if(total.batches>=c.maxBatches||remainingTasks<1||remainingRequests<1||remainingSeconds<1){total.status='budget';break}
  const base=mode==='BACKFILL'?c.batch:c.syncBatch
  const result=await run(db,{...base,maxTasks:Math.min(base.maxTasks,remainingTasks),maxRequests:Math.min(base.maxRequests,remainingRequests),maxSeconds:Math.min(base.maxSeconds,remainingSeconds)},undefined,shouldStop)
  total.batches++;total.tasks+=result.tasks;total.requests+=result.requests;total.records+=result.records
  total.newRecords+=result.newRecords;total.updatedRecords+=result.updatedRecords;total.evidenceDocuments+=result.evidenceDocuments;total.failures+=result.failures;total.permanentFailures=Math.max(total.permanentFailures,result.permanentFailures);total.temporalCoverage=result.temporalCoverage;total.runs.push(result.runId)
  console.log(JSON.stringify({event:'batch',mode,index:total.batches,...result}))
  if(shouldStop()||result.status==='interrupted'){total.status='interrupted';break}
  if(mode==='SYNC'){total.status=result.status==='capacity'?'budget':'complete';break}
  consecutiveFailures=result.failures>0&&result.records===0?consecutiveFailures+1:0
  const seconds=consecutiveFailures?Math.min(c.maxBackoffSeconds,c.intervalSeconds*2**consecutiveFailures):c.intervalSeconds
  const remaining=deadline-Date.now()
  if(remaining<=0){total.status='budget';break}
  await wait(Math.min(seconds*1000,remaining))
 }
 if(shouldStop())total.status='interrupted'
 total.durationMs=Date.now()-started
 return total
}
