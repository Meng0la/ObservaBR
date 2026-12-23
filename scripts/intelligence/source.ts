import {inspectSource} from '../../packages/intelligence/institutions.ts'
import {SearchFailure} from '../../packages/intelligence/search.ts'

export function parseArgs(args:string[]){
  const [flag,source,date,third,fourth]=args
  if(flag!=='--dry-run')throw Error('usage')
  if(source==='tcu'&&args.length===2)return {source}
  if(source==='almg'&&args.length===3)return {source,date}
  if(source==='pncp'&&args.length===4&&/^[1-9]\d{0,2}$/.test(third))return {source,date,page:Number(third)}
  if(source==='speech'&&args.length===5&&/^[1-9]\d{0,2}$/.test(fourth))return {source,date,owner:third,page:Number(fourth)}
  throw Error('usage')
}

if(import.meta.main){
  try{
    const result=await inspectSource(parseArgs(process.argv.slice(2)))
    console.log(JSON.stringify(result))
    if(result.rejected>0)process.exitCode=2
  }catch(error){
    console.error(error instanceof SearchFailure?error.reason:'invalid_input_or_network')
    process.exitCode=1
  }
}
