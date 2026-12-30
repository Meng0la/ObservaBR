import type {FastifyBaseLogger} from 'fastify'
import type pg from 'pg'
import {archiveCount,loadBatch,loadUpdates,type ExpenseBatch,type FeedState} from './storage-ingest.ts'

// Output of the successful read-only rehearsal 51388079679. This digest is
// calculated over the original batch configuration and private object metadata.
const initialDigest='89d648b789f1dc89212705f44c75cb906ea670884b7f30749bf05d225c6b57a5'
type Ports={
 bootstrap:(signal:AbortSignal)=>Promise<ExpenseBatch>
 update:(previous:FeedState,signal:AbortSignal)=>Promise<FeedState>
 check:(candidate:ExpenseBatch)=>Promise<number>
}

export function expenseFeed(ports:Ports,log:Pick<FastifyBaseLogger,'info'|'warn'>,automatic=true){
 const stop=new AbortController()
 let active:FeedState|undefined
 let status:'loading'|'ready'|'unavailable'='loading'
 let timer:ReturnType<typeof setTimeout>|undefined
 let running:Promise<void>|undefined
 async function advance(){
  let delay=300_000
  try{
   if(!active){
    const candidate=await ports.bootstrap(stop.signal)
    const added=await ports.check(candidate)
    if(stop.signal.aborted)return
    active={batch:candidate,offset:0,prefix:'',more:false}
    log.info({added,...candidate.stats},'R2_EXPENSE_BATCH_READY')
   }
   if(!automatic){status='ready';return}
   const next=await ports.update(active,stop.signal)
   if(next!==active&&!stop.signal.aborted){
    const added=await ports.check(next.batch)
    if(stop.signal.aborted)return
    active=next
    log.info({added,rounds:next.offset,...next.batch.stats},next.more?'R2_EXPENSE_FEED_LOADING':'R2_EXPENSE_FEED_READY')
   }
   if(!stop.signal.aborted){
    status=active.more?'loading':'ready'
    if(active.more)delay=10_000
   }
  }catch{
   status='unavailable'
   if(!stop.signal.aborted)log.warn(active?'R2_EXPENSE_FEED_RETAINED':'R2_EXPENSE_BATCH_UNAVAILABLE')
  }finally{
   if(automatic&&!stop.signal.aborted)timer=setTimeout(refresh,delay).unref()
  }
 }
 function refresh(){
  if(stop.signal.aborted)return Promise.resolve()
  if(running)return running
  clearTimeout(timer)
  running=advance().finally(()=>{running=undefined})
  return running
 }
 return {
  read:()=>active?.batch??null,
  status:()=>status,
  refresh,
  async close(){stop.abort();clearTimeout(timer);await running}
 }
}

export function createExpenseFeed(db:pg.Pool,log:FastifyBaseLogger,env:NodeJS.ProcessEnv=process.env){
 const automatic=env.OBSERVABR_R2_AUTO!=='false'&&!!env.R2_ENDPOINT
 if(!automatic&&!env.R2_EXPENSE_BATCH_PIN)return
 return expenseFeed({
  bootstrap:signal=>loadBatch({...env,R2_EXPENSE_BATCH_PIN:env.R2_EXPENSE_BATCH_PIN||initialDigest},false,signal),
  update:(previous,signal)=>loadUpdates(env,previous,signal),
  async check(candidate){
   const source=archiveCount(candidate)
   const {rows}=await db.query(source.sql,source.args)
   const count=rows[0]?.n
   if(!Number.isSafeInteger(count)||count<0||count>candidate.stats.candidates)throw Error('invalid_count')
   return count
  }
 },log,automatic)
}
