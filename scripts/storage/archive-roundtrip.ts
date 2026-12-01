import {randomBytes} from 'node:crypto'
import {join} from 'node:path'
import {stat,rm} from 'node:fs/promises'
import {encryptBackup,decryptBackup,fileHash} from '../../packages/scout/backup.ts'
// Local fixture only; ephemeral key deliberately never leaves this process.
const root=process.argv[2]
if(!root)throw Error('Private rehearsal directory required')
const dump=join(root,'source.dump'),encrypted=join(root,'archive.obr'),verified=join(root,'verified.dump')
const size=(await stat(dump)).size
if(size<1||size>64*1024*1024)throw Error('Fixture dump outside byte budget')
const hash=await fileHash(dump),key=randomBytes(32)
try{
 await encryptBackup(dump,encrypted,key)
 await decryptBackup(encrypted,verified,key)
 if(await fileHash(verified)!==hash)throw Error('Archive hash mismatch')
 await rm(dump)
 console.log('ARCHIVE_CRYPTO_ROUNDTRIP_OK bytes='+size)
}finally{key.fill(0)}
