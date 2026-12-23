import {DatabaseSync} from 'node:sqlite'
import {setTimeout as sleep} from 'node:timers/promises'
import {inspectSource} from './institutions.ts'
import {privatePath} from './review.ts'
import {deputyId} from './search.ts'
import {z} from 'zod'

const owners=z.array(deputyId).min(1).max(10).refine(ids=>new Set(ids).size===ids.length)
const period=z.iso.date().refine(date=>/^202[3-6]-/.test(date))
const hour=3_600_000
export function brazilDay(now:Date){
  return new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(now)
}
type Result=Awaited<ReturnType<typeof inspectSource>>

// One reviewer per machine. Record changes, never infer removal from a missing row.
export class SpeechLog{
  #db:DatabaseSync
  constructor(file=privatePath('speeches.sqlite')){
    this.#db=new DatabaseSync(file,{allowExtension:false})
    this.#db.exec(`PRAGMA trusted_schema=OFF;
      PRAGMA busy_timeout=2000;
      CREATE TABLE IF NOT EXISTS throttle(slot INTEGER PRIMARY KEY CHECK(slot=1),until_ms INTEGER NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS versions(seq INTEGER PRIMARY KEY,id TEXT NOT NULL,revision TEXT NOT NULL,
        source TEXT NOT NULL,field TEXT NOT NULL,body TEXT NOT NULL,observed TEXT NOT NULL,
        verified TEXT NOT NULL,version TEXT NOT NULL,kind TEXT NOT NULL) STRICT;
      CREATE INDEX IF NOT EXISTS latest ON versions(id,seq DESC);`)
  }
  close(){this.#db.close()}
  reserve(now:number){
    const r=this.#db.prepare(`INSERT INTO throttle VALUES(1,?)
      ON CONFLICT(slot) DO UPDATE SET until_ms=excluded.until_ms WHERE throttle.until_ms<=?`).run(now+hour,now)
    if(!r.changes)throw Error('cooldown')
  }
  defer(ms:number){
    if(ms>hour)this.#db.prepare('UPDATE throttle SET until_ms=max(until_ms,?) WHERE slot=1').run(Date.now()+ms)
  }
  history(){
    return this.#db.prepare('SELECT * FROM versions ORDER BY seq DESC LIMIT 100').all()
  }
  record(page:Result){
    if(page.query.source!=='speech')throw Error('invalid_source')
    const latest=this.#db.prepare('SELECT revision,observed FROM versions WHERE id=? ORDER BY seq DESC LIMIT 1')
    const append=this.#db.prepare('INSERT INTO versions(id,revision,source,field,body,observed,verified,version,kind) VALUES(?,?,?,?,?,?,?,?,?)')
    const changes=[]
    this.#db.exec('BEGIN IMMEDIATE')
    try{
      for(const row of page.entries){
        const previous=latest.get(row.id)
        if(previous&&String(previous.observed)>page.collectedAt)throw Error('stale')
        if(previous?.revision===row.revision)continue
        const kind=previous?'changed':'first_observation'
        append.run(row.id,row.revision,page.url,row.field,page.sha256,page.collectedAt,page.verifiedAt,page.version,kind)
        changes.push({id:row.id,kind,revision:row.revision,field:row.field})
      }
      this.#db.exec('COMMIT')
      return changes
    }catch(error){
      this.#db.exec('ROLLBACK')
      throw error
    }
  }
}

export async function observe(ids:string[],date:string,log:SpeechLog,read=inspectSource,pause=(ms:number)=>sleep(ms)){
  const targets=owners.parse(ids)
  period.parse(date)
  log.reserve(Date.now())
  const results=[]
  let wait=0
  for(const owner of targets){
    if(wait>60000)throw Error('cooldown')
    if(results.length)await pause(Math.max(1500,wait))
    const result=await read({source:'speech',owner,date,page:1})
    wait=result.retryAfterMs
    log.defer(wait)
    const changes=log.record(result)
    results.push({owner,date,retryAfterMs:wait,changes,read:result.entries.length,more:result.more,quarantine:result.quarantine,
      source:result.url,sha256:result.sha256,collectedAt:result.collectedAt,version:result.version})
  }
  return {results,publish:false,coverage:'partial'}
}

export async function watch(ids:string[],cycles:number,log:SpeechLog,
  report:(row:Awaited<ReturnType<typeof observe>>)=>void,
  clock=()=>new Date(),pause=(ms:number)=>sleep(ms),run=observe){
  owners.parse(ids)
  z.number().int().min(1).max(24).parse(cycles)
  if(ids.length*cycles>24)throw Error('budget')
  for(let i=0;i<cycles;i++){
    if(i)await pause(hour)
    const row=await run(ids,brazilDay(clock()),log)
    report(row)
    if(row.results.some(item=>item.more||item.quarantine.length||item.retryAfterMs>hour))throw Error('partial')
  }
}
