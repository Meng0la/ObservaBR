import {el,link} from './ui.js'
import './intelligence.css'

const modes={
  'Cidadão':[['Fiscalizar passo a passo','guia'],['Comparar','comparar']],
  'Investigador':[['Investigar','investigar'],['Comparar','comparar'],['ObservaWorkspace','workspace']],
  'Desenvolvedor':[['API e metadados','desenvolvedor'],['Ver registros','pesquisa'],['Cobertura','fontes']]
}
let active='Cidadão'
try{
  const saved=localStorage.getItem('observabr-mode')
  if(Object.hasOwn(modes,saved))active=saved
}catch{}

export function modeBar(){
  const select=el('select',{'aria-label':'Modo de navegação'},...Object.keys(modes).map(name=>el('option',{},name)))
  const links=el('div',{class:'actions'})
  function update(){
    select.value=active
    document.documentElement.dataset.mode=active
    links.replaceChildren(...modes[active].map(([label,path])=>link(label,'#'+path)))
    if(active==='Desenvolvedor'&&location.hash.startsWith('#politician/')){
      links.append(link('API Explorer',location.hash.split('/').slice(0,2).join('/').split('?')[0]+'/fontes'))
    }
    if(active==='Investigador'&&location.hash.startsWith('#politician/')){
      const base=location.hash.split('/').slice(0,2).join('/').split('?')[0]
      links.append(link('Abrir acervo',base+'/acervo'))
    }
  }
  select.onchange=()=>{
    active=select.value
    try{localStorage.setItem('observabr-mode',active)}catch{}
    update()
  }
  update()
  return el('nav',{class:'mode-bar','aria-label':'Ferramentas do ObservaBR'},el('label',{},'Modo',select),links)
}
