import {test} from 'node:test'
import assert from 'node:assert/strict'
// @ts-ignore Existing browser modules use plain JavaScript.
import {interpret} from '../apps/web/src/search.js'
// @ts-ignore Existing browser modules use plain JavaScript.
import {annualHistory} from '../apps/web/src/assistance.js'
test('intenções mantêm o ano, o tema e a desambiguação',()=>{
 const dates={from:'2025-01-01',to:'2025-12-31'}
 assert.deepEqual(interpret('Como a deputada Ana votou sobre saúde em 2025?'),['investigar',{q:'Ana',section:'ballot',topic:'saúde',...dates}])
 assert.deepEqual(interpret('Quais projetos de lei foram apresentados em 2025?'),['registros/proposal',{q:'',...dates}])
 assert.deepEqual(interpret('Quem são os deputados do Pará?'),['registros/politician',{uf:'PA'}])
 assert.equal(interpret('Quais foram suas promessas eleitorais?')[0],'fora-cobertura')
})
test('subtotal parcial preserva centavos, sinais e ausências sem contar o mesmo mês duas vezes',()=>{
 const row={month:'2025-02',amount:'-0.01',pending:1}
 assert.equal(annualHistory([row],'2025').subtotal,'-R$ 0,01')
 assert.equal(annualHistory([{...row,amount:null}],'2025').subtotal,null)
 assert.equal(annualHistory([row],'2026').subtotal,null)
 assert.throws(()=>annualHistory([row,row],'2025'))
})
