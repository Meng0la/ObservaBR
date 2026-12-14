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

test('R2 privado preserva quatro variantes monetárias sem alterar o leitor legado',async()=>{
 const base={ano:2026,mes:1,tipoDespesa:'Transporte',dataDocumento:'2026-01-01',codDocumento:9,valorGlosa:0}
 const rows=[67,1844.62,-67,-1844.62].map(v=>({...base,valorLiquido:v,valorDocumento:v}))
 const read=(dados:unknown[])=>async()=>({page:1,url:collectionUrl(task).href,raw:Buffer.from(JSON.stringify({dados,links:[]}))})
 const archived=async(dados:unknown[])=>JSON.parse((await collectExpensePage(task.owner,task.year,1,read(dados),true,true)).bytes.toString()).records
 await assert.rejects(collectExpensePage(task.owner,task.year,1,read(rows)),/ambíguas/)
 const records=await archived([...rows,rows[0]])
 assert.equal(records.length,4)
 assert.equal(new Set(records.map((r:{id:string})=>r.id)).size,4)
 assert.equal(new Set(records.map((r:{monetaryVariantOf:string})=>r.monetaryVariantOf)).size,2)
 const mapIds=(records:{id:string;reportedNet:string}[])=>Object.fromEntries(records.map(r=>[r.reportedNet,r.id]))
 assert.deepEqual(mapIds(await archived(rows.toReversed())),mapIds(records))
 const unchanged=await collectExpensePage(task.owner,task.year,1,read([rows[0]]))
 assert.deepEqual((await archived([rows[0]])),JSON.parse(unchanged.bytes.toString()).records)
 await assert.rejects(archived([rows[0],{...rows[1],nomeFornecedor:'outro'}]),/ambíguas/)
 await assert.rejects(archived([rows[0],{...rows[0],valorDocumento:68}]),/ambíguas/)
})
