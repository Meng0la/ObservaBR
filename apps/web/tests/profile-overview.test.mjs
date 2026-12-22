import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {chromium} from '@playwright/test'
import {preview} from 'vite'
import {inspectText} from '../../../tests/text-contrast.mjs'

test('perfil consulta por ano sob demanda e mantém origem, falhas e recortes separados',async t=>{
  const server=await preview({root:fileURLToPath(new URL('..',import.meta.url)),preview:{host:'127.0.0.1',port:0},logLevel:'silent'})
  t.after(()=>server.close())
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined})
  t.after(()=>browser.close())
  const page=await browser.newPage({reducedMotion:'reduce'})
  page.setDefaultTimeout(6000)
  const errors=[],calls=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())})
  const person={kind:'politician',id:'123',title:'Ana de Souza',verified_at:'2026-12-15',
    data:{party:'ABC',uf:'DF',legislature:57,rosterMode:'period',rosterYear:2023}}
  let fail=true
  await page.route('**/api/**',route=>{
    const url=new URL(route.request().url())
    if(url.pathname==='/api/records/politician/123')return route.fulfill({json:person})
    const params=url.searchParams
    calls.push([url.pathname,Object.fromEntries(params)])
    const kind=params.get('kind')
    if(kind==='proposal'&&fail){
      fail=false
      return route.fulfill({json:{total:null,items:[]}})
    }
    const total={expense:132,ballot:0,proposal:1}[kind]
    return route.fulfill({json:{total,items:total?[{kind,id:'1',title:'Registro de teste',data:{}}]:[]},
      headers:kind==='expense'?{'X-Observa-Data-Mode':'replica','X-Observa-Snapshot-At':'2026-12-01'}:{}})
  })
  await page.goto(server.resolvedUrls.local[0]+'#politician/123')
  await page.getByRole('heading',{name:'Atuação parlamentar'}).waitFor()
  assert.deepEqual(calls,[])
  await page.getByLabel('Ano',{exact:true}).selectOption('2025')
  await page.getByRole('button',{name:'Consultar',exact:true}).click()
  await page.getByText('Consulta indisponível').waitFor()
  await page.getByText('Sem registro no índice').waitFor()
  await page.getByText('Cópia de contingência · 01/12/2026').waitFor()
  assert.equal(calls.length,3)
  for(const [path,params] of calls){
    assert.equal(path,'/api/records')
    assert.deepEqual(params,{kind:params.kind,owner:'123',from:'2025-01-01',to:'2025-12-31'})
  }
  await page.getByRole('button',{name:'Tentar novamente'}).click()
  await page.locator('.activity-count strong').filter({hasText:/^1$/}).waitFor()
  assert.equal(calls.length,4)
  assert.equal(calls.at(-1)[1].kind,'proposal')
  await page.evaluate(()=>document.fonts.ready)
  await mkdir('.tools/perfil',{recursive:true})
  for(const theme of ['light','dark']){
    if(await page.locator('html').getAttribute('data-theme')!==theme)await page.locator('#theme').click()
    for(const width of [390,768,1024,1440,1920]){
      await page.setViewportSize({width,height:width===390?844:960})
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
      await page.screenshot({path:'.tools/perfil/'+theme+'-'+width+'.png',fullPage:true})
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
        document.querySelector('.tabs').scrollWidth<=document.querySelector('.tabs').clientWidth))
      assert.deepEqual((await page.evaluate(inspectText)).failures,[])
    }
  }
  await page.locator('.profile-activity a[href*="/expense"]').click()
  await page.getByText(/Filtro por data do documento/).waitFor()
  assert.equal(calls.length,5)
  assert.equal(calls.at(-1)[1].kind,'expense')
  const csv=new URL(await page.getByText('CSV',{exact:true}).getAttribute('href'),page.url())
  assert.deepEqual(Object.fromEntries(csv.searchParams),{owner:'123',kind:'expense',format:'csv',from:'2025-01-01',to:'2025-12-31'})
  assert.equal(await page.getByRole('link',{name:'Visão geral'}).getAttribute('href'),'#politician/123/geral?from=2025-01-01&to=2025-12-31')
  assert.deepEqual(errors,[])
})
