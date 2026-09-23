const {test}=require('node:test'),assert=require('node:assert/strict');
test('research preserves bounded source excerpts, rejects invalid queries and reports missing evidence',async()=>{
 const {researchTool,researchReport}=await import('../agent-research.mjs');const evidence=[];
 const tool=researchTool({signal:new AbortController().signal,evidence,knowledge:{search:async()=>({partial:true,unavailable:['offline'],results:[{title:'Source',url:'https://example.org/doc',snapshotDate:'2025-01-01',text:'x'.repeat(2000)},{url:'javascript:alert(1)',text:'bad'}]})}});
 for(const args of [{query:''},{query:'x',url:'https://other'},{query:1}])await assert.rejects(tool.call(args));
 const result=await tool.call({query:'Relevant topic'});assert.equal(result.sources.length,1);assert.equal(result.sources[0].text.length,1400);assert.equal(result.partial,true);
 await tool.call({query:'Repeated topic'});assert.equal(evidence.length,1);
 assert.match(researchReport('Answer',evidence),/https:\/\/example.org\/doc/);assert.match(researchReport('Unverified',[]),/No shared-library sources/);
});
