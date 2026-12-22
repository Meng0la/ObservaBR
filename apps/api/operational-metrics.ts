import type {FastifyInstance} from 'fastify'
import type pg from 'pg'

type Aggregate={requests:number,errors:number,serverErrors:number,elapsedMs:number,maxMs:number}

// Only route templates from Fastify enter the keys. No parameters, user IDs or payloads.
export function collectMetrics(api:FastifyInstance,db:pg.Pool){
 const counters=new Map<string,Aggregate>()
 const started=Date.now()
 api.addHook('onResponse',async(request,reply)=>{
  const route=request.routeOptions.url
  if(!route?.startsWith('/api/'))return
  const key=request.method+' '+route
  const row=counters.get(key)??{requests:0,errors:0,serverErrors:0,elapsedMs:0,maxMs:0}
  row.requests++
  if(reply.statusCode>=400)row.errors++
  if(reply.statusCode>=500)row.serverErrors++
  row.elapsedMs+=reply.elapsedTime
  row.maxMs=Math.max(row.maxMs,reply.elapsedTime)
  counters.set(key,row)
 })
 return ()=>({
  uptimeSeconds:Math.floor((Date.now()-started)/1000),
  rssBytes:process.memoryUsage().rss,
  pool:{open:db.totalCount,idle:db.idleCount,waiting:db.waitingCount},
  routes:[...counters].map(([route,r])=>({route,requests:r.requests,errors:r.errors,serverErrors:r.serverErrors,
   meanMs:Number((r.elapsedMs/r.requests).toFixed(2)),maxMs:Math.round(r.maxMs)}))
 })
}
