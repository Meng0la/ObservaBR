import {mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {database} from '../../packages/database/index.ts'
import {expensePartition,scope,MAX_ROWS} from './export-expenses.ts'
import type pg from 'pg'
import {summaryCountsSql,expenseHistorySql} from '../../apps/api/app.ts'

export const MAX_BATCH_ROWS=50000
const MAX_BATCH_BYTES=64*1024*1024
export function planPartitions(groups:Array<{year:string|null,month:string|null,n:string}>,year:string){
 if(!['all','2023','2024','2025','2026'].includes(year))throw Error('Ano inválido')
 if(groups.length>48||!groups.length)throw Error('Quantidade de competências inválida ou nenhum registro indexado')
 let total=0
 const seen=new Set<string>()
 const plan=groups.map(g=>{
  const s=scope(g.year||'',g.month||'')
  if(String(s.year)!==g.year||String(s.month)!==g.month)throw Error('Competência não canônica')
  if(year!=='all'&&String(s.year)!==year)throw Error('Ano fora do escopo')
  const key=String(s.year)+'-'+String(s.month).padStart(2,'0')
  const rows=Number(g.n)
  if(seen.has(key)||!Number.isSafeInteger(rows)||rows<1||rows>MAX_ROWS)throw Error('Competência duplicada ou acima do limite mensal')
  seen.add(key);total+=rows
  return {...s,key,rows}
 })
 if(total>MAX_BATCH_ROWS)throw Error('Lote acima do limite global')
 return plan.sort((a,b)=>a.key.localeCompare(b.key))
}
export async function discover(db:pg.PoolClient,year:string){
 if(!['all','2023','2024','2025','2026'].includes(year))throw Error('Ano inválido')
 const result=await db.query("select data->>'year' as year,data->>'month' as month,count(*)::text as n from records where kind='expense' and ($1='all' or data->>'year'=$1) group by 1,2 order by 1,2 limit 49",[year])
 return planPartitions(result.rows,year)
}
// Reference results come from exactly the same PostgreSQL snapshot as the exported rows.
export async function routeReference(db:pg.PoolClient){
 const summary=(await db.query("select * from ("+summaryCountsSql+") s where kind='expense'")).rows
 const history=(await db.query(expenseHistorySql(false))).rows
 if(summary.length!==1||history.length>MAX_BATCH_ROWS)throw Error('Referência de rotas fora do escopo')
 const encoded=JSON.stringify({schemaVersion:1,summary:summary[0],history})+'\n'
 if(Buffer.byteLength(encoded)>16*1024*1024)throw Error('Referência de rotas acima do limite')
 return encoded
}
async function main(){
 const root=process.env.EXPORT_ROOT
 if(!root)throw Error('EXPORT_ROOT obrigatório')
 const year=process.env.EXPORT_YEAR||'all'
 await mkdir(root,{mode:0o700})
 const pool=database()
 try{
  const db=await pool.connect()
  try{
   await db.query('begin isolation level repeatable read read only')
   const plan=await discover(db,year)
   let totalBytes=0
   for(const p of plan){
    const rows=await expensePartition(db,p.year,p.month)
    if(rows.length!==p.rows)throw Error('Contagem divergente no snapshot')
    const json=JSON.stringify({schemaVersion:1,source:'camara',kind:'expense',year:p.year,month:p.month,rows})+'\n'
    const bytes=Buffer.byteLength(json)
    totalBytes+=bytes
    if(bytes>16*1024*1024||totalBytes>MAX_BATCH_BYTES)throw Error('Limite de bytes excedido')
    await writeFile(join(root,p.key+'.json'),json,{flag:'wx',mode:0o600})
   }
   if(process.env.EXPORT_ROUTE_REFERENCE==='true'){
    if(year!=='all')throw Error('Referência de rotas exige snapshot integral')
    await writeFile(join(root,'route-reference.json'),await routeReference(db),{flag:'wx',mode:0o600})
   }
   await db.query('commit')
   await writeFile(join(root,'plan.json'),JSON.stringify(plan)+'\n',{flag:'wx',mode:0o600})
   console.log('STORAGE_BATCH_EXPORT_OK partitions='+plan.length+' rows='+plan.reduce((n,p)=>n+p.rows,0)+' bytes='+totalBytes)
  }catch(error){await db.query('rollback');throw error}
  finally{db.release(true)}
 }finally{await pool.end()}
}
if(import.meta.main)await main()
