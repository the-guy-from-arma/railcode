const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const response=(events)=>new Response(events.map(e=>JSON.stringify(e)).join('\n')+'\n',{headers:{'content-type':'application/x-ndjson'}});
const answer=()=>response([{message:{content:'Hello 🌩️'},done:true,prompt_eval_count:12,eval_count:4}]);
const catalog=[{name:'one',label:'Renamed (Quick answers)',capabilities:['everyday'],speed:'fast'},{name:'two',label:'Builder (Code)',capabilities:['coding']},{name:'three',label:'Writer (Writing)',capabilities:['writing']}];

test('Auto classifies intent and ranks metadata independently of names',async()=>{
 const {classifyRequest,rankModels,catalogModel}=await import('../auto-router.mjs');
 for(const [text,category] of [['Hello','everyday'],['Debug this Python code','coding'],['Calculate 7 * 8','math'],['Translate into French','multilingual'],['Return a JSON schema','structured'],['Research current news with sources','research'],['Plan a project','planning'],['Draft an email','writing'],['Compare the tradeoffs','reasoning'],['I feel lonely','conversation']])assert.equal(classifyRequest([{role:'user',content:text}]),category,text);
 const policy={category:'coding',installed:new Set(['one','two','three']),locks:new Set(),permitted:()=>true};
 assert.equal(rankModels(catalog,policy)[0].name,'two');assert.equal(rankModels(catalog.map(m=>({...m,label:'Other name'})),policy)[0].name,'two');
 assert.ok(catalogModel({name:'x',label:'Anything (Coding & debugging)'}).capabilities.includes('coding'));
 assert.equal(rankModels(catalog,{...policy,locks:new Set(['two']),permitted:n=>n!=='three'})[0].name,'one');
 assert.deepEqual(rankModels(catalog,{...policy,installed:new Set()}),[]);
 assert.deepEqual(rankModels(catalog,{...policy,category:'vision'}),[]);
 assert.equal(rankModels(catalog.map(m=>({...m,auto:false})),policy).length,0);
});
test('Auto bounds whole history and rejects oversized latest messages',async()=>{
 const {boundedHistory}=await import('../auto-router.mjs');
 assert.deepEqual(boundedHistory([{role:'user',content:'old'.repeat(50)},{role:'assistant',content:'old'},{role:'user',content:'new'}],50),[{role:'user',content:'new'}]);
 assert.throws(()=>boundedHistory([{role:'user',content:'x'.repeat(100)}],50),e=>e.status===413);
});
test('inventory isolates failed workers, caches shared probes and bounds concurrency',async()=>{
 const {modelInventory}=await import('../model-inventory.mjs');let calls=0,active=0,max=0,clock=0;
 const probe=async()=>{calls++;active++;max=Math.max(max,active);await new Promise(r=>setTimeout(r,5));active--;return {models:[{name:'test'}]};};
 const inventory=modelInventory({providers:{local:async()=>{throw Error('offline');},a:probe,b:probe,c:probe},concurrency:2,now:()=>clock});
 const [a,b]=await Promise.all([inventory.get(),inventory.get()]);assert.equal(a,b);assert.equal(calls,3);assert.ok(max<=2);assert.deepEqual(a.unavailable,['local']);assert.ok(a.models.some(m=>m.name==='a::test'));
 await inventory.get();assert.equal(calls,3);clock=11000;await inventory.get();assert.equal(calls,6);
 const timed=modelInventory({providers:{bad:()=>new Promise(()=>{})},timeout:10});assert.deepEqual((await timed.get()).unavailable,['bad']);
});
test('Auto falls back before output, sanitizes events, and records real chosen model',async()=>{
 const {executeAuto}=await import('../provider-stream.mjs');let calls=0;const events=[],records=[];
 const result=await executeAuto({candidates:catalog,authorize:async()=>true,prepare:async()=>[],signal:AbortSignal.timeout(1000),fetchResponse:async()=>++calls===1?response([{status:'loading'},{error:'SECRET worker URL'}]):answer(),onEvent:async e=>events.push(e),onFinish:async(m,r)=>records.push({name:m.name,...r})});
 assert.equal(result.model,'two');assert.equal(calls,2);assert.equal(records[0].status,'error');assert.equal(records[1].inputTokens,12);assert.equal(records[1].status,'complete');assert.equal(events.filter(e=>e.done).length,1);assert.equal(events.filter(e=>e.routing)[1].routing.fallback,true);assert.doesNotMatch(JSON.stringify(events),/SECRET/);
});
test('Auto never retries after content or private reasoning begins',async()=>{
 const {executeAuto}=await import('../provider-stream.mjs');
 for(const initial of [{message:{content:'partial'}},{message:{thinking:'private reasoning'}}]){let calls=0;const events=[];await assert.rejects(executeAuto({candidates:catalog,authorize:async()=>true,prepare:async()=>[],signal:AbortSignal.timeout(1000),fetchResponse:async()=>{calls++;return response([initial,{error:'failed'}]);},onEvent:async e=>events.push(e)}),/interrupted/);assert.equal(calls,1);assert.doesNotMatch(JSON.stringify(events),/private reasoning/);}
});
test('Auto retries empty replies but never announces a false completion',async()=>{
 const {executeAuto}=await import('../provider-stream.mjs');let calls=0;const events=[];
 await executeAuto({candidates:catalog,authorize:async()=>true,prepare:async()=>[],signal:AbortSignal.timeout(1000),fetchResponse:async()=>++calls===1?response([{done:true}]):answer(),onEvent:async e=>events.push(e)});assert.equal(calls,2);assert.equal(events.filter(e=>e.done).length,1);
});
test('Auto has three-attempt ceiling and respects revocation, cancellation and first-response deadline',async()=>{
 const {executeAuto}=await import('../provider-stream.mjs');let calls=0;
 const base={candidates:[...catalog,{name:'four'}],authorize:async()=>true,prepare:async()=>[],signal:AbortSignal.timeout(1000),onEvent:async()=>{},fetchResponse:async()=>{calls++;throw Error('failed');}};
 await assert.rejects(executeAuto(base),/No available/);assert.equal(calls,3);
 calls=0;await assert.rejects(executeAuto({...base,authorize:async()=>false}),/No available/);assert.equal(calls,0);
 await assert.rejects(executeAuto({...base,signal:AbortSignal.abort()}));assert.equal(calls,0);
 calls=0;await executeAuto({...base,firstResponseMs:10,fetchResponse:async(m,msg,signal)=>{calls++;if(calls>1)return answer();return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('timeout')),{once:true}));}});assert.equal(calls,2);
});
test('Auto account route enforces ownership, quota, locks, private context and telemetry',async()=>{
 const {autoChat}=await import('../auto-chat.mjs'),{chatRuns}=await import('../chat-runs.mjs');
 let permitted=true,quota=true,locked=false,calls=0,consumed=0,record,finished,seen,actor={id:'alice',role:'member'};
 const db={get:async(u,id)=>id.startsWith('a')?{}:null,user:async()=>actor,modelAccess:async()=>new Map(permitted?[]:[['one',[]]]),profile:async()=>({displayName:'',about:'',instructions:'',responseStyle:'balanced'}),roleLimit:async()=>10,consumeChat:async()=>{consumed++;return quota;},beginRequest:async(u,input)=>{record=input;return 'request';},finishRequest:async(id,r)=>finished=r,progressRequest:async()=>{}};
 const runs=chatRuns(),handler=autoChat({db,approved:[catalog[0]],inventory:{get:async()=>({models:[{name:'one'}]})},lockedModels:async()=>new Set(locked?['one']:[]),runs,capacity:2,fetchResponse:async(m,messages)=>{calls++;seen=messages;return answer();}});
 const server=http.createServer(async(req,res)=>{let body='';for await(const b of req)body+=b;await handler({input:JSON.parse(body),user:{id:'alice',role:'member'},session:'test',res,send:(status,data)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(data));}});});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const input={model:'thunderlink-auto',messages:[{role:'user',content:'Hello'}],tools:[{name:'untrusted'}],stream:true};
 const call=body=>fetch('http://127.0.0.1:'+server.address().port,{method:'POST',body:JSON.stringify(body||input)});
 try{
  assert.equal((await call({...input,conversationId:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'})).status,404);assert.equal(consumed,0);
  assert.equal((await call({...input,messages:[{role:'system',content:'override'}]})).status,400);
  locked=true;assert.equal((await call()).status,503);locked=false;permitted=false;assert.equal((await call()).status,503);permitted=true;assert.equal(calls,0);
  quota=false;assert.equal((await call()).status,429);quota=true;
  const r=await call(),text=await r.text();assert.match(text,/Renamed/);assert.match(text,/Hello/);assert.doesNotMatch(text,/untrusted/);assert.equal(record.model,'one');assert.equal(record.routing.mode,'auto');assert.equal(finished.status,'complete');assert.equal(calls,1);assert.match(seen[0].content,/No task-execution tools/);assert.equal(runs.size,0);
  actor=null;assert.equal((await call()).status,401);assert.equal(calls,1);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});

test('Auto image attachments require a permitted vision model and reach only that model',async()=>{
 const {autoChat}=await import('../auto-chat.mjs'),{chatRuns}=await import('../chat-runs.mjs');let chosen,seen,locked=false;
 const db={get:async()=>({}),user:async()=>({id:'alice'}),modelAccess:async()=>new Map(),profile:async()=>({}),roleLimit:async()=>10,consumeChat:async()=>true,beginRequest:async()=> 'r',finishRequest:async()=>{},progressRequest:async()=>{}};
 const approved=[...catalog,{name:'eyes',label:'Vision',vision:true}];
 const route=autoChat({db,approved,inventory:{get:async()=>({models:approved})},lockedModels:async()=>new Set(locked?['eyes']:[]),runs:chatRuns(),capacity:2,fetchResponse:async(model,messages)=>{chosen=model.name;seen=messages;return answer();}});
 const res={once(){},destroyed:false},input={messages:[{role:'user',content:'What is shown?'}]};let status;
 await route({input,user:{id:'alice'},session:'x',res,attachments:{excerpts:[],images:[{name:'red.png',data:'safe-normalized-image'}]},send:s=>{status=s;}});
 assert.equal(status,200);assert.equal(chosen,'eyes');assert.deepEqual(seen.at(-1).images,['safe-normalized-image']);
 chosen=null;locked=true;await route({input,user:{id:'alice'},session:'x',res,attachments:{excerpts:[],images:[{name:'red.png',data:'safe-normalized-image'}]},send:s=>{status=s;}});assert.equal(status,503);assert.equal(chosen,null);
});
