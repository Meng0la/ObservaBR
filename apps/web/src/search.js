export const states = {
  AC:'Acre', AL:'Alagoas', AP:'Amapá', AM:'Amazonas', BA:'Bahia', CE:'Ceará',
  DF:'Distrito Federal', ES:'Espírito Santo', GO:'Goiás', MA:'Maranhão',
  MT:'Mato Grosso', MS:'Mato Grosso do Sul', MG:'Minas Gerais', PA:'Pará',
  PB:'Paraíba', PR:'Paraná', PE:'Pernambuco', PI:'Piauí', RJ:'Rio de Janeiro',
  RN:'Rio Grande do Norte', RS:'Rio Grande do Sul', RO:'Rondônia', RR:'Roraima',
  SC:'Santa Catarina', SP:'São Paulo', SE:'Sergipe', TO:'Tocantins'
}
const fold = text => text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
const directory = 'registros/politician'
const stateCode = text => Object.entries(states).find(([uf,name])=>
  text.toUpperCase()===uf||fold(text)===fold(name))?.[0]
const categories = [
  [/^candidat(?:os?|as?|uras?)$/, 'candidatos'],
  [/^(?:despesas?|gastos?|ceap)$/, 'registros/expense'],
  [/^(?:votacao|votacoes)$/, 'registros/vote'],
  [/^(?:votos?)$/, 'registros/ballot'],
  [/^(?:projetos?|proposicao|proposicoes)$/, 'registros/proposal']
]

export function interpret(value) {
  const q=value.trim().replace(/\s+/g,' ')
  if(q.startsWith('"')&&q.endsWith('"')&&q.length>2)return ['pesquisa',{q:q.slice(1,-1)}]
  const question=/^quem me representa (?:em|no|na) (.+?)\??$/i.exec(q)
  if(question){
    const uf=stateCode(question[1])
    return uf?[directory,{uf}]:['pesquisa',{q}]
  }
  const subject=q.replace(/[?!]+$/,'').trim()
  if(fold(subject)==='quem me representa')return ['investigar',{}]
  const year=subject.match(/ (202[3-6])$/)?.[1]
  const phrase=year?subject.replace(/\s+(?:(?:em|de|no ano de) )?202[3-6]$/i,''):subject
  const dates=year?{from:year+'-01-01',to:year+'-12-31'}:{}
  if(/deputad[oa]s (?:do meu estado|da minha uf)$/.test(fold(phrase)))return ['investigar',{}]
  const byState=/^quem sao (?:os |as )?deputad[oa]s (?:de|do|da|em) (.+)$/.exec(fold(phrase))
  if(byState&&stateCode(byState[1]))return [directory,{uf:stateCode(byState[1])}]
  const patterns=[
    ['resumo',/^quanto (.+?) (?:gastou|declarou em despesas)$/i],
    ['ballot',/^como (.+?) votou(?: (?:em|sobre|no|na) (.+))?$/i],
    ['proposal',/^quais projetos (?:de lei )?(.+?) apresentou$/i],
    ['acervo',/^quais documentos (?:públicos |publicos )?mencionam (.+)$/i],
    ['expense',/^(?:gastos|despesas) (?:do deputado|da deputada) (.+)$/i]
  ]
  for(const [section,pattern] of patterns){
    const match=pattern.exec(phrase)
    if(match)return ['investigar',{q:match[1].replace(/^(?:(?:o|a) )?(?:deputad[ao] (?:federal )?)?/i,''),
      section,...dates,...(match[2]?{topic:match[2]}:{})}]
  }
  if(/^(?:quais )?projetos de lei(?: foram apresentados)?(?: sobre |$)/.test(fold(phrase))){
    return ['registros/proposal',{q:phrase.split(/ sobre /i)[1]||'',...dates}]
  }
  if(/emendas parlamentares|promessas eleitorais|decisoes administrativas|empresas receberam|muda na minha vida/.test(fold(phrase)))return ['fora-cobertura',{q}]
  if(year&&/^(?:votacoes|votos|projetos|proposicoes|despesas|gastos)\b/.test(fold(phrase))){
    const [path,filters]=interpret(phrase)
    return [path,{...filters,...dates}]
  }
  const words=q.split(' ')
  const first=fold(words[0])
  if(first==='parlamentar'&&words.length===1)return ['pesquisa',{q}]
  const deputy=/^(?:deputad[oa]s?|representantes?|parlamentar(?:es)?)$/.test(first)
  if(deputy){
    words.shift()
    if(/^federa(?:l|is)$/.test(fold(words[0]||''))) words.shift()
    if(/^(de|do|da|em)$/i.test(words[0])) words.shift()
  }
  const term=words.join(' ')
  const uf=stateCode(term)
  if(uf) return [directory,{uf}]
  const party=/^partido\s+([a-z0-9-]{2,20})(?: (?:em|no|na|de|do|da) (.+))?$/i.exec(term)
  if(party){
    const code=party[2]&&stateCode(party[2])
    if(party[2]&&!code)return ['pesquisa',{q}]
    return [directory,{party:party[1].toUpperCase(),...(code?{uf:code}:{})}]
  }
  if(deputy) return [directory,{q:term}]
  for(const [pattern,path] of categories){
    if(pattern.test(first)) {
      const rest=words.slice(1).join(' ').replace(/^(?:de|do|da|sobre|em) /i,'')
      return [path,{q:rest}]
    }
  }
  if(/^(?:pl|plp|pec|pdl|mpv)\s*\d/i.test(q)) return ['registros/proposal',{q:q.replace(/^([a-z]+)\s*/i,'$1 ')}]
  return ['pesquisa',{q}]
}

export function prompts(value){
  const part=fold(value.trim())
  if(part.length<2)return []
  return [...Object.values(states).map(name=>'Deputados de '+name),
    ...Object.values(states).map(name=>'Quem me representa em '+name+'?'),
    'Projetos sobre educação','Votações','Despesas','Candidaturas']
    .filter(label=>fold(label).includes(part)).slice(0,4)
}
