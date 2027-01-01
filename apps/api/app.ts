import Fastify from 'fastify'
import {dashboardArchive,expenseSource,type ExpenseBatch} from './storage-ingest.ts'
import {collectMetrics} from './operational-metrics.ts'
import helmet from '@fastify/helmet'
import limiter from '@fastify/rate-limit'
import staticFiles from '@fastify/static'
import {resolve} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import type {ReadExpenseDetail} from './storage-expense-detail.ts'
import {existsSync} from 'node:fs'
import type pg from 'pg'
import {availabilityQuery,isDataUnavailable,markReplica,pageFromReplica,replicaEligible,type ReadReplica} from './storage-failover.ts'
import {z,ZodError} from 'zod'
import {enrichmentRoutes} from './enrichment.ts'
import {recordId} from '../../packages/database/record-id.ts'
import type {HistoryLookup,HistoryRow} from './storage-history.ts'
import {coverage} from '../../packages/database/coverage.ts'
import {withBallotContext} from './ballot-context.ts'

const kinds=z.enum(['politician','expense','proposal','vote','ballot'])
const id=z.string().trim().min(1).max(250)
// ORDER BY amount resolves to the SELECT output alias (effectiveAmount).
const sortFields={
  'name-asc':'lower(unaccent(title)) asc nulls last',
  'name-desc':'lower(unaccent(title)) desc nulls last',
  'date-asc':'date asc nulls last',
  'date-desc':'date desc nulls last',
  'amount-asc':'amount asc nulls last',
  'amount-desc':'amount desc nulls last'
} as const
const sort=z.enum(['name-asc','name-desc','date-asc','date-desc','amount-asc','amount-desc'])
const expenseYear=z.coerce.number().int().min(2008).refine(year=>year<=new Date().getUTCFullYear())
const expenseMonth=z.coerce.number().int().min(1).max(12)
const expenseCategory=z.string().trim().min(1).max(250)
const expenseCategorySql="coalesce(nullif(btrim(data->>'category'),''),'Sem categoria')"
const search=z.object({
  q:z.string().trim().max(150).default(''),kind:kinds.optional(),owner:id.optional(),voteId:id.optional(),vote:z.string().min(1).max(80).optional(),
  uf:z.string().regex(/^[A-Z]{2}$/).optional(),from:z.iso.date().optional(),to:z.iso.date().optional(),
  party:z.string().trim().min(1).max(80).optional(),sort:sort.optional(),
  year:expenseYear.optional(),month:expenseMonth.optional(),category:expenseCategory.optional(),
  archive:z.literal('1').optional(),includeVoting:z.literal('1').optional(),
  topic:z.string().trim().min(2).max(120).optional(),
  proposalObjectId:z.string().regex(/^[1-9]\d{0,12}$/).optional(),
  page:z.coerce.number().int().min(1).max(40000).default(1),format:z.enum(['json','csv']).optional()
}).refine(v=>!v.from||!v.to||v.from<=v.to)
  .refine(v=>!v.archive||v.kind==='expense')
  .refine(v=>!v.topic||(v.kind==='ballot'&&!!v.owner))
  .refine(v=>!v.proposalObjectId||v.kind==='vote')
  .refine(v=>(!v.year&&!v.month&&!v.category)||(v.kind==='expense'&&!!v.year))
  .refine(v=>!v.includeVoting||(v.kind==='ballot'&&!!v.owner))
