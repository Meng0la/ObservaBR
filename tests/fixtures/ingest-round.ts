import {randomUUID,createHash} from 'node:crypto'
import {collectExpensePage} from '../../scripts/storage/collect-expense-page.ts'
import {buildManifest,describePage} from '../../scripts/storage/ingest-manifest.ts'
import {collectionUrl} from '../../packages/collectors/camara/index.ts'

export async function round(offset:number,documentId=50,amount=25){
 const task={kind:'expense',owner:'999999',year:2026} as const
 const url=collectionUrl(task,1).href
 const data={ano:task.year,mes:9,tipoDespesa:'Alimentação de teste',dataDocumento:'2026-09-01',
  valorLiquido:amount,valorGlosa:0,valorDocumento:amount,codDocumento:documentId}
 const raw=Buffer.from(JSON.stringify({dados:[data],links:[]}))
 const file=await collectExpensePage(task.owner,task.year,1,async()=>({page:1,url,raw}))
 const archivedAt=new Date().toISOString()
 const entry={...describePage(file,task.owner,task.year,1),readBackAt:new Date().toISOString()}
 const start={year:2026,page:1,pages:offset,index:0}
 const manifest=buildManifest(randomUUID(),null,start,{...start,index:1,pages:offset+1},[entry],'ok',
  {GITHUB_RUN_ID:String(9000+offset),GITHUB_SHA:'e'.repeat(40),GITHUB_RUN_ATTEMPT:'1'})
 return {offset,more:false,prefix:createHash('sha256').update(manifest.bytes).digest('hex'),
  groups:[{manifest:JSON.parse(manifest.bytes.toString()),pages:[
   {key:file.filename,archivedAt,payload:file.bytes.toString('base64')}
  ]}]}
}
