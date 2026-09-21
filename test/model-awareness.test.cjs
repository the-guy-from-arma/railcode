const {test}=require('node:test'),assert=require('node:assert/strict');
test('runtime supplies public model purposes and qualifies operator training history',async()=>{
 const {identityMessages}=await import('../identity.mjs');
 const text=identityMessages([],{label:'Thunder (Advanced assistance)',catalog:[{name:'private::upstream',label:'Thunder (Advanced assistance)'},{name:'hidden',label:'Tornado (Everyday questions)'}]})[0].content;
 assert.match(text,/Tornado \(Everyday questions\)/);assert.match(text,/multi-model/);assert.match(text,/Operator-provided training history/);assert.doesNotMatch(text,/private::upstream|hidden/);assert.match(text,/not a live health check/);
 assert.match(identityMessages([])[0].content,/do not infer that no other models exist/);
});
test('agent retains supplied lineup during inference',async()=>{
 const {runAgent}=await import('../agent-runtime.mjs');
 await runAgent({prompt:'What other models exist?',catalog:[{label:'Hurricane (Coding & debugging)'}],tools:[],signal:AbortSignal.timeout(1000),infer:async({messages})=>{assert.match(messages[0].content,/Hurricane \(Coding & debugging\)/);return {message:{role:'assistant',content:'Hurricane'}};}});
});
