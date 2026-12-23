import {observe,SpeechLog,watch} from '../../packages/intelligence/monitor.ts'
import {SearchFailure} from '../../packages/intelligence/search.ts'

const print=(value:unknown)=>console.log(JSON.stringify(value))
const [action,option,...ids]=process.argv.slice(2)
let log:SpeechLog|undefined
try{
  if(action==='history'&&option===undefined){
    log=new SpeechLog()
    print(log.history())
  }else if(action==='once'&&option&&ids.length){
    log=new SpeechLog()
    const page=await observe(ids,option,log)
    print(page)
    if(page.results.some(item=>item.more||item.quarantine.length))process.exitCode=2
  }else if(action==='watch'&&/^[1-9]\d?$/.test(option)&&ids.length){
    log=new SpeechLog()
    await watch(ids,Number(option),log,print)
  }else throw Error('usage')
}catch(error){
  const allowed=['usage','budget','partial','permissions','cooldown','unsafe_directory','stale']
  console.error(error instanceof SearchFailure?error.reason:
    error instanceof Error&&allowed.includes(error.message)?error.message:'invalid_input_or_service_failure')
  process.exitCode=1
}finally{log?.close()}
