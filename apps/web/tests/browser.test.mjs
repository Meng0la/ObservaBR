import {test} from 'node:test'
import assert from 'node:assert/strict'
import {chromium} from '@playwright/test'
import {preview} from 'vite'
import {fileURLToPath} from 'node:url'
import {mkdir} from 'node:fs/promises'
import {join} from 'node:path'

test('piloto eleitoral filtra candidaturas e separa resultado do vínculo parlamentar',async t=>{
  const server=await preview({root:fileURLToPath(new URL('..',import.meta.url)),preview:{host:'127.0.0.1',port:0},logLevel:'silent'})
  t.after(()=>server.close())
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN || undefined})
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'})
  const errors=[]
  const requests=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text())})
  await page.route('**/api/**',route=>{
    requests.push(new URL(route.request().url()).pathname)
    return route.abort()
  })
  const base=server.resolvedUrls.local[0]
  await page.goto(base+'#candidatos')
  await page.getByRole('heading',{name:'216 candidaturas',exact:true}).waitFor()
  const list=page.getByRole('list',{name:'Candidaturas no recorte'})
  assert.equal(await list.getByRole('listitem').count(),20)
  await page.getByRole('link',{name:'Próxima',exact:true}).click()
  await page.getByText('Página 2 de 11').waitFor()
  await page.getByLabel('Nome ou número').fill('Érika Kokay')
  await page.getByRole('button',{name:'Filtrar'}).click()
  await page.getByRole('heading',{name:'1 candidatura',exact:true}).waitFor()
  await list.getByRole('link',{name:'ERIKA KOKAY',exact:true}).click()
  await page.getByRole('heading',{name:'ERIKA KOKAY',exact:true}).waitFor()
  await page.getByRole('heading',{name:'2018',exact:true}).waitFor()
  assert.equal(await page.getByRole('link',{name:'Votos nominais',exact:true}).getAttribute('href'),'#politician/160575/ballot')
  await page.getByText('Fontes e identificação do registro de 2022',{exact:true}).click()
  await page.getByText(/SHA-256 da entrada CSV/).first().waitFor()
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  const screenshots=process.env.OBSERVABR_CANDIDATE_SCREENSHOTS
  if(screenshots){
    await mkdir(screenshots,{recursive:true})
    await page.screenshot({path:join(screenshots,'candidatura-mobile-escuro.png'),fullPage:true,animations:'disabled'})
    await page.setViewportSize({width:1440,height:960})
    if(await page.locator('html').getAttribute('data-theme')!=='light')await page.locator('#theme').click()
    await page.getByRole('heading',{name:'ERIKA KOKAY',exact:true}).waitFor()
    await page.screenshot({path:join(screenshots,'candidatura-desktop-claro.png'),fullPage:true,animations:'disabled'})
  }
  await page.goto(base+'#candidatos/70001615669')
  await page.getByRole('link',{name:'Entenda a recontagem documentada pela Câmara'}).waitFor()
  await page.getByText('Suplente',{exact:true}).waitFor()
  assert.deepEqual(requests,[])
  assert.deepEqual(errors,[])
})

// Fixture exclusiva deste teste. Nenhum registro é gravado na aplicação.
const fixture = {kind:'politician',id:'teste',title:'Parlamentar de teste',owner:null,
  date:null,amount:null,data:{uf:'DF',party:'TESTE'},api_url:'https://dadosabertos.camara.leg.br',
  source_url:'https://dadosabertos.camara.leg.br',field:'/dados/0',collector_version:'teste',sha256:'a'.repeat(64)}

