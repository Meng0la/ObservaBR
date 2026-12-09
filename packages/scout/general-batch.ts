import {createHash} from 'node:crypto'
import type pg from 'pg'
import {transaction} from '../database/index.ts'
import {collectionUrl,readCollectionPage,parsePage,configureCollectionBudget,collectionUsage,CollectionBudgetExceeded,type Task} from '../collectors/camara/index.ts'
import {persist,enqueue,jobKey} from './store.ts'
import {expensePlan} from './expense-reconciliation.ts'
import {taskScope,refreshDays} from './backfill.ts'
import {R2FirstUnavailable} from './r2-first.ts'

export type BatchConfig={kinds:Task['kind'][];year:number;years?:number[];month?:number;owner?:string;maxTasks:number;maxSeconds:number;maxRequests:number;maxBytes:number;databaseLimitBytes:number;maxPending:number}
type Fetcher=(task:Task,page:number)=>ReturnType<typeof readCollectionPage>
async function syncRequests(db:pg.PoolClient,key:string){
 await db.query(`update collection_requests r set status=case
  when j.status in ('dead','quarantined') then 'failed'
  when j.status='done' then 'done' else 'running' end
  from collection_jobs j where r.job_key=j.key and j.key=$1 and r.status<>'done'`,[key])
}
export function retryDelay(attempt:number,random= Math.random){return Math.min(24*3600_000,30_000*2**Math.min(attempt,12)*(.75+random()*.5))}
export function validateBatch(c:BatchConfig){
 const kinds=['politician','expense','proposal','vote','ballot']
 if(!c.kinds.length||c.kinds.some(k=>!kinds.includes(k))||new Set(c.kinds).size!==c.kinds.length)throw Error(`Parâmetro --kind inválido: ${c.kinds.join(',')||'(vazio)'}`)
 const current=new Date().getUTCFullYear()
 if(!Number.isInteger(c.year)||c.year<2008||c.year>current)throw Error(`Parâmetro --year deve ser um inteiro entre 2008 e ${current}; recebido: ${String(c.year)}`)
 if(c.years&&(!c.years.length||c.years.length>100||new Set(c.years).size!==c.years.length||c.years.some(y=>!Number.isInteger(y)||y<2008||y>current)))throw Error(`Parâmetro --years inválido: ${c.years.join(',')||'(vazio)'}`)
 if(c.month!=null&&(!Number.isInteger(c.month)||c.month<1||c.month>12))throw Error(`Parâmetro --month deve ser um inteiro entre 1 e 12; recebido: ${String(c.month)}`)
 if(c.owner!=null&&!(c.kinds.length===1&&c.kinds[0]==='ballot'?/^\d{1,14}-\d{1,10}$/:/^[1-9]\d{0,13}$/).test(c.owner))throw Error(`Parâmetro --owner incompatível com --kind=${c.kinds.join(',')}; recebido: ${c.owner}`)
 const budgets:[string,number,number,number][]=[['max-tasks',c.maxTasks,1,100],['max-seconds',c.maxSeconds,1,600],['max-requests',c.maxRequests,1,300],['max-bytes',c.maxBytes,1024,64*1024*1024],['DATABASE_LIMIT_BYTES',c.databaseLimitBytes,1024*1024,1e12],['SCOUT_MAX_PENDING',c.maxPending,1,100000]]
 for(const [name,value,min,max] of budgets)if(!Number.isSafeInteger(value)||value<min||value>max)throw Error(`Parâmetro --${name} deve ser um inteiro entre ${min} e ${max}; recebido: ${String(value)}`)
}
export async function generalBatch(db:pg.PoolClient,c:BatchConfig,fetcher:Fetcher=readCollectionPage,shouldStop=()=>false){
 validateBatch(c)
 const startedAt=Date.now()
 const deadline=Date.now()+c.maxSeconds*1000
 const summary={runId:'',tasks:0,pages:0,records:0,newRecords:0,updatedRecords:0,evidenceDocuments:0,failures:0,permanentFailures:0,bytes:0,requests:0,durationMs:0,status:'complete',temporalCoverage:[] as {kind:string;from:string|null;to:string|null;records:number}[]}
 const lock=await db.query('select pg_try_advisory_lock(6211501) as acquired')
 if(!lock.rows[0].acquired)throw Error('Outro Scout está consumindo a fila')
 configureCollectionBudget({deadline,maxRequests:c.maxRequests,maxBytes:c.maxBytes})
 try {
  const baseline=(await db.query(`select
   (select count(*)::int from records) records,
   (select count(*)::int from data_revisions) revisions,
   (select count(*)::int from source_documents) documents`)).rows[0]
  // Acquiring the common session lock proves that no other supported consumer is alive.
  await db.query("update collection_jobs set status='queued',error='Execução interrompida; checkpoint preservado' where status='running'")
  await db.query("update collection_runs set status='interrupted',finished_at=now() where status='running'")
  summary.runId=(await db.query('insert into collection_runs(config) values($1) returning id',[c])).rows[0].id
  if(c.kinds.includes('politician')&&!c.owner)await transaction(db,async()=>{
   const capacity=(await db.query("select count(*)::int n from collection_jobs where status in ('queued','failed','running')")).rows[0].n
   const available=Math.max(0,Math.min(5,c.maxTasks,c.maxPending-capacity))
   const requests=await db.query("select id,name from collection_requests where status='queued' order by requested_at limit $1 for update",[available])
   for(const request of requests.rows){
    const task:Task={kind:'politician',name:request.name,year:c.year};collectionUrl(task)
    await enqueue(db,task,0)
    await db.query("update collection_requests set job_key=$2 where id=$1",[request.id,jobKey(task)])
    await syncRequests(db,jobKey(task))
   }
  })
  while(summary.tasks<c.maxTasks&&Date.now()<deadline&&!shouldStop()){
   const usage=collectionUsage()
   if(usage.requests>=c.maxRequests||usage.bytes>=c.maxBytes){summary.status='budget';break}
   const limits=await db.query("select pg_database_size(current_database())::float8 as bytes,(select count(*)::int from collection_jobs where status in ('queued','failed','running')) as pending")
   if(limits.rows[0].bytes+c.maxBytes>c.databaseLimitBytes*.95){summary.status='capacity';break}
   const next=await db.query(`select j.*,lane.mode as cycle_mode,active.job_key as cycle_job_key,active.status as cycle_status
    from collection_jobs j join collection_kind_state k on k.kind=j.kind
    left join collection_cycles active on active.id=j.cycle_id
    cross join lateral(select coalesce(active.mode,case when j.status='done' or exists(
     select 1 from collection_cycles prior where prior.job_key=j.key and prior.completed_at is not null
    ) then 'refresh' else 'backfill' end) as mode) lane
    where j.kind=any($1::text[]) and j.task->>'year'=any($2::text[]) and j.due_at<=now()
    and j.status in ('queued','failed','done') and ($3::text is null or j.kind<>'vote' or j.task->>'month'=$3)
    and ($4::text is null or j.task->>'owner'=$4)
    and ($5::boolean or j.kind not in ('politician','vote'))
    order by k.last_served_at,
     case when (k.served%5=4)=(lane.mode='refresh') then 0 else 1 end,
     case when lane.mode='refresh' then j.updated_at end asc nulls last,
     case when lane.mode='backfill' then array_position($2::text[],j.task->>'year') end asc nulls last,
     j.priority,j.due_at,j.key limit 1`,[c.kinds,(c.years??[c.year]).map(String),c.month==null?null:String(c.month),c.owner??null,limits.rows[0].pending+200<=c.maxPending])
   if(!next.rowCount)break
   const job=next.rows[0]
   const invalidCycle=job.cycle_id&&(job.cycle_job_key!==job.key||job.cycle_status!=='running')
   // Validation occurs before marking a task running or accepting any URL from persisted JSON.
   try{collectionUrl(job.task,job.page);if(invalidCycle)throw Error('Ciclo incompatível')}catch{
    await transaction(db,async()=>{
     await db.query('update collection_jobs set status=$2,error=$3 where key=$1',[job.key,invalidCycle?'quarantined':'dead',invalidCycle?'Checkpoint aponta para ciclo incompatível':'Tarefa institucional inválida'])
     await db.query('update collection_kind_state set last_served_at=clock_timestamp(),served=served+1 where kind=$1',[job.kind])
     await syncRequests(db,job.key)
    })
    summary.failures++;summary.tasks++;continue
   }
   await transaction(db,async()=>{
    if(!job.cycle_id){
     const scope=taskScope(job.task)
     job.cycle_id=(await db.query('insert into collection_cycles(job_key,scope_from,scope_to,mode) values($1,$2,$3,$4) returning id',[job.key,scope.from,scope.to,job.cycle_mode])).rows[0].id
    }
    await db.query("update collection_jobs set status='running',started_at=now(),updated_at=now(),cycle_id=$2 where key=$1",[job.key,job.cycle_id])
    await syncRequests(db,job.key)
    await db.query('update collection_kind_state set last_served_at=clock_timestamp(),served=served+1 where kind=$1',[job.kind])
   })
   summary.tasks++
   let source:Awaited<ReturnType<Fetcher>>|undefined
   let validation=false
   let identity=false
   try {
    if(job.kind==='expense'){
     identity=true
     if((await expensePlan(db,job.task.owner,job.task.year)).changes.length)throw Error('Conciliação de identidade pendente')
     identity=false
    }
    source=await fetcher(job.task,job.page)
    validation=true
    const page=parsePage(source.raw,job.task,job.page,source.url)
    await persist(db,job.key,job.task,page,undefined,job.cycle_id,refreshDays(job.task))
    summary.pages++;summary.records+=page.records.length
   }catch(error){
    if(error instanceof R2FirstUnavailable){
     await db.query("update collection_jobs set status='queued',error=$2 where key=$1",[job.key,error.message])
     throw error
    }
    if(error instanceof CollectionBudgetExceeded||Date.now()>=deadline){
     await db.query("update collection_jobs set status='queued' where key=$1",[job.key]);summary.status='budget';break
    }
    summary.failures++
    const quarantine=validation||identity
    const attempts=job.attempts+1
    const status=quarantine?'quarantined':attempts>=job.max_attempts?'dead':'failed'
    await transaction(db,async()=>{
     if(source){
      const hash=createHash('sha256').update(source.raw).digest('hex')
      await db.query('insert into source_documents(sha256,raw) values($1,$2) on conflict do nothing',[hash,source.raw])
      await db.query('insert into collection_quarantine(job_key,page,sha256,error) values($1,$2,$3,$4) on conflict do nothing',[job.key,job.page,hash,'Página preservada; validação/publicação interrompida'])
     }
     const retryAfter=error&&typeof error==='object'&&'retryAfter' in error?Number(error.retryAfter):0
     const delay=Math.max(retryDelay(attempts),Number.isFinite(retryAfter)?Math.max(0,retryAfter):0)
     await db.query("update collection_jobs set status=$2,attempts=$3,error=$4,updated_at=now(),due_at=now()+$5::float8*interval '1 millisecond' where key=$1",
      [job.key,status,attempts,identity?'Conciliação de identidade pendente':quarantine?'Página em quarentena':'Falha na fonte; retry com backoff',delay])
     await syncRequests(db,job.key)
    })
   }
  }
  if(shouldStop())summary.status='interrupted'
  else if(Date.now()>=deadline)summary.status='budget'
  else if(summary.tasks===c.maxTasks&&summary.status==='complete')summary.status='task_limit'
  Object.assign(summary,collectionUsage())
  const years=(c.years??[c.year]).map(String)
  const metrics=(await db.query(`select
   (select count(*)::int from records) records,
   (select count(*)::int from data_revisions) revisions,
   (select count(*)::int from source_documents) documents,
   (select count(*)::int from collection_jobs where kind=any($1::text[]) and task->>'year'=any($2::text[]) and status in ('dead','quarantined')) permanent_failures`,[c.kinds,years])).rows[0]
  summary.newRecords=Math.max(0,metrics.records-baseline.records)
  summary.updatedRecords=Math.max(0,metrics.revisions-baseline.revisions)
  summary.evidenceDocuments=Math.max(0,metrics.documents-baseline.documents)
  summary.permanentFailures=metrics.permanent_failures
  summary.temporalCoverage=(await db.query(`select kind,min(date)::text as "from",max(date)::text as "to",count(*)::int records
   from records where kind=any($1::text[]) and date is not null and extract(year from date)::int=any($2::int[])
   group by kind order by kind`,[c.kinds,years.map(Number)])).rows
  summary.durationMs=Date.now()-startedAt
  await db.query('update collection_runs set finished_at=now(),tasks=$2,pages=$3,records=$4,failures=$5,bytes=$6,requests=$7,status=$8 where id=$1',
   [summary.runId,summary.tasks,summary.pages,summary.records,summary.failures,summary.bytes,summary.requests,summary.status])
  return summary
 }catch(error){
  if(summary.runId)await db.query("update collection_runs set finished_at=now(),status='failed' where id=$1",[summary.runId]).catch(()=>{})
  throw error
 }finally {configureCollectionBudget();await db.query('select pg_advisory_unlock(6211501)')}
}
