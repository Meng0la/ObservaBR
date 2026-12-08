import {el,link,empty,sourceLink,digits,brDate} from './ui.js'
import pilot from './candidate-pilot-data.json'
import './candidates.css'

// Reviewed against the Câmara election report, the institutional profiles and the 57th roster.
// The 2022 recount is also documented by the Câmara. These are reviewed links, never name joins.
const deputies={
  '70001615922':'204374', '70001615666':'220534', '70001595679':'160575',
  '70001650514':'220532', '70001615670':'204372', '70001595684':'220533',
  '70001636647':'141533', '70001615924':'73579', '70001615669':'220531'
}
const chamberRoster='https://www.camara.leg.br/deputados/quem-sao/resultado?legislatura=57&partido=&search=&sexo=&uf=DF'
const recount='https://www.camara.leg.br/noticias/1180409-corregedoria-notifica-deputados-sobre-processo-de-recontagem-de-votos/'
const pageSize=20
const normalize=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR').trim()
const parties=[...new Set(pilot.candidates.map(candidate=>candidate.party))].sort()
const outcomes=[...new Set(pilot.candidates.map(candidate=>candidate.result).filter(Boolean))].sort()
const lookup=new Map(pilot.candidates.map(candidate=>[candidate.id,candidate]))

function heading(title,description){
  return el('header',{class:'intro'},el('div',{},
    el('p',{class:'eyebrow'},'Eleições gerais de 2022 · Distrito Federal'),el('h1',{},title),el('p',{},description)))
}

function sourcesFor(year){
  return el('div',{class:'actions'},sourceLink('Cadastro oficial do TSE','https://dadosabertos.tse.jus.br/dataset/candidatos-'+year),
    sourceLink('Resultados oficiais do TSE','https://dadosabertos.tse.jus.br/dataset/resultados-'+year))
}

function info(entries){
  return el('dl',{class:'metadata'},...entries.flatMap(([name,value])=>[el('dt',{},name),el('dd',{},value)]))
}

function outcomeLabel(value){
  const labels={'ELEITO POR QP':'Eleito por quociente partidário','ELEITO POR MÉDIA':'Eleito pela distribuição das vagas restantes',
    'NÃO ELEITO':'Não eleito','SUPLENTE':'Suplente','ELEITO':'Eleito'}
  return labels[value]||value||'Sem resultado no arquivo'
}

function voteCount(record){
  return record.votes==null?'Sem total no arquivo':digits.format(record.votes)
}

function provenance(record){
  const resources=pilot.sources.filter(source=>source.year===record.year)
  return el('details',{class:'candidate-sources'},el('summary',{},'Fontes e identificação do registro de '+record.year),
    info([['Identificador no TSE',record.id],['Coleta',brDate(pilot.collectedAt)]]),sourcesFor(record.year),
    ...resources.map(({file,kind})=>el('p',{class:'stamp'},
      sourceLink((kind==='candidates'?'Arquivo de candidaturas':'Arquivo de votação nominal')+' · '+file.entry,file.url),
      el('br'),'SHA-256 da entrada CSV: '+file.sha256)))
}

function profile(main,candidate){
  const deputy=deputies[candidate.id]
  const history=[candidate,...candidate.history]
  main.replaceChildren(
    heading(candidate.name,'Candidatura a deputado federal · '+candidate.party+' · Número '+candidate.number),
    link('Voltar às candidaturas','#candidatos','text-link'),
    el('section',{class:'panel'},el('h2',{},'Trajetória eleitoral'),
      el('p',{class:'coverage-note'},'O recorte compara a candidatura de 2022 com um registro de 2018 quando foi possível confirmar o vínculo neste mesmo cargo e no Distrito Federal.'),
      el('ol',{class:'candidate-history'},...history.map(record=>el('li',{},
        el('h3',{},String(record.year)),info([['Partido na eleição',record.party],['Número',record.number],
          ['Situação da candidatura',record.registration==='APTO'?'Apta':record.registration==='INAPTO'?'Inapta':record.registration],
          ['Resultado na totalização',outcomeLabel(record.result)],
          ['Votos nominais',voteCount(record)]]),provenance(record)))),
      !candidate.history.length?el('p',{},'Sem candidatura anterior vinculada neste recorte.'):null),
    el('section',{class:'panel'},el('h2',{},'Atuação parlamentar'),
      deputy?el('div',{},el('p',{},'Vínculo documentado com a 57ª legislatura da Câmara. O perfil do ObservaBR reúne os registros disponíveis do mandato.'),
        el('div',{class:'actions'},link('Votos nominais','#politician/'+deputy+'/ballot'),link('Proposições','#politician/'+deputy+'/proposal'),
          link('Despesas da cota','#politician/'+deputy+'/expense')),
        el('div',{class:'actions'},sourceLink('Perfil oficial na Câmara','https://www.camara.leg.br/deputados/'+deputy),
          sourceLink('Composição da 57ª legislatura no DF',chamberRoster)),
        ['70001636647','70001615669'].includes(candidate.id)?el('p',{},sourceLink('Entenda a recontagem documentada pela Câmara',recount)):null)
        :el('p',{},'O piloto ainda não tem um vínculo verificado com a Câmara para esta candidatura.')))
}