test('panorama, perfil, fonte original, consulta, Quem somos e navegação móvel',async t=>{
  const server=await preview({root:fileURLToPath(new URL('..',import.meta.url)),preview:{host:'127.0.0.1',port:0},logLevel:'silent'})
  t.after(()=>server.close())
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN || undefined})
  t.after(()=>browser.close())
  const page=await browser.newPage()
  const errors=[]
  const apiRequests=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text())})
  await page.route('**/api/**',async route=>{
    const url=new URL(route.request().url())
    apiRequests.push(url.pathname)
    let data
    if(url.pathname==='/api/summary')data={counts:{politician:1,expense:0,proposal:0,vote:0,ballot:0},states:[{uf:'DF',count:1}],jobs:[],lastVerified:null}
    else if(url.pathname==='/api/records/politician/teste')data=fixture
    else if(url.pathname==='/api/records')data=url.searchParams.get('kind')==='vote'?{items:[],total:0}:{items:[fixture],total:1}
    else return route.abort()
    return route.fulfill({json:data})
  })
  await page.goto(server.resolvedUrls.local[0])
  await page.getByRole('heading',{name:'O que você quer saber sobre quem representa você?',exact:true}).waitFor()
  await page.locator('main').getByRole('link',{name:'Quem somos',exact:true}).waitFor()
  await page.getByRole('complementary',{name:'Atualização dos dados'}).getByText('Dados atualizados em lotes.',{exact:true}).waitFor()
  const hasMapStyles=()=>page.evaluate(()=>Array.from(document.styleSheets)
    .some(sheet=>Array.from(sheet.cssRules).some(rule=>rule.selectorText==='.maplibregl-map')))
  assert.equal(await hasMapStyles(),false)
  assert.deepEqual(apiRequests,[])
  await page.getByRole('button',{name:'Carregar indicadores e mapa'}).click()
  await page.locator('.maplibregl-canvas').waitFor()
  assert.equal(await hasMapStyles(),true)
  assert.ok(page.workers().some(worker=>worker.url().includes('maplibre-gl-worker')))
  assert.deepEqual(apiRequests,['/api/summary'])
  await page.waitForTimeout(1500)
  assert.equal(await page.getByText('Mapa indisponível.',{exact:false}).count(),0)
  await page.getByLabel('Consultar representantes por UF').selectOption('DF')
  await page.getByRole('link',{name:fixture.title,exact:true}).click()
  await page.getByRole('heading',{name:fixture.title,exact:true}).waitFor()
  await page.getByRole('button',{name:'Ver fonte original'}).click()
  assert.equal(await page.getByRole('dialog').isVisible(),true)
  await page.getByRole('button',{name:'Fechar'}).click()
  await page.setViewportSize({width:375,height:800})
  await page.getByLabel('Pesquisa global',{exact:true}).fill('Parlamentar')
  await page.getByLabel('Pesquisa global',{exact:true}).press('Enter')
  await page.getByRole('heading',{name:'Pesquisa global'}).waitFor()
  await page.getByRole('link',{name:fixture.title,exact:true}).waitFor()
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  await page.locator('footer').getByRole('link',{name:'Quem somos',exact:true}).click()
  await page.getByRole('heading',{name:'Quem somos',exact:true}).waitFor()
  await page.locator('main').getByText('Por que criei o ObservaBR',{exact:true}).waitFor()
  await page.locator('main').getByRole('link',{name:'Solicitar uma correção',exact:true}).waitFor()
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  assert.deepEqual(errors,[])
})

