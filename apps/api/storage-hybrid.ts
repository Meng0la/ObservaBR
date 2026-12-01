import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import type pg from 'pg'
import type {FastifyBaseLogger} from 'fastify'
import {expenseHistorySql,expenseHistorySnapshotSql} from './app.ts'
import {parseShadowFailure,shadowEnabled} from './storage-shadow.ts'
const execute=promisify(execFile)
const MAX_ROWS=50000,MAX_BYTES=16*1024*1024
export function hybridEnabled(env:NodeJS.ProcessEnv=process.env){
 return env.R2_HYBRID_HISTORY_ENABLED==='true'&&env.R2_CACHE_ENABLED==='true'&&!shadowEnabled(env)
}
export async function exportHistorySnapshot(db:pg.Pool,root:string){
 const client=await db.connect()
 try{
  await client.query('begin isolation level repeatable read read only')
  await client.query("set local statement_timeout='15s'")
  const rows=(await client.query(expenseHistorySnapshotSql,[MAX_ROWS+1])).rows
  if(rows.length>MAX_ROWS)throw Error('Snapshot row budget exceeded')
  const reference=(await client.query(expenseHistorySql(false))).rows
  if(reference.length>MAX_ROWS)throw Error('History group budget exceeded')
  const encoded=JSON.stringify({rows,reference})
  if(Buffer.byteLength(encoded)>MAX_BYTES)throw Error('Snapshot byte budget exceeded')
  await writeFile(join(root,'snapshot.json'),encoded,{flag:'wx',mode:0o600})
  await client.query('commit')
 }catch(e){
  await client.query('rollback').catch(()=>undefined)
  throw e
 }finally{client.release(true)}
}
export function hybridMetrics(stdout:string,digest:string):Record<string,number|string>{
 const tag='R2_HYBRID_HISTORY_OK '
 const lines=stdout.split('\n').filter(l=>l.startsWith(tag))
 if(lines.length!==1)throw Error('Missing hybrid result')
 const v=JSON.parse(lines[0].slice(tag.length))
 if(!/^[a-f0-9]{64}$/.test(digest)||v.catalogSha256!==digest)throw Error('Unexpected catalog')
 const counts=['currentRows','cachedRows','unchanged','updated','newRows','cacheOnly','mergedRows','uniqueRows','historyGroups'] as const
 for(const key of counts)
  if(!Number.isInteger(v[key])||v[key]<0||v[key]>MAX_ROWS)throw Error('Invalid hybrid count')
 if(v.unchanged+v.updated+v.newRows!==v.currentRows||
    v.unchanged+v.updated+v.cacheOnly!==v.cachedRows||
    v.mergedRows!==v.currentRows||v.uniqueRows!==v.currentRows||
    v.historyGroups>v.currentRows)throw Error('Inconsistent hybrid counts')
 const times=['prepareMs','bulkLoadMs','queryMs','pythonPeakRssKiB'] as const
 for(const key of times)if(typeof v[key]!=='number'||!Number.isFinite(v[key])||v[key]<0)throw Error('Invalid hybrid metric')
 return {...Object.fromEntries([...counts,...times].map(k=>[k,v[k]])),catalogSha256:digest}
}
export function hybridFailure(error:unknown,stage:string){
 const e=error as {stderr?:unknown,killed?:unknown,signal?:unknown,code?:unknown}
 const reason=e?.signal==='SIGKILL'?'PROCESS_SIGKILL':
  e?.killed===true&&e?.signal==='SIGTERM'?'PROCESS_TIMEOUT':
  e?.killed===true?'PROCESS_KILLED':
  e?.code==='ENOENT'?'PROCESS_NOT_FOUND':
  e?.code==='ERR_CHILD_PROCESS_STDIO_MAXBUFFER'?'PROCESS_OUTPUT_LIMIT':
  typeof e?.code==='number'?'PROCESS_EXIT_NONZERO':'STAGE_FAILED'
 return {stage,reason,...parseShadowFailure(e?.stderr)}
}
export async function runHybridHistory(log:FastifyBaseLogger,db:pg.Pool,cacheRoot:string,digest:string,signal:AbortSignal){
 const started=performance.now()
 let root:string|undefined,stage='hybrid_snapshot'
 try{
  root=await mkdtemp(join(tmpdir(),'observabr-hybrid-'))
  await exportHistorySnapshot(db,root)
  if(signal.aborted)return
  log.info({elapsedMs:Math.round(performance.now()-started)},'R2_HYBRID_SNAPSHOT_OK')
  stage='hybrid_compare'
  const result=await execute('/usr/bin/python3',['scripts/storage/hybrid_history.py','--root',cacheRoot,'--snapshot',join(root,'snapshot.json')],
   {env:{PATH:'/usr/bin:/bin',LANG:'C.UTF-8',PYTHONPATH:'/opt/observabr-storage',R2_CATALOG_SHA256:digest,
    AWS_CONFIG_FILE:'/dev/null',AWS_SHARED_CREDENTIALS_FILE:'/dev/null',AWS_EC2_METADATA_DISABLED:'true'},
    signal,timeout:90000,maxBuffer:16384})
  log.info({...hybridMetrics(result.stdout,digest),totalMs:Math.round(performance.now()-started),nodeRssBytes:process.memoryUsage().rss},'R2_HYBRID_HISTORY_OK')
 }catch(error){
  if(!signal.aborted){
   log.warn({...hybridFailure(error,stage),elapsedMs:Math.round(performance.now()-started)},'R2_HYBRID_HISTORY_FAILED: PostgreSQL permanece como fonte pública')
  }
 }finally{if(root)await rm(root,{recursive:true,force:true}).catch(()=>undefined)}
}
