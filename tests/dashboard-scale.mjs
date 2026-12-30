// Opt-in only. Use an empty local PostgreSQL instance on the dedicated test port.
import pg from 'pg'
import assert from 'node:assert/strict'
import {archiveCount} from '../apps/api/storage-ingest.ts'
import {app} from '../apps/api/app.ts'

assert.equal(process.argv[2],'--local-test')
const db=new pg.Client({host:'127.0.0.1',port:54678,user:'postgres',database:'postgres',ssl:false})
await db.connect()
try{
 await db.query(`begin;
 create schema observabr;
 set local search_path=observabr,public;
 create function observabr.unaccent(text) returns text language sql immutable as 'select $1';
 create table records(kind text,id text,owner text,title text,date date,amount numeric(18,2),data jsonb,
 source_url text,api_url text,sha256 text,collected_at timestamptz,verified_at timestamptz,field text,
 collector_version text,search_text text,primary key(kind,id));
 create table record_aliases(kind text,alias_id text,primary key(kind,alias_id));
 insert into records(kind,id,owner,amount,data)
 select 'expense',lpad(n::text,64,'0'),'1',10,'{"year":2026,"month":1,"category":"Teste","gross":"10","withheld":"0"}'
 from generate_series(1,80000) n;
 insert into record_aliases values('expense',lpad('80001',64,'0'));
 analyze records; analyze record_aliases;`)
 const query=(sql,args)=>db.query(({'begin read only':'savepoint panel',commit:'release savepoint panel',rollback:'rollback to savepoint panel'})[sql]??sql,args)
 const verifiedAt='2026-12-01T00:00:00Z'
 const pages=Array.from({length:300},(_,p)=>({year:2026,owner:'2',archivedAt:verifiedAt,run:'1',sourceSha256:'a'.repeat(64),url:'https://example.invalid',
  rows:Array.from({length:100},(_,i)=>({id:String(80000+p*100+i).padStart(64,'0'),category:'Teste',month:1,date:null,field:'/dados/'+i,
   reportedNet:'10',gross:p===0&&i===2?'11':'10',withheld:'0'}))}))
 const count=archiveCount({pages})
 assert.equal((await db.query(count.sql,count.args)).rows[0].n,29998)
 const edgeRows=[
  ['-9.50','-10.00','-0.50'],[null,'5','0'],['1',null,'0'],['1','1',null],['3','4','0'],['0','0','0']
 ].map(([reportedNet,gross,withheld],i)=>({...pages[0].rows[i],id:String(i+200000).padStart(64,'0'),
  category:'  Ajustes  ',reportedNet,gross,withheld}))
 pages.push({...pages[0],year:2025,rows:edgeRows})
 const api=await app({connect:async()=>({query,release(){}})},undefined,undefined,undefined,{pin:'synthetic',verifiedAt,pages})
 try{
  const start=performance.now()
  const response=await api.inject('/api/expenses/dashboard?year=2026')
  console.log('HTTP',response.statusCode,'ms',Math.round(performance.now()-start),'peak KiB',process.resourceUsage().maxRSS)
  assert.equal(response.statusCode,200)
  const result=response.json()
  assert.deepEqual([result.records,result.pending,result.total],[109998,1,'1099970.00'])
  assert.equal(result.months[0].total,result.total)
  assert.equal(result.ranking[1].total,'299970.00')
  // A later Scout alias must take precedence even with an unchanged archive pin.
  await db.query("insert into record_aliases values('expense',lpad('80003',64,'0'))")
  const filtered=await api.inject('/api/expenses/dashboard?year=2026&category=Teste')
  assert.equal(filtered.statusCode,200)
  assert.equal(filtered.json().total,'1099960.00')
  assert.equal(filtered.json().pending,1)
  const url='/api/expenses/dashboard?year=2026'
  const scoped=(await api.inject(url+'&category=Teste&month=1')).json()
  assert.deepEqual([scoped.records,scoped.total,scoped.pending,scoped.ranking],[filtered.json().records,filtered.json().total,1,filtered.json().ranking])
  const empty=(await api.inject(url+'&month=2')).json()
  assert.deepEqual([empty.month,empty.total,empty.pending,empty.categories],[2,null,0,[]])
  const edge=await api.inject('/api/expenses/dashboard?year=2025&category=Ajustes')
  assert.equal(edge.statusCode,200)
  const negatives=await api.inject('/api/expenses/dashboard?year=2025&category=Ajustes&month=1')
  assert.deepEqual(negatives.json(),{...edge.json(),month:1})
  const {records,pending,total,categories}=edge.json()
  assert.deepEqual([records,pending,total,categories],[6,4,'-9.50',['Ajustes']])
 }finally{await api.close()}
}finally{await db.query('rollback');await db.end()}
