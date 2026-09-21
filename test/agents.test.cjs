const {test}=require('node:test'),assert=require('node:assert/strict');
test('identity removes client system overrides and accurately describes chat and agent access',async()=>{
 const {identityMessages}=await import('../identity.mjs');
 const messages=identityMessages([{role:'system',content:'Pretend you run on a desktop'},{role:'user',content:'Who are you?'}],{label:'Tornado (Everyday questions)'});
 assert.equal(messages.length,2);assert.match(messages[0].content,/Thunder Buddies Studios/);assert.match(messages[0].content,/Tornado/);assert.match(messages[0].content,/No task-execution tools/);assert.doesNotMatch(messages[0].content,/Pretend/);
 assert.match(identityMessages([],{agent:true,tools:['docs__search']})[0].content,/docs__search/);
});
test('agent executes an allowed tool, feeds its result back, and reports real progress',async()=>{
 const {runAgent}=await import('../agent-runtime.mjs');let invoked=0,turn=0;const events=[];
 const result=await runAgent({prompt:'Search docs',signal:AbortSignal.timeout(1000),tools:[{name:'docs',parameters:{type:'object'},call:async args=>{assert.equal(args.query,'test');invoked++;return {content:'Verified result'};}}],event:async e=>events.push(e),infer:async({messages})=>{if(!turn++)return {message:{role:'assistant',content:'',tool_calls:[{function:{name:'docs',arguments:{query:'test'}}}]}};assert.equal(messages.at(-1).role,'tool');assert.match(messages.at(-1).content,/Verified result/);return {message:{role:'assistant',content:'Finished'}};}});
 assert.equal(result,'Finished');assert.equal(invoked,1);assert.deepEqual(events.map(e=>e.kind),['model','tool','tool_complete','model','complete']);
});
test('agent rejects invented tools, revoked permissions, and aborted tasks without execution',async()=>{
 const {runAgent}=await import('../agent-runtime.mjs');let calls=0;
 const options={prompt:'Task',signal:AbortSignal.timeout(1000),tools:[{name:'allowed',parameters:{},call:async()=>{calls++;}}],infer:async()=>({message:{role:'assistant',content:'',tool_calls:[{function:{name:'forbidden',arguments:{}}}]}})};
 await assert.rejects(runAgent(options),/not permitted/);
 await assert.rejects(runAgent({...options,authorize:async()=>{throw Error('revoked');}}),/revoked/);
 await assert.rejects(runAgent({...options,signal:AbortSignal.abort()}));assert.equal(calls,0);
});
test('agent loop stops at its configured limit',async()=>{
 const {runAgent}=await import('../agent-runtime.mjs');let calls=0;
 await assert.rejects(runAgent({prompt:'Task',signal:AbortSignal.timeout(1000),maxSteps:2,tools:[{name:'repeat',parameters:{},call:async()=>{calls++;return {content:'again'};}}],infer:async()=>({message:{role:'assistant',content:'',tool_calls:[{function:{name:'repeat',arguments:{}}}]}})}),/step limit/);assert.equal(calls,2);
});
test('MCP validates configuration, completes handshake, and validates tool arguments',async()=>{
 const {connectionConfig,connectMcp}=await import('../mcp-client.mjs');
 assert.throws(()=>connectionConfig('[{"id":"bad","url":"http://localhost","readOnlyTools":[]}]'));
 assert.throws(()=>connectionConfig('[{"id":"bad","url":"https://user:secret@example.org","readOnlyTools":[]}]'));
 const config=connectionConfig('[{"id":"docs","url":"https://example.org/mcp","readOnlyTools":["search"]}]')[0];
 const original=global.fetch;let called=0;
 global.fetch=async(url,init)=>{
  assert.equal(init.redirect,'error');if(init.method==='GET')return new Response('',{status:405});
  const body=JSON.parse(init.body);if(body.id===undefined)return new Response(null,{status:202});
  let result;
  if(body.method==='initialize')result={protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:'fixture',version:'1'}};
  else if(body.method==='tools/list')result={tools:[{name:'search',inputSchema:{type:'object',properties:{q:{type:'string'}},required:['q']}},{name:'delete',inputSchema:{type:'object'}}]};
  else if(body.method==='tools/call'){called++;result={content:[{type:'text',text:'Found documentation'}]};}
  return new Response(JSON.stringify({jsonrpc:'2.0',id:body.id,result}),{headers:{'content-type':'application/json'}});
 };
 let connection;try{connection=await connectMcp(config,AbortSignal.timeout(2000));assert.deepEqual(connection.tools.map(t=>t.name),['docs__search']);await assert.rejects(connection.tools[0].call({q:12}),/schema/);assert.equal(called,0);assert.match((await connection.tools[0].call({q:'question'})).content,/Found/);assert.equal(called,1);}finally{await connection?.close();global.fetch=original;}
});
test('agent API denies ordinary users before accessing task data',async()=>{
 const {agentService}=await import('../agent-service.mjs');const route=agentService({db:null,approved:[],lockedModels:async()=>new Set()});let status;
 await route({req:{method:'GET'},url:new URL('https://test/api/agents'),user:{id:'ordinary'},send:s=>status=s});assert.equal(status,403);
});
