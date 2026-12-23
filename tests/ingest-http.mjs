// Opt-in harness for a disposable local database with the ObservaBR migrations.
import pg from 'pg'
import {chromium} from '@playwright/test'
import {mkdir} from 'node:fs/promises'
import {strict as assert} from 'node:assert'
import {impact} from '../scripts/storage/preview-ingest.ts'
import {app} from '../apps/api/app.ts'
import {validateBatch,applyUpdates} from '../apps/api/storage-ingest.ts'
import {round} from './fixtures/ingest-round.ts'
import {fixture,digest,owner} from './storage-ingest.test.ts'

assert.equal(process.argv[2],'--local-test')
const pool=new pg.Pool({host:'127.0.0.1',port:55793,user:'postgres',database:'observabr_ingest_test',
 ssl:false,options:'-c search_path=observabr,public,extensions'})
const db=await pool.connect()
const batch=validateBatch(fixture())
const address=await db.query('select inet_server_addr()::text as host,current_database() as name')
assert.deepEqual(address.rows,[{host:'127.0.0.1/32',name:'observabr_ingest_test'}])
const query=(sql,args)=>db.query(sql,args)
// Keep fixtures inside the outer transaction even when the dashboard opens its own scope.
const adapter={query,connect:async()=>({query:(sql,args)=>query(({'begin read only':'savepoint dashboard','begin isolation level repeatable read read only':'savepoint dashboard',
 'commit':'release savepoint dashboard','rollback':'rollback to savepoint dashboard'})[sql]??sql,args),release(){}})}
