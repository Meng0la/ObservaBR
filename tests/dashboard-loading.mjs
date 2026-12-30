// Run after npm run build. Exercise the real routes with a synthetic SQL result.
import {chromium} from '@playwright/test'
import assert from 'node:assert/strict'
import {app} from '../apps/api/app.ts'
let status='loading',reads=0,polls=0
const query=async()=>({rows:[{categories:[],records:1,pending:0,total:'10.00',months:[],ranking:[],breakdown:[]}]})
const api=await app({connect:async()=>({query,release(){}})},undefined,undefined,undefined,
 ()=>status==='ready'?{pin:'checked',pages:[]}:null,()=>status)
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN})
try{
 const page=await browser.newPage()
 const errors=[]
 page.on('pageerror',error=>errors.push(error.message))
 page.on('console',message=>{if(message.type()==='error')errors.push(message.text())})
 await page.clock.install()
 await page.route('**/*',async route=>{
  const {pathname,search}=new URL(route.request().url())
  if(pathname==='/api/expenses/archive-status')polls++
  if(pathname==='/api/expenses/dashboard')reads++
  const result=await api.inject(pathname+search)
  return route.fulfill({status:result.statusCode,contentType:result.headers['content-type'],body:result.rawPayload})
 })
 const partial=()=>page.getByText('Subtotal contabilizado',{exact:true}).waitFor({timeout:4000})
 const complete=()=>page.locator('.expense-indicators').getByText('Valor contabilizado',{exact:true}).waitFor({timeout:4000})
 await page.goto('http://localhost/#despesas?year=2026')
 await partial()
 status='ready'
 await page.clock.fastForward(15000)
 await complete()
 assert.deepEqual([reads,polls],[2,1])
 status='loading'
 await page.reload()
 await partial()
 for(const delay of [15000,30000,60000,120000]){
  const next=page.waitForResponse(r=>r.url().endsWith('/archive-status'),{timeout:3000})
  await page.clock.fastForward(delay)
  await (await next).finished()
  await page.waitForTimeout(100)
 }
 await page.getByText('Atualizar painel',{exact:true}).waitFor({timeout:3000})
 await page.clock.fastForward(300000)
 assert.deepEqual([reads,polls],[3,5])
 status='unavailable'
 await page.reload()
 await partial()
 await page.clock.fastForward(300000)
 assert.deepEqual([reads,polls],[4,5])
 status='ready'
 await page.getByText('Atualizar painel',{exact:true}).click({timeout:3000})
 await complete()
 assert.deepEqual(errors,[])
}finally{await browser.close();await api.close()}
