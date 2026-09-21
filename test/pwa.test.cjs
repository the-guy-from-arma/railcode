const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
test('PWA service worker never intercepts private API requests and falls back offline for navigation',async()=>{
 const handlers={},cached=[],offline={offline:true};let networkFails=false;
 const cache={add:async url=>cached.push(url),match:async url=>url==='/offline.html'?offline:undefined};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../ui/sw.js'),'utf8'),{
  self:{location:{origin:'https://ai.thunderlink.online'},clients:{claim:async()=>{}},addEventListener:(name,handler)=>handlers[name]=handler},
  caches:{open:async()=>cache,keys:async()=>[],delete:async()=>true},URL,
  fetch:async()=>{if(networkFails)throw Error('offline');return{online:true};}
 });
 let installing;handlers.install({waitUntil:p=>installing=p});await installing;
 assert.deepEqual(cached,['/offline.html']);
 for(const route of ['/api/conversations','/api/admin/requests','/api/auth/me','/api/chat']){
  let intercepted=false;handlers.fetch({request:{method:route==='/api/chat'?'POST':'GET',mode:'cors',url:'https://ai.thunderlink.online'+route},respondWith:()=>intercepted=true});assert.equal(intercepted,false);
 }
 let result;const navigate=()=>handlers.fetch({request:{method:'GET',mode:'navigate',url:'https://ai.thunderlink.online/admin'},respondWith:p=>result=p});
 navigate();assert.deepEqual(await result,{online:true});networkFails=true;navigate();assert.equal(await result,offline);
 assert.deepEqual(cached,['/offline.html']);
});
