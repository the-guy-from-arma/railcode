const{test}=require('node:test'),assert=require('node:assert/strict');
test('shared gateway supplies live evidence without requiring native model tools',async()=>{
 const{knowledgeClient,addKnowledge}=await import('../knowledge-client.mjs');let calls=0;
 const client=knowledgeClient({nodes:[],research:{url:'https://research.example',key:'key'},fetcher:async()=>{calls++;return new Response(JSON.stringify({results:[{url:'https://source.example/article',title:'Evidence',text:'A retrieved article passage with sufficient detail for assessment.'.repeat(3),source:'Live web',snapshotDate:'2026-09-24',retrievalType:'live'}]}));}});
 const messages=[{role:'user',content:'Explain the discovery'}];
 assert.equal((await client.context(messages)).length,0);
 const references=await client.context(messages,{live:true});assert.equal(references.length,1);assert.equal(calls,1);
 const context=addKnowledge(messages,references);assert.match(context[0].content,/retrievalType.*live/);assert.equal(context.at(-1).content,messages[0].content);
 await client.context([{role:'user',content:'Use only the supplied text about current events'}],{live:true});assert.equal(calls,1);
});
test('live research sends only eligible latest queries and excludes common secrets',async()=>{
 const{researchQuery}=await import('../live-research.mjs');
 const q=(content,live=false)=>researchQuery([{role:'user',content}],{live});
 assert.equal(q('hello'),null);assert.equal(q('latest space research'),'latest space research');assert.equal(q('Explain photosynthesis',true),'Explain photosynthesis');
 for(const text of ['latest api_key=secret','today alice@example.org','search the web Bearer abc','latest C:\\Users\\me','x'.repeat(801)])assert.equal(q(text,true),null);
});
test('research validates endpoint, authenticates upstream, and bounds evidence',async()=>{
 const{liveResearchClient}=await import('../live-research.mjs');
 assert.throws(()=>liveResearchClient({url:'http://localhost'}));
 let request;const client=liveResearchClient({url:'https://research.example',key:'secret',fetcher:async(url,options)=>{request={url,options};return new Response(JSON.stringify({results:[{url:'https://source.example/article',text:'a'.repeat(5000)},{url:'file:///private',text:'invalid'}]}));}});
 const data=await client.search('example');assert.equal(data.results.length,1);assert.equal(data.results[0].text.length,4000);assert.equal(data.results[0].retrievalType,'live');assert.equal(request.options.headers.Authorization,'Bearer secret');assert.equal(request.options.redirect,'error');
 const huge=liveResearchClient({url:'https://research.example',key:'x',fetcher:async()=>new Response('x'.repeat(100001))});await assert.rejects(huge.search('q'),/too large/);
});
