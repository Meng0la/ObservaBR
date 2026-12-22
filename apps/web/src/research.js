import {el,link,button,read,brDate,digits} from './ui.js'
import {states} from './search.js'
import {partyLabel} from './directory.js'
import {workspace,save,download} from './notebook.js'

const routes={resumo:'Resumo de despesas',expense:'Despesas',ballot:'Votos nominais',proposal:'Proposições',acervo:'Acervo',timeline:'Linha do tempo',grafo:'ObservaGraph',radar:'ObservaRadar'}
const years=['2026','2025','2024','2023']
const destination=(person,section,params)=>{
  const filters=new URLSearchParams()
  for(const key of ['from','to'])if(params.get(key))filters.set(key,params.get(key))
  if(section==='resumo')return '#assistente?'+new URLSearchParams({id:person.id,year:params.get('from')?.slice(0,4)||''})
  if(params.get('topic'))filters.set(section==='ballot'?'topic':'q',params.get('topic'))
  return '#politician/'+encodeURIComponent(person.id)+'/'+section+(filters.size?'?'+filters:'')
}
const header=(title,description)=>el('header',{class:'intro'},el('div',{},el('span',{class:'eyebrow'},'ObservaBR Intelligence'),el('h1',{},title),el('p',{},description)))
const identity=p=>p.title+' · '+partyLabel(p.data)+' · '+(p.data?.uf||'UF indisponível')+' · ID '+p.id
function chooser(params,section){
  const state=el('select',{name:'uf'},el('option',{value:''},'Todas'),...Object.entries(states).map(([uf,name])=>el('option',{value:uf},name)))
  state.value=params.get('uf')||''
  const target=el('select',{name:'section'},...Object.entries(routes).map(([k,v])=>el('option',{value:k},v)))
  target.value=section
  const form=el('form',{class:'filters'},el('label',{},'Nome parlamentar',el('input',{name:'q',type:'search',maxlength:120,value:params.get('q')||''})),
    el('label',{},'Estado ou DF',state),el('label',{},'Consultar',target),el('button',{type:'submit'},'Buscar'))
  form.onsubmit=e=>{
    e.preventDefault()
    const filters=new URLSearchParams([...new FormData(form)].filter(([,v])=>v))
    for(const key of ['from','to','topic'])if(params.get(key))filters.set(key,params.get(key))
    filters.set('buscar','1')
    location.hash='#investigar?'+filters
  }
  return form
}
async function investigate(main,params,signal){
  const section=Object.hasOwn(routes,params.get('section'))?params.get('section'):'acervo'
  const box=el('div',{class:'intel-list'})
  main.replaceChildren(header('Investigar um representante','Escolha a pessoa pelo nome, estado, partido e identificador da Câmara. Nomes iguais podem representar pessoas diferentes.'),
    chooser(params,section),el('div',{class:'actions'},link('Limpar consulta','#investigar'),link('Comparar representantes','#comparar'),
      link('ObservaWorkspace','#workspace'),link('Guia de fiscalização','#guia')),box)
  if(params.get('from')||params.get('topic'))box.append(el('p',{},[params.get('topic'),params.get('from')&&brDate(params.get('from'))+' a '+brDate(params.get('to'))].filter(Boolean).join(' · ')))
  if(!params.get('q')&&!params.get('uf')&&!params.has('buscar'))return
  const query=new URLSearchParams({kind:'politician'})
  for(const k of ['q','uf','page'])if(params.get(k))query.set(k,params.get(k))
  const progress=el('p',{role:'status'},'Consultando o diretório…')
  box.append(progress)
  const result=await read('/api/records?'+query,signal)
  if(signal.aborted)return
  progress.textContent=result.total?digits.format(result.total)+' registros no diretório. Confira a identidade antes de continuar.':'Sem correspondência no índice. Tente outro nome ou retire o filtro de estado.'
  for(const p of result.items){
    box.append(el('article',{},el('h2',{},link(p.title,'#politician/'+encodeURIComponent(p.id))),
      el('p',{},identity(p)),el('div',{class:'actions'},link('Abrir '+routes[section],destination(p,section,params),'button'),
        link('Comparar','#comparar?a='+encodeURIComponent(p.id)),save(p.title,'#politician/'+encodeURIComponent(p.id),p))))
  }
  const page=Number(result.page||1)
  for(const n of [page-1,page+1])if(n>0&&(n<page||page*25<result.total)){
    const next=new URLSearchParams(params)
    next.set('page',n)
    box.append(link(n<page?'Anterior':'Próxima','#investigar?'+next,'button'))
  }
}
async function compare(main,params,signal){
  const year=years.includes(params.get('year'))?params.get('year'):years[0]
  const select=el('select',{name:'year'},...years.map(y=>el('option',{},y)))
  select.value=year
  const inputs=['a','b'].map((k,i)=>el('label',{},'ID da Câmara '+(i+1),el('input',{required:'',inputmode:'numeric',name:k,
    pattern:'[0-9]{1,10}',value:params.get(k)||'',maxlength:10})))
  const form=el('form',{class:'filters'},...inputs,el('label',{},'Ano',select),el('button',{type:'submit'},'Comparar'))
  form.onsubmit=e=>{e.preventDefault();location.hash='#comparar?'+new URLSearchParams(new FormData(form))}
  const box=el('section',{class:'intel-list'})
  main.replaceChildren(header('Comparar representantes','Contagens de registros na mesma janela anual. Períodos de exercício e cobertura podem variar. Sem ranking ou medida de produtividade.'),
    form,link('Encontrar IDs no diretório','#registros/politician'),box)
  const ids=['a','b'].map(k=>params.get(k))
  if(!ids.every(id=>/^[1-9]\d{0,9}$/.test(id)))return
  if(ids[0]===ids[1]){box.append(el('p',{},'Escolha dois representantes diferentes.'));return}
  box.append(el('p',{role:'status'},'Consultando os dois cadastros…'))
  const people=await Promise.all(ids.map(id=>read('/api/records/politician/'+id,signal)))
  if(signal.aborted)return
  const period=new URLSearchParams({from:year+'-01-01',to:year+'-12-31'})
  if(people.some((p,i)=>String(p.id)!==ids[i]||!p.data.legislature||p.data.rosterMode==='period')||
    people[0].data.legislature!==people[1].data.legislature){
    box.replaceChildren(el('p',{},'Os cadastros não comprovam a mesma legislatura atual. Comparação indisponível.'));return
  }
  box.replaceChildren(el('p',{class:'notice'},'Legislatura '+people[0].data.legislature+' · '+year+' · Cobertura parcial. As despesas contam documentos, inclusive pendências. Não representam valores pagos.'))
  const report=[]
  for(const kind of ['expense','ballot','proposal']){
    const line=el('article',{},el('h2',{},routes[kind]))
    box.append(line)
    for(const person of people){
      const query=new URLSearchParams(period)
      query.set('owner',person.id)
      query.set('kind',kind)
      let total=null,backup
      try{
        const result=await read('/api/records?'+query,signal,at=>{backup=brDate(at)})
        if(Number.isSafeInteger(result.total)&&result.total>=0)total=result.total
      }catch{if(signal.aborted)return}
      if(signal.aborted)return
      line.append(el('div',{class:'compare-line'},link(identity(person),destination(person,kind,period)),
        el('strong',{class:'mono'},total===null?'Indisponível':total?digits.format(total):'Sem registro no índice'),
        backup?el('small',{},'Cópia de '+backup):null))
      report.push({kind,id:person.id,name:person.title,total,source:'/api/records?'+query,backup})
    }
  }
  box.append(button('Exportar comparação',()=>download('comparacao',{year,coverage:'Parcial, sem normalização por tempo de exercício',report})))
}
const lessons=[
  ['Como conferir uma despesa?','A cota parlamentar cobre gastos do mandato. Compare competência, data do documento, valor bruto, glosa e valor líquido. Uma pendência fica fora dos totais.','Abrir despesas','#registros/expense'],
  ['O que significa um voto?','Uma decisão pode tratar da urgência ou de uma emenda. Confira o objeto antes de interpretar o voto como posição sobre o texto inteiro.','Conferir votações','#registros/vote'],
  ['Como acompanhar uma proposta?','Leia a ementa, compare o texto original com as alterações e confira a tramitação. Apresentação não significa aprovação.','Consultar projetos','#registros/proposal'],
  ['Orçamento, emendas e controle','Uma emenda propõe mudar o orçamento. Autorização, empenho, liquidação e pagamento são etapas distintas. O TCU auxilia o Congresso no controle externo dos recursos federais.','Consultar limites do acervo','#fontes'],
  ['Como interpretar uma menção?','Uma menção pode se referir a um homônimo. Uma investigação apura fatos. Uma denúncia formal apresenta uma acusação. Uma condenação depende de decisão judicial e pode admitir recurso. Confira a data e o desfecho antes de citar.','Conhecer a metodologia','#metodologia']
]
export async function toolsPage({main,page,params,signal}){
  if(page==='assistente'||page==='contestacao'){
    const {assist}=await import('./assistance.js')
    if(!signal.aborted)await assist(main,page,params,signal)
    return
  }
  if(page==='workspace')return workspace(main,signal)
  if(page==='investigar')return investigate(main,params,signal)
  if(page==='comparar')return compare(main,params,signal)
  if(page==='fora-cobertura')return main.replaceChildren(header('O índice não permite concluir isso',params.get('q')||'Consulta fora da cobertura.'),
    el('p',{},'O acervo atual não comprova promessas, pagamentos a empresas, emendas orçamentárias, decisões administrativas ou efeitos individuais de uma lei.'),
    link('Ver fontes e limites','#fontes'),link('Ler as propostas','#registros/proposal'),link('Consultar despesas declaradas','#registros/expense'))
  if(page==='desenvolvedor')return main.replaceChildren(header('API e evidências','Leitura pública. Cada página contém até 25 registros. Use o Explorer na ficha para conferir supressões e revisões.'),
    el('div',{class:'intel-list'},...['summary','coverage','records?kind=proposal','records?kind=ballot&format=json','records?kind=expense&format=csv'].map(path=>el('article',{},link('GET /api/'+path,'/api/'+path)))),
    el('p',{},'Em /api/records use kind, owner, q, from, to e page. O hash SHA-256 identifica os bytes coletados. Ele não atesta a veracidade do conteúdo.'),
    link('Escolher parlamentar para abrir o Explorer','#registros/politician'))
  main.replaceChildren(header('Como fiscalizar um representante','Do registro à fonte, confira cada etapa antes de compartilhar.'),
    el('div',{class:'intel-list'},...lessons.map(([title,text,label,href])=>el('article',{},el('h2',{},title),el('p',{},text),link(label,href)))),
    link('Entenda o Brasil','#entenda'),link('Solicitar correção','#correcao'))
}
