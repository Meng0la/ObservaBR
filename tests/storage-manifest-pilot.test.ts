import {test} from 'node:test'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {CollectionBudgetExceeded,collectionUrl,configureCollectionBudget,type Task} from '../packages/collectors/camara/index.ts'
import {pilot} from '../scripts/storage/pilot-ingest-manifest.ts'
import type {StoredObject} from '../scripts/storage/ingest-manifest.ts'

const approved={
 GITHUB_REF:'refs/heads/main',GITHUB_REPOSITORY:'Meng0la/ObservaBR',GITHUB_RUN_ID:'123456789',
 GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_RUN_ATTEMPT:'1',PILOT_PRIVATE_AND_FREE:'true',PILOT_MODE:'write'
}
function source(){
 let calls=0
 return async(task:Task,page=1)=>{
  assert.equal(++calls,1)
  assert.deepEqual(task,{kind:'expense',year:2026,owner:'220605'})
  assert.equal(page,1)
  const dados=[{ano:2026,mes:1,tipoDespesa:'Teste',valorLiquido:2,valorDocumento:2,valorGlosa:0}]
  return {page,url:collectionUrl(task,page).href,raw:Buffer.from(JSON.stringify({dados,links:[{rel:'next'}]}))}
 }
}
const forbidden=async()=>{throw Error('unexpected storage access')}

test('piloto usa um único recorte, exige paridade e nunca escreve no checkpoint geral',async()=>{
 const dry=await pilot({},source(),forbidden)
 assert.equal(dry.verifiedObjects,0)
 assert.equal(dry.projectedRows,1)
 assert.match(dry.pageSha256,/^[a-f0-9]{64}$/)
 const stored:StoredObject[]=[]
 const result=await pilot({...approved,PILOT_PAGE_SHA256:dry.pageSha256},source(),async file=>{stored.push(file)})
 assert.equal(result.verifiedObjects,3)
 assert.equal(stored.length,3)
 const [page,manifest,checkpoint]=stored
 const root='pilot/expense-ingest-v1/123456789/'
 for(const file of stored){
  assert.ok(file.filename.startsWith(root))
  assert.equal(createHash('sha256').update(file.bytes).digest('hex'),file.sha256)
 }
 const cursor=JSON.parse(checkpoint.bytes.toString())
 const receipt=JSON.parse(manifest.bytes.toString())
 assert.equal(checkpoint.filename,root+'checkpoint.json')
 assert.equal(manifest.filename,root+'control/expense-ingest-v1/'+cursor.revision+'.json')
 assert.equal(receipt.revision,cursor.revision)
 assert.equal(receipt.previousRevision,null)
 assert.equal(receipt.entries.length,1)
 assert.equal(page.filename,root+receipt.entries[0].filename)
 assert.equal(cursor.page,2)
 assert.equal(cursor.pages,1)
 assert.equal(result.pageSha256,page.sha256)
 assert.equal(result.bytes,page.bytes.length+manifest.bytes.length+checkpoint.bytes.length)
 assert.doesNotMatch(JSON.stringify(result),/220605|filename|control|owner|revision/)
})

test('recusa hash divergente, execução fora da main, reexecução e confirmação ausente',async()=>{
 const config={...approved,PILOT_PAGE_SHA256:'0'.repeat(64)}
 await assert.rejects(pilot(config,source(),forbidden),/^Error: digest$/)
 for(const override of [{GITHUB_REF:'refs/heads/other'},{GITHUB_RUN_ATTEMPT:'2'},
  {GITHUB_EVENT_NAME:'pull_request'},{GITHUB_REPOSITORY:'other/repo'},{GITHUB_RUN_ID:'../unsafe'},
  {PILOT_PRIVATE_AND_FREE:'false'},{PILOT_PAGE_SHA256:''},{PILOT_MODE:'other'}]){
  await assert.rejects(pilot({...config,...override},forbidden,forbidden),/^Error: configuration$/)
 }
})

test('interrompe na primeira falha de armazenamento e não registra dados da exceção',async()=>{
 const {pageSha256}=await pilot({},source(),forbidden)
 for(const [position,stage] of ['page','manifest','checkpoint'].entries()){
  let count=0
  await assert.rejects(pilot({...approved,PILOT_PAGE_SHA256:pageSha256},source(),async()=>{
   if(count++===position)throw Error('sensitive details')
  }),{message:stage})
  assert.equal(count,position+1)
 }
})

test('workflow exclusivo de acionamento manual e segredos restritos ao último passo',async()=>{
 const yaml=await readFile(new URL('../.github/workflows/storage-manifest-pilot.yml',import.meta.url),'utf8')
 assert.match(yaml,/workflow_dispatch:/)
 assert.match(yaml,/default: dry-run/)
 assert.doesNotMatch(yaml,/schedule:|cron:|push:|pull_request:|DATABASE_URL|collect-expenses-r2-only|upload-artifact/)
 const [before,write]=yaml.split('- name: Gravar e reler')
 assert.doesNotMatch(before,/secrets\./)
 assert.match(write,/inputs.mode == 'write' && inputs.private_and_free/)
 assert.match(write,/secrets.R2_SECRET_ACCESS_KEY/)
})

test('orçamento esgotado não produz resumo de sucesso nem gravação',async()=>{
 await assert.rejects(pilot({},async()=>{throw new CollectionBudgetExceeded()},forbidden),{message:'source_budget'})
})

test('prazo vencido bloqueia antes da rede e o diagnóstico ignora textos não reconhecidos',async()=>{
 configureCollectionBudget({deadline:0,maxRequests:2,maxBytes:512*1024})
 try{
  await assert.rejects(pilot({},undefined,forbidden),{message:'source_budget',diagnostic:' limit=deadline requests=0 bytes=0'})
  const unexpected=Object.assign(new CollectionBudgetExceeded('private'),{limit:'secret',lastFailure:'secret'})
  await assert.rejects(pilot({...approved,PILOT_PAGE_SHA256:'0'.repeat(64)},async()=>{throw unexpected},forbidden),
   {message:'source_budget',diagnostic:' limit=unknown requests=0 bytes=0'})
 }finally{configureCollectionBudget()}
})

test('CLI distingue limites e causas sem imprimir exceções ou detalhes da consulta',()=>{
 for(const [scenario,expected] of [
  ['bytes','limit=bytes requests=1 bytes=524289'],
  ['retry','limit=retry_wait requests=1 bytes=0 last_failure=http_429'],
  ['ABORT_ERR','limit=requests requests=2 bytes=0 last_failure=timeout'],
  ['ENOTFOUND','limit=requests requests=2 bytes=0 last_failure=dns'],
  ['secret-code','limit=requests requests=2 bytes=0 last_failure=other']
 ]){
  const run=spawnSync(process.execPath,['--import','./tests/fixtures/pilot-source-budget.mjs','scripts/storage/pilot-ingest-manifest.ts'],{
   cwd:fileURLToPath(new URL('..',import.meta.url)),encoding:'utf8',timeout:15000,env:{TEST_SOURCE_FAILURE:scenario}
  })
  assert.equal(run.status,1,run.stderr)
  assert.equal(run.stdout,'')
  assert.equal(run.stderr.trim(),'R2_MANIFEST_PILOT_BLOCKED stage=source_budget '+expected)
 }
})
