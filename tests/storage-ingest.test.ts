import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {collectionUrl} from '../packages/collectors/camara/index.ts'
import {validateBatch} from '../apps/api/storage-ingest.ts'

export const digest=(value:string|Buffer)=>createHash('sha256').update(value).digest('hex')
export const owner='999999'
export function fixture(){
 return Array.from({length:8},(_,i)=>{
  const page=i+1
  const url=collectionUrl({kind:'expense',owner,year:2026},page).href
  const records=Array.from({length:i===7?38:100},(_,j)=>({
   id:digest(String(i*100+j)),category:'Transporte de teste',month:page,date:'2026-0'+page+'-02',
   reportedNet:'10.00',gross:i===7&&j===37?'20.00':'10.00',withheld:'0',field:'/dados/'+j
  }))
  const payload=Buffer.from(JSON.stringify({version:1,source:'camara',kind:'expense',owner,year:2026,page,
   url,sourceSha256:digest('source'+page),next:true,records})+'\n')
  const filename='observabr-ingest-v1-camara-expense-'+owner+'-2026-p'+page+'-'+digest(payload)+'.json'
  return {key:filename,
   archivedAt:'2026-12-23T16:20:10Z',payload:payload.toString('base64')}
 })
}

function change(input:ReturnType<typeof fixture>,edit:(p:Record<string,any>)=>void){
 const file=input[0]
 const p=JSON.parse(Buffer.from(file.payload,'base64').toString())
 edit(p)
 const raw=Buffer.from(JSON.stringify(p))
 file.key=file.key.slice(0,-69)+digest(raw)+'.json'
 file.payload=raw.toString('base64')
 return input
}
test('valida as oito páginas e bloqueia troca de lote, corrupção e metadados indevidos',()=>{
 const input=fixture(),result=validateBatch(input)
 assert.equal(result.stats.candidates,738)
 assert.deepEqual(validateBatch(input,result.pin).stats,result.stats)
 assert.throws(()=>validateBatch(input.slice(1)))
 assert.throws(()=>validateBatch(input,'f'.repeat(64)))
 assert.throws(()=>validateBatch(input.toReversed()))
 for(const edit of [(p:any)=>p.url='https://example.org/',(p:any)=>p.records[0].supplier='privado',
    (p:any)=>p.records[0].gross='1.005',(p:any)=>p.records[0].month=13,
    (p:any)=>p.records.pop(),(p:any)=>p.records[1].field='/dados/0']){
  assert.throws(()=>validateBatch(change(fixture(),edit)))
 }
 input[0].archivedAt='2026-12-23T17:00:00Z'
 assert.throws(()=>validateBatch(input))
 const bad=fixture()
 bad[0].payload=bad[1].payload
 assert.throws(()=>validateBatch(bad))
})
test('conserva uma cópia idêntica e retém conflitos e famílias monetárias sem escolher valores',()=>{
 const {stats,pages}=validateBatch(change(fixture(),p=>{
  const rows=p.records
  rows[1].id=rows[0].id
  rows[3].id=rows[2].id
  rows[3].gross='11'
  rows[4].monetaryVariantOf=rows[5].id
 }))
 assert.deepEqual(stats,{projected:738,candidates:733,duplicates:1,quarantined:4})
 assert.equal(pages[0].rows.length,95)
 assert.equal(pages[0].rows[0].field,'/dados/0')
})
