const {test}=require('node:test'),assert=require('node:assert/strict');
test('search capability is distinguished from successful retrieval without mutating history',async()=>{
 const {addKnowledge}=await import('../knowledge-client.mjs');
 const messages=[{role:'system',content:'Identity'},{role:'user',content:'Can you search?'}];
 const enabled=addKnowledge(messages,[],{liveAvailable:true});
 assert.match(enabled[0].content,/server-managed internet search/);
 assert.match(enabled[0].content,/claim retrieval only when live reference excerpts/);
 assert.equal(messages[0].content,'Identity');
 assert.deepEqual(addKnowledge(messages,[],{liveAvailable:false}),messages);
});
