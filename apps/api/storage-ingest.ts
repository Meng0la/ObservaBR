import {createHash} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {z} from 'zod'
import {collectionUrl} from '../../packages/collectors/camara/index.ts'
import batch from '../../scripts/storage/expense-ingest-batch.json' with {type:'json'}

const hash=z.string().regex(/^[0-9a-f]{64}$/)
const money=z.string().regex(/^-?\d{1,16}(?:\.\d{1,2})?$/).nullable()
const key=z.string().regex(/^observabr-ingest-v1-camara-expense-[1-9]\d{0,12}-20\d{2}-p[1-9]\d{0,5}-[a-f0-9]{64}\.json$/)
const sha=(bytes:Buffer|string)=>createHash('sha256').update(bytes).digest('hex')
const row=z.object({
 id:hash,date:z.iso.date().nullable(),month:z.number().int().min(1).max(12),
 category:z.string().min(1).max(250).refine(s=>!!s.trim()&&!/[\p{Cc}]|\d{11}/u.test(s)),
 reportedNet:money,gross:money,withheld:money,field:z.string().regex(/^\/dados\/(0|[1-9]\d?)$/),
 monetaryVariantOf:hash.optional()
}).strict()
const page=z.object({
 version:z.literal(1),source:z.literal('camara'),kind:z.literal('expense'),year:z.number().int().min(2026).refine(year=>year<=new Date().getUTCFullYear()),
 owner:z.string().regex(/^[1-9]\d{0,12}$/),page:z.number().int().positive().max(100000),
 url:z.string(),next:z.boolean(),sourceSha256:hash,records:z.array(row).max(100)
}).strict()
const envelope=z.array(z.object({key,archivedAt:z.iso.datetime(),payload:z.base64().max(87384)}).strict()).min(1).max(8)
const receipt=z.object({owner:z.string(),year:z.number().int(),page:z.number().int(),next:z.boolean(),
 filename:key,bytes:z.number().int(),pageSha256:hash,sourceSha256:hash,
 sourceRows:z.number().int().min(0).max(100),projectedRows:z.number().int().min(0).max(100),
 processedAt:z.iso.datetime(),readBackAt:z.iso.datetime(),months:z.array(z.number().int().min(1).max(12)).max(12)}).strict()
const manifest=z.object({kind:z.literal('expense_ingest'),version:z.literal(1),revision:z.string().uuid(),
 runId:z.string().regex(/^[1-9]\d{0,19}$/),commit:z.string().regex(/^[0-9a-f]{40}$/),
 status:z.enum(['ok','source_deferred','storage_guard','time_guard','request_guard','interrupted']),
 start:z.object({pages:z.number().int().nonnegative()}),end:z.object({pages:z.number().int().positive()}),
 entries:z.array(receipt).min(1).max(8)})
const delta=z.object({offset:z.number().int().nonnegative(),prefix:hash,more:z.boolean(),
 groups:z.array(z.object({manifest,pages:envelope}).strict()).max(4)}).strict()
type ProjectedRow=Omit<z.infer<typeof row>,'monetaryVariantOf'>
type Projection={owner:string,year:number,url:string,sourceSha256:string,archivedAt:string,run:string,rows:ProjectedRow[]}
export type ExpenseBatch={pin:string,pages:Projection[],verifiedAt:string,held:string[],
 stats:{projected:number,candidates:number,duplicates:number,quarantined:number}}
function checked(ok:unknown):asserts ok{
 if(!ok)throw Error('invalid_expense_batch')
}

export function validateBatch(input:unknown,expected?:unknown){
 const objects=envelope.parse(input)
 checked(objects.length===batch.pages)
 const keys=objects.map(o=>o.key)
 const digest=sha(JSON.stringify([batch,...objects.map(o=>[o.key,o.archivedAt])]))
 const pin=digest
 if(expected!==undefined)checked(hash.parse(expected)===pin)
 return project(objects,pin)
}

