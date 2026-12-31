import test from 'node:test'
import assert from 'node:assert/strict'
import {runR2Only,rosterPage} from '../scripts/storage/collect-expenses-r2-only.ts'
type Ports=Parameters<typeof runR2Only>[0]
const now=()=>Date.now()+240_000

function fixture(){
 const calls:string[]=[]
 let checkpoint:Awaited<ReturnType<Ports['read']>>=null
 const ports:Ports={
  read:async()=>checkpoint,
  roster:async()=>['123','456','789'],
  fetch:async(owner,year,page)=>({filename:owner+'-'+year+'-'+page,bytes:Buffer.from('ok'),sha256:'hash',sourceRows:1,rows:1,next:page<4}),
  write:async file=>{calls.push(file.filename)},
  save:async(body,etag)=>{assert.equal(etag,checkpoint?.etag??null);calls.push('checkpoint');checkpoint={body,etag:'updated'}}
 }
 return {ports,calls}
}
test('arquiva antes de avançar e retoma exatamente a página seguinte',async()=>{
 const {ports,calls}=fixture()
 const first=await runR2Only(ports,2026,now())
 assert.deepEqual(first,{status:'ok',pages:8,rows:8,year:2026,archivedBytes:16,archivedPages:8})
 assert.equal(calls.at(-1),'checkpoint')
 calls.length=0
 await runR2Only(ports,2026,now())
 assert.deepEqual(calls,['789-2026-1','789-2026-2','789-2026-3','789-2026-4','checkpoint'])
})
test('falha recomeça na página sem confirmação e nunca grava no Supabase',async()=>{
 const {ports,calls}=fixture()
 const write=ports.write
 ports.write=async file=>{if(file.filename==='123-2026-2')throw Error('R2');await write(file)}
 await assert.rejects(runR2Only(ports,2026,now()),/não foi avançada/)
 assert.deepEqual(calls,['123-2026-1','checkpoint'])
 ports.write=write
 calls.length=0
 await runR2Only(ports,2026,now())
 assert.equal(calls[0],'123-2026-2')
})
test('checkpoint ilegível não dispara coleta nem substitui o ponto anterior',async()=>{
 const {ports,calls}=fixture()
 ports.read=async()=>({body:{version:2},etag:'v2'})
 await assert.rejects(runR2Only(ports,2026,now()))
 assert.deepEqual(calls,[])
})
test('orçamento acumulado não reinicia com a virada do ano',async()=>{
 const {ports,calls}=fixture()
 ports.read=async()=>({body:{version:1,revision:'1b6bdb52-392c-4a16-b38f-e754bfcdf478',year:2026,owners:['123'],index:1,page:1,pages:32768,bytes:65536},etag:'old'})
 assert.equal((await runR2Only(ports,2027,now())).status,'storage_guard')
 assert.deepEqual(calls,[])
})


test('cadastro da coleta usa só o ID e tolera variantes da mesma pessoa',()=>{
 const raw=Buffer.from(JSON.stringify({
  dados:[{id:123,nome:'A',siglaPartido:'X'},{id:123,nome:'Outra grafia',siglaPartido:'Y'},{id:456,nome:'B'}],
  links:[{rel:'next'}]
 }))
 assert.deepEqual(rosterPage(raw),{ids:['123','123','456'],next:true})
 assert.throws(()=>rosterPage(Buffer.from(JSON.stringify({dados:[{id:'../123'}],links:[]}))))
})


test('cadastro validado é usado só para iniciar um checkpoint ausente',async()=>{
 const {ports,calls}=fixture()
 let bootstrap=0,fetchRoster=0
 ports.bootstrap=()=>{bootstrap++;return ['123']}
 ports.roster=async()=>{fetchRoster++;return ['456']}
 await runR2Only(ports,2026,now())
 assert.equal(calls[0],'123-2026-1')
 assert.equal(fetchRoster,0)
 calls.length=0
 await runR2Only(ports,2026,now())
 assert.equal(calls[0],'456-2026-1')
 assert.equal(bootstrap,1)
 assert.equal(fetchRoster,1)
})

function sourceTimeout(){
 return Object.assign(Error('Leitura interrompida'),{code:'ABORT_ERR'})
}

test('timeout após arquivar uma página salva o progresso e marca a rodada parcial',async()=>{
 const {ports,calls}=fixture()
 const fetch=ports.fetch
 ports.fetch=async(owner,year,page)=>{
  if(page===2)throw Error('A leitura da fonte falhou',{cause:sourceTimeout()})
  return fetch(owner,year,page)
 }
 const result=await runR2Only(ports,2026,now())
 assert.deepEqual(result,{status:'source_deferred',pages:1,rows:1,year:2026,archivedBytes:2,archivedPages:1})
 assert.deepEqual(calls,['123-2026-1','checkpoint'])
 ports.fetch=fetch
 calls.length=0
 await runR2Only(ports,2026,now())
 assert.equal(calls[0],'123-2026-2')
})

test('timeout sem progresso não vira sucesso e não cria checkpoint',async()=>{
 const {ports,calls}=fixture()
 ports.fetch=async()=>{throw sourceTimeout()}
 await assert.rejects(runR2Only(ports,2026,now()),error=>error instanceof Error&&(error.cause as {code?:string})?.code==='ABORT_ERR')
 assert.deepEqual(calls,[])
})

test('falha de validação da fonte não é confundida com indisponibilidade temporária',async()=>{
 const {ports,calls}=fixture()
 const fetch=ports.fetch
 ports.fetch=async(owner,year,page)=>{
  if(page===2)throw Error('Envelope da Câmara inválido')
  return fetch(owner,year,page)
 }
 await assert.rejects(runR2Only(ports,2026,now()),error=>error instanceof Error&&error.cause instanceof Error&&error.cause.message==='Envelope da Câmara inválido')
 assert.deepEqual(calls,['123-2026-1','checkpoint'])
})

test('timeout de escrita não é tratado como falha temporária da fonte',async()=>{
 const {ports,calls}=fixture()
 const write=ports.write
 ports.write=async file=>{if(file.filename==='123-2026-2')throw sourceTimeout();await write(file)}
 await assert.rejects(runR2Only(ports,2026,now()),error=>error instanceof Error&&(error.cause as {code?:string})?.code==='ABORT_ERR')
 assert.deepEqual(calls,['123-2026-1','checkpoint'])
})

test('virada conclui a lista anterior antes de iniciar o novo ano e mantém os contadores',async()=>{
 const {ports,calls}=fixture()
 await runR2Only(ports,2026,now())
 calls.length=0
 await runR2Only(ports,2027,now())
 assert.deepEqual(calls,['789-2026-1','789-2026-2','789-2026-3','789-2026-4','checkpoint'])
 calls.length=0
 const next=await runR2Only(ports,2027,now())
 assert.equal(calls[0],'123-2027-1')
 assert.ok('archivedPages' in next)
 assert.equal(next.archivedPages,20)
})
