import {createHash} from 'node:crypto'
import {database,transaction} from '../packages/database/index.ts'
import {readAnnualExpenseFile,csvRows} from '../packages/collectors/camara/files.ts'

// Conservative matching: exact identified document, owner/competence, lot,
// reimbursement, installment and components. No indiscriminate sign inversion.
export function cents(v:unknown):bigint|null {
 const m=/^(-?)(\d{1,13})(?:[.,](\d{1,2}))?$/.exec(String(v??'').trim())
 return m?(m[1]? -1n:1n)*(BigInt(m[2])*100n+BigInt((m[3]||'').padEnd(2,'0'))):null
}
export function decimal(n:bigint){const a=n<0n?-n:n;return (n<0n?'-':'')+String(a/100n)+'.'+String(a%100n).padStart(2,'0')}
function integer(v:unknown,optional=false):string|null{
 const s=String(v??'').trim();if(!s&&optional)return '0'
 return /^\d+$/.test(s)?String(BigInt(s)):null
}
export function matchKey(owner:unknown,year:unknown,month:unknown,doc:unknown,lot:unknown,installment:unknown,reimbursement:unknown,gross:unknown,withheld:unknown){
 const ids=[integer(owner),integer(year),integer(month),integer(doc),integer(lot,true),integer(installment,true),integer(reimbursement,true)]
 const g=cents(gross),w=cents(withheld)
 if(ids.some(x=>x===null)||ids[0]==='0'||ids[3]==='0'||g===null||w===null)return null
 return JSON.stringify([...ids,String(g),String(w)])
}
export function confirmedNet(net:unknown,gross:unknown,glosa:unknown,restitution:unknown){
 const n=cents(net),g=cents(gross),w=cents(glosa),r=String(restitution??'').trim()===''?0n:cents(restitution)
 return n!==null&&g!==null&&w!==null&&n===g-w&&r===0n?n:null
}
export function reconcileNet(old:bigint|null,net:bigint|null,unique:boolean,sameDate:boolean){
 return unique&&sameDate&&old!==null&&net!==null&&(old===net||old===-net)?net:null
}
async function main(){
 const args=process.argv.slice(2),apply=args.includes('--apply')
 if(args.some(a=>a!=='--apply'&&!/^--years=\d{4}(,\d{4})*$/.test(a)))throw Error('Use --years=2025,2026 e opcionalmente --apply')
 const yearNow=new Date().getUTCFullYear()
 const years=[...new Set((args.find(a=>a.startsWith('--years='))?.slice(8)||[yearNow,yearNow-1].join(',')).split(',').map(Number))]
 if(years.some(y=>y<2008||y>yearNow)||years.length>4)throw Error('Períodos inválidos')
 const pool=database(),db=await pool.connect()
 let locked=false
 try{
  locked=(await db.query('select pg_try_advisory_lock(6211501) acquired')).rows[0].acquired
  if(!locked)throw Error('Outro Scout está ativo. Execute em uma janela livre.')
  for(const year of years){
   const file=await readAnnualExpenseFile(year)
   const rows=csvRows(new TextDecoder('utf-8',{fatal:true}).decode(file.csv))
   const header=rows.next().value as string[]|undefined
   if(!header)throw Error('CSV vazio')
   const names=['ideCadastro','numAno','numMes','ideDocumento','numLote','numParcela','numRessarcimento','vlrDocumento','vlrGlosa','vlrLiquido','vlrRestituicao','datEmissao']
   const ix=Object.fromEntries(names.map(k=>[k,header.indexOf(k)]))
   if(names.some(k=>ix[k]<0))throw Error('Cabeçalho oficial inesperado; nenhuma correção aplicada neste ano')
   type Match={net:bigint|null;row:number;date:string}
   const index=new Map<string,Match|null>();let rowNumber=1
   for(const row of rows){
    rowNumber++;if(row.length!==header.length)throw Error('CSV com largura inválida')
    const get=(k:string)=>row[ix[k]]
    const key=matchKey(get('ideCadastro'),get('numAno'),get('numMes'),get('ideDocumento'),get('numLote'),get('numParcela'),get('numRessarcimento'),get('vlrDocumento'),get('vlrGlosa'))
    if(!key)continue
    const net=confirmedNet(get('vlrLiquido'),get('vlrDocumento'),get('vlrGlosa'),get('vlrRestituicao'))
    const date=get('datEmissao').trim().slice(0,10)
    if(index.has(key))index.set(key,null)
    else index.set(key,{net,row:rowNumber,date})
   }
   const result=await db.query("select id,owner,amount,data,sha256,field,to_char(date,'YYYY-MM-DD') as date from records where kind='expense' and data->>'year'=$1 order by sha256,id",[String(year)])
   let confirmed=0,corrected=0,pending=0,already=0
   const plan:{id:string;sha256:string;field:string;amount:string;ceap:Record<string,unknown>}[]=[]
   const candidates:{r:any;key:string;match:Match;net:bigint;old:bigint}[]=[]
   const counts=new Map<string,number>()
   let pageHash='',original:any
   for(const r of result.rows){
    if(r.sha256!==pageHash){
     const raw=(await db.query('select raw from source_documents where sha256=$1',[r.sha256])).rows[0]?.raw
     if(!Buffer.isBuffer(raw)||createHash('sha256').update(raw).digest('hex')!==r.sha256)throw Error('Evidência ausente ou hash divergente')
     original=JSON.parse(raw.toString('utf8'));pageHash=r.sha256
    }
    const position=/^\/dados\/(\d+)$/.exec(r.field)
    const raw=position?original.dados?.[Number(position[1])]:null
    if(!raw||cents(raw.valorLiquido)===null||cents(raw.valorLiquido)!==cents(r.amount)||cents(raw.valorDocumento)!==cents(r.data.gross)||cents(raw.valorGlosa)!==cents(r.data.withheld)){pending++;continue}
    const key=matchKey(r.owner,raw.ano,raw.mes,raw.codDocumento,raw.codLote,raw.parcela,raw.numRessarcimento,raw.valorDocumento,raw.valorGlosa)
    if(key)counts.set(key,(counts.get(key)||0)+1)
    const match=key?index.get(key):null
    const old=cents(r.amount)
    const net=reconcileNet(old,match?.net??null,!!match,(r.date||'')===(match?.date||''))
    if(!key||!match||old===null||net===null){pending++;continue}
    candidates.push({r,key,match,net,old})
   }
   for(const {r,key,match,net,old} of candidates){
    if(counts.get(key)!==1){pending++;continue}
    confirmed++;if(old!==net)corrected++
    if(r.data.ceap?.status==='verified'&&r.data.ceap.rule==='ceap-csv-v1'&&cents(r.data.ceap.rawNet)===old&&cents(r.data.ceap.normalizedNet)===net){already++;continue}
    if(old===net&&!r.data.ceap)continue
    plan.push({id:r.id,sha256:r.sha256,field:r.field,amount:r.amount,ceap:{status:'verified',normalizedNet:decimal(net),rawNet:decimal(old),reason:old===net?'exact_csv_match':'opposite_sign_confirmed_by_csv',rule:'ceap-csv-v1',sourceUrl:file.url,archiveSha256:file.sha256,csvSha256:file.csvSha256,csvRecord:match.row}})
   }
   console.log(JSON.stringify({year,mode:apply?'apply':'dry-run',examined:result.rowCount,confirmed,confirmedSignDifferences:corrected,pending,alreadyVerified:already,planned:plan.length,archiveSha256:file.sha256}))
   if(apply&&plan.length){
    for(let offset=0;offset<plan.length;offset+=1000){
     const selected=plan.slice(offset,offset+1000)
     await transaction(db,async()=>{
      const size=Number((await db.query('select pg_database_size(current_database()) as n')).rows[0].n)
      if(size+file.raw.length+selected.length*12000>450_000_000)throw Error('Margem de armazenamento insuficiente')
      await db.query('insert into source_documents(sha256,raw) values($1,$2) on conflict do nothing',[file.sha256,file.raw])
      for(let i=0;i<selected.length;i+=200){
       const batch=selected.slice(i,i+200)
       const written=await db.query("update records r set data=jsonb_set(r.data,'{ceap}',p.ceap,true) from jsonb_to_recordset($1::jsonb) as p(id text,sha256 text,field text,amount text,ceap jsonb) where r.kind='expense' and r.id=p.id and r.sha256=p.sha256 and r.field=p.field and r.amount=p.amount::numeric",[JSON.stringify(batch)])
       if(written.rowCount!==batch.length)throw Error('Registro alterado desde a conciliação; rollback do lote atual')
      }
     })
     console.log(JSON.stringify({year,applied:selected.length,signCorrectionsApplied:selected.filter(x=>x.ceap.reason==='opposite_sign_confirmed_by_csv').length}))
    }
   }
  }
 }finally{try{if(locked)await db.query('select pg_advisory_unlock(6211501)')}finally{db.release(true);await pool.end()}}
}
if(import.meta.main)await main()
