import {el,link,read,brDate,names} from './ui.js'
import {download} from './notebook.js'

export function annualHistory(rows,year){
  if(!Array.isArray(rows)||!/^202[3-6]$/.test(year))throw Error('Histórico inválido.')
  const months=new Set()
  let amount=0n,known=0,pending=0
  for(const row of rows){
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(row.month))throw Error('Competência inválida.')
    if(!row.month.startsWith(year+'-'))continue
    if(months.has(row.month)||!Number.isSafeInteger(row.pending)||row.pending<0)throw Error('Histórico inconsistente.')
    months.add(row.month)
    pending+=row.pending
    if(row.amount===null)continue
    const value=String(row.amount)
    if(!/^-?\d{1,25}(?:\.\d{1,2})?$/.test(value))throw Error('Formato monetário não reconhecido.')
    const [whole,part='']=value.replace('-','').split('.')
    amount+=(value.startsWith('-')?-1n:1n)*BigInt(whole+part.padEnd(2,'0'))
    known++
  }
  const abs=amount<0n?-amount:amount
  const formatted=(amount<0n?'-':'')+'R$ '+(abs/100n).toLocaleString('pt-BR')+','+String(abs%100n).padStart(2,'0')
  return {months:[...months].sort(),known,pending,subtotal:known?formatted:null}
}

function correction(main,params){
  const kind=params.get('kind'),id=params.get('id')
  if(!Object.hasOwn(names,kind)||!id||id.length>200)throw Error('Abra a correção pela evidência do registro.')
  const reason=el('select',{},...['Campo incorreto','Associação de identidade','Fonte atualizada','Privacidade ou restrição'].map(t=>el('option',{},t)))
  const field=el('input',{maxlength:120,required:''})
  const explanation=el('textarea',{maxlength:1500,required:'',rows:5})
  const form=el('form',{class:'intel-list'},el('article',{},el('label',{},'Motivo',reason),el('label',{},'Campo contestado',field),
    el('label',{},'Justificativa e referência pública',explanation),el('button',{type:'submit'},'Baixar pedido de revisão')))
  form.onsubmit=event=>{
    event.preventDefault()
    download('pedido-de-revisao',{kind,id,reason:reason.value,field:field.value,explanation:explanation.value,created:new Date().toISOString()})
  }
  main.replaceChildren(el('h1',{},'Contestar ou corrigir registro'),el('p',{},names[kind]+' · '+id),
    el('p',{},'Prepare o arquivo para encaminhar ao mantenedor por canal privado. Não inclua dados pessoais. O site não envia nem armazena este formulário.'),form,link('Política de correção','#correcao'))
}

export async function assist(main,page,params,signal){
  if(page==='contestacao')return correction(main,params)
  const id=params.get('id'),year=params.get('year')
  if(!/^[1-9]\d{0,12}$/.test(id))throw Error('Selecione o cadastro da Câmara antes de consultar.')
  const person=await read('/api/records/politician/'+id,signal)
  if(signal.aborted)return
  if(String(person.id)!==id||person.kind!=='politician')throw Error('Identidade não confirmada.')
  const years=el('div',{class:'actions'},...['2026','2025','2024','2023'].map(y=>link(y,'#assistente?'+new URLSearchParams({id,year:y}),'button')))
  main.replaceChildren(el('header',{class:'intro'},el('div',{},el('p',{class:'eyebrow'},'Consulta por competência'),
    el('h1',{},'Quanto consta em despesas?'),link(person.title+' · Câmara '+id,'#politician/'+id))),years)
  if(!/^202[3-6]$/.test(year)){main.append(el('p',{},'Selecione o ano da despesa.'));return}
  const url='/api/history/'+id
  let backup
  const rows=await read(url,signal,at=>{backup=brDate(at)})
  if(signal.aborted)return
  const result=annualHistory(rows,year)
  main.append(el('section',{class:'panel'},el('h2',{},year+' · '+(result.subtotal||'Sem valores disponíveis no índice')),
    el('p',{},'Subtotal parcial em '+result.known+' meses com valor disponível. '+result.pending+' lançamentos pendentes ficaram fora do cálculo.'),
    el('p',{class:'coverage-note'},'Somente valores conciliados ou coerentes com a API, incluindo estornos com o sinal publicado. Uma lacuna não significa gasto zero. O período de exercício não foi verificado.')),
    el('div',{class:'actions'},link('Conferir lançamentos','#politician/'+id+'/expense?year='+year),link('Histórico em JSON',url),link('Metodologia','#metodologia')))
  if(backup)main.append(el('p',{class:'notice'},'Cópia de contingência · '+backup))
  main.append(el('div',{class:'intel-list'},...result.months.map(month=>{
    const value=annualHistory(rows.filter(r=>r.month===month),year)
    return el('div',{class:'compare-line'},link('Competência '+month,'#politician/'+id+'/expense?year='+year+'&month='+Number(month.slice(-2))),
      el('strong',{class:'mono'},value.subtotal||'Sem valor disponível'),el('small',{},value.pending+' pendentes'))
  })))
}
