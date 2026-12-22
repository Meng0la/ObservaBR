import {test} from 'node:test'
import assert from 'node:assert/strict'
import pg from 'pg'
import {app} from '../apps/api/app.ts'

test('contexto nominal só é consultado para a página solicitada no perfil',async t=>{
  const makeBallot=(voteId:string)=>({kind:'ballot',title:'Sim',data:{voteId,vote:'Sim'}})
  const rows=[makeBallot('123-1'),makeBallot('123-1'),makeBallot('123-2')]
  const calls:unknown[][]=[]
  const api=await app({async query(sql:string,args:unknown[]){
    if(sql.includes('left join entity_contexts')){
      calls.push(args)
      return {rows:[{id:'123-1',object:'Requerimento de urgência'}]}
    }
    return {rows:sql.includes('count(*)::int as total')?[{total:50}]:rows}
  }} as unknown as pg.Pool)
  t.after(()=>api.close())
  const base='/api/records?kind=ballot&owner=10'
  assert.deepEqual((await api.inject(base)).json().items,rows)
  assert.equal(calls.length,0)
  assert.equal((await api.inject('/api/records?kind=ballot&includeVoting=1')).statusCode,400)
  const result=await api.inject(base+'&includeVoting=1&page=2')
  assert.equal(result.statusCode,200)
  assert.equal(result.json().page,2)
  assert.equal(result.json().items[0].data.vote,'Sim')
  assert.equal(result.json().items[0].voting.object,'Requerimento de urgência')
  assert.equal(result.json().items[2].voting,null)
  assert.deepEqual(calls,[[['123-1','123-2']]])
})

test('consulta real preserva o objeto oficial, a pauta relacionada e o resultado em campos separados',
  {skip:!process.env.TEST_DATABASE_URL},async t=>{
    const client=new pg.Client({connectionString:process.env.TEST_DATABASE_URL})
    await client.connect()
    t.after(()=>client.end())
    await client.query(`
      create temp table records(
        kind text,id text,owner text,title text,date date,amount numeric,data jsonb,
        source_url text,api_url text,sha256 text,collected_at timestamptz,verified_at timestamptz,field text,collector_version text
      );
      create temp table entity_contexts(kind text,external_id text,context jsonb);
      insert into records(kind,id,owner,title,date,data) values
        ('ballot','a','10','Sim','2026-02-04','{"voteId":"123-1","vote":"Sim"}'),
        ('ballot','b','10','Não','2026-02-03','{"voteId":"123-2","vote":"Não"}'),
        ('ballot','c','10','Obstrução','2026-02-02','{"voteId":"123-3","vote":"Obstrução"}'),
        ('vote','123-1',null,'Votação','2026-02-04','{"description":"Aprovado o pedido","object":"Objeto informado na lista","body":"PLEN"}'),
        ('vote','123-2',null,'Votação','2026-02-03','{"description":"Rejeitado o pedido","body":"PLEN"}');
      insert into entity_contexts values('vote','123-1',
        '{"object":"Requerimento de urgência","mainProposal":{"label":"PL 123/2026","summary":"Ementa oficial"},"body":{"name":"Plenário"}}');
    `)
    const api=await app({query:client.query.bind(client)} as unknown as pg.Pool)
    t.after(()=>api.close())
    const response=await api.inject('/api/records?kind=ballot&owner=10&includeVoting=1')
    assert.equal(response.statusCode,200)
    const {items}=response.json()
    assert.deepEqual(items[0].voting,{id:'123-1',date:'2026-02-04',object:'Requerimento de urgência',
      result:'Aprovado o pedido',body:'Plenário',proposalLabel:'PL 123/2026',proposalSummary:'Ementa oficial'})
    assert.equal(items[1].voting.object,null)
    assert.equal(items[1].voting.result,'Rejeitado o pedido')
    assert.equal(items[2].voting,null)
    await client.query('set search_path=pg_temp,public,extensions')
    const base='/api/records?kind=ballot&owner=10&includeVoting=1&topic='
    const procedural=await api.inject(base+'urgencia')
    assert.equal(procedural.statusCode,200)
    assert.deepEqual(procedural.json().items.map((r:{id:string})=>r.id),['a'])
    assert.equal((await api.inject(base+'ementa')).json().total,1)
    assert.equal((await api.inject(base+'inexistente')).json().total,0)
    assert.equal((await api.inject('/api/records?kind=ballot&topic=saude')).statusCode,400)
    await client.query("update records set data=data || jsonb_build_object('proposalUrl',$1::text) where kind='vote' and id='123-2'",['https://dadosabertos.camara.leg.br/api/v2/proposicoes/900'])
    assert.equal((await api.inject('/api/records?kind=vote&proposalObjectId=900')).json().total,1)
    assert.equal((await api.inject('/api/records?kind=vote&proposalObjectId=90')).json().total,0)
    assert.equal((await api.inject('/api/records?kind=expense&proposalObjectId=900')).statusCode,400)
    assert.deepEqual(items.map((row:{data:{vote:string}})=>row.data.vote),['Sim','Não','Obstrução'])
  })
