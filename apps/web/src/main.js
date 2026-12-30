import {modeBar} from './modes.js'
import {interpret,prompts,states} from './search.js'
import {congress} from './congress.js'
import {activeFilters,initials,representatives,directoryHeading,partyLabel} from './directory.js'
import {overview,profileYear,profileTab} from './profile-overview.js'
import {expensePeriod,expenseRows,receipt,periodLinks,expenseControls} from './expense-records.js'
import {guide,paths,legislation} from './guidance.js'
import './fonts.css'
import './tokens.css'
import './style.css'
import './observa-eye.js'
import {el, link, button, empty, icon, names, singular, statusLabel, currency, brDate, digits, read, evidence, sourceLink} from './ui.js'
import {ufByCode, origin, drawMap, drawHistory, drawAffiliation} from './visuals.js'

const main = document.querySelector('main')
const search = document.querySelector('#search')
const sources = 'https://dadosabertos.camara.leg.br/swagger/api.html'
const ufs = Object.values(ufByCode).sort()
let routeController
const route = () => (location.hash.slice(1) || 'panorama').split('?')
const navigate = (path, params={}) => {
  const query = new URLSearchParams(Object.entries(params).filter(([,v])=>v!=='' && v!=null)).toString()
  location.hash = path + (query ? '?' + query : '')
}
const expenseListKeys=['year','month','category','owner','archive']
const expenseListHash = recorte => '#registros/expense?'+new URLSearchParams(
  Object.entries(recorte).filter(([,value])=>value!=null&&value!==''))
const categoryLabel = name => name===name.toLocaleUpperCase('pt-BR')
  ?name.toLocaleLowerCase('pt-BR').replace(/^./u,letter=>letter.toLocaleUpperCase('pt-BR')).replace(/\bsigepa\b/gu,'SIGEPA').replace(/\s*,\s*/gu,', ').replace(/\.$/u,'')
  :name
const competence = (year,month) => month?String(month).padStart(2,'0')+'/'+year:String(year)
const sectionTitle = (title, extra) => el('div',{class:'section-title'},el('h2',{},title),extra)
const panel = (title, content, extra) => el('section',{class:'panel'},sectionTitle(title,extra),content)
const intro = (title, subtitle, meta) => el('header',{class:'intro'},el('div',{},el('h1',{},title),el('p',{},subtitle)),meta)
const replicaNotice = at => el('p',{class:'notice',role:'status'},'Modo de contingência: cópia do índice de '+new Date(at).toLocaleString('pt-BR')+'. Atualizações mais recentes podem não aparecer.')
const detail = (row) => button('Ver fonte original',()=>evidence(row),'source-button')
function portrait(person,profile=false) {
  return el('img',{class:profile?'avatar profile-avatar':'avatar',src:person.data.photo,
    alt:profile?'Fotografia institucional de '+person.title:'',width:profile?72:36,height:profile?92:44,
    loading:'lazy',referrerpolicy:'no-referrer',onerror:event=>{
      event.currentTarget.replaceWith(initials(person))
    }})
}
const fieldNames = {uf:'UF',party:'Partido',category:'Categoria',supplier:'Fornecedor',vote:'Voto registrado',
  voteId:'Identificador da votação',year:'Ano',month:'Mês',body:'Órgão legislativo',number:'Número',type:'Tipo',gross:'Valor bruto',withheld:'Glosa',cnpj:'CNPJ',
  summary:'Ementa',object:'Objeto votado',description:'Descrição oficial',result:'Aprovação (código da fonte)',registered:'Registro do voto',deputy:'Nome parlamentar',proposalId:'Identificador da proposição'}
const navItems=[
  ['panorama','overview','Início'],['registros/politician','politician','Representantes'],
  ['despesas','expense','Dinheiro público'],['leis','proposal','Leis e votações'],
  ['candidatos','politician','Eleições'],['entenda','globe','Entenda o Brasil']
]
const nav=document.querySelector('#nav')
nav.append(...navItems.map(([path,symbol,label])=>el('a',{href:'#'+path},icon(symbol),label)))
const theme=document.querySelector('#theme')
theme.append(icon('theme'))
function setTheme(value) {
  document.documentElement.dataset.theme=value
  theme.setAttribute('aria-label', value==='light'?'Ativar tema escuro':'Ativar tema claro')
}
try { setTheme(localStorage.getItem('observabr-theme') || 'dark') } catch {setTheme('dark')}
theme.onclick=()=>{
  const next=document.documentElement.dataset.theme==='light'?'dark':'light'
  setTheme(next)
  try { localStorage.setItem('observabr-theme',next) } catch {}
  if(main.querySelector('.profile-summary,.expense-controls,.connections')&&!main.querySelector('canvas'))return
  render()
}
document.querySelector('#search-icon').append(icon('search'))
let suggestTimer
let suggestionsController
function cancelSuggestions(){
  clearTimeout(suggestTimer)
  suggestionsController?.abort()
  document.querySelector('#suggestions').replaceChildren()
}
function bindSearch(form){
  const input=form.elements.q
  form.onsubmit=e=>{
    e.preventDefault()
    cancelSuggestions()
    navigate(...interpret(input.value))
  }
  input.oninput=()=>{
    cancelSuggestions()
    const term=input.value.trim()
    const list=document.querySelector('#suggestions')
    const options=prompts(term)
    const show=values=>list.replaceChildren(...[...new Set(values)].slice(0,8).map(value=>el('option',{value})))
    show(options)
    const [path,params]=interpret(term)
    if(term.length<3||path!=='pesquisa'||!params.q)return
    suggestionsController=new AbortController()
    const signal=suggestionsController.signal
    suggestTimer=setTimeout(async()=>{
      try {
        const query=new URLSearchParams(params)
        const result=await read('/api/records?'+query,signal)
        if(!signal.aborted)show([...options,...result.items.map(r=>r.title).filter(title=>title.length<=120)])
      } catch { /* Local prompts remain usable offline. */ }
    },350)
  }
}
bindSearch(search)
document.addEventListener('keydown',e=>{
  if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!['INPUT','SELECT','TEXTAREA'].includes(document.activeElement.tagName)){
    e.preventDefault();search.q.focus()
  }
})
document.querySelector('.skip').onclick=e=>{e.preventDefault();main.focus()}
function recordsTable(rows) {
  if(!rows.length) return empty('Nenhum registro indexado para esta consulta. A cobertura pode estar parcial ou com coleta pendente.')
  const people=rows.every(r=>r.kind==='politician')
  const financial=rows.every(r=>r.kind==='expense')
  if(financial)return expenseRows(rows,detail,competence)
  const body=el('tbody')
  rows.forEach(r=>{
    const href=r.kind==='politician'?'#politician/'+encodeURIComponent(r.id):'#registro/'+r.kind+'/'+encodeURIComponent(r.id)
    const name=el('div',{class:people?'person-cell':null})
    if(people&&r.data?.photo) name.append(portrait(r))
    name.append(el('div',{},link(r.title,href),el('small',{},people?'Câmara dos Deputados · ID '+r.id:singular[r.kind])))
    const row=el('tr',{},el('td',{},name))
    if(people) row.append(el('td',{},partyLabel(r.data)),el('td',{class:'mono'},r.data?.uf||'—'))
    else row.append(el('td',{class:'mono numeric'},brDate(r.date)))
    row.append(el('td',{},detail(r)))
    body.append(row)
  })
  const labels=people?['Representante','Partido','UF','Fonte']:['Registro','Data do registro','Fonte']
  return el('div',{class:'table-wrap',tabindex:0,'aria-label':'Tabela de registros, com rolagem quando necessária'},
    el('table',{},el('thead',{},el('tr',{},...labels.map(label=>el('th',{scope:'col'},label)))),body))
}

