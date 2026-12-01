import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,writeFile,readFile,rm,mkdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomBytes} from 'node:crypto'
import {encryptBackup,fileHash} from '../packages/scout/backup.ts'
import {archiveObjectKey,archiveReference,fixtureVault,publishArchive,recoverArchive,vaultConfig,classifyVaultFailure,VaultDiagnosticError} from '../scripts/storage/archive-vault.ts'

test('Vault object key and destination must be segregated',()=>{
 assert.throws(()=>archiveObjectKey('../x','database'))
 assert.throws(()=>vaultConfig({ARCHIVE_R2_BUCKET:'observabr-data-lake'}))
 assert.throws(()=>archiveReference({},'a'.repeat(64)))
})
test('Encrypted archive and reference recover with original key; corruption/wrong key rejected',async()=>{
 const root=await mkdtemp(join(tmpdir(),'archive-vault-test-'))
 try{
  const key=randomBytes(32),dump=join(root,'dump'),encrypted=join(root,'encrypted')
  await writeFile(dump,randomBytes(8192))
  const plainHash=await fileHash(dump)
  await encryptBackup(dump,encrypted,key)
  const transport=fixtureVault(root)
  const expected=Array.from({length:24},(_,i)=>JSON.stringify({fixture:i}))
  const capturedAt='2026-12-01T12:00:00.000Z'
  const pub=await publishArchive(transport,root,encrypted,plainHash,expected,key,capturedAt)
  await rm(dump);await rm(encrypted)
  const dir=join(root,'recover');await mkdir(dir)
  const stages:string[]=[]
  const actual=await recoverArchive(transport,dir,pub.digest,pub.referenceDigest,key,s=>stages.push(s))
  assert.deepEqual(stages,['digest_validation','reference_download','reference_integrity','reference_authentication','reference_validation','database_download','database_integrity','database_authentication','plaintext_integrity'])
  assert.equal(await fileHash(actual.verified),plainHash)
  assert.deepEqual(actual.reference,expected)
  assert.equal(actual.capturedAt,capturedAt)
  const wrong=join(root,'wrong');await mkdir(wrong)
  let failedStage=''
  await assert.rejects(recoverArchive(transport,wrong,pub.digest,pub.referenceDigest,randomBytes(32),s=>{failedStage=s}))
  assert.equal(failedStage,'reference_authentication')
  const file=join(root,archiveObjectKey(pub.digest,'database').replaceAll('/','_'))
  const damaged=await readFile(file);damaged[40]^=1;await writeFile(file,damaged)
  const bad=join(root,'bad');await mkdir(bad)
  await assert.rejects(recoverArchive(transport,bad,pub.digest,pub.referenceDigest,key))
 }finally{await rm(root,{recursive:true,force:true})}
})

