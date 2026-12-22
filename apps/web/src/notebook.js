import {el,button,link,brDate,read} from './ui.js'
const key='observabr-notebook-1'
const safePath=hash=>typeof hash==='string'&&/^#[a-z]/.test(hash)&&hash.length<1400
export function download(name,data){
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
  const a=el('a',{href:url,download:name+'.json'})
  a.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
function entries(){
  try{
    const rows=JSON.parse(sessionStorage.getItem(key)||'[]')
    return rows.filter(r=>r&&safePath(r.path)&&typeof r.title==='string').slice(0,100)
  }catch{return []}
}
function store(rows){
  try{sessionStorage.setItem(key,JSON.stringify(rows));return true}catch{return false}
}
export function save(title,path,record){
  const action=button('Salvar na aba',()=>{
    const rows=entries()
    if(!rows.some(r=>r.path===path)){
      if(rows.length>=100){action.textContent='Limite de 100 itens';return}
      const item={path,title,added:new Date().toISOString(),group:'Pesquisa',note:''}
      if(record)Object.assign(item,{kind:record.kind,id:record.id,hash:record.sha256,source:record.source_url,
        field:record.field,verified:record.verified_at,date:record.date,version:record.collector_version})
      if(!safePath(path)||!store([item,...rows])){action.textContent='Armazenamento indisponível';return}
    }
    action.replaceWith(link('Abrir coleção','#workspace'))
  },'text-button')
  return action
}
export function workspace(main,signal){
  const box=el('section',{class:'intel-list'})
  const message=el('p',{role:'status'})
  const filter=el('select',{'aria-label':'Coleção'})
  const notes=el('input',{type:'checkbox'})
  const selected=()=>entries().filter(row=>!filter.value||filter.value===row.group)
  const replace=(row,patch)=>{
    const ok=store(entries().map(x=>x.path===row.path?{...x,...patch}:x))
    message.textContent=ok?'Atualizado nesta aba.':'Não foi possível salvar.'
    return ok
  }
  function draw(){
    const old=filter.value
    const names=[...new Set(entries().map(x=>x.group))]
    filter.replaceChildren(el('option',{value:''},'Todas as coleções'),...names.map(name=>el('option',{},name)))
    if(names.includes(old))filter.value=old
    box.replaceChildren()
    let checks=0
    for(const row of selected().sort((a,b)=>(b.date||b.added).localeCompare(a.date||a.added))){
      const group=el('input',{value:row.group,maxlength:60})
      const note=el('textarea',{rows:2,maxlength:2000})
      note.value=row.note
      note.oninput=()=>replace(row,{note:note.value})
      group.onchange=()=>{replace(row,{group:group.value.trim()||'Pesquisa'});draw()}
      const watch=el('select',{},el('option',{value:'0'},'Desativado'),el('option',{value:'1'},'Diário'),el('option',{value:'7'},'Semanal'))
      watch.value=String(row.days||0)
      watch.onchange=()=>{replace(row,{days:Number(watch.value)});draw()}
      const changes=el('p',{role:'status'})
      const item=el('article',{},link(row.title,row.path),el('p',{class:'stamp'},(row.date?'Evento · '+brDate(row.date):'Salvo em '+brDate(row.added))),
        row.hash?el('p',{class:'stamp'},'SHA-256 · '+row.hash):null,
        el('label',{},'Coleção',group),el('label',{},'Anotação privada',note),
        button('Remover',()=>{store(entries().filter(x=>x.path!==row.path));draw()},'text-button'))
      if(row.hash&&['politician','expense','proposal','vote','ballot'].includes(row.kind)){
        item.append(el('label',{},'Conferir ao abrir esta coleção',watch),changes)
        if(row.days&&checks<5&&Date.now()-(row.checked||0)>=row.days*86400000){
          checks++
          changes.textContent='Conferindo versão…'
          read('/api/records/'+row.kind+'/'+encodeURIComponent(row.id),signal).then(r=>{
            if(signal.aborted||!changes.isConnected)return
            const result=!r.sha256?'Versão indisponível':r.sha256===row.hash?'Mesma versão da fonte':'A fonte mudou. Confira a nova versão.'
            replace(row,{checked:Date.now(),result})
            changes.textContent=result
          }).catch(()=>{changes.textContent='Não foi possível verificar a fonte.'})
        }else if(row.days)changes.textContent=row.result||'Conferência pendente. Limite de cinco por abertura.'
      }
      box.append(item)
    }
    if(!box.childElementCount)box.append(el('p',{},'Abra o acervo de um representante para salvar registros ou consultas.'),link('Pesquisar representante','#investigar'))
  }
  filter.onchange=draw
  main.replaceChildren(el('h1',{},'ObservaWorkspace'),
    el('p',{},'Coleções privadas nesta aba. Fechar a aba pode apagar os dados. Acompanhamento opcional somente ao abrir a coleção, sem notificações externas.'),
    el('div',{class:'actions'},filter,el('label',{},notes,' Incluir anotações no arquivo'),
      button('Exportar coleção',()=>download('observabr-colecao',selected().map(({note,...r})=>notes.checked?{...r,note}:r))),
      button('Apagar tudo',()=>{if(confirm('Apagar todas as coleções desta aba?')&&store([]))draw()})),message,box)
  draw()
}
