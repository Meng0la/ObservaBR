import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {educationSources,powers,federation,offices,lawSteps,glossary,quiz} from '../apps/web/src/education-data.js'

test('módulo cobre poderes, federação, cargos, leis, glossário e questionário',()=>{
 assert.deepEqual(powers.map(item=>item.id),['executivo','legislativo','judiciario'])
 assert.deepEqual(federation.map(item=>item.id),['uniao','estados','municipios','df'])
 assert.deepEqual(offices.map(item=>item.id),['presidente','governador','prefeito','senador','deputado-federal','deputado-estadual','vereador'])
 assert.ok(lawSteps.length>=6)
 assert.ok(glossary.length>=10)
 assert.ok(quiz.length>=5)
 for(const item of quiz){assert.ok(offices.some(office=>office.id===item.answer));assert.ok(item.options.includes(item.answer))}
})

test('referências são oficiais e usam HTTPS',()=>{
 const allowed=new Set(['www.planalto.gov.br','www.camara.leg.br','www.tse.jus.br','www12.senado.leg.br'])
 for(const source of Object.values(educationSources)){
  const url=new URL(source.url)
  assert.equal(url.protocol,'https:')
  assert.ok(allowed.has(url.hostname),url.hostname)
 }
 for(const office of offices)assert.ok(educationSources[office.source])
})

test('frontend registra navegação e carrega o módulo sob demanda',async()=>{
 const main=await readFile(new URL('../apps/web/src/main.js',import.meta.url),'utf8')
 assert.match(main,/\['entenda','globe','Entenda o Brasil'\]/)
 assert.match(main,/import\('\.\/education\.js'\)/)
 assert.match(main,/page==='entenda'/)
})
