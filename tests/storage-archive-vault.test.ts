import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,writeFile,readFile,rm,mkdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomBytes} from 'node:crypto'
import {encryptBackup,fileHash} from '../packages/scout/backup.ts'
import {archiveObjectKey,archiveReference,fixtureVault,publishArchive,recoverArchive,vaultConfig} from '../scripts/storage/archive-vault.ts'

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
  const pub=await publishArchive(transport,root,encrypted,plainHash,expected,key)
  await rm(dump);await rm(encrypted)
  const dir=join(root,'recover');await mkdir(dir)
  const actual=await recoverArchive(transport,dir,pub.digest,pub.referenceDigest,key)
  assert.equal(await fileHash(actual.verified),plainHash)
  assert.deepEqual(actual.reference,expected)
  const wrong=join(root,'wrong');await mkdir(wrong)
  await assert.rejects(recoverArchive(transport,wrong,pub.digest,pub.referenceDigest,randomBytes(32)))
  const file=join(root,archiveObjectKey(pub.digest,'database').replaceAll('/','_'))
  const damaged=await readFile(file);damaged[40]^=1;await writeFile(file,damaged)
  const bad=join(root,'bad');await mkdir(bad)
  await assert.rejects(recoverArchive(transport,bad,pub.digest,pub.referenceDigest,key))
 }finally{await rm(root,{recursive:true,force:true})}
})
