import {test} from 'node:test'
import assert from 'node:assert/strict'
import {collectionUrl} from '../packages/collectors/camara/index.ts'
import {collectExpensePage} from '../scripts/storage/collect-expense-page.ts'

const task={kind:'expense',owner:'204368',year:2026} as const
function fixture(year:number=task.year,url=collectionUrl(task).href){
 const raw=Buffer.from(JSON.stringify({dados:[{ano:year,mes:1,tipoDespesa:'Transporte',dataDocumento:'2026-01-01',valorLiquido:20,valorDocumento:20,valorGlosa:0,cnpjCpfFornecedor:'11122233344',nomeFornecedor:'Pessoa Fictícia',urlDocumento:'https://www.camara.leg.br/a?identificador=11122233344'}],links:[]}))
 return async()=>({page:1,url,raw})
}

test('projeção limitada e determinística, sem dados de fornecedor',async()=>{
 const a=await collectExpensePage(task.owner,task.year,1,fixture())
 const b=await collectExpensePage(task.owner,task.year,1,fixture())
 assert.deepEqual(a,b)
 assert.equal(a.rows,1)
 assert.match(a.filename,/^[a-z0-9-]+\.json$/)
 assert.doesNotMatch(a.bytes.toString(),/11122233344|Pessoa Fictícia|identificador=/)
 const body=JSON.parse(a.bytes.toString())
 assert.equal(body.records[0].reportedNet,'20')
 const original=await fixture()()
 const representationEdited=Buffer.from(original.raw.toString().replace('Pessoa Fictícia','Outro nome privado'))
 const changed=await collectExpensePage(task.owner,task.year,1,async()=>({...original,raw:representationEdited}))
 assert.deepEqual(JSON.parse(changed.bytes.toString()).records,body.records)
 assert.notEqual(JSON.parse(changed.bytes.toString()).sourceSha256,body.sourceSha256)
 assert.notEqual(changed.sha256,a.sha256)
})
test('recusa URL, identificação ou competência fora do escopo',async()=>{
 await assert.rejects(collectExpensePage(task.owner,task.year,1,fixture(2025)),/Competência/)
 await assert.rejects(collectExpensePage(task.owner,task.year,1,fixture(2026,'https://example.com/')),/fora do recorte/)
 await assert.rejects(collectExpensePage('../204368',task.year,1,fixture()),/Identificador/)
})

test('coletor só devolve a despesa para indexar após o arquivo confirmado',async()=>{
 const {withR2First,R2FirstUnavailable}=await import('../packages/scout/r2-first.ts')
 const events:string[]=[]
 const run=withR2First(async artifact=>{assert.equal(artifact.rows,1);events.push('r2')},async()=>{events.push('source');return fixture()()})
 await run(task).then(()=>events.push('index'))
 assert.deepEqual(events,['source','r2','index'])
 const fail=withR2First(async()=>{throw Error('segredo não deve aparecer')},fixture())
 await assert.rejects(fail(task),err=>err instanceof R2FirstUnavailable&&!err.message.includes('segredo'))
})
