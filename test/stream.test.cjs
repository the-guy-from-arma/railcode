const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),{spawn}=require('node:child_process'),path=require('node:path');
const {consume}=require('../ui/stream.js');
test('stream decoder preserves split UTF-8, tool calls, and detects interrupted responses',async()=>{
 const bytes=Buffer.from(JSON.stringify({message:{content:'Hello 🌍'}})+'\n'+JSON.stringify({message:{tool_calls:[{function:{index:0,name:'list_files',arguments:{path:'.'}}}]},done:true})+'\n');
 let events=0;const r=new Response(new ReadableStream({start(c){for(let i=0;i<bytes.length;i+=3)c.enqueue(bytes.subarray(i,i+3));c.close();}}));const v=await consume(r,()=>events++);assert.equal(v.message.content,'Hello 🌍');assert.equal(v.message.tool_calls[0].function.name,'list_files');assert.equal(events,2);
 await assert.rejects(()=>consume(new Response('{"message":{"content":"partial"}}\n')),/before the response finished/);
 await assert.rejects(()=>consume(new Response('{"error":"Model is busy"}\n')),/Model is busy/);
});
test('gateway streams early events through private workers and bounds CPU threads',async()=>{
 let options;const mock=http.createServer(async(req,res)=>{if(req.url==='/api/tags'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({models:[{name:'qwen3.5:4b'}]}));}let body='';for await(const b of req)body+=b;const v=JSON.parse(body);options=v.options;assert.equal(v.stream,true);res.setHeader('Content-Type','application/x-ndjson');res.write('{"message":{"role":"assistant","content":"Hello"},"done":false}\n');setTimeout(()=>res.end('{"message":{"role":"assistant","content":" world"},"done":true}\n'),150);});await new Promise(r=>mock.listen(0,'127.0.0.1',r));
 const key='stream-test-'.repeat(4),children=[];const launch=(port,backends)=>{const p=spawn(process.execPath,['server.mjs'],{cwd:path.join(__dirname,'..'),env:{...process.env,PORT:String(port),ACCESS_KEY:key,DATABASE_URL:'',MODEL_BACKENDS:JSON.stringify(backends||{}),OLLAMA_URL:'http://127.0.0.1:'+mock.address().port},stdio:'pipe'});children.push(p);return p;};
 launch(18984);launch(18985,{worker:'http://127.0.0.1:18984'});
 try{for(const port of [18984,18985]){let ready=false;for(let i=0;i<60;i++){try{ready=(await fetch('http://127.0.0.1:'+port+'/health')).ok;if(ready)break;}catch{}await new Promise(r=>setTimeout(r,50));}assert.ok(ready);}
  const r=await fetch('http://127.0.0.1:18985/api/chat',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({model:'worker::qwen3.5:4b',messages:[{role:'user',content:'hello'}],stream:true})});let gotPartial=false;const result=await consume(r,event=>{if(event.message?.content==='Hello'){gotPartial=true;assert.equal(event.done,false);}});assert.ok(gotPartial);assert.equal(result.message.content,'Hello world');assert.ok(options.num_thread>=1&&options.num_thread<=8);
  const request=()=>fetch('http://127.0.0.1:18985/api/chat',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({model:'worker::qwen3.5:4b',messages:[{role:'user',content:'queued test'}],stream:true})});
  const first=await request(),second=await request();let position;
  const results=await Promise.all([consume(first),consume(second,event=>{if(event.status==='queued')position=event.position;})]);
  assert.equal(position,1);assert.ok(results.every(r=>r.message.content==='Hello world'));
 }finally{children.forEach(c=>c.kill());await new Promise(r=>mock.close(r));}
});
