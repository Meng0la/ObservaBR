import {el,link} from './ui.js'

const topics={
  politician:['O que faz um deputado federal?', 'Representa a população do estado ou do Distrito Federal, vota leis e fiscaliza o governo federal. Escolha a UF para consultar quem consta no índice.', 'cargo/deputado-federal'],
  expense:['O que é a CEAP?', 'A Cota para o Exercício da Atividade Parlamentar cobre despesas do mandato. A competência indica o mês ao qual o gasto foi atribuído. Confira o valor e a fonte em cada registro.', 'cargo/deputado-federal'],
  proposal:['O que é uma proposição?', 'É um projeto de lei ou outra proposta legislativa. A ementa é o resumo oficial. A tramitação mostra as etapas pelas quais a proposta passa.', 'leis'],
  vote:['Como interpretar uma votação?', 'Confira o que foi votado. Uma decisão sobre um pedido de urgência, por exemplo, não revela se o deputado apoia o texto inteiro. O voto nominal registra como cada parlamentar votou.', 'leis'],
  candidatos:['Candidatura, resultado ou mandato?', 'O registro mostra quem concorreu. O resultado informa a situação nas urnas. Para confirmar quem exerceu o mandato, consulte a Câmara. Este piloto cobre deputado federal no DF em 2022, com histórico parcial de 2018.', 'cargos'],
  pesquisa:['Como conferir uma informação?', 'Proveniência é a origem documentada da informação. Abra o registro, confira datas e fonte oficial. Quando disponível, o API Explorer mostra os campos públicos e indica supressões.', 'dicionario']
}
topics.ballot=topics.vote

export function guide(key){
  const [title,text,chapter]=topics[key]||topics.pesquisa
  return el('details',{class:'guide'},el('summary',{},title),el('p',{},text),
    el('div',{class:'actions'},link('Entenda o Brasil','#entenda/'+chapter),
      link('Dicionário político','#entenda/dicionario'),link('Metodologia','#metodologia')))
}

export function paths(){
  const questions=[
    ['Quem me representa?','registros/politician','Deputados por nome, partido ou estado'],
    ['Para onde vai o dinheiro público?','despesas','Despesas da cota parlamentar'],
    ['Como os parlamentares votam?','registros/vote','Votações e votos individuais'],
    ['Quais projetos estão em discussão?','registros/proposal','Propostas e etapas de tramitação'],
    ['Quem são os candidatos?','candidatos','Deputado federal no DF em 2022'],
    ['Como funciona a política brasileira?','entenda','Cargos, eleições e criação de leis']
  ]
  return el('nav',{class:'questions','aria-label':'Explore por pergunta'},
    ...questions.map(([title,path,hint])=>el('a',{href:'#'+path},
      el('div',{},title,el('small',{},hint)),el('span',{'aria-hidden':'true'},'→'))))
}

export function legislation(){
  return el('div',{class:'actions'},link('Projetos e outras proposições','#registros/proposal'),
    link('Votações','#registros/vote'),link('Votos nominais','#registros/ballot'),link('Como uma lei é aprovada?','#entenda/leis'))
}
