import {test} from 'node:test'
import assert from 'node:assert/strict'
import {shadowEnabled} from '../apps/api/storage-shadow.ts'
test('Storage shadow requires explicit opt-in and is disabled by default',()=>{
 assert.equal(shadowEnabled({}),false)
 assert.equal(shadowEnabled({R2_SHADOW_ENABLED:'false'}),false)
 assert.equal(shadowEnabled({R2_SHADOW_ENABLED:'TRUE'}),false)
 assert.equal(shadowEnabled({R2_SHADOW_ENABLED:'true'}),true)
})
