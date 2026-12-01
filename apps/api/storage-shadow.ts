import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import type {FastifyBaseLogger} from 'fastify'
const execute=promisify(execFile)
export function shadowEnabled(env:NodeJS.ProcessEnv=process.env){
 return env.R2_SHADOW_ENABLED==='true'
}
const diagnosticStages=new Set(['configuration','catalog_fetch','catalog_decode','partition_plan','parquet_fetch','manifest_fetch','snapshot_compare','duckdb_history','catalog_rebuild','cache_prepare','cache_verify','cache_publish','cache_query','hybrid_snapshot','hybrid_compare','hybrid_bulk_load','hybrid_merge','hybrid_group'])
const diagnosticCodes=new Set(['CONFIG_ENDPOINT_BUCKET_REGION','CONFIG_READER_FORMAT','CONFIG_CATALOG_HASH','SDK_TIMEOUT','SDK_TLS','SDK_CONNECT','SDK_TRANSPORT','SDK_REQUEST_SCOPE','SDK_SIGNATURE_MISMATCH','SDK_INVALID_CREDENTIAL','HTTP_BAD_REQUEST','HTTP_ACCESS_DENIED','HTTP_NOT_FOUND','HTTP_RATE_LIMIT','HTTP_UPSTREAM','HTTP_UNEXPECTED_STATUS','OBJECT_SIZE_MISMATCH','OBJECT_HASH_MISMATCH','SNAPSHOT_PARTITION_COUNT','SNAPSHOT_SCOPE_MISMATCH','SNAPSHOT_HASH_CHANGED','SNAPSHOT_ROW_COUNT','ROW_PARITY_MISMATCH','CACHE_LAYOUT','CACHE_SIZE_LIMIT','CACHE_QUERY_MISMATCH','HYBRID_INVALID_INPUT','HYBRID_MEMBERSHIP_MISMATCH','HYBRID_HISTORY_MISMATCH','STAGE_FAILED'])
export function parseShadowFailure(stderr:unknown){
 if(typeof stderr!=='string')return undefined
 const lines=stderr.split('\n').filter(l=>l.startsWith('R2_SHADOW_FAILURE '))
 if(lines.length!==1)return undefined
 const m=/^R2_SHADOW_FAILURE ([a-z_]+) ([A-Z_]+)$/.exec(lines[0])
 if(!m||!diagnosticStages.has(m[1])||!diagnosticCodes.has(m[2]))return undefined
 return {stage:m[1],reason:m[2]}
}
export async function runStorageShadow(log:FastifyBaseLogger,env:NodeJS.ProcessEnv=process.env){
 if(!shadowEnabled(env))return
 const started=performance.now()
 let root:string|undefined
 let stage="workspace"
 try{
  root=await mkdtemp(join(tmpdir(),'observabr-shadow-'))
  const input=join(root,'input')
  // Child processes receive only the secrets each requires.
  const dbEnv={PATH:env.PATH,DATABASE_URL:env.DATABASE_URL,NODE_EXTRA_CA_CERTS:env.NODE_EXTRA_CA_CERTS,EXPORT_YEAR:'all',EXPORT_ROOT:input}
  stage='snapshot_export'
  await execute(process.execPath,['scripts/storage/export-expense-batch.ts'],{env:dbEnv,timeout:120000,maxBuffer:16384})
  log.info({stage:'snapshot_export',elapsedMs:Math.round(performance.now()-started)},'R2_SHADOW_STAGE_OK')
  stage='r2_reader'
  const readEnv={PATH:'/usr/bin:/bin',LANG:'C.UTF-8',PYTHONPATH:'/opt/observabr-storage',AWS_CONFIG_FILE:'/dev/null',AWS_SHARED_CREDENTIALS_FILE:'/dev/null',AWS_EC2_METADATA_DISABLED:'true',
   R2_ENDPOINT:env.R2_ENDPOINT,R2_BUCKET:env.R2_BUCKET,R2_REGION:env.R2_REGION,
   R2_ACCESS_KEY_ID:env.R2_ACCESS_KEY_ID,R2_SECRET_ACCESS_KEY:env.R2_SECRET_ACCESS_KEY,R2_CATALOG_SHA256:env.R2_CATALOG_SHA256}
  const result=await execute('/usr/bin/python3',['scripts/storage/shadow_read.py','--input',input],{env:readEnv,timeout:240000,maxBuffer:16384})
  stage='report_validation'
  const line=result.stdout.split('\n').find(l=>l.startsWith('R2_SHADOW_OK '))
  if(!line)throw Error('Shadow result missing')
  const v=JSON.parse(line.slice('R2_SHADOW_OK '.length))
  // Whitelist only aggregate metrics; never log raw process output.
  const keys=['rows','partitions','pending','historyGroups','duckdbHistoryMs','downloadBytes','elapsedMs','pythonPeakRssKiB'] as const
  const metrics=Object.fromEntries(keys.map(k=>{
   if(typeof v[k]!=='number'||!Number.isFinite(v[k])||v[k]<0)throw Error('Invalid metric')
   return [k,v[k]]
  }))
  if(v.catalogSha256!==env.R2_CATALOG_SHA256)throw Error('Catalog mismatch')
  log.info({ ...metrics, catalogSha256:v.catalogSha256, totalMs:Math.round(performance.now()-started),nodeRssBytes:process.memoryUsage().rss },'R2_SHADOW_OK')
 }catch(error){
  const e=error as {stderr?:unknown,code?:unknown,signal?:unknown,killed?:unknown}
  const diagnostic=stage==='r2_reader'?parseShadowFailure(e?.stderr):undefined
  // Never log the error object, command, stdout, stderr, environment, or record content.
  const reason=e?.killed===true?'PROCESS_KILLED':e?.signal==='SIGKILL'?'PROCESS_SIGKILL':e?.code==='ENOENT'?'PROCESS_NOT_FOUND':typeof e?.code==='number'?'PROCESS_EXIT_NONZERO':'STAGE_FAILED'
  log.warn({...{stage,reason},...diagnostic,elapsedMs:Math.round(performance.now()-started)},'R2_SHADOW_FAILED: consulta pública permanece no PostgreSQL')
 }finally{
  if(root)await rm(root,{recursive:true,force:true}).catch(()=>undefined)
 }
}