function project(objects:z.infer<typeof envelope>,pin:string,previous?:ExpenseBatch,receiptGroup?:z.infer<typeof manifest>):ExpenseBatch{
 const seen=new Map<string,string>()
 const held=new Set(previous?.held)
 const positions=new Set<string>()
 for(const p of previous?.pages??[]){
  for(const {id,field,...values} of p.rows)seen.set(id,JSON.stringify([p.owner,p.year,values]))
 }
 let projected=previous?.stats.projected??0,duplicates=previous?.stats.duplicates??0
 const incoming=objects.map(({key,archivedAt,payload},i)=>{
  if(!receiptGroup)checked((!i||objects[i-1].key<key)&&archivedAt>=batch.start&&archivedAt<=batch.end)
  const raw=Buffer.from(payload,'base64')
  checked(raw.length>0&&raw.length<=65536)
  const p=page.parse(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)))
  const {owner,year,url,sourceSha256}=p
  const filename='observabr-ingest-v1-camara-expense-'+owner+'-'+year+'-p'+p.page+'-'+sha(raw)+'.json'
  checked(key===filename)
  if(receiptGroup){
   const e=receiptGroup.entries[i]
   checked(e.filename===filename&&e.owner===owner&&e.year===year&&e.page===p.page&&e.next===p.next&&
    e.bytes===raw.length&&e.pageSha256===sha(raw)&&e.sourceSha256===sourceSha256&&
    e.projectedRows===p.records.length&&e.sourceRows>=e.projectedRows&&e.processedAt<=e.readBackAt&&
    JSON.stringify(e.months)===JSON.stringify([...new Set(p.records.map(r=>r.month))].sort((a,b)=>a-b)))
  }
  checked(url===collectionUrl({kind:'expense',owner,year},p.page).href&&!positions.has(url))
  positions.add(url)
  const fields=new Set<string>()
  const rows=[]
  for(const r of p.records){
   checked(!fields.has(r.field))
   fields.add(r.field)
   projected++
   const {id,field,monetaryVariantOf,...values}=r
   if(monetaryVariantOf){held.add(monetaryVariantOf);held.add(id)}
   const fingerprint=JSON.stringify([owner,year,values])
   if(seen.has(id)){
    if(seen.get(id)!==fingerprint)held.add(id)
    else duplicates++
    continue
   }
   seen.set(id,fingerprint)
   rows.push({id,field,...values})
  }
  return {owner,year,url,sourceSha256,archivedAt,run:receiptGroup?.runId??batch.run,rows}
 })
 if(!receiptGroup)checked(projected===batch.rows)
 const pages:Projection[]=[]
 let candidates=0
 for(const p of [...(previous?.pages??[]),...incoming]){
  const rows=p.rows.filter(r=>!held.has(r.id))
  if(rows.length)pages.push(rows.length===p.rows.length?p:{...p,rows})
  candidates+=rows.length
 }
 return {pin,pages,held:[...held],verifiedAt:new Date().toISOString(),stats:{projected,candidates,duplicates,
  quarantined:projected-candidates-duplicates}}
}
export type FeedState={batch:ExpenseBatch,offset:number,prefix:string,more:boolean}
export function applyUpdates(current:FeedState,input:unknown):FeedState{
 const change=delta.parse(input)
 checked(change.offset===current.offset)
 if(!change.groups.length){
  checked(!change.more&&(!current.offset||change.prefix===current.prefix))
  return current
 }
 checked(change.prefix!==current.prefix)
 let next=current.batch
 for(const group of change.groups){
  const {entries,start,end}=group.manifest
  checked(group.pages.length===entries.length&&entries.length===end.pages-start.pages)
  next=project(group.pages,change.prefix,next,group.manifest)
 }
 // Preserve the previous view if a candidate exceeds the read service budget.
 checked(next.stats.candidates<=60000&&next.held.length<=60000)
 return {batch:next,offset:current.offset+change.groups.length,prefix:change.prefix,more:change.more}
}

async function readPrivate(env:NodeJS.ProcessEnv,signal?:AbortSignal,previous?:FeedState){
 const {stdout}=await promisify(execFile)('/usr/bin/python3',['scripts/storage/read_ingest.py'],{
  signal,timeout:90000,maxBuffer:4*1024*1024,encoding:'utf8',
  env:{PATH:'/usr/bin:/bin',LANG:'C.UTF-8',PYTHONPATH:'/opt/observabr-storage',
   AWS_CONFIG_FILE:'/dev/null',AWS_SHARED_CREDENTIALS_FILE:'/dev/null',AWS_EC2_METADATA_DISABLED:'true',
   ...(previous?{R2_FEED_OFFSET:String(previous.offset),R2_FEED_PREVIOUS:previous.prefix}:{}),
   R2_ENDPOINT:env.R2_ENDPOINT,R2_BUCKET:env.R2_BUCKET,R2_REGION:env.R2_REGION,
   R2_ACCESS_KEY_ID:env.R2_ACCESS_KEY_ID,R2_SECRET_ACCESS_KEY:env.R2_SECRET_ACCESS_KEY}
 })
 return JSON.parse(stdout) as unknown
}
export async function loadBatch(env:NodeJS.ProcessEnv,discover=false,signal?:AbortSignal){
 const pin=discover?undefined:hash.parse(env.R2_EXPENSE_BATCH_PIN)
 return validateBatch(await readPrivate(env,signal),pin)
}
export async function loadUpdates(env:NodeJS.ProcessEnv,previous:FeedState,signal:AbortSignal){
 return applyUpdates(previous,await readPrivate(env,signal,previous))
}

