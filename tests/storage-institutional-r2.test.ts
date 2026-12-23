import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {collectionUrl,type Task} from '../packages/collectors/camara/index.ts'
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
 assert.match(f.written.at(-2)!,/^control\/institutional-ingest-v1\//)
 const second=await runInstitutionalR2(f.ports,deadline(),now)
 assert.equal(second.archivedPages,8)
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
