const {test}=require('node:test'),assert=require('node:assert/strict');
test('conversation mode validates role and keeps agent execution out of chat',async()=>{
 const {validateChatMode}=await import('../chat-modes.mjs');assert.equal(validateChatMode(undefined,false),'chat');
 for(const m of ['plan','research']){assert.equal(validateChatMode(m),m);assert.throws(()=>validateChatMode(m,false),e=>e.status===403);}
 for(const m of ['agent','unexpected',{},1])assert.throws(()=>validateChatMode(m),e=>e.status===400);
});
test('plan is non-executing and research describes actual evidence coverage',async()=>{
 const {applyChatMode}=await import('../chat-modes.mjs');const source=[{role:'system',content:'ThunderLink identity'},{role:'user',content:'Please help'}];
 assert.equal(applyChatMode(source,'chat'),source);const plan=applyChatMode(source,'plan');assert.match(plan[0].content,/planning only/);assert.equal(source[0].content,'ThunderLink identity');assert.deepEqual(plan[1],source[1]);
 assert.match(applyChatMode(source,'research')[0].content,/verification was unavailable/);assert.match(applyChatMode(source,'research',[{title:'Evidence'}])[0].content,/offline snapshot/);assert.doesNotMatch(applyChatMode(source,'research',[{}])[0].content,/No shared-library excerpts/);
 assert.equal(applyChatMode(source.slice(1),'plan')[0].role,'system');
});
