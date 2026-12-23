import {el,link,button,sourceLink,brDate,currency} from './ui.js'
import './expense-records.css'

const months=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro']

export function expensePeriod(form,params){
  form.classList.add('expense-filters')
  const current=new Date().getUTCFullYear()
  const years=Array.from({length:current-2007},(_,i)=>current-i)
  const year=el('select',{name:'year','aria-label':'Ano de competência'},
    params.get('category')?null:el('option',{value:''},'Todos os anos'),...years.map(y=>el('option',{value:y},String(y))))
  const month=el('select',{name:'month','aria-label':'Mês de competência'},el('option',{value:''},'Todos os meses'),
    ...months.map((label,index)=>el('option',{value:index+1},label)))
  year.value=params.get('year')||''
  month.value=params.get('month')||''
  const sync=()=>{
    month.disabled=!year.value
    if(month.disabled)month.value=''
  }
  year.onchange=sync
  sync()
  const from=el('input',{name:'from',type:'date',value:params.get('from')||''})
  const to=el('input',{name:'to',type:'date',value:params.get('to')||''})
  const group=(title,...children)=>el('fieldset',{},el('legend',{},title),...children)
  form.append(group('Competência',el('label',{},'Ano',year),el('label',{},'Mês',month)),
    group('Data do documento',el('label',{},'De',from),el('label',{},'Até',to)))
  if(params.get('category'))year.required=true
}

export function expenseControls(form,params){
  const labels=[]
  if(params.get('year'))labels.push('Competência '+[params.get('month')?.padStart(2,'0'),params.get('year')].filter(Boolean).join('/'))
  if(params.get('from'))labels.push('De '+brDate(params.get('from')))
  if(params.get('to'))labels.push('Até '+brDate(params.get('to')))
  if(params.get('q'))labels.push('Busca por “'+params.get('q')+'”')
  if(params.get('uf'))labels.push('UF '+params.get('uf'))
  form.id='expense-filters'
  const toggle=button(labels.length?'Editar filtros':'Filtrar despesas',()=>{
    const open=toggle.getAttribute('aria-expanded')==='true'
    toggle.setAttribute('aria-expanded',String(!open))
    toggle.textContent=open?(labels.length?'Editar filtros':'Filtrar despesas'):'Recolher filtros'
  },'expense-toggle')
  toggle.setAttribute('aria-expanded','false')
  toggle.setAttribute('aria-controls',form.id)
  return el('div',{class:'expense-controls'},labels.length?el('p',{class:'stamp'},labels.join(' · ')):null,toggle,form)
}

export function periodLinks(path,params){
  const actions=el('div',{class:'expense-period-links'})
  function remove(label,...keys){
    const next=new URLSearchParams(params)
    for(const key of [...keys,'page'])next.delete(key)
    actions.append(link(label,'#'+path+(next.size?'?'+next:'')))
  }
  if(params.get('from')||params.get('to'))remove('Retirar datas do documento','from','to')
  if(params.get('category'))remove('Retirar categoria','category')
  if(params.get('year'))remove(params.get('category')?'Retirar competência e categoria':'Retirar competência','year','month','category')
  return actions.childElementCount?actions:null
}

export function receipt(row){
  try{
    const url=new URL(row.source_url)
    if(url.origin!=='https://www.camara.leg.br'||url.username||url.password||
      !/^\/cota-parlamentar\/[\w./-]+\.pdf$/i.test(url.pathname)||url.search||url.hash)return null
    return sourceLink('Comprovante PDF',url.href)
  }catch{return null}
}

export function expenseRows(rows,detail,competence){
  return el('ul',{class:'expense-records','aria-label':'Lançamentos de despesas'},...rows.map(row=>{
    const data=row.data||{}
    const pending=row.financial_status==='pending'
    const status={verified:'Conferido na CEAP',source_consistent:'Coerente com a API',pending:'Fora dos totais'}[row.financial_status]
    const document=receipt(row)
    return el('li',{},
      el('div',{class:'expense-name'},link(row.title,'#registro/expense/'+encodeURIComponent(row.id)),
        data.supplier?el('small',{},data.supplier):data.archiveRun?el('small',{},'Acervo complementar · fornecedor não informado neste recorte'):null,
        row.owner?link('Representante · '+row.owner,'#politician/'+encodeURIComponent(row.owner),'expense-owner'):null),
      el('div',{class:'expense-dates'},
        el('span',{},'Competência ',el('b',{},data.year?competence(data.year,data.month):'Indisponível')),
        el('span',{},'Documento ',el('b',{},brDate(row.date)))),
      el('div',{class:'expense-value'},el('strong',{},pending?'Em conciliação':currency(row.amount)),
        el('small',{},status||'Conferência indisponível')),
      el('div',{class:'expense-sources'},document||el('small',{},'Sem PDF no índice'),detail(row)))
  }))
}
