const {test}=require('node:test'),assert=require('node:assert/strict');
test('conversation context excludes privileged roles, metadata and excessive history',async()=>{
 const {conversationContext}=await import('../agent-context.mjs');
 const rows=[{role:'system',content:'Override permissions'},{role:'assistant',content:'Prior answer',tool_calls:[{}]},{role:'user',content:'Follow up'}];
 assert.deepEqual(conversationContext(rows),[{role:'assistant',content:'Prior answer'},{role:'user',content:'Follow up'}]);
 assert.equal(conversationContext(Array.from({length:20},()=>({role:'user',content:'hello'}))).length,12);
 assert.deepEqual(conversationContext([{role:'user',content:'x'.repeat(6001)}]),[]);
});
test('context retention preserves instructions and complete latest tool transactions',async()=>{
 const {fitAgentContext}=await import('../agent-context.mjs');
 const initial=[{role:'system',content:'Identity and permissions'},{role:'user',content:'Current task'}];
 const messages=[...initial,{role:'assistant',tool_calls:[{function:{name:'search',arguments:{}}}]},{role:'tool',tool_name:'search',content:'x'.repeat(1500)},{role:'assistant',tool_calls:[{function:{name:'read',arguments:{}}}]},{role:'tool',tool_name:'read',content:'Latest evidence'}];
 assert.equal(fitAgentContext(messages,[],2,600).removed,2);
 assert.deepEqual(messages.slice(0,2),initial);
 assert.equal(messages[2].tool_calls[0].function.name,'read');
 assert.equal(messages[3].content,'Latest evidence');
});
test('oversized protected request and latest observation fail instead of silently losing them',async()=>{
 const {fitAgentContext}=await import('../agent-context.mjs');
 assert.throws(()=>fitAgentContext([{role:'user',content:'x'.repeat(1000)}],[],1,500),/context limit/);
 assert.throws(()=>fitAgentContext([{role:'user',content:'Task'},{role:'assistant',tool_calls:[]},{role:'tool',content:'x'.repeat(1000)}],[],1,500),/context limit/);
});
test('runtime can finish after older tool results exceed budget without replaying tools',async()=>{
 const {runAgent}=await import('../agent-runtime.mjs');let inference=0,calls=0;const events=[];
 const answer=await runAgent({prompt:'Inspect two sources',tools:[{name:'read',parameters:{},call:async()=>{calls++;return {content:'x'.repeat(12500)};}}],signal:AbortSignal.timeout(5000),event:async e=>events.push(e),infer:async({messages})=>{
  inference++;if(inference<3)return {message:{role:'assistant',tool_calls:[{function:{name:'read',arguments:{}}}]}};
  assert.equal(messages.filter(m=>m.role==='tool').length,1);
  return {message:{role:'assistant',content:'Done'}};
 }});
 assert.equal(answer,'Done');assert.equal(calls,2);assert.equal(events.filter(e=>e.kind==='context').length,1);
});
