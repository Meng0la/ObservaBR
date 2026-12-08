import {writeFile} from 'node:fs/promises'
import {database} from '../../packages/database/index.ts'
import {publicRecordFields} from '../../apps/api/app.ts'
import {digestPattern,packDetail} from '../../apps/api/storage-expense-detail.ts'
const id=process.env.EXPENSE_ID??'', output=process.env.EXPORT_JSON
if(!digestPattern.test(id)||!output)throw Error('Informe um ID de despesa e um arquivo de saída')
const pool=database()
try{
 const client=await pool.connect()
 try{
  await client.query('begin read only')
  await client.query("set local statement_timeout='5s'")
  const result=await client.query('select '+publicRecordFields+" from records where kind='expense' and id=$1",[id])
  if(result.rowCount!==1)throw Error('Despesa exata não encontrada')
  const data=packDetail(result.rows[0])
  await client.query('commit')
  await writeFile(output,data.bytes,{flag:'wx',mode:0o600})
  console.log(JSON.stringify({id:data.id,sha256:data.sha256,mode:'compare',bytes:data.bytes.length}))
 }catch(error){await client.query('rollback').catch(()=>undefined);throw error}
 finally{client.release()}
}finally{await pool.end()}
