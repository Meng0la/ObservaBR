import test from 'node:test'
import assert from 'node:assert/strict'
// @ts-ignore Web modules are plain JavaScript.
import {interpret,prompts} from '../apps/web/src/search.js'

test('perguntas preservam escopo e não adivinham identidade',()=>{
  for(const text of ['Deputados de São Paulo','deputadas federais em SAO PAULO','SP']){
    assert.deepEqual(interpret(text),['registros/politician',{uf:'SP'}])
  }
  assert.deepEqual(interpret('Partido pSDB'),['registros/politician',{party:'PSDB'}])
  assert.deepEqual(interpret('Quem me representa no Para?'),['registros/politician',{uf:'PA'}])
  assert.deepEqual(interpret('Deputadas do partido ABC em Minas Gerais'),['registros/politician',{party:'ABC',uf:'MG'}])
  for(const q of ['Quem me representa em Santos?','Partido ABC em Santos']){
    assert.deepEqual(interpret(q),['pesquisa',{q}])
  }
  assert.deepEqual(interpret('João & Maria'),['pesquisa',{q:'João & Maria'}])
  assert.deepEqual(interpret('Deputado José'),['registros/politician',{q:'José'}])
  assert.deepEqual(interpret('"SP"'),['pesquisa',{q:'SP'}])
  assert.deepEqual(interpret('Parlamentar'),['pesquisa',{q:'Parlamentar'}])
  assert.ok(prompts('sao paulo').includes('Deputados de São Paulo'))
})
test('termos legislativos, eleitorais e financeiros',()=>{
  assert.deepEqual(interpret('PL123/2026'),['registros/proposal',{q:'PL 123/2026'}])
  assert.deepEqual(interpret('Projetos sobre educação'),['registros/proposal',{q:'educação'}])
  assert.deepEqual(interpret('votacoes sobre saúde'),['registros/vote',{q:'saúde'}])
  assert.deepEqual(interpret('despesas de combustível'),['registros/expense',{q:'combustível'}])
  assert.deepEqual(interpret('Candidaturas'),['candidatos',{q:''}])
})
