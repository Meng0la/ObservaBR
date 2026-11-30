import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {readFile,readdir} from 'node:fs/promises'
import pg from 'pg'

const migrationsDir='supabase/migrations'
const hardening='20261127123000_security_hardening.sql'
const finalCorrection='20261130104943_secure_keep_cycle_identity_utf8.sql'

type FunctionState={definition:string;config:string[]|null;securityDefiner:boolean;volatility:string;owner:string;acl:string[]|null;triggers:number}

async function apply(db:pg.Client,file:string){
 await db.query(await readFile(`${migrationsDir}/${file}`,'utf8'))
}

async function state(db:pg.Client):Promise<FunctionState>{
 return (await db.query<FunctionState>(`
  select pg_get_functiondef(p.oid) definition,p.proconfig config,p.prosecdef "securityDefiner",
   p.provolatile volatility,r.rolname owner,p.proacl::text[] acl,
   (select count(*)::int from pg_trigger t where t.tgfoid=p.oid and not t.tgisinternal) triggers
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_roles r on r.oid=p.proowner
  where n.nspname='observabr' and p.proname='keep_cycle_identity' and p.pronargs=0
 `)).rows[0]
}

async function assertHardened(db:pg.Client){
 const current=await state(db)
 assert.ok(current.definition.includes('new.started_at'))
 assert.ok(current.definition.includes('collection_receipts'))
 assert.ok(current.definition.includes('Conclus\u00e3o exige timestamps de encerramento'))
 assert.deepEqual(current.config,['search_path=observabr, pg_catalog'])
 assert.equal(current.securityDefiner,false)
 assert.equal(current.volatility,'v')
 assert.equal(current.owner,'postgres')
 assert.deepEqual(current.acl,['postgres=X/postgres'])
 assert.equal(current.triggers,1)

 await db.query("insert into collection_jobs(key,kind,task,page) values('migration-order','proposal','{}',1)")
 const cycle=(await db.query("insert into collection_cycles(job_key,mode,scope_from,scope_to) values('migration-order','backfill','2026-01-01','2026-12-31') returning id")).rows[0].id
 await assert.rejects(db.query("update collection_cycles set scope_to='2025-12-31' where id=$1",[cycle]),/Identidade e escopo do ciclo/)
 await assert.rejects(db.query("update collection_cycles set status='complete' where id=$1",[cycle]),/Conclus\u00e3o exige timestamps/)
 await db.query("update collection_cycles set status='partial',finished_at=now() where id=$1",[cycle])
 await assert.rejects(db.query("update collection_cycles set pages=1 where id=$1",[cycle]),/Ciclo encerrado \u00e9 imut\u00e1vel/)
 return current
}

test('ordens de instala\u00e7\u00e3o convergem para keep_cycle_identity segura e UTF-8',{skip:!process.env.TEST_DATABASE_URL},async()=>{
 const target=new URL(process.env.TEST_DATABASE_URL!)
 assert.ok(['localhost','127.0.0.1','[::1]'].includes(target.hostname),'Ensaio de migrations exige PostgreSQL local')
 const adminUrl=new URL(target);adminUrl.pathname='/postgres'
 const admin=new pg.Client({connectionString:adminUrl.href});await admin.connect()
 const suffix=randomBytes(6).toString('hex')
 const names=[`observabr_clean_${suffix}`,`observabr_upgrade_${suffix}`]
 const clients:pg.Client[]=[]
 try{
  const files=(await readdir(migrationsDir)).filter(file=>file.endsWith('.sql')).sort()
  for(const name of names)await admin.query(`create database "${name}"`)
  for(const name of names){
   const url=new URL(target);url.pathname=`/${name}`
   const db=new pg.Client({connectionString:url.href,options:'-c search_path=observabr,public,extensions'});await db.connect();clients.push(db)
  }

  // Scenario 1: a clean installation applies every migration chronologically.
  for(const file of files)await apply(clients[0],file)

  // Scenario 2: production already contains the UTF-8 repair while hardening is pending.
  for(const file of files.filter(file=>file!==hardening&&file!==finalCorrection))await apply(clients[1],file)
  await apply(clients[1],hardening)
  const hardenedBaseline=await state(clients[1])
  await apply(clients[1],finalCorrection)

  const clean=await assertHardened(clients[0])
  const upgraded=await assertHardened(clients[1])
  assert.deepEqual(upgraded,hardenedBaseline)
  assert.deepEqual(upgraded,clean)
 }finally{
  for(const db of clients)await db.end()
  for(const name of names)await admin.query(`drop database if exists "${name}"`)
  await admin.end()
 }
})
