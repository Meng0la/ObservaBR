import {createHash} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {z} from 'zod'
import {collectionUrl} from '../../packages/collectors/camara/index.ts'
import batch from '../../scripts/storage/expense-ingest-batch.json' with {type:'json'}

const hash=z.string().regex(/^[0-9a-f]{64}$/)
const money=z.string().regex(/^-?\d{1,16}(?:\.\d{1,2})?$/).nullable()
const key=z.string().regex(/^observabr-ingest-v1-camara-expense-[1-9]\d{0,12}-2026-p[1-9]\d{0,4}-[a-f0-9]{64}\.json$/)
const sha=(bytes:Buffer|string)=>createHash('sha256').update(bytes).digest('hex')
const row=z.object({
 id:hash,date:z.iso.date().nullable(),month:z.number().int().min(1).max(12),
 category:z.string().min(1).max(250).refine(s=>!!s.trim()&&!/[\p{Cc}]|\d{11}/u.test(s)),
 reportedNet:money,gross:money,withheld:money,field:z.string().regex(/^\/dados\/(0|[1-9]\d?)$/),
 monetaryVariantOf:hash.optional()
}).strict()
const page=z.object({
 version:z.literal(1),source:z.literal('camara'),kind:z.literal('expense'),year:z.literal(2026),
 owner:z.string().regex(/^[1-9]\d{0,12}$/),page:z.number().int().positive().max(99999),
 url:z.string(),next:z.boolean(),sourceSha256:hash,records:z.array(row).max(100)
}).strict()
const envelope=z.array(z.object({key,archivedAt:z.iso.datetime(),payload:z.base64().max(87384)}).strict()).length(batch.pages)
function checked(ok:unknown):asserts ok{
 if(!ok)throw Error('invalid_expense_batch')
}

export function validateBatch(input:unknown,expected?:unknown){
 const objects=envelope.parse(input)
 const keys=objects.map(o=>o.key)
 const digest=sha(JSON.stringify([batch,...objects.map(o=>[o.key,o.archivedAt])]))
 const pin=digest
 if(expected!==undefined)checked(hash.parse(expected)===pin)
 const seen=new Map<string,string>()
 const held=new Set<string>()
 const positions=new Set<string>()
 let projected=0,duplicates=0
 const pages=objects.map(({key,archivedAt,payload},i)=>{
  checked((!i||keys[i-1]<key)&&archivedAt>=batch.start&&archivedAt<=batch.end)
  const raw=Buffer.from(payload,'base64')
  checked(raw.length>0&&raw.length<=65536)
  const p=page.parse(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)))
  const {owner,year,url,sourceSha256}=p
  const filename='observabr-ingest-v1-camara-expense-'+owner+'-'+year+'-p'+p.page+'-'+sha(raw)+'.json'
  checked(key===filename)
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
   const fingerprint=JSON.stringify([owner,year,values,monetaryVariantOf])
   if(seen.has(id)){
    if(seen.get(id)!==fingerprint)held.add(id)
    else duplicates++
    continue
   }
   seen.set(id,fingerprint)
   rows.push({id,field,...values})
  }
  return {owner,year,url,sourceSha256,archivedAt,run:batch.run,rows}
 })
 checked(projected===batch.rows)
 let candidates=0
 for(const p of pages){
  p.rows=p.rows.filter(r=>!held.has(r.id))
  candidates+=p.rows.length
 }
 return {pin,pages,verifiedAt:new Date().toISOString(),stats:{projected,candidates,duplicates,
  quarantined:projected-candidates-duplicates}}
}
export type ExpenseBatch=ReturnType<typeof validateBatch>
export async function loadBatch(env:NodeJS.ProcessEnv,discover=false){
 const pin=discover?undefined:hash.parse(env.R2_EXPENSE_BATCH_PIN)
 const {stdout}=await promisify(execFile)('/usr/bin/python3',['scripts/storage/read_ingest.py'],{
  timeout:90000,maxBuffer:1024*1024,encoding:'utf8',
  env:{PATH:'/usr/bin:/bin',LANG:'C.UTF-8',PYTHONPATH:'/opt/observabr-storage',
   AWS_CONFIG_FILE:'/dev/null',AWS_SHARED_CREDENTIALS_FILE:'/dev/null',AWS_EC2_METADATA_DISABLED:'true',
   R2_ENDPOINT:env.R2_ENDPOINT,R2_BUCKET:env.R2_BUCKET,R2_REGION:env.R2_REGION,
   R2_ACCESS_KEY_ID:env.R2_ACCESS_KEY_ID,R2_SECRET_ACCESS_KEY:env.R2_SECRET_ACCESS_KEY}
 })
 return validateBatch(JSON.parse(stdout),pin)
}

// The batch is a query parameter. No table, temporary relation or write permission is needed.
// Repeat the anti-joins on each read, including when the Scout indexed an ID after startup.
export function expenseSource(batch:ExpenseBatch|undefined,index:number,scope:{owner?:string,year?:number,id?:string}={}){
 const pages=batch?.pages.filter(p=>(!scope.owner||p.owner===scope.owner)&&(!scope.year||p.year===scope.year))
  .map(p=>scope.id?{...p,rows:p.rows.filter(r=>r.id===scope.id)}:p).filter(p=>p.rows.length)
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
  where not exists(select 1 from observabr.records b where b.kind='expense' and b.id=r.id)
   and not exists(select 1 from observabr.record_aliases a where a.kind='expense' and a.alias_id=r.id)
 ), records as not materialized (
  select kind,id,owner,title,date,amount,data,source_url,api_url,sha256,collected_at,verified_at,field,collector_version,search_text
    from observabr.records
  union all select * from incoming
 ) `
 return {prefix,args:[JSON.stringify(pages),batch.verifiedAt]}
}
