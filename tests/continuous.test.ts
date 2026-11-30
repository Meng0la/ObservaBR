import test from 'node:test'
import assert from 'node:assert/strict'
import {continuousCollection,validateContinuous,type ContinuousConfig} from '../packages/scout/continuous.ts'
import type {BatchConfig} from '../packages/scout/general-batch.ts'
import {renderCollectionSummary} from '../scripts/collection-summary.ts'

const batch:BatchConfig={kinds:['politician','expense','proposal','vote','ballot'],year:2026,years:[2026,2025,2023,2024],maxTasks:100,maxSeconds:600,maxRequests:100,maxBytes:1024,databaseLimitBytes:1_000_000,maxPending:1000}
const config:ContinuousConfig={batch,syncBatch:{...batch,maxTasks:10,maxSeconds:180,maxRequests:12},maxBatches:4,maxTasks:400,maxRequests:400,maxSeconds:2400,intervalSeconds:0,maxBackoffSeconds:30}
const result=(index:number,failures=0)=>({runId:String(index),tasks:100,pages:100,records:100,newRecords:80,updatedRecords:20,evidenceDocuments:100,failures,permanentFailures:0,bytes:1000,requests:100,durationMs:10,status:'task_limit',temporalCoverage:[]})

test('BACKFILL encadeia lotes e muda para SYNC sem depender de novo cron',async()=>{
 const states=[{pending:200,ready:200,wait_seconds:0},{pending:100,ready:100,wait_seconds:0},{pending:0,ready:0,wait_seconds:0}]
 const db={query:async()=>({rows:[states.shift()]})} as never
 const calls:BatchConfig[]=[]
 const final=await continuousCollection(db,config,()=>false,async(_db,c)=>{calls.push(c);return calls.length===3?{...result(3),tasks:10,requests:12}:{...result(calls.length)}},async()=>{})
 assert.equal(final.mode,'SYNC');assert.equal(final.batches,3);assert.equal(final.tasks,210);assert.equal(final.requests,212)
 assert.deepEqual(calls.map(c=>[c.maxTasks,c.maxRequests,c.maxSeconds]),[[100,100,600],[100,100,600],[10,12,180]])
})

test('falha temporária aplica backoff e preserva continuação',async()=>{
 const states=[{pending:2,ready:2,wait_seconds:0},{pending:1,ready:1,wait_seconds:0},{pending:0,ready:0,wait_seconds:0}]
 const db={query:async()=>({rows:[states.shift()]})} as never
 const waits:number[]=[];let calls=0
 const final=await continuousCollection(db,{...config,intervalSeconds:5},()=>false,async()=>{calls++;return calls===1?{...result(1,1),records:0}:{...result(calls),tasks:1,requests:1}},async ms=>{waits.push(ms)})
 assert.equal(final.batches,3);assert.equal(waits[0],10000);assert.equal(final.failures,1)
})

test('interrupção encerra antes do próximo lote',async()=>{
 const db={query:async()=>({rows:[{pending:10,ready:10,wait_seconds:0}]})} as never
 let stop=false
 const final=await continuousCollection(db,config,()=>stop,async()=>{stop=true;return result(1)},async()=>{})
 assert.equal(final.status,'interrupted');assert.equal(final.batches,1)
})

test('orçamentos globais rejeitam parâmetros com mensagem objetiva',()=>{
 assert.throws(()=>validateContinuous({...config,maxBatches:Number.NaN}),/--max-batches.*NaN/)
 assert.throws(()=>validateContinuous({...config,maxSeconds:21601}),/--global-max-seconds/)
})

test('resumo não tenta interpretar JSON vazio e renderiza resultado válido',()=>{
 assert.throws(()=>renderCollectionSummary(''),/Resumo estruturado vazio/)
 assert.match(renderCollectionSummary(JSON.stringify({mode:'BACKFILL',status:'budget',batches:2,temporalCoverage:[]})),/Lotes consecutivos: 2/)
})
