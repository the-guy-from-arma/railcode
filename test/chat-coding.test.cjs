const {test}=require('node:test'),assert=require('node:assert/strict');

test('coding questions stay in chat with coding-capable model routing and no execution tools',async()=>{
 const {identityMessages}=await import('../identity.mjs');
 const {classifyRequest}=await import('../auto-router.mjs');
 const {validateChatMode,applyChatMode}=await import('../chat-modes.mjs');
 const input=[{role:'user',content:'Review this JavaScript code: function add(a,b) { return a-b; }'}];
 assert.equal(classifyRequest(input),'coding');
 assert.equal(validateChatMode('chat',false),'chat');
 for(const environment of ['web','code']){
  const messages=applyChatMode(identityMessages(input,{environment}),'chat');
  assert.match(messages[0].content,/Do not require Agent mode for code review or code generation/);
  assert.match(messages[0].content,/never claim that suggested tests were run/);
  assert.match(messages[0].content,/Available tool names: none/);
  assert.deepEqual(messages[1],input[0]);
 }
 const agent=identityMessages(input,{agent:true,tools:['read_file']});
 assert.match(agent[0].content,/Available tool names: read_file/);
 assert.doesNotMatch(agent[0].content,/No task-execution tools are available/);
});

