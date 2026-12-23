import {createHash} from 'node:crypto'
import {lookup} from 'node:dns/promises'
import {Agent,request} from 'node:https'
import {z} from 'zod'
import {allowedAddress,deputyId,SearchFailure} from './search.ts'

const day=z.iso.date().refine(d=>/^202[3-6]-/.test(d))
const page=z.number().int().min(1).max(100)
const input=z.discriminatedUnion('source',[
  z.object({source:z.literal('pncp'),date:day,page}).strict(),
  z.object({source:z.literal('tcu')}).strict(),
  z.object({source:z.literal('almg'),date:day}).strict(),
  z.object({source:z.literal('speech'),owner:deputyId,date:day,page}).strict()
])
export type SourceQuery=z.infer<typeof input>
export const hash=(data:string|Buffer)=>createHash('sha256').update(data).digest('hex')
export function sourceUrl(value:unknown){
  const q=input.parse(value)
  if(q.source==='tcu')return new URL('https://contas.tcu.gov.br/ords/api/publica/scn/pedidos_congresso')
  if(q.source==='speech'){
    const url=new URL('https://dadosabertos.camara.leg.br/api/v2/deputados/'+q.owner+'/discursos')
    url.search=new URLSearchParams({dataInicio:q.date,dataFim:q.date,itens:'10',pagina:String(q.page)}).toString()
    return url
  }
  const date=q.date.replaceAll('-','')
  if(q.source==='almg')return new URL('https://diariolegislativo.almg.gov.br/'+date.slice(0,4)+'/L'+date+'.pdf')
  const url=new URL('https://pncp.gov.br/api/consulta/v1/contratos')
  url.search=new URLSearchParams({dataInicial:date,dataFinal:date,pagina:String(q.page),tamanhoPagina:'10'}).toString()
  return url
}

export function checkResponse(source:SourceQuery['source'],status:number,mime:string,encoding:string,retry?:string){
  if(status===429||status!==200&&retry!==undefined)throw new SearchFailure('throttled')
  if(status!==200)throw new SearchFailure('http')
  const expected=source==='almg'?'application/pdf':'application/json'
  if(mime.split(';')[0].trim().toLowerCase()!==expected||encoding!=='identity')throw new SearchFailure('contract')
  if(retry===undefined)return 0
  const wait=/^\d+$/.test(retry)?Number(retry)*1000:Math.max(0,Date.parse(retry)-Date.now())
  if(!Number.isSafeInteger(wait))throw new SearchFailure('throttled')
  return wait
}

const limit=(q:SourceQuery)=>q.source==='almg'?2*1024*1024:512*1024
async function download(q:SourceQuery,signal:AbortSignal,setWait:(ms:number)=>void){
  const url=sourceUrl(q)
  const addresses=await lookup(url.hostname,{family:4,all:true})
  if(!addresses.length||!addresses.every(x=>allowedAddress(x.address)))throw new SearchFailure('address')
  signal.throwIfAborted()
  const proxy=process.env.OBSERVABR_HTTPS_PROXY
  const agent=proxy?new Agent({proxyEnv:{HTTPS_PROXY:proxy},keepAlive:false}):false
  return new Promise<Buffer>((resolve,reject)=>{
    const req=request(url,{signal,agent,family:4,
      lookup:proxy?undefined:(_host,_options,callback)=>callback(null,addresses[0].address,4),
      headers:{Accept:q.source==='almg'?'application/pdf':'application/json',
        'Accept-Encoding':'identity','User-Agent':'ObservaBR/InstitutionalReview-v1'}},res=>{
      const chunks:Buffer[]=[]
      let size=0
      res.on('error',reject)
      try{
        setWait(checkResponse(q.source,res.statusCode??0,res.headers['content-type']??'',
          res.headers['content-encoding']??'identity',res.headers['retry-after']))
        if(Number(res.headers['content-length'])>limit(q))throw new SearchFailure('bytes')
      }catch(e){reject(e);res.destroy();return}
      res.on('data',(b:Buffer)=>{
        size+=b.length
        if(size>limit(q)){reject(new SearchFailure('bytes'));res.destroy();return}
        chunks.push(b)
      })
      res.on('end',()=>res.complete?resolve(Buffer.concat(chunks)):reject(new SearchFailure('contract')))
    })
    req.on('error',reject)
    req.end()
  })
}

const time=z.iso.datetime({local:true,offset:true})
const contract=z.object({numeroControlePNCP:z.string().regex(/^\d{14}-\d-\d{6}\/\d{4}$/),
  dataPublicacaoPncp:time,dataAtualizacao:time.nullish()})
