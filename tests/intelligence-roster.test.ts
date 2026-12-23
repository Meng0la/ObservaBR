import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {collectionUrl,type readCollectionPage} from '../packages/collectors/camara/index.ts'
import {IndexProvider,SearchFailure} from '../packages/intelligence/search.ts'
import {limits,planRoster,readRoster,runRosterBatch} from '../packages/intelligence/roster.ts'

function member(id:number){
 return {id,uri:'https://dadosabertos.camara.leg.br/api/v2/deputados/'+id,nome:'Deputada Teste',
  siglaPartido:'A',siglaUf:'SP',email:'private-contact',urlFoto:'private-photo'}
}
function makeReader(total:number):typeof readCollectionPage{
 return async(task,page=1)=>{
  assert.equal(task.kind,'politician')
  assert.equal(task.roster,undefined)
  assert.equal(task.owner,undefined)
  const start=(page-1)*100
  const dados=Array.from({length:Math.min(100,total-start)},(_,i)=>member(total-i-start))
  const links=total>page*100?[{rel:'next',href:collectionUrl(task,page+1).href}]:[]
  return {page,url:collectionUrl(task,page).href,raw:Buffer.from(JSON.stringify({dados,links}))}
 }
}
function index(){
 const calls:string[]=[]
 let clock=Date.parse('2026-12-22T15:00:00Z')
 const provider=new IndexProvider(async(url,_signal,consume)=>{
  calls.push(url.search)
  const bytes=Buffer.from(JSON.stringify({items:[],total:0,page:1,pageSize:25}))
  consume(bytes.length)
  return bytes
 },()=>clock,async ms=>{clock+=ms})
 return {provider,calls}
}

test('censo preserva todos os IDs em ordem numérica, inclusive quando divergem de 513',async()=>{
 for(const count of [512,513,514]){
  const snapshot=await readRoster(makeReader(count))
  const report=planRoster(snapshot)
  assert.equal(report.uniqueIds,count)
  assert.equal(report.difference,count-513)
  assert.equal(report.batchCount,52)
  assert.equal(report.batches[51].length,count-510)
  assert.deepEqual(report.batches.flat(),Array.from({length:count},(_,i)=>String(i+1)))
  assert.equal(snapshot.pages.length,6)
  assert.doesNotMatch(JSON.stringify(snapshot),/private-contact|private-photo|email|urlFoto/)
 }
})

test('lote único com último grupo de três IDs não dispara pesquisas para outros membros',async()=>{
 const snapshot=await readRoster(makeReader(513))
 const report=planRoster(snapshot)
 const {provider,calls}=index()
 const result=await runRosterBatch(snapshot,report.rosterSha256,513,52,provider)
 assert.equal(result.completeQueries,true)
 assert.equal(result.queries.length,6)
 assert.deepEqual(result.ids,['511','512','513'])
 assert.deepEqual(calls.map(s=>new URLSearchParams(s).get('owner')),['511','511','512','512','513','513'])
 assert.deepEqual(calls.map(s=>new URLSearchParams(s).get('kind')),['proposal','ballot','proposal','ballot','proposal','ballot'])
 assert.equal(result.metrics.inspected,0)
 assert.equal(result.persistedBytes,0)
})

test('revisão de hash, quantidade, sequência e origem precede qualquer pesquisa individual',async()=>{
 const snapshot=await readRoster(makeReader(514))
 const {rosterSha256}=planRoster(snapshot)
 const {provider,calls}=index()
 for(const batch of [-1,0,1.5,53,NaN])await assert.rejects(runRosterBatch(snapshot,rosterSha256,514,batch,provider),/invalid_batch/)
 await assert.rejects(runRosterBatch(snapshot,rosterSha256,513,1,provider),/snapshot_mismatch/)
 snapshot.pages[0].rows[0].name='Alteração'
 await assert.rejects(runRosterBatch(snapshot,rosterSha256,514,1,provider),/snapshot_mismatch/)
 snapshot.pages[1].url='https://localhost/'
 assert.throws(()=>planRoster(snapshot),/incomplete_roster/)
 assert.equal(calls.length,0)
})

test('duplicação ou dado ausente preserva o ID e impede que o lote force a associação',async()=>{
 const snapshot=await readRoster(makeReader(102))
 snapshot.pages[1].rows[0]=snapshot.pages[0].rows[99]
 snapshot.pages[1].rows[1].party=null
 const report=planRoster(snapshot)
 assert.equal(report.uniqueIds,101)
 assert.equal(report.observations,102)
 assert.equal(report.repeatObservations,1)
 assert.deepEqual(report.needsReview,['1','3'])
 const {provider,calls}=index()
 const result=await runRosterBatch(snapshot,report.rosterSha256,101,1,provider)
 assert.deepEqual(result.pending,['1','3'])
 assert.equal(result.completeQueries,false)
 assert.equal(calls.length,16)
 for(const s of calls)assert.ok(!result.pending.includes(new URLSearchParams(s).get('owner')!))
})

