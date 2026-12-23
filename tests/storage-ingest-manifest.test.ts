import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {collectionUrl} from '../packages/collectors/camara/index.ts'
import {collectExpensePage} from '../scripts/storage/collect-expense-page.ts'
import {runR2Only} from '../scripts/storage/collect-expenses-r2-only.ts'
import {manifestLimit,type StoredObject} from '../scripts/storage/ingest-manifest.ts'

type Ports=Parameters<typeof runR2Only>[0]
const deadline=()=>Date.now()+240000
const hash=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex')

function scenario(){
 const actions:string[]=[]
 const objects:StoredObject[]=[]
 let checkpoint:Awaited<ReturnType<Ports['read']>>=null
 const ports:Ports={
  read:async()=>checkpoint,
  roster:async()=>['123','456'],
  fetch:async(owner,year,page)=>{
   const task={kind:'expense',owner,year} as const
   const row={ano:year,mes:3,tipoDespesa:'Transporte',valorLiquido:12,valorDocumento:12,valorGlosa:0,
    nomeFornecedor:'Fornecedor privado',cnpjCpfFornecedor:'11122233344'}
   const raw=Buffer.from(JSON.stringify({dados:owner==='123'?[row,row]:[],links:[]}))
   return collectExpensePage(owner,year,page,async()=>({page,url:collectionUrl(task,page).href,raw}),true,true)
  },
  write:async file=>{actions.push('page');objects.push(file)},
  writeManifest:async file=>{actions.push('manifest');objects.push(file)},
  save:async(body,etag)=>{
   assert.equal(etag,checkpoint?.etag??null)
   actions.push('save')
   checkpoint={body,etag:'etag-'+body.revision}
  }
 }
 return {ports,objects,actions}
}

