const {test}=require('node:test');const assert=require('node:assert/strict');
test('disconnect releases ownership before accounting and old cleanup cannot remove replacement',async()=>{
 const {chatRuns}=await import('../chat-runs.mjs');const registry=chatRuns();
 const old=registry.start('alice','one');old.stop();assert.equal(old.controller.signal.aborted,true);assert.equal(registry.has('alice'),false);
 const next=registry.start('alice','two');old.release();assert.equal(registry.has('alice'),true);assert.equal(registry.size,1);
 next.release();assert.equal(registry.size,0);
});
test('account recovery cannot cancel another account',async()=>{
 const {chatRuns}=await import('../chat-runs.mjs');const registry=chatRuns();const alice=registry.start('alice','one'),bob=registry.start('bob','one');
 registry.cancel({user:'alice'});assert.equal(alice.controller.signal.aborted,true);assert.equal(bob.controller.signal.aborted,false);assert.equal(registry.has('bob'),true);
});