test('paginação truncada, origem trocada, redirecionamento e orçamento interrompem o censo',async()=>{
 await assert.rejects(readRoster(makeReader(701)),/incomplete_roster/)
 const initial=await makeReader(101)({kind:'politician',year:2026},1)
 await assert.rejects(readRoster(async()=>({...initial,page:2})),/invalid_source/)
 await assert.rejects(readRoster(async()=>({...initial,raw:Buffer.alloc(limits.maxPageBytes+1)})),/invalid_source/)
 const body=JSON.parse(initial.raw.toString())
 body.links[0].href='https://127.0.0.1/api/v2/deputados?pagina=2'
 await assert.rejects(readRoster(async()=>({...initial,raw:Buffer.from(JSON.stringify(body))})),/invalid_source/)
 body.dados.pop()
 await assert.rejects(readRoster(async()=>({...initial,raw:Buffer.from(JSON.stringify(body))})),/incomplete_roster/)
 const snapshot=await readRoster(makeReader(101))
 snapshot.pages.pop()
 assert.throws(()=>planRoster(snapshot),/incomplete_roster/)
})

test('controle de taxa interrompe o lote sem declarar consultas concluídas',async()=>{
 const snapshot=await readRoster(makeReader(513))
 const provider=new IndexProvider(async()=>{throw new SearchFailure('throttled')})
 const result=await runRosterBatch(snapshot,planRoster(snapshot).rosterSha256,513,1,provider)
 assert.equal(result.usage.attempts,1)
 assert.equal(result.queries.length,20)
 assert.equal(result.completeQueries,false)
 assert.equal(result.published,0)
})

test('CLI recusa modo de escrita, lote geral e censo incorreto sem expor o conteúdo de entrada',async()=>{
 const snapshot=await readRoster(makeReader(12))
 const program=fileURLToPath(new URL('../scripts/intelligence/roster.ts',import.meta.url))
 for(const args of [['--write'],['--dry-run','--batch','all'],['--dry-run','--batch','1','--count','12','--sha256','0'.repeat(64)]]){
  const result=spawnSync(process.execPath,[program,...args],{input:JSON.stringify({snapshot}),encoding:'utf8',timeout:10000})
  assert.equal(result.status,1,result.stderr)
  assert.equal(result.stdout,'')
  assert.doesNotMatch(result.stderr,/Deputada Teste|private-contact/)
  assert.match(result.stderr,/usage|snapshot_mismatch/)
 }
})

test('conferência nacional separa histórico, excedentes e ausências sem inferir exercício',async()=>{
 const {compareDirectory}=await import('../packages/intelligence/roster.ts')
 const snapshot=await readRoster(makeReader(3))
 const indexed=[{kind:'politician',id:'2',data:{rosterMode:'period'}},{kind:'politician',id:'3',data:{}},
  {kind:'politician',id:'4',data:{rosterMode:'current'}}]
 const result=compareDirectory(snapshot,indexed)
 assert.equal(result.inBoth,2)
 assert.deepEqual(result.historicalInCensus,['2'])
 assert.deepEqual(result.onlyInIndex,[{id:'4',mode:'current'}])
 assert.deepEqual(result.onlyInCensus,['1'])
 assert.throws(()=>compareDirectory(snapshot,[...indexed,indexed[0]]))
})

test('comparação detecta paginação instável e encerra sem requisitar perfis',async()=>{
 const {directoryPages}=await import('../packages/intelligence/search.ts')
 for(const stable of [true,false]){
  let n=0
  const response=directoryPages(async(url,_,consume)=>{
   n++
   assert.equal(url.searchParams.get('kind'),'politician')
   assert.equal(url.searchParams.get('page'),String(n))
   const payload=Buffer.from(JSON.stringify({page:n,total:stable||n===1?26:27,pageSize:25,items:Array(n===1?25:1).fill({})}))
   consume(payload.length)
   return payload
  },async()=>{})
  if(stable)assert.equal((await response).pages.length,2)
  else await assert.rejects(response)
  assert.equal(n,2)
 }
})

test('totais iguais com IDs diferentes preservam página, campo e hash para revisão',async()=>{
 const {reviewDirectory}=await import('../packages/intelligence/roster.ts')
 const snapshot=await readRoster(makeReader(101))
 const pages=Array.from({length:5},(_,n)=>({
  url:'https://observabr.onrender.com/api/records?kind=politician&page='+(n+1),
  page:n+1,sha256:'a'.repeat(64),readAt:'2026-12-23T03:00:00.000Z',
  items:Array.from({length:n===4?1:25},(_,i)=>({kind:'politician',id:String(n*25+i+2),data:{rosterMode:'current'}}))
 }))
 const report=reviewDirectory(snapshot,pages)
 assert.equal(report.census,report.indexed)
 assert.equal(report.sameIds,false)
 assert.equal(report.write,false)
 assert.deepEqual(report.review.map(row=>row.id),['1','102'])
 const [missing,extra]=report.review
 assert.deepEqual(missing.indexed,[])
 assert.deepEqual(extra.official,[])
 assert.equal(missing.official[0].page,2)
 assert.equal(missing.official[0].field,'/dados/0/id')
 assert.equal(missing.official[0].sha256,snapshot.pages[1].sha256)
 assert.equal(extra.indexed[0].page,5)
 assert.equal(extra.indexed[0].field,'/items/0/id')
 assert.equal(extra.indexed[0].url,pages[4].url)
 assert.equal(JSON.stringify(report).includes('Deputada Teste'),false)
 pages[4].items[0].id='1'
 snapshot.pages[0].rows[0].party=null
 const identical=reviewDirectory(snapshot,pages)
 assert.equal(identical.sameIds,true)
 assert.deepEqual(identical.review.map(row=>row.id),['101'])
 assert.equal(identical.review[0].official.length,1)
 assert.equal(identical.review[0].indexed.length,1)
})
