const {test}=require('node:test'),assert=require('node:assert/strict');
test('profile validation bounds fields, excludes privilege fields, and keeps preferences below system identity',async()=>{
 const {validateProfile,personalize}=await import('../profile.mjs');
 const p=validateProfile({displayName:' Sam ',about:'Developer',instructions:'Use examples',responseStyle:'concise',connections:['learn','learn'],isAdmin:true});assert.equal(p.displayName,'Sam');assert.equal(p.isAdmin,undefined);assert.deepEqual(p.connections,['learn']);
 assert.throws(()=>validateProfile({...p,displayName:'a'.repeat(81)}));assert.throws(()=>validateProfile({...p,connections:['https://internal']}));assert.throws(()=>validateProfile(null));
 const messages=personalize([{role:'system',content:'Identity'},{role:'user',content:'Hello'}],p);assert.equal(messages[0].content,'Identity');assert.equal(messages[1].role,'user');assert.match(messages[1].content,/Use examples/);assert.equal(messages[2].content,'Hello');
});
test('personal MCP tasks require owned enabled connections and ignore operator credentials',async()=>{
 const old=process.env.MCP_CONNECTIONS,models=process.env.AGENT_MODELS;
 process.env.MCP_CONNECTIONS=JSON.stringify([{id:'learn',url:'https://learn.microsoft.com/api/mcp',readOnlyTools:['search'],public:true},{id:'private',url:'https://example.com/mcp',readOnlyTools:['search'],public:true,tokenEnv:'MCP_PRIVATE_TOKEN'}]);process.env.AGENT_MODELS='test';
 try{const {agentService}=await import('../agent-service.mjs');let selected=[],created=0;const db={connectionsList:async()=>selected.map(id=>({id,enabled:true,grants:['search'],revision:0})),modelAccess:async()=>new Map(),agentList:async()=>[],limit:async()=>true,agentPending:async()=>0,agentCreate:async()=>{created++;return {id:'test'};},agentClaim:async()=>null};const route=agentService({db,approved:[{name:'test',label:'Test'}],lockedModels:async()=>new Set()});assert.deepEqual(route.connections(),[]);
 const run=async connections=>{let result;await route({req:{method:'POST'},url:new URL('https://test/api/agents'),user:{id:'member',role:'developer'},json:async()=>({prompt:'Read docs',model:'test',connections}),send:(status,data)=>result={status,data}});return result;};
 assert.equal((await run(['learn'])).status,403);selected=['learn'];assert.equal((await run(['learn'])).status,202);assert.equal((await run(['private'])).status,403);assert.equal(created,1);
 }finally{if(old===undefined)delete process.env.MCP_CONNECTIONS;else process.env.MCP_CONNECTIONS=old;if(models===undefined)delete process.env.AGENT_MODELS;else process.env.AGENT_MODELS=models;}
});
