import {test} from 'node:test'
import assert from 'node:assert/strict'
import Fastify from 'fastify'
import type pg from 'pg'
import {collectMetrics} from '../apps/api/operational-metrics.ts'

test('telemetria privada agrega por rota sem valores de identidade ou consulta',async t=>{
 const app=Fastify()
 t.after(()=>app.close())
 const snapshot=collectMetrics(app,{totalCount:2,idleCount:1,waitingCount:0} as pg.Pool)
 app.get('/api/records/:id',async(_,reply)=>reply.status(503).send({}))
 await app.inject('/api/records/privado?q=sentinela')
 await app.inject('/api/records/outro')
 assert.equal((await app.inject('/api/metrics')).statusCode,404)
 const metrics=snapshot()
 assert.equal(metrics.routes[0].requests,2)
 assert.equal(metrics.routes[0].serverErrors,2)
 assert.doesNotMatch(JSON.stringify(metrics),/privado|sentinela|outro/)
})
