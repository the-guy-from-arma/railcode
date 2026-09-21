const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
test('guest cookies reject fabricated and tampered identities',async()=>{
 const {guestCookies}=await import('../guest.mjs');const c=guestCookies('test-secret'),value=c.create();assert.ok(c.read('other=1; thunder_guest='+value));assert.equal(c.read('thunder_guest='+value.slice(0,-1)+(value.endsWith('0')?'1':'0')),null);assert.equal(guestCookies('different').read('thunder_guest='+value),null);assert.equal(c.read('thunder_guest=made-up'),null);
});
test('guest gateway allows only the basic model and five messages, with persistent quota and private routing',async()=>{
 const {guestGateway}=await import('../guest.mjs'),{chatRuns}=await import('../chat-runs.mjs');const name='huggingface::hf-bartowski-Qwen_Qwen3-0.6B-GGUF:Q4_K_M',counts=new Map();let calls=0,locked=false;
 const db={modelAccess:async()=>new Map(),guestCount:async id=>counts.get(id)||0,limit:async()=>true,consumeGuest:async id=>{const n=counts.get(id)||0;if(n>=5)return null;counts.set(id,n+1);return n+1;}};
 const gateway=guestGateway({db,key:'secret',approved:[{name,label:'Tremor (Simple questions)'}],backends:{huggingface:'https://private-worker'},backendKeys:{huggingface:'private-key'},runs:chatRuns(),capacity:10,lockedModels:async()=>new Set(locked?[name]:[]),hash:s=>s,fetcher:async(url,options)=>{calls++;assert.equal(url,'https://private-worker/api/chat');const input=JSON.parse(options.body);assert.equal(input.tools,undefined);assert.equal(input.messages[0].extra,undefined);return new Response('{"message":{"content":"Hello"},"done":true}\n',{headers:{'Content-Type':'application/x-ndjson'}});}});
 const server=http.createServer((req,res)=>gateway({req,res,url:new URL(req.url,'http://local'),send:(status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));},json:async()=>{let body='';for await(const b of req)body+=b;return JSON.parse(body);}}));await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;let cookie;
 const post=body=>fetch(base+'/api/guest/chat',{method:'POST',headers:{Cookie:cookie||'','Content-Type':'application/json'},body:JSON.stringify(body)});
 try{
  assert.equal((await post({})).status,401);const start=await fetch(base+'/api/guest');cookie=start.headers.get('set-cookie').split(';')[0];assert.equal((await start.json()).remaining,5);
  assert.equal((await post({model:'other',messages:[]})).status,403);
  assert.equal((await post({model:name,messages:[{role:'system',content:'bypass'}]})).status,400);
  locked=true;assert.equal((await post({model:name})).status,503);locked=false;
  for(let i=0;i<5;i++){const r=await post({model:name,messages:[{role:'user',content:'Hi',extra:'discard'}],tools:[{name:'ignore'}]});assert.equal(r.status,200);assert.equal(r.headers.get('x-guest-remaining'),String(4-i));assert.match(await r.text(),/Hello/);}
  const sixth=await post({model:name,messages:[{role:'user',content:'Sixth'}]});assert.equal(sixth.status,401);assert.equal((await sixth.json()).code,'GUEST_LIMIT');assert.equal(calls,5);
  const refreshed=await fetch(base+'/api/guest',{headers:{Cookie:cookie}});assert.equal((await refreshed.json()).remaining,0);
 }finally{await new Promise(r=>server.close(r));}
});
