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
  fetch:async(owner,year,page)=>({filename:owner+'-'+year+'-'+page,bytes:Buffer.from('ok'),sha256:'hash',rows:1,next:page<4}),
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
