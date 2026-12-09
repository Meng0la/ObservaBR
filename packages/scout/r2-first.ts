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

export function r2PageWriter(env:NodeJS.ProcessEnv=process.env):Writer{
 const endpoint=env.R2_ENDPOINT
 if(!endpoint||!/^https:\/\/[0-9a-f]{32}\.r2\.cloudflarestorage\.com$/.test(endpoint)||
    env.R2_BUCKET!=='observabr-data-lake'||env.AWS_DEFAULT_REGION!=='auto'||
    !env.AWS_ACCESS_KEY_ID||!env.AWS_SECRET_ACCESS_KEY)throw Error('R2 primeiro: configuração do destino inválida')
 return async({filename,bytes,sha256})=>{
  const root=await mkdtemp(join(tmpdir(),'obs-r2-first-'))
  try{
   const source=join(root,'data.json'),recovered=join(root,'recovered'),config=join(root,'config')
   await writeFile(source,bytes,{mode:0o600})
   await writeFile(config,'[default]\ns3 =\n    addressing_style = path\n',{mode:0o600})
   const childEnv={PATH:env.PATH??'/usr/bin:/bin',LANG:'C.UTF-8',AWS_ACCESS_KEY_ID:env.AWS_ACCESS_KEY_ID,AWS_SECRET_ACCESS_KEY:env.AWS_SECRET_ACCESS_KEY,
    AWS_CONFIG_FILE:config,AWS_SHARED_CREDENTIALS_FILE:'/dev/null',AWS_EC2_METADATA_DISABLED:'true',
    AWS_REQUEST_CHECKSUM_CALCULATION:'when_required',AWS_RESPONSE_CHECKSUM_VALIDATION:'when_required',AWS_MAX_ATTEMPTS:'1',AWS_PAGER:''}
   const aws=(command:string,...rest:string[])=>execute('aws',['--endpoint-url',endpoint,'--region','auto','--no-cli-pager',
    '--cli-connect-timeout','6','--cli-read-timeout','10','s3api',command,'--bucket','observabr-data-lake','--key',filename,...rest],
    {env:childEnv,timeout:16_000,maxBuffer:32*1024})
   try{await aws('head-object')}catch(error){
    if(!/\((404|NotFound|NoSuchKey)\)/.test(String((error as {stderr?:string}).stderr??'')))throw new R2FirstUnavailable()
    await aws('put-object','--body',source,'--content-type','application/json','--if-none-match','*','--metadata','sha256='+sha256)
   }
   await aws('get-object',recovered)
   if(!bytes.equals(await readFile(recovered)))throw new R2FirstUnavailable()
  }finally{await rm(root,{recursive:true,force:true})}
 }
}