function jobList(rows) {
  if(!rows.length) return empty('Aguardando a primeira coleta.')
  return el('ul',{class:'jobs'},...rows.slice(0,8).map(job=>el('li',{},el('span',{class:'job-icon'},icon('database')),
    el('div',{},el('strong',{},names[job.kind] || job.kind),el('small',{},brDate(job.updated_at))),
    el('span',{class:'badge '+job.status},statusLabel[job.status]||job.status))))
}
async function loadPanoramaOverview(host,signal) {
  const data=await read('/api/summary',signal)
  if(signal.aborted)return
  const states=data?.states||[]
  const choose=uf=>navigate('registros/politician',{uf})
  const select=el('select',{'aria-label':'Consultar representantes por UF',onchange:e=>{if(e.target.value)choose(e.target.value)}},
    el('option',{value:''},'Selecionar UF'),...ufs.map(uf=>el('option',{value:uf},uf)))
  const mapHost=el('div',{class:'map-canvas',role:'region','aria-label':'Mapa do Brasil. Use a lista de UFs para navegar pelo teclado.'})
  const map=el('section',{class:'map-panel'},sectionTitle('Representação no índice',select),
    el('div',{class:'map-stage'},mapHost),
    el('div',{class:'map-foot'},el('span',{},el('i',{class:'swatch'}),' Com registros'),el('span',{},el('i',{class:'swatch off'}),' Sem registros'),sourceLink('Malha IBGE',origin)))
  const labels={politician:'Representantes indexados',expense:'Despesas indexadas',proposal:'Proposições vinculadas',vote:'Votações coletadas',ballot:'Votos nominais disponíveis'}
  const metrics=el('section',{class:'metrics','aria-label':'Indicadores indexados'},...Object.entries(labels).map(([kind,label])=>
    el('a',{href:'#registros/'+kind,class:'metric'},el('strong',{},data?digits.format((kind==='proposal'?data.counts.proposalLinks:data.counts[kind])??data.counts[kind]??0):'—'),el('span',{},label))))
  const coverage=el('aside',{class:'coverage-copy'},el('p',{class:'eyebrow'},'O alcance dos dados'),el('h2',{},'Cobertura do índice'),
    el('p',{class:'coverage-note'},'A cobertura é parcial e varia por período. Valores financeiros com divergências pendentes ficam fora dos totais.'),
    data.expenseArchive?.status==='ready'&&data.expenseArchive.added>0?
      el('p',{class:'coverage-note'},'O total já inclui '+digits.format(data.expenseArchive.added)+(data.expenseArchive.added===1?' despesa do acervo complementar.':' despesas do acervo complementar.'),' ',link('Ver essas despesas','#registros/expense?archive=1','text-link')):archiveWarning(data),
    link('Consultar fontes e períodos','#fontes','text-link'),
    el('p',{class:'stamp'},data.lastVerified?'Índice verificado em '+brDate(data.lastVerified):'Sem verificação registrada'))
  host.replaceChildren(metrics,el('div',{class:'coverage-layout'},coverage,map))
  drawMap(mapHost,states,choose,signal).catch(()=>{if(!signal.aborted)mapHost.replaceChildren(empty('Mapa indisponível. Consulte pela lista de UFs.'))})
}

function dashboard(signal) {
  const find=el('form',{class:'home-search',role:'search','aria-label':'Busca principal'},
    el('label',{for:'home-query'},'Pesquise por nome, estado, partido ou projeto'),
    el('div',{},el('input',{id:'home-query',name:'q',type:'search',list:'suggestions',placeholder:'Ex. Deputados de São Paulo',maxlength:120}),el('button',{type:'submit'},'Pesquisar')))
  bindSearch(find)
  const state=el('select',{id:'home-state',name:'uf',required:''},
    el('option',{value:''},'Estado ou DF'),
    ...Object.entries(states).sort((a,b)=>a[1].localeCompare(b[1],'pt-BR'))
      .map(([uf,name])=>el('option',{value:uf},name+' · '+uf)))
  const byState=el('form',{class:'state-search',onsubmit:event=>{
    event.preventDefault()
    navigate('registros/politician',{uf:state.value})
  }},congress(),el('label',{for:'home-state'},'Deputados federais por estado'),
    el('div',{},state,el('button',{type:'submit'},'Ver deputados')))
  const copy=el('div',{class:'home-copy'},
    el('p',{class:'eyebrow'},'ObservaBR · Independente e apartidário'),
    el('h1',{},'O que você quer saber sobre quem representa você?'),
    el('p',{},'Veja quem representa você na Câmara, como os deputados votam e quais despesas declaram.'),
    find,el('p',{class:'scope'},'Cobertura parcial da Câmara dos Deputados e piloto eleitoral do TSE para deputado federal no DF em 2022. ',
      link('Fontes e limites','#fontes'),' · ',link('Quem somos','#quem-somos')))
  const hero=el('header',{class:'home-hero'},copy,byState)
  const result=el('div',{id:'panorama-overview'})
  const load=button('Carregar indicadores e mapa',async()=>{
    load.disabled=true
    result.replaceChildren(el('p',{role:'status'},'Carregando indicadores…'))
    try{
      await loadPanoramaOverview(result,signal)
      if(!signal.aborted)load.remove()
    }catch{
      if(signal.aborted)return
      result.replaceChildren(el('p',{role:'status'},'Indicadores indisponíveis. Tente novamente.'))
      load.disabled=false
    }
  })
  load.setAttribute('aria-controls',result.id)
  main.replaceChildren(hero,paths(),guide('pesquisa'),
    panel('Indicadores e mapa',el('div',{},load,result)))
}

