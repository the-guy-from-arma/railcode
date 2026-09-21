const {test}=require('node:test'),assert=require('node:assert/strict');
const {consume}=require('../ui/stream.js');
test('Safari reader-only streams preserve split Unicode and completed replies',async()=>{
 const bytes=new TextEncoder().encode('{"message":{"content":"Hello 🌩️"}}\n{"done":true}');let index=0,released=false;
 const response={ok:true,body:{getReader(){return {async read(){return index<bytes.length?{value:bytes.slice(index,index+=1),done:false}:{done:true};},releaseLock(){released=true;}};}}};
 assert.equal(response.body[Symbol.asyncIterator],undefined);
 const events=[];assert.equal((await consume(response,v=>events.push(v))).message.content,'Hello 🌩️');assert.equal(events.length,2);assert.equal(released,true);
});
test('reader failures cancel the network stream and release its lock',async()=>{
 let cancelled=false,released=false;const error=Error('Test callback failure');
 const response={ok:true,body:{getReader(){return {async read(){return {value:new TextEncoder().encode('{"message":{"content":"Hi"}}\n'),done:false};},async cancel(){cancelled=true;},releaseLock(){released=true;}};}}};
 await assert.rejects(()=>consume(response,()=>{throw error;}),e=>e===error);assert.equal(cancelled,true);assert.equal(released,true);
});
