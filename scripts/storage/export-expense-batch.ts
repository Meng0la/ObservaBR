import {mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {database} from '../../packages/database/index.ts'
import {expensePartition,scope,MAX_ROWS} from './export-expenses.ts'
import type pg from 'pg'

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
   await db.query('commit')
   await writeFile(join(root,'plan.json'),JSON.stringify(plan)+'\n',{flag:'wx',mode:0o600})
   console.log('STORAGE_BATCH_EXPORT_OK partitions='+plan.length+' rows='+plan.reduce((n,p)=>n+p.rows,0)+' bytes='+totalBytes)
  }catch(error){await db.query('rollback');throw error}
  finally{db.release(true)}
 }finally{await pool.end()}
}
if(import.meta.main)await main()
