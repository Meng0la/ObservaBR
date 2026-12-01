// Private, encrypted archive transport. No public data-lake credentials are accepted.
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {stat,writeFile,readFile,copyFile} from 'node:fs/promises'
import {join} from 'node:path'
import {constants} from 'node:fs'
import {backupKey,encryptBackup,decryptBackup,fileHash} from '../../packages/scout/backup.ts'

const execute=promisify(execFile)
const MAX_DUMP=256*1024*1024+36,MAX_REFERENCE=1024*1024
const HASH=/^[a-f0-9]{64}$/
const BUCKET='observabr-archive-private'
const ENDPOINT='https://90ee5c1d5bb674b346a931d3bb759722.r2.cloudflarestorage.com'
type Kind='database'|'reference'
type ArchiveRef={version:1|2,dumpSha256:string,plainSha256:string,dumpBytes:number,reference:string[],capturedAt?:string}
type VaultMode='publish'|'recover'
type VaultDiagnostic='BUCKET_INVALID'|'ENDPOINT_INVALID'|'ACCESS_KEY_MISSING'|'ACCESS_KEY_FORMAT'|'SECRET_KEY_MISSING'|'SECRET_KEY_FORMAT'|'FORBIDDEN_CREDENTIALS'|'R2_AUTH_OR_PERMISSION'|'R2_OBJECT_NOT_FOUND'|'R2_CONDITION_FAILED'|'R2_CLIENT_UNAVAILABLE'|'R2_REQUEST_FAILED'
export class VaultDiagnosticError extends Error{
 readonly diagnostic:VaultDiagnostic
 constructor(diagnostic:VaultDiagnostic){
  super(diagnostic)
  this.diagnostic=diagnostic
 }
}
// Classify only known AWS error codes; never print stderr, command arguments or credentials.
export function classifyVaultFailure(error:unknown):VaultDiagnostic{
 const e=error as {code?:unknown,stderr?:unknown}|null
 if(e?.code==='ENOENT')return 'R2_CLIENT_UNAVAILABLE'
 const stderr=typeof e?.stderr==='string'?e.stderr:''
 const code=/An error occurred \(([A-Za-z0-9]+)\) when calling the/.exec(stderr)?.[1]
 if(code&&['AccessDenied','InvalidAccessKeyId','SignatureDoesNotMatch','InvalidToken','ExpiredToken','InvalidSecurity','403','401','Forbidden','Unauthorized'].includes(code))return 'R2_AUTH_OR_PERMISSION'
 if(code&&['NoSuchKey','NoSuchBucket','NotFound','404'].includes(code))return 'R2_OBJECT_NOT_FOUND'
 if(code&&['PreconditionFailed','412'].includes(code))return 'R2_CONDITION_FAILED'
 return 'R2_REQUEST_FAILED'
}
function validCaptureTime(value:unknown):value is string{
 return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value
}
export type ArchiveTransport={
 put:(path:string,key:string,hash:string,max:number)=>Promise<void>
 get:(key:string,path:string,hash:string,max:number)=>Promise<void>
}
export function archiveObjectKey(digest:string,kind:Kind){
 if(!HASH.test(digest)||!['database','reference'].includes(kind))throw Error('Invalid archive object')
 return 'archives/v1/sha256='+digest+'/'+kind+'.obr'
}
export function vaultConfig(env:NodeJS.ProcessEnv,mode:VaultMode='publish'){
 const access=mode==='recover'?env.ARCHIVE_R2_READ_ACCESS_KEY_ID:env.ARCHIVE_R2_ACCESS_KEY_ID
 const secret=mode==='recover'?env.ARCHIVE_R2_READ_SECRET_ACCESS_KEY:env.ARCHIVE_R2_SECRET_ACCESS_KEY
 if(mode==='recover'&&(env.ARCHIVE_R2_ACCESS_KEY_ID||env.ARCHIVE_R2_SECRET_ACCESS_KEY||env.BACKUP_DATABASE_URL))throw new VaultDiagnosticError('FORBIDDEN_CREDENTIALS')
 if(env.ARCHIVE_R2_BUCKET!==BUCKET)throw new VaultDiagnosticError('BUCKET_INVALID')
 if(env.ARCHIVE_R2_ENDPOINT!==ENDPOINT)throw new VaultDiagnosticError('ENDPOINT_INVALID')
 if(!access)throw new VaultDiagnosticError('ACCESS_KEY_MISSING')
 if(!/^[A-Za-z0-9]{16,128}$/.test(access))throw new VaultDiagnosticError('ACCESS_KEY_FORMAT')
 if(!secret)throw new VaultDiagnosticError('SECRET_KEY_MISSING')
 if(!/^[A-Za-z0-9+/=_-]{32,256}$/.test(secret))throw new VaultDiagnosticError('SECRET_KEY_FORMAT')
 return {access,secret}
}
function validObject(key:string){
 if(!/^archives\/v1\/sha256=[a-f0-9]{64}\/(?:database|reference)\.obr$/.test(key))throw Error('Invalid object key')
}
async function checkedFile(path:string,hash:string,max:number){
 const s=await stat(path)
 if(!s.isFile()||s.size<36||s.size>max||!HASH.test(hash)||await fileHash(path)!==hash)throw Error('Archive object integrity mismatch')
 return s.size
}
export async function r2Vault(root:string,env:NodeJS.ProcessEnv=process.env,mode:VaultMode='publish'):Promise<ArchiveTransport>{
 const {access,secret}=vaultConfig(env,mode)
 const config=join(root,'aws-config')
 await writeFile(config,'[default]\nregion = auto\ns3 =\n    addressing_style = path\n',{flag:'wx',mode:0o600})
 // Do not propagate database passwords, encryption keys, proxies or AWS profile settings.
 const childEnv={PATH:env.PATH,HOME:root,AWS_ACCESS_KEY_ID:access,AWS_SECRET_ACCESS_KEY:secret,
  AWS_CONFIG_FILE:config,AWS_SHARED_CREDENTIALS_FILE:'/dev/null',AWS_DEFAULT_REGION:'auto',
  AWS_EC2_METADATA_DISABLED:'true',AWS_REQUEST_CHECKSUM_CALCULATION:'when_required',
  AWS_RESPONSE_CHECKSUM_VALIDATION:'when_required',AWS_MAX_ATTEMPTS:'2',AWS_PAGER:''}
 async function cli(args:string[]){
  try{
   return (await execute('aws',['--endpoint-url',ENDPOINT,'--region','auto','--no-cli-pager',
    '--cli-connect-timeout','15','--cli-read-timeout','60','s3api',...args],
    {env:childEnv,timeout:180000,maxBuffer:64*1024})).stdout
  }catch(error){throw new VaultDiagnosticError(classifyVaultFailure(error))}
 }
 async function head(key:string,hash:string,max:number){
  validObject(key)
  const h=JSON.parse(await cli(['head-object','--bucket',BUCKET,'--key',key,'--output','json']))
  if(!Number.isSafeInteger(h.ContentLength)||h.ContentLength<36||h.ContentLength>max||
     h.Metadata?.sha256!==hash||typeof h.ETag!=='string'||!/^"[^"\r\n]{1,128}"$/.test(h.ETag))throw Error('Vault metadata mismatch')
  return {bytes:h.ContentLength as number,etag:h.ETag as string}
 }
 return {
  async put(path,key,hash,max){
   if(mode==='recover')throw Error('Read-only recovery transport')
   validObject(key)
   const bytes=await checkedFile(path,hash,max)
   // Never overwrite an existing key; a failed conditional PUT is acceptable only
   // if the subsequent HEAD and download prove it is identical.
   try{await cli(['put-object','--bucket',BUCKET,'--key',key,'--body',path,
    '--content-type','application/octet-stream','--metadata','sha256='+hash,'--if-none-match','*'])}catch{}
   if((await head(key,hash,max)).bytes!==bytes)throw Error('Vault size mismatch')
  },
  async get(key,path,hash,max){
   const h=await head(key,hash,max)
   await cli(['get-object','--bucket',BUCKET,'--key',key,'--if-match',h.etag,path])
   if(await checkedFile(path,hash,max)!==h.bytes)throw Error('Vault download mismatch')
  }
 }
}
export function archiveReference(value:unknown,digest:string):ArchiveRef{
 const a=value as Partial<ArchiveRef>|null
 if(!a||(a.version!==1&&a.version!==2)||
  Object.keys(a).sort().join(',')!==(a.version===1?'dumpBytes,dumpSha256,plainSha256,reference,version':'capturedAt,dumpBytes,dumpSha256,plainSha256,reference,version')||
  (a.version===2&&!validCaptureTime(a.capturedAt))||a.dumpSha256!==digest||!HASH.test(a.dumpSha256||'')||!HASH.test(a.plainSha256||'')||
  !Number.isSafeInteger(a.dumpBytes)||a.dumpBytes!<37||a.dumpBytes!>MAX_DUMP||
  !Array.isArray(a.reference)||a.reference.length!==24||a.reference.some(v=>typeof v!=='string'||v.length>MAX_REFERENCE))throw Error('Invalid authenticated archive reference')
 return a as ArchiveRef
}
export async function publishArchive(transport:ArchiveTransport,root:string,encrypted:string,plainSha256:string,reference:string[],key:Buffer,capturedAt=new Date().toISOString()){
 const dumpBytes=(await stat(encrypted)).size
 if(dumpBytes<37||dumpBytes>MAX_DUMP)throw Error('Archive dump exceeds budget')
 const digest=await fileHash(encrypted)
 const payload=archiveReference({version:2,dumpSha256:digest,plainSha256,dumpBytes,reference,capturedAt},digest)
 const plain=join(root,'reference.json'),cipher=join(root,'reference.obr')
 await writeFile(plain,JSON.stringify(payload),{flag:'wx',mode:0o600})
 if((await stat(plain)).size>MAX_REFERENCE-36)throw Error('Archive reference too large')
 await encryptBackup(plain,cipher,key)
 const referenceDigest=await fileHash(cipher)
 await transport.put(encrypted,archiveObjectKey(digest,'database'),digest,MAX_DUMP)
 await transport.put(cipher,archiveObjectKey(digest,'reference'),referenceDigest,MAX_REFERENCE)
 return {digest,referenceDigest,dumpBytes}
}
type RecoveryStage='digest_validation'|'reference_download'|'reference_integrity'|'reference_authentication'|'reference_validation'|'database_download'|'database_integrity'|'database_authentication'|'plaintext_integrity'
export async function recoverArchive(transport:ArchiveTransport,root:string,digest:string,referenceDigest:string,key:Buffer,onStage:(stage:RecoveryStage)=>void=()=>{}){
 onStage('digest_validation')
 if(!HASH.test(digest)||!HASH.test(referenceDigest))throw Error('Invalid archive digests')
 const cipher=join(root,'recovered-reference.obr'),plain=join(root,'recovered-reference.json')
 const dump=join(root,'recovered-database.obr'),verified=join(root,'recovered.dump')
 onStage('reference_download')
 await transport.get(archiveObjectKey(digest,'reference'),cipher,referenceDigest,MAX_REFERENCE)
 onStage('reference_integrity')
 await checkedFile(cipher,referenceDigest,MAX_REFERENCE)
 onStage('reference_authentication')
 await decryptBackup(cipher,plain,key)
 onStage('reference_validation')
 const payload=archiveReference(JSON.parse(await readFile(plain,'utf8')),digest)
 onStage('database_download')
 await transport.get(archiveObjectKey(digest,'database'),dump,digest,MAX_DUMP)
 onStage('database_integrity')
 if(await checkedFile(dump,digest,MAX_DUMP)!==payload.dumpBytes)throw Error('Recovered size mismatch')
 onStage('database_authentication')
 await decryptBackup(dump,verified,key)
 onStage('plaintext_integrity')
 if(await fileHash(verified)!==payload.plainSha256)throw Error('Recovered dump hash mismatch')
 return {verified,reference:payload.reference,capturedAt:payload.capturedAt??null}
}
// Used only by synthetic fixture; real mode always uses the fixed private R2 bucket.
export function fixtureVault(root:string):ArchiveTransport{
 return {
  async put(path,key,hash,max){
   validObject(key);await checkedFile(path,hash,max)
   const destination=join(root,key.replaceAll('/','_'))
   try{await copyFile(path,destination,constants.COPYFILE_EXCL)}
   catch(error){if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error}
   await checkedFile(destination,hash,max)
  },
  async get(key,path,hash,max){
   validObject(key)
   await copyFile(join(root,key.replaceAll('/','_')),path)
   await checkedFile(path,hash,max)
  }
 }
}
export const vaultKey=backupKey