test('painel abre os registros do mesmo recorte e permite nova tentativa após 503',async t=>{
  const server=await preview({root:fileURLToPath(new URL('..',import.meta.url)),preview:{host:'127.0.0.1',port:0},logLevel:'silent'})
  t.after(()=>server.close())
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN || undefined})
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'})
  const category='PASSAGENS & TRANSPORTES'
  const expense={...fixture,kind:'expense',id:'expense-test',owner:'10',title:'Comprovante de teste',
    date:'2025-12-30',amount:'50.00',data:{year:2026,month:1,category}}
  let fail=false
  let stale=false
  let lastQuery
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.route('**/api/**',route=>{
    const url=new URL(route.request().url())
    if(url.pathname==='/api/expenses/dashboard'){
      if(fail)return route.fulfill({status:503,json:{error:'Solicitação indisponível'}})
      return route.fulfill({json:{total:'50',records:26,pending:1,categories:[category],
        ...(stale?{dashboardSnapshotAt:'2026-02-06T00:00:00Z'}:{}),
        lastCollected:'2026-02-03T00:00:00Z',lastVerified:'2026-02-05T00:00:00Z',
        breakdown:[{category,total:'50',pending:1}],months:[{month:'1',total:'50',pending:1}],
        ranking:[{owner:'10',name:'Deputado de teste',total:'50',pending:1}]}})
    }
    if(url.pathname==='/api/records'){
      lastQuery=url.searchParams
      return route.fulfill({json:{items:[expense],total:26}})
    }
    return route.abort()
  })
  const base=server.resolvedUrls.local[0]
  const dashboard=base+'#despesas?'+new URLSearchParams({year:'2026',category})
  await page.goto(dashboard)
  const results=page.getByRole('region',{name:'Resultados de despesas'})
  await results.getByText('Competências com registros: 01/2026',{exact:true}).waitFor()
  assert.equal(await results.evaluate(section=>Array.from(section.childNodes)
    .some(node=>node.nodeType===Node.TEXT_NODE&&node.textContent.trim()==='null')),false)
  assert.match(await results.getByRole('status').innerText(),/Resultados de 2026/)
  fail=true
  await page.reload()
  await page.getByRole('button',{name:'Tentar calcular novamente'}).waitFor()
  assert.equal(new URLSearchParams((await page.getByRole('link',{name:'Consultar registros e comprovantes de 2026'}).getAttribute('href')).split('?')[1]).get('category'),category)
  fail=false
  stale=true
  await page.getByRole('button',{name:'Tentar calcular novamente'}).click()
  await page.getByText('Competências com registros: 01/2026',{exact:true}).waitFor()
  await page.getByText(/A atualização está temporariamente indisponível\. Totais calculados em/).waitFor()
  await page.getByText(/Coleta mais recente no recorte: 03\/02\/2026 · Última verificação no recorte: 05\/02\/2026/).waitFor()
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  const screenshots=process.env.OBSERVABR_EXPENSE_SCREENSHOTS
  if(screenshots){
    await mkdir(screenshots,{recursive:true})
    await page.screenshot({path:join(screenshots,'despesas-mobile-escuro.png'),fullPage:true,animations:'disabled'})
    await page.setViewportSize({width:1440,height:960})
    if(await page.locator('html').getAttribute('data-theme')!=='light')await page.locator('#theme').click()
    await page.getByText('Competências com registros: 01/2026',{exact:true}).waitFor()
    await page.screenshot({path:join(screenshots,'despesas-desktop-claro.png'),fullPage:true,animations:'disabled'})
  }
  const linkFor=label=>page.getByRole('link',{name:new RegExp('^Ver registros de '+label)})
  const scope=async label=>new URLSearchParams((await linkFor(label).getAttribute('href')).split('?')[1])
  assert.equal((await scope('Passagens & transportes')).get('category'),category)
  assert.equal((await scope('Deputado de teste')).get('owner'),'10')
  await linkFor('01/2026').click()
  await page.getByRole('link',{name:'Comprovante de teste'}).waitFor()
  assert.equal(lastQuery.get('year'),'2026')
  assert.equal(lastQuery.get('month'),'1')
  assert.equal(lastQuery.get('category'),category)
  const csv=new URL(await page.getByRole('link',{name:'CSV',exact:true}).getAttribute('href'),base)
  assert.equal(csv.searchParams.get('month'),'1')
  assert.equal(csv.searchParams.get('category'),category)
  await page.getByRole('link',{name:'Próxima'}).click()
  await page.getByRole('link',{name:'Anterior'}).waitFor()
  assert.equal(lastQuery.get('page'),'2')
  assert.equal(lastQuery.get('month'),'1')
  await page.getByRole('button',{name:'Ver fonte original'}).click()
  const official=page.getByRole('dialog').getByRole('link',{name:'Abrir publicação original'})
  assert.equal(new URL(await official.getAttribute('href')).hostname,'dadosabertos.camara.leg.br')
  assert.deepEqual(errors,[])
})

