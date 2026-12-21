import {createHash} from 'node:crypto'
import {z} from 'zod'
import {collectionUrl} from '../../packages/collectors/camara/index.ts'
import type {collectExpensePage} from './collect-expense-page.ts'

export const manifestLimit=8192
const hash=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex')
const digest=z.string().regex(/^[0-9a-f]{64}$/)
const pageSchema=z.object({
 version:z.literal(1),source:z.literal('camara'),kind:z.literal('expense'),
 owner:z.string().regex(/^[1-9]\d{0,12}$/),year:z.number().int().min(2026).max(2100),
 page:z.number().int().min(1).max(100000),url:z.string(),next:z.boolean(),sourceSha256:digest,
 records:z.array(z.object({month:z.number().int().min(1).max(12)})).max(100)
}).strict()

type Page=Awaited<ReturnType<typeof collectExpensePage>>
export type StoredObject=Pick<Page,'filename'|'bytes'|'sha256'>
type Position={year:number,index:number,page:number,pages:number}
export type Receipt=ReturnType<typeof describePage>&{readBackAt:string}

export function describePage(file:Page,owner:string,year:number,page:number){
 const data=pageSchema.parse(JSON.parse(file.bytes.toString('utf8')))
 const filename=`observabr-ingest-v1-camara-expense-${owner}-${year}-p${page}-${file.sha256}.json`
 if(data.owner!==owner||data.year!==year||data.page!==page||file.filename!==filename||
    data.url!==collectionUrl({kind:'expense',owner,year},page).href||data.next!==file.next||
    file.rows!==data.records.length||!Number.isSafeInteger(file.sourceRows)||file.sourceRows<file.rows||
    file.sourceRows>100||hash(file.bytes)!==file.sha256)throw Error('Página fora do manifesto')
 // Only allowlisted fields leave the page. No document, supplier, amounts or individual IDs.
 return {owner,year,page,next:file.next,months:[...new Set(data.records.map(r=>r.month))].sort((a,b)=>a-b),
  filename,bytes:file.bytes.length,pageSha256:file.sha256,sourceSha256:data.sourceSha256,
  sourceRows:file.sourceRows,projectedRows:file.rows,processedAt:new Date().toISOString()}
}

export function buildManifest(revision:string,previousRevision:string|null,start:Position,end:Position,
 entries:Receipt[],status:string,env:NodeJS.ProcessEnv=process.env):StoredObject{
 z.string().uuid().parse(revision)
 if(previousRevision!==null)z.string().uuid().parse(previousRevision)
 if(!entries.length||entries.length>8||entries.length!==end.pages-start.pages)throw Error('Lote inconsistente')
 const position=({year,index,page,pages}:Position)=>({year,index,page,pages})
 const runId=z.string().regex(/^[1-9]\d{0,19}$/).optional().parse(env.GITHUB_RUN_ID)??null
 const attempt=z.string().regex(/^[1-9]\d{0,8}$/).optional().parse(env.GITHUB_RUN_ATTEMPT)??null
 const commit=z.string().regex(/^[0-9a-f]{40}$/).optional().parse(env.GITHUB_SHA)??null
 const outcome=z.enum(['ok','source_deferred','storage_guard','time_guard','request_guard','interrupted']).parse(status)
 const body={version:1,kind:'expense_ingest',revision,previousRevision,runId,attempt,commit,
  start:position(start),end:position(end),status:outcome,entries}
 const bytes=Buffer.from(JSON.stringify(body)+'\n')
 if(bytes.length>manifestLimit)throw Error('Manifesto excede o limite')
 return {filename:'control/expense-ingest-v1/'+revision+'.json',bytes,sha256:hash(bytes)}
}
