import {el,link,digits,empty} from './ui.js'
import {states} from './search.js'

const directory='#registros/politician'
const stateName=code=>Object.hasOwn(states,code)?states[code]:code
const filterNames={q:'Nome',uf:'Estado',party:'Partido'}

export function partyLabel(data){
  const party=data?.party||'Partido indisponível'
  if(data?.rosterMode!=='period')return party
  return party+' · Cadastro histórico'+(data.rosterYear?' de '+data.rosterYear:'')
}

export function activeFilters(params){
  const nav=el('nav',{class:'directory-selection','aria-label':'Filtros aplicados'})
  for(const [key,label] of Object.entries(filterNames)){
    const value=params.get(key)
    if(!value)continue
    const next=new URLSearchParams(params)
    next.delete(key)
    next.delete('page')
    const text=label+' · '+(key==='uf'?stateName(value):value)
    nav.append(el('a',{href:directory+(next.size?'?'+next:''),'aria-label':'Remover filtro de '+text},
      text,el('span',{'aria-hidden':'true'},'×')))
  }
  if(!nav.childElementCount)return null
  nav.append(link('Limpar filtros',directory+(params.get('sort')?'?'+new URLSearchParams({sort:params.get('sort')}):'')))
  return nav
}

export function initials(person){
  const words=person.title.trim().split(/\s+/)
  const letters=words.length>1?[words[0],words.at(-1)]:words
  return el('span',{class:'avatar initials','aria-hidden':'true'},
    letters.map(word=>Array.from(word)[0]).join('').toLocaleUpperCase('pt-BR'))
}

export function representatives(rows,portrait,detail){
  if(!rows.length)return empty('Nenhum registro indexado para esta consulta. Confira o nome ou remova um filtro. A cobertura pode estar parcial ou com coleta pendente.')
  const list=el('ul',{class:'representatives','aria-label':'Deputados federais'})
  for(const person of rows){
    const {uf,photo}=person.data||{}
    const base='#politician/'+encodeURIComponent(person.id)
    const identity=el('div',{class:'person-cell'},photo?portrait(person):initials(person),
      el('div',{},link(person.title,base),el('small',{},'Câmara · ID '+person.id)))
    const affiliation=el('div',{class:'affiliation'},el('strong',{},partyLabel(person.data)),
      el('span',{},uf?stateName(uf):'UF indisponível'))
    const actions=el('div',{class:'person-actions'},link('Despesas',base+'/expense'),
      link('Votos nominais',base+'/ballot'),detail(person))
    list.append(el('li',{},identity,affiliation,actions))
  }
  return list
}

export function directoryHeading(total,page,count){
  const label=digits.format(total)+(total===1?' representante':' representantes')
  const start=(page-1)*25+1
  return el('div',{},el('h2',{},label),count?el('p',{class:'stamp'},
    'Exibindo '+digits.format(start)+'–'+digits.format(start+count-1)+' de '+digits.format(total)):null)
}
