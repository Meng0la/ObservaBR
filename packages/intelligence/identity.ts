import {z} from 'zod'
import {deputyId} from './search.ts'

export const uf=z.enum(['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'])
const name=z.string().trim().min(1).max(120).regex(/^[\p{L}\p{M} .’'–-]+$/u)
const party=z.string().trim().min(1).max(45).regex(/^[\p{L}\p{M} .\d/-]+$/u)
const directory=z.object({
 kind:z.literal('politician'),id:deputyId,title:name,
 data:z.object({uf,party,rosterMode:z.literal('current').optional()})
})
export type Member={id:string,name:string,uf:string,party:string,aliases?:string[]}
export function selectMembers(rows:unknown[]):Member[]{
 const pool=new Map<string,Member>()
 const seen=new Set<string>()
 for(const row of rows){
  const parsed=directory.safeParse(row)
  if(!parsed.success)continue
  const {id,title,data}=parsed.data
  if(seen.has(id)){pool.delete(id);continue}
  pool.set(id,{id,name:title,uf:data.uf,party:data.party})
  seen.add(id)
 }
 const selected:Member[]=[]
 const states=new Set<string>(),parties=new Set<string>()
 const novelty=(p:Member)=>Number(!states.has(p.uf))+Number(!parties.has(p.party))
 while(pool.size&&selected.length<10){
  const next=[...pool.values()].sort((a,b)=>novelty(b)-novelty(a)||Number(a.id)-Number(b.id))[0]
  pool.delete(next.id)
  selected.push(next)
  states.add(next.uf)
  parties.add(next.party)
 }
 if(selected.length!==10||states.size<2||parties.size<2)throw Error('insufficient_directory')
 return selected
}

type Mention={id?:string,name?:string,uf?:string,party?:string,office?:'deputy'|'other',
 samePeriod?:boolean,homonym?:boolean,sensitive?:boolean}
type Verdict='confirmed'|'probable'|'inconclusive'|'discarded'
function normalize(value:string){
 return value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\d]+/gu,' ').trim()
}
export function resolveIdentity(person:Member,mention:Mention){
 const reasons:string[]=[]
 function result(status:Verdict){
  return {status,reasons,needsReview:!!mention.sensitive||status==='probable'||status==='inconclusive'}
 }
 if(mention.sensitive)reasons.push('sensitive_context')
 if(mention.id!==undefined&&mention.id!==person.id){
  reasons.push('institutional_id_conflict')
  return result('discarded')
 }
 if(mention.id)reasons.push('institutional_id_match')
 const matchesName=!!mention.name&&[person.name,...person.aliases??[]].some(n=>normalize(n)===normalize(mention.name!))
 if(mention.name)reasons.push(matchesName?'name_match':'name_conflict')
 const stateMatch=!!mention.uf&&mention.uf===person.uf
 if(mention.uf)reasons.push(stateMatch?'state_match':'state_changed_or_conflicting')
 const partyConflict=!!mention.party&&mention.party!==person.party
 if(partyConflict)reasons.push(mention.samePeriod?'party_conflict':'party_period_unverified')
 if(mention.office)reasons.push(mention.office==='deputy'?'office_match':'office_conflict')
 if(mention.homonym)reasons.push('homonym')
 if((mention.name&&!matchesName)||(mention.uf&&!stateMatch)||mention.office==='other'||(partyConflict&&mention.samePeriod))
  return result('inconclusive')
 if(mention.id&&deputyId.safeParse(mention.id).success)return result('confirmed')
 if(matchesName&&stateMatch&&mention.office==='deputy'&&mention.samePeriod&&!mention.homonym)return result('probable')
 return result('inconclusive')
}
