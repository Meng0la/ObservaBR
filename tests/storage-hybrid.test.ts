import {test} from 'node:test'
import assert from 'node:assert/strict'
import {expenseHistorySql,expenseHistorySnapshotSql} from '../apps/api/app.ts'
import {hybridEnabled,hybridMetrics,hybridFailure} from '../apps/api/storage-hybrid.ts'
test('History uses the same projection and membership predicates for scoped and all-owner reference',()=>{
 assert.match(expenseHistorySql(true),/owner=\$1/)
 assert.match(expenseHistorySql(false),/owner is not null/)
 assert.match(expenseHistorySnapshotSql,/owner is not null/)
 const expression=(s:string)=>s.slice(s.indexOf('sum(')+4,s.indexOf(') as amount'))
 assert.equal(expression(expenseHistorySql(true)),expression(expenseHistorySql(false)))
 assert.ok(expenseHistorySnapshotSql.includes('('+expression(expenseHistorySql(true))+')::text'))
})
test('Hybrid history requires explicit separate gate and cache, not shadow',()=>{
 assert.equal(hybridEnabled({}),false)
 assert.equal(hybridEnabled({R2_HYBRID_HISTORY_ENABLED:'true'}),false)
 assert.equal(hybridEnabled({R2_HYBRID_HISTORY_ENABLED:'true',R2_CACHE_ENABLED:'true',R2_SHADOW_ENABLED:'true'}),false)
 assert.equal(hybridEnabled({R2_HYBRID_HISTORY_ENABLED:'true',R2_CACHE_ENABLED:'true'}),true)
})
test('Hybrid report requires unique membership and bounded metrics',()=>{
 const digest='a'.repeat(64)
 const v={catalogSha256:digest,currentRows:6,cachedRows:6,unchanged:1,updated:4,newRows:1,cacheOnly:1,mergedRows:6,uniqueRows:6,historyGroups:3,prepareMs:10,bulkLoadMs:5,queryMs:2,pythonPeakRssKiB:100,secret:'discard'}
 const encode=(o:object)=>'R2_HYBRID_HISTORY_OK '+JSON.stringify(o)
 assert.equal(hybridMetrics(encode(v),digest).uniqueRows,6)
 assert.equal(Object.hasOwn(hybridMetrics(encode(v),digest),'secret'),false)
 assert.throws(()=>hybridMetrics(encode({...v,uniqueRows:5}),digest))
 assert.throws(()=>hybridMetrics(encode({...v,cacheOnly:0}),digest))
 assert.throws(()=>hybridMetrics(encode(v),'b'.repeat(64)))
})

test('Hybrid diagnostics distinguish timeouts and allowlisted failures without raw output',()=>{
 assert.deepEqual(hybridFailure({killed:true,signal:'SIGTERM',stderr:'secret'},'hybrid_compare'),{stage:'hybrid_compare',reason:'PROCESS_TIMEOUT'})
 assert.deepEqual(hybridFailure({signal:'SIGKILL'},'hybrid_compare'),{stage:'hybrid_compare',reason:'PROCESS_SIGKILL'})
 assert.deepEqual(hybridFailure({code:1,stderr:'R2_SHADOW_FAILURE hybrid_bulk_load HYBRID_MEMBERSHIP_MISMATCH\n'},'hybrid_compare'),{stage:'hybrid_bulk_load',reason:'HYBRID_MEMBERSHIP_MISMATCH'})
 assert.deepEqual(hybridFailure({code:1,stderr:'R2_SHADOW_FAILURE private SECRET\n'},'hybrid_compare'),{stage:'hybrid_compare',reason:'PROCESS_EXIT_NONZERO'})
})
