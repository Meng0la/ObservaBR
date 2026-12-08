import {writeFile} from 'node:fs/promises'
import {database} from '../../packages/database/index.ts'
import {expenseHistorySql,publicRecordFields} from '../../apps/api/app.ts'
import {packReplica} from '../../apps/api/storage-failover.ts'
const owner=process.env.EXPORT_OWNER??'', path=process.env.EXPORT_JSON
if(!/^[1-9]\d{0,13}$/.test(owner)||!path)throw Error('Informe representante e arquivo de saída')
const pool=database()
try{
 const client=await pool.connect()
 try{
  await client.query('begin isolation level repeatable read read only')
  await client.query("set local statement_timeout='10s'")
  const createdAt=(await client.query('select transaction_timestamp() as at')).rows[0].at
  const person=(await client.query('select '+publicRecordFields+" from records where kind='politician' and id=$1",[owner])).rows[0]
  const expenses=(await client.query('select '+publicRecordFields+" from records where kind='expense' and owner=$1 order by date desc nulls last,title,kind,id limit 4001",[owner])).rows
  const history=(await client.query(expenseHistorySql(true),[owner])).rows
  if(!person||!expenses.length||expenses.length>4000||expenses.length!==(await client.query("select count(*)::int as n from records where kind='expense' and owner=$1",[owner])).rows[0].n)throw Error('Recorte vazio ou incompleto')
  const data=packReplica({version:1,owner,createdAt,person,expenses,history})
  await client.query('commit')
  await writeFile(path,data.bytes,{flag:'wx',mode:0o600})
  console.log(JSON.stringify({owner,sha256:data.sha256,expenses:expenses.length,historyMonths:history.length}))
 }catch(e){await client.query('rollback').catch(()=>undefined);throw e}
 finally{client.release()}
}finally{await pool.end()}
