import type pg from 'pg'

const voteIdPattern=/^[1-9]\d{0,13}-\d{1,10}$/

function relatedVoteId(item:Record<string,unknown>){
  const data=item.data as {voteId?:unknown}|null|undefined
  const id=data?.voteId
  return typeof id==='string'&&voteIdPattern.test(id)?id:undefined
}

type VotingContext={id:string,date:string|null,object:string|null,result:string|null,body:string|null,proposalLabel:string|null,proposalSummary:string|null}

export async function withBallotContext(db:pg.Pool,items:Record<string,unknown>[]){
  // The caller has already paginated the nominal records. Fetch only distinct votes on that page.
  const ids=[...new Set(items.map(relatedVoteId).filter(id=>id!==undefined))]
  if(!ids.length)return items
  const {rows}=await db.query<VotingContext>(`
    select v.id,to_char(v.date,'YYYY-MM-DD') as date,
      left(coalesce(nullif(c.context->>'object',''),nullif(v.data->>'object','')),1601) as object,
      left(coalesce(nullif(c.context->>'result',''),nullif(v.data->>'description','')),1201) as result,
      left(coalesce(nullif(c.context#>>'{body,name}',''),nullif(v.data->>'body','')),200) as body,
      left(c.context#>>'{mainProposal,label}',120) as "proposalLabel",
      left(c.context#>>'{mainProposal,summary}',1201) as "proposalSummary"
    from records v
    left join entity_contexts c on c.kind='vote' and c.external_id=v.id
    where v.kind='vote' and v.id=any($1::text[])
  `,[ids])
  const contextById=new Map(rows.map(row=>[row.id,row]))
  return items.map(item=>{
    const id=relatedVoteId(item)
    return {...item,voting:id?contextById.get(id)??null:null}
  })
}
