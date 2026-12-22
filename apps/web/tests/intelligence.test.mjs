import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {preview} from 'vite'
import {chromium} from '@playwright/test'
import {inspectText} from '../../../tests/text-contrast.mjs'

test('modos, identidade, fontes, acervo, grafo, revisão, comparação e coleção',async t=>{
  const server=await preview({root:fileURLToPath(new URL('..',import.meta.url)),preview:{host:'127.0.0.1',port:0},logLevel:'silent'})
  t.after(()=>server.close())
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined})
  t.after(()=>browser.close())
  const page=await browser.newPage({reducedMotion:'reduce'})
  page.setDefaultTimeout(5500)
  const errors=[],requests=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  const proof={source_url:'https://dadosabertos.camara.leg.br/api/v2/deputados/123',api_url:'https://dadosabertos.camara.leg.br/api/v2/deputados/123',sha256:'a'.repeat(64),field:'/dados/0',collector_version:'teste',verified_at:'2026-01-01',collected_at:'2026-01-01'}
  const people=['123','456'].map((id,i)=>({...proof,id,title:'Ana Silva',kind:'politician',data:{party:'ABC',legislature:57,uf:i?'SP':'DF'}}))
  const rows=['proposal','expense','ballot'].map((kind,i)=>({...proof,kind,id:String(10+i),date:'2025-10-07',owner:'123',title:['Projeto de educação','Transporte','Votação de urgência'][i],data:i===2?{voteId:'110'}:{},financial_status:i===1?'pending':null}))
  await page.route('**/api/**',route=>{
    const u=new URL(route.request().url())
    requests.push(u)
    const kind=u.searchParams.get('kind')
    const items=kind==='politician'?people:rows.filter(r=>!kind||r.kind===kind)
    const person=people.find(p=>u.pathname.endsWith('/politician/'+p.id))
    return route.fulfill({json:person||{total:items.length,items,page:1}})
  })
  const base=server.resolvedUrls.local[0]
  await page.goto(base)
  await page.getByLabel('Modo de navegação').selectOption('Investigador')
  assert.equal(requests.length,0)
  await page.locator('#home-query').fill('Quais documentos públicos mencionam Ana Silva em 2025?')
  await page.locator('#home-query').press('Enter')
  await page.getByText(/2 registros no diretório/).waitFor()
  assert.equal(await page.locator('.intel-list article').count(),2)
  await page.getByText('Abrir Acervo').first().click()
  await page.getByText('Projeto de educação',{exact:true}).waitFor()
  assert.equal(requests.at(-1).searchParams.get('owner'),'123')
  assert.equal(requests.at(-1).searchParams.get('from'),'2025-01-01')
  await page.locator('.intel-list article').first().getByText('Salvar na aba').click()
  await page.getByText('Linha do tempo',{exact:true}).click()
  await page.locator('.timeline-event').first().waitFor()
  await mkdir('.tools/intelligence',{recursive:true})
  for(const theme of ['dark','light']){
    if(await page.locator('html').getAttribute('data-theme')!==theme)await page.locator('#theme').click()
    await page.locator('.timeline-event').first().waitFor()
    await page.evaluate(()=>document.fonts.ready)
    for(const width of [390,768,1024,1440,1920]){
      await page.setViewportSize({width,height:920})
      await page.screenshot({path:'.tools/intelligence/'+theme+'-'+width+'.png',fullPage:true})
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      assert.deepEqual((await page.evaluate(inspectText)).failures,[])
    }
  }
  await page.getByText('Conexões',{exact:true}).click()
  await page.locator('.intel-graph canvas').first().waitFor()
  await page.getByText('Ver evidência').first().click()
  await page.getByRole('dialog').waitFor()
  await page.keyboard.press('Escape')
  await page.getByText('Conferência',{exact:true}).click()
  await page.getByText(/Registro que merece conferência/).waitFor()
  await page.goto(base+'#workspace')
  await page.getByLabel('Anotação privada').fill('<script>privado</script>')
  const event=page.waitForEvent('download')
  await page.getByText('Exportar coleção').click()
  const result=await event
  const content=await (await import('node:fs/promises')).readFile(await result.path(),'utf8')
  assert.ok(!content.includes('privado'))
  await page.goto(base+'#comparar?a=123&b=456&year=2025')
  await page.getByText('Exportar comparação').waitFor()
  assert.equal(await page.locator('.compare-line').count(),6)
  await page.getByLabel('Modo de navegação').selectOption('Desenvolvedor')
  await page.getByText('API e metadados').click()
  await page.getByRole('heading',{name:'API e evidências'}).waitFor()
  assert.ok(!requests.some(u=>u.href.includes('privado')))
  assert.deepEqual(errors,[])
})
