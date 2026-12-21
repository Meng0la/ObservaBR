import {createHash} from 'node:crypto'
import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {collectionUrl,configureCollectionBudget,parsePage,readCollectionPage} from '../../packages/collectors/camara/index.ts'

export async function collectExpensePage(owner:string,year:number,page:number,read=readCollectionPage,allowEmpty=false,archiveAmounts=false){
 if(year<2008||year>new Date().getUTCFullYear()||!Number.isInteger(year))throw Error('Ano inválido')
 const task={kind:'expense',owner,year} as const
 const url=collectionUrl(task,page).href
 const response=await read(task,page)
 if(response.url!==url||response.page!==page||!response.raw.length||response.raw.length>512*1024)throw Error('Página fora do recorte')
 const {records,next,monetaryVariantOf,sourceRows}=parsePage(response.raw,task,page,url,archiveAmounts)
 if((!allowEmpty&&records.length<1)||records.length>100)throw Error('Quantidade fora do recorte')
 const data=records.map(({id,date,title,amount,data,field})=>{
  if(data.year!==year||!Number.isInteger(data.month)||Number(data.month)<1||Number(data.month)>12)throw Error('Competência inválida')
  const base=monetaryVariantOf.get(id)
  return {id,date,category:title,reportedNet:amount,gross:data.gross,withheld:data.withheld,month:data.month,field,...(base?{monetaryVariantOf:base}:{})}
 })
 const sourceSha256=createHash('sha256').update(response.raw).digest('hex')
 const payload={version:1,sourceSha256,source:'camara',kind:'expense',owner,year,page,url,next,records:data}
 const bytes=Buffer.from(JSON.stringify(payload)+'\n')
 const sha256=createHash('sha256').update(bytes).digest('hex')
 const filename=`observabr-ingest-v1-camara-expense-${owner}-${year}-p${page}-${sha256}.json`
 return {bytes,sha256,filename,rows:data.length,next,sourceRows}
}

if(import.meta.main){
 const {OWNER,YEAR,PAGE,OUTPUT_DIR}=process.env
 if(!OWNER||!YEAR||!PAGE||!OUTPUT_DIR)throw Error('Recorte e pasta de saída obrigatórios')
 configureCollectionBudget({deadline:Date.now()+25000,maxRequests:2,maxBytes:512*1024})
 try{
  const {bytes,sha256,filename,rows}=await collectExpensePage(OWNER,Number(YEAR),Number(PAGE))
  await writeFile(join(OUTPUT_DIR,filename),bytes,{flag:'wx',mode:0o600})
  console.log(JSON.stringify({sha256,filename,rows,bytes:bytes.length}))
 }finally{configureCollectionBudget()}
}
