const states = {
  AC:'Acre', AL:'Alagoas', AP:'Amapá', AM:'Amazonas', BA:'Bahia', CE:'Ceará',
  DF:'Distrito Federal', ES:'Espírito Santo', GO:'Goiás', MA:'Maranhão',
  MT:'Mato Grosso', MS:'Mato Grosso do Sul', MG:'Minas Gerais', PA:'Pará',
  PB:'Paraíba', PR:'Paraná', PE:'Pernambuco', PI:'Piauí', RJ:'Rio de Janeiro',
  RN:'Rio Grande do Norte', RS:'Rio Grande do Sul', RO:'Rondônia', RR:'Roraima',
  SC:'Santa Catarina', SP:'São Paulo', SE:'Sergipe', TO:'Tocantins'
}
const fold = text => text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
const directory = 'registros/politician'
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
  const state=Object.entries(states).find(([uf,name])=>term.toUpperCase()===uf||fold(term)===fold(name))
  if(state) return [directory,{uf:state[0]}]
  const party=/^partido\s+([a-z0-9-]{2,20})$/i.exec(term)
  if(party) return [directory,{party:party[1].toUpperCase()}]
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
    'Projetos sobre educação','Votações','Despesas','Candidaturas']
    .filter(label=>fold(label).includes(part)).slice(0,4)
}
