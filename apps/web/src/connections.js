import {el,link,button,read,evidence,icon,currency,brDate,digits} from './ui.js'
import {save,download} from './notebook.js'
import {initials,partyLabel} from './directory.js'
import {graphData,hasEvidence,reference} from './archive.js'
import {citedObject,objectExplanation} from './deputy-votes.js'
import './connections.css'

const paths={
  expense:{question:'Quais são as despesas?',title:'Despesas',icon:'expense',
    guide:'Veja o fornecedor e o valor informado à Câmara. Uma despesa registrada não comprova pagamento.'},
  ballot:{question:'Como votou?',title:'Votos na Câmara',icon:'vote',
    guide:'Um voto “Sim” pode aprovar só a urgência de uma proposta. Veja o que estava em votação.'},
  proposal:{question:'Quais são as propostas?',title:'Propostas relacionadas',icon:'proposal',
    guide:'Confira na ficha da proposta qual foi a participação do representante. A autoria pode ser compartilhada.'}
}
const kinds=Object.keys(paths)
const count=n=>digits.format(n)+(n===1?' registro':' registros')
const text=value=>typeof value==='string'?value.trim().replace(/\s+/gu,' '):''
const sentence=value=>value&&value===value.toLocaleUpperCase('pt-BR')?
  value[0]+value.slice(1).toLocaleLowerCase('pt-BR'):value
const proposalNames={PL:'Projeto de lei',PEC:'Proposta de emenda à Constituição',REQ:'Requerimento',
  REC:'Recurso',PLP:'Projeto de lei complementar',PDL:'Projeto de decreto legislativo',INC:'Indicação'}

function describe(row){
  const data=row.data||{}
  if(row.kind==='expense'){
    const supplier=/^\d{14}$/.test(data.cnpj)?text(data.supplier):''
    const category=sentence(text(data.category)||text(row.title))
    const amount=row.financial_status==='pending'?'Valor em conferência':
      row.amount!=null&&/^-?\d+(?:\.\d{1,2})?$/.test(String(row.amount))?currency(row.amount):'Valor indisponível'
    return {name:supplier||category||'Despesa',description:supplier?category:'Fornecedor não identificado neste registro.',
      value:amount,more:row.financial_status==='pending'?'O valor aguarda conferência entre as fontes e ficou fora dos totais.':null}
  }
  if(row.kind==='ballot'){
    const voting=row.voting
    const object=text(voting?.object)
    const cited=!object&&citedObject(voting?.result)
    const label=text(voting?.proposalLabel)
    return {name:object||cited||'Assunto não identificado neste registro',
      description:[cited?'Assunto citado no resultado da Câmara.':'',label?'Proposta principal · '+label:''].filter(Boolean).join(' '),
      value:'Voto · '+(text(data.vote)||text(row.title)||'Não informado'),
      more:objectExplanation(object||cited)||text(voting?.proposalSummary)}
  }
  const label=text(row.title)
  const prefix=label.split(' ')[0]
  const type=Object.hasOwn(proposalNames,prefix)?proposalNames[prefix]:null
  return {name:type?type+' · '+label:label||'Proposta',description:text(data.summary)||'Resumo não disponível neste registro.'}
}

function entry(row){
  const {name,description,value,more}=describe(row)
  const path='#registro/'+row.kind+'/'+encodeURIComponent(row.id)
  const toggle=el('details',{class:'connection-record'})
  const summary=el('summary',{},el('span',{class:'connection-date'},row.date?brDate(row.date):'Data indisponível'),
    el('strong',{},name),value?el('span',{class:'connection-value'},value):null,
    description?el('span',{class:'connection-description'},description):null,
    el('span',{class:'connection-toggle'},'Ver detalhes'))
  toggle.ontoggle=()=>{summary.lastChild.textContent=toggle.open?'Fechar detalhes':'Ver detalhes'}
  toggle.append(summary,el('div',{class:'connection-detail'},
    more?el('p',{},more):null,
    el('div',{class:'connection-actions'},button('Ver fonte original',()=>evidence(row)),
      link('Abrir registro',path),row.kind==='ballot'&&row.data?.voteId?
        link('Ver votação','#registro/vote/'+encodeURIComponent(row.data.voteId)):null,save(row.title,path,row)),
    el('p',{class:'dev-context'},'ID '+row.id+' · '+row.field+' · '+row.collector_version+' · SHA-256 '+row.sha256)))
  return toggle
}

