import {test} from 'node:test'
import assert from 'node:assert/strict'
import {cacheEnabled,cacheMetrics} from '../apps/api/storage-cache.ts'
test('Cache is opt-in and cannot compete with shadow initialization',()=>{
 assert.equal(cacheEnabled({}),false)
 assert.equal(cacheEnabled({R2_CACHE_ENABLED:'true',R2_SHADOW_ENABLED:'true'}),false)
 assert.equal(cacheEnabled({R2_CACHE_ENABLED:'true',R2_SHADOW_ENABLED:'false'}),true)
})
test('Cache metrics accept only expected catalog, bounded counts and fields',()=>{
 const digest='a'.repeat(64)
 const base={catalogSha256:digest,rows:18542,partitions:14,pending:308,cacheBytes:1186555,elapsedMs:100,secret:'not logged'}
 const report=(v:object)=>'R2_CACHE_READY '+JSON.stringify(v)
 const result=cacheMetrics(report(base),'R2_CACHE_READY',digest)
 assert.equal(result.rows,18542)
 assert.equal(Object.hasOwn(result,'secret'),false)
 assert.throws(()=>cacheMetrics(report(base),'R2_CACHE_READY','b'.repeat(64)))
 assert.throws(()=>cacheMetrics(report({...base,cacheBytes:999999999}),'R2_CACHE_READY',digest))
 assert.throws(()=>cacheMetrics(report({...base,pending:20000}),'R2_CACHE_READY',digest))
 assert.throws(()=>cacheMetrics(report(base)+'\n'+report(base),'R2_CACHE_READY',digest))
 assert.throws(()=>cacheMetrics(report(base),'R2_CACHE_READY',digest,true))
})
