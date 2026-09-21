const {test}=require('node:test');const assert=require('node:assert/strict');const {Readable}=require('node:stream');
test('audio worklet maintains resampling phase across hardware buffers',()=>{
 const vm=require('node:vm'),fs=require('node:fs');for(const rate of [48000,44100,16000]){let Capture;const output=[];const scope={sampleRate:rate,Float32Array,AudioWorkletProcessor:class{constructor(){this.port={postMessage:data=>output.push(...data)};}},registerProcessor:(name,type)=>Capture=type};vm.runInNewContext(fs.readFileSync(require('node:path').join(__dirname,'../ui/audio-capture.js'),'utf8'),scope);const c=new Capture();for(let start=0;start<rate;start+=128)c.process([[Float32Array.from({length:Math.min(128,rate-start)},(_,i)=>Math.sin((start+i)*2*Math.PI*440/rate))]]);assert.ok(output.length>=14400&&output.length<=16000);for(let i=0;i<output.length;i++)assert.ok(Math.abs(output[i]-Math.sin(i*2*Math.PI*440/16000))<.002);}
});
test('voice gateway requires accounts, keeps worker credentials private and bounds uploads',async()=>{
 const {voiceGateway}=await import('../voice-gateway.mjs');let called=0,sent,headers;
 const gateway=voiceGateway({db:{limit:async()=>true},key:'private-worker-key',services:{stt:'https://speech.example'},fetcher:async(url,init)=>{called++;headers=init.headers;return new Response(JSON.stringify({text:'Hello'}),{headers:{'Content-Type':'application/json'}});}});
 const run=async(body,user)=>{const req=Readable.from([Buffer.from(body)]);req.method='POST';const res={once(){},writeHead(code,h){sent={code,headers:h};},end(data){sent.data=data;}};await gateway({req,res,url:new URL('https://local/api/voice/stt'),user,send:(code,data)=>sent={code,data}});return sent;};
 assert.equal((await run('audio',null)).code,403);assert.equal(called,0);
 assert.equal((await run(Buffer.alloc(1500001),{id:'1'})).code,413);assert.equal(called,0);
 const ok=await run('audio',{id:'1'});assert.equal(ok.code,200);assert.equal(headers.Authorization,'Bearer private-worker-key');assert.equal(JSON.parse(ok.data).text,'Hello');assert.equal(ok.headers['Cache-Control'],'no-store');
});
test('voice gateway rejects overlapping requests and does not expose upstream errors',async()=>{
 const {voiceGateway}=await import('../voice-gateway.mjs');let release;const gate=new Promise(r=>release=r);const gateway=voiceGateway({db:{limit:async()=>true},key:'secret',services:{kokoro:'https://speech.example'},fetcher:async()=>{await gate;return new Response('secret internal traceback',{status:500});}});
 const call=async()=>{let result;const req=Readable.from([Buffer.from('{}')]);req.method='POST';await gateway({req,res:{once(){}},url:new URL('https://local/api/voice/kokoro'),user:{id:'u'},send:(code,data)=>result={code,data}});return result;};
 const first=call();await new Promise(r=>setImmediate(r));assert.equal((await call()).code,429);release();const done=await first;assert.equal(done.code,502);assert.doesNotMatch(JSON.stringify(done),/traceback|secret/);
});

