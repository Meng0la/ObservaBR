import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {expensePartition,scope,MAX_ROWS,DENSE_DRY_RUN_ROWS} from '../scripts/storage/export-expenses.ts'
import type pg from 'pg'

test('Storage: financial projection stays aligned with public API',async()=>{
 const lines=(s:string)=>s.split('\n').filter(l=>/^const (ceapConsistent|ceapVerified|effectiveAmount|financialStatus)=/.test(l))
 const [api,exporter]=await Promise.all(['apps/api/app.ts','scripts/storage/export-expenses.ts'].map(p=>readFile(p,'utf8')))
 assert.equal(lines(api).length,4)
 assert.deepEqual(lines(exporter),lines(api))
 assert.deepEqual(scope('2026','04'),{year:2026,month:4})
 assert.deepEqual(scope('2024','4'),{year:2024,month:4})
 assert.throws(()=>scope('2022','4'))
 assert.throws(()=>scope('2026','13'))
})
test('Storage: bounded projection rejects empty and oversized partitions',async()=>{
 const db={query:async(sql:string,args:unknown[])=>{
  assert.match(sql,/order by id limit \$3/)
  assert.match(sql,/kind='expense'/)
  assert.deepEqual(args,['2026','4',MAX_ROWS+1])
  return {rows:Array.from({length:MAX_ROWS+1},()=>({}))}
 }} as unknown as pg.PoolClient
 await assert.rejects(expensePartition(db,2026,4),/excede limite/)
 const empty={query:async()=>({rows:[]})} as unknown as pg.PoolClient
 await assert.rejects(expensePartition(empty,2026,4),/Nenhum registro/)
})

import {planPartitions,discover} from '../scripts/storage/export-expense-batch.ts'
test('Storage batch discovers nonempty competencies without silent truncation',async()=>{
 const rows=[{year:'2026',month:'4',n:'2303'},{year:'2025',month:'12',n:'20'}]
 assert.deepEqual(planPartitions(rows,'all').map(p=>p.key),['2025-12','2026-04'])
 assert.throws(()=>planPartitions(rows,'2026'))
 assert.throws(()=>planPartitions([{year:'2026',month:'4',n:'5001'}],'all'))
 assert.throws(()=>planPartitions([{year:null,month:'4',n:'1'}],'all'))
 assert.throws(()=>planPartitions([rows[0],rows[0]],'all'))
 const db={query:async(sql:string,args:unknown[])=>{
  assert.match(sql,/group by 1,2/)
  assert.deepEqual(args,['all'])
  return {rows}
 }} as unknown as pg.PoolClient
 assert.equal((await discover(db,'all')).length,2)
})

import {routeReference} from '../scripts/storage/export-expense-batch.ts'
import {summaryCountsSql,expenseHistorySql} from '../apps/api/app.ts'
test('Storage candidate route reference uses existing API SQL, no separate snapshot',async()=>{
 const summary={kind:'expense',n:1,links:1,last:null,from:null,to:null}
 const history=[{owner:'123',month:'2026-04',amount:'-1.00',pending:0}]
 const calls:string[]=[]
 const db={query:async(sql:string)=>{
  calls.push(sql)
  return {rows:sql===expenseHistorySql(false)?history:[summary]}
 }} as unknown as pg.PoolClient
 assert.deepEqual(JSON.parse(await routeReference(db)),{schemaVersion:1,summary,history})
 assert.deepEqual(calls,["select * from ("+summaryCountsSql+") s where kind='expense'",expenseHistorySql(false)])
})

test('Storage: dense dry-run keeps the bounded read and rejects overflow',async()=>{
 const rows=Array.from({length:DENSE_DRY_RUN_ROWS},()=>({}))
 const db={query:async(sql:string,args:unknown[])=>{
  assert.match(sql,/order by id limit \$3/)
  assert.deepEqual(args,['2026','5',DENSE_DRY_RUN_ROWS+1])
  return {rows}
 }} as unknown as pg.PoolClient
 assert.equal((await expensePartition(db,2026,5,DENSE_DRY_RUN_ROWS)).length,DENSE_DRY_RUN_ROWS)
 rows.push({})
 await assert.rejects(expensePartition(db,2026,5,DENSE_DRY_RUN_ROWS),/excede limite/)
 await assert.rejects(expensePartition(db,2026,5,DENSE_DRY_RUN_ROWS+1),/Limite de projeção inválido/)
})
