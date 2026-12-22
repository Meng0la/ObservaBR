import {el,link,button,read,brDate,digits} from './ui.js'
import {partyLabel} from './directory.js'
import {states} from './search.js'
import './profile-overview.css'

const years=['2026','2025','2024','2023']
const sections=[
  ['expense','Despesas','Lançamentos por data do documento, inclusive os que aguardam conciliação.'],
  ['ballot','Votos nominais','Registros individuais de voto, incluindo decisões sobre procedimentos.'],
  ['proposal','Proposições','Propostas vinculadas ao representante no índice. Confira a autoria na fonte.']
]
const period=year=>new URLSearchParams({from:year+'-01-01',to:year+'-12-31'})

export function profileYear(params){
  return years.find(year=>params.get('from')===year+'-01-01'&&params.get('to')===year+'-12-31')
}

export function profileTab(base,slug,year){
  const path='#'+base+'/'+slug
  return year&&['geral','expense','ballot','proposal','acervo','timeline','grafo','radar'].includes(slug)?path+'?'+period(year):path
}

function facts(person){
  const data=person.data||{}
  const uf=Object.hasOwn(states,data.uf)?states[data.uf]+' · '+data.uf:'Indisponível'
  const fields=[['Identificador na Câmara',person.id],['Partido',partyLabel(data)],['Estado ou DF',uf],
    ['Legislatura',data.legislature||'Indisponível'],['Última verificação do cadastro',brDate(person.verified_at)]]
  return el('section',{class:'profile-facts'},el('h2',{},'Dados institucionais'),
    el('dl',{class:'metadata'},...fields.flatMap(([label,value])=>[el('dt',{},label),el('dd',{},value)])))
}

function activityRow(person,base,year,section,signal){
  const [kind,title,description]=section
  const status=el('div',{class:'activity-count','aria-live':'polite'})
  const row=el('li',{},el('div',{},link(title+' →',profileTab(base,kind,year)),el('p',{},description)),status)
  async function load(){
    status.replaceChildren('Consultando…')
    const query=period(year)
    query.set('owner',person.id)
    query.set('kind',kind)
    try{
      let backup
      const result=await read('/api/records?'+query,signal,at=>{backup=brDate(at)})
      if(signal.aborted)return
      if(!Number.isSafeInteger(result.total)||result.total<0)throw Error('Contagem inválida')
      status.replaceChildren(result.total?
        el('strong',{},digits.format(result.total)):el('span',{},'Sem registro no índice'))
      if(result.total)status.append(el('small',{},result.total===1?'registro':'registros'))
      if(backup)status.append(el('small',{},'Cópia de contingência · '+backup))
    }catch{
      if(!signal.aborted)status.replaceChildren(el('span',{},'Consulta indisponível'),
        button('Tentar novamente',load,'text-button'))
    }
  }
  if(year)load()
  return row
}

export function overview(person,base,year,signal){
  const select=el('select',{id:'profile-year'},...years.map(y=>el('option',{value:y},y)))
  select.value=year||years[0]
  const form=el('form',{class:'profile-period',onsubmit:event=>{
    event.preventDefault()
    location.hash=profileTab(base,'geral',select.value)
  }},el('label',{for:select.id},'Ano'),select,el('button',{type:'submit'},'Consultar'))
  const activity=el('section',{class:'profile-activity'},
    el('div',{class:'section-title'},el('h2',{},'Atuação parlamentar'),form),
    el('p',{class:'activity-period'},year?'Registros de 01/01/'+year+' a 31/12/'+year+' · Cobertura parcial':
      'Escolha um ano e consulte as contagens ou abra uma seção para ver todo o histórico indexado.'),
    el('ul',{},...sections.map(section=>activityRow(person,base,year,section,signal))),
    el('div',{class:'actions'},link('Subtotal por competência','#assistente?'+new URLSearchParams({id:person.id,year:year||''})),
      link('Comparar representantes','#comparar?a='+encodeURIComponent(person.id)+(year?'&year='+year:''))),
    el('p',{class:'coverage-note'},'A ausência de registros pode refletir lacunas na coleta. Não permite concluir que não houve gastos ou atividade. ',
      link('Consultar cobertura e fontes','#fontes')))
  if(year)activity.querySelector('.activity-period').append(' · ',link('Retirar período','#'+base+'/geral'))
  return el('div',{class:'profile-overview'},activity,facts(person))
}