function filters(kind,params,path,parties=[],termLabel='Termo') {
  const people=kind==='politician'
  const form=el('form',{class:people?'filters directory-filters':'filters'})
  const select=el('select',{name:'uf'},el('option',{value:''},'Todas'),...ufs.map(uf=>el('option',{value:uf},people?uf+' · '+states[uf]:uf)))
  select.value=params.get('uf')||''
  form.append(el('label',{},people?'Nome do representante':termLabel,el('input',{name:'q',type:'search',maxlength:120,placeholder:people?'Digite um nome ou sobrenome':null,value:params.get('q')||''})),el('label',{},'UF do representante',select))
  if(kind==='politician'&&(parties.length||params.get('party'))) {
    const selected=params.get('party')
    if(selected&&!parties.includes(selected))parties=[selected,...parties]
    const party=el('select',{name:'party','aria-label':'Partido'},el('option',{value:''},'Todos'),...parties.map(value=>el('option',{value},value)))
    party.value=params.get('party')||''
    form.append(el('label',{},'Partido',party))
  }
  if(kind==='expense')expensePeriod(form,params)
  else if(kind!=='politician')form.append(el('label',{},'De',el('input',{name:'from',type:'date',value:params.get('from')||''})),
    el('label',{},'Até',el('input',{name:'to',type:'date',value:params.get('to')||''})))
  const options=kind==='politician'?[['name-asc','Nome A–Z'],['name-desc','Nome Z–A']]:[['date-desc','Mais recentes'],['date-asc','Mais antigos'],['name-asc','Título A–Z']]
  if(kind==='expense')options.push(['amount-desc','Maior valor'],['amount-asc','Menor valor'])
  const order=el('select',{name:'sort','aria-label':'Ordenação'},el('option',{value:''},'Padrão'),...options.map(([value,label])=>el('option',{value},label)))
  order.value=params.get('sort')||''
  form.append(el('label',{},'Ordenação',order),el('button',{type:'submit'},'Aplicar'))
  form.onsubmit=e=>{
    e.preventDefault()
    const values=Object.fromEntries(new FormData(form))
    for(const key of ['voteId','proposalObjectId'])if(params.has(key))values[key]=params.get(key)
    if(kind==='expense')for(const key of ['category','owner'])if(params.has(key))values[key]=params.get(key)
    if(values.from&&values.to&&values.from>values.to){form.elements.to.setCustomValidity('Escolha uma data posterior ao início.');form.reportValidity();form.elements.to.setCustomValidity('');return}
    navigate(path,values)
  }
  return form
}
async function requestCollection(name, box, signal) {
  box.replaceChildren(empty('Enfileirando consulta…'))
  try {
    const r=await fetch('/api/requests',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name}),signal})
    if(!r.ok) throw new Error('Solicitação não aceita.')
    const job=await r.json()
    const show=async()=>{
      try{
        const state=await read('/api/requests/'+encodeURIComponent(job.id),signal)
        box.replaceChildren(el('p',{},'Consulta oficial · '+(statusLabel[state.status]||state.status)), state.status==='done'?button('Recarregar resultados',render):button('Atualizar andamento',show))
      } catch {if(!signal.aborted)box.replaceChildren(empty('Andamento indisponível.'),button('Consultar novamente',show))}
    }
    await show()
  } catch { if(!signal.aborted)box.replaceChildren(empty('Não foi possível solicitar a consulta.'),button('Tentar novamente',()=>requestCollection(name,box,signal))) }
}
function archiveWarning(data){
  if(data.expenseArchive?.status==='loading')return el('p',{class:'coverage-note',role:'status'},
    'O acervo complementar está carregando. Os números são parciais e podem mudar.')
  return data.expenseArchive?.status==='unavailable'?
    el('p',{class:'coverage-note',role:'status'},'Parte das despesas está temporariamente indisponível. Os números incluem apenas os registros que conseguimos consultar.'):null
}
// Poll only in-memory readiness. Recalculate once, after recovery.
function watchArchive(signal,notice){
  const delays=[15000,30000,60000,120000]
  let timer
  signal.addEventListener('abort',()=>clearTimeout(timer),{once:true})
  const retry=()=>{if(!signal.aborted)timer=setTimeout(check,delays.shift())}
  async function check(){
    let status
    try{({status}=await read('/api/expenses/archive-status',signal))}catch{status='unknown'}
    if(signal.aborted)return
    if(status==='ready')return render()
    if(status==='loading'&&delays.length)return retry()
    notice.replaceChildren(status==='loading'?'O acervo ainda está carregando. Os números são parciais. ':
      'Não foi possível confirmar a atualização do acervo. Os números são parciais. ',
      button('Atualizar painel',render))
  }
  retry()
}
async function results(kind, owner, params, path, signal, renderRows=recordsTable) {
  const query=new URLSearchParams()
  for(const key of ['q','uf','party','sort','from','to','page','voteId','topic','proposalObjectId']) if(params.get(key)) query.set(key,params.get(key))
  if(kind) query.set('kind',kind)
  if(kind==='expense')for(const key of expenseListKeys)if(params.get(key))query.set(key,params.get(key))
  if(owner) query.set('owner',owner)
  if(kind==='ballot'&&owner)query.set('includeVoting','1')
  const base='/api/records?'
  let snapshotAt
  const result=await read(base+query,signal,at=>{snapshotAt=at})
  const page=Math.max(1,Number(query.get('page')||1))
  const pager=el('div',{class:'actions'})
  function pageLink(number,label) {
    const next=new URLSearchParams(params)
    next.set('page',number)
    return link(label,'#'+path+'?'+next,'button')
  }
  if(page>1)pager.append(pageLink(page-1,'Anterior'))
  if(page*25<result.total)pager.append(pageLink(page+1,'Próxima'))
  const exportLink=format=>{
    const fields=new URLSearchParams(query);fields.set('format',format)
    return el('a',{href:base+fields,download:'observabr.'+format},format.toUpperCase())
  }
  const exports=el('div',{class:'actions'},'Exportar página',exportLink('csv'),exportLink('json'))
  const directory=path==='registros/politician'
  const box=el('div',{})
  const warning=archiveWarning(result)
  if(warning)box.append(warning)
  if(directory){
    box.className='directory-results'
    box.append(el('div',{class:'section-title'},directoryHeading(result.total,page,result.items.length),exports),
      representatives(result.items,portrait,detail))
    if(page>1&&!result.items.length)box.append(pageLink(1,'Voltar à primeira página'))
    if(pager.childElementCount){
      pager.classList.add('directory-pager')
      pager.prepend(el('span',{class:'stamp'},'Página '+page+(result.items.length?' de '+Math.ceil(result.total/25):'')))
    }
  }else box.append(sectionTitle(digits.format(result.total)+' registros',exports),kind?renderRows(result.items):groupResults(result.items))
  box.append(pager)
  if(snapshotAt)box.prepend(replicaNotice(snapshotAt))
  const term=params.get('q')?.trim()
  if(!owner&&!result.items.length&&term?.length>=3&&term.length<=100&&/^[\p{L}\p{M} '\-]+$/u.test(term)&&(!kind||kind==='politician')){
    const action=el('div',{class:'notice'})
    action.append(button('Solicitar busca de deputado na Câmara',()=>requestCollection(term,action,signal)))
    box.append(action)
  }
  return box
}
function groupResults(items){
  if(!items.length)return recordsTable(items)
  const groups=new Map()
  for(const row of items){
    if(!groups.has(row.kind))groups.set(row.kind,[])
    groups.get(row.kind).push(row)
  }
  return el('div',{class:'result-groups'},el('p',{class:'stamp'},'Categorias nesta página'),
    ...Array.from(groups,([kind,rows])=>el('section',{},el('h2',{},names[kind]),recordsTable(rows))))
}
async function listings(path,kind,params,signal) {
  const title=names[kind]||'Pesquisa global'
  const box=el('section',{class:'panel'},empty('Consultando o índice…'))
  const summary=kind==='politician'?await read('/api/summary',signal):null
  if(signal.aborted)return
  const description=kind==='politician'?'Consulte deputados federais, confira a fonte ou veja as despesas e os votos de cada representante.':
    params.has('voteId')?'Votos individuais publicados para a votação '+params.get('voteId'):'Registros documentados · cobertura parcial.'
  const heading=intro(title,description)
  const form=filters(kind,params,path,summary?.parties||[])
  const controls=kind==='expense'?expenseControls(form,params):form
  main.replaceChildren(heading,controls,box)
  if(kind==='expense'){
    if(params.get('archive')==='1'){
      form.append(el('input',{type:'hidden',name:'archive',value:'1'}))
      box.before(el('p',{class:'coverage-note'},'Você está vendo apenas as despesas acrescentadas pelo acervo complementar. ',link('Ver todas as despesas','#registros/expense','text-link')))
    }
    const actions=periodLinks(path,params)
    if(actions)controls.after(actions)
  }
  if(kind==='politician'){
    main.classList.add('directory-page')
    heading.prepend(el('span',{class:'eyebrow'},'Câmara dos Deputados · Cobertura parcial'))
    const selected=activeFilters(params)
    if(selected){
      form.id='directory-filters'
      const toggle=button('Editar filtros',()=>{
        const expanded=toggle.getAttribute('aria-expanded')==='true'
        toggle.setAttribute('aria-expanded',String(!expanded))
        toggle.textContent=expanded?'Editar filtros':'Recolher filtros'
      },'filter-toggle')
      toggle.setAttribute('aria-controls',form.id)
      toggle.setAttribute('aria-expanded','false')
      form.before(toggle)
      box.before(selected)
    }
    box.after(guide(kind))
  }else box.before(guide(kind))
  if(!kind)box.before(el('p',{class:'stamp'},'Use a busca do cabeçalho com “Deputados de São Paulo” ou “Partido” seguido da sigla. Para pesquisar um termo em todas as categorias do índice, use aspas duplas.'))
  if(['proposal','vote','ballot'].includes(kind))box.before(legislation())
  if(kind==='vote'&&params.has('proposalObjectId'))box.before(el('p',{class:'coverage-note'},
    'Somente votações em que o campo oficial de objeto aponta para a proposição '+params.get('proposalObjectId')+'. ',
    link('Ver todas as votações','#registros/vote')))
  if(!kind&&params.get('q')){
    const term=new URLSearchParams({q:params.get('q')})
    box.before(el('div',{class:'actions'},'Buscar em',
      ...Object.entries(names).map(([key,label])=>link(label,'#registros/'+key+'?'+term)),
      link('Candidaturas do DF em 2022','#candidatos?'+term)))
  }
  if(kind==='expense'){
    const year=params.get('year'),category=params.get('category'),owner=params.get('owner')
    if(year){
      const dashboard=new URLSearchParams({year})
      if(params.get('month'))dashboard.set('month',params.get('month'))
      if(category)dashboard.set('category',category)
      const labels=['Competência '+competence(year,params.get('month'))]
      if(category)labels.push(categoryLabel(category))
      if(owner)labels.push('Representante '+owner)
      box.before(el('div',{class:'actions'},
        link('Voltar ao painel de despesas','#despesas?'+dashboard,'text-link'),
        link('Ver todas as despesas','#registros/expense','text-link')),
        el('p',{class:'stamp'},labels.join(' · ')))
    }
    box.before(el('p',{class:'coverage-note'},'Cobertura parcial. A lista inclui despesas ainda em conciliação. Esses valores ficam fora dos totais no painel.'))
  }
  box.replaceChildren(await results(kind,null,params,path,signal))
}
async function profile(path,id,tab,params,signal) {
  let profileSnapshotAt
  const person=await read('/api/records/politician/'+encodeURIComponent(id),signal,at=>{profileSnapshotAt=at})
  if(signal.aborted)return
  const base='politician/'+encodeURIComponent(id)
  const year=profileYear(params)
  const tabs={geral:'Visão geral',expense:'Despesas',ballot:'Votos nominais',proposal:'Proposições',acervo:'Acervo',timeline:'Linha do tempo',grafo:'Conexões',radar:'Conferência',fontes:'Fontes',vinculos:'Relacionamentos'}
  if(!Object.hasOwn(tabs,tab)) tab='geral'
  const content=el('section',{class:'panel'})
  main.replaceChildren(intro(person.title,['Câmara dos Deputados',partyLabel(person.data),person.data?.uf].filter(Boolean).join(' · '),detail(person)),
    el('nav',{class:'tabs','aria-label':'Seções do perfil'},...Object.entries(tabs).map(([slug,label])=>el('a',{href:profileTab(base,slug,year),'aria-current':tab===slug?'page':null},label))),content)
  if(profileSnapshotAt)content.before(replicaNotice(profileSnapshotAt))
  const heading=main.querySelector('.intro')
  const back=history.state?.directory
  if(typeof back==='string'&&/^#registros\/politician(?:\?|$)/.test(back)){
    heading.before(link('← Voltar aos representantes',back,'directory-return'))
  }
  heading.classList.add('profile-heading')
  heading.querySelector('div').prepend(el('span',{class:'eyebrow'},'Perfil parlamentar'))
  heading.prepend(person.data?.photo?portrait(person,true):initials(person))
  heading.append(el('span',{class:'stamp'},'Verificação do cadastro · '+brDate(person.verified_at)))
  if(tab==='geral'){
    content.className='profile-summary'
    content.append(overview(person,base,year,signal))
  } else if(tab==='grafo'){
    const {connections}=await import('./connections.js')
    if(!signal.aborted){
      connections({content,person,params,signal,portrait})
      if(matchMedia('(max-width: 52rem)').matches)requestAnimationFrame(()=>{
        if(!signal.aborted)content.scrollIntoView({block:'start'})
      })
    }
  } else if(['acervo','timeline','radar'].includes(tab)){
    const {archive}=await import('./archive.js')
    if(!signal.aborted)await archive({content,person,tab,params,signal})
  } else if(tab==='fontes'){
    content.append(sectionTitle('Fonte institucional'),el('p',{},'Dados Abertos da Câmara dos Deputados · '+brDate(person.verified_at)),detail(person))
    const {createExplorer}=await import('./explorer.js')
    if(!signal.aborted)content.append(await createExplorer({kind:'politician',id,signal}))
  } else if(tab==='vinculos'){
    content.append(sectionTitle('Vínculo institucional',detail(person)))
    await drawAffiliation(content,person,signal)
  } else if(tab==='ballot'){
    const {ballotGuide,deputyBallots}=await import('./deputy-votes.js')
    if(signal.aborted)return
    const form=filters(tab,params,path,[],'Buscar no registro nominal')
    form.firstElementChild.after(el('label',{},'Tema no objeto ou na ementa',el('input',{type:'search',name:'topic',minlength:2,maxlength:120,value:params.get('topic')||''})))
    content.append(ballotGuide(),form)
    if(params.get('topic'))content.append(el('p',{class:'coverage-note'},'O tema pode aparecer na proposta principal mesmo quando o voto é sobre um procedimento. Sem contexto indexado, o registro pode ficar fora da busca.'))
    content.append(await results(tab,id,params,path,signal,deputyBallots))
  } else {
    const form=filters(tab,params,path)
    content.append(tab==='expense'?expenseControls(form,params):form)
    const actions=tab==='expense'&&periodLinks(path,params)
    if(actions)content.append(actions)
    content.append(await results(tab,id,params,path,signal))
    if(tab==='expense'&&(params.get('from')||params.get('to')||params.get('year')||params.get('category'))){
      content.prepend(el('p',{class:'coverage-note'},params.get('from')||params.get('to')?'Filtro por data do documento. ':'Filtro por competência. ',
        'Quando preenchidos, os dois períodos são aplicados juntos. ',
        link('Limpar filtros e ver histórico mensal','#'+base+'/expense')))
    }else if(tab==='expense'){
      const chart=el('div')
      main.append(el('p',{class:'coverage-note'},'Histórico parcial: soma dos valores conciliados ou coerentes com a API. Divergências pendentes não entram na soma; não representa o total oficial do mandato.'),panel('Despesas líquidas por mês · histórico indexado',chart))
      try{
        let snapshotAt
        const history=await read('/api/history/'+encodeURIComponent(id),signal,at=>{snapshotAt=at})
        if(signal.aborted)return
        const pending=history.reduce((sum,row)=>sum+Number(row.pending||0),0)
        const known=history.filter(row=>row.amount!==null&&row.amount!==undefined)
        if(known.length)await drawHistory(chart,known,signal)
        else chart.replaceChildren(empty('Nenhum valor líquido disponível após a verificação financeira.'))
        if(!signal.aborted&&snapshotAt)chart.prepend(replicaNotice(snapshotAt))
        if(!signal.aborted&&pending)chart.prepend(el('p',{class:'coverage-note'},pending+' lançamento(s) pendente(s) não incluído(s) na soma. Meses sem valores disponíveis não aparecem no gráfico.'))
      }
      catch{if(!signal.aborted)chart.replaceChildren(empty('Histórico indisponível.'))}
    }
  }
}
async function record(kind,id,signal) {
  let detailSnapshotAt
  const item=await read('/api/records/'+encodeURIComponent(kind)+'/'+encodeURIComponent(id),signal,at=>{detailSnapshotAt=at})
  if(signal.aborted)return
  const dl=el('dl',{class:'metadata'})
  for(const [key,value] of Object.entries(item.data||{})){
    if(value!=null&&fieldNames[key]&&['number','string'].includes(typeof value)){
      const monetary=kind==='expense'&&['gross','withheld'].includes(key)
      dl.append(el('dt',{},fieldNames[key]),el('dd',{},monetary?currency(value):String(value)))
    }
  }
  if(kind==='expense'){
    const pdf=receipt(item)
    dl.prepend(el('dt',{},'Comprovante'),el('dd',{},pdf||'Sem PDF no índice. Consulte a fonte original.'))
    dl.append(el('dt',{},'Valor líquido publicado'),el('dd',{},item.financial_status==='pending'?'Em conciliação':currency(item.amount)))
    dl.append(el('dt',{},'Valor original da API'),el('dd',{},item.raw_amount==null?'Indisponível':currency(item.raw_amount)))
    dl.append(el('dt',{},'Conciliação'),el('dd',{},({verified:'Conferido no arquivo anual da CEAP',source_consistent:'Coerente com os componentes da API; não conciliado com o CSV',pending:'Divergência pendente'})[item.financial_status]||'Indisponível'))
    if(item.data?.ceap?.sourceUrl)dl.append(el('dt',{},'Arquivo de conciliação'),el('dd',{},item.data.ceap.sourceUrl))
  }else if(item.amount!=null)dl.append(el('dt',{},'Valor líquido'),el('dd',{},currency(item.amount)))
  dl.append(el('dt',{},kind==='expense'?'Data do documento':'Data'),el('dd',{},brDate(item.date)))
  main.replaceChildren(intro(item.title,singular[kind]||'Registro',detail(item)),panel('Registro oficial',dl))
  if(kind==='expense'&&isExpenseList(history.state?.expenseList)){
    main.prepend(link('← Voltar às despesas',history.state.expenseList,'directory-return'))
  }
  if(detailSnapshotAt)main.firstElementChild.after(replicaNotice(detailSnapshotAt))
  if(kind==='proposal'&&/^[1-9]\d{0,12}$/.test(item.data?.proposalId)){
    main.append(link('Votações com esta proposição como objeto','#registros/vote?proposalObjectId='+item.data.proposalId,'button'))
  }
  if(kind==='proposal'&&item.data.detailPending){
    const status=el('p',{class:'notice',role:'status'},'Referência institucional identificada. A ficha complementar ainda está pendente.')
    main.append(status,button('Solicitar ficha complementar',async()=>{
      const response=await fetch('/api/enrichment',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind,id}),signal})
      status.textContent=response.ok?'Coleta complementar solicitada. Consulte novamente após o processamento do Scout.':'Não foi possível solicitar a coleta.'
    }))
  }
  if(item.owner&&['ballot','expense','proposal'].includes(kind)) main.append(link('Consultar perfil relacionado','#politician/'+encodeURIComponent(item.owner),'button'))
  if(kind==='ballot'&&item.data?.voteId) main.append(link('Consultar votação','#registro/vote/'+encodeURIComponent(item.data.voteId),'button'))
  if(kind==='vote') main.append(el('p',{class:'notice'},'O resultado se refere ao objeto descrito pela Câmara. Esse objeto pode ser um requerimento, destaque, emenda ou outro procedimento.'),link('Consultar votos nominais indexados','#registros/ballot?'+new URLSearchParams({voteId:id}),'button'))
  if(kind==='vote'&&item.data?.proposalUrl)main.append(sourceLink('Consultar proposição na Câmara',item.data.proposalUrl))
  const {createExplorer}=await import('./explorer.js')
  const explorer=await createExplorer({kind,id,signal})
  if(!signal.aborted)main.append(explorer)
}
const pages={
  apoiar:['Apoiar o projeto','O ObservaBR é independente. Nesta etapa, contribuições podem ser feitas com revisão de código, documentação e indicação de fontes oficiais, conforme CONTRIBUTING.md no repositório. O financiamento do projeto será documentado em etapa futura.'],
  metodologia:['Metodologia','O Scout consulta páginas da API de Dados Abertos da Câmara. O índice conserva o identificador oficial, o campo consultado, a data de verificação e o hash da resposta. A opção “Ver fonte original” permite conferir a publicação.'],
  privacidade:['Privacidade','O índice apresenta dados relativos à atuação pública. A preferência de tema fica armazenada no navegador. A API recebe os termos informados para responder às consultas. Evite inserir dados pessoais nos campos de busca.'],
  licenca:['Licenciamento','Consulte o arquivo LICENSE distribuído com o código do ObservaBR. Os registros governamentais e a malha cartográfica preservam suas origens e condições de reutilização.'],
  limites:['Limitações conhecidas','O índice reflete as páginas e os períodos efetivamente processados pelo Scout. Lacunas podem ocorrer entre coletas ou quando uma fonte fica indisponível. A cobertura estadual, municipal, contratual e eleitoral depende de integrações adicionais.'],
  correcao:['Solicitação de correção','Para relatar divergência ao mantenedor da instalação, inclua o identificador do registro, o campo questionado e o link da publicação oficial. O SHA-256 e o horário da verificação estão em “Ver fonte original”.']
}
async function render(){
  cancelSuggestions()
  routeController?.abort()
  routeController=new AbortController()
  const signal=routeController.signal
  const [path,query]=route()
  const params=new URLSearchParams(query)
  const [page,rawId,rawTab,view]=path.split('/')
  search.q.value=params.get('q')||''
  const current=(page==='registros'||page==='registro')&&rawId==='expense'?'despesas':page==='politician'?'registros/politician':page==='registro'?'registros/'+rawId:page==='candidatos'?page:path
  const active=['registros/vote','registros/ballot','registros/proposal'].includes(current)?'leis':page==='entenda'?page:current
  for(const item of nav.children){if(item.hash==='#'+active)item.setAttribute('aria-current','page');else item.removeAttribute('aria-current')}
  main.className=page==='panorama'?'home':page==='politician'?'profile-page':page==='entenda'?'education-page':''
  main.setAttribute('aria-busy','true')
  main.replaceChildren(empty('Carregando consulta…'))
  try{
    if(page==='panorama') await dashboard(signal)
    else if(['investigar','comparar','workspace','fora-cobertura','guia','contestacao','assistente','desenvolvedor'].includes(page)){
      const {toolsPage}=await import('./research.js')
      if(!signal.aborted)await toolsPage({main,page,params,signal})
    }
    else if(page==='leis')main.replaceChildren(intro('Leis e votações','Veja as propostas em discussão, o resultado de cada votação ou o voto de um parlamentar.'),legislation(),guide('proposal'),guide('vote'))
    else if(page==='pesquisa'||(page==='registros'&&Object.hasOwn(names,rawId))) await listings(path,rawId,params,signal)
    else if(page==='politician'&&rawId) await profile(path,decodeURIComponent(rawId),rawTab||'geral',params,signal)
    else if(page==='registro'&&rawId==='vote'&&rawTab){
      const {renderVote}=await import('./vote.js')
      if(!signal.aborted)await renderVote({main,id:decodeURIComponent(rawTab),view:view||'contexto',params,signal})
    }
    else if(page==='registro'&&Object.hasOwn(names,rawId)&&rawTab) await record(rawId,decodeURIComponent(rawTab),signal)
    else if(page==='entidade'&&['body','event'].includes(rawId)&&rawTab){
      const data=await read('/api/entities/'+rawId+'/'+encodeURIComponent(rawTab),signal)
      if(signal.aborted)return
      const source=data.payload.dados
      main.replaceChildren(intro(source.nome||source.descricaoTipo||'Documento institucional',source.descricao||'Fonte institucional da Câmara'),sourceLink('Fonte institucional',data.api_url))
      const {createExplorer}=await import('./explorer.js')
      const explorer=await createExplorer({kind:rawId,id:decodeURIComponent(rawTab),signal})
      if(!signal.aborted)main.append(explorer)
    }
    else if(page==='candidatos'){
      const {renderCandidates}=await import('./candidates.js')
      if(!signal.aborted){
        renderCandidates({main,id:rawId,params})
        main.firstElementChild?.after(guide('candidatos'))
      }
    }
    else if(page==='entenda'){
      const {renderEducation}=await import('./education.js')
      if(!signal.aborted)renderEducation({main,segments:path.split('/').slice(1),params})
    }
    else if(page==='despesas'){
      const year=params.get('year')||String(new Date().getFullYear())
      const category=params.get('category')||''
      const month=params.has('month')?String(Number(params.get('month'))):''
      const period=competence(year,month)
      const query=new URLSearchParams({year})
      if(month)query.set('month',month)
      if(category)query.set('category',category)
      const currentYear=new Date().getFullYear()
      const yearInput=el('select',{id:'expense-year',name:'year'},...Array.from({length:currentYear-2008+1},(_,index)=>{
        const option=String(currentYear-index)
        return el('option',{value:option},option)
      }))
      yearInput.value=year
      const monthInput=el('select',{id:'expense-month',name:'month'},
        el('option',{value:''},'Ano inteiro'),
        ...Array.from({length:12},(_,i)=>el('option',{value:String(i+1)},
          new Date(2000,i,1).toLocaleString('pt-BR',{month:'long'}))))
      monthInput.value=month
      const categoryInput=el('select',{id:'expense-category',name:'category',disabled:true},
        el('option',{value:''},'Todos os tipos'),category?el('option',{value:category},categoryLabel(category)):null)
      categoryInput.value=category
      const filters=el('form',{class:'filters expense-filters','aria-label':'Filtros do painel'},
        el('label',{},'Ano de competência',yearInput),
        el('label',{},'Mês de competência',monthInput),
        el('label',{},'Tipo de gasto',categoryInput),
        el('button',{type:'submit'},'Consultar período'),
        link('Limpar filtros','#despesas','text-link'))
      filters.onsubmit=event=>{
        event.preventDefault()
        if(yearInput.value===year&&monthInput.value===month&&categoryInput.value===category)return render()
        navigate('despesas',{year:yearInput.value,month:monthInput.value,category:categoryInput.value})
      }
      const scopeLabel=period+(category?' · '+categoryLabel(category):'')
      const recordsLink=label=>link(label,expenseListHash({year,month,category}))
      const content=el('section',{'aria-label':'Resultados de despesas'},el('p',{class:'empty',role:'status'},'Carregando os totais…'))
      main.replaceChildren(intro('Despesas da Câmara','Cota parlamentar por ano, mês de competência e tipo de gasto.'),guide('expense'),filters,
        el('p',{class:'coverage-note'},'Cobertura parcial. A soma exclui despesas com valores pendentes. A ausência de registros no recorte não indica ausência de gastos.'),
        recordsLink('Consultar registros e comprovantes de '+scopeLabel),content)
      let data
      try {
        data=await read('/api/expenses/dashboard?'+query,signal)
        if(month&&data.month!==Number(month))throw Error('Competência não confirmada')
      }
      catch {
        if(signal.aborted)return
        categoryInput.disabled=false
        content.replaceChildren(el('p',{class:'notice',role:'status'},
          'Os totais de '+scopeLabel+' estão temporariamente indisponíveis. '+
          (month?'Você pode consultar os registros deste mês.':'Para consultar um período menor, escolha um mês de competência e selecione “Consultar período”.')),
          button('Tentar calcular novamente',render))
        return
      }
      if(signal.aborted)return
      categoryInput.replaceChildren(el('option',{value:''},'Todos os tipos'),
        ...[...new Set([...data.categories,...(category?[category]:[])])].map(name=>el('option',{value:name},categoryLabel(name))))
      categoryInput.value=category
      categoryInput.disabled=false
      const value=amount=>amount==null?'—':currency(amount)
      const table=(label,dimension,rows)=>panel(label,el('div',{class:'table-wrap',tabindex:0,'aria-label':label},el('table',{class:'expense-table'},
        el('thead',{},el('tr',{},el('th',{scope:'col'},dimension),
          el('th',{scope:'col',class:'numeric'},'Valor contabilizado'),el('th',{scope:'col',class:'numeric'},'Pendentes'))),
        el('tbody',{},...rows.map(({name,description,total,pending,scope})=>el('tr',{},el('td',{},name),
          el('td',{class:'mono numeric'},el('a',{href:expenseListHash({year,month,category,...scope}),
            'aria-label':(total==null?'Ver registros sem valor contabilizado de ':'Ver registros de ')+description+
              (total==null?'':' · '+value(total))},total==null?'Ver registros':value(total))),
          el('td',{class:'mono numeric'},digits.format(pending))))))))
      const indicators=el('dl',{class:'expense-indicators'},
        ...[[month?'Subtotal de '+period:data.expenseArchive?.partial?'Subtotal contabilizado':'Valor contabilizado',data.total==null?value(data.total):recordsLink(value(data.total))],['Registros no recorte',digits.format(data.records)],['Fora da soma',digits.format(data.pending)]]
          .map(([label,amount])=>el('div',{},el('dt',{},label),el('dd',{class:'mono'},amount))))
      const warning=archiveWarning(data)
      if(data.expenseArchive?.status==='loading'&&warning)watchArchive(signal,warning)
      if(data.expenseArchive?.status==='unavailable'&&warning)warning.append(' ',button('Atualizar painel',render))
      content.replaceChildren(
        ...[warning].filter(Boolean),
        el('p',{class:'stamp',role:'status'},'Resultados de '+scopeLabel+(month?'. O subtotal mensal não representa o ano inteiro.':'')),
        el('p',{class:'stamp'},'Competências com registros: '+(data.months.map(row=>competence(year,row.month)).join(', ')||'nenhuma competência mensal identificada')),
        el('p',{class:'stamp'},'Coleta mais recente no recorte: '+brDate(data.lastCollected)+' · Última verificação no recorte: '+brDate(data.lastVerified)),
        indicators,
        ...(data.records?[
          table('Por tipo de gasto','Tipo de gasto',data.breakdown.map(row=>({...row,
            name:link(categoryLabel(row.category),'#despesas?'+new URLSearchParams({year,...(month?{month}:{}),category:row.category})),
            description:categoryLabel(row.category),scope:{category:row.category}}))),
          ...(!month&&data.months.length?[table('Evolução mensal','Competência',data.months.map(row=>({...row,
            name:competence(year,row.month),description:competence(year,row.month),scope:{month:row.month}})))]:[]),
          ...(data.ranking.length?[table('Até 20 representantes por valor contabilizado','Representante',data.ranking.map(row=>({...row,
            name:link(row.name||('Representante '+row.owner),'#politician/'+encodeURIComponent(row.owner)+'/expense'),
            description:row.name||('Representante '+row.owner),scope:{owner:row.owner}})))]:[])
        ]:[empty('O índice ainda não contém despesas neste recorte.')]))
      if(data.dashboardSnapshotAt)content.prepend(el('p',{class:'notice',role:'status'},
        'A atualização está temporariamente indisponível. Totais calculados em '+
        new Date(data.dashboardSnapshotAt).toLocaleString('pt-BR')+'. Os registros podem ter mudado desde então.'))
    }
    else if(page==='quem-somos'){
      main.replaceChildren(intro('Quem somos','Por que criei o ObservaBR'),
        el('article',{class:'reading'},
          el('p',{},'O ObservaBR nasceu de uma inquietação minha com o rumo que o governo brasileiro está tomando. Tem muita coisa acontecendo com a qual eu discordo profundamente. Não tenho filiação partidária. Sou um brasileiro que quer viver bem no próprio país e que se importa com as decisões tomadas em nosso nome.'),
          el('p',{},'Criei o ObservaBR para facilitar o acompanhamento dessas decisões. Quero que qualquer pessoa consiga entender o que foi votado, consultar como o dinheiro público foi gasto e chegar à fonte para tirar suas próprias conclusões.'),
          el('p',{},'Tenho minhas opiniões. O compromisso do ObservaBR é aplicar o mesmo critério a todos, independentemente de partido ou governo. Quando um dado estiver incompleto, o site deve dizer isso. Quando houver um erro, deve corrigi-lo.'),
          el('div',{class:'actions'},link('Fontes e cobertura','#fontes'),link('Solicitar uma correção','#correcao'))))
    }
    else if(page==='fontes'){
      const summary=await read('/api/summary',signal)
      if(signal.aborted)return
      main.replaceChildren(intro('Fontes e cobertura','Integrações, abrangência do índice e histórico recente.'),
        panel('Câmara dos Deputados',el('div',{},el('p',{},'Esfera federal · API de Dados Abertos · cobertura parcial'),sourceLink('Documentação oficial',sources),
          el('ul',{class:'counts'},...Object.entries(names).map(([kind,name])=>el('li',{},link(name,'#registros/'+kind),el('b',{},digits.format(summary.counts[kind]||0))))))),
        panel('Histórico de atualizações',jobList(summary.jobs)),link('Limitações conhecidas','#limites'))
      const periodRows=(summary.periods||[]).map(p=>el('tr',{},el('td',{},names[p.kind]),el('td',{class:'mono'},brDate(p.from)),el('td',{class:'mono'},brDate(p.to))))
      const coverageRows=(summary.coverage||[]).map(c=>el('tr',{},el('td',{},names[c.kind]),...['done','queued','running','failed'].map(key=>el('td',{class:'mono numeric'},digits.format(c[key]||0)))))
      const table=(headers,rows)=>el('div',{class:'table-wrap'},el('table',{},el('thead',{},el('tr',{},...headers.map(label=>el('th',{scope:'col'},label)))),el('tbody',{},...rows)))
      main.append(panel('Datas documentais observadas',table(['Conjunto','Primeira data','Última data'],periodRows)),
        el('p',{class:'coverage-note'},'As datas descrevem os registros presentes no índice. Lacunas entre essas datas podem existir. A ausência de data permanece indisponível.'),
        panel('Processamento dos conjuntos',table(['Conjunto','Concluídas','Pendentes','Em andamento','Com falha'],coverageRows)))
      if(summary.coverage?.some(c=>c.failed>0))main.append(el('p',{class:'notice'},'Há coletas com falha. O acervo já indexado permanece disponível. Consulte as limitações antes de interpretar totais.'))
    } else if(page==='sistema'){
      const {designSystem}=await import('./system.js')
      main.replaceChildren(designSystem())
    } else if(Object.hasOwn(pages,page)){
      const [title,text]=pages[page]
      main.replaceChildren(intro(title,'ObservaBR'),el('article',{class:'panel reading'},el('p',{},text),el('div',{class:'actions'},link('Fontes e cobertura','#fontes'),link('Solicitação de correção','#correcao'))))
    } else main.replaceChildren(intro('Página não encontrada','Confira o endereço ou volte ao panorama.'),link('Ir ao panorama','#panorama'))
    if(!signal.aborted&&['registro','politician'].includes(page)){
      const topic=['expense','ballot','proposal'].includes(rawTab)?rawTab:'politician'
      const facts=main.querySelector('.profile-facts')
      if(facts)facts.append(guide('politician'))
      else main.firstElementChild?.after(guide(page==='politician'?topic:rawId))
    }
  } catch(error){
    if(!signal.aborted)main.replaceChildren(intro('Consulta indisponível',error.message),button('Tentar novamente',render))
  } finally{if(!signal.aborted){main.prepend(modeBar());main.setAttribute('aria-busy','false');animateContent();document.title=(main.querySelector('h1')?.textContent||'Panorama')+' · ObservaBR'}}
}
// Keep the directory query on its own history entry and the profile's tabs.
let directoryOrigin=history.state?.directory
const isExpenseList=hash=>typeof hash==='string'&&/^#(?:registros\/expense|politician\/[^/?]+\/expense)(?:\?|$)/.test(hash)
window.addEventListener('hashchange',event=>{
  const previous=new URL(event.oldURL).hash
  const current=new URL(event.newURL).hash
  if(current.startsWith('#registro/expense/')&&isExpenseList(previous)){
    history.replaceState({...history.state,expenseList:previous,directory:directoryOrigin},'')
  }
  if(current.startsWith('#politician/')){
    if(/^#registros\/politician(?:\?|$)/.test(previous))directoryOrigin=previous
    else if(previous.startsWith('#registro/expense/')&&isExpenseList(current))directoryOrigin=history.state?.directory||directoryOrigin
    else if(previous.split('/')[1]!==current.split('/')[1])directoryOrigin=history.state?.directory
    if(directoryOrigin)history.replaceState({...history.state,directory:directoryOrigin},'')
  }else directoryOrigin=history.state?.directory
  render()
})
render()

function animateContent() {
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
  main.animate([{opacity:.5},{opacity:1}],{duration:160,easing:'ease-out'})
  Array.from(main.children).slice(0,6).forEach((node,index)=>node.animate([{opacity:0,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:180,delay:index*18,fill:'backwards',easing:'ease-out'}))
}
