const test=require('node:test'),assert=require('node:assert/strict');
test('public media only proxies fixed approved files and never returns upstream credentials',async()=>{
 const {mediaPublication}=await import('../media-publication.mjs');
 assert.throws(()=>mediaPublication(JSON.stringify({'x.png':{url:'http://127.0.0.1/private',key:'x'.repeat(32)}})));
 let called=0,status,body;
 const handler=mediaPublication(JSON.stringify({'test.png':{url:'https://example.up.railway.app/jobs/'+'a'.repeat(32)+'/image.png',key:'x'.repeat(32)}}),async()=>{called++;return new Response(new Uint8Array([137,80,78,71,13,10,26,10]));});
 const res={writeHead(n){status=n;},end(x){body=x;}};
 await handler({method:'GET',url:'/testing/media-output/../../secret'},res);assert.equal(status,404);assert.equal(called,0);
 await handler({method:'GET',url:'/testing/media-output/test.png'},res);assert.equal(status,200);assert.equal(called,1);assert.equal(body.length,8);
 await handler({method:'GET',url:'/testing/media-output/test.png'},res);assert.equal(called,1);
});