// Apply to every read, across all years. Scout may have indexed a candidate
// under its original ID or an alias since the last R2 verification.
const excludeIndexed=`where not exists(select 1 from observabr.records b where b.kind='expense' and b.id=r.id)
   and not exists(select 1 from observabr.record_aliases a where a.kind='expense' and a.alias_id=r.id)`

export function archiveCount(batch:ExpenseBatch){
 const ids=batch.pages.flatMap(page=>page.rows.map(row=>row.id))
 if(!ids.length)throw Error('empty_archive')
 return {sql:`select count(*)::int as n from unnest($1::text[]) as r(id) ${excludeIndexed}`,args:[ids]}
}

// Only validated, deduplicated and non-quarantined projections reach this path.
// Typed arrays expose the row count to PostgreSQL without rebuilding records,
// search text, URLs or JSONB. Preserve decimal strings up to the NUMERIC cast.
export function dashboardArchive(batch:ExpenseBatch|undefined,year:number,month?:number){
 const ids:string[]=[],owners:string[]=[],months:number[]=[],categories:string[]=[],dates:string[]=[]
 const net:(string|null)[]=[],gross:(string|null)[]=[],withheld:(string|null)[]=[]
 for(const page of batch?.pages??[]){
  if(page.year!==year)continue
  for(const row of page.rows){
   // Filter only after full-batch deduplication and quarantine.
   if(month!==undefined&&row.month!==month)continue
   ids.push(row.id)
   owners.push(page.owner)
   months.push(row.month)
   categories.push(row.category)
   dates.push(page.archivedAt)
   net.push(row.reportedNet)
   gross.push(row.gross)
   withheld.push(row.withheld)
  }
 }
 if(!batch||!ids.length)return {sql:'',args:[]}
 return {
  sql:`union all
   select r.owner,r.month::text,r.archived,$11::timestamptz,
    coalesce(nullif(btrim(r.category),''),'Sem categoria'),
    case when r.net=r.gross-r.withheld then r.net end
   from unnest($3::text[],$4::text[],$5::int[],$6::text[],$7::timestamptz[],
    $8::numeric(18,2)[],$9::numeric(18,2)[],$10::numeric(18,2)[])
    as r(id,owner,month,category,archived,net,gross,withheld)
   ${excludeIndexed}`,
  args:[ids,owners,months,categories,dates,net,gross,withheld,batch.verifiedAt]
 }
}

// The batch is a query parameter. No table, temporary relation or write permission is needed.
// Repeat the anti-joins on each read, including when the Scout indexed an ID after startup.
type Scope={owner?:string,year?:number,id?:string,month?:number,from?:string,to?:string}
export function expenseSource(batch:ExpenseBatch|undefined,index:number,scope:Scope={}){
 const pages=batch?.pages.filter(p=>(!scope.owner||p.owner===scope.owner)&&(!scope.year||p.year===scope.year))
  .map(p=>scope.id||scope.month||scope.from||scope.to?{...p,rows:p.rows.filter(r=>
   (!scope.id||r.id===scope.id)&&(!scope.month||r.month===scope.month)&&
   (!scope.from||r.date&&r.date>=scope.from)&&(!scope.to||r.date&&r.date<=scope.to))}:p)
  .filter(p=>p.rows.length)
 if(!batch||!pages?.length)return {prefix:'',args:[] as string[]}
 const prefix=`with incoming as (
  select 'expense'::text as kind,r.id,p.owner,r.category as title,r.date,r."reportedNet" as amount,
   jsonb_build_object('year',p.year,'month',r.month,'category',r.category,'gross',r.gross::text,
    'withheld',r.withheld::text,'net',r."reportedNet"::text,'archiveRun',p.run,
    'archivedAt',p."archivedAt",'sourceCollectedAt',null,
    'sourceCollectionDate',to_char(p."archivedAt" at time zone 'America/Sao_Paulo','YYYY-MM-DD')) as data,
   p.url as source_url,p.url as api_url,p."sourceSha256" as sha256,p."archivedAt" as collected_at,
   $${index+1}::timestamptz as verified_at,r.field,'camara-expense-ingest-v1'::text as collector_version,
   lower(unaccent(concat_ws(' ',r.category,r.id,r."reportedNet",r.gross,r.withheld))) as search_text
  from jsonb_to_recordset($${index}::jsonb) as p(owner text,year int,run text,url text,"sourceSha256" text,"archivedAt" timestamptz,rows jsonb)
  cross join lateral jsonb_to_recordset(p.rows) as r(id text,category text,date date,month int,field text,
    "reportedNet" numeric(18,2),gross numeric(18,2),withheld numeric(18,2))
  ${excludeIndexed}
 ), records as not materialized (
  select kind,id,owner,title,date,amount,data,source_url,api_url,sha256,collected_at,verified_at,field,collector_version,search_text
    from observabr.records
  union all select * from incoming
 ) `
 return {prefix,args:[JSON.stringify(pages),batch.verifiedAt]}
}
