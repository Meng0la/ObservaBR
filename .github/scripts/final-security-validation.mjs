import {readFile,writeFile,rm} from 'node:fs/promises'
import {backupKey,encryptBackup,decryptBackup,fileHash} from '../../packages/scout/backup.ts'

const mode=process.argv[2]
const required=(name)=>{
 const value=process.env[name]
 if(!value)throw Error(`${name} ausente`)
 return value
}

if(mode==='encrypt'){
 const plain=required('BACKUP_PLAIN'),encrypted=required('BACKUP_ENCRYPTED')
 const verification=required('BACKUP_VERIFY'),manifestPath=required('BACKUP_MANIFEST')
 const key=backupKey(process.env.BACKUP_KEY_HEX)
 try{
  const plainSha256=await fileHash(plain)
  const metadata=await encryptBackup(plain,encrypted,key)
  await decryptBackup(encrypted,verification,key)
  if(await fileHash(verification)!==plainSha256)throw Error('Round-trip divergente')
  const manifest={...metadata,plainSha256,encryptedSha256:await fileHash(encrypted),schema:'observabr',format:'tar-schema-plus-csv',source:'production',restoreTest:'pending-isolated-postgresql'}
  await writeFile(manifestPath,JSON.stringify(manifest,null,2),{flag:'wx',mode:0o600})
  console.log(JSON.stringify({encrypted:true,authenticated:true,hashes:true,ciphertextBytes:metadata.ciphertextBytes}))
 }finally{
  await rm(plain,{force:true})
  await rm(verification,{force:true})
 }
}else if(mode==='decrypt'){
 const encrypted=required('BACKUP_ENCRYPTED'),plain=required('BACKUP_PLAIN')
 const manifest=JSON.parse(await readFile(required('BACKUP_MANIFEST'),'utf8'))
 if(await fileHash(encrypted)!==manifest.encryptedSha256)throw Error('Hash cifrado divergente')
 await decryptBackup(encrypted,plain,backupKey(process.env.BACKUP_KEY_HEX))
 if(await fileHash(plain)!==manifest.plainSha256){await rm(plain,{force:true});throw Error('Hash autenticado divergente')}
 console.log(JSON.stringify({decrypted:true,authenticated:true,hashes:true}))
}else if(mode==='finalize'){
 const production=JSON.parse(await readFile(required('PRODUCTION_VALIDATION'),'utf8'))
 const restored=JSON.parse(await readFile(required('RESTORED_VALIDATION'),'utf8'))
 if(JSON.stringify(production)!==JSON.stringify(restored))throw Error('Restauração diverge da produção')
 const dryRun=await readFile(required('DRY_RUN_OUTPUT'),'utf8')
 const pending=[...new Set(dryRun.match(/202\d{11}_[a-z0-9_]+\.sql/g)??[])].sort()
 const expected=['20261127123000_security_hardening.sql','20261130104943_secure_keep_cycle_identity_utf8.sql']
 if(JSON.stringify(pending)!==JSON.stringify(expected))throw Error(`Migrations inesperadas no dry-run: ${pending.join(',')}`)
 const manifestPath=required('BACKUP_MANIFEST')
 const manifest=JSON.parse(await readFile(manifestPath,'utf8'))
 manifest.restoreTest='isolated-postgresql-restored-and-compared'
 manifest.validation={counts:restored.counts,invalidEvidenceHashes:restored.invalidEvidenceHashes,rlsEnabled:restored.rlsEnabled,tables:restored.tables,policies:restored.policies,functions:restored.functions,aliases:restored.aliases}
 await writeFile(manifestPath,JSON.stringify(manifest,null,2),{mode:0o600})
 const report={createdAt:new Date().toISOString(),backup:{encrypted:true,algorithm:manifest.algorithm,encryptedSha256:manifest.encryptedSha256,plainSha256:manifest.plainSha256,restoreTest:manifest.restoreTest},validation:manifest.validation,dryRun:{applied:false,includeAll:true,target:'isolated-restoration-with-production-history',pending},productionUnchanged:true}
 await writeFile(required('VALIDATION_REPORT'),JSON.stringify(report,null,2),{flag:'wx',mode:0o600})
 console.log(JSON.stringify({restoration:true,pending,productionUnchanged:true}))
}else throw Error('Modo inválido')
