import pg from 'pg'
import {execFile,spawn} from 'node:child_process'
import {promisify} from 'node:util'
import {readFile,mkdtemp,rm,stat,writeFile} from 'node:fs/promises'
import {createWriteStream} from 'node:fs'
import {pipeline} from 'node:stream/promises'
import {Transform} from 'node:stream'
import {randomBytes} from 'node:crypto'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {encryptBackup,decryptBackup,fileHash} from '../../packages/scout/backup.ts'
import {r2Vault,fixtureVault,vaultKey,publishArchive,recoverArchive,vaultConfig,VaultDiagnosticError} from './archive-vault.ts'

const execute=promisify(execFile)
const IMAGE='postgres:17.12-bookworm@sha256:1eff563f6c868b9b433566e9f3cf6e5c79fbd3b95bf70ec7277d376cdbfc50d7'
const PROJECT='ajhvfqqooqamnoqxqnvh'
const TABLES=['api_snapshots','collection_absences','collection_cycles','collection_jobs','collection_kind_state',
 'collection_observations','collection_quarantine','collection_receipts','collection_requests','collection_runs',
 'data_revisions','enrichment_documents','enrichment_jobs','entity_contexts','record_aliases','records','source_documents']
const MAX_BYTES=256*1024*1024
const SETTINGS="set time zone 'UTC'; set datestyle to 'ISO, YMD'; set bytea_output to 'hex'; set search_path to pg_catalog;"
const CA=resolve('infrastructure/certs/supabase-prod-ca-2021.crt')

