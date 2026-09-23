const {test}=require('node:test'),assert=require('node:assert/strict');
test('topic relevance favors named subjects over incidental court metadata',async()=>{
 const {referenceScore,usableReference,topicWords}=await import('../knowledge-relevance.mjs');
 const q='Explain plate tectonics. Answer in two sentences and cite a Wikipedia article URL.';
 assert.deepEqual(topicWords(q),['plate','tectonics']);
 const relevant={title:'Plate tectonics',text:'Plate tectonics describes the motion of Earth’s lithospheric plates and the resulting earthquakes and mountain building.',url:'https://en.wikipedia.org/wiki/Plate_tectonics'};
 const unrelated={title:'The Which One',text:'An unrelated docket record. '.repeat(8),url:'https://www.courtlistener.com/docket/1/'};
 assert.ok(referenceScore(q,relevant)>referenceScore(q,unrelated));assert.ok(usableReference(q,relevant));assert.equal(usableReference(q,unrelated),false);
 assert.equal(usableReference('A case holding',{title:'A case',text:'A case',url:unrelated.url}),false);
 assert.equal(usableReference(q,{...relevant,url:'javascript:alert(1)'}),false);
});
test('supplied-only questions avoid retrieval and scientific queries exclude incidental court cases',async()=>{
 const {suppliedContextOnly,usableReference}=await import('../knowledge-relevance.mjs');
 assert.equal(suppliedContextOnly('Use only this supplied passage: the observatory has four telescopes.'),true);
 assert.equal(suppliedContextOnly('Use only Wikipedia to explain volcanoes'),false);
 const hit={title:'Green v Gas Works',text:'Green gas court docket metadata with an unrelated dispute and record details. '.repeat(3),nodeId:'courtlistener',url:'https://www.courtlistener.com/docket/1/'};
 assert.equal(usableReference('Which gas do green plants absorb?',hit),false);
 const {knowledgeClient}=await import('../knowledge-client.mjs');
 let calls=0;const c=knowledgeClient({nodes:[{id:'wiki',url:'https://wiki.example',key:'x'.repeat(32)}],fetcher:async()=>{calls++;throw Error('should not fetch');}});
 assert.deepEqual(await c.context([{role:'user',content:'Use only this supplied passage: four telescopes.'}]),[]);assert.equal(calls,0);
});
