// Opt-in after build. Real routes and frontend, synthetic SQL responses only.
import {chromium} from '@playwright/test'
import assert from 'node:assert/strict'
import {app} from '../apps/api/app.ts'

let state='loading',failed=true
const calls=[]
const query=async(sql,args)=>{
 if(!sql.includes('with expenses'))return {rows:[]}
 const month=args[2]
 calls.push([month,args[1]])
 if(!month&&failed)throw Object.assign(Error('timeout'),{code:'57014'})
 const total=month?'15.00':'60.00'
 return {rows:[{categories:['Teste'],records:2,pending:1,total,
  months:[{month:'1',total,pending:1}],breakdown:[{category:'Teste',total,pending:1}],
  ranking:[{owner:'42',name:'Exemplo',total,pending:1}]}]}
}
const api=await app({connect:async()=>({query,release(){}})},undefined,undefined,undefined,
 ()=>state==='ready'?{pin:'verified',pages:[]}:null,()=>state)
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN})
try{
 const page=await browser.newPage({viewport:{width:390,height:844}})
 const errors=[]
 page.on('pageerror',error=>errors.push(error.message))
 page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('503'))errors.push(m.text())})
 await page.clock.install()
 await page.route('**/*',async route=>{
  const {pathname,search}=new URL(route.request().url())
  const r=await api.inject(pathname+search)
  await route.fulfill({status:r.statusCode,contentType:r.headers['content-type'],body:r.rawPayload})
 })
 page.setDefaultTimeout(5000)
 await page.goto('http://localhost/#despesas?year=2026&category=Teste')
 await page.getByRole('status').filter({hasText:'temporariamente indisponíveis'}).waitFor()
 assert.equal(await page.locator('.expense-indicators').count(),0)
 const month=page.getByRole('combobox',{name:'Mês de competência'})
 const submit=page.getByRole('button',{name:'Consultar período'})
 await month.focus()
 await page.keyboard.press('ArrowDown')
 assert.equal(await month.inputValue(),'1')
 assert.equal(calls.length,1)
 await submit.press('Enter')
 await page.getByText('Subtotal de 01/2026',{exact:true}).waitFor()
 await page.getByRole('status').filter({hasText:'acervo complementar está carregando'}).waitFor()
 assert.deepEqual(calls,[[undefined,'Teste'],['1','Teste']])
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 const links=await page.locator('main a[href^="#registros/expense?"]').evaluateAll(links=>links.map(a=>a.hash))
 assert.ok(links.length>0)
 for(const href of links){
  const p=new URLSearchParams(href.split('?')[1])
  assert.deepEqual([p.get('year'),p.get('month'),p.get('category')],['2026','1','Teste'])
 }
 state='ready'
 const refresh=page.waitForResponse(r=>r.url().includes('/dashboard?'))
 await page.clock.fastForward(15000)
 await refresh
 await page.getByText('Subtotal de 01/2026',{exact:true}).waitFor()
 assert.deepEqual(calls[2],['1','Teste'])
 assert.equal(calls.length,3)
 await page.setViewportSize({width:1280,height:900})
 failed=false
 await month.selectOption('')
 await submit.click()
 await page.locator('.expense-indicators').getByText('Valor contabilizado',{exact:true}).waitFor()
 assert.equal(calls.length,4)
 assert.equal(calls[3][0],undefined)
 assert.deepEqual(errors,[])
}finally{await browser.close();await api.close()}
