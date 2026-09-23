const {test}=require('node:test'),assert=require('node:assert/strict');
test('comparison uses identical evidence with no tools, records failure and timing separately',async()=>{
 const {compareModels}=await import('../agent-compare.mjs');const inputs=[];
 const result=await compareModels({models:[{name:'one',label:'One'},{name:'two',label:'Two'}],prompt:'Question',history:[],references:[{title:'Reference',url:'https://example.org',text:'Evidence'}],signal:new AbortController().signal,authorize:async()=>{},event:async()=>{},infer:async(name,input)=>{inputs.push(input);assert.deepEqual(input.tools,[]);assert.equal(input.referenceContextProvided,true);if(name==='two')throw Error('Unavailable');return {message:{role:'assistant',content:'Answer'}};}});
 assert.equal(result.results[0].answer,'Answer');assert.ok(result.results[1].error);assert.equal(result.references.length,1);assert.ok(result.results.every(r=>r.durationMs>=0));assert.match(result.answer,/does not establish accuracy/);
 const reference=m=>m.messages.find(m=>m.content.includes('reference snapshot')).content;assert.equal(reference(inputs[0]),reference(inputs[1]));
});
test('desktop cloud proxy permits only bounded fixed task routes',()=>{
 const {cloudRequest}=require('../desktop/code/cloud-tasks.cjs');assert.equal(cloudRequest('list').route,'/api/agents');assert.throws(()=>cloudRequest('get',{id:'../../admin'}));assert.throws(()=>cloudRequest('shell',{id:'a'.repeat(36)}));assert.throws(()=>cloudRequest('create',{prompt:'x'.repeat(16001)}));
});
