import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {RemoteFailure,CollectionBudgetExceeded,collectionUrl,type Task} from '../packages/collectors/camara/index.ts'
import {projectInstitutionalPage,runInstitutionalR2} from '../scripts/storage/collect-institutional-r2.ts'

const now=new Date('2026-12-23T00:00:00Z')
const deadline=()=>Date.now()+240_000
const envelope=(dados:unknown[],next=false)=>Buffer.from(JSON.stringify({dados,links:next?[{rel:'next'}]:[]}))
const samples={
 politician:[{id:123,nome:'Deputado Teste',siglaPartido:'X',siglaUf:'SP',idLegislatura:57}],
 proposal:[{id:456,siglaTipo:'PL',numero:23,ano:2026,ementa:'Proposição sintética'}],
 vote:[{id:'456-1',data:'2026-12-01',descricao:'Votação sintética'}],
 ballot:[{deputado_:{id:123,nome:'Deputado Teste',siglaPartido:'X',siglaUf:'SP'},tipoVoto:'Sim',dataRegistroVoto:'2026-12-01T18:00:00'}]
}
async function project(task:Task,page:number,next=false){
 if(task.kind==='expense')throw Error('wrong test')
 const rows=task.kind==='vote'?samples.vote.map(v=>({...v,data:task.year+'-'+String(task.month).padStart(2,'0')+'-01'})):task.kind==='proposal'?samples.proposal.map(v=>({...v,ano:task.year})):samples[task.kind]
 const raw=envelope(rows,next)
 return projectInstitutionalPage(task,page,async()=>({page,url:collectionUrl(task,page).href,raw}))
}

function fixture(){
 type P=Parameters<typeof runInstitutionalR2>[0]
 let checkpoint:Awaited<ReturnType<P['read']>>=null
 const written:string[]=[]
 const tasks:Task[]=[]
 const objects=new Map<string,Buffer>()
 const ports:P={
  read:async()=>checkpoint,
  save:async(body,etag)=>{assert.equal(etag,checkpoint?.etag??null);written.push('checkpoint');checkpoint={etag:'version',body}},
  fetch:async(task,page)=>{tasks.push(task);return project(task,page)},
  write:async(file)=>{assert.equal(createHash('sha256').update(file.bytes).digest('hex'),file.sha256);written.push(file.filename);objects.set(file.filename,file.bytes)}
 }
 return {ports,written,tasks,objects,checkpoint:()=>checkpoint}
}

test('projeta os quatro tipos institucionais preservando hash, bytes oficiais, posição e vínculo',async()=>{
 const tasks:Task[]=[{kind:'politician',year:2026,roster:'period'},{kind:'proposal',year:2026,owner:'123'},
  {kind:'vote',year:2026,month:12},{kind:'ballot',year:2026,owner:'456-1'}]
 for(const task of tasks){
  const file=await project(task,1)
  const body=JSON.parse(file.bytes.toString())
  assert.equal(file.sourceSha256,createHash('sha256').update(Buffer.from(body.rawBase64,'base64')).digest('hex'))
  assert.equal(body.records[0].field,'/dados/0')
  assert.equal(body.url,collectionUrl(task,1).href)
  assert.deepEqual(file,(await project(task,1)))
  if(task.kind==='politician')assert.equal(body.records[0].data.party,null)
  if(task.kind==='proposal')assert.equal(body.records[0].id,'456:123')
  if(task.kind==='ballot')assert.equal(body.records[0].data.voteId,'456-1')
 }
})
test('não mistura despesas, escopo incorreto ou votação nominal paginada',async()=>{
 await assert.rejects(projectInstitutionalPage({kind:'expense',year:2026,owner:'123'},1))
 await assert.rejects(projectInstitutionalPage({kind:'proposal',year:2026},1,async()=>({page:2,url:'https://example.com',raw:envelope([])})))
 await assert.rejects(project({kind:'ballot',year:2026,owner:'456-1'},1,true))
})

