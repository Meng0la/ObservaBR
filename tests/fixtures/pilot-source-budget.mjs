// Loaded only in the CLI subprocess. Exercise the real collector without a socket.
import {syncBuiltinESMExports} from 'node:module'
import {EventEmitter} from 'node:events'
import https from 'node:https'
import timers from 'node:timers/promises'

const scenario=process.env.TEST_SOURCE_FAILURE
timers.setTimeout=async()=>{}
https.request=(_url,_opts,onResponse)=>{
 const req=new EventEmitter()
 req.end=()=>{
  if(scenario==='bytes'){
   const response=Object.assign(new EventEmitter(),{
    statusCode:200,headers:{'content-type':'application/json'},
    destroy(error){this.emit('error',error)}
   })
   onResponse(response)
   response.emit('data',Buffer.alloc(512*1024+1))
  }else if(scenario==='retry'){
   // A response after 26s leaves too little time to respect Retry-After.
   const now=Date.now()
   Date.now=()=>now+26000
   onResponse({statusCode:429,headers:{'retry-after':'40'},destroy(){}})
  }else{
   req.emit('error',Object.assign(Error('secret-proxy-details'),{code:scenario}))
  }
 }
 return req
}
syncBuiltinESMExports()