// Keep raw accounting values in the index; publish confirmed corrections separately.
const ceapConsistent=`case when data->>'gross' ~ '^-?[0-9]+([.][0-9]{1,2})?$' and data->>'withheld' ~ '^-?[0-9]+([.][0-9]{1,2})?$' then amount=(data->>'gross')::numeric-(data->>'withheld')::numeric else false end`
const ceapVerified=`data->'ceap'->>'status'='verified' and data->'ceap'->>'rule'='ceap-csv-v1' and data->'ceap'->>'normalizedNet' ~ '^-?[0-9]+([.][0-9]{1,2})?$' and case when data->'ceap'->>'rawNet' ~ '^-?[0-9]+([.][0-9]{1,2})?$' then amount=(data->'ceap'->>'rawNet')::numeric else false end`
const effectiveAmount=`case when kind<>'expense' then amount when ${ceapVerified} then (data->'ceap'->>'normalizedNet')::numeric when (${ceapConsistent}) then amount else null end`
const financialStatus=`case when kind<>'expense' then null when ${ceapVerified} then 'verified' when (${ceapConsistent}) then 'source_consistent' else 'pending' end`
export const publicRecordFields=`kind,id,owner,title,to_char(date,'YYYY-MM-DD') as date,${effectiveAmount} as amount,amount as raw_amount,${financialStatus} as financial_status,data,source_url,api_url,sha256,collected_at,verified_at,field,collector_version`

export const summaryCountsSql=`select kind,count(distinct case when kind='proposal' then coalesce(data->>'proposalId',id) else id end)::int as n,
        count(owner)::int as links,max(verified_at) as last,
        to_char(min(date),'YYYY-MM-DD') as "from",to_char(max(date),'YYYY-MM-DD') as "to" from records group by kind order by kind`
export function expenseHistorySql(ownerScoped:boolean){
  return `select ${ownerScoped?'':'owner,'}to_char(make_date((data->>'year')::int,(data->>'month')::int,1),'YYYY-MM') as month,sum(${effectiveAmount}) as amount,count(*) filter(where (${effectiveAmount}) is null)::int as pending
      from records where kind='expense' and ${ownerScoped?'owner=$1':'owner is not null'} and data->>'month' is not null and data->>'year' is not null group by ${ownerScoped?'1':'1,2'} order by ${ownerScoped?'1':'1,2'}`
}
export const expenseHistorySnapshotSql=`select id,owner,(data->>'year')::int as year,(data->>'month')::int as month,(${effectiveAmount})::text as amount
 from records where kind='expense' and owner is not null and data->>'month' is not null and data->>'year' is not null order by id limit $1`
