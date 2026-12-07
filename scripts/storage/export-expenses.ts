import {writeFile} from 'node:fs/promises'
import type pg from 'pg'
import {database} from '../../packages/database/index.ts'

// Keep the financial projection identical to the API; covered by a regression test.
const ceapConsistent=`case when data->>'gross' ~ '^-?[0-9]+([.][0-9]{1,2})?$' and data->>'withheld' ~ '^-?[0-9]+([.][0-9]{1,2})?$' then amount=(data->>'gross')::numeric-(data->>'withheld')::numeric else false end`
const ceapVerified=`data->'ceap'->>'status'='verified' and data->'ceap'->>'rule'='ceap-csv-v1' and data->'ceap'->>'normalizedNet' ~ '^-?[0-9]+([.][0-9]{1,2})?$' and case when data->'ceap'->>'rawNet' ~ '^-?[0-9]+([.][0-9]{1,2})?$' then amount=(data->'ceap'->>'rawNet')::numeric else false end`
const effectiveAmount=`case when kind<>'expense' then amount when ${ceapVerified} then (data->'ceap'->>'normalizedNet')::numeric when (${ceapConsistent}) then amount else null end`
const financialStatus=`case when kind<>'expense' then null when ${ceapVerified} then 'verified' when (${ceapConsistent}) then 'source_consistent' else 'pending' end`
export const MAX_ROWS=5000
export const DENSE_DRY_RUN_ROWS=10000
export function scope(year:string,month:string){
 if(!['2023','2024','2025','2026'].includes(year)||!(/^(?:0?[1-9]|1[0-2])$/).test(month))throw Error('Piloto aceita 2023 a 2026 e mês de 1 a 12')
 return {year:Number(year),month:Number(month)}
}
export async function expensePartition(db:pg.PoolClient,year:number,month:number,rowLimit=MAX_ROWS){
 if(rowLimit!==MAX_ROWS&&rowLimit!==DENSE_DRY_RUN_ROWS)throw Error('Limite de projeção inválido')
 const s=scope(String(year),String(month))
 const sql=[
  "select id,owner,title as category, (data->>'year')::int as year,(data->>'month')::int as month,",
  "to_char(date,'YYYY-MM-DD') as document_date,",
  "to_char(collected_at at time zone 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') as collected_at,",
  "to_char(verified_at at time zone 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') as verified_at,",
  "amount::text as raw_amount,("+effectiveAmount+")::numeric(18,2)::text as amount,",
  "case when data->>'gross' ~ '^-?[0-9]{1,13}([.][0-9]{1,2})?$' then (data->>'gross')::numeric(18,2)::text else null end as gross,",
  "case when data->>'withheld' ~ '^-?[0-9]{1,13}([.][0-9]{1,2})?$' then (data->>'withheld')::numeric(18,2)::text else null end as withheld,",
  financialStatus+" as financial_status,sha256 as evidence_sha256,field as evidence_field,api_url,collector_version,",
  "case when ("+ceapVerified+") then data->'ceap'->>'archiveSha256' else null end as ceap_archive_sha256,",
  "case when ("+ceapVerified+") then data->'ceap'->>'csvSha256' else null end as ceap_csv_sha256,",
  "case when ("+ceapVerified+") then data->'ceap'->>'csvRecord' else null end as ceap_csv_record",
  "from records where kind='expense' and data->>'year'=$1 and data->>'month'=$2 order by id limit $3"
 ].join(' ')
 const result=await db.query(sql,[String(s.year),String(s.month),rowLimit+1])
 if(result.rows.length>rowLimit)throw Error('Partição excede limite do piloto')
 if(!result.rows.length)throw Error('Nenhum registro indexado neste recorte; não implica ausência de despesas')
 return result.rows
}
async function main(){
 const s=scope(process.env.EXPORT_YEAR||'',process.env.EXPORT_MONTH||'')
 const output=process.env.EXPORT_JSON
 if(!output)throw Error('EXPORT_JSON obrigatório')
 const pool=database()
 try{
  const db=await pool.connect()
  try{
   await db.query('begin isolation level repeatable read read only')
   const mode=process.env.EXPORT_MODE
   if(mode!==undefined&&mode!=='dry-run'&&mode!=='publish')throw Error('Modo do piloto inválido')
   const rows=await expensePartition(db,s.year,s.month,mode==='dry-run'?DENSE_DRY_RUN_ROWS:MAX_ROWS)
   const json=JSON.stringify({schemaVersion:1,source:'camara',kind:'expense',...s,rows})+'\n'
   if(Buffer.byteLength(json)>16*1024*1024)throw Error('Projeção acima do orçamento')
   await db.query('commit')
   await writeFile(output,json,{flag:'wx',mode:0o600})
   console.log('STORAGE_EXPORT_OK rows='+rows.length+' bytes='+Buffer.byteLength(json))
  }catch(error){await db.query('rollback');throw error}
  finally{db.release(true)}
 }finally{await pool.end()}
}
if(import.meta.main)await main()
