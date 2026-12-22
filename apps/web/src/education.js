import './education.css'
import {el,link,sourceLink} from './ui.js'
import {educationSources,powers,federation,offices,lawSteps,glossary,quiz} from './education-data.js'

const officeById=id=>offices.find(office=>office.id===id)
const sourceList=(...ids)=>el('aside',{class:'learn-sources','aria-label':'Referências oficiais'},el('strong',{},'Para conferir'),...ids.map(id=>sourceLink(educationSources[id].label,educationSources[id].url)))
const crumb=(label,path)=>el('nav',{class:'learn-crumb','aria-label':'Você está em'},link('Entenda o Brasil','#entenda'),el('span',{'aria-hidden':'true'},'/'),path?link(label,'#entenda/'+path):el('span',{},label))
const heading=(eyebrow,title,deck)=>el('header',{class:'learn-heading'},el('p',{class:'eyebrow'},eyebrow),el('h1',{},title),el('p',{class:'learn-deck'},deck))
const callout=(title,text)=>el('aside',{class:'learn-callout'},el('strong',{},title),el('p',{},text))

function hub(main){
 const chapters=[
  ['poderes','Quem faz o quê?','Os três poderes sem juridiquês.'],
  ['federacao','Quem cuida de onde?','União, estados, municípios e Distrito Federal.'],
  ['cargos','Cargos políticos','O que cada pessoa eleita pode — e não pode — fazer.'],
  ['comparar','Comparar cargos','Coloque dois cargos lado a lado.'],
  ['leis','Como nasce uma lei','Acompanhe o caminho de uma ideia até a publicação.'],
  ['dicionario','Dicionário político','Traduções curtas para palavras comuns na política.'],
  ['cobrar','De quem eu devo cobrar?','Teste situações do cotidiano e descubra o primeiro caminho.']
 ]
 main.replaceChildren(heading('Educação cívica','Entenda o Brasil','Política parece complicada quando começa pelas palavras difíceis. Aqui, ela começa por situações que fazem parte da sua vida.'),
  el('section',{class:'learn-opening'},el('p',{class:'learn-lead'},'Uma rua sem luz. Uma escola com problema. Uma lei em debate. Cada assunto tem um caminho — e saber o caminho ajuda a cobrar melhor.'),
   el('div',{class:'actions'},link('Começar pelo questionário','#entenda/cobrar','button'),link('Fiscalizar passo a passo','#guia'))),
  el('section',{class:'learn-index','aria-label':'Capítulos'},...chapters.map(([path,title,text],index)=>el('a',{href:'#entenda/'+path,class:'learn-chapter'},el('span',{class:'learn-number'},String(index+1).padStart(2,'0')),el('h2',{},title),el('p',{},text)))),
  callout('Um cuidado importante','As responsabilidades podem ser compartilhadas e mudar conforme o serviço. Este módulo oferece um primeiro caminho, não substitui a Constituição, a lei local ou o canal oficial.'),
  sourceList('constitution','offices','process'))
}

function powersPage(main){
 const detail=el('div',{class:'power-detail',role:'region','aria-live':'polite'})
 const show=power=>{
  detail.replaceChildren(el('p',{class:'eyebrow'},power.verb),el('h2',{},power.name),el('p',{class:'learn-lead'},power.summary),el('dl',{class:'learn-facts'},el('dt',{},'Exemplo cotidiano'),el('dd',{},power.example),el('dt',{},'Quem está aqui'),el('dd',{},power.who)))
  for(const button of buttons)button.setAttribute('aria-pressed',button.dataset.power===power.id?'true':'false')
 }
 const buttons=powers.map(power=>el('button',{type:'button',class:'power-tab','data-power':power.id,onclick:()=>show(power)},el('span',{},power.verb),power.name))
 show(powers[0])
 main.replaceChildren(crumb('Três poderes','poderes'),heading('Quem faz o quê?','Três poderes, três trabalhos','Eles são separados para que o poder não fique concentrado em uma só instituição.'),
  el('section',{class:'power-explorer'},el('div',{class:'power-tabs','aria-label':'Escolha um poder'},...buttons),detail),
  callout('Separados, mas conectados','Um poder pode controlar ou participar de decisões do outro dentro das regras constitucionais. Isso é parte do sistema de freios e contrapesos.'),sourceList('constitution'))
}