let active={batch,offset:0,prefix:'',more:false}
const server=await app(adapter,undefined,undefined,undefined,()=>active.batch)
let browser
try{
 await query('begin')
 const before=await query("select count(*)::int as n from records where kind='expense'")
 assert.equal(before.rows[0].n,0)
 const sha=digest('test')
 await query("insert into source_documents(sha256,raw) values ($1,$2)",[sha,Buffer.from('test')])
 await query(`insert into records(kind,id,owner,title,date,amount,data,source_url,api_url,field,sha256,search_text)
 values ('expense',$1,$2,'Registro original','2026-01-02','10.00',$3,'https://www.camara.leg.br',
 'https://dadosabertos.camara.leg.br/api/v2/deputados','/dados/0',$4,'registro original')`,
 [digest('0'),owner,{year:2026,month:1,gross:'10.00',withheld:'0',category:'Transporte de teste'},sha])
 await query("insert into record_aliases(kind,alias_id,record_id,sha256,field,plan_sha256) values ('expense',$1,$2,$3,'/dados/1',$3)",
 [digest('1'),digest('0'),sha])
 await query('set local role observabr_reader')
 const base=await server.listen({host:'127.0.0.1',port:0})
 async function get(url){
  const res=await server.inject({method:'GET',url})
  assert.equal(res.statusCode,200,res.body.slice(0,110))
  return res.json()
 }
 const report=await impact(adapter,batch)
 assert.equal(report.alreadyIndexedOrAliased,2)
 assert.equal(report.combined,737)
 const summary=await get('/api/summary')
 assert.equal(summary.counts.expense,737)
 assert.equal(summary.expenseArchive.added,736)
 const list='/api/records?kind=expense&owner='+owner
 const first=await get(list)
 assert.equal(first.total,737)
 assert.equal((await get(list+'&archive=1')).total,736)
 assert.equal((await get(list+'&archive=1&month=1&year=2026')).total,98)
 assert.equal((await server.inject('/api/records?kind=politician&archive=1')).statusCode,400)
 assert.equal(first.items.length,25)
 assert.ok(!('page_total' in first.items[0]))
 const beyond=await get(list+'&page=31')
 assert.deepEqual([beyond.items.length,beyond.total],[0,737])
 assert.equal((await get(list+'&from=2026-08-01&to=2026-08-31')).total,38)
 assert.equal((await get(list+'&page=30')).items.length,12)
 assert.equal((await get(list+'&q=transporte&year=2026&month=1')).total,98)
 assert.equal((await get(list+'&sort=amount-desc&year=2026&category=Transporte%20de%20teste')).total,737)
 assert.equal((await get('/api/records/expense/'+digest('1'))).title,'Registro original')
 const detail=await get('/api/records/expense/'+digest('737'))
 assert.equal(detail.amount,null)
 assert.equal(detail.financial_status,'pending')
 assert.equal(detail.sha256,digest('source8'))
 assert.equal(detail.data.archiveRun,'51346725920')
 assert.equal((await get('/api/history/'+owner)).at(-1).amount,'370.00')
 const coverage=await get('/api/coverage?kind=expense&year=2026&by=period&owner='+owner)
 assert.equal(coverage.totals.published,737)
 assert.equal(coverage.groups[0].published,99)
 assert.equal(coverage.coveragePercent,null)
 const panel=await get('/api/expenses/dashboard?year=2026')
 assert.equal(panel.records,737)
 assert.equal(panel.pending,1)
 assert.equal(panel.total,'7360.00')
 assert.equal(panel.ranking[0].total,'7360.00')
 assert.match((await server.inject(list+'&format=csv')).body,/camara-expense-ingest-v1/)
 assert.equal((await query("select count(*)::int as n from records where kind='expense'")).rows[0].n,1)
 if(process.env.CHROME_BIN){
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN})
  const errors=[]
  await mkdir('.tools/ingest',{recursive:true})
  for(const width of [390,1440]){
   const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'})
   page.on('pageerror',e=>errors.push(e.message))
   page.on('console',e=>{if(e.type()==='error')errors.push(e.text())})
   await page.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort())
   if(width===1440){
    await page.goto(base)
    await page.getByRole('button',{name:'Carregar indicadores e mapa'}).click()
    await page.getByText(/O total já inclui 736 despesas/).waitFor({timeout:8000})
    await page.getByRole('link',{name:'Ver essas despesas'}).click()
   }else await page.goto(base+'/#registros/expense?archive=1')
   await page.getByText('736 registros',{exact:true}).waitFor({timeout:7000})
   await page.getByText(/Acervo complementar · fornecedor/).first().waitFor({timeout:7000})
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
   await page.evaluate(()=>document.fonts.ready)
   await page.screenshot({animations:'disabled',path:'.tools/ingest/list-'+width+'.png'})
   await page.getByRole('button',{name:'Ver fonte original'}).first().click()
   await page.getByText('Integridade do arquivo conferida').waitFor()
   await page.screenshot({animations:'disabled',path:'.tools/ingest/source-'+width+'.png'})
   await page.close()
  }
  assert.deepEqual(errors,[])
 }
 // Refresh in the same server process while both financial and coverage caches are warm.
 active=applyUpdates(active,await round(0))
 assert.equal((await get('/api/summary')).counts.expense,738)
 assert.equal((await get(list+'&archive=1')).total,737)
 assert.equal((await get('/api/expenses/dashboard?year=2026')).total,'7385.00')
 assert.equal((await get('/api/coverage?kind=expense&year=2026&by=period&owner='+owner)).totals.published,738)
 assert.equal((await get('/api/history/'+owner)).at(-1).amount,'25.00')
 const item=active.batch.pages.at(-1).rows[0]
 assert.equal((await get('/api/records/expense/'+item.id)).data.archiveRun,'9000')
 active=applyUpdates(active,await round(1))
 assert.equal((await get('/api/summary')).counts.expense,738)
 assert.equal((await query("select count(*)::int as n from records where kind='expense'")).rows[0].n,1)
 console.log('INGEST_HTTP_OK 737 -> 738 -> 738, same process, no additional database rows')
}finally{
 await browser?.close()
 await server.close()
 await query('rollback')
 db.release()
 await pool.end()
}