function filterForm(params,href){
  const fields=[['q','Buscar palavra','search'],['from','De','date'],['to','Até','date']]
  const applied=fields.filter(([key])=>params.get(key))
  const form=el('form',{class:'filters'},...fields.map(([key,label,type])=>el('label',{},label,
    el('input',{name:key,type,maxlength:120,value:params.get(key)||''}))),el('button',{type:'submit'},'Aplicar filtros'))
  form.onsubmit=event=>{
    event.preventDefault()
    const query=new URLSearchParams([...new FormData(form)].filter(([,v])=>v))
    if(query.get('from')&&query.get('to')&&query.get('from')>query.get('to')){
      form.elements.to.setCustomValidity('A data final deve ser igual ou posterior à inicial.')
      form.elements.to.reportValidity()
      return
    }
    location.hash=href(query)
  }
  form.oninput=()=>form.elements.to.setCustomValidity('')
  return el('div',{class:'connection-filters'},
    el('details',{},el('summary',{},icon('search'),'Filtrar por palavra ou data'),form),
    applied.length?el('p',{},applied.map(([key,label])=>key==='q'?'“'+params.get(key)+'”':label+' '+brDate(params.get(key))).join(' · '),
      ' ',link('Limpar filtros',href(new URLSearchParams()))):null)
}

