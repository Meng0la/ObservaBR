// Disposable, empty local PostgreSQL only. No production credentials or input.
import assert from 'node:assert/strict'
import pg from 'pg'
import {app} from '../apps/api/app.ts'

assert.equal(process.argv[2],'--local-test')
const db=new pg.Client({host:'127.0.0.1',port:54678,user:'postgres',database:'postgres',ssl:false})
await db.connect()
try{
 await db.query(`begin;
 create schema observabr;
 set local search_path=observabr,public;
 set local work_mem='2184kB';
 create table records(kind text,id text,owner text,title text,amount numeric(18,2),data jsonb,
 collected_at timestamptz,verified_at timestamptz,padding text,primary key(kind,id));
 create table record_aliases(kind text,alias_id text,primary key(kind,alias_id));
 insert into records
 select 'expense',repeat(md5(n::text),2),(1+n%521)::text,null,10,
 jsonb_build_object('year',case when n<=70000 then 2026 else 2025 end,
 'month',1+n%12,'category','Tipo '||(n%23),'gross','10','withheld','0','padding',repeat('x',300)),
 '2026-01-01','2026-02-01',repeat('y',600) from generate_series(1,79000) n;
 insert into records(kind,id,title,data,padding)
 select case when n<=521 then 'politician' else 'proposal' end,n::text,'Teste','{}',repeat('z',1050)
 from generate_series(1,41817) n;
 insert into record_aliases values('expense','alias');
 analyze records; analyze record_aliases;`)
 const ids=(await db.query("select repeat(md5(n::text),2) id from generate_series(71188,88754) n")).rows
 // 7813 IDs from another year and one alias must still be excluded.
 ids[7813].id='alias'
 const verifiedAt='2026-12-10T00:00:00Z'
 const pages=Array.from({length:176},(_,p)=>({year:2026,owner:String(p+1),archivedAt:'2026-12-09T00:00:00Z',
  rows:ids.slice(p*100,p*100+100).map(({id},i)=>({id,month:i%12+1,category:'  Complemento  ',
   reportedNet:'10',gross:'10',withheld:'0'}))}))
 let measured
 const query=(sql,args)=>{
  if(sql.includes('with expenses'))measured={sql,args}
  return db.query(({'begin read only':'savepoint panel',commit:'release savepoint panel',rollback:'rollback to savepoint panel'})[sql]??sql,args)
 }
 const api=await app({connect:async()=>({query,release(){}})},undefined,undefined,undefined,{pin:'synthetic',verifiedAt,pages})
 try{
  const url='/api/expenses/dashboard?year=2026'
  const start=performance.now()
  const response=await api.inject(url)
  const elapsed=Math.round(performance.now()-start)
  assert.equal(response.statusCode,200)
  const result=response.json()
  assert.deepEqual([result.records,result.pending,result.total,result.months.length,result.ranking.length],[79753,0,'797530.00',12,20])
  assert.equal(result.lastVerified,verifiedAt.replace('Z','.000Z'))
  const plan=await db.query('explain (analyze,buffers,timing off,format json) '+measured.sql,measured.args)
  const root=plan.rows[0]['QUERY PLAN'][0].Plan
  console.log({elapsed,tempRead:root['Temp Read Blocks'],tempWritten:root['Temp Written Blocks'],peakKiB:process.resourceUsage().maxRSS})
  // Separate instance for twelve monthly requests under the unchanged rate limit.
  const monthly=await app({connect:async()=>({query,release(){}})},undefined,undefined,undefined,{pin:'synthetic',verifiedAt,pages})
  try{
   let count=0
   for(const expected of result.months){
    const before=performance.now()
    const response=await monthly.inject(url+'&month='+expected.month)
    assert.equal(response.statusCode,200)
    const current=response.json()
    assert.equal(current.month,Number(expected.month))
    assert.deepEqual(current.months,[expected])
    assert.equal(current.total,expected.total)
    assert.equal(current.pending,expected.pending)
    count+=current.records
    if(expected.month==='1'){
     const ms=Math.round(performance.now()-before)
     const monthlyPlan=await db.query('explain (analyze,buffers,timing off,format json) '+measured.sql,measured.args)
     const node=monthlyPlan.rows[0]['QUERY PLAN'][0].Plan
     console.log({ms,ids:measured.args[2].length,records:current.records,tempRead:node['Temp Read Blocks'],tempWritten:node['Temp Written Blocks']})
    }
   }
   assert.equal(count,result.records)
  }finally{await monthly.close()}
  for(const category of ['Complemento','Ausente']){
   const filtered=(await api.inject(url+'&category='+category)).json()
   assert.deepEqual(filtered.categories,result.categories)
   if(category==='Complemento'){
    assert.equal(filtered.total,'97530.00')
    assert.equal(filtered.breakdown.length,1)
   }else{
    assert.deepEqual([filtered.total,filtered.records,filtered.pending,filtered.months,filtered.ranking,filtered.breakdown],[null,0,0,[],[],[]])
   }
  }
 }finally{await api.close()}
}finally{await db.query('rollback');await db.end()}
