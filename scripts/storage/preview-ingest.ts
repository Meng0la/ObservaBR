import type pg from 'pg'
import {database} from '../../packages/database/index.ts'
import {expenseSource,loadBatch,type ExpenseBatch} from '../../apps/api/storage-ingest.ts'
import batch from './expense-ingest-batch.json' with {type:'json'}

export async function impact(db:Pick<pg.Pool,'query'>,candidate:ExpenseBatch){
 const {prefix,args}=expenseSource(candidate,1)
 if(!prefix)throw Error('empty_batch')
 const {rows}=await db.query(prefix+`
   select (select count(*)::int from observabr.records where kind='expense') as baseline,
     (select count(*)::int from incoming) as additional,
     (select count(*)::int from records where kind='expense') as combined`,args)
 const {baseline,additional,combined}=rows[0]
 if(baseline+additional!==combined||additional>candidate.stats.candidates)throw Error('invalid_counts')
 return {run:batch.run,...candidate.stats,baseline,additional,combined,
  alreadyIndexedOrAliased:candidate.stats.candidates-additional,sha256:candidate.pin}
}

if(import.meta.main){
 try{
  if(process.argv.length!==3||process.argv[2]!=='--dry-run')throw Error('usage')
  const candidate=await loadBatch(process.env,true)
  const pool=database()
  try{
   console.log(JSON.stringify(await impact(pool,candidate)))
  }finally{await pool.end()}
 }catch{
  console.error('R2_INGEST_PREVIEW_FAILED')
  process.exitCode=1
 }
}
