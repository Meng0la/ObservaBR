import {test} from 'node:test'
import assert from 'node:assert/strict'
import {shadowEnabled,parseShadowFailure} from '../apps/api/storage-shadow.ts'
test('Storage shadow requires explicit opt-in and is disabled by default',()=>{
 assert.equal(shadowEnabled({}),false)
 assert.equal(shadowEnabled({R2_SHADOW_ENABLED:'false'}),false)
 assert.equal(shadowEnabled({R2_SHADOW_ENABLED:'TRUE'}),false)
 assert.equal(shadowEnabled({R2_SHADOW_ENABLED:'true'}),true)
})

test('Shadow diagnostic accepts only explicit allowlisted codes and stages',()=>{
 assert.deepEqual(parseShadowFailure('R2_SHADOW_FAILURE catalog_fetch HTTP_ACCESS_DENIED\n'),{stage:'catalog_fetch',reason:'HTTP_ACCESS_DENIED'})
 assert.deepEqual(parseShadowFailure('R2_SHADOW_FAILURE snapshot_compare SNAPSHOT_HASH_CHANGED\n'),{stage:'snapshot_compare',reason:'SNAPSHOT_HASH_CHANGED'})
 assert.equal(parseShadowFailure('R2_SHADOW_FAILURE catalog_fetch secret-value\n'),undefined)
 assert.equal(parseShadowFailure('R2_SHADOW_FAILURE SECRET HTTP_ACCESS_DENIED\n'),undefined)
 assert.equal(parseShadowFailure('R2_SHADOW_FAILURE catalog_fetch HTTP_ACCESS_DENIED credential\n'),undefined)
 assert.equal(parseShadowFailure('R2_SHADOW_FAILURE catalog_fetch HTTP_ACCESS_DENIED\nR2_SHADOW_FAILURE catalog_fetch HTTP_NOT_FOUND'),undefined)
 assert.deepEqual(parseShadowFailure('R2_SHADOW_FAILURE catalog_fetch SDK_SIGNATURE_MISMATCH\n'),{stage:'catalog_fetch',reason:'SDK_SIGNATURE_MISMATCH'})
 assert.equal(parseShadowFailure(undefined),undefined)
})
