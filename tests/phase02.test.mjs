import {inspectText} from './text-contrast.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {chromium} from '@playwright/test'

const base = process.env.OBSERVABR_TEST_URL
const output = process.env.PHASE02_OUTPUT || '.tools/phase02/after'
const widths = [390, 768, 1024, 1440, 1920]
const routes = [
  ['home', 'panorama'],
  ['diretorio', 'registros/politician'],
  ['perfil', 'politician/204379']
]

async function openRoute(page, hash) {
  const target = new URL('#' + hash, base).href
  const previous = page.url() !== target ? await page.locator('main h1').first().elementHandle({timeout: 250}).catch(() => null) : null
  await page.goto(target)
  if (previous) await previous.waitForElementState('hidden')
  await page.waitForFunction(() => {
    const main = document.querySelector('main[aria-busy=false]')
    return main?.querySelector('h1') && !main.innerText.includes('Carregando consulta…')
  })
  await page.evaluate(() => document.fonts.ready)
}

test('Fase 02 · temas, resoluções, contraste de texto, capturas e teclado', {skip: !base, timeout: 240000}, async t => {
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(new URL(base).hostname))
  await mkdir(output, {recursive: true})
  const browser = await chromium.launch({executablePath: process.env.CHROME_BIN || undefined})
  t.after(() => browser.close())
  const context = await browser.newContext({deviceScaleFactor: 1, reducedMotion: 'reduce', viewport: {width: 1440, height: 960}})
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text())
  })
  const results = []
  const signatures = {}
  await openRoute(page, 'panorama')
  for (const theme of ['dark', 'light']) {
    if (await page.locator('html').getAttribute('data-theme') !== theme) await page.locator('#theme').click()
    assert.equal(await page.locator('html').getAttribute('data-theme'), theme)
    for (const width of widths) {
      const height = width === 390 ? 844 : 960
      await page.setViewportSize({width, height})
      for (const [name, hash] of routes) {
        // Pace the real API matrix within the application's public request budget.
        await page.waitForTimeout(2200)
        await openRoute(page, hash)
        if (name === 'home') {
          const load=page.getByRole('button',{name:'Carregar indicadores e mapa'})
          if(await load.isVisible())await load.click()
          await page.locator('.maplibregl-canvas').waitFor().catch(async error=>{
            await page.screenshot({path:join(output,'map-failure.png'),fullPage:true})
            console.error(JSON.stringify({theme,width,errors,content:await page.locator('main').innerText()}))
            throw error
          })
          await page.waitForTimeout(600)
        }
        const screenshot = name + '-' + width + '-' + theme + '.png'
        const shot = await page.screenshot({path: join(output, screenshot), animations: 'disabled', fullPage: true})
        signatures[screenshot] = createHash('sha256').update(shot).digest('hex')
        results.push({theme, width, name, screenshot, heading: await page.locator('main h1').first().innerText(),
          overflow: await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
          contrast: await page.evaluate(inspectText)})
      }
    }
  }
  const report = {generated: new Date().toISOString(), chrome: browser.version(), results, errors}
  await writeFile(join(output, 'matrix.json'), JSON.stringify(report, null, 2))
  await writeFile(join(output, 'signatures.json'), JSON.stringify(signatures, null, 2))
  if (process.env.PHASE02_APPROVED_SIGNATURES) {
    const approved = JSON.parse(await readFile(process.env.PHASE02_APPROVED_SIGNATURES, 'utf8'))
    assert.deepEqual(signatures, approved, 'Diferença na captura aprovada; inspecione os arquivos antes de atualizar as referências.')
  }
  assert.deepEqual(results.filter(r => r.overflow > 0).map(r => r.screenshot), [], 'Overflow horizontal')
  const contrastIssues = results.flatMap(r => r.contrast.failures.map(f => r.screenshot + ' ' + f.text + ' ' + f.ratio))
  assert.deepEqual([...new Set(contrastIssues)].slice(0, 12), [], 'Contraste abaixo do limiar WCAG')
  assert.ok(results.every(r => r.contrast.tested > 8 && !/indisponível|não encontrada/i.test(r.heading)))
  assert.deepEqual([...new Set(errors)], [], 'Erros de execução no navegador')

  await openRoute(page, 'panorama')
  const load=page.getByRole('button',{name:'Carregar indicadores e mapa'})
  if(await load.isVisible())await load.click()
  const summary = await (await context.request.get(new URL('/api/summary', base).href)).json()
  const geo = await (await context.request.get(new URL('/geo/uf.geojson', base).href)).json()
  assert.equal(new Set(geo.features.map(f => f.properties.codarea)).size, 27)
  const canvas = page.locator('.maplibregl-canvas')
  await canvas.scrollIntoViewIfNeeded()
  const mapBox = await canvas.boundingBox()
  const popup = page.locator('.maplibregl-popup-content')
  let selected
  for (const y of [.43, .37, .48, .54]) {
    await page.mouse.move(mapBox.x + mapBox.width * .5, mapBox.y + mapBox.height * y)
    if (await popup.waitFor({state: 'visible', timeout: 700}).then(() => true).catch(() => false)) {
      selected = await popup.locator('strong').innerText()
      const count = summary.states.find(state => state.uf === selected)?.count
      assert.ok(Number.isInteger(count))
      assert.match(await popup.innerText(), new RegExp('\\b' + count + '\\b'))
      await page.mouse.down()
      await page.mouse.up()
      break
    }
  }
  assert.ok(selected, 'O mapa deve renderizar polígonos que respondem ao ponteiro')
  await page.waitForURL(url => new URLSearchParams(url.hash.split('?')[1]).get('uf') === selected)

  await openRoute(page, 'registros/politician')
  await page.getByLabel('Partido', {exact: true}).selectOption('MDB').catch(async error=>{
    console.error(JSON.stringify({url:page.url(),errors,content:await page.locator('main').innerText()}))
    throw error
  })
  await page.getByLabel('Ordenação').selectOption('name-desc')
  const updated = page.waitForResponse(response => {
    const url = new URL(response.url())
    return url.pathname === '/api/records' && url.searchParams.get('party') === 'MDB' && url.searchParams.get('sort') === 'name-desc'
  })
  await page.getByRole('button', {name: 'Aplicar'}).press('Enter')
  const filtered = await (await updated).json()
  assert.ok(filtered.items.length > 1 && filtered.items.every(r => r.data.party === 'MDB'))
  await page.getByRole('link', {name: filtered.items[0].title, exact: true}).first().waitFor()
  assert.match(await page.getByRole('link', {name: 'CSV', exact: true}).getAttribute('href'), /sort=name-desc/)

  await openRoute(page, 'politician/204379')
  const trigger = page.getByRole('button', {name: 'Ver fonte original'}).first()
  await trigger.focus()
  await page.keyboard.press('Enter')
  assert.equal(await page.getByRole('dialog').isVisible(), true)
  await page.keyboard.press('Tab')
  assert.equal(await page.evaluate(() => !!document.activeElement?.closest('dialog')), true)
  await page.keyboard.press('Escape')
  assert.equal(await page.getByRole('dialog').isVisible(), false)
  assert.equal(await trigger.evaluate(el => el === document.activeElement), true)
  await page.reload()
  await page.keyboard.press('Tab')
  assert.match(await page.evaluate(() => document.activeElement?.textContent), /Pular|Saltar/i)
  await page.keyboard.press('Enter')
  assert.equal(await page.evaluate(() => document.activeElement?.tagName), 'MAIN')
  await page.keyboard.press('/')
  assert.equal(await page.evaluate(() => document.activeElement?.type), 'search')
  await page.getByRole('link', {name: 'Design system', exact: true}).press('Enter')
  await page.getByRole('heading', {name: 'Design system', exact: true}).waitFor()
  await page.getByRole('button', {name: 'Testar feedback'}).press('Enter')
  await page.getByRole('status').filter({hasText: 'Ação recebida'}).waitFor()
})
