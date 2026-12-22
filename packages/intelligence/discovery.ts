import {createHash} from 'node:crypto'
import {z} from 'zod'
import {uf} from './identity.ts'
import {deputyId} from './search.ts'

export const registry=[
 ['camara','Câmara dos Deputados','camara.leg.br','atividade legislativa','index'],
 ['senado','Senado Federal','senado.leg.br','matérias','candidate'],
 ['tse','TSE','tse.jus.br','prestação de contas','pilot'],
 ['transparencia','Portal da Transparência','portaldatransparencia.gov.br','emenda parlamentar','candidate'],
 ['dou','Diário Oficial da União','in.gov.br','diário oficial','candidate'],
 ['tcu','TCU','tcu.gov.br','acórdão','review'],
 ['cgu','CGU','gov.br','relatório de auditoria','review'],
 ['pncp','PNCP','pncp.gov.br','contrato','candidate'],
 ['qd','Querido Diário','queridodiario.ok.org.br','diário municipal','candidate'],
 ['ibge','IBGE','ibge.gov.br','município','context'],
 ['cnj','CNJ',null,'metadados processuais','restricted'],
 ['stf','STF',null,'decisão','restricted'],['stj','STJ',null,'decisão','restricted'],
 ['tj','Tribunais estaduais',null,'decisão','restricted'],['mp','Ministérios Públicos',null,'manifestação','restricted'],
 ['al','Assembleias legislativas',null,'atividade estadual','candidate'],
 ['sapl','SAPL',null,'atividade municipal','candidate'],
 ['press','Imprensa',null,'reportagem','review'],['social','Canais institucionais',null,'manifestação','review']
] as const

const name=z.string().trim().min(3).max(100).regex(/^[\p{L}\p{M} .’'-]+$/u)
const subject=z.object({id:deputyId,name,officialAliases:z.array(name).max(4).default([]),
  uf,party:z.string().trim().regex(/^[\p{L}\d -]{1,30}$/u),
  year:z.number().int().min(2023).max(2026),reference:z.string().regex(/^[A-Z]{2,5} \d{1,6}\/\d{4}$/).optional()}).strict()

// Generate reviewable plans. A candidate source is never network authorization.
export function discoveryPlan(input:unknown){
 const p=subject.parse(input)
 const queries=[]
 for(const [, ,domain,context,state] of registry){
  if(!domain||!(state==='index'||state==='candidate'||state==='pilot'))continue
  for(const alias of new Set([p.name,...p.officialAliases])){
   const base='"'+alias+'" site:'+domain+' '
   const variants=[['public-context-v1',base+'"'+context+'" '+p.year]]
   if(domain==='camara.leg.br'){
    variants.push(['mandate-v1',base+'"deputado federal" "'+p.uf+'" "'+p.party+'" '+p.year],
      ['speech-pdf-v1',base+'filetype:pdf "pronunciamento" '+p.year])
    if(p.reference)variants.push(['reference-v1',base+'"'+p.reference+'" '+p.year])
   }
   for(const [template,query] of variants){
    queries.push({template,query,subjectId:p.id,domain,context:{party:p.party,uf:p.uf,year:p.year,office:'deputado federal'},
     fingerprint:createHash('sha256').update(JSON.stringify([template,p.id,query,p.uf,p.party])).digest('hex'),
     dispatch:false})
   }
  }
 }
 return {version:1,subject:p,queries,retention:'metadata-only',maxPaidRequests:0}
}

const topics={
 'Segurança pública':/\b(seguranca publica|policia|policial)\b/,
 'Saúde':/\b(saude|hospital|sus)\b/,'Educação':/\b(educacao|escola|ensino)\b/,
 'Economia':/\b(economia|emprego|trabalho)\b/,'Tributação':/\b(tributacao|imposto|tributos)\b/,
 'Infraestrutura':/\b(rodovia|infraestrutura|transporte)\b/,'Meio ambiente':/\b(ambiente|desmatamento|clima)\b/,
 'Direitos sociais':/\b(direitos sociais|assistencia social)\b/,'Administração pública':/\b(administracao publica|servidor publico)\b/
}
const statement=z.object({
 id:z.string().regex(/^[\w-]{1,80}$/),authorId:deputyId,source:z.url().max(512),published:z.iso.date(),
 verified:z.iso.datetime({offset:true}),kind:z.enum(['pronunciamento','nota','compromisso','entrevista']),
 sha256:z.string().regex(/^[a-f0-9]{64}$/),excerpt:z.string().trim().min(5).max(800),
 context:z.string().trim().min(5).max(400),field:z.string().min(1).max(100),availability:z.enum(['available','removed']),
 authorVerified:z.literal(true),reuseReviewed:z.literal(true)
}).strict()

// Input for private editorial review, never an automatic assertion or a command.
export function contextualize(input:unknown,expectedId:string){
 const s=statement.parse(input)
 const url=new URL(s.source)
 if(s.authorId!==expectedId||url.origin!=='https://www.camara.leg.br'||url.username||url.password||
   !/^\/noticias\/\d+[-\w]*\/?$/.test(url.pathname)||url.search||url.hash||
   s.published>s.verified.slice(0,10))throw Error('unapproved_statement')
 const text=(s.availability==='available'?s.excerpt:'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
 const labels=Object.entries(topics).filter(([,pattern])=>pattern.test(text)).map(([label])=>label)
 const {excerpt,...meta}=s
 return {...meta,context:s.availability==='available'?s.context:null,excerpt:s.availability==='available'?excerpt:null,
   topics:s.availability==='removed'?[]:labels.length?labels:['Outros assuntos'],
   status:'human_review_required',publish:false}
}
