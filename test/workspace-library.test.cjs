const {test}=require('node:test'),assert=require('node:assert/strict');
test('skill imports are pinned, text-only, bounded and retain license provenance',async()=>{
 const {importSkill}=await import('../workspace-library.mjs');const calls=[];const input={repository:'example/skills',commit:'a'.repeat(40),path:'guide/SKILL.md'};
 const result=await importSkill(input,async(url,options)=>{calls.push(url);assert.equal(options.redirect,'error');return new Response(url.endsWith('/LICENSE')?'MIT license fixture':'Explain the test strategy.');});
 assert.equal(result.content,'Explain the test strategy.');assert.equal(result.source.license,'MIT license fixture');assert.equal(calls.length,2);assert.ok(calls.every(u=>u.startsWith('https://raw.githubusercontent.com/example/skills/'+input.commit+'/')));
 for(const value of [{...input,commit:'main'},{...input,path:'../SKILL.md'},{...input,repository:'https://internal'}])await assert.rejects(importSkill(value));
 await assert.rejects(importSkill(input,async()=>new Response('x'.repeat(12001))),/size limit/);
});
test('library routes enforce developer access and validate size before saving',async()=>{
 const {workspaceLibraryRoute}=await import('../workspace-library.mjs');let saved=false,result;const route=workspaceLibraryRoute({db:{limit:async()=>true,librarySave:async()=>{saved=true;}}});
 const call=async(user,input)=>{await route({req:{method:'POST'},user,json:async()=>input,send:(status,data)=>result={status,data}});return result;};
 assert.equal((await call({role:'member'},{action:'list'})).status,403);
 assert.equal((await call({id:'one',role:'developer'},{action:'save',kind:'skill',title:'Bad',content:'x'.repeat(3001)})).status,400);assert.equal(saved,false);
});
