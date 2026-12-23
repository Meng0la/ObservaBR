import pg from 'pg'
import {app} from '../../apps/api/app.ts'
import {configureCollectionBudget,parsePage,readCollectionPage} from '../../packages/collectors/camara/index.ts'
import {limits,planRoster,readRoster} from '../../packages/intelligence/roster.ts'
import {persist} from '../../packages/scout/store.ts'
import assert from 'node:assert/strict'

// No connection string, service name or host accepted from the caller.
if(process.argv.length!==3||process.argv[2]!=='--local-test'||!process.env.PGPASSWORD)throw Error('local_test_only')
const db=new pg.Pool({host:'127.0.0.1',port:55793,database:'observabr_roster_test',user:'postgres',
  password:process.env.PGPASSWORD,ssl:false,options:'-c search_path=observabr,public,extensions',max:2})
try{
  const target=(await db.query("select current_database() as name,inet_server_addr()::text as host,(select count(*)::int from records) as n")).rows[0]
  assert.equal(target.name,'observabr_roster_test')
  assert.equal(target.host,'127.0.0.1/32')
  assert.equal(target.n,0)
  const rawPages:Awaited<ReturnType<typeof readCollectionPage>>[]=[]
  configureCollectionBudget({honorSuccessDelay:true,deadline:Date.now()+limits.deadlineMs,
    maxRequests:limits.maxRequests,maxBytes:limits.maxBytes,attemptTimeoutMs:[15000,15000,15000]})
  const snapshot=await readRoster(async(task,n)=>{
    const data=await readCollectionPage(task,n)
    rawPages.push(data)
    return data
  })
  const plan=planRoster(snapshot)
  assert.equal(plan.repeatObservations,0)
  assert.equal(plan.needsReview.length,0)
  const task={kind:'politician',year:new Date().getUTCFullYear()} as const
  const client=await db.connect()
  try{
    for(const p of rawPages){
      const page=parsePage(p.raw,task,p.page,p.url)
      const at=new Date(snapshot.pages[p.page-1].readAt)
      await persist(client,'isolated-roster-verification',task,page,{collectedAt:at,verifiedAt:new Date()})
    }
  }finally{client.release()}
  const api=await app(db)
  const seen=new Set<string>()
  try{
    for(let page=1;page<=Math.ceil(plan.uniqueIds/25);page++){
      const result=await api.inject({method:'GET',url:'/api/records?kind=politician&sort=name-asc&page='+page})
      assert.equal(result.statusCode,200)
      const body=result.json()
      assert.equal(body.total,plan.uniqueIds)
      for(const row of body.items){
        assert.ok(row.field&&row.collected_at&&row.verified_at&&row.collector_version)
        assert.ok(snapshot.pages.some(p=>p.sha256===row.sha256&&p.url===row.api_url))
        assert.equal(row.data.rosterMode,'current')
        assert.equal(seen.has(row.id),false)
        seen.add(row.id)
      }
    }
    assert.equal(seen.size,plan.uniqueIds)
    assert.ok(plan.batches.flat().every(id=>seen.has(id)))
    console.log(JSON.stringify({sourcePages:rawPages.length,uniqueIds:plan.uniqueIds,apiIds:seen.size,
      apiPages:Math.ceil(seen.size/25),rosterSha256:plan.rosterSha256,published:false}))
  }finally{await api.close()}
}finally{configureCollectionBudget();await db.end()}
