import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createHash} from 'node:crypto'
import {IndexProvider,allowedAddress,indexUrl,source,SearchFailure,type Transport,type Page} from '../packages/intelligence/search.ts'
import {resolveIdentity,selectMembers} from '../packages/intelligence/identity.ts'
import {Catalog} from '../packages/intelligence/catalog.ts'
import {runPilot} from '../scripts/intelligence/pilot.ts'

const directory=Array.from({length:12},(_,i)=>({
 kind:'politician',id:String(i+1),title:'Ágata Silva',data:{uf:i===10?'ES':'PA',party:i===10?'B':'A',rosterMode:'current'}
}))
const person=selectMembers(directory)[0]
function proposal(owner='1'){
 return {kind:'proposal',owner,id:'70:'+owner,title:'PL 70/2026',date:'2026-01-13',data:{proposalId:'70',year:2026},
  api_url:'https://dadosabertos.camara.leg.br/api/v2/proposicoes?ano=2026&idDeputadoAutor='+owner+'&itens=100&pagina=1',
  source_url:'https://dadosabertos.camara.leg.br/api/v2/proposicoes/70',
  sha256:'a'.repeat(64),field:'/dados/0',collected_at:'2026-02-01T00:00:00Z',verified_at:'2026-02-02T00:00:00Z',collector_version:'v1'}
}
function page(items:unknown[],owner='1'):Page{
 return {items,total:items.length,page:1,pageSize:25,readAt:'2026-02-03T00:00:00Z',sha256:'b'.repeat(64),
  template:source.templates.proposal,url:indexUrl({kind:'proposal',owner}).href}
}
function body(items:unknown[]=[]){
 return Buffer.from(JSON.stringify({items,total:items.length,page:1,pageSize:25}))
}
function fakeIndex(transport:Transport){
 let clock=Date.parse('2026-02-10T00:00:00Z')
 const waits:number[]=[]
 const provider=new IndexProvider(transport,()=>clock,async(ms)=>{waits.push(ms);clock+=ms})
 return {provider,waits}
}

test('amostra reproduzível prioriza diversidade e exclui cadastro de período e IDs repetidos',()=>{
 const sample=selectMembers([...directory].reverse())
 assert.deepEqual(sample,selectMembers(directory))
 assert.deepEqual(sample.slice(0,2).map(p=>p.id),['1','11'])
 assert.equal(selectMembers([...directory,directory[0]]).some(p=>p.id==='1'),false)
 assert.throws(()=>selectMembers(directory.slice(0,10)),/insufficient_directory/)
 assert.throws(()=>selectMembers(directory.map(p=>({...p,data:{...p.data,rosterMode:'period'}}))),/insufficient_directory/)
})

test('resolução explica homônimos, variações, divergências temporais e identidades sensíveis',()=>{
 assert.equal(resolveIdentity(person,{name:'Agata Silva'}).status,'inconclusive')
 const mention={name:'Agata Silva',office:'deputy' as const,uf:'PA',samePeriod:true}
 assert.equal(resolveIdentity(person,mention).status,'probable')
 assert.equal(resolveIdentity(person,{...mention,homonym:true}).status,'inconclusive')
 assert.equal(resolveIdentity(person,{...mention,id:'2'}).status,'discarded')
 assert.equal(resolveIdentity(person,{...mention,id:'1',party:'B'}).status,'inconclusive')
 const historic=resolveIdentity({...person,aliases:['Ágata Souza']},{id:'1',name:'Agata Souza',party:'B'})
 assert.equal(historic.status,'confirmed')
 assert.ok(historic.reasons.includes('party_period_unverified'))
 assert.equal(resolveIdentity(person,{id:'1',sensitive:true}).needsReview,true)
})

test('consulta fixa e validação de endereços recusam destinos alternativos e metadados',()=>{
 for(const host of ['127.0.0.1','192.168.12.5','169.254.169.254','::ffff:127.0.0.1','::1','100.64.0.1','invalid'])assert.equal(allowedAddress(host),false)
 assert.equal(allowedAddress('1.1.1.1'),true)
 assert.throws(()=>indexUrl({kind:'proposal',owner:'1&url=http://localhost'}))
 assert.throws(()=>indexUrl({kind:'politician',url:'http://localhost'} as never))
})

test('backoff, cache por consulta, limite de concorrência e hash sobre bytes efetivamente lidos',async()=>{
 let tries=0
 const raw=body()
 const {provider,waits}=fakeIndex(async(_url,_signal,consume)=>{
  if(++tries===1)throw new SearchFailure('unavailable')
  consume(raw.length)
  return raw
 })
 const request=provider.search({kind:'politician'})
 await assert.rejects(provider.search({kind:'politician'}),{message:'busy'})
 const result=await request
 assert.equal(result.sha256,createHash('sha256').update(raw).digest('hex'))
 result.items.push('mutation')
 assert.deepEqual((await provider.search({kind:'politician'})).items,[])
 await provider.search({kind:'proposal',owner:'1'})
 assert.deepEqual(waits,[2000,1000])
 assert.equal(provider.usage().hits,1)
 assert.equal(provider.usage().attempts,3)
})

