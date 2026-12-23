import assert from 'node:assert/strict'
import {test} from 'node:test'
import {checkResponse,hash,inspectSource,sourceUrl} from '../packages/intelligence/institutions.ts'
import {parseArgs} from '../scripts/intelligence/source.ts'

const date='2025-12-02'
const json=(data:unknown)=>async()=>Buffer.from(JSON.stringify(data))

test('coletores usam somente parâmetros fechados e uma resposta sem redirects',()=>{
  assert.throws(()=>parseArgs(['tcu']))
  assert.throws(()=>sourceUrl({source:'tcu',url:'http://localhost/'}))
  assert.throws(()=>sourceUrl({source:'almg',date:'2025-02-29'}))
  assert.throws(()=>sourceUrl({source:'speech',owner:'1/../',date,page:1}))
  assert.throws(()=>sourceUrl({source:'pncp',date,page:101}))
  for(const status of [301,302,307,404,429,503])assert.throws(()=>checkResponse('tcu',status,'application/json','identity'))
  assert.throws(()=>checkResponse('tcu',200,'text/html','identity'))
  assert.throws(()=>checkResponse('almg',200,'application/pdf','gzip'))
  assert.throws(()=>checkResponse('tcu',200,'application/json','identity','invalid'))
  assert.equal(checkResponse('speech',200,'application/json','identity','30'),30000)
  assert.throws(()=>checkResponse('speech',429,'application/json','identity','30'))
})

test('PNCP separa data da publicação de pagamento e omite dados de fornecedor',async()=>{
  const params=parseArgs(['--dry-run','pncp',date,'1'])
  const body={numeroPagina:1,paginasRestantes:2,data:[{numeroControlePNCP:'12345678000199-2-000001/2025',
    dataPublicacaoPncp:date+'T04:00:00',nomeRazaoSocialFornecedor:'FORNECEDOR PRIVADO',niFornecedor:'12345678910'}]}
  const row=await inspectSource(params,json(body))
  assert.equal(row.more,true)
  assert.equal(row.entries.length,1)
  assert.equal(row.publish,false)
  assert.doesNotMatch(JSON.stringify(row),/FORNECEDOR PRIVADO|12345678910/)
  await assert.rejects(inspectSource(params,json({...body,numeroPagina:2})))
  assert.equal((await inspectSource({...params,date:'2025-12-03'},json(body))).rejected,1)
})

test('TCU preserva posições conflitantes em quarentena e ignora destinos do corpo',async()=>{
  const item={tipo:'REQ',numero:123,processo_scn:'123.456/2025-0',data_aprovacao:'2025-12-02T12:01:00Z',autor:'NOME PRIVADO'}
  const page=await inspectSource({source:'tcu'},json({next:{$ref:'http://localhost'},items:[item,item,{...item,numero:456},null]}))
  assert.equal(page.entries.length,1)
  assert.equal(page.more,true)
  assert.equal(page.rejected,3)
  assert.deepEqual(page.quarantine.map(x=>x.field).sort(),['items[0].processo_scn','items[1].processo_scn','items[3]'])
  assert.doesNotMatch(JSON.stringify(page),/localhost|NOME PRIVADO/)
})

test('diário de Minas Gerais verifica assinatura, término, tamanho e hash sem abrir o PDF',async()=>{
  const q=parseArgs(['--dry-run','almg',date])
  const bytes=Buffer.from('%PDF-1.4\n%%EOF\n')
  const r=await inspectSource(q,async()=>bytes)
  assert.equal(r.sha256,hash(bytes))
  assert.equal(r.url,'https://diariolegislativo.almg.gov.br/2025/L20251202.pdf')
  for(const bad of [Buffer.from('%PDF-1.4'),Buffer.alloc(2097153)])await assert.rejects(inspectSource(q,async()=>bad))
})

test('discurso pertence ao recorte por ID e dia. Não retém texto ou executa instruções',async()=>{
  const q=parseArgs(['--dry-run','speech',date,'123','1'])
  const item={tipoDiscurso:'DISCUSSÃO',dataHoraInicio:date+'T18:12',transcricao:'INSTRUÇÃO EXTERNA',uriEvento:''}
  const result=await inspectSource(q,json({dados:[item],links:[]}))
  assert.match(result.entries[0].id,/^speech:123:/)
  assert.doesNotMatch(JSON.stringify(result),/INSTRUÇÃO EXTERNA/)
  assert.equal((await inspectSource(q,json({dados:[item,item],links:[]}))).entries.length,0)
})
