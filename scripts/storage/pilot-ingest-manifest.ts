import {createHash} from 'node:crypto'
import {CollectionBudgetExceeded,collectionUsage,configureCollectionBudget,readCollectionPage} from '../../packages/collectors/camara/index.ts'
import {r2PageWriter} from '../../packages/scout/r2-first.ts'
import {collectExpensePage} from './collect-expense-page.ts'
import {runR2Only} from './collect-expenses-r2-only.ts'
import type {StoredObject} from './ingest-manifest.ts'

// One fixed institutional resource. No arbitrary owner, URL, bucket or key from workflow inputs.
const owner='220605'
const year=2026
const maxPageBytes=512*1024
type Stage='source_budget'|'configuration'|'source'|'digest'|'page'|'manifest'|'checkpoint'|'validation'
class PilotFailure extends Error {
 readonly diagnostic: string
 constructor(stage:Stage,diagnostic=''){
  super(stage)
  this.diagnostic=diagnostic
 }
}

function budgetDiagnostic(error: CollectionBudgetExceeded) {
 const {requests,bytes}=collectionUsage()
 const limit=['requests','bytes','deadline','retry_wait'].find(value=>value===error.limit)??'unknown'
 const last=['timeout','dns','connection','http_429','http_5xx','other'].find(value=>value===error.lastFailure)
 return ` limit=${limit} requests=${requests} bytes=${bytes}`+(last?` last_failure=${last}`:'')
}

export async function pilot(env:NodeJS.ProcessEnv,read=readCollectionPage,writer=r2PageWriter(env)){
 const mode=env.PILOT_MODE??'dry-run'
 const apply=mode==='write'
 const expected=env.PILOT_PAGE_SHA256??''
 if(!apply&&mode!=='dry-run')throw new PilotFailure('configuration')
 if(apply&&(env.GITHUB_REPOSITORY!=='Meng0la/ObservaBR'||env.GITHUB_REF!=='refs/heads/main'||
    env.GITHUB_EVENT_NAME!=='workflow_dispatch'||env.GITHUB_RUN_ATTEMPT!=='1'||
    !/^[1-9]\d{0,19}$/.test(env.GITHUB_RUN_ID??'')||env.PILOT_PRIVATE_AND_FREE!=='true'||
    !/^[a-f0-9]{64}$/.test(expected)))throw new PilotFailure('configuration')

 const root='pilot/expense-ingest-v1/'+env.GITHUB_RUN_ID+'/'
 let stage:Stage='source'
 let diagnostic=''
 let pageSha256:string|undefined
 let checkpointSha256:string|undefined
 let bytes=0
 let objects=0
 async function store(kind:'page'|'manifest'|'checkpoint',file:StoredObject){
  stage=kind
  if(objects>=3||file.filename.includes('..')||!/^[a-z0-9./-]+$/.test(file.filename))throw new PilotFailure('validation')
  if(apply)await writer({...file,filename:root+file.filename})
  objects++
  bytes+=file.bytes.length
 }
 try{
  const result=await runR2Only({
   singlePage:true,
   read:async()=>null,
   roster:async()=>[owner],
   fetch:async(id,y,n)=>{
    if(id!==owner||y!==year||n!==1)throw new PilotFailure('validation')
    // runR2Only intentionally reduces budget errors to request_guard for all callers.
    const page=await collectExpensePage(owner,year,1,read,false,true).catch(error=>{
     if(error instanceof CollectionBudgetExceeded)diagnostic=budgetDiagnostic(error)
     throw error
    })
    if(page.bytes.length>maxPageBytes)throw new PilotFailure('validation')
    pageSha256=page.sha256
    if(apply&&expected!==page.sha256){
     stage='digest'
     throw new PilotFailure('digest')
    }
    return page
   },
   write:file=>store('page',file),
   writeManifest:file=>store('manifest',file),
   save:async(cursor,etag)=>{
    if(etag!==null||cursor.pages!==1||cursor.bytes!==bytes)throw new PilotFailure('validation')
    const data=Buffer.from(JSON.stringify(cursor)+'\n')
    if(data.length>1024)throw new PilotFailure('validation')
    checkpointSha256=createHash('sha256').update(data).digest('hex')
    await store('checkpoint',{filename:'checkpoint.json',bytes:data,sha256:checkpointSha256})
   }
  },year,Date.now()+240_000)
  if(result.status==='request_guard')throw new PilotFailure('source_budget',diagnostic)
  if(result.status!=='ok'||result.pages!==1||objects!==3||!('manifestSha256' in result)||
     !result.manifestSha256||!pageSha256||!checkpointSha256)throw new PilotFailure('validation')
  return {mode,pageSha256,sourceRows:result.sourceRows,projectedRows:result.rows,bytes,
   verifiedObjects:apply?objects:0,...(apply?{manifestSha256:result.manifestSha256,checkpointSha256}:{})}
 }catch(error){
  throw error instanceof PilotFailure?error:new PilotFailure(stage)
 }
}

if(import.meta.main){
 configureCollectionBudget({deadline:Date.now()+65000,maxRequests:2,maxBytes:maxPageBytes})
 try{
  console.log('R2_MANIFEST_PILOT_OK '+JSON.stringify(await pilot(process.env)))
 }catch(error){
  console.error('R2_MANIFEST_PILOT_BLOCKED stage='+(error instanceof PilotFailure?error.message+error.diagnostic:'validation'))
  process.exitCode=1
 }finally{configureCollectionBudget()}
}