function federationPage(main){
 main.replaceChildren(crumb('Federação','federacao'),heading('Quem cuida de onde?','O Brasil tem mais de um nível de governo','União, estados, Distrito Federal e municípios têm autonomia. Um não é simplesmente o “chefe” do outro.'),
  el('section',{class:'federation-grid'},...federation.map(item=>el('article',{class:'federation-card',id:item.id},el('p',{class:'eyebrow'},item.scale),el('h2',{},item.name),el('ul',{},...item.examples.map(example=>el('li',{},example))),el('dl',{class:'learn-facts compact'},el('dt',{},'Executivo'),el('dd',{},item.executive),el('dt',{},'Legislativo'),el('dd',{},item.legislative))))),
  callout('Na prática, pode haver parceria','Saúde, educação e meio ambiente, por exemplo, podem envolver mais de um nível de governo. Antes de concluir que “ninguém fez”, confira qual órgão mantém aquele serviço.'),sourceList('constitution'))
}

function officeCards(){
 return el('section',{class:'office-list'},...offices.map(office=>el('a',{href:'#entenda/cargo/'+office.id,class:'office-card'},el('p',{class:'eyebrow'},office.sphere+' · '+office.power),el('h2',{},office.name),el('p',{},office.represents),el('span',{class:'text-link'},'Entender este cargo'))))
}
function officesPage(main){
 main.replaceChildren(crumb('Cargos políticos','cargos'),heading('Quem você elege?','Cargos têm tarefas diferentes','Eleger alguém para um cargo não dá a essa pessoa poder sobre todas as áreas do governo.'),officeCards(),callout('Cargo não é pessoa','As regras valem para qualquer ocupante, partido ou eleição. Aqui explicamos a função institucional, não avaliamos quem exerce o mandato.'),sourceList('offices','localOffices'))
}
function officePage(main,id){
 const office=officeById(id)
 if(!office)return false
 main.replaceChildren(crumb('Cargos políticos','cargos'),heading(office.sphere+' · '+office.power,office.name,office.represents),
  el('section',{class:'office-detail'},el('div',{},el('p',{class:'eyebrow'},'O que faz'),el('ul',{class:'check-list'},...office.does.map(item=>el('li',{},item)))),el('div',{},el('p',{class:'eyebrow'},'O que não faz sozinho'),el('ul',{class:'plain-list'},...office.not.map(item=>el('li',{},item))))),
  el('dl',{class:'office-meta'},el('div',{},el('dt',{},'Esfera'),el('dd',{},office.sphere)),el('div',{},el('dt',{},'Poder'),el('dd',{},office.power)),el('div',{},el('dt',{},'Mandato'),el('dd',{},office.term))),
  callout('Um exemplo',office.example),el('div',{class:'actions'},link('Comparar com outro cargo','#entenda/comparar?primeiro='+office.id,'button'),link('Ver todos os cargos','#entenda/cargos')),sourceList(office.source,'constitution'))
 return true
}

function comparePage(main,params){
 const first=el('select',{'aria-label':'Primeiro cargo'},...offices.map(o=>el('option',{value:o.id},o.name)))
 const second=el('select',{'aria-label':'Segundo cargo'},...offices.map(o=>el('option',{value:o.id},o.name)))
 first.value=officeById(params.get('primeiro'))?.id||'prefeito';second.value=officeById(params.get('segundo'))?.id||'vereador'
 const result=el('div',{class:'compare-result','aria-live':'polite'})
 const render=()=>{
  const selected=[officeById(first.value),officeById(second.value)]
  result.replaceChildren(...selected.map(office=>el('article',{class:'compare-column'},el('p',{class:'eyebrow'},office.sphere+' · '+office.power),el('h2',{},office.name),el('p',{},office.represents),el('h3',{},'Faz'),el('ul',{},...office.does.map(item=>el('li',{},item))),el('h3',{},'Não faz sozinho'),el('ul',{},...office.not.map(item=>el('li',{},item))))))
 }
 first.onchange=render;second.onchange=render;render()
 main.replaceChildren(crumb('Comparador','comparar'),heading('Compare sem confundir','Dois cargos, lado a lado','Escolha cargos para ver esfera, poder e responsabilidades.'),el('form',{class:'compare-controls',onsubmit:event=>event.preventDefault()},el('label',{},'Primeiro cargo',first),el('span',{'aria-hidden':'true'},'×'),el('label',{},'Segundo cargo',second)),result,sourceList('offices','localOffices'))
}