test('manifesto privado liga a revisão às páginas confirmadas sem divulgar o recorte',async()=>{
 const {ports,objects,actions}=scenario()
 const summary=await runR2Only(ports,2026,deadline())
 assert.deepEqual(actions,['page','page','manifest','save'])
 const [first,empty,file]=objects
 const body=JSON.parse(file.bytes.toString())
 const saved=await ports.read()
 assert.equal(body.revision,(saved?.body as {revision:string}).revision)
 assert.equal(body.previousRevision,null)
 assert.equal(file.filename,'control/expense-ingest-v1/'+body.revision+'.json')
 assert.equal(hash(file.bytes),file.sha256)
 assert.ok(file.bytes.length<=manifestLimit)
 assert.equal(body.entries[0].sourceRows,2)
 assert.equal(body.entries[0].projectedRows,1)
 assert.equal(body.entries[0].pageSha256,hash(first.bytes))
 assert.equal(body.entries[0].sourceSha256,JSON.parse(first.bytes.toString()).sourceSha256)
 assert.deepEqual(body.entries[0].months,[3])
 assert.equal(body.entries[1].projectedRows,0)
 assert.deepEqual(body.entries[1].months,[])
 assert.equal(body.end.pages,2)
 assert.equal(body.end.index,2)
 assert.equal(body.end.page,1)
 assert.ok('archivedBytes' in summary)
 assert.equal(summary.archivedBytes,first.bytes.length+empty.bytes.length+file.bytes.length)
 assert.equal(summary.manifestSha256,file.sha256)
 assert.equal(summary.sourceRows,2)
 assert.equal(summary.rows,1)
 assert.doesNotMatch(file.bytes.toString(),/Fornecedor privado|11122233344|Transporte|reportedNet|owners|records/)
 assert.doesNotMatch(JSON.stringify(summary),/revision|filename|sourceSha256|owner|control\//)
 await runR2Only(ports,2026,deadline())
 const next=JSON.parse(objects.at(-1)!.bytes.toString())
 assert.equal(next.previousRevision,body.revision)
 assert.notEqual(next.revision,body.revision)
 assert.deepEqual(((await ports.read())?.body as {publications:unknown[]}).publications,[
  {revision:body.revision,sha256:file.sha256},{revision:next.revision,sha256:objects.at(-1)!.sha256}])
})

test('falha do manifesto mantém checkpoint anterior e repete a mesma página',async()=>{
 const {ports,actions,objects}=scenario()
 const write=ports.writeManifest
 ports.writeManifest=async()=>{throw Error('readback')}
 await assert.rejects(runR2Only(ports,2026,deadline()),/readback/)
 assert.deepEqual(actions,['page','page'])
 assert.equal(await ports.read(),null)
 ports.writeManifest=write
 await runR2Only(ports,2026,deadline())
 assert.equal(objects[0].sha256,objects[2].sha256)
})

test('conflito de checkpoint deixa o candidato sem autoridade e não apaga objetos',async()=>{
 const {ports,objects}=scenario()
 const save=ports.save
 ports.save=async()=>{throw Error('ETag')}
 await assert.rejects(runR2Only(ports,2026,deadline()),/ETag/)
 const orphan=objects[2]
 assert.equal(await ports.read(),null)
 ports.save=save
 await runR2Only(ports,2026,deadline())
 assert.notEqual(orphan.filename,objects[5].filename)
 assert.equal(JSON.parse(objects[5].bytes.toString()).previousRevision,null)
})

test('falha transitória e falha de arquivo preservam apenas o prefixo confirmado',async()=>{
 for(const source of [true,false]){
  const {ports,objects}=scenario()
  const fetch=ports.fetch,write=ports.write
  if(source)ports.fetch=async(...args)=>{
   if(args[0]==='456')throw Object.assign(Error(),{code:'ABORT_ERR'})
   return fetch(...args)
  }
  else ports.write=async file=>{if(objects.length)throw Error('storage');await write(file)}
  const result=runR2Only(ports,2026,deadline())
  if(source)assert.equal((await result).status,'source_deferred')
  else await assert.rejects(result,/não foi avançada/)
  const manifest=JSON.parse(objects[1].bytes.toString())
  assert.equal(manifest.status,source?'source_deferred':'interrupted')
  assert.equal(manifest.entries.length,1)
  assert.equal(manifest.end.index,1)
  assert.equal(manifest.end.page,1)
  assert.deepEqual((await ports.read())?.body,{version:1,revision:manifest.revision,year:2026,
   owners:['123','456'],index:1,page:1,bytes:objects[0].bytes.length+objects[1].bytes.length,pages:1,
   publications:[{revision:manifest.revision,sha256:hash(objects[1].bytes)}]})
 }
})

test('sem progresso, sem integridade ou sem espaço não há avanço',async()=>{
 const {ports,actions}=scenario()
 assert.equal((await runR2Only(ports,2026,Date.now()+1000)).status,'time_guard')
 const fetch=ports.fetch
 ports.fetch=async(...args)=>({...await fetch(...args),sha256:'f'.repeat(64)})
 await assert.rejects(runR2Only(ports,2026,deadline()))
 ports.read=async()=>({body:{version:1,revision:'1b6bdb52-392c-4a16-b38f-e754bfcdf478',year:2026,
  owners:['123'],index:0,page:1,bytes:256*1024*1024-manifestLimit,pages:1},etag:'old'})
 assert.equal((await runR2Only(ports,2026,deadline())).status,'storage_guard')
 assert.deepEqual(actions,[])
})

test('confirmação perdida após o PUT retoma a revisão persistida sem repetir o prefixo',async()=>{
 const {ports,objects}=scenario()
 const save=ports.save
 ports.fetch=async(owner,year,page)=>{
  const task={kind:'expense',owner,year} as const
  const raw=Buffer.from(JSON.stringify({dados:[],links:[{rel:'next'}]}))
  return collectExpensePage(owner,year,page,async()=>({page,url:collectionUrl(task,page).href,raw}),true,true)
 }
 ports.save=async(...args)=>{await save(...args);throw Error('ack lost')}
 await assert.rejects(runR2Only(ports,2026,deadline()),/ack lost/)
 const initial=JSON.parse(objects[8].bytes.toString())
 assert.equal(initial.entries.length,8)
 assert.equal(initial.end.page,9)
 ports.save=save
 await runR2Only(ports,2026,deadline())
 const next=JSON.parse(objects[17].bytes.toString())
 assert.equal(next.previousRevision,initial.revision)
 assert.deepEqual(next.start,initial.end)
 assert.equal(next.entries[0].page,9)
 assert.equal(next.entries[7].page,16)
})

test('primeiro manifesto pode continuar um checkpoint v1 sem exigir histórico retroativo',async()=>{
 const {ports,objects}=scenario()
 const old={version:1,revision:'1b6bdb52-392c-4a16-b38f-e754bfcdf478',year:2026,
  owners:['123','456'],index:1,page:1,bytes:256,pages:204}
 ports.read=async()=>({body:old,etag:'old'})
 ports.save=async(cursor,etag)=>{
  assert.equal(etag,'old')
  assert.deepEqual(Object.keys(cursor).sort(),[...Object.keys(old),'publications'].sort())
  assert.deepEqual(cursor.publications,[{revision:cursor.revision,sha256:hash(objects[1].bytes)}])
  assert.equal(cursor.pages,205)
 }
 await runR2Only(ports,2026,deadline())
 const body=JSON.parse(objects[1].bytes.toString())
 assert.equal(body.previousRevision,old.revision)
 assert.equal(body.start.pages,204)
 assert.equal(body.entries.length,1)
})

test('CLI opt-in, desligamento padrão e erro do manifesto sem detalhes privados',()=>{
 function run(enabled:boolean,fail=false){
  return spawnSync(process.execPath,['--import','./tests/fixtures/manifest-ports.mjs','scripts/storage/collect-expenses-r2-only.ts'],{
   cwd:fileURLToPath(new URL('..',import.meta.url)),encoding:'utf8',timeout:15000,
   env:{...(enabled?{OBSERVABR_R2_MANIFEST_ENABLED:'true'}:{}),...(fail?{TEST_MANIFEST_FAILURE:'1'}:{})}
  })
 }
 const off=run(false)
 assert.equal(off.status,0,off.stderr)
 assert.doesNotMatch(off.stdout,/manifestSha256/)
 const on=run(true)
 assert.equal(on.status,0,on.stderr)
 assert.match(on.stdout,/"manifestSha256":"[a-f0-9]{64}"/)
 assert.doesNotMatch(on.stdout,/control\/|revision|owner|filename/)
 const error=run(true,true)
 assert.equal(error.status,1)
 assert.match(error.stderr,/stage=manifest_write_readback/)
 assert.doesNotMatch(error.stderr+error.stdout,/secret-storage-details|OBSERVABR_R2_ONLY_SUMMARY/)
})