export function csv(rows:Record<string,unknown>[]) {
  const keys=['kind','id','owner','title','date','amount','raw_amount','financial_status','source_url','api_url','sha256','collected_at','verified_at','field','collector_version']
  const cell=(v:unknown)=>{
    const s=v instanceof Date?v.toISOString():String(v??'')
    return '"'+(/^[\s]*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"'
  }
  return [keys.join(','),...rows.map(r=>keys.map(k=>cell(r[k])).join(','))].join('\r\n')
}
export async function app(db:pg.Pool,readHistory?:HistoryLookup,readExpenseDetail?:ReadExpenseDetail,readReplica?:ReadReplica,feed?:ExpenseBatch|null|(()=>ExpenseBatch|null|undefined),
 archiveStatus?:()=> 'loading'|'ready'|'unavailable'|undefined) {
  const snapshot=()=>typeof feed==='function'?feed():feed
  const coverageCache=new Map<string,{expires:number,value:unknown}>()
  let coverageActive=0
  const api=Fastify({bodyLimit:4096,disableRequestLogging:true,logger:{redact:['req.headers.authorization','req.headers.cookie']}})
  if(process.env.OBSERVABR_LOCAL_METRICS==='1'){
    const snapshot=collectMetrics(api,db)
    const timer=setInterval(()=>api.log.info({metrics:snapshot()},'aggregated_api_metrics'),60_000)
    timer.unref()
    api.addHook('onClose',async()=>{clearInterval(timer)})
  }
  await api.register(helmet,{contentSecurityPolicy:{directives:{
    defaultSrc:["'self'"],scriptSrc:["'self'"],styleSrc:["'self'","'unsafe-inline'"],
    workerSrc:["'self'","blob:"],imgSrc:["'self'","data:","blob:","https://www.camara.leg.br","https://www.camara.leg.br/internet/"],
    connectSrc:["'self'","blob:"],upgradeInsecureRequests:null}}})
  await api.register(limiter,{max:180,timeWindow:'1 minute'})
  enrichmentRoutes(api,db)
  const dashboardFailures=new WeakMap<object,Record<string,string|number|boolean>>()
  api.setErrorHandler((err,req,reply)=>{
    if(err instanceof ZodError) return reply.code(400).send({error:'Parâmetros inválidos'})
    const e=err as Error & {statusCode?:number,code?:string}
    if(e.code==='23505') return reply.code(409).send({error:'Consulta já enfileirada'})
    const status=e.statusCode??503
    const diagnostic=dashboardFailures.get(req)
    const code=diagnostic?(['57014','42501','53300','ECONNRESET','ETIMEDOUT'].includes(e.code??'')?e.code:'other'):e.code
    req.log.warn({code,status,...diagnostic},'Falha na solicitação')
    reply.code(status).send({error:status===429?'Limite de consultas atingido':'Solicitação indisponível'})
  })
  api.get('/api/health',async(req,reply)=>{
    const mirror=readReplica?.()
    try{await availabilityQuery(db,'select 1',[],!!mirror);return {status:'ok'}}
    catch(e){
      if(!mirror||!isDataUnavailable(e))throw e
      markReplica(reply,mirror)
      return {status:'degraded',available:'replicated_expenses'}
    }
  })
  const stateOf=(batch:ExpenseBatch|null|undefined)=>archiveStatus?.()??(batch===null?'unavailable':'ready')
  api.get('/api/expenses/archive-status',{config:{rateLimit:{max:12,timeWindow:'1 minute'}}},async(_,reply)=>{
    reply.header('Cache-Control','no-store')
    return {status:stateOf(snapshot())}
  })
  const dashboardFreshMs=60_000
  const dashboardFallbackMs=15*60_000
  const dashboardCache=new Map<string,{at:number,data:Record<string,unknown>}>()
  function dashboardTiming(){
    const start=performance.now()
    let stage='connect',since=start,failedAt=0
    return {
      enter(next:string,at=performance.now()){stage=next;since=at},
      stop(){failedAt=performance.now()},
      failure(){
        const end=failedAt||performance.now()
        return {stage,stageMs:Math.round(end-since),elapsedMs:Math.round(end-start)}
      }
    }
  }
  type Timing=ReturnType<typeof dashboardTiming>
  const dashboardPending=new Map<string,{result:Promise<Record<string,unknown>>,timing:Timing}>()
  async function readExpenseDashboard(timing:Timing,ingest:ExpenseBatch|undefined,year:number,category?:string,month?:number){
    let client:pg.PoolClient|undefined
    try{
      client=await db.connect()
      timing.enter('setup')
      await client.query('begin read only')
      await client.query("set local statement_timeout='12s'")
      timing.enter('projection')
      const archive=dashboardArchive(ingest,year,month)
      const args:unknown[]=[String(year),category??null,...archive.args]
      if(month!==undefined)args.push(String(month))
      const period=month===undefined?'':" and data->>'month'=$"+args.length
      timing.enter('aggregate')
      const {rows}=await client.query<Record<string,unknown>>(`
        with expenses as not materialized (
          select owner,data->>'month' as month,collected_at,verified_at,
            ${expenseCategorySql} as category,
            ${effectiveAmount} as amount
          from records where kind='expense' and data->>'year'=$1${period}
          ${archive.sql}
        ), totals as materialized (
          -- Aggregate in one pass. Only the small set of summaries is reused.
          -- Keep every category for the selector, even with a filter applied.
          select category,month,owner,grouping(category,month,owner) as mask,
            count(*) filter(where chosen)::int as records,
            count(*) filter(where chosen and amount is null)::int as pending,
            sum(amount) filter(where chosen) as total,
            max(collected_at) filter(where chosen) as "lastCollected",
            max(verified_at) filter(where chosen) as "lastVerified"
          from (
            select *,($2::text is null or category=$2) as chosen from expenses
            -- Keep the computed CEAP amount below the aggregate without a tuplestore.
            offset 0
          ) projected
          group by grouping sets ((),(category),(month),(owner))
        ), ranking as (
          select owner,total,pending from totals
          where mask=6 and owner is not null and total is not null
          order by total desc,owner limit 20
        )
        select records,pending,total::text as total,"lastCollected","lastVerified",
          (select coalesce(jsonb_agg(category order by category),'[]') from totals where mask=3) as categories,
          (select coalesce(jsonb_agg(jsonb_build_object('category',category,'total',total::text,'pending',pending)
            order by total desc nulls last,category),'[]')
            from totals where mask=3 and records>0) as breakdown,
          (select coalesce(jsonb_agg(jsonb_build_object('month',month,'total',total::text,'pending',pending) order by month::int),'[]')
            from totals where mask=5 and records>0 and month ~ '^([1-9]|1[0-2])$') as months,
          (select coalesce(jsonb_agg(jsonb_build_object('owner',r.owner,'name',p.title,'total',r.total::text,'pending',r.pending)
            order by r.total desc,r.owner),'[]') from ranking r left join records p on p.kind='politician' and p.id=r.owner) as ranking
        from totals where mask=7
      `,args)
      timing.enter('commit')
      await client.query('commit')
      return month===undefined?rows[0]:{...rows[0],month}
    }catch(error){
      timing.stop()
      if(client){
        const cleanupStart=performance.now()
        try{await client.query('rollback')}catch(cleanup){
          timing.enter('rollback',cleanupStart)
          timing.stop()
          throw cleanup
        }
      }
      throw error}
    finally{client?.release()}
  }
  api.get('/api/expenses/dashboard',{config:{rateLimit:{max:12,timeWindow:'1 minute'}}},async(request,reply)=>{
    const {year,month,category}=z.object({year:expenseYear,month:expenseMonth.optional(),category:expenseCategory.optional()}).strict().parse(request.query)
    const ingest=snapshot()
    // A failed refresh may change coverage without changing the cache pin.
    const status=stateOf(ingest)
    if(status!=='ready')reply.header('Cache-Control','no-store')
    const present=(data:Record<string,unknown>)=>status==='ready'?data:
      {...data,expenseArchive:{status,partial:true}}
    const key=JSON.stringify([ingest?.pin,year,month??null,category??null])
    const cached=dashboardCache.get(key)
    const age=cached?Date.now()-cached.at:Infinity
    if(cached&&age<dashboardFreshMs)return present(cached.data)
    if(age>=dashboardFallbackMs)dashboardCache.delete(key)
    const fallback=()=>{
      if(!cached||Date.now()-cached.at>=dashboardFallbackMs)return undefined
      reply.header('Cache-Control','no-store')
      return present({...cached.data,dashboardSnapshotAt:new Date(cached.at).toISOString()})
    }
    let pending=dashboardPending.get(key)
    const shared=!!pending
    if(!pending){
      if(dashboardPending.size>=2)return fallback()??reply.code(503).header('Retry-After','1').send({error:'Consulta temporariamente ocupada'})
      const timing=dashboardTiming()
      const result=readExpenseDashboard(timing,ingest??undefined,year,category,month).then(data=>{
        dashboardCache.delete(key)
        if(dashboardCache.size>=32)dashboardCache.delete(dashboardCache.keys().next().value!)
        dashboardCache.set(key,{data,at:Date.now()})
        return data
      }).finally(()=>dashboardPending.delete(key))
      pending={result,timing}
      dashboardPending.set(key,pending)
    }
    try{return present(await pending.result)}
    catch(error){
      const previous=isDataUnavailable(error)?fallback():undefined
      if(previous)return previous
      dashboardFailures.set(request,{
        operation:'expense_dashboard',period:month===undefined?'annual':'monthly',
        archive:status,cache:cached?'expired':'miss',shared,...pending.timing.failure()
      })
      throw error
    }
  })
  api.get('/api/coverage',{config:{rateLimit:{max:12,timeWindow:'1 minute'}}},async (request,reply)=>{
    const query=z.object({kind:kinds.default('expense'),year:expenseYear.default(new Date().getUTCFullYear()),
      by:z.enum(['representative','source','category','period']).default('representative'),owner:z.string().regex(/^[1-9]\d{0,13}$/).optional(),
      page:z.coerce.number().int().min(1).max(100).default(1)}).strict().parse(request.query)
    const batch=query.kind==='expense'?snapshot()??undefined:undefined
    const key=JSON.stringify([batch?.pin,query]),now=Date.now(),cached=coverageCache.get(key)
    if(cached&&cached.expires>now){reply.header('Cache-Control','public, max-age=30');return cached.value}
    if(cached)coverageCache.delete(key)
    if(coverageActive>=2)return reply.code(503).header('Retry-After','1').send({error:'Consulta temporariamente ocupada'})
    coverageActive++
    let client:pg.PoolClient|undefined
    try{
      client=await db.connect()
      await client.query('begin isolation level repeatable read read only')
      await client.query("set local statement_timeout='5s'")
      const result=await coverage(client,query,expenseSource(batch,4,query))
      await client.query('commit')
      for(const [cacheKey,entry] of coverageCache)if(entry.expires<=now)coverageCache.delete(cacheKey)
      if(coverageCache.size>=64)coverageCache.delete(coverageCache.keys().next().value!)
      coverageCache.set(key,{expires:now+30_000,value:result})
      reply.header('Cache-Control','public, max-age=30')
      return result
    }catch(error){if(client)await client.query('rollback');throw error}finally{client?.release();coverageActive--}
  })
  api.get('/api/summary',async()=>{
    const ingest=snapshot()
    const status=stateOf(ingest)
    const batch=ingest??undefined
    const source=expenseSource(batch,1)
    const [counts,states,jobs,coverage,parties]=await Promise.all([
      source.prefix?db.query(source.prefix+'select s.*,(select count(*)::int from incoming) as added from ('+summaryCountsSql+') s',source.args):db.query(summaryCountsSql),
      db.query("select data->>'uf' as uf,count(*)::int as count from records where kind='politician' and data->>'uf' is not null group by 1 order by 1"),
      db.query("select kind,status,updated_at,task->>'year' as year,page from collection_jobs where status<>'queued' order by updated_at desc limit 20"),
      db.query(`select kind,count(*) filter(where status='done')::int as done,
        count(*) filter(where status='failed')::int as failed,count(*) filter(where status='running')::int as running,
        count(*) filter(where status='queued')::int as queued,min((task->>'year')::int) as earliest,
        max((task->>'year')::int) as latest
        from collection_jobs group by kind order by kind`),
      db.query("select distinct data->>'party' as party from records where kind='politician' and trim(data->>'party')<>'' order by party")
    ])
    return {...(status!=='ready'?{expenseArchive:{status,partial:true}}:batch?{expenseArchive:{status:'ready',added:counts.rows[0]?.added??0}}:{}),
      counts:{...Object.fromEntries(kinds.options.map(k=>[k,0])),...Object.fromEntries(counts.rows.map(r=>[r.kind,r.n])),
      proposalLinks:counts.rows.find(r=>r.kind==='proposal')?.links??0},
      states:states.rows,jobs:jobs.rows,parties:parties.rows.map(r=>r.party),
      periods:counts.rows.map(r=>({kind:r.kind,from:r.from,to:r.to})),
      coverage:coverage.rows,lastVerified:counts.rows.reduce((latest,r)=>!latest||r.last>latest?r.last:latest,null)}
  })
  api.get('/api/records',async(req,reply)=>{
    const ingest=snapshot()
    const status=stateOf(ingest)
    const batch=ingest??undefined
    const q=search.parse(req.query)
    if(q.archive&&!batch)return reply.code(503).send({error:'Acervo complementar indisponível'})
    const args:unknown[]=[]
    const terms:string[]=[]
    function bind(v:unknown) {args.push(v);return '$'+args.length}
    if(q.kind) terms.push('kind='+bind(q.kind))
    if(q.owner) terms.push('owner='+bind(q.owner))
    if(q.year) terms.push("data->>'year'="+bind(String(q.year)))
    if(q.month) terms.push("data->>'month'="+bind(String(q.month)))
    if(q.category) terms.push(expenseCategorySql+'='+bind(q.category))
    if(q.voteId) terms.push("data->>'voteId'="+bind(q.voteId))
    if(q.proposalObjectId)terms.push("data->>'proposalUrl'="+bind('https://dadosabertos.camara.leg.br/api/v2/proposicoes/'+q.proposalObjectId))
    if(q.topic){
      const term=bind(q.topic)
      // Only the linked vote can supply context. Never infer the object from a name match.
      terms.push(`exists (
        select 1 from records v
        left join entity_contexts c on c.kind='vote' and c.external_id=v.id
        where v.kind='vote' and v.id=records.data->>'voteId'
        and strpos(lower(unaccent(concat_ws(' ',v.data->>'object',c.context->>'object',
          c.context#>>'{mainProposal,label}',c.context#>>'{mainProposal,summary}'))),
          lower(unaccent(${term}::text)))>0)`)
    }
    if(q.vote) terms.push("data->>'vote'="+bind(q.vote))
    if(q.uf) {
      const uf=bind(q.uf)
      terms.push(q.kind==='ballot'?"data->>'uf'="+uf:`((kind='politician' and data->>'uf'=${uf}) or owner in (select p.id from records p where p.kind='politician' and p.data->>'uf'=${uf}))`)
    }
    if(q.party) {
      const party=bind(q.party)
      terms.push(q.kind==='ballot'?"data->>'party'="+party:`((kind='politician' and data->>'party'=${party}) or owner in (select p.id from records p where p.kind='politician' and p.data->>'party'=${party}))`)
    }
    if(q.from) terms.push('date>='+bind(q.from))
    if(q.to) terms.push('date<='+bind(q.to))
    let order=(sortFields[q.sort??'date-desc'])+',title,kind,id'
    if(q.q) {
      const param='lower(unaccent('+bind(q.q)+'::text))'
      terms.push(`(strpos(search_text,${param})>0 or ${param} <% search_text or to_tsvector('portuguese',search_text) @@ plainto_tsquery('portuguese',${param}))`)
      if(!q.sort) order=`word_similarity(${param},search_text) desc,${order}`
    }
    const source=expenseSource(!q.kind||q.kind==='expense'?batch:undefined,args.length+1,q)
    args.push(...source.args)
    if(q.archive)terms.push(source.prefix?"collector_version='camara-expense-ingest-v1' and data ? 'archiveRun'":'false')
    const where=terms.length?' where '+terms.join(' and '):''
    const mirror=!q.archive&&replicaEligible(q)?readReplica?.(q.owner):undefined
    let result:{items:Record<string,unknown>[],total:number}
    try{
      const total=()=>availabilityQuery(db,source.prefix+'select count(*)::int as total from records'+where,args,!!mirror)
      // Send the archive once and count in the same snapshot, including filtered lists.
      const count=source.prefix?undefined:(await total()).rows[0].total
      const extra=source.prefix?',count(*) over()::int as page_total':''
      const items=await availabilityQuery(db,source.prefix+'select '+publicRecordFields+extra+' from records'+where+
        ' order by '+order+' limit 25 offset $'+(args.length+1),[...args,(q.page-1)*25],!!mirror)
      result={items:source.prefix?items.rows.map(({page_total,...item})=>item):items.rows,
       total:count??items.rows[0]?.page_total??(q.page===1?0:(await total()).rows[0].total)}
    }catch(e){
      if(!mirror||!isDataUnavailable(e))throw e
      const copy=pageFromReplica(mirror,q)
      if(!copy)throw e
      markReplica(reply,mirror)
      result=copy
    }
    if(q.format==='csv') return reply.header('Content-Disposition','attachment; filename="observabr-pagina.csv"').type('text/csv; charset=utf-8').send(csv(result.items))
    if(q.format==='json') reply.header('Content-Disposition','attachment; filename="observabr-pagina.json"')
    if(q.includeVoting)result.items=await withBallotContext(db,result.items)
    return {...result,page:q.page,pageSize:25,...(status!=='ready'&&(!q.kind||q.kind==='expense')?{expenseArchive:{status,partial:true}}:{})}
  })
  api.get('/api/records/:kind/:id',async(req,reply)=>{
    const ingest=snapshot()
    const batch=ingest??undefined
    const p=z.object({kind:kinds,id}).parse(req.params)
    const mirror=p.kind==='politician'?readReplica?.(p.id):p.kind==='expense'?readReplica?.():undefined
    const mirroredRecord=p.kind==='politician'?mirror?.person:mirror?.expenses.find(r=>r.id===p.id)
    let live
    try{
      if(p.kind==='expense'&&mirroredRecord){
        const {rows}=await availabilityQuery(db,'select record_id from record_aliases where kind=$1 and alias_id=$2',[p.kind,p.id],true)
        p.id=rows[0]?.record_id??p.id
      }else p.id=await recordId(db,p.kind,p.id)
      const source=expenseSource(p.kind==='expense'?batch:undefined,3,{id:p.id})
      const result=await availabilityQuery(db,source.prefix+'select '+publicRecordFields+" from records where kind=$1 and (id=$2 or ($1='proposal' and data->>'proposalId'=$2)) order by (id=$2) desc,id limit 1",[p.kind,p.id,...source.args],!!mirroredRecord)
      live=result.rows[0]
    }catch(e){
      if(!mirror||!mirroredRecord||mirroredRecord.id!==p.id||!isDataUnavailable(e))throw e
      markReplica(reply,mirror)
      return mirroredRecord
    }
    const archived=p.kind==='expense'?readExpenseDetail?.(p.id):undefined
    if(live){
      if(archived?.detail&&isDeepStrictEqual(JSON.parse(JSON.stringify(live)),archived.detail)){
        reply.header('Server-Timing','r2-detail;desc="verified"')
        return archived.detail
      }
      return live
    }
    if(archived?.required){
      if(!archived.detail)return reply.code(503).send({error:'Arquivo da despesa temporariamente indisponível'})
      reply.header('Server-Timing','r2-detail;desc="archived"')
      return archived.detail
    }
    if(ingest===null&&p.kind==='expense')return reply.code(503).send({error:'Acervo complementar indisponível'})
    return reply.code(404).send({error:'Registro ausente no índice'})
  })
  api.get('/api/history/:owner',async(req,reply)=>{
    const ingest=snapshot()
    const batch=ingest??undefined
    const p=z.object({owner:id}).parse(req.params)
    const mirror=readReplica?.(p.owner)
    let rows:HistoryRow[]
    const source=expenseSource(batch,2,{owner:p.owner})
    try{({rows}=await availabilityQuery<HistoryRow>(db,source.prefix+expenseHistorySql(true),[p.owner,...source.args],!!mirror))}
    catch(e){
      if(!mirror||!isDataUnavailable(e))throw e
      markReplica(reply,mirror)
      return mirror.history
    }
    const result=readHistory?.(p.owner,rows)
    if(result?.matches)reply.header('Server-Timing','r2-history;desc="verified"')
    return result?.rows??rows
  })
  api.post('/api/requests',{config:{rateLimit:{max:3,timeWindow:'1 hour'}}},async(req,reply)=>{
    const {name}=z.object({name:z.string().trim().min(3).max(100).regex(/^[\p{L}\p{M} '\-]+$/u)}).strict().parse(req.body)
    const r=await db.query('insert into collection_requests(name) values($1) returning id,status',[name])
    return reply.code(202).send(r.rows[0])
  })
  api.get('/api/requests/:id',async(req,reply)=>{
    const p=z.object({id:z.uuid()}).parse(req.params)
    const r=await db.query('select id,status,requested_at from collection_requests where id=$1',[p.id])
    return r.rows[0]??reply.code(404).send({error:'Solicitação ausente'})
  })
  const root=resolve('apps/web/dist')
  if(existsSync(root)) await api.register(staticFiles,{root})
  return api
}
