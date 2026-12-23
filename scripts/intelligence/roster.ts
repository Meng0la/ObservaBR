import {collectionUsage,configureCollectionBudget,CollectionBudgetExceeded,readCollectionPage} from '../../packages/collectors/camara/index.ts'
import {compareDirectory,limits,planRoster,readRoster,runRosterBatch} from '../../packages/intelligence/roster.ts'
import {directoryPages,IndexProvider} from '../../packages/intelligence/search.ts'

async function readSnapshot(){
 const chunks:Buffer[]=[]
 let bytes=0
 for await(const part of process.stdin){
  bytes+=part.length
  if(bytes>limits.maxInputBytes)throw Error('invalid_input')
  chunks.push(part)
 }
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))).snapshot
}

async function main(){
 const args=process.argv.slice(2)
 if(args[0]!=='--dry-run')throw Error('usage')
 const compare=args.length===2&&args[1]==='--compare-directory'
 if(args.length===1||compare){
  const started=Date.now()
  configureCollectionBudget({honorSuccessDelay:true,deadline:started+limits.deadlineMs,maxRequests:limits.maxRequests,
   maxBytes:limits.maxBytes,attemptTimeoutMs:[15000,15000,15000]})
  try{
   const snapshot=await readRoster(readCollectionPage)
   if(compare){
    const {pages,bytes}=await directoryPages()
    const report=compareDirectory(snapshot,pages.flatMap(p=>p.items))
    console.log(JSON.stringify({report,bytes,pages:pages.map(p=>({url:p.url,sha256:p.sha256,readAt:p.readAt})),
     official:snapshot.pages.map(p=>({url:p.url,sha256:p.sha256,readAt:p.readAt}))}))
    return
   }
   console.log(JSON.stringify({mode:'dry-run',snapshot,plan:planRoster(snapshot),
    usage:{...collectionUsage(),elapsedMs:Date.now()-started},memberRequests:0,published:0,persistedBytes:0}))
  }finally{configureCollectionBudget()}
  return
 }
 const [,flag,batch,countFlag,count,hashFlag,hash]=args
 if(args.length!==7||flag!=='--batch'||countFlag!=='--count'||hashFlag!=='--sha256'||
   !/^[1-9]\d?$/.test(batch)||!/^[1-9]\d{0,2}$/.test(count)||!/^[a-f0-9]{64}$/.test(hash))throw Error('usage')
 const result=await runRosterBatch(await readSnapshot(),hash,Number(count),Number(batch),new IndexProvider())
 console.log(JSON.stringify(result))
 if(!result.completeQueries)process.exitCode=1
}

try{await main()}catch(error){
 const safe=['usage','invalid_input','invalid_source','incomplete_roster','snapshot_mismatch','invalid_batch']
 const reason=error instanceof CollectionBudgetExceeded?'source_budget':
  error instanceof Error&&safe.includes(error.message)?error.message:'source_or_validation'
 console.error(JSON.stringify({mode:'blocked',reason}))
 process.exitCode=1
}
