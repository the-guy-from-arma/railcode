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
