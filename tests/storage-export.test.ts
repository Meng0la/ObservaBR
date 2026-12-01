import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {expensePartition,scope,MAX_ROWS} from '../scripts/storage/export-expenses.ts'
import type pg from 'pg'

test('Storage: financial projection stays aligned with public API',async()=>{
 const lines=(s:string)=>s.split('\n').filter(l=>/^const (ceapConsistent|ceapVerified|effectiveAmount|financialStatus)=/.test(l))
 const [api,exporter]=await Promise.all(['apps/api/app.ts','scripts/storage/export-expenses.ts'].map(p=>readFile(p,'utf8')))
 assert.equal(lines(api).length,4)
 assert.deepEqual(lines(exporter),lines(api))
 assert.deepEqual(scope('2026','04'),{year:2026,month:4})
 assert.throws(()=>scope('2024','4'))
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
