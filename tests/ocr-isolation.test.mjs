import {test} from 'node:test'
import assert from 'node:assert/strict'
import {isolationVerified} from '../scripts/documents/ocr/isolation.mjs'

const status=['Uid: 1000 1000 1000 1000','NoNewPrivs: 1','Seccomp: 2',
  ...['CapInh','CapPrm','CapEff','CapBnd','CapAmb'].map(field=>field+': 0000000000000000')].join('\n')
const mounts='1 0 0:1 / / ro,relatime - overlay overlay rw\n'+
  '2 1 0:2 / /tmp rw,nosuid,nodev,noexec - tmpfs tmpfs rw,size=16384k'
const valid={status,mounts,interfaces:['lo'],memory:'805306368',swap:'0',pids:'48',cpu:'100000 100000'}

test('aceita limites compatíveis ou mais restritivos em cgroup v2',()=>{
  assert.equal(isolationVerified(valid),true)
  assert.equal(isolationVerified({...valid,cpu:'25000 100000',memory:'536870912',pids:'32'}),true)
})

test('recusa rede, privilégios ou filtros ausentes',()=>{
  for(const interfaces of [[],['eth0'],['lo','eth0']])assert.equal(isolationVerified({...valid,interfaces}),false)
  for(const [from,to] of [['1000','0'],['NoNewPrivs: 1','NoNewPrivs: 0'],['Seccomp: 2','Seccomp: 0'],
      ...['CapInh','CapPrm','CapEff','CapBnd','CapAmb'].map(field=>[field+': ',field+': 1'])]){
    assert.equal(isolationVerified({...valid,status:status.replace(from,to)}),false,from)
  }
})

test('recusa cota indefinida, malformada ou acima do limite',()=>{
  for(const mismatch of [{memory:'max'},{memory:'805306369'},{pids:'49'},{swap:'1'},{swap:undefined},
    {cpu:'max 100000'},{cpu:'100001 100000'},{cpu:'1000 0'},{cpu:'100 100 100'}]){
    assert.equal(isolationVerified({...valid,...mismatch}),false,JSON.stringify(mismatch))
  }
})

test('raiz somente leitura e tmpfs limitado são obrigatórios',()=>{
  for(const [from,to] of [['ro,','rw,'],['/tmp','/other'],['- tmpfs','- ext4'],['size=16384k','size=16385k'],
    ['size=16384k',''],['noexec','exec'],['nosuid','suid'],['nodev','dev']]){
    assert.equal(isolationVerified({...valid,mounts:mounts.replace(from,to)}),false,from)
  }
  assert.equal(isolationVerified({...valid,mounts:mounts+'\n'+mounts}),false)
})
