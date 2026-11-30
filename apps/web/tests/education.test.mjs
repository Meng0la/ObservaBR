import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {chromium} from '@playwright/test'

const base=process.env.OBSERVABR_TEST_URL
const output=process.env.EDUCATION_OUTPUT||'.tools/education'
async function open(page,route){
 await page.goto(new URL('#'+route,base).href)
 await page.waitForFunction(()=>document.querySelector('main[aria-busy=false] h1'))
 await page.evaluate(()=>document.fonts.ready)
}

test('Entenda o Brasil · rotas, interações, acessibilidade e responsividade',{skip:!base,timeout:120000},async t=>{
 assert.ok(['localhost','127.0.0.1','[::1]'].includes(new URL(base).hostname))
 await mkdir(output,{recursive:true})
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined})
 t.after(()=>browser.close())
 const context=await browser.newContext({viewport:{width:1440,height:960},reducedMotion:'reduce'})
 const page=await context.newPage(),errors=[]
 page.on('pageerror',error=>errors.push(error.message))
 page.on('console',message=>{if(message.type()==='error')errors.push(message.text())})
 page.on('response',response=>{if(response.status()>=400)errors.push(response.status()+' '+response.url())})
 const routes={
  entenda:'Entenda o Brasil',
  'entenda/poderes':'Três poderes, três trabalhos',
  'entenda/federacao':'O Brasil tem mais de um nível de governo',
  'entenda/cargos':'Cargos têm tarefas diferentes',
  'entenda/cargo/prefeito':'Prefeito',
  'entenda/comparar':'Dois cargos, lado a lado',
  'entenda/leis':'Como nasce uma lei federal',
  'entenda/dicionario':'Dicionário político',
  'entenda/cobrar':'De quem eu devo cobrar?'
 }
 for(const [route,title] of Object.entries(routes)){
  await open(page,route)
  assert.equal(await page.locator('main h1').innerText(),title)
  assert.ok(await page.locator('.learn-sources a').count()>0)
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 }

 await open(page,'entenda/poderes')
 await page.getByRole('button',{name:/Cria regras e fiscaliza Legislativo/}).click()
 assert.equal(await page.locator('.power-detail h2').innerText(),'Legislativo')
 assert.equal(await page.getByRole('button',{name:/Legislativo/}).getAttribute('aria-pressed'),'true')

 await open(page,'entenda/comparar')
 await page.getByLabel('Primeiro cargo').selectOption('presidente')
 await page.getByLabel('Segundo cargo').selectOption('vereador')
 assert.deepEqual(await page.locator('.compare-column h2').allInnerTexts(),['Presidente da República','Vereador'])

 await open(page,'entenda/dicionario')
 await page.getByLabel('Buscar no dicionário').fill('veto')
 assert.equal(await page.locator('.dictionary-list dt').allInnerTexts().then(items=>items.join()),'Veto')

 await open(page,'entenda/cobrar')
 await page.getByRole('button',{name:'Prefeito'}).click()
 await page.getByRole('status').waitFor()
 assert.match(await page.getByRole('status').innerText(),/Bom caminho/)

 for(const theme of ['dark','light']){
  if(await page.locator('html').getAttribute('data-theme')!==theme)await page.locator('#theme').click()
  for(const width of [390,1440]){
   await page.setViewportSize({width,height:width===390?844:960})
   await open(page,'entenda')
   await page.screenshot({path:join(output,`inicio-${width}-${theme}.png`),fullPage:true,animations:'disabled'})
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  }
 }
 assert.deepEqual([...new Set(errors)],[])
})
