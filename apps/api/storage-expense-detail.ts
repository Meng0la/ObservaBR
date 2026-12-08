import {createHash} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import type {FastifyBaseLogger} from 'fastify'
import {z} from 'zod'
const execute=promisify(execFile)
export const digestPattern=/^[a-f0-9]{64}$/
export const maxDetailBytes=64*1024
const hash=z.string().regex(digestPattern)
const text=z.string().max(4096)
const money=z.string().regex(/^-?\d{1,38}(\.\d{1,2})?$/).nullable()
const date=z.iso.datetime({offset:true})
const https=z.url({protocol:/^https$/}).max(4096).refine(v=>{const u=new URL(v);return !u.username&&!u.password})
export const detailSchema=z.object({
 kind:z.literal('expense'),id:hash,owner:z.string().max(250).nullable(),title:text,date:z.iso.date().nullable(),
 amount:money,raw_amount:money,financial_status:z.enum(['pending','verified','source_consistent']),
 data:z.record(z.string(),z.json()),source_url:https,api_url:https.refine(v=>v.startsWith('https://dadosabertos.camara.leg.br/api/v2/')),
 sha256:hash,collected_at:date,verified_at:date,field:text,collector_version:z.string().max(250)
}).strict()
type Detail=z.infer<typeof detailSchema>
const packSchema=z.object({version:z.literal(1),detail:detailSchema}).strict()
export const pinSchema=z.object({id:hash,sha256:hash,mode:z.enum(['compare','approved_missing'])}).strict()
type Pin=z.infer<typeof pinSchema>
export type ReadExpenseDetail=(id:string)=>{required:boolean,detail?:Detail}
export function packDetail(row:unknown){
 // Normalize pg's Date objects by the same JSON wire serialization as the live API.
 const payload=packSchema.parse({version:1,detail:JSON.parse(JSON.stringify(row))})
 const bytes=Buffer.from(JSON.stringify(payload)+'\n')
 if(bytes.length>maxDetailBytes)throw Error('Detail above size limit')
 return {bytes,sha256:createHash('sha256').update(bytes).digest('hex'),id:payload.detail.id}
}
export function verifyDetail(bytes:Buffer,pin:Pin){
 if(!bytes.length||bytes.length>maxDetailBytes||createHash('sha256').update(bytes).digest('hex')!==pin.sha256)
  throw Error('Expense detail integrity failure')
 const result=packSchema.parse(JSON.parse(bytes.toString('utf8')))
 if(result.detail.id!==pin.id)throw Error('Expense detail ID mismatch')
 return result.detail
}
export function createExpenseDetailReader(env:NodeJS.ProcessEnv=process.env){
 let pin:Pin|undefined, detail:Detail|undefined, task:Promise<void>|undefined
 const abort=new AbortController()
 const lookup:ReadExpenseDetail=id=>pin?.id===id?{required:pin.mode==='approved_missing',detail}:{required:false}
 return {lookup,
  start(log:FastifyBaseLogger){
   if(task||abort.signal.aborted||!env.R2_EXPENSE_DETAIL_PIN)return
   try{pin=pinSchema.parse(JSON.parse(env.R2_EXPENSE_DETAIL_PIN))}
   catch{log.warn('R2_EXPENSE_DETAIL_CONFIG_INVALID');return}
   const target=pin
   task=(async()=>{
    try{
     const {stdout}=await execute('/usr/bin/python3',['scripts/storage/read_expense_detail.py'],{
      env:{PATH:'/usr/bin:/bin',LANG:'C.UTF-8',PYTHONPATH:'/opt/observabr-storage',
       AWS_CONFIG_FILE:'/dev/null',AWS_SHARED_CREDENTIALS_FILE:'/dev/null',AWS_EC2_METADATA_DISABLED:'true',
       R2_ENDPOINT:env.R2_ENDPOINT,R2_BUCKET:env.R2_BUCKET,R2_REGION:env.R2_REGION,
       R2_ACCESS_KEY_ID:env.R2_ACCESS_KEY_ID,R2_SECRET_ACCESS_KEY:env.R2_SECRET_ACCESS_KEY,
       R2_EXPENSE_DETAIL_PIN:JSON.stringify(target)},
      encoding:'buffer',signal:abort.signal,timeout:25000,maxBuffer:maxDetailBytes})
     const candidate=verifyDetail(stdout,target)
     if(!abort.signal.aborted){detail=candidate;log.info('R2_EXPENSE_DETAIL_READY')}
    }catch{
     if(!abort.signal.aborted)log.warn('R2_EXPENSE_DETAIL_UNAVAILABLE')
    }
   })()
  },
  async close(){abort.abort();await task;detail=undefined}
 }
}
