import {contextualize, discoveryPlan} from '../../packages/intelligence/discovery.ts'
import {deputyId} from '../../packages/intelligence/search.ts'

// Um registro por execução. Sem rede, persistência, URL de entrada ou conteúdo em erros.
async function readOne(){
 const chunks:Buffer[]=[]
 let size=0
 for await(const chunk of process.stdin){
  size+=chunk.length
  if(size>16_384)throw Error('size')
  chunks.push(chunk)
 }
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)))
}

try{
 const [action,id,...extra]=process.argv.slice(2)
 if(extra.length||!(action==='plan'&&id===undefined||action==='statement'&&deputyId.safeParse(id).success)){
  throw Error('usage')
 }
 const input=await readOne()
 const output=action==='plan'?discoveryPlan(input):contextualize(input,id)
 console.log(JSON.stringify(output,null,2))
}catch{
 console.error('Entrada recusada. Use plan ou statement <id> com um JSON válido de até 16 KiB em stdin.')
 process.exitCode=1
}
