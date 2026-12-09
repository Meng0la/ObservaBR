import {database} from '../packages/database/index.ts'
import {generalBatch,validateBatch,type BatchConfig} from '../packages/scout/general-batch.ts'
import {continuousCollection,validateContinuous,type ContinuousConfig} from '../packages/scout/continuous.ts'
import {r2PageWriter,withR2First} from '../packages/scout/r2-first.ts'
import type {Task} from '../packages/collectors/camara/index.ts'

const args=process.argv.slice(2)
const value=(name:string,fallback:string)=>args.find(a=>a.startsWith(`--${name}=`))?.slice(name.length+3)??fallback
const integer=(name:string,fallback:number)=>{const raw=value(name,String(fallback));if(!/^-?\d+$/.test(raw))throw Error(`Parâmetro --${name} deve ser um inteiro; recebido: ${raw||'(vazio)'}`);return Number(raw)}
for(const arg of args)if(!/^--(kind|year|years|month|owner|max-tasks|max-seconds|max-requests|max-bytes|max-batches|global-max-tasks|global-max-requests|global-max-seconds|interval-seconds|max-backoff-seconds)=/.test(arg))throw Error(`Opção desconhecida: ${arg}`)
const kind=value('kind','all'),year=integer('year',new Date().getUTCFullYear()),years=value('years','2026,2025,2023,2024'),month=value('month',''),owner=value('owner','')
const batch:BatchConfig={kinds:(kind==='all'?['politician','expense','proposal','vote','ballot']:[kind]) as Task['kind'][],year,years:undefined,
 month:month?integer('month',0):undefined,owner:owner||undefined,maxTasks:integer('max-tasks',100),maxSeconds:integer('max-seconds',600),maxRequests:integer('max-requests',100),maxBytes:integer('max-bytes',16*1024*1024),databaseLimitBytes:Number(process.env.DATABASE_LIMIT_BYTES||500_000_000),maxPending:Number(process.env.SCOUT_MAX_PENDING||10000)}
if(years)batch.years=years.split(',').map((raw,i)=>{if(!/^\d+$/.test(raw))throw Error(`Parâmetro --years contém valor inválido na posição ${i+1}: ${raw||'(vazio)'}`);return Number(raw)})
validateBatch(batch)
const config:ContinuousConfig={batch,syncBatch:{...batch,maxTasks:10,maxRequests:12,maxSeconds:180,maxBytes:3*1024*1024},maxBatches:integer('max-batches',4),maxTasks:integer('global-max-tasks',400),maxRequests:integer('global-max-requests',400),maxSeconds:integer('global-max-seconds',2400),intervalSeconds:integer('interval-seconds',15),maxBackoffSeconds:integer('max-backoff-seconds',300)}
validateContinuous(config)
const r2First=process.env.OBSERVABR_R2_FIRST==='true'
if(r2First&&(kind!=='expense'||config.maxTasks>10||config.maxRequests>10||config.maxBatches!==1))throw Error('R2 primeiro: limite de piloto obrigatório')
const archiveFetcher=r2First?withR2First(r2PageWriter()):undefined
const target=new URL(process.env.DATABASE_URL||'')
if(target.hostname.endsWith('.pooler.supabase.com')&&target.port!=='5432')throw Error('Scout exige Session pooler na porta 5432')
const pool=database(),db=await pool.connect();let stopping=false
process.on('SIGTERM',()=>{stopping=true});process.on('SIGINT',()=>{stopping=true})
try{const result=await continuousCollection(db,config,()=>stopping,(client,c,_fetch,shouldStop)=>generalBatch(client,c,archiveFetcher,shouldStop));console.log(`OBSERVABR_SUMMARY=${JSON.stringify(result)}`)}
catch(error){const message=error instanceof Error?error.message:String(error);console.error(message);console.log(`OBSERVABR_SUMMARY=${JSON.stringify({status:'failed',error:message})}`);process.exitCode=1}
finally{db.release(true);await pool.end()}
