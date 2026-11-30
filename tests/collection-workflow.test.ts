import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

const collection=await readFile(new URL('../.github/workflows/collection.yml',import.meta.url),'utf8')
const enrichment=await readFile(new URL('../.github/workflows/scout.yml',import.meta.url),'utf8')

test('agendamento geral permanece manual e inicia desativado por variável',()=>{
 assert.match(collection,/workflow_dispatch:/)
 assert.match(collection,/cron: '0,15,30,45 \* \* \* \*'/)
 assert.match(collection,/github\.event_name == 'workflow_dispatch' \|\| vars\.OBSERVABR_COLLECTION_ENABLED == 'true'/)
})

test('lote agendado fixa anos e orçamentos operacionais',()=>{
 assert.match(collection,/github\.event_name == 'schedule' && '2026,2025,2023,2024' \|\| inputs\.years/)
 assert.match(collection,/github\.event_name == 'schedule' && '10' \|\| inputs\.max_tasks/)
 assert.match(collection,/github\.event_name == 'schedule' && '180' \|\| inputs\.max_seconds/)
 assert.match(collection,/github\.event_name == 'schedule' && '12' \|\| inputs\.max_requests/)
 assert.match(collection,/"--max-requests=\$MAX_REQUESTS"/)
})

test('consumidores usam lock de workflow comum e horários não coincidentes',()=>{
 assert.match(collection,/group: scout-production/)
 assert.match(enrichment,/group: scout-production/)
 assert.match(enrichment,/cron: '7,22,37,52 \* \* \* \*'/)
 assert.doesNotMatch(collection,/cron: '7,22,37,52 \* \* \* \*'/)
})

test('workflow publica métricas sem criar serviço ou dependência',()=>{
 for(const metric of ['newRecords','updatedRecords','evidenceDocuments','permanentFailures','temporalCoverage'])assert.match(collection,new RegExp(metric))
 assert.match(collection,/GITHUB_STEP_SUMMARY/)
})
