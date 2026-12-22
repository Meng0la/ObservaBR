import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {chromium} from '@playwright/test'
import {preview} from 'vite'
import {inspectText} from '../../../tests/text-contrast.mjs'

test('despesas preservam emissão, competência e responsável até a exportação',async t=>{
  const server=await preview({root:fileURLToPath(new URL('..',import.meta.url)),preview:{host:'127.0.0.1',port:0},logLevel:'silent'})
  t.after(()=>server.close())
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined})
  t.after(()=>browser.close())
  const page=await browser.newPage({reducedMotion:'reduce'})
  page.setDefaultTimeout(7000)
  const errors=[],calls=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())})
  const pdf='https://www.camara.leg.br/cota-parlamentar/documentos/teste.pdf'
  const expense={kind:'expense',id:'1',owner:'123',title:'Passagens aéreas',date:'2025-12-30',
    amount:'-42.00',financial_status:'verified',source_url:pdf,data:{year:2026,month:1,category:'Passagens aéreas'}}
  const items=[expense,{...expense,id:'2',financial_status:'pending',amount:'999.00',source_url:pdf.replace('www.','www.exemplo.')},
    {...expense,id:'3',financial_status:'source_consistent',amount:'18.30',source_url:'https://dadosabertos.camara.leg.br/api/v2/deputados/123/despesas'}]
  await page.route('**/api/**',route=>{
    const url=new URL(route.request().url())
    if(url.pathname==='/api/records/expense/1')return route.fulfill({json:expense})
    if(url.pathname==='/api/evidence/expense/1')return route.fulfill({json:{documents:[],record:expense}})
    if(url.pathname==='/api/records/politician/123')return route.fulfill({json:{kind:'politician',title:'Ana de Souza',data:{uf:'DF'},id:'123'}})
    calls.push(Object.fromEntries(url.searchParams))
    return route.fulfill({json:{total:26,items}})
  })
  const base=server.resolvedUrls.local[0]
  await page.goto(base+'#politician/123/expense?from=2025-12-01&to=2025-12-31')
  const form=page.locator('.expense-filters')
  const list=page.locator('.expense-records')
  await list.waitFor()
  assert.ok(await form.locator('[name=month]').isDisabled())
  await form.getByLabel('Ano de competência',{exact:true}).selectOption('2026')
  await form.getByLabel('Mês de competência',{exact:true}).selectOption('1')
  const request=page.waitForResponse(r=>r.url().includes('month=1'))
  await form.getByRole('button',{name:'Aplicar'}).click()
  await request
  await list.waitFor()
  const query={from:'2025-12-01',to:'2025-12-31',owner:'123',kind:'expense',year:'2026',month:'1'}
  assert.deepEqual(calls.at(-1),query)
  assert.equal(await list.getByRole('link',{name:'Comprovante PDF'}).count(),1)
  assert.equal(await list.getByRole('link',{name:'Comprovante PDF'}).getAttribute('href'),pdf)
  assert.equal(await list.getByText('Sem PDF no índice').count(),2)
  assert.doesNotMatch(await list.innerText(),/999/)
  assert.match(await list.innerText(),/-R\$\s*42,00/)
  await list.getByText('Em conciliação').waitFor()
  await page.evaluate(()=>document.fonts.ready)
  await mkdir('.tools/despesas-recorte',{recursive:true})
  for(const theme of ['light','dark']){
    if(await page.locator('html').getAttribute('data-theme')!==theme)await page.locator('#theme').click()
    await list.waitFor()
    for(const width of [390,768,1024,1440,1920]){
      await page.setViewportSize({width,height:width===390?844:960})
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
      await page.screenshot({path:'.tools/despesas-recorte/'+theme+'-'+width+'.png',fullPage:true})
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
        [...document.querySelectorAll('.expense-records li,.expense-filters')].every(n=>n.scrollWidth<=n.clientWidth)))
      assert.deepEqual((await page.evaluate(inspectText)).failures,[])
    }
  }
  await page.setViewportSize({width:390,height:844})
  await page.getByRole('link',{name:'Próxima'}).click()
  await page.getByRole('link',{name:'Anterior'}).waitFor()
  for(const format of ['csv','json']){
    const url=new URL(await page.getByText(format.toUpperCase(),{exact:true}).getAttribute('href'),base)
    assert.deepEqual(Object.fromEntries(url.searchParams),{...query,page:'2',format})
  }
  const pageTwo=page.url()
  await list.getByRole('link',{name:'Passagens aéreas'}).first().click()
  await page.getByRole('heading',{name:'ObservaBR API Explorer'}).waitFor()
  assert.equal(await page.getByRole('link',{name:'Comprovante PDF'}).first().getAttribute('href'),pdf)
  await page.getByText('Voltar às despesas',{exact:false}).click()
  await list.waitFor()
  assert.equal(page.url(),pageTwo)
  const cleared=page.waitForResponse(r=>r.url().includes('/api/records?')&&!r.url().includes('from='))
  await page.getByText('Retirar datas do documento').click()
  await cleared
  await page.getByRole('button',{name:'Editar filtros'}).click()
  assert.equal(await form.locator('[name=month]').inputValue(),'1')
  assert.deepEqual(calls.at(-1),{year:'2026',month:'1',owner:'123',kind:'expense'})
  assert.deepEqual(errors,[])
})