export function connections({content,person,params,signal,portrait}){
  const base='#politician/'+encodeURIComponent(person.id)+'/grafo'
  const filters=new URLSearchParams()
  for(const key of ['q','from','to'])if(params.get(key))filters.set(key,params.get(key))
  let chosen=kinds.includes(params.get('kind'))||params.has('page')
  let current=kinds.includes(params.get('kind'))?params.get('kind'):'expense'
  const initialKind=current
  const initialPage=/^[1-9]\d{0,4}$/.test(params.get('page'))&&Number(params.get('page'))<=40000?Number(params.get('page')):1
  const href=(query=filters,kind=current,page=1)=>{
    const next=new URLSearchParams(query)
    next.set('kind',kind)
    if(page>1)next.set('page',page)
    return base+'?'+next
  }
  const output=el('section',{class:'connection-results',id:'connection-results','aria-labelledby':'connection-heading'})
  const options=el('div',{class:'connection-branches',role:'group','aria-label':'Escolha um assunto'})
  const cards=new Map()
  const cache=new Map()
  const tree=el('div',{class:'connection-tree'},el('div',{class:'connection-person'},
    person.data?.photo?portrait(person,true):initials(person),
    el('div',{},el('strong',{},person.title),el('span',{},[partyLabel(person.data),person.data?.uf].filter(Boolean).join(' · ')))),options,
    el('p',{class:'connection-note'},el('strong',{},'Cobertura parcial. '),'Os números contam apenas os registros disponíveis nesta consulta.'))
  const board=el('div',{class:'connection-map'},tree,output)
  content.classList.add('connections')
  content.append(el('div',{class:'connection-intro'},el('h2',{},'O que você quer saber?'),
    filterForm(params,q=>href(q))),board)
  const returnToMenu=button('Voltar aos assuntos',()=>{
    cards.get(current).focus({preventScroll:true})
    tree.scrollIntoView({block:'start'})
  },'connection-return')

  function render(move=false){
    const kind=current
    const page=kind===initialKind?initialPage:1
    const url=href(filters,kind,page)
    for(const [key,choice] of cards)choice.setAttribute('aria-pressed',String(key===kind))
    const restoreFocus=output.contains(document.activeElement)
    const title=el('h3',{id:'connection-heading',tabindex:'-1'},paths[kind].title)
    const status=el('p',{role:'status'},'Carregando registros…')
    output.replaceChildren(el('div',{class:'connection-heading'},title,returnToMenu),status)
    if(restoreFocus)title.focus({preventScroll:true})
    if(move){
      history.replaceState(history.state,'',url)
      if(matchMedia('(max-width: 52rem)').matches||output.getBoundingClientRect().top<0){
        title.focus({preventScroll:true})
        output.scrollIntoView({block:'start'})
      }
    }
    const result=cache.get(kind)
    if(!result)return
    if(result.error){
      status.textContent='Não foi possível consultar estes registros agora.'
      output.append(button('Tentar novamente',()=>load(kind)))
      return
    }
    const {total,rows,backup,omitted}=result
    const start=(page-1)*25
    status.textContent=paths[kind].guide
    if(backup)output.append(el('p',{class:'notice'},'Cópia de contingência de '+backup+'.'))
    if(omitted)output.append(el('p',{class:'notice'},count(omitted)+(omitted===1?' sem referência suficiente foi ocultado.':' sem referência suficiente foram ocultados.')))
    const list=el('div',{class:'connection-list'})
    const navigation=el('div',{class:'connection-actions'})
    output.append(list,navigation)
    if(!rows.length)list.append(el('p',{},'Nenhum registro com fonte disponível nesta página. Isso não significa que não houve atividade.'))
    let shown=0
    function more(){
      const items=rows.slice(shown,shown+5).map(entry)
      list.append(...items)
      if(shown&&items.length)items[0].querySelector('summary').focus()
      shown+=items.length
      navigation.replaceChildren()
      if(shown<rows.length)navigation.append(button('Mostrar mais '+Math.min(5,rows.length-shown),more))
      if(page>1)navigation.append(link('Página anterior',href(filters,kind,page-1),'button'))
      if(shown===rows.length&&start+25<total)navigation.append(link('Próxima página',href(filters,kind,page+1),'button'))
    }
    more()
    output.append(el('p',{class:'connection-coverage'},'Página '+page+' · '+count(total)+' na consulta.'))
    const actions=el('div',{class:'connection-actions'},save(paths[kind].title+' · '+person.title,url),
      link('ObservaWorkspace','#workspace'),link('Comparar','#comparar?a='+encodeURIComponent(person.id)))
    if(rows.length)actions.append(button('Exportar grafo JSON',()=>download('observagraph',graphData(person,rows))),
      button('Exportar página',()=>download('observabr-referencias',rows.map(row=>reference({row})))))
    output.append(el('details',{class:'connection-tools'},el('summary',{},'Salvar, comparar ou exportar'),
      el('p',{},'A exportação inclui todos os registros com fonte desta página, inclusive os que ainda não foram abertos.'),actions))
  }

  async function load(kind){
    const query=new URLSearchParams(filters)
    query.set('owner',person.id)
    query.set('kind',kind)
    if(kind==='ballot')query.set('includeVoting','1')
    if(kind===initialKind&&initialPage>1)query.set('page',initialPage)
    const counter=cards.get(kind).querySelector('small')
    counter.textContent='Consultando…'
    cache.delete(kind)
    if(kind===current)render()
    try{
      let backup
      const result=await read('/api/records?'+query,signal,at=>{backup=brDate(at)})
      if(signal.aborted)return
      if(!Number.isSafeInteger(result.total)||result.total<0)throw Error('Invalid total')
      const rows=result.items.filter(row=>row?.kind===kind&&hasEvidence(row,person))
      cache.set(kind,{rows,total:result.total,backup,omitted:result.items.length-rows.length})
      counter.textContent=count(result.total)
    }catch{
      if(signal.aborted)return
      cache.set(kind,{error:true})
      counter.textContent='Consulta indisponível'
    }
    if(kind===current)render()
  }

  for(const [kind,info] of Object.entries(paths)){
    const choice=el('button',{type:'button','aria-controls':output.id,onclick:()=>{
      chosen=true
      if(current===kind){
        output.querySelector('h3').focus({preventScroll:true})
        if(matchMedia('(max-width: 52rem)').matches||output.getBoundingClientRect().top<0)output.scrollIntoView({block:'start'})
        return
      }
      current=kind
      render(true)
    }},
      icon(info.icon),el('span',{},info.question,el('small',{})),el('span',{class:'connection-arrow','aria-hidden':'true'},'→'))
    options.append(el('div',{class:'connection-branch'},choice))
    cards.set(kind,choice)
  }
  // Keep navigation available while each subject loads independently.
  void Promise.all(kinds.map(load)).then(()=>{
    if(signal.aborted||chosen||cache.get(current)?.total!==0)return
    const available=kinds.find(key=>cache.get(key)?.rows?.length)
    if(available){current=available;render()}
  })
}
