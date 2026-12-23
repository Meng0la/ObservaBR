import {el,link,button,read,evidence,brDate,singular} from './ui.js'
import {save,download} from './notebook.js'

const titles={acervo:'Acervo documental',timeline:'ObservaTimeline',radar:'ObservaRadar'}
const kinds=['proposal','ballot','expense']
const context={
  proposal:'Proposição vinculada no índice. A autoria deve ser conferida na ficha.',
  ballot:'Voto nominal registrado. O objeto pode ser um procedimento.',
  expense:'Despesa registrada. O fornecedor não é necessariamente o destinatário de um pagamento.'
}
const pathFor=row=>'#registro/'+row.kind+'/'+encodeURIComponent(row.id)
function relation(row){
  if(row.kind==='expense'&&row.data?.supplier&&/^\d{14}$/.test(row.data?.cnpj||'')){
    return ['Fornecedor informado',row.data.supplier,'cnpj:'+row.data.cnpj]
  }
  if(row.kind==='ballot'&&row.data?.voteId)return ['Voto registrado',row.data.voteId,'vote:'+row.data.voteId]
  return [singular[row.kind]+' vinculada',row.title,row.kind+':'+row.id]
}
function flags(rows){
  const seen=new Set()
  return rows.flatMap(row=>{
    const id=row.data?.documentId
    const key=id&&[row.owner,row.data.year,row.data.month,id].join('/')
    const reasons=[]
    if(row.financial_status==='pending')reasons.push('Valor pendente de conciliação entre fontes.')
    if(key&&seen.has(key))reasons.push('Identificador de documento repetido na competência. Verifique parcelas e estornos.')
    if(key)seen.add(key)
    return reasons.length?[{row,reasons}]:[]
  })
}
export function graphData(person,rows){
  return rows.map(row=>{
    const [type,target,id]=relation(row)
    return {origin:person.id,target,id,type,date:row.date,document:row.id,source:row.source_url,
      field:row.field,sha256:row.sha256,verified:row.verified_at,context:context[row.kind],status:'Vínculo do índice público',path:pathFor(row)}
  })
}
export function hasEvidence(r,person){
  return String(r.owner)===String(person.id)&&kinds.includes(r.kind)&&r.id&&
    /^https:\/\/(?:www|dadosabertos)\.camara\.leg\.br\//.test(r.source_url)&&/^[0-9a-f]{64}$/.test(r.sha256)&&
    r.field&&r.collected_at&&r.verified_at&&r.collector_version
}
export function reference({row,reasons=[]}){
  return {
    id:row.id,kind:row.kind,owner:row.owner,title:row.title,event:row.date,source:row.source_url,field:row.field,
    sha256:row.sha256,collected:row.collected_at,verified:row.verified_at,version:row.collector_version,reasons}
}

export async function archive({content,person,tab,params,signal}){
  const base='#politician/'+encodeURIComponent(person.id)+'/'+tab
  const query=new URLSearchParams({owner:person.id})
  for(const key of ['from','to','q','page'])if(params.get(key))query.set(key,params.get(key))
  const kind=tab==='radar'?'expense':params.get('kind')
  if(kinds.includes(kind))query.set('kind',kind)
  const form=el('form',{class:'filters'})
  const type=el('select',{name:'kind'},el('option',{value:''},'Todas'),...kinds.map(k=>el('option',{value:k},singular[k])))
  type.value=query.get('kind')||''
  if(tab==='radar')type.disabled=true
  form.append(el('label',{},'Termo no índice',el('input',{type:'search',name:'q',maxlength:120,value:query.get('q')||''})),
    el('label',{},'Categoria',type),...['from','to'].map((key,i)=>el('label',{},i?'Até':'De',el('input',{type:'date',name:key,value:query.get(key)||''}))),
    el('button',{type:'submit'},'Aplicar'))
  form.onsubmit=e=>{
    e.preventDefault()
    const next=new URLSearchParams([...new FormData(form)].filter(([,v])=>v))
    location.hash=base+(next.size?'?'+next:'')
  }
  const list=el('div',{class:'intel-list'})
  const state=el('p',{role:'status'},'Consultando o índice…')
  const action=el('div',{class:'actions'},save(titles[tab]+' · '+person.title,location.hash),link('ObservaWorkspace','#workspace'),
    link('Comparar','#comparar?a='+encodeURIComponent(person.id)))
  content.append(el('div',{class:'section-title'},el('h2',{},titles[tab]),action),form,state,list)
  let backup
  const result=await read('/api/records?'+query,signal,at=>{backup=brDate(at)})
  if(signal.aborted)return
  const rows=result.items.filter(r=>hasEvidence(r,person))
  const page=result.page||Number(query.get('page')||1)
  state.textContent='Cobertura parcial · Página '+page+' · '+rows.length+' registros com referência nesta página de '+result.total+' no índice.'+
    (backup?' Cópia de contingência de '+backup+'.':'')
  const entries=tab==='radar'?flags(rows):rows.map(row=>({row,reasons:[]}))
  if(!entries.length)list.append(el('p',{},tab==='radar'?'Nenhuma regra acionada nesta página. A verificação é parcial.':'Sem registros com evidência suficiente nesta página.'))
  if(tab==='radar')list.prepend(el('p',{class:'coverage-note'},'Triagem por pendência financeira ou repetição de documento na mesma competência e página. Revisão humana pendente. Sem conclusão sobre irregularidade.'))
  for(const {row,reasons} of entries){
    const item=el('article',{},el('p',{class:'eyebrow'},brDate(row.date)+' · '+singular[row.kind]),
      el('h3',{},link(row.title,pathFor(row))),
      reasons.length?el('p',{class:'notice'},'Registro que merece conferência. '+reasons.join(' ')):null,
      el('p',{},context[row.kind]),
      el('small',{},'Publicação · '+brDate(row.published_at)+' · Coleta · '+brDate(row.collected_at)+' · Verificação · '+brDate(row.verified_at)),
      el('div',{class:'actions'},button('Ver evidência',()=>evidence(row),'text-button'),
        save(row.title,pathFor(row),row),row.data?.voteId?link('Ver votação','#registro/vote/'+encodeURIComponent(row.data.voteId)):null))
    item.append(el('p',{class:'stamp dev-context'},'ID '+row.id+' · '+row.field+' · '+row.collector_version+' · SHA-256 '+row.sha256))
    if(tab==='timeline')item.classList.add('timeline-event')
    list.append(item)
  }
  const pager=el('div',{class:'actions'})
  for(const n of [page-1,page+1])if(n>=1&&(n<page||page*25<result.total)){
    const next=new URLSearchParams(params)
    next.set('page',n)
    pager.append(link(n<page?'Anterior':'Próxima',base+'?'+next,'button'))
  }
  if(rows.length)action.append(button('Exportar página',()=>download('observabr-referencias',entries.map(reference))))
  content.append(pager)
}
