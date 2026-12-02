import assert from 'node:assert/strict'
import {test} from 'node:test'
import type pg from 'pg'
import {app} from '../apps/api/app.ts'

test('painel valida o recorte e consulta valores agregados com parâmetros',async()=>{
  const calls:Array<{sql:string,params?:unknown[]}>= []
  const dashboard={categories:[],records:0,pending:0,total:null,breakdown:[],months:[],ranking:[]}
  let released=false
  const api=await app({connect:async()=>({
    query:async(sql:string,params?:unknown[])=>{
      calls.push({sql,params})
      return {rows:[dashboard]}
    },
    release:()=>{released=true}
  })} as unknown as pg.Pool)
  try{
    const invalid=await api.inject('/api/expenses/dashboard?year=0')
    assert.equal(invalid.statusCode,400)
    assert.equal(calls.length,0)
    const response=await api.inject('/api/expenses/dashboard?year=2025&category=Passagens')
    assert.equal(response.statusCode,200)
    assert.deepEqual(response.json(),dashboard)
    assert.equal(calls[0].sql,'begin read only')
    assert.deepEqual(calls[2].params,['2025','Passagens'])
    assert.equal(calls[3].sql,'commit')
    assert.equal(released,true)
  }finally{await api.close()}
})
