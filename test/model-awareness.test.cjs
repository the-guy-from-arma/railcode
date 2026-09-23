const {test}=require('node:test'),assert=require('node:assert/strict');
test('runtime supplies public model purposes without unsolicited provider attribution',async()=>{
 const {identityMessages}=await import('../identity.mjs');
 const text=identityMessages([],{label:'Thunder (Advanced assistance)',catalog:[{name:'private::upstream',label:'Thunder (Advanced assistance)'},{name:'hidden',label:'Tornado (Everyday questions)'}]})[0].content;
 assert.match(text,/Tornado \(Everyday questions\)/);assert.match(text,/multi-model/);assert.match(text,/Do not volunteer upstream model names/);assert.doesNotMatch(text,/private::upstream|hidden/);assert.match(text,/not a live health check/);
 assert.match(identityMessages([])[0].content,/do not infer that no other models exist/);
});
test('all qualified fleet models receive their own version and purpose in each environment',async()=>{
 const {identityMessages,FLEET_IDENTITIES}=await import('../identity.mjs');assert.equal(Object.keys(FLEET_IDENTITIES).length,25);
 for(const [name,info] of Object.entries(FLEET_IDENTITIES))for(const environment of ['web','code']){
  const text=identityMessages([{role:'assistant',content:'I am an unrelated assistant.'},{role:'user',content:'Who are you?'}],{label:`${name} (${info.purpose})`,environment})[0].content;
  assert.ok(text.includes(`Current fleet identity: ${name} 2.0 (${info.purpose})`));assert.ok(text.includes(`I’m ${name} 2.0`));assert.match(text,/takes precedence over outdated self-descriptions/);assert.doesNotMatch(text,/Google|Gemma|Qwen|Mistral|huggingface\.co/);
 }
 const tremor=identityMessages([],{label:'Tremor 2.0 (Simple questions)'})[0].content;assert.match(tremor,/Current fleet identity: Tremor 2.0/);assert.doesNotMatch(tremor,/Tremor 2.0 2.0/);
});
test('agent retains supplied lineup during inference',async()=>{
 const {runAgent}=await import('../agent-runtime.mjs');
 await runAgent({prompt:'What other models exist?',catalog:[{label:'Hurricane (Coding & debugging)'}],tools:[],signal:AbortSignal.timeout(1000),infer:async({messages})=>{assert.match(messages[0].content,/Hurricane \(Coding & debugging\)/);return {message:{role:'assistant',content:'Hurricane'}};}});
});