export function archiveTarget(value:string,mode:string){
 const u=new URL(value)
 if(!['postgresql:','postgres:'].includes(u.protocol)||!u.password||u.hash)throw Error('Invalid backup URL')
 const user=decodeURIComponent(u.username),database=decodeURIComponent(u.pathname.slice(1))
 if(mode==='fixture'){
  if(u.hostname!=='127.0.0.1'||database!=='archive_source'||user!=='observabr_archive_fixture'||!u.port||u.search)throw Error('Fixture target refused')
 }else if(mode==='live'){
  const direct=u.hostname==='db.'+PROJECT+'.supabase.co'&&user==='observabr_archive_login'
  const pool=/^[a-z0-9-]+\.pooler\.supabase\.com$/.test(u.hostname)&&user==='observabr_archive_login.'+PROJECT
  if(!(direct||pool)||database!=='postgres'||(u.port||'5432')!=='5432'||
     u.searchParams.get('sslmode')!=='verify-full'||Array.from(u.searchParams.keys()).some(k=>k!=='sslmode')||
     u.searchParams.getAll('sslmode').length!==1)throw Error('Dedicated archive session/TLS target required')
 }else throw Error('Archive mode refused')
 return {host:u.hostname,port:Number(u.port||5432),user,password:decodeURIComponent(u.password),database}
}
const queries=[
 "select jsonb_agg(tablename order by tablename)::text as value from pg_tables where schemaname='observabr'",
 ...TABLES.map(t=>"select jsonb_build_object('table','"+t+"','rows',count(*)::text,'hash',encode(sha256(convert_to(coalesce(string_agg(h,'' order by h collate \"C\"),''),'UTF8')),'hex'))::text as value from (select encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') h from observabr."+t+" t) s"),
 "select jsonb_build_object('evidence',count(*)::text,'invalid',count(*) filter(where sha256<>encode(pg_catalog.sha256(raw),'hex')))::text as value from observabr.source_documents",
 "select coalesce(jsonb_agg(jsonb_build_array(conrelid::regclass::text,conname,pg_get_constraintdef(oid),convalidated) order by conrelid::regclass::text,conname),'[]')::text as value from pg_constraint where connamespace='observabr'::regnamespace and contype='f'",
 "select jsonb_agg(jsonb_build_array(relname,relrowsecurity,relforcerowsecurity) order by relname)::text as value from pg_class where relnamespace='observabr'::regnamespace and relkind='r'",
 "select jsonb_agg(to_jsonb(p) order by tablename,policyname)::text as value from pg_policies p where schemaname='observabr'",
 // information_schema ACL views depend on current role; inspect catalog ACLs instead.
 "select coalesce(jsonb_agg(jsonb_build_array(c.relname,coalesce(r.rolname,'PUBLIC'),a.privilege_type,a.is_grantable) order by c.relname,coalesce(r.rolname,'PUBLIC'),a.privilege_type,a.is_grantable),'[]')::text as value from pg_class c cross join lateral aclexplode(c.relacl) a left join pg_roles r on r.oid=a.grantee where c.relnamespace='observabr'::regnamespace and c.relkind in ('r','S') and a.grantee<>c.relowner",
 "select coalesce(jsonb_agg(jsonb_build_array(c.relname,p.attname,coalesce(r.rolname,'PUBLIC'),a.privilege_type,a.is_grantable) order by c.relname,p.attname,coalesce(r.rolname,'PUBLIC'),a.privilege_type,a.is_grantable),'[]')::text as value from pg_class c join pg_attribute p on p.attrelid=c.oid cross join lateral aclexplode(p.attacl) a left join pg_roles r on r.oid=a.grantee where c.relnamespace='observabr'::regnamespace and c.relkind='r' and p.attnum>0 and not p.attisdropped and a.grantee<>c.relowner"
]
async function fingerprint(client:pg.Client){
 const values:string[]=[]
 for(const sql of queries){
  const result=await client.query(sql)
  if(result.rows.length!==1||typeof result.rows[0].value!=='string')throw Error('Invalid archive fingerprint')
  values.push(result.rows[0].value)
 }
 if(JSON.stringify(JSON.parse(values[0]))!==JSON.stringify(TABLES))throw Error('Unexpected schema inventory')
 if(JSON.parse(values[TABLES.length+1]).invalid!==0)throw Error('Source evidence hash mismatch')
 return values
}
async function captureDump(config:ReturnType<typeof archiveTarget>,mode:string,snapshot:string,path:string){
 if(!/^[0-9a-fA-F]+-[0-9a-fA-F]+-\d+$/.test(snapshot))throw Error('Invalid snapshot ID')
 const env={PATH:process.env.PATH,PGHOST:config.host,PGPORT:String(config.port),PGUSER:config.user,
  PGPASSWORD:config.password,PGDATABASE:config.database,PGSSLMODE:mode==='live'?'verify-full':'disable',
  PGSSLROOTCERT:'/archive-ca.crt',PGCONNECT_TIMEOUT:'8',PGOPTIONS:'-c default_transaction_read_only=on -c statement_timeout=60000'}
 const args=['run','--rm','--network','host','--memory','512m']
 for(const name of Object.keys(env).filter(n=>n.startsWith('PG')))args.push('--env',name)
 if(mode==='live')args.push('--mount','type=bind,source='+CA+',target=/archive-ca.crt,readonly')
 args.push(IMAGE,'pg_dump','--role=observabr_backup','--schema=observabr','--format=custom','--enable-row-security',
  '--no-password','--lock-wait-timeout=15s','--snapshot='+snapshot)
 const child=spawn('docker',args,{env,stdio:['ignore','pipe','pipe'],timeout:240000})
 child.stderr.resume()
 const completed=new Promise<void>((done,reject)=>{
  child.on('error',()=>reject(Error('Archive dump process failed')))
  child.on('close',code=>code===0?done():reject(Error('Archive dump failed')))
 })
 let bytes=0
 const limited=new Transform({transform(chunk,_encoding,done){
  bytes+=chunk.length
  done(bytes>MAX_BYTES?Error('Archive byte budget exceeded'):null,chunk)
 }})
 try{
  await Promise.all([completed,pipeline(child.stdout,limited,createWriteStream(path,{flags:'wx',mode:0o600}))])
 }catch(error){child.kill();throw error}
 if(bytes<1)throw Error('Empty archive dump')
}
async function restoreVerified(root:string,verified:string,before:string[]){
 let container=''
 try{
  container=(await execute('docker',['run','-d','--network','none','--memory','1g','--cpus','2','-e','POSTGRES_HOST_AUTH_METHOD=trust',IMAGE],{timeout:120000})).stdout.trim()
  if(!/^[a-f0-9]{64}$/.test(container))throw Error('Invalid restore container')
  let ready=false
  for(let attempt=0;attempt<60;attempt++){
   try{await execute('docker',['exec',container,'pg_isready','-U','postgres','-h','127.0.0.1'],{timeout:3000});ready=true;break}
   catch{await new Promise(r=>setTimeout(r,1000))}
  }
  if(!ready)throw Error('Restore container unavailable')
  const init="create role observabr_reader nologin; create role observabr_writer nologin; create role observabr_backup nologin; create role observabr_api nologin; create role observabr_scout nologin; create schema extensions; create extension pg_trgm with schema extensions; create extension unaccent with schema extensions; grant usage on schema extensions to observabr_reader,observabr_writer,observabr_backup;"
  await execute('docker',['exec',container,'psql','-X','-q','-U','postgres','-v','ON_ERROR_STOP=1','-c',init],{timeout:30000})
  await execute('docker',['cp',verified,container+':/tmp/archive.dump'],{timeout:30000})
  await execute('docker',['exec',container,'pg_restore','-U','postgres','-d','postgres','--exit-on-error','--single-transaction','--no-owner','/tmp/archive.dump'],{timeout:240000,maxBuffer:1024*1024})
  const sql=SETTINGS+'\n'+queries.map(q=>q+';').join('\n')+
   "\nselect case when (select case when is_called then last_value+1 else last_value end from observabr.data_revisions_revision_seq)>(select coalesce(max(revision),0) from observabr.data_revisions) then 'sequence_ok' else 'sequence_failed' end;"
  // Pass SQL through a private file, avoiding shell interpolation.
  const queryPath=join(root,'verify.sql')
  await writeFile(queryPath,sql,{flag:'wx',mode:0o600})
  await execute('docker',['cp',queryPath,container+':/tmp/verify.sql'],{timeout:30000})
  const after=(await execute('docker',['exec',container,'psql','-X','-qAt','-U','postgres','-v','ON_ERROR_STOP=1','-f','/tmp/verify.sql'],{timeout:120000,maxBuffer:1024*1024})).stdout.trimEnd().split('\n')
  if(after.pop()!=='sequence_ok'||JSON.stringify(before)!==JSON.stringify(after))throw Error('Restore fingerprint mismatch')
  const total=before.slice(1,TABLES.length+1).reduce((n,v)=>n+Number(JSON.parse(v).rows),0)
  return total
 }finally{
  if(container&&/^[a-f0-9]{64}$/.test(container))await execute('docker',['rm','-f',container],{timeout:30000}).catch(()=>undefined)
 }
}
async function recoverOnly(){
 const started=performance.now()
 let stage='confirmation',root='',key:Buffer|undefined
 try{
  if(process.env.ARCHIVE_CONFIRM!=='archive-recover')throw Error('Explicit recovery confirmation required')
  stage='vault_configuration'
  vaultConfig(process.env,'recover')
  stage='encryption_key_format'
  key=vaultKey(process.env.ARCHIVE_KEY_HEX)
  const digest=process.env.ARCHIVE_DIGEST||'',referenceDigest=process.env.ARCHIVE_REFERENCE_DIGEST||''
  stage='digest_format'
  if(!/^[a-f0-9]{64}$/.test(digest))throw Error('Invalid digest')
  stage='reference_digest_format'
  if(!/^[a-f0-9]{64}$/.test(referenceDigest))throw Error('Invalid reference digest')
  stage='temporary_directory'
  root=await mkdtemp(join(tmpdir(),'observabr-vault-recover-'))
  stage='vault_transport'
  const transport=await r2Vault(root,process.env,'recover')
  const recovered=await recoverArchive(transport,root,digest,referenceDigest,key,value=>{stage=value})
  stage='isolated_restore'
  const total=await restoreVerified(root,recovered.verified,recovered.reference)
  const age=recovered.capturedAt===null?null:Math.round((Date.now()-Date.parse(recovered.capturedAt))/1000)
  console.log('ARCHIVE_VAULT_RECOVERY_OK tables='+TABLES.length+' rows='+total+' recoverySeconds='+Math.ceil((performance.now()-started)/1000)+' snapshotAgeSeconds='+(age===null||age<0?'unknown':age))
 }catch(error){
  const code=error instanceof VaultDiagnosticError?error.diagnostic:'FAILED'
  console.error('ARCHIVE_VAULT_RECOVERY_FAILED stage='+stage+' code='+code)
  process.exitCode=1
 }finally{key?.fill(0);if(root)await rm(root,{recursive:true,force:true})}
}
async function main(){
 const mode=process.env.ARCHIVE_MODE||''
 if(mode==='recover')return recoverOnly()
 const persist=process.env.ARCHIVE_PERSIST==='true'
 if(mode==='live'&&process.env.ARCHIVE_CONFIRM!==(persist?'archive-publish':'restore-readonly'))throw Error('Explicit archive confirmation required')
 if(persist&&mode==='live')vaultConfig(process.env)

 const config=archiveTarget(process.env.BACKUP_DATABASE_URL||'',mode)
 const root=await mkdtemp(join(tmpdir(),'observabr-real-archive-'))
 const dump=join(root,'source.dump'),encrypted=join(root,'archive.obr'),verified=join(root,'verified.dump')
 let stage='connection'
 const client=new pg.Client({...config,connectionTimeoutMillis:8000,statement_timeout:60000,
  ssl:mode==='live'?{ca:await readFile(CA,'utf8'),rejectUnauthorized:true}:false,
  options:'-c default_transaction_read_only=on'})
 const key=persist&&mode==='live'?vaultKey(process.env.ARCHIVE_KEY_HEX):randomBytes(32)
 try{
  await client.connect()
  const preflight=(await client.query("select current_user as role, pg_has_role(current_user,'observabr_backup','member') as backup, pg_has_role(current_user,'observabr_writer','member') as writer, pg_has_role(current_user,'observabr_reader','member') as reader, (select rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication from pg_roles where rolname=current_user) as elevated, current_setting('server_version_num')::int as version, pg_database_size(current_database())::text as bytes")).rows[0]
  const expected=mode==='live'?'observabr_archive_login':'observabr_archive_fixture'
  if(preflight.role!==expected||!preflight.backup||preflight.writer||preflight.reader||preflight.elevated||
     preflight.version<170000||preflight.version>=180000||Number(preflight.bytes)>500000000)throw Error('Archive preflight refused')
  await client.query('set role observabr_backup')
  const capturedAt=new Date().toISOString() // conservative start of the snapshot window
  await client.query('begin isolation level repeatable read read only')
  await client.query(SETTINGS)
  stage='source_fingerprint'
  const snapshot=(await client.query('select pg_export_snapshot() as id')).rows[0].id as string
  const before=await fingerprint(client)
  stage='snapshot_dump'
  await captureDump(config,mode,snapshot,dump)
  await client.query('commit')
  await client.end()
  console.log('ARCHIVE_CAPTURE_OK tables='+TABLES.length+' bytes='+(await stat(dump)).size)
  stage='crypto'
  const hash=await fileHash(dump)
  await encryptBackup(dump,encrypted,key)
  await decryptBackup(encrypted,verified,key)
  if(await fileHash(verified)!==hash)throw Error('Archive roundtrip mismatch')
  await rm(dump)
  let rows:number
  if(persist){
   stage='vault_publish'
   const transport=mode==='fixture'?fixtureVault(root):await r2Vault(root)
   const published=await publishArchive(transport,root,encrypted,hash,before,key,capturedAt)
   // The restored dump must come from the downloaded ciphertext, not the local original.
   await rm(verified)
   await rm(encrypted)
   stage='vault_recover'
   const recovered=await recoverArchive(transport,root,published.digest,published.referenceDigest,key)
   if(JSON.stringify(recovered.reference)!==JSON.stringify(before))throw Error('Recovered reference mismatch')
   stage='isolated_restore'
   rows=await restoreVerified(root,recovered.verified,recovered.reference)
   console.log('ARCHIVE_VAULT_VERIFIED mode='+mode+' sha256='+published.digest+' referenceSha256='+published.referenceDigest+' bytes='+published.dumpBytes+' rows='+rows+' capturedAt='+capturedAt)
  }else{
   stage='isolated_restore'
   rows=await restoreVerified(root,verified,before)
  }
  console.log('ARCHIVE_REAL_RESTORE_OK mode='+mode+' tables='+TABLES.length+' rows='+rows+' evidence=true rowHashes=true foreignKeys=true rls=true acl=true sequenceSafe=true')
 }catch{
  console.error('ARCHIVE_REAL_RESTORE_FAILED stage='+stage)
  process.exitCode=1
 }finally{
  key.fill(0)
  await client.end().catch(()=>undefined)
  await rm(root,{recursive:true,force:true})
 }
}
if(import.meta.main)await main().catch(()=>{console.error('ARCHIVE_REAL_RESTORE_FAILED stage=configuration');process.exitCode=1})
