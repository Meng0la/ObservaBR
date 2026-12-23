import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {chromium} from '@playwright/test'
import {preview} from 'vite'
import {inspectText} from '../../../tests/text-contrast.mjs'

test('entrada cidadã, estados, atalhos, agrupamento e cobertura',async t=>{
  const server=await preview({root:fileURLToPath(new URL('..',import.meta.url)),preview:{host:'127.0.0.1',port:0},logLevel:'silent'})
  t.after(()=>server.close())
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined})
  t.after(()=>browser.close())
  const page=await browser.newPage({reducedMotion:'reduce'})
  page.setDefaultTimeout(6000)
  const errors=[],calls=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())})
  await page.route('**/api/**',route=>{
    const url=new URL(route.request().url())
    calls.push(url)
    if(url.pathname==='/api/summary')return route.fulfill({json:{parties:['ABC']}})
    const items=url.searchParams.get('q')==='educação'?
      ['proposal','vote'].map(kind=>({id:'1',kind,title:'Teste '+kind,data:{}})):[]
    return route.fulfill({json:{items,total:items.length}})
  })
  const base=server.resolvedUrls.local[0]
  await page.goto(base)
  await page.locator('#home-query').waitFor()
  await page.evaluate(()=>document.fonts.ready)
  assert.equal(await page.locator('#nav a').count(),6)
  assert.equal(await page.locator('.questions a').count(),6)
  await mkdir('.tools/acesso',{recursive:true})
  for(const theme of ['dark','light']){
    if(await page.locator('html').getAttribute('data-theme')!==theme)await page.locator('#theme').click()
    for(const width of [390,768,1024,1440,1920]){
      await page.setViewportSize({width,height:width===390?844:960})
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
      await page.screenshot({path:'.tools/acesso/'+theme+'-'+width+'.png',fullPage:true})
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
      const contrast=await page.evaluate(inspectText)
      assert.ok(contrast.tested>10)
      assert.deepEqual(contrast.failures,[])
      console.log(theme,width,contrast.minimum.ratio)
    }
  }
  assert.deepEqual(calls,[])
  assert.equal(await page.evaluate(()=>performance.getEntriesByType('resource').some(r=>/map-engine|maplibre|echarts|cytoscape|candidate-pilot|education-/.test(r.name))),false)
  await page.setViewportSize({width:390,height:844})
  const state=page.getByLabel('Deputados federais por estado',{exact:true})
  assert.equal(await state.locator('option').count(),28)
  await page.getByRole('button',{name:'Ver deputados',exact:true}).click()
  assert.equal(await state.evaluate(field=>field.validity.valueMissing),true)
  assert.deepEqual(calls,[])
  await state.selectOption('DF')
  await page.getByRole('button',{name:'Ver deputados',exact:true}).click()
  await page.waitForURL('**/#registros/politician?uf=DF')
  await page.getByText(/Nenhum registro indexado/).waitFor()
  assert.equal(calls.at(-1).searchParams.get('uf'),'DF')
  assert.equal(calls.at(-1).searchParams.get('kind'),'politician')
  await page.goBack()
  const input=page.locator('#home-query')
  await input.fill('Deputados de Sao Paulo')
  await page.locator('#suggestions option').first().waitFor({state:'attached'})
  await input.press('Enter')
  await page.getByText(/Nenhum registro indexado/).waitFor()
  assert.equal(await page.locator('select[name=uf]').inputValue(),'SP')
  assert.equal(calls.at(-1).searchParams.get('uf'),'SP')
  assert.equal(calls.at(-1).searchParams.get('kind'),'politician')
  await page.locator('main summary').press('Enter')
  await page.locator('main details a').first().click()
  await page.waitForURL('**/#entenda/cargo/deputado-federal')
  await page.getByRole('heading',{name:'Deputado federal',exact:true}).first().waitFor()
  await page.keyboard.press('/')
  assert.equal(await page.evaluate(()=>document.activeElement.closest('form')?.id),'search')
  await page.keyboard.insertText('educação')
  await page.keyboard.press('Enter')
  await page.locator('.result-groups section').nth(1).waitFor()
  assert.deepEqual(await page.locator('.result-groups h2').allTextContents(),['Proposições','Votações'])
  await page.goto(base+'#registros/expense?year=2025&month=3&page=2')
  await page.getByText(/Nenhum registro indexado/).waitFor()
  const csv=new URL(await page.getByRole('link',{name:'CSV'}).getAttribute('href'),base)
  assert.deepEqual(Object.fromEntries(csv.searchParams),{page:'2',kind:'expense',year:'2025',month:'3',format:'csv'})
  await page.locator('#nav a[href="#leis"]').click()
  await page.locator('main a[href="#registros/vote"]').click()
  await page.getByRole('heading',{name:'Votações',exact:true}).waitFor()
  assert.deepEqual(errors,[])
})