function lawsPage(main){
 main.replaceChildren(crumb('Criação de leis','leis'),heading('Da ideia à regra','Como nasce uma lei federal','Este é o caminho simplificado de um projeto de lei ordinária. Outros tipos de proposta podem seguir regras diferentes.'),
  el('ol',{class:'law-flow'},...lawSteps.map((step,index)=>el('li',{},el('span',{class:'law-step'},String(index+1).padStart(2,'0')),el('div',{},el('h2',{},step.title),el('p',{},step.text))))),
  callout('Atenção ao atalho','“Foi aprovado” pode significar apenas que uma etapa terminou. Confira em qual casa, comissão ou plenário ocorreu a decisão e se ainda há revisão, sanção, veto ou publicação.'),sourceList('process','constitution'))
}

function dictionaryPage(main){
 const input=el('input',{type:'search',placeholder:'Ex.: veto, comissão, orçamento','aria-label':'Buscar no dicionário',maxlength:50})
 const count=el('p',{class:'stamp',role:'status'})
 const list=el('dl',{class:'dictionary-list'})
 const draw=()=>{
  const term=input.value.trim().toLocaleLowerCase('pt-BR')
  const matches=glossary.filter(([word,text])=>(word+' '+text).toLocaleLowerCase('pt-BR').includes(term))
  list.replaceChildren(...matches.flatMap(([word,text])=>[el('dt',{},word),el('dd',{},text)]))
  count.textContent=matches.length+' '+(matches.length===1?'termo encontrado':'termos encontrados')
 }
 input.oninput=draw;draw()
 main.replaceChildren(crumb('Dicionário','dicionario'),heading('Palavra difícil, explicação curta','Dicionário político','Busque um termo usado em notícias, sessões e documentos públicos.'),el('div',{class:'dictionary-search'},input,count),list,sourceList('glossary','senate','constitution'))
}

function quizPage(main){
 let index=0,score=0,answered=false
 const stage=el('section',{class:'quiz-stage','aria-live':'polite'})
 const progress=el('p',{class:'quiz-progress'})
 const draw=()=>{
  const item=quiz[index]
  progress.textContent=`Situação ${index+1} de ${quiz.length}`
  stage.replaceChildren(progress,el('h2',{},item.question),el('p',{},'Quem é o primeiro responsável político entre estas opções?'),el('div',{class:'quiz-options'},...item.options.map(id=>{
   const office=officeById(id)
   return el('button',{type:'button',disabled:answered?'':null,onclick:()=>answer(id)},office.name)
  })))
 }
 const answer=id=>{
  if(answered)return
  answered=true
  const item=quiz[index],correct=id===item.answer
  if(correct)score++
  stage.querySelectorAll('button').forEach(button=>button.disabled=true)
  stage.append(el('div',{class:'quiz-feedback '+(correct?'correct':'incorrect'),role:'status'},el('strong',{},correct?'Bom caminho.':'Quase — veja a diferença.'),el('p',{},item.explanation)),el('button',{type:'button',onclick:()=>{
   if(index===quiz.length-1){finish();return}
   index++;answered=false;draw()
  }},index===quiz.length-1?'Ver resultado':'Próxima situação'))
 }
 const finish=()=>stage.replaceChildren(el('p',{class:'eyebrow'},'Resultado'),el('h2',{},`${score} de ${quiz.length} caminhos identificados`),el('p',{class:'learn-lead'},'Mais importante que acertar tudo é saber onde confirmar. Use a ouvidoria do órgão, o portal oficial e o Legislativo responsável pela fiscalização.'),el('div',{class:'actions'},el('button',{type:'button',onclick:()=>{index=0;score=0;answered=false;draw()}},'Refazer'),link('Rever os cargos','#entenda/cargos')))
 draw()
 main.replaceChildren(crumb('De quem cobrar?','cobrar'),heading('Da reclamação ao órgão certo','De quem eu devo cobrar?','Teste situações comuns. Em casos reais, procure primeiro o canal oficial do órgão responsável e guarde o protocolo.'),stage,callout('Responsabilidade não é torcida','A resposta depende da esfera e do cargo, não do partido de quem ocupa a função. Alguns serviços são compartilhados; o questionário mostra o primeiro caminho mais comum.'),sourceList('constitution','offices','localOffices'))
}

export function renderEducation({main,segments,params}){
 const page=segments[0]||'inicio'
 if(page==='inicio')hub(main)
 else if(page==='poderes')powersPage(main)
 else if(page==='federacao')federationPage(main)
 else if(page==='cargos')officesPage(main)
 else if(page==='cargo'&&segments[1]){if(!officePage(main,segments[1]))hub(main)}
 else if(page==='comparar')comparePage(main,params)
 else if(page==='leis')lawsPage(main)
 else if(page==='dicionario')dictionaryPage(main)
 else if(page==='cobrar')quizPage(main)
 else hub(main)
}