test('perfil distingue o objeto votado, o voto do deputado e o resultado da Câmara',async t=>{
  const server=await preview({root:fileURLToPath(new URL('..',import.meta.url)),preview:{host:'127.0.0.1',port:0},logLevel:'silent'})
  t.after(()=>server.close())
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN || undefined})
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'})
  const nominal={...fixture,kind:'ballot',id:'ballot-test',owner:'teste',title:'Sim',date:'2026-02-04',
    data:{voteId:'123-1',vote:'Sim'},voting:{id:'123-1',date:'2026-02-04',body:'Plenário',
      proposalLabel:'PL 123/2026',proposalSummary:'Dispõe sobre o transporte escolar.',
      object:'Requerimento de urgência',result:'Aprovado o requerimento'}}
  const missing={...nominal,id:'ballot-missing',title:'Obstrução',data:{voteId:'123-2',vote:'Obstrução'},voting:null}
  const cited={...nominal,id:'ballot-cited',title:'Não',data:{voteId:'123-3',vote:'Não'},
    voting:{id:'123-3',date:'2026-02-03',object:null,result:'Rejeitada a Emenda de Plenário nº 23. Sim: 146; Não: 315.'}}
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text())})
  await page.route('**/api/**',route=>{
    const url=new URL(route.request().url())
    if(url.pathname==='/api/records/politician/teste')return route.fulfill({json:fixture})
    if(url.pathname==='/api/records'){
      assert.equal(url.searchParams.get('owner'),'teste')
      assert.equal(url.searchParams.get('kind'),'ballot')
      assert.equal(url.searchParams.get('includeVoting'),'1')
      return route.fulfill({json:{items:[nominal,cited,missing],total:3}})
    }
    if(url.pathname==='/api/votes/123-1')return route.fulfill({json:{
      record:{...fixture,kind:'vote',id:'123-1',date:'2026-02-04',title:'Requerimento de urgência',
        data:{object:'Requerimento de urgência',body:'PLEN',description:'Aprovado o requerimento'}},context:null
    }})
    return route.abort()
  })
  await page.goto(server.resolvedUrls.local[0]+'#politician/teste')
  await page.getByRole('link',{name:'Votos nominais',exact:true}).click()
  await page.getByRole('heading',{name:'O que este deputado votou'}).waitFor()
  const list=page.getByRole('list',{name:'Votos do deputado com contexto'})
  const first=list.getByRole('listitem').first()
  await first.getByRole('heading',{name:'PL 123/2026'}).waitFor()
  for(const value of ['Requerimento de urgência','Sim','Aprovado o requerimento','Dispõe sobre o transporte escolar.',
    'A decisão é sobre dar prioridade à tramitação da matéria.'])await first.getByText(value,{exact:true}).waitFor()
  await list.getByText('Objeto não identificado nos dados disponíveis.',{exact:true}).waitFor()
  await list.getByRole('link',{name:'Consultar votação na Câmara'}).waitFor()
  const citedItem=list.getByRole('listitem').nth(1)
  await citedItem.getByText('Objeto citado no resultado oficial',{exact:true}).waitFor()
  await citedItem.getByRole('heading',{name:'Emenda de Plenário nº 23',exact:true}).waitFor()
  await citedItem.getByText('Não',{exact:true}).waitFor()
  await page.getByText('Entenda pauta, requerimento e destaque',{exact:true}).click()
  await page.getByRole('link',{name:'Glossário de termos legislativos'}).waitFor()
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  const screenshots=process.env.OBSERVABR_BALLOT_SCREENSHOTS
  if(screenshots){
    await mkdir(screenshots,{recursive:true})
    await page.screenshot({path:join(screenshots,'votos-mobile-escuro.png'),fullPage:true,animations:'disabled'})
    await page.setViewportSize({width:1440,height:960})
    if(await page.locator('html').getAttribute('data-theme')!=='light')await page.locator('#theme').click()
    await first.getByRole('heading',{name:'PL 123/2026'}).waitFor()
    await page.screenshot({path:join(screenshots,'votos-desktop-claro.png'),fullPage:true,animations:'disabled'})
  }
  await first.getByRole('button',{name:'Ver fonte original'}).click()
  await page.getByRole('dialog').getByRole('link',{name:'Consultar resposta da API'}).waitFor()
  await page.getByRole('button',{name:'Fechar'}).click()
  await first.getByRole('link',{name:'Contexto da votação'}).click()
  await page.waitForURL('**/#registro/vote/123-1/contexto')
  const votingPage=page.locator('main .vote-content')
  await votingPage.getByText('Resultado informado pela Câmara',{exact:true}).waitFor()
  await votingPage.getByText('Aprovado o requerimento',{exact:true}).waitFor()
  assert.deepEqual(errors,[])
})

test('painel em Brasília usa o ano UTC da API e mantém a consulta histórica',async t=>{
  const server=await preview({root:fileURLToPath(new URL('..',import.meta.url)),preview:{host:'127.0.0.1',port:0},logLevel:'silent'})
  t.after(()=>server.close())
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN || undefined})
  t.after(()=>browser.close())
  const page=await browser.newPage({timezoneId:'America/Sao_Paulo'})
  await page.clock.setFixedTime(new Date('2027-01-01T00:01:00Z'))
  const years=[]
  await page.route('**/api/**',route=>{
    years.push(new URL(route.request().url()).searchParams.get('year'))
    return route.fulfill({status:503,json:{error:'Indisponível'}})
  })
  await page.goto(server.resolvedUrls.local[0]+'#despesas')
  const retry=page.getByRole('button',{name:'Tentar calcular novamente'})
  await retry.waitFor()
  const year=page.getByRole('combobox',{name:'Ano de competência'})
  assert.equal(await year.inputValue(),'2027')
  await year.selectOption('2026')
  const response=page.waitForResponse(r=>r.url().includes('year=2026'))
  await page.getByRole('button',{name:'Consultar período'}).click()
  await response
  assert.deepEqual(years,['2027','2026'])
})