test('Recovery configuration rejects writer and PostgreSQL credentials',()=>{
 const base={ARCHIVE_R2_BUCKET:'observabr-archive-private',ARCHIVE_R2_ENDPOINT:'https://90ee5c1d5bb674b346a931d3bb759722.r2.cloudflarestorage.com'}
 const writer={ARCHIVE_R2_ACCESS_KEY_ID:'w'.repeat(32),ARCHIVE_R2_SECRET_ACCESS_KEY:'w'.repeat(64)}
 const reader={ARCHIVE_R2_READ_ACCESS_KEY_ID:'r'.repeat(32),ARCHIVE_R2_READ_SECRET_ACCESS_KEY:'r'.repeat(64)}
 assert.throws(()=>vaultConfig({...base,...writer},'recover'))
 assert.throws(()=>vaultConfig({...base,...reader,...writer},'recover'))
 assert.throws(()=>vaultConfig({...base,...reader,BACKUP_DATABASE_URL:'fixture'},'recover'))
 assert.throws(()=>vaultConfig({...base,...reader},'publish'))
 assert.equal(vaultConfig({...base,...reader},'recover').access,reader.ARCHIVE_R2_READ_ACCESS_KEY_ID)
})
test('Archive reference supports legacy v1 and rejects invalid v2 dates',()=>{
 const digest='a'.repeat(64),base={dumpSha256:digest,plainSha256:'b'.repeat(64),dumpBytes:100,reference:Array(24).fill('{}')}
 assert.equal(archiveReference({...base,version:1},digest).version,1)
 assert.equal(archiveReference({...base,version:2,capturedAt:'2026-12-01T12:00:00.000Z'},digest).version,2)
 for(const capturedAt of ['invalid','2026-02-30T12:00:00.000Z',null])assert.throws(()=>archiveReference({...base,version:2,capturedAt},digest))
})
test('Fixture conditional put cannot overwrite existing bytes',async()=>{
 const root=await mkdtemp(join(tmpdir(),'archive-vault-conditional-'))
 try{
  const one=join(root,'one'),two=join(root,'two')
  await writeFile(one,randomBytes(128));await writeFile(two,randomBytes(128))
  const hash=await fileHash(one),other=await fileHash(two),key=archiveObjectKey(hash,'database')
  const transport=fixtureVault(root)
  await transport.put(one,key,hash,256)
  await transport.put(one,key,hash,256)
  await assert.rejects(transport.put(two,key,other,256))
  const out=join(root,'out')
  await transport.get(key,out,hash,256)
  assert.equal(await fileHash(out),hash)
 }finally{await rm(root,{recursive:true,force:true})}
})

test('Recovery diagnostics distinguish configuration errors without secret values',()=>{
 const base={ARCHIVE_R2_BUCKET:'observabr-archive-private',ARCHIVE_R2_ENDPOINT:'https://90ee5c1d5bb674b346a931d3bb759722.r2.cloudflarestorage.com',ARCHIVE_R2_READ_ACCESS_KEY_ID:'r'.repeat(32),ARCHIVE_R2_READ_SECRET_ACCESS_KEY:'r'.repeat(64)}
 const cases:[NodeJS.ProcessEnv,string][]=[
  [{...base,ARCHIVE_R2_BUCKET:''},'BUCKET_INVALID'],
  [{...base,ARCHIVE_R2_ENDPOINT:''},'ENDPOINT_INVALID'],
  [{...base,ARCHIVE_R2_READ_ACCESS_KEY_ID:''},'ACCESS_KEY_MISSING'],
  [{...base,ARCHIVE_R2_READ_ACCESS_KEY_ID:'invalid private value'},'ACCESS_KEY_FORMAT'],
  [{...base,ARCHIVE_R2_READ_SECRET_ACCESS_KEY:''},'SECRET_KEY_MISSING'],
  [{...base,ARCHIVE_R2_READ_SECRET_ACCESS_KEY:'invalid private value'},'SECRET_KEY_FORMAT'],
  [{...base,BACKUP_DATABASE_URL:'private'},'FORBIDDEN_CREDENTIALS']
 ]
 for(const [env,code] of cases)assert.throws(()=>vaultConfig(env,'recover'),(error:unknown)=>error instanceof VaultDiagnosticError&&error.message===code&&error.diagnostic===code)
})
test('R2 failure classification uses fixed safe codes, never raw stderr',()=>{
 assert.equal(classifyVaultFailure({stderr:'An error occurred (403) when calling the HeadObject operation: private'}),'R2_AUTH_OR_PERMISSION')
 assert.equal(classifyVaultFailure({stderr:'An error occurred (SignatureDoesNotMatch) when calling the GetObject operation: private'}),'R2_AUTH_OR_PERMISSION')
 assert.equal(classifyVaultFailure({stderr:'An error occurred (404) when calling the HeadObject operation: private'}),'R2_OBJECT_NOT_FOUND')
 assert.equal(classifyVaultFailure({stderr:'An error occurred (PreconditionFailed) when calling the GetObject operation: private'}),'R2_CONDITION_FAILED')
 assert.equal(classifyVaultFailure({code:'ENOENT'}),'R2_CLIENT_UNAVAILABLE')
 assert.equal(classifyVaultFailure({stderr:'arbitrary secret value'}),'R2_REQUEST_FAILED')
})
