import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

const collection=await readFile(new URL('../.github/workflows/collection.yml',import.meta.url),'utf8')
const enrichment=await readFile(new URL('../.github/workflows/scout.yml',import.meta.url),'utf8')
const summary=await readFile(new URL('../scripts/collection-summary.ts',import.meta.url),'utf8')

test('agendamento geral preserva execução manual e gate operacional',()=>{
 assert.match(collection,/workflow_dispatch:/)
 assert.match(collection,/cron: '0,15,30,45 \* \* \* \*'/)
 assert.match(collection,/github\.event_name == 'workflow_dispatch' \|\| vars\.OBSERVABR_COLLECTION_ENABLED == 'true'/)
})

test('BACKFILL fixa prioridades, limites por lote e orçamento global',()=>{
 assert.match(collection,/--years=2026,2025,2023,2024/)
 assert.match(collection,/--max-tasks=100 --max-requests=100 --max-seconds=600/)
 assert.match(collection,/github\.event_name == 'schedule' && '400' \|\| inputs\.global_max_tasks/)
 assert.match(collection,/--interval-seconds=15 --max-backoff-seconds=300/)
 assert.match(collection,/scripts\/collect-continuously\.ts/)
})

test('consumidores usam lock de workflow comum e horários não coincidentes',()=>{
 assert.match(collection,/group: scout-production/)
 assert.match(enrichment,/group: scout-production/)
 assert.match(enrichment,/cron: '7,22,37,52 \* \* \* \*'/)
 assert.doesNotMatch(collection,/cron: '7,22,37,52 \* \* \* \*'/)
})

test('workflow publica métricas sem criar serviço ou dependência',()=>{
 for(const metric of ['newRecords','updatedRecords','evidenceDocuments','permanentFailures','temporalCoverage'])assert.match(summary,new RegExp(metric))
 assert.match(collection,/\[ -n "\$result" \]/)
 assert.match(collection,/scripts\/collection-summary\.ts/)
 assert.match(collection,/GITHUB_STEP_SUMMARY/)
})
