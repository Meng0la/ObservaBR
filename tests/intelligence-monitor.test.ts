import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {inspectSource} from '../packages/intelligence/institutions.ts'
import {SpeechLog,brazilDay,observe,watch} from '../packages/intelligence/monitor.ts'

const date='2025-11-04'
const speech=(body:string)=>inspectSource({source:'speech',date,owner:'123',page:1},async()=>
  Buffer.from(JSON.stringify({dados:body?[{dataHoraInicio:date+'T10:00',tipoDiscurso:'DISCURSO',transcricao:body}]:[],links:[]})))

test('a primeira observação, revisões e reversões conservam evidência sem duplicar ou publicar',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'observabr-test-'))
  const file=join(dir,'test.sqlite')
  let log=new SpeechLog(file)
  try{
    const a=await speech('TEXTO PRIVADO')
    assert.equal(log.record(a)[0].kind,'first_observation')
    assert.equal(log.record(a).length,0)
    log.close()
    log=new SpeechLog(file)
    assert.equal(log.record(await speech('')).length,0)
    assert.equal(log.record(await speech('REVISÃO'))[0].kind,'changed')
    assert.equal(log.record(await speech('TEXTO PRIVADO'))[0].kind,'changed')
    assert.throws(()=>log.record({...a,collectedAt:'2000-01-01T00:00:00.000Z'}))
    assert.equal(log.history().length,3)
    assert.doesNotMatch(JSON.stringify(log.history()),/TEXTO PRIVADO|REVISÃO/)
    assert.equal(log.history()[0].body,a.sha256)
  }finally{log.close();rmSync(dir,{recursive:true,force:true})}
})

test('cadência compartilhada, contrato e teto por execução impedem buscas em massa',async()=>{
  const log=new SpeechLog(':memory:')
  try{
    const fake=async()=>speech('texto')
    await assert.rejects(observe(['123','123'],date,log,fake))
    await assert.rejects(watch(['123','456'],13,log,()=>{}),/budget/)
    const report=await observe(['123'],date,log,fake)
    assert.equal(report.publish,false)
    await assert.rejects(observe(['123'],date,log,fake),/cooldown/)
    assert.equal(log.history().length,1)
  }finally{log.close()}
})

test('monitor renova o dia de Brasília, interrompe em falha e não atribui ausência ao deputado',async()=>{
  assert.equal(brazilDay(new Date('2025-11-04T02:30:00Z')),'2025-11-03')
  const log=new SpeechLog(':memory:')
  try{
    let now=Date.parse('2025-11-04T02:30:00Z')
    const days:string[]=[]
    await assert.rejects(watch(['123'],3,log,()=>{},()=>new Date(now),async ms=>{now+=ms},
      async(_,d)=>{
        days.push(d)
        if(days.length===2)throw Error('throttled')
        return {results:[],publish:false,coverage:'partial'}
      }),/throttled/)
    assert.deepEqual(days,['2025-11-03','2025-11-04'])
    assert.equal(log.history().length,0)
  }finally{log.close()}
})

test('HTTP 200 com Retry-After preserva o conteúdo e adia a próxima pessoa',async()=>{
  const log=new SpeechLog(':memory:')
  const waits:number[]=[]
  try{
    const result=await observe(['123','456'],date,log,async q=>inspectSource(q,async(_q,_signal,setWait)=>{
      setWait(30000)
      return Buffer.from(JSON.stringify({dados:[{dataHoraInicio:date+'T15:00',tipoDiscurso:'VOTO'}],links:[]}))
    }),async ms=>{waits.push(ms)})
    assert.deepEqual(waits,[30000])
    assert.equal(result.results.length,2)
    assert.equal(log.history().length,2)
  }finally{log.close()}
})