test('retoma de checkpoint separado e percorre cadastro, propostas globais/vinculadas, votações e nominais',async()=>{
 const f=fixture()
 const first=await runInstitutionalR2(f.ports,deadline(),now)
 assert.equal(first.pages,4)
 assert.equal(f.written.at(-1),'checkpoint')
 assert.equal(first.manifestSha256,createHash('sha256').update(f.objects.get(f.written.at(-2)!)!).digest('hex'))
 assert.equal(first.archivedBytes,[...f.objects.values()].reduce((n,b)=>n+b.length,0))
 assert.match(f.written.at(-2)!,/^control\/institutional-ingest-v1\//)
 const second=await runInstitutionalR2(f.ports,deadline(),now)
 assert.equal(second.archivedPages,8)
 assert.notEqual(second.manifestSha256,first.manifestSha256)
 assert.equal(second.manifestSha256,createHash('sha256').update(f.objects.get(f.written.at(-2)!)!).digest('hex'))
 assert.equal(f.tasks[0].kind,'politician')
 assert.equal(f.tasks[1].roster,'period')
 assert.ok(f.tasks.some(t=>t.kind==='proposal'&&t.owner==='123'))
 assert.ok(f.tasks.some(t=>t.kind==='vote'&&t.month===12))
 assert.ok(f.tasks.some(t=>t.kind==='ballot'&&t.owner==='456-1'))
 assert.equal(f.tasks.find(t=>t.kind==='vote')?.year,2026)
})
test('erro de origem não avança página nem bloqueia os demais tipos',async()=>{
 const f=fixture(), fetch=f.ports.fetch
 f.ports.fetch=async(task,page)=>{if(task.kind==='politician'&&task.roster==='period')throw Error('source');return fetch(task,page)}
 const r=await runInstitutionalR2(f.ports,deadline(),now)
 assert.ok(r.failed)
 assert.deepEqual(r.failedLanes,[1])
 assert.ok(r.kinds.proposal>0)
 f.ports.fetch=fetch
 for(let i=0;i<2;i++)await runInstitutionalR2(f.ports,deadline(),now)
 assert.ok(f.tasks.some(t=>t.roster==='period'))
})
test('erro da gravação não confirma a página; manifesto e checkpoint só após readback',async()=>{
 const f=fixture(),write=f.ports.write
 f.ports.write=async(file)=>{if(file.filename.includes('/proposal/'))throw Error('write');await write(file)}
 const r=await runInstitutionalR2(f.ports,deadline(),now)
 assert.ok(r.failed)
 assert.equal(r.pages,2)
 assert.equal(f.written.at(-1),'checkpoint')
 f.ports.write=write
 f.tasks.length=0
 await runInstitutionalR2(f.ports,deadline(),now)
 assert.equal(f.tasks[0].kind,'proposal')
})
test('checkpoint ausente ou inválido não publica manifestos sem confirmação',async()=>{
 const f=fixture()
 f.ports.save=async()=>{throw Error('etag conflitante')}
 await assert.rejects(runInstitutionalR2(f.ports,deadline(),now),/etag/)
 assert.equal(f.checkpoint(),null)
 f.ports.read=async()=>({etag:'invalid',body:{version:2}})
 f.written.length=0
 await assert.rejects(runInstitutionalR2(f.ports,deadline(),now))
 assert.deepEqual(f.written,[])
})
test('workflow mantém gate, lock, segredos privados e não inclui credenciais do banco',async()=>{
 const wf=await readFile(new URL('../.github/workflows/collection-institutional-r2.yml',import.meta.url),'utf8')
 assert.match(wf,/refs\/heads\/main/)
 assert.match(wf,/OBSERVABR_R2_ONLY_ENABLED == 'true'/)
 assert.match(wf,/OBSERVABR_R2_INSTITUTIONAL_ENABLED == 'true'/)
 assert.match(wf,/group: scout-production/)
 assert.match(wf,/workflow_dispatch:/)
 assert.doesNotMatch(wf,/DATABASE_URL|SUPABASE|upload-artifact/)
})

test('orçamento esgotado sem página não inventa confirmação; roda outra fila depois',async()=>{
 const f=fixture(), fetch=f.ports.fetch
 await runInstitutionalR2(f.ports,deadline(),now)
 const before=f.checkpoint()!.body
 assert.ok(before&&typeof before==='object')
 f.written.length=0
 f.ports.fetch=async()=>{throw new CollectionBudgetExceeded('secret','deadline','timeout')}
 const r=await runInstitutionalR2(f.ports,deadline(),now)
 assert.equal(r.status,'request_guard')
 assert.equal(r.failed,true)
 assert.equal(r.pages,0)
 assert.deepEqual(r.guard,{lane:4,limit:'deadline',lastFailure:'timeout'})
 assert.deepEqual(f.written,['checkpoint'])
 const after=f.checkpoint()!.body
 assert.deepEqual(after,{...before,lane:5})
 assert.equal(r.archivedPages,4)
 assert.equal(r.manifestSha256,(before as {publications:{sha256:string}[]}).publications.at(-1)!.sha256)
 assert.doesNotMatch(JSON.stringify(r),/secret/)
 f.ports.fetch=fetch
 const resumed=await runInstitutionalR2(f.ports,deadline(),now)
 assert.ok(resumed.pages>0)
 assert.ok(f.tasks.some(t=>t.kind==='vote'))
})

test('nominal com timeout fica pendente, os próximos IDs não são descartados',async()=>{
 const f=fixture(),fetch=f.ports.fetch
 await runInstitutionalR2(f.ports,deadline(),now)
 // Simula a página oficial de votações já confirmada contendo dois IDs.
 const prior=f.checkpoint()!
 const prev=prior.body as Parameters<typeof f.ports.save>[0]
 await f.ports.save({...prev,lane:5,pendingBallots:['456-1','456-2']},prior.etag)
 const seen:string[]=[]
 f.ports.fetch=async(task,page)=>{
  if(task.kind==='ballot'){
   seen.push(task.owner!)
   if(task.owner==='456-1')throw Object.assign(Error('proxy-secret'),{code:'ABORT_ERR'})
  }
  return fetch(task,page)
 }
 const first=await runInstitutionalR2(f.ports,deadline(),now)
 assert.equal(first.failed,true)
 assert.deepEqual(first.sourceFailures,[{lane:5,kind:'ballot',year:2026,page:1,stage:'source',httpStatus:null,reason:'timeout'}])
 const current=f.checkpoint()!.body as Parameters<typeof f.ports.save>[0]
 assert.deepEqual(current.pendingBallots,['456-2','456-1'])
 assert.equal(current.pages,prev.pages+first.pages)
 assert.doesNotMatch(JSON.stringify(first),/proxy-secret/)
 f.ports.fetch=async(task,page)=>{if(task.kind==='ballot')seen.push(task.owner!);return fetch(task,page)}
 await runInstitutionalR2(f.ports,deadline(),now)
 assert.ok(seen.includes('456-2'))
 assert.deepEqual(seen.slice(0,2),['456-1','456-2'])
})

test('falha de arquivo continua fechada mesmo após uma falha de fonte',async()=>{
 const f=fixture(), fetch=f.ports.fetch
 f.ports.fetch=async(task,page)=>{if(task.kind==='politician')throw Object.assign(Error('secret'),{code:'ABORT_ERR'});return fetch(task,page)}
 f.ports.write=async()=>{throw Error('R2')}
 const r=await runInstitutionalR2(f.ports,deadline(),now)
 assert.equal(r.phase,'archive')
 assert.equal(r.failed,true)
 assert.equal(r.pages,0)
 assert.equal(f.checkpoint(),null)
})

test('limite de tentativas é opt-in e 429 não é repetido no transporte institucional',()=>{
 const code=`import {configureCollectionBudget,collectionUsage,collectionFailureCategory,readCollectionPage} from './packages/collectors/camara/index.ts';
 configureCollectionBudget({deadline:Date.now()+150000,maxRequests:12,maxBytes:6*1024*1024,maxAttempts:1});
 try{await readCollectionPage({kind:'politician',year:2026})}catch(e){console.log(JSON.stringify({reason:collectionFailureCategory(e),usage:collectionUsage()}))}`
 for(const [scenario,reason] of [['ABORT_ERR','timeout'],['ENOTFOUND','dns'],['retry','http_429']]){
  const run=spawnSync(process.execPath,['--import','./tests/fixtures/pilot-source-budget.mjs','--input-type=module','-e',code],{
   cwd:fileURLToPath(new URL('..',import.meta.url)),encoding:'utf8',timeout:15000,env:{TEST_SOURCE_FAILURE:scenario}
  })
  assert.equal(run.status,0,run.stderr)
  assert.deepEqual(JSON.parse(run.stdout),{reason,usage:{requests:1,bytes:0}})
 }
})

test('429 encerra toda a rodada institucional sem novo pedido nem manifesto vazio',()=>{
 const code=`import {configureCollectionBudget,collectionUsage} from './packages/collectors/camara/index.ts';
 import {runInstitutionalR2,projectInstitutionalPage} from './scripts/storage/collect-institutional-r2.ts';
 const deadline=Date.now()+240000;
 configureCollectionBudget({deadline:deadline-90000,maxRequests:12,maxBytes:6*1024*1024,maxAttempts:1});
 let saved;
 const result=await runInstitutionalR2({read:async()=>null,fetch:projectInstitutionalPage,write:async()=>{throw Error('unexpected write')},
 save:async(body,etag)=>{if(etag!==null)throw Error('unexpected version');saved=body}},deadline,new Date('2026-12-23T00:00:00Z'));
 console.log(JSON.stringify({result,usage:collectionUsage(),saved:{pages:saved.pages,lane:saved.lane,publications:saved.publications}}))`
 const run=spawnSync(process.execPath,['--import','./tests/fixtures/pilot-source-budget.mjs','--input-type=module','-e',code],{
  cwd:fileURLToPath(new URL('..',import.meta.url)),encoding:'utf8',timeout:15000,env:{TEST_SOURCE_FAILURE:'retry'}
 })
 assert.equal(run.status,0,run.stderr)
 const {result,usage,saved}=JSON.parse(run.stdout)
 assert.equal(result.status,'source_rate_limited')
 assert.equal(result.failed,true)
 assert.deepEqual(usage,{requests:1,bytes:0})
 assert.deepEqual(saved,{pages:0,lane:1,publications:[]})
})

test('cadastro privado conserva nomes históricos somente com URI oficial do mesmo ID',async()=>{
 const task:Task={kind:'politician',year:2026,roster:'period'}
 const row={...samples.politician[0],uri:'https://dadosabertos.camara.leg.br/api/v2/deputados/123'}
 const variant={...row,nome:'Nome anterior'}
 const read=(raw:Buffer,t=task)=>projectInstitutionalPage(t,6,async()=>({page:6,url:collectionUrl(t,6).href,raw}))
 const raw=envelope([row,variant],true)
 const file=await read(raw)
 const body=JSON.parse(file.bytes.toString())
 assert.deepEqual([file.rows,file.projected,file.next,file.ids],[2,1,true,['123']])
 assert.deepEqual(Buffer.from(body.rawBase64,'base64'),raw)
 assert.deepEqual(body.observations.map((o:{field:string})=>o.field),['/dados/0','/dados/1'])
 assert.equal(body.records[0].data.party,null)
 await assert.rejects(read(raw,{kind:'politician',year:2026}))
 for(const change of [{uri:undefined},{uri:row.uri+'4'},{siglaUf:'DF'},{nome:''}]){
  await assert.rejects(read(envelope([row,{...variant,...change}])))
 }
})

test('diagnóstico seguro e retomada da mesma página histórica',async()=>{
 for(const stage of ['source','json','contract','pagination']){
  const f=fixture(), fetch=f.ports.fetch
  f.ports.fetch=async(task,page)=>{
   if(task.roster!=='period')return fetch(task,page)
   if(stage==='source')throw new RemoteFailure(400,0)
   const raw=stage==='json'?Buffer.from('private-marker'):stage==='contract'?envelope([{nome:'private-marker'}]):envelope([],true)
   return projectInstitutionalPage(task,page,async()=>({page,url:collectionUrl(task,page).href,raw}))
  }
  const result=await runInstitutionalR2(f.ports,deadline(),now)
  assert.deepEqual(result.sourceFailures,[{lane:1,kind:'politician',year:2026,page:1,reason:'other',stage,httpStatus:stage==='source'?400:null}])
  assert.doesNotMatch(JSON.stringify(result),/private-marker/)
  const retries:number[]=[]
  f.ports.fetch=async(task,page)=>{
   if(task.roster==='period')retries.push(page)
   return fetch(task,page)
  }
  await runInstitutionalR2(f.ports,deadline(),now)
  assert.deepEqual(retries,[1])
 }
})
