import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import type {FastifyBaseLogger} from 'fastify'
import type pg from 'pg'
import {hybridEnabled,runHybridHistory} from './storage-hybrid.ts'
import {parseShadowFailure,shadowEnabled} from './storage-shadow.ts'
const execute=promisify(execFile)
const sharedKeys=['rows','partitions','pending','cacheBytes','elapsedMs'] as const
const benchmarkKeys=['historyGroups','hashCheckMs','firstQueryMs','repeatQueryMs','ownerQueryMs','pythonPeakRssKiB'] as const
export function cacheEnabled(env:NodeJS.ProcessEnv=process.env){
 return env.R2_CACHE_ENABLED==='true'&&!shadowEnabled(env)
}
export function cacheMetrics(stdout:string,tag:string,digest:string,benchmark=false):Record<string,number|string>{
 const lines=stdout.split('\n').filter(l=>l.startsWith(tag+' '))
 if(lines.length!==1)throw Error('Cache report missing')
 const parsed=JSON.parse(lines[0].slice(tag.length+1))
 if(!/^[a-f0-9]{64}$/.test(digest)||parsed.catalogSha256!==digest)throw Error('Cache hash mismatch')
 const result=Object.fromEntries([...sharedKeys,...(benchmark?benchmarkKeys:[])].map(key=>{
  if(typeof parsed[key]!=='number'||!Number.isFinite(parsed[key])||parsed[key]<0)throw Error('Invalid cache metric')
  return [key,parsed[key]]
 }))
 if(!Number.isInteger(result.rows)||result.rows<1||result.rows>50000||
    !Number.isInteger(result.partitions)||result.partitions<1||result.partitions>48||
    !Number.isInteger(result.pending)||result.pending>result.rows||
    !Number.isInteger(result.cacheBytes)||result.cacheBytes<1||result.cacheBytes>40*1024*1024+48*16384+128*1024)throw Error('Cache metrics out of scope')
 return {...result,catalogSha256:digest}
}
export function createStorageCache(log:FastifyBaseLogger,env:NodeJS.ProcessEnv=process.env,db?:pg.Pool){
 let root:string|undefined,task:Promise<void>|undefined
 let closed=false
 const abort=new AbortController()
 async function initialize(){
  let phase='cache_prepare'
  try{
   const digest=env.R2_CATALOG_SHA256??''
   if(!/^[a-f0-9]{64}$/.test(digest))throw Error('Invalid cache hash')
   root=await mkdtemp(join(tmpdir(),'observabr-cache-'))
   const localEnv={PATH:'/usr/bin:/bin',LANG:'C.UTF-8',PYTHONPATH:'/opt/observabr-storage',
    AWS_CONFIG_FILE:'/dev/null',AWS_SHARED_CREDENTIALS_FILE:'/dev/null',AWS_EC2_METADATA_DISABLED:'true',R2_CATALOG_SHA256:digest}
   const readerEnv={...localEnv,R2_ENDPOINT:env.R2_ENDPOINT,R2_BUCKET:env.R2_BUCKET,R2_REGION:env.R2_REGION,
    R2_ACCESS_KEY_ID:env.R2_ACCESS_KEY_ID,R2_SECRET_ACCESS_KEY:env.R2_SECRET_ACCESS_KEY}
   const prepare=await execute('/usr/bin/python3',['scripts/storage/expense_cache.py','--mode','prepare','--root',root],
    {env:readerEnv,signal:abort.signal,timeout:240000,maxBuffer:16384})
   const ready=cacheMetrics(prepare.stdout,'R2_CACHE_READY',digest)
   log.info(ready,'R2_CACHE_READY')
   phase='cache_query'
   // No R2 keys or database connection string in the local-only subprocess.
   const query=await execute('/usr/bin/python3',['scripts/storage/expense_cache.py','--mode','benchmark','--root',root],
    {env:localEnv,signal:abort.signal,timeout:30000,maxBuffer:16384})
   const metrics=cacheMetrics(query.stdout,'R2_CACHE_BENCHMARK_OK',digest,true)
   for(const key of ['rows','partitions','pending','cacheBytes'] as const)
    if(metrics[key]!==ready[key])throw Error('Cache metadata mismatch')
   log.info({...metrics,nodeRssBytes:process.memoryUsage().rss},'R2_CACHE_BENCHMARK_OK')
   if(db&&hybridEnabled(env)&&!abort.signal.aborted)await runHybridHistory(log,db,root,digest,abort.signal)
  }catch(error){
   if(!closed){
    const e=error as {stderr?:unknown,signal?:unknown,killed?:unknown}
    const diagnostic=parseShadowFailure(e?.stderr)
    log.warn({stage:phase,reason:e?.killed===true?'PROCESS_KILLED':e?.signal==='SIGKILL'?'PROCESS_SIGKILL':'STAGE_FAILED',...diagnostic},'R2_CACHE_FAILED: PostgreSQL permanece como fonte pública')
   }
   if(root){await rm(root,{recursive:true,force:true}).catch(()=>undefined);root=undefined}
  }
 }
 return {
  start(){
   if(closed||task)return
   if(env.R2_CACHE_ENABLED==='true'&&shadowEnabled(env)){log.warn('R2_CACHE_SKIPPED: shadow ativo');return}
   if(cacheEnabled(env))task=initialize()
  },
  async close(){
   closed=true;abort.abort()
   await task
   if(root){await rm(root,{recursive:true,force:true}).catch(()=>undefined);root=undefined}
  }
 }
}
