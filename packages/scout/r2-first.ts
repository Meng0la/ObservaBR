import {execFile} from 'node:child_process'
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {promisify} from 'node:util'
import {readCollectionPage,type Task} from '../collectors/camara/index.ts'
import {collectExpensePage} from '../../scripts/storage/collect-expense-page.ts'

const execute=promisify(execFile)
type Reader=typeof readCollectionPage
type Artifact=Awaited<ReturnType<typeof collectExpensePage>>
type Writer=(artifact:Artifact)=>Promise<void>
const missing=(error:unknown)=>/\((404|NotFound|NoSuchKey)\)/.test(String((error as {stderr?:string}).stderr??''))
export class R2FirstUnavailable extends Error {
 constructor(){super('R2 primeiro: arquivo não confirmado; página preservada na fila')}
}
export function withR2First(write:Writer,read:Reader=readCollectionPage):Reader {
 return async(task:Task,page=1)=>{
  const response=await read(task,page)
  if(task.kind==='expense'){
   try{
    const file=await collectExpensePage(task.owner??'',task.year,page,async()=>response,true)
    await write(file)
    console.log('R2_FIRST_PAGE_OK rows='+file.rows+' bytes='+file.bytes.length+' sha256='+file.sha256)
   }catch{throw new R2FirstUnavailable()}
  }
  return response
 }
}

function withR2<T>(env:NodeJS.ProcessEnv,key:string,op:(ctx:{aws:(command:string,...args:string[])=>ReturnType<typeof execute>;source:string;recovered:string})=>Promise<T>):Promise<T>{
 const endpoint=env.R2_ENDPOINT
 if(!endpoint||!/^https:\/\/[0-9a-f]{32}\.r2\.cloudflarestorage\.com$/.test(endpoint)||
    env.R2_BUCKET!=='observabr-data-lake'||env.AWS_DEFAULT_REGION!=='auto'||
    !env.AWS_ACCESS_KEY_ID||!env.AWS_SECRET_ACCESS_KEY)throw Error('R2 primeiro: configuração do destino inválida')
 return (async()=>{
  const root=await mkdtemp(join(tmpdir(),'obs-r2-first-'))
  try{
   const source=join(root,'data.json'),recovered=join(root,'recovered'),config=join(root,'config')
   await writeFile(config,'[default]\ns3 =\n    addressing_style = path\n',{mode:0o600})
   const childEnv={PATH:env.PATH??'/usr/bin:/bin',LANG:'C.UTF-8',AWS_ACCESS_KEY_ID:env.AWS_ACCESS_KEY_ID,AWS_SECRET_ACCESS_KEY:env.AWS_SECRET_ACCESS_KEY,
    AWS_CONFIG_FILE:config,AWS_SHARED_CREDENTIALS_FILE:'/dev/null',AWS_EC2_METADATA_DISABLED:'true',
    AWS_REQUEST_CHECKSUM_CALCULATION:'when_required',AWS_RESPONSE_CHECKSUM_VALIDATION:'when_required',AWS_MAX_ATTEMPTS:'1',AWS_PAGER:''}
   const aws=(command:string,...rest:string[])=>execute('aws',['--endpoint-url',endpoint,'--region','auto','--no-cli-pager',
    '--cli-connect-timeout','6','--cli-read-timeout','10','s3api',command,'--bucket','observabr-data-lake','--key',key,...rest],
    {env:childEnv,timeout:16_000,maxBuffer:32*1024})
   return await op({aws,source,recovered})
  }finally{await rm(root,{recursive:true,force:true})}
 })()
}

export function r2PageWriter(env:NodeJS.ProcessEnv=process.env):(file:Pick<Artifact,'filename'|'bytes'|'sha256'>)=>Promise<void>{
 return async({filename,bytes,sha256})=>withR2(env,filename,async({aws,source,recovered})=>{
  try{await aws('head-object')}catch(error){
   if(!missing(error))throw new R2FirstUnavailable()
   await writeFile(source,bytes,{mode:0o600})
   try{await aws('put-object','--body',source,'--content-type','application/json','--if-none-match','*','--metadata','sha256='+sha256)}
   catch(error){if(!/\((412|PreconditionFailed)\)/.test(String((error as {stderr?:string}).stderr??'')))throw new R2FirstUnavailable()}
  }
  await aws('get-object',recovered)
  if(!bytes.equals(await readFile(recovered)))throw new R2FirstUnavailable()
 })
}

export function r2ExpenseCheckpoint(env:NodeJS.ProcessEnv=process.env){
 return r2Checkpoint('control/expense-r2-only-v1.json',env)
}
export function r2InstitutionalCheckpoint(env:NodeJS.ProcessEnv=process.env){
 return r2Checkpoint('control/institutional-r2-only-v1.json',env)
}
function r2Checkpoint(cursorKey:string,env:NodeJS.ProcessEnv){
 return {
  read:()=>withR2(env,cursorKey,async({aws,recovered})=>{
   try{
    const {stdout}=await aws('get-object',recovered)
    const {ETag}=JSON.parse(String(stdout))
    if(typeof ETag!=='string'||!/^"[a-f0-9]{32}"$/.test(ETag))throw Error('Versão inválida do checkpoint R2')
    return {etag:ETag,body:JSON.parse(await readFile(recovered,'utf8')) as unknown}
   }catch(error){if(missing(error))return null;throw Error('Não foi possível ler o checkpoint privado do R2')}
  }),
  save:(body:unknown,etag:string|null)=>withR2(env,cursorKey,async({aws,source})=>{
   await writeFile(source,JSON.stringify(body)+'\n',{mode:0o600})
   try{
    await aws('put-object','--body',source,'--content-type','application/json',...(etag?['--if-match',etag]:['--if-none-match','*']))
   }catch{throw Error('Checkpoint do R2 não confirmado; a próxima execução confere o estado') }
  })
 }
}
