import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdir,readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {preview} from 'vite'
import {chromium} from '@playwright/test'
import {inspectText} from '../../../tests/text-contrast.mjs'

test('Conexões separa os assuntos, mantém os registros legíveis e permite conferir cada fonte',async t=>{
  const server=await preview({root:fileURLToPath(new URL('..',import.meta.url)),preview:{host:'127.0.0.1',port:0},logLevel:'silent'})
  t.after(()=>server.close())
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined})
  t.after(()=>browser.close())
  const page=await browser.newPage({reducedMotion:'reduce'})
  page.setDefaultTimeout(6000)
  const errors=[],calls=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text())})
  const record={owner:'123',id:'1',date:'2025-11-04',source_url:'https://dadosabertos.camara.leg.br/api/v2/deputados/123',
    field:'/dados/0',sha256:'a'.repeat(64),collected_at:'2025-12-02',verified_at:'2025-12-02',collector_version:'teste'}
  const supplier='ASSOCIAÇÃO DE TRANSPORTE E SERVIÇOS DE NOME COMPRIDO PARA TESTE DE LEITURA'
  const expenses=Array.from({length:25},(_,i)=>({...record,kind:'expense',id:String(i+1),title:'Transporte',
    financial_status:i===1?'pending':'verified',amount:i===1?'999.99':'42.18',
    data:{category:'TRANSPORTE',supplier:i===2?'NÃO EXIBIR':supplier,cnpj:i===2?'123':'12345678000199'}}))
  expenses[24].owner='789'
  let failed=false
  await page.route('**/api/**',route=>{
    const u=new URL(route.request().url())
    if(u.pathname.endsWith('/politician/123'))return route.fulfill({json:{...record,id:'123',kind:'politician',
      title:'Maria de Souza',data:{uf:'PE',party:'ABC'}}})
    const kind=u.searchParams.get('kind')
    calls.push(u)
    if(kind==='proposal'&&u.searchParams.get('q')==='falha'&&!failed){
      failed=true
      return route.fulfill({json:{invalid:true}})
    }
    const items=kind==='expense'?expenses:kind==='ballot'?[{...record,kind,title:'Sim',data:{vote:'Sim',voteId:'1234567-9'},
      voting:{object:'Requerimento de urgência',proposalLabel:'PL 1/2025'}}]:
      [{...record,kind,title:'PL 2/2025',data:{summary:'Acesso à biblioteca. '.repeat(40)+'Fim da ementa.'}}]
    if(u.searchParams.get('q')==='vazio'||u.searchParams.get('q')==='sovotos'&&kind!=='ballot')return route.fulfill({json:{total:0,items:[],page:1}})
    return route.fulfill({json:{total:kind==='expense'?31:items.length,items,page:1}})
  })
  const base=server.resolvedUrls.local[0]+'#politician/123/grafo'
  await page.goto(base+'?from=2025-01-01&to=2025-12-31')
  const results=page.locator('.connection-results')
  const cards=page.locator('.connection-branch button')
  const first=results.locator('summary').first()
  await first.waitFor()
  await page.evaluate(()=>document.fonts.ready)
  assert.equal(await cards.count(),3)
  assert.equal(await page.locator('.connection-record').count(),5)
  assert.equal(await results.getByText('Valor em conferência').count(),1)
  assert.doesNotMatch(await results.innerText(),/999,99|NÃO EXIBIR/)
  assert.equal(await page.locator('.connection-tree').getByText('31 registros').count(),1)
  assert.equal(await results.getByText(/1 registro sem referência/).count(),1)
  assert.equal(await first.locator('strong').innerText(),supplier)
  assert.equal(calls.length,3)
  assert.equal(calls.find(u=>u.searchParams.get('kind')==='ballot').searchParams.get('includeVoting'),'1')
  assert.ok(calls.every(u=>u.searchParams.get('from')==='2025-01-01'&&u.searchParams.get('owner')==='123'))
  await mkdir('.tools/connections/test',{recursive:true})
  for(const theme of ['light','dark']){
    if(await page.locator('html').getAttribute('data-theme')!==theme)await page.locator('#theme').click()
    for(const width of [320,390,768,1024,1440,1920]){
      await page.setViewportSize({width,height:960})
      await page.evaluate(()=>window.scrollTo(0,0))
      await page.waitForTimeout(170)
      const metrics=await page.evaluate(inspectText)
      assert.deepEqual(metrics.failures,[],theme+' '+width+' '+JSON.stringify(metrics.failures))
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
        [...document.querySelectorAll('.connection-branch button,.connection-record strong')].every(n=>n.scrollWidth<=n.clientWidth+1)))
      assert.ok(await cards.evaluateAll(buttons=>buttons.every(b=>b.offsetHeight>=44&&getComputedStyle(b).fontSize.replace('px','')>=17)))
      await page.screenshot({path:'.tools/connections/test/'+theme+'-'+width+'.png',fullPage:true})
    }
  }
  assert.equal(calls.length,3)
  await first.press('Enter')
  const source=results.getByRole('button',{name:'Ver fonte original'}).first()
  await source.click()
  await page.getByRole('dialog').waitFor()
  await page.keyboard.press('Escape')
  assert.ok(await source.evaluate(e=>e===document.activeElement))
  await page.locator('#theme').click()
  assert.equal(await results.locator('.connection-record[open]').count(),1)
  for(let i=0;i<4;i++)await results.getByRole('button',{name:/Mostrar mais/}).click()
  assert.equal(await page.locator('.connection-record').count(),24)
  assert.match(await page.getByText('Próxima página').getAttribute('href'),/from=2025-01-01.*kind=expense&page=2/)
  await page.getByText('Salvar, comparar ou exportar').click()
  const event=page.waitForEvent('download')
  await page.getByText('Exportar grafo JSON').click()
  const edges=JSON.parse(await readFile(await (await event).path(),'utf8'))
  assert.equal(edges.length,24)
  assert.equal(edges[0].target,supplier)
  assert.equal(edges[1].document,'2')
  assert.equal(edges[0].source,record.source_url)
  await page.setViewportSize({width:390,height:850})
  await cards.nth(1).press('Enter')
  assert.equal(await cards.nth(1).getAttribute('aria-pressed'),'true')
  assert.match(await results.innerText(),/Requerimento de urgência/)
  assert.match(await results.innerText(),/Voto · Sim/)
  assert.doesNotMatch(await results.innerText(),/1234567-9/)
  assert.equal(await page.evaluate(()=>document.activeElement.id),'connection-heading')
  await results.getByText('Voltar aos assuntos').click()
  assert.ok(await cards.nth(1).evaluate(e=>e===document.activeElement))
  await cards.nth(2).click()
  assert.match(await results.innerText(),/Projeto de lei · PL 2\/2025/)
  await first.click()
  assert.match(await results.innerText(),/Fim da ementa/)
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await page.getByText('Filtrar por palavra ou data').click()
  await page.getByLabel('Buscar palavra').fill('falha')
  await page.getByRole('button',{name:'Aplicar filtros'}).click()
  await results.getByText('Tentar novamente').click()
  await first.waitFor()
  assert.equal(calls.at(-1).searchParams.get('q'),'falha')
  await page.goto(base+'?q=sovotos')
  await results.getByText('Voto · Sim').waitFor()
  assert.equal(await cards.nth(1).getAttribute('aria-pressed'),'true')
  await page.goto(base+'?q=vazio')
  await results.getByText(/Nenhum registro com fonte/).waitFor()
  assert.equal(await results.getByText('Exportar grafo JSON').count(),0)
  assert.deepEqual(errors,[])
})