function filterSelect(name,label,options,value,display=option=>option){
  const select=el('select',{name},el('option',{value:''},'Todos'),...options.map(option=>el('option',{value:option},display(option))))
  select.value=value||''
  return el('label',{},label,select)
}

function directory(main,params){
  const q=params.get('q')?.slice(0,80)||''
  const party=parties.includes(params.get('party'))?params.get('party'):''
  const result=outcomes.includes(params.get('result'))?params.get('result'):''
  const search=normalize(q)
  const records=pilot.candidates.filter(candidate=>
    (!search||normalize(candidate.name).includes(search)||candidate.number.includes(search))&&
    (!party||candidate.party===party)&&(!result||candidate.result===result))
  const pages=Math.max(1,Math.ceil(records.length/pageSize))
  const page=Math.min(pages,Math.max(1,Number.parseInt(params.get('page'),10)||1))
  const filters=el('form',{class:'filters',onsubmit:event=>{
    event.preventDefault()
    const next=new URLSearchParams([...new FormData(event.currentTarget)].filter(([,value])=>value))
    location.hash='candidatos'+(next.size?'?'+next:'')
  }},el('label',{},'Nome ou número',el('input',{name:'q',type:'search',value:q,maxlength:80})),
    filterSelect('party','Partido na eleição',parties,party),filterSelect('result','Resultado',outcomes,result,outcomeLabel),
    el('button',{type:'submit'},'Filtrar'),link('Limpar filtros','#candidatos','text-link'))
  const list=el('ul',{class:'candidate-directory','aria-label':'Candidaturas no recorte'},...records.slice((page-1)*pageSize,page*pageSize).map(candidate=>
    el('li',{},el('div',{},link(candidate.name,'#candidatos/'+candidate.id),
      el('p',{class:'stamp'},[candidate.party,candidate.number,outcomeLabel(candidate.result)].join(' · '))),
      el('div',{class:'candidate-votes'},el('strong',{class:'mono'},voteCount(candidate)),el('small',{},'Votos nominais')))))
  const href=number=>{
    const query=new URLSearchParams(Object.entries({q,party,result,page:number}).filter(([,value])=>value))
    return '#candidatos?'+query
  }
  const pager=el('nav',{class:'actions','aria-label':'Paginação de candidaturas'},
    page>1?link('Anterior',href(page-1),'button'):null,el('span',{},'Página '+page+' de '+pages),
    page<pages?link('Próxima',href(page+1),'button'):null)
  main.replaceChildren(heading('Candidaturas a deputado federal','Consulte o resultado de 2022 e acompanhe a atuação na Câmara quando houver vínculo documentado.'),
    el('p',{class:'coverage-note'},'Piloto limitado ao Distrito Federal. O resultado reproduz a totalização publicada pelo TSE na coleta de '+brDate(pilot.collectedAt)+'.'),
    filters,el('section',{class:'panel'},el('h2',{},records.length===1?'1 candidatura':digits.format(records.length)+' candidaturas'),
      records.length?list:empty('Nenhuma candidatura corresponde aos filtros.'),records.length?pager:null),sourcesFor(2022))
}

export function renderCandidates({main,id,params}){
  main.classList.add('candidates-page')
  const candidate=lookup.get(id)
  if(candidate)profile(main,candidate)
  else if(id)main.replaceChildren(heading('Candidatura não encontrada','O identificador não está no recorte do Distrito Federal.'),link('Voltar às candidaturas','#candidatos'))
  else directory(main,params)
}
