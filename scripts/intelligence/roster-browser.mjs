import {chromium} from '@playwright/test'
import pg from 'pg'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {app} from '../../apps/api/app.ts'

const id=process.argv[2]
if(!process.env.PGPASSWORD||!/^\d{1,13}$/.test(id))throw Error('local_test_only')
const db=new pg.Pool({host:'127.0.0.1',port:55793,database:'observabr_roster_test',user:'postgres',
  password:process.env.PGPASSWORD,ssl:false,options:'-c search_path=observabr,public,extensions -c default_transaction_read_only=on'})
let server,browser
try{
  const total=(await db.query("select count(*)::int as n from records where kind='politician'")).rows[0].n
  assert.ok(total>0)
  server=await app(db)
  const origin=await server.listen({host:'127.0.0.1',port:0})
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined})
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:1440,height:960}})
  page.setDefaultTimeout(10000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.name))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.type())})
  await page.route('**/*',route=>{
    const request=route.request()
    if(new URL(request.url()).origin===origin&&request.method()==='GET')return route.continue()
    if(request.resourceType()==='image')return route.fulfill({status:204})
    return route.abort()
  })
  await mkdir('.tools/roster',{recursive:true})
  const path=origin+'/#registros/politician'
  await page.goto(path)
  await page.getByText('Exibindo 1–'+Math.min(total,25)+' de '+total,{exact:true}).waitFor()
  await page.evaluate(()=>document.fonts.ready)
  await page.screenshot({path:'.tools/roster/directory.png',animations:'disabled'})
  const last=Math.ceil(total/25)
  await page.goto(path+'?page='+last)
  await page.getByText('Exibindo '+((last-1)*25+1)+'–'+total+' de '+total,{exact:true}).waitFor()
  assert.equal(await page.locator('.representatives li').count(),total-25*(last-1))
  await page.setViewportSize({width:390,height:844})
  await page.goto(path+'?q='+id)
  await page.locator('.representatives a[href="#politician/'+id+'"]').waitFor()
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  const href=await page.locator('a[href*="format=csv"]').first().getAttribute('href')
  const csv=new URL(href,origin)
  assert.equal(csv.origin,origin)
  assert.equal(csv.searchParams.get('q'),id)
  const response=await page.request.get(csv.href,{maxRedirects:0})
  assert.equal(response.status(),200)
  assert.ok((await response.text()).includes('"politician","'+id+'"'))
  await page.screenshot({path:'.tools/roster/lookup.png',animations:'disabled',fullPage:true})
  assert.deepEqual(errors,[])
  console.log({total,last,id,exportVerified:true,errors})
}finally{
  await browser?.close()
  await server?.close()
  await db.end()
}
