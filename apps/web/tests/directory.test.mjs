import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {chromium} from '@playwright/test'
import {preview} from 'vite'
import {inspectText} from '../../../tests/text-contrast.mjs'

test('diretório responsivo mantém recorte, links, histórico e exportação',async t=>{
  const server=await preview({root:fileURLToPath(new URL('..',import.meta.url)),preview:{host:'127.0.0.1',port:0},logLevel:'silent'})
  t.after(()=>server.close())
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined})
  t.after(()=>browser.close())
  const page=await browser.newPage({reducedMotion:'reduce'})
  page.setDefaultTimeout(6000)
  const errors=[],calls=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())})
  const items=['Ana de Almeida','Ana Beatriz dos Santos de Oliveira'].map((title,i)=>({
    kind:'politician',title,id:String(i+1),data:{party:'ABC',uf:'DF',...(i?{rosterMode:'period',rosterYear:2023}:{})}
  }))
  await page.route('**/api/**',route=>{
    const url=new URL(route.request().url())
    if(url.pathname==='/api/summary')return route.fulfill({json:{parties:['ABC','XYZ']}})
    if(url.pathname==='/api/records/politician/2')return route.fulfill({json:items[1]})
    calls.push(url.searchParams)
    return route.fulfill({json:{items,total:27}})
  })
  const hash='#registros/politician?q=Ana&uf=DF&party=ABC&sort=name-desc&page=2'
  await page.goto(server.resolvedUrls.local[0]+hash)
  await page.getByText('Exibindo 26–27 de 27').waitFor()
  await page.evaluate(()=>document.fonts.ready)
  await mkdir('.tools/diretorio',{recursive:true})
  for(const theme of ['light','dark']){
    if(await page.locator('html').getAttribute('data-theme')!==theme)await page.locator('#theme').click()
    for(const width of [390,768,1024,1440,1920]){
      await page.setViewportSize({width,height:width===390?844:960})
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
      await page.screenshot({path:'.tools/diretorio/'+theme+'-'+width+'.png',fullPage:true})
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
        [...document.querySelectorAll('.representatives li,.person-actions')].every(n=>n.scrollWidth<=n.clientWidth)),true)
      assert.deepEqual((await page.evaluate(inspectText)).failures,[])
    }
  }
  await page.setViewportSize({width:390,height:844})
  assert.equal(await page.locator('.directory-filters').isVisible(),false)
  assert.ok((await page.locator('.representatives li').first().boundingBox()).y<844)
  await page.getByRole('button',{name:'Editar filtros'}).press('Enter')
  assert.equal(await page.getByLabel('Partido',{exact:true}).inputValue(),'ABC')
  await page.getByRole('button',{name:'Recolher filtros'}).click()
  for(const format of ['csv','json']){
    const url=new URL(await page.getByRole('link',{name:format.toUpperCase(),exact:true}).getAttribute('href'),page.url())
    assert.deepEqual(Object.fromEntries(url.searchParams),{kind:'politician',q:'Ana',uf:'DF',party:'ABC',sort:'name-desc',page:'2',format})
  }
  const row=page.locator('.representatives li').last()
  await row.getByText('ABC · Cadastro histórico de 2023').waitFor()
  assert.equal(await row.getByText('Despesas').getAttribute('href'),'#politician/2/expense')
  assert.equal(await row.getByText('Votos nominais').getAttribute('href'),'#politician/2/ballot')
  await row.getByText(items[1].title).click()
  await page.getByRole('heading',{name:items[1].title}).waitFor()
  await page.getByText('Voltar aos representantes',{exact:false}).click()
  await page.getByText('Exibindo 26–27 de 27').waitFor()
  assert.equal(new URL(page.url()).hash,hash)
  const withoutState=page.waitForResponse(r=>r.url().includes('/api/records?')&&!new URL(r.url()).searchParams.has('uf'))
  await page.getByRole('link',{name:/Remover filtro de Estado/}).click()
  await withoutState
  await page.locator('.representatives').waitFor()
  assert.deepEqual(Object.fromEntries(calls.at(-1)),{kind:'politician',q:'Ana',party:'ABC',sort:'name-desc'})
  const cleared=page.waitForResponse(r=>r.url().includes('/api/records?')&&!new URL(r.url()).searchParams.has('party'))
  await page.getByText('Limpar filtros').click()
  await cleared
  await page.waitForURL('**/#registros/politician?sort=name-desc')
  await page.locator('.representatives').waitFor()
  assert.deepEqual(Object.fromEntries(calls.at(-1)),{kind:'politician',sort:'name-desc'})
  assert.deepEqual(errors,[])
})
