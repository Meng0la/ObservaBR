import assert from 'node:assert/strict'
import {test} from 'node:test'
import pg from 'pg'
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

test('totais e registros compartilham competência, categoria, representante e conciliação', {skip:!process.env.TEST_DATABASE_URL}, async t=>{
  const client=new pg.Client({connectionString:process.env.TEST_DATABASE_URL})
  await client.connect()
  t.after(()=>client.end())
  await client.query(`
    set time zone 'UTC';
    create temp table records (
      kind text,id text,owner text,title text,date date,amount numeric,data jsonb,
      source_url text,api_url text,sha256 text,collected_at timestamptz,verified_at timestamptz,
      field text,collector_version text
    );
    insert into records(kind,id,owner,title,date,amount,data,collected_at,verified_at) values
      ('politician','10',null,'Deputado de teste',null,null,'{}',null,null),
      ('expense','e1','10','Passagens','2025-12-30',50,'{"year":2026,"month":1,"category":" Passagens ","gross":"50","withheld":"0"}','2026-02-01','2026-02-06'),
      ('expense','e2','10','Passagens','2026-01-01',12,'{"year":2026,"month":1,"category":"Passagens"}','2026-02-02','2026-02-05'),
      ('expense','e3','11','Passagens','2026-01-02',25,'{"year":2026,"month":1,"category":"Passagens","gross":"25","withheld":"0"}','2026-02-03','2026-02-04'),
      ('expense','e4','10','Passagens','2026-01-03',10,'{"year":2026,"month":2,"category":"Passagens","gross":"10","withheld":"0"}','2026-02-01','2026-02-04'),
      ('expense','e5','10','Sem categoria','2026-01-04',5,'{"year":2026,"month":1,"category":" ","gross":"5","withheld":"0"}','2026-02-01','2026-02-04'),
      ('expense','e6','10','Passagens','2026-01-05',3,'{"year":2025,"month":1,"category":"Passagens","gross":"3","withheld":"0"}','2026-02-01','2026-02-04');
  `)
  const query=client.query.bind(client)
  const api=await app({query,connect:async()=>({query,release(){}})} as unknown as pg.Pool)
  t.after(()=>api.close())
  const dashboard=await api.inject('/api/expenses/dashboard?year=2026&category=Passagens')
  assert.equal(dashboard.statusCode,200)
  const {records,total,pending,months,ranking,lastCollected,lastVerified}=dashboard.json()
  assert.deepEqual([records,Number(total),pending],[4,85,1])
  assert.deepEqual(months.map((row:{month:string,total:string})=>[row.month,Number(row.total)]),[['1',75],['2',10]])
  assert.deepEqual([ranking[0].owner,Number(ranking[0].total)],['10',60])
  assert.equal(lastCollected,'2026-02-03T00:00:00.000Z')
  assert.equal(lastVerified,'2026-02-06T00:00:00.000Z')

  const url='/api/records?kind=expense&year=2026&month=1&category=Passagens&owner=10'
  const scoped=await api.inject(url)
  assert.equal(scoped.statusCode,200)
  const rows=scoped.json()
  assert.equal(rows.total,2)
  assert.deepEqual(rows.items.map((row:{id:string,amount:string|null})=>[row.id,row.amount===null?null:Number(row.amount)]),
    [['e2',null],['e1',50]])
  const csv=await api.inject(url+'&format=csv')
  assert.equal(csv.statusCode,200)
  assert.equal(csv.body.split('\r\n').length,3)
  const uncategorized=await api.inject('/api/records?kind=expense&year=2026&category=Sem+categoria')
  assert.deepEqual(uncategorized.json().items.map((row:{id:string})=>row.id),['e5'])
  for(const invalid of ['kind=expense&month=1','kind=expense&year=2026&month=13','kind=vote&year=2026']){
    assert.equal((await api.inject('/api/records?'+invalid)).statusCode,400)
  }
})
