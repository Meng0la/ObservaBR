import {ReviewOffice} from '../../packages/intelligence/review.ts'
import {z} from 'zod'

export function command(office:ReviewOffice,args:string[]){
 const [operation,run,revision,expected,result,reason,reference,request]=args
 if(operation==='list'&&args.length===1)return office.list()
 if(operation==='decide'&&args.length===8&&/^(0|[1-9]\d{0,8})$/.test(expected)){
  return office.decide({run,revision,expected:Number(expected),reference,request,
   result:z.enum(['confirmed','incorrect','unresolved']).parse(result),
   reason:z.enum(['official_id','different_person','source_conflict','insufficient_evidence']).parse(reason)})
 }
 if(args.length===2){
  const view=office.view(run)
  switch(operation){
   case 'status':return view.overview
   case 'queue':return view.queue
   case 'history':return view.history
   case 'quarantine':return view.quarantine
   case 'candidates':return view.candidates
  }
 }
 throw Error('usage')
}

if(import.meta.main){
 try{
  const office=new ReviewOffice()
  try{console.log(JSON.stringify(command(office,process.argv.slice(2)),null,2))}
  finally{office.close()}
 }catch(error){
  const known=['request_conflict','unknown_revision','stale_review','permissions','unsafe_directory','snapshot_integrity']
  console.error(error instanceof Error&&known.includes(error.message)?error.message:'invalid_command_or_storage')
  process.exitCode=1
 }
}
