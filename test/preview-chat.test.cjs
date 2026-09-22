const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),{spawn}=require('node:child_process'),path=require('node:path');
test('preview chat rejects before retrieval or inference while other models still route',async()=>{
 let calls=0;const upstream=http.createServer((req,res)=>{calls++;res.setHeader('Content-Type','application/json');res.end(JSON.stringify({message:{role:'assistant',content:'unit fixture'},done:true}));});
 await new Promise(r=>upstream.listen(0,'127.0.0.1',r));
 const probe=http.createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
 const key='test-only-preview-key-1234567890',reason='Cataclysm is not ready for interactive chat. Choose another model.';
 const child=spawn(process.execPath,['server.mjs'],{cwd:path.resolve(__dirname,'..'),windowsHide:true,env:{...process.env,PORT:String(port),ACCESS_KEY:key,DATABASE_URL:'',KNOWLEDGE_NODES:'[]',KNOWLEDGE_URL:'',MODEL_BACKENDS:JSON.stringify({test:'http://127.0.0.1:'+upstream.address().port}),MODEL_BACKEND_KEYS:'{}',PUBLIC_MODELS:JSON.stringify([{name:'cataclysm::grok-1',chatDisabledReason:reason}])},stdio:'pipe'});
 let logs='';child.stderr.on('data',d=>logs+=d);child.stdout.resume();const url='http://127.0.0.1:'+port;
 try{
  let ready=false;for(let i=0;i<100;i++){try{if((await fetch(url+'/health')).ok){ready=true;break;}}catch{}if(child.exitCode!==null)throw Error(logs);await new Promise(r=>setTimeout(r,50));}assert.ok(ready,logs);
  async function chat(model){return fetch(url+'/api/chat',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({model,messages:[{role:'user',content:'Hello'}],stream:false})});}
  const blocked=await chat('cataclysm::grok-1');assert.equal(blocked.status,503);assert.deepEqual(await blocked.json(),{code:'MODEL_PREVIEW_ONLY',error:reason});assert.equal(calls,0);
  const normal=await chat('test::normal');assert.equal(normal.status,200);assert.equal((await normal.json()).message.content,'unit fixture');assert.equal(calls,1);
 }finally{child.kill();await new Promise(r=>child.exitCode!==null?r():child.once('exit',r));await new Promise(r=>upstream.close(r));}
});

