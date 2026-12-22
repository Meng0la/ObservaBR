// Loaded only in the CLI test subprocess. Both remote transports are replaced
// before the entrypoint imports them. No live credentials or network are needed.
import {registerHooks} from 'node:module'

const script=new URL('../../scripts/storage/collect-expenses-r2-only.ts',import.meta.url).href
const collector=new URL('../../packages/collectors/camara/index.ts',import.meta.url).href
const storage=new URL('../../packages/scout/r2-first.ts',import.meta.url).href

const source=`
 export * from '${collector}'
 import {collectionUrl} from '${collector}'
 export async function readCollectionPage(task,page){
  return {url:collectionUrl(task,page).href,page,raw:Buffer.from('{"dados":[],"links":[]}')}
 }
`
const bucket=`
 let revision
 export function r2ExpenseCheckpoint(){
  return {
   read:async()=>({etag:'previous',body:{version:1,revision:'1b6bdb52-392c-4a16-b38f-e754bfcdf478',
    owners:['123'],index:0,page:1,year:2026,bytes:0,pages:0}}),
   save:async(body,etag)=>{
    if(etag!=='previous'||body.pages!==1||revision&&revision!==body.revision)throw Error('checkpoint')
   }
  }
 }
 export function r2PageWriter(){
  return async file=>{
   if(file.filename.startsWith('control/')){
    if(process.env.TEST_MANIFEST_FAILURE)throw Error('secret-storage-details')
    revision=JSON.parse(file.bytes.toString()).revision
   }
  }
 }
`
registerHooks({
 resolve(specifier,context,next){
  const result=next(specifier,context)
  if(context.parentURL!==script)return result
  const code=result.url===collector?source:result.url===storage?bucket:null
  if(!code)return result
  return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(code)}
 }
})