test('falha de rede abre circuito, não registra segredos e respeita bloqueio explícito',async()=>{
 const {provider}=fakeIndex(async()=>{throw Error('secret')})
 await assert.rejects(provider.search({kind:'politician'}),{message:'network'})
 await assert.rejects(provider.search({kind:'politician'}),{message:'network'})
 await assert.rejects(provider.search({kind:'politician'}),{message:'open'})
 assert.equal(provider.usage().attempts,3)
 assert.doesNotMatch(JSON.stringify(provider.usage()),/secret/)
 const limited=fakeIndex(async()=>{throw new SearchFailure('throttled')}).provider
 await assert.rejects(limited.search({kind:'politician'}),{message:'throttled'})
 assert.equal(limited.usage().attempts,1)
 assert.equal(limited.usage().open,true)
})

test('rejeita excesso de bytes e contrato inválido antes do catálogo',async()=>{
 const over=fakeIndex(async(_url,_signal,consume)=>{consume(source.maxPageBytes+1);return body()}).provider
 await assert.rejects(over.search({kind:'politician'}),{message:'bytes'})
 const invalid=fakeIndex(async(_url,_signal,consume)=>{consume(1);return Buffer.from('{')}).provider
 await assert.rejects(invalid.search({kind:'politician'}),{message:'contract'})
})

test('deduplicação mantém coautorias e revisões, e revisão não altera a evidência original',()=>{
 const catalog=new Catalog()
 catalog.inspect(person,'proposal',page([proposal(),proposal(),{...proposal(),sha256:'c'.repeat(64)}]))
 catalog.inspect({...person,id:'2'},'proposal',page([proposal('2')],'2'))
 const metrics=catalog.metrics()
 assert.deepEqual([metrics.documents,metrics.associations,metrics.revisions,metrics.duplicates,metrics.pendingReview],[1,2,3,1,1])
 assert.equal(metrics.reviewedPrecision,null)
 const revision=catalog.snapshot().review[0]
 catalog.review(revision,'incorrect')
 assert.equal(catalog.metrics().falsePositives,1)
 catalog.review(revision,'confirmed')
 assert.equal(catalog.metrics().reviewedPrecision,1)
 assert.equal(catalog.snapshot().history.length,2)
 assert.equal(catalog.snapshot().entries.length,3)
 assert.throws(()=>catalog.review('not-found','confirmed'))
})

test('quarentena exclui campos externos, endereços suspeitos, IDs conflitantes e alterações sem revisão',()=>{
 const catalog=new Catalog()
 catalog.inspect(person,'proposal',page([
  proposal('2'),{...proposal(),source_url:'https://dadosabertos.camara.leg.br.evil.test/secret'},
  {...proposal(),title:'<script>secret</script>'},{...proposal(),field:'/secret'},
  proposal(),{...proposal(),title:'PL 71/2026'}
 ]))
 assert.deepEqual(catalog.metrics().reasons,{identity_conflict:1,source_mismatch:1,invalid_evidence:2,projection_conflict:1})
 assert.equal(catalog.metrics().pendingReview,1)
 assert.doesNotMatch(JSON.stringify(catalog.snapshot()),/secret|script>/)
 assert.throws(()=>catalog.inspect(person,'proposal',page([],'2')),/index_context/)
})

test('execução integral simulada limita consultas, preserva voto nominal e nunca presume precisão',async()=>{
 const {provider}=fakeIndex(async(url,_signal,consume)=>{
  const owner=url.searchParams.get('owner')!
  const ballotUrl='https://dadosabertos.camara.leg.br/api/v2/votacoes/25-1/votos'
  const ballot={...proposal(owner),title:'Não',id:'25-1:'+owner+':Não',kind:'ballot',source_url:ballotUrl,api_url:ballotUrl,
   data:{voteId:'25-1',party:null,registered:null,deputy:'Agata Silva',vote:'Não',uf:null}}
  const bytes=body(!owner?directory:[url.searchParams.get('kind')==='ballot'?ballot:proposal(owner)])
  consume(bytes.length)
  return bytes
 })
 const result=await runPilot(provider)
 assert.equal(result.people.length,10)
 assert.equal(result.metrics.documents,2)
 assert.equal(result.metrics.associations,20)
 assert.equal(result.metrics.falsePositives,null)
 assert.equal(result.usage.queries,21)
 assert.equal(result.persistedBytes,0)
 await assert.rejects(provider.search({kind:'proposal',owner:'500'}),{message:'budget'})
})