const requestItem=z.object({tipo:z.string().regex(/^[A-Z0-9 -]{1,25}$/),numero:z.number().int().nonnegative(),
  processo_scn:z.string().regex(/^\d{3}\.\d{3}\/\d{4}-\d$/),data_aprovacao:time})
const speech=z.object({dataHoraInicio:time,tipoDiscurso:z.string().trim().min(1).max(120),
  uriEvento:z.string().max(250).nullish(),sumario:z.string().max(25000).nullish(),
  transcricao:z.string().max(300000).nullish(),dataHoraFim:time.nullish()})
type Entry={id:string,at:string,field:string,category:string,revision:string}
function project(q:SourceQuery,data:Buffer){
  const entries:Entry[]=[]
  const quarantine:{field:string,reason:string}[]=[]
  let more=false
  if(q.source==='almg'){
    if(data.subarray(0,5).toString()!=='%PDF-'||!data.subarray(-1024).includes('%%EOF'))throw Error('pdf')
    entries.push({id:'almg:L'+q.date.replaceAll('-',''),at:q.date,field:'PDF',category:'diario_legislativo',revision:hash(data)})
    return {entries,rejected:0,quarantine,more}
  }
  const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data))
  if(q.source==='tcu'){
    const rows=z.array(z.unknown()).max(100).parse(body.items)
    more=!!body.next
    for(const [i,row] of rows.entries()){
      const item=requestItem.safeParse(row).data
      if(!item||!day.safeParse(item.data_aprovacao.slice(0,10)).success){quarantine.push({field:'items['+i+']',reason:'invalid_or_out_of_period'});continue}
      entries.push({id:'tcu:'+item.processo_scn+':'+item.tipo+':'+item.numero,at:item.data_aprovacao,
        field:'items['+i+'].processo_scn',category:'pedido_congresso',revision:hash(JSON.stringify(item))})
    }
  }else if(q.source==='pncp'){
    const response=z.object({numeroPagina:z.literal(q.page),paginasRestantes:z.number().int().nonnegative(),
      data:z.array(z.unknown()).max(10)}).parse(body)
    more=response.paginasRestantes>0
    for(const [i,row] of response.data.entries()){
      const item=contract.safeParse(row).data
      if(!item||item.dataPublicacaoPncp.slice(0,10)!==q.date){quarantine.push({field:'data['+i+']',reason:'invalid_or_out_of_period'});continue}
      entries.push({id:'pncp:'+item.numeroControlePNCP,at:item.dataPublicacaoPncp,field:'data['+i+'].numeroControlePNCP',
        category:'contrato',revision:hash(JSON.stringify(item))})
    }
  }else{
    const response=z.object({dados:z.array(z.unknown()).max(10),links:z.array(z.object({rel:z.string()})).max(20)}).parse(body)
    more=response.links.some(l=>l.rel==='next')
    for(const [i,row] of response.dados.entries()){
      const item=speech.safeParse(row).data
      if(!item||item.dataHoraInicio.slice(0,10)!==q.date){quarantine.push({field:'dados['+i+']',reason:'invalid_or_out_of_period'});continue}
      // Provisional identity. Two speeches in the same minute require human review.
      entries.push({id:'speech:'+q.owner+':'+item.dataHoraInicio,at:item.dataHoraInicio,field:'dados['+i+']',
        category:'discurso',revision:hash(JSON.stringify(item))})
    }
  }
  const ids=new Set<string>(),conflicts=new Set<string>()
  for(const e of entries){
    if(ids.has(e.id))conflicts.add(e.id)
    ids.add(e.id)
  }
  const valid=entries.filter(e=>!conflicts.has(e.id))
  for(const e of entries){
    if(conflicts.has(e.id))quarantine.push({field:e.field,reason:'ambiguous_id'})
  }
  return {entries:valid,rejected:quarantine.length,quarantine,more}
}

export async function inspectSource(value:unknown,reader=download){
  const query=input.parse(value)
  const signal=AbortSignal.timeout(20000)
  const expired=new Promise<never>((_,reject)=>signal.addEventListener('abort',()=>reject(new SearchFailure('timeout')),{once:true}))
  let retryAfterMs=0
  const data=await Promise.race([reader(query,signal,ms=>{retryAfterMs=ms}),expired])
  if(!data.length||data.length>limit(query))throw new SearchFailure('bytes')
  const collectedAt=new Date().toISOString()
  try{
    const projection=project(query,data)
    return {query,retryAfterMs,url:sourceUrl(query).href,version:'institutions-v1',sha256:hash(data),bytes:data.length,
      collectedAt,verifiedAt:new Date().toISOString(),status:'review',publish:false,...projection}
  }catch{throw new SearchFailure('contract')}
}
