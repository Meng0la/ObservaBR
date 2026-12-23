import {el,link,button,empty,brDate,evidence,sourceLink} from './ui.js'

const guideUrl='https://www2.camara.leg.br/comunicacao/assessoria-de-imprensa/guia-para-jornalistas/votacao'
const glossaryUrl='https://bd.camara.leg.br/bd/bitstream/handle/bdcamara/36859/glossario_termos_legislativos2.pdf'
const voteIdPattern=/^[1-9]\d{0,13}-\d{1,10}$/

export function ballotGuide(){
  const terms=[
    ['Pauta','É a lista de assuntos previstos para uma sessão. Cada votação decide um ponto específico dessa pauta.'],
    ['Proposição','É uma matéria submetida à Câmara. A ementa é o resumo oficial do assunto de que ela trata.'],
    ['Requerimento','É um pedido formal. Por exemplo, um requerimento de urgência trata do ritmo de tramitação da matéria.'],
    ['Destaque','Separa uma parte do texto ou uma emenda para que seja votada à parte.'],
    ['Substitutivo','É uma proposta de texto que substitui a matéria em discussão.'],
    ['Voto nominal','Registra a posição de cada parlamentar. O resultado da votação é a decisão do órgão após apurar os votos.'],
    ['Abstenção e obstrução','A abstenção é registrada como uma categoria própria. A obstrução é um recurso regimental que pode adiar ou dificultar uma decisão.']
  ]
  return el('section',{class:'ballot-guide'},
    el('h2',{},'O que este deputado votou'),
    el('p',{},'Leia o objeto da votação junto com o voto. Um “Sim” pode apoiar um pedido de urgência, uma emenda ou o texto em discussão, conforme o item votado.'),
    el('details',{},el('summary',{},'Entenda pauta, requerimento e destaque'),
      el('dl',{class:'metadata'},...terms.flatMap(([name,definition])=>[el('dt',{},name),el('dd',{},definition)])),
      el('div',{class:'actions'},sourceLink('Guia de votação da Câmara',guideUrl),sourceLink('Glossário de termos legislativos',glossaryUrl))),
    el('p',{class:'coverage-note'},'A lista cobre os votos nominais indexados. A ausência de registro neste painel não comprova ausência do deputado na sessão.'))
}

export function objectExplanation(object){
  const label=object?.trim()||''
  if(/^requerimento de urgência\b/iu.test(label))return 'A decisão é sobre dar prioridade à tramitação da matéria.'
  if(/^requerimento\b/iu.test(label))return 'A decisão é sobre o pedido formal descrito pela Câmara.'
  if(/^(?:destaque\b|dvs\b)/iu.test(label))return 'A decisão trata separadamente da parte do texto ou da emenda indicada.'
  if(/^emenda\b/iu.test(label))return 'A decisão é sobre uma alteração proposta ao texto em discussão.'
  if(/^substitutivo\b/iu.test(label))return 'A decisão é sobre um texto alternativo apresentado para substituir a proposta em discussão.'
  if(/^parecer\b/iu.test(label))return 'A decisão é sobre a manifestação apresentada à comissão ou ao Plenário.'
}

export function citedObject(result){
  const match=result?.match(/^(?:aprovad[oa]s?|rejeitad[oa]s?)\s+(?:(?:o|a|os|as)\s+)?((?:requerimento|substitutivo|parecer|projeto de lei|emendas?|destaques?|redação final|medida provisória)\b.*)/iu)
  if(!match)return null
  // Keep the explicitly named subject of the official result and omit the tally.
  return match[1].split(/\s+com o seguinte resultado\b|\s+(?=(?:Sim|Não|Abstenção|Total|Quórum)\s*:)/iu,1)[0].replace(/[.:;\s]+$/u,'')
}

function excerpt(value,limit){
  return value.length>limit?value.slice(0,limit).trimEnd()+'…':value
}

export function deputyBallots(rows){
  if(!rows.length)return empty('Nenhum voto nominal indexado corresponde a esta consulta.')
  return el('ul',{class:'deputy-ballots','aria-label':'Votos do deputado com contexto'},
    ...rows.map(row=>{
      const voting=row.voting
      const voteId=typeof row.data?.voteId==='string'&&voteIdPattern.test(row.data.voteId)?row.data.voteId:null
      const vote=row.data?.vote||row.title||'Indisponível'
      const cited=voting?.object?null:citedObject(voting?.result)
      const object=voting?.object||cited
      const objectLabel=cited?'Objeto citado no resultado oficial':'O que foi votado'
      const heading=voting?.proposalLabel||(object?excerpt(object,1600):voteId?'Votação '+voteId:'Votação sem identificação')
      const details=voteId&&voting?link('Contexto da votação','#registro/vote/'+encodeURIComponent(voteId)+'/contexto'):
        voteId?sourceLink('Consultar votação na Câmara','https://dadosabertos.camara.leg.br/api/v2/votacoes/'+encodeURIComponent(voteId)):null
      const explanation=objectExplanation(object)
      const date=voting?.date?['Sessão em '+brDate(voting.date)]:row.date?['Voto registrado em '+brDate(row.date)]:[]
      if(voting?.body)date.push(voting.body)
      return el('li',{class:'deputy-ballot'},
        el('div',{class:'deputy-ballot-heading'},
          el('div',{},date.length?el('p',{class:'stamp'},date.join(' · ')):null,
            !voting?.proposalLabel&&object?el('p',{class:'stamp'},objectLabel):null,el('h3',{},heading)),
          el('p',{class:'deputy-ballot-choice'},'Voto do deputado',el('strong',{},vote))),
        el('dl',{class:'deputy-ballot-facts'},
          voting?.proposalLabel||!object?el('div',{},el('dt',{},objectLabel),
            el('dd',{},object?excerpt(object,1600):'Objeto não identificado nos dados disponíveis.')):null,
          explanation?el('div',{},el('dt',{},'Em termos simples'),el('dd',{},explanation)):null,
          voting?.proposalSummary?el('div',{},el('dt',{},'Sobre a proposição principal'),el('dd',{},excerpt(voting.proposalSummary,1200))):null,
          voting?.result?el('div',{},el('dt',{},'Resultado informado pela Câmara'),el('dd',{},excerpt(voting.result,1200))):null),
        el('div',{class:'actions'},details,button('Ver fonte original',()=>evidence(row),'source-button')))
    }))
}
