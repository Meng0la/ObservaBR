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
    for(const month of ['0','13','1.5','invalid']){
      assert.equal((await api.inject('/api/expenses/dashboard?year=2026&month='+month)).statusCode,400)
    }
    assert.equal(calls.length,0)
    const response=await api.inject('/api/expenses/dashboard?year=2025&category=Passagens')
    assert.equal(response.statusCode,200)
    assert.deepEqual(response.json(),dashboard)
    assert.equal(calls[0].sql,'begin read only')
    assert.equal(calls[1].sql,"set local statement_timeout='12s'")
    assert.deepEqual(calls[2].params,['2025','Passagens'])
    assert.equal(calls[3].sql,'commit')
    assert.equal(released,true)
  }finally{await api.close()}
})

test('painel compartilha a consulta ativa e usa somente a cópia recente do mesmo filtro',async t=>{
  const epoch=Date.parse('2026-12-09T14:00:00Z')
  let now=epoch,loads=0,failure=''
  t.mock.method(Date,'now',()=>now)
  let signalStarted!:()=>void
  const started=new Promise<void>(resolve=>{signalStarted=resolve})
  let unblock!:()=>void
  const wait=new Promise<void>(resolve=>{unblock=resolve})
  const dashboard={categories:[],records:1,pending:0,total:'10',breakdown:[],months:[],ranking:[]}
  const api=await app({connect:async()=>({
    async query(sql:string){
      if(sql.includes('with expenses')){
        loads++
        signalStarted()
        await wait
        if(failure)throw Object.assign(new Error('test database failure'),{code:failure})
      }
      return {rows:[dashboard]}
    },
    release(){}
  })} as unknown as pg.Pool)
  t.after(()=>api.close())
  const url='/api/expenses/dashboard?year=2026'
  const first=api.inject(url).then(result=>result)
  await started
  const duplicate=api.inject(url).then(result=>result)
  unblock()
  assert.deepEqual((await first).json(),dashboard)
  assert.deepEqual((await duplicate).json(),dashboard)
  assert.equal(loads,1)
  assert.deepEqual((await api.inject(url)).json(),dashboard)
  assert.equal(loads,1)

  failure='57014'
  now=epoch+61_000
  const fallback=await api.inject(url)
  assert.equal(fallback.statusCode,200)
  assert.equal(fallback.headers['cache-control'],'no-store')
  assert.deepEqual(fallback.json(),{...dashboard,dashboardSnapshotAt:new Date(epoch).toISOString()})
  assert.equal((await api.inject(url+'&category=Passagens')).statusCode,503)
  assert.equal((await api.inject(url+'&month=2')).statusCode,503)
  failure='42501'
  assert.equal((await api.inject(url)).statusCode,503)
  failure='57014'
  failure=''
  const jan=url+'&month=1'
  assert.deepEqual((await api.inject(jan)).json(),{...dashboard,month:1})
  failure='57014'
  now+=61_000
  assert.deepEqual((await api.inject(jan)).json(),{
    ...dashboard,month:1,dashboardSnapshotAt:new Date(epoch+61_000).toISOString()
  })
  assert.equal((await api.inject(url+'&month=2')).statusCode,503)
  assert.equal((await api.inject(jan+'&category=Passagens')).statusCode,503)
  now=epoch+15*60_000
  assert.equal((await api.inject(url)).statusCode,503)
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

  await client.query(`insert into records(kind,id,owner,amount,data) values
   ('expense','e7','12',10,'{"year":2026,"category":"Ajustes","month":13,"ceap":{"status":"verified","rule":"ceap-csv-v1","rawNet":"10","normalizedNet":"-10.57"}}'),
   ('expense','e8','13',10,'{"year":2026,"category":"Ajustes","month":2,"ceap":{"status":"verified","rule":"ceap-csv-v1","rawNet":"11","normalizedNet":"-12"}}')`)
  const adjustments=(await api.inject('/api/expenses/dashboard?year=2026&category=Ajustes')).json()
  assert.deepEqual([adjustments.records,adjustments.pending,adjustments.total],[2,1,'-10.57'])
  assert.deepEqual(adjustments.months,[{month:'2',pending:1,total:null}])
  assert.deepEqual(adjustments.ranking.map((r:{owner:string})=>r.owner),['12'])
  assert.equal(adjustments.categories.length,3)
  const feb=(await api.inject('/api/expenses/dashboard?year=2026&month=2&category=Ajustes')).json()
  assert.deepEqual([feb.month,feb.total,feb.records,feb.pending,feb.ranking],[2,null,1,1,[]])
  const jan=(await api.inject('/api/expenses/dashboard?year=2026&month=1&category=Passagens')).json()
  assert.deepEqual([jan.month,jan.total,jan.records,jan.pending,jan.ranking[0].total],[1,'75',3,1,'50'])
  assert.deepEqual(jan.months,[months[0]])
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

test('painel separa cobertura do cache sem bloquear rotas independentes',async t=>{
 let calls=0
 let status:'loading'|'unavailable'|'ready'='loading'
 const query=async()=>({rows:[{total:'20.00'}]})
 const api=await app({query,connect:async()=>{
  calls++
  return {query,release(){}}
 }} as unknown as pg.Pool,undefined,undefined,undefined,()=>null,()=>status)
 t.after(()=>api.close())
 const url='/api/expenses/dashboard?year=2026'
 const response=await api.inject(url)
 assert.equal(response.statusCode,200)
 assert.equal(response.headers['cache-control'],'no-store')
 assert.deepEqual(response.json(),{total:'20.00',expenseArchive:{status:'loading',partial:true}})
 status='unavailable'
 assert.equal((await api.inject(url)).json().expenseArchive.status,'unavailable')
 const state=await api.inject('/api/expenses/archive-status')
 assert.equal(state.headers['cache-control'],'no-store')
 assert.deepEqual(state.json(),{status:'unavailable'})
 assert.equal(calls,1)
 assert.equal((await api.inject('/api/health')).statusCode,200)
 assert.equal((await api.inject('/api/records?kind=politician')).statusCode,200)
})

test('painel reavalia o ano UTC sem reiniciar o servidor',async t=>{
 t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-31T23:59:59Z')})
 const api=await app({connect:async()=>({query:async()=>({rows:[{records:0}]}),release(){}})} as unknown as pg.Pool)
 t.after(()=>api.close())
 const status=async(year:number)=>(await api.inject('/api/expenses/dashboard?year='+year)).statusCode
 assert.equal(await status(2027),400)
 t.mock.timers.tick(1000)
 assert.equal(await status(2027),200)
 assert.equal(await status(2026),200)
 assert.equal(await status(2028),400)
})

test('diagnóstico do painel restringe campos e mantém o número de avisos e consultas',async t=>{
 const logs:Record<string,unknown>[]=[]
 let mode='success',loads=0
 let resume!:()=>void
 const wait=new Promise<void>(resolve=>{resume=resolve})
 const api=await app({connect:async()=>{
   if(mode==='connect')throw Object.assign(Error('PRIVATE'),{code:'PRIVATE'})
   return {release(){},async query(sql:string){
     if(sql.includes('with expenses')){
       loads++
       if(mode==='cancel'){
         await wait
         throw Object.assign(Error('PRIVATE'),{code:'57014',detail:sql})
       }
     }
     return {rows:[{records:1,total:'12345.67'}]}
   }}
 }} as unknown as pg.Pool)
 t.after(()=>api.close())
 api.addHook('onRequest',async req=>{
   req.log.warn=((fields:Record<string,unknown>)=>{logs.push(fields)}) as typeof req.log.warn
 })
 const get=(suffix='')=>api.inject('/api/expenses/dashboard?year=2026&category=PRIVATE'+suffix).then(r=>r)
 for(let i=0;i<2;i++)assert.deepEqual((await get('&month=1')).json(),{month:1,records:1,total:'12345.67'})
 assert.equal(loads,1)
 mode='cancel'
 const requests=[get(),get(),get('&month=2')]
 await new Promise(resolve=>setImmediate(resolve))
 const busy=await get('&month=3')
 assert.equal(busy.statusCode,503)
 assert.equal(busy.headers['retry-after'],'1')
 assert.equal(logs.length,0)
 resume()
 for(const r of await Promise.all(requests)){
   assert.equal(r.statusCode,503)
   assert.deepEqual(r.json(),{error:'Solicitação indisponível'})
 }
 assert.equal(loads,3)
 assert.equal(logs.length,3)
 assert.equal(logs.filter(l=>l.shared).length,1)
 assert.equal(logs.filter(l=>l.period==='annual').length,2)
 for(const l of logs){
   assert.deepEqual(l,{operation:'expense_dashboard',period:l.period,archive:'ready',shared:l.shared,
    cache:'miss',stage:'aggregate',stageMs:l.stageMs,elapsedMs:l.elapsedMs,code:'57014',status:503})
   assert.ok(Number.isInteger(l.stageMs)&&Number(l.elapsedMs)>=Number(l.stageMs))
 }
 mode='connect'
 assert.equal((await get()).statusCode,503)
 assert.equal(logs[3].stage,'connect')
 assert.equal(logs[3].code,'other')
 assert.doesNotMatch(JSON.stringify(logs),/PRIVATE|12345|select/i)
})
