import {test} from 'node:test'
import assert from 'node:assert/strict'
import {cents,decimal,matchKey,confirmedNet,reconcileNet} from '../scripts/reconcile-ceap.ts'

test('CEAP: exact cents, glosa and confirmed signed amounts',()=>{
 assert.equal(cents('-16142,92'),-1614292n)
 assert.equal(decimal(1614292n),'16142.92')
 assert.equal(confirmedNet('800','1000','200','0'),80000n)
 assert.equal(confirmedNet('-500','-500','0',''),-50000n)
 assert.equal(confirmedNet('-800','1000','200','0'),null)
 assert.equal(confirmedNet('800','1000','200','10'),null)
 assert.equal(reconcileNet(-80000n,80000n,true,true),80000n)
 assert.equal(reconcileNet(-50000n,-50000n,true,true),-50000n)
 assert.equal(reconcileNet(0n,0n,true,true),0n)
 assert.equal(reconcileNet(-100n,100n,false,true),null)
 assert.equal(reconcileNet(-100n,100n,true,false),null)
 assert.equal(reconcileNet(-100n,200n,true,true),null)
})
test('CEAP: document required and exact competence and components',()=>{
 const key=matchKey('123',2025,2,789,1,0,0,'1000','200')
 assert.equal(key,matchKey('123',2025,'02',789,1,'','', '1000,00','200.00'))
 assert.notEqual(key,matchKey('123',2025,3,789,1,0,0,'1000','200'))
 assert.notEqual(key,matchKey('123',2025,2,789,1,0,0,'1000','0'))
 assert.equal(matchKey('123',2025,2,0,1,0,0,'1000','200'),null)
})
