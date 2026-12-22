import {Catalog} from '../../packages/intelligence/catalog.ts'
import {selectMembers} from '../../packages/intelligence/identity.ts'
import {IndexProvider,SearchFailure,type SearchProvider,source} from '../../packages/intelligence/search.ts'

export async function runPilot(provider:SearchProvider,catalog=new Catalog()){
 const started=performance.now()
 const directory=await provider.search({kind:'politician'})
 const people=selectMembers(directory.items)
 const pages:{kind:'proposal'|'ballot',owner:string,rows?:number,totalAtRead?:number,indexHash?:string,readAt?:string,failure?:string}[]=[]
 let processingMs=0
 for(const person of people){
  for(const kind of ['proposal','ballot'] as const){
   const query={kind,owner:person.id}
   try{
    const page=await provider.search(query)
    const before=performance.now()
    catalog.inspect(person,kind,page)
    processingMs+=performance.now()-before
    pages.push({...query,rows:page.items.length,totalAtRead:page.total,indexHash:page.sha256,readAt:page.readAt})
   }catch(error){
    if(!(error instanceof SearchFailure))throw error
    pages.push({...query,failure:error.reason})
   }
  }
 }
 const metrics=catalog.metrics()
 const coverage=['proposal','ballot'].map(kind=>{
  const group=pages.filter(p=>p.kind===kind)
  return {kind,successful:group.filter(p=>p.rows!==undefined).length,withRecords:group.filter(p=>p.rows).length,
   inspected:group.reduce((n,p)=>n+(p.rows??0),0)}
 })
 return {
  mode:'dry-run',version:source.id,provider:provider.name,readAt:directory.readAt,directoryHash:directory.sha256,
  people:people.map(({id,uf,party})=>({id,uf,party})),pages,coverage,metrics,
  usage:provider.usage(),processingMs:Math.round(processingMs),elapsedMs:Math.round(performance.now()-started),
  providerCostBRL:0,providerCostPerMemberBRL:0,providerCostPerDocumentBRL:metrics.documents?0:null,
  originalDocumentsFetched:0,published:0,persistedBytes:0,completeQueries:pages.every(p=>p.rows!==undefined)
 }
}

if(import.meta.main){
 const provider=new IndexProvider()
 try{
  const save=process.argv[3]==='--save-review'
  if(process.argv.length!==(save?4:3)||process.argv[2]!=='--dry-run')throw Error('mode')
  const catalog=new Catalog()
  const result=await runPilot(provider,catalog)
  if(save){
   const {ReviewOffice}=await import('../../packages/intelligence/review.ts')
   const office=new ReviewOffice()
   try{
    const run=office.save(result,catalog.snapshot())
    console.log(JSON.stringify({...result,persistedBytes:undefined,localReviewRun:run}))
   }finally{office.close()}
  }else console.log(JSON.stringify(result))
  if(!result.completeQueries||!result.metrics.associations)process.exitCode=1
 }catch(error){
  const reason=error instanceof SearchFailure?error.reason:error instanceof Error&&error.message==='insufficient_directory'?'insufficient_directory':'validation'
  console.error(JSON.stringify({mode:'blocked',reason,usage:provider.usage()}))
  process.exitCode=1
 }
}
