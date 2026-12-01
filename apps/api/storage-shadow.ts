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
export async function runStorageShadow(log:FastifyBaseLogger,env:NodeJS.ProcessEnv=process.env){
 if(!shadowEnabled(env))return
 const started=performance.now()
 let root:string|undefined
 try{
  root=await mkdtemp(join(tmpdir(),'observabr-shadow-'))
  const input=join(root,'input')
  // Child processes receive only the secrets each requires.
  const dbEnv={PATH:env.PATH,DATABASE_URL:env.DATABASE_URL,NODE_EXTRA_CA_CERTS:env.NODE_EXTRA_CA_CERTS,EXPORT_YEAR:'all',EXPORT_ROOT:input}
  await execute(process.execPath,['scripts/storage/export-expense-batch.ts'],{env:dbEnv,timeout:120000,maxBuffer:16384})
  const readEnv={PATH:'/usr/bin:/bin',LANG:'C.UTF-8',PYTHONPATH:'/opt/observabr-storage',
   R2_ENDPOINT:env.R2_ENDPOINT,R2_BUCKET:env.R2_BUCKET,R2_REGION:env.R2_REGION,
   R2_ACCESS_KEY_ID:env.R2_ACCESS_KEY_ID,R2_SECRET_ACCESS_KEY:env.R2_SECRET_ACCESS_KEY,R2_CATALOG_SHA256:env.R2_CATALOG_SHA256}
  const result=await execute('/usr/bin/python3',['scripts/storage/shadow_read.py','--input',input],{env:readEnv,timeout:240000,maxBuffer:16384})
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
 }catch{
  log.warn('R2_SHADOW_FAILED: consulta pública permanece no PostgreSQL')
 }finally{
  if(root)await rm(root,{recursive:true,force:true}).catch(()=>undefined)
 }
}
