const {test}=require('node:test'),assert=require('node:assert/strict');
test('agent details remain owner scoped and admission errors preserve their status',async()=>{
 const old=process.env.MCP_CONNECTIONS,models=process.env.AGENT_MODELS;
 process.env.MCP_CONNECTIONS=JSON.stringify([{id:'docs',url:'https://example.com/mcp',public:true,readOnlyTools:['search']}]);process.env.AGENT_MODELS='test';
 try{
  const {agentService}=await import('../agent-service.mjs');
  const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';let failure=429;
  const db={connectionsList:async()=>[{id:'docs',enabled:true,grants:['search'],revision:0}],modelAccess:async()=>new Map(),agentClaim:async()=>null,agentPending:async()=>0,limit:async()=>true,agentGet:async(user,key)=>user.id==='alice'&&key===id?{id,state:'completed',answer:'Private answer'}:undefined,agentCreate:async()=>{throw Object.assign(Error('Full'),{status:failure});}};
  const route=agentService({db,approved:[{name:'test'}],lockedModels:async()=>new Set()});
  async function request(user,path,method='GET'){let result;await route({user:{id:user,role:'developer'},req:{method},url:new URL('https://test'+path),json:async()=>({prompt:'Research',model:'test',connections:['docs']}),send:(status,data)=>result={status,data}});return result;}
  assert.equal((await request('alice','/api/agents/'+id)).data.task.answer,'Private answer');
  assert.equal((await request('bob','/api/agents/'+id)).status,404);
  assert.equal((await request('alice','/api/agents','POST')).status,429);failure=403;
  assert.equal((await request('alice','/api/agents','POST')).status,403);
 }finally{if(old===undefined)delete process.env.MCP_CONNECTIONS;else process.env.MCP_CONNECTIONS=old;if(models===undefined)delete process.env.AGENT_MODELS;else process.env.AGENT_MODELS=models;}
});
test('agent checks revocation between two tools and bounds model context',async()=>{
 const {runAgent}=await import('../agent-runtime.mjs');let checks=0,calls=0;
 const options={prompt:'Search',signal:AbortSignal.timeout(2000),tools:[{name:'docs',parameters:{},call:async()=>{calls++;return {content:'Result'};}}],infer:async()=>({message:{role:'assistant',tool_calls:[{function:{name:'docs',arguments:{}}},{function:{name:'docs',arguments:{}}}]}})};
 await assert.rejects(runAgent({...options,authorize:async()=>{if(++checks===4)throw Error('Revoked');}}),/Revoked/);assert.equal(calls,1);
 await assert.rejects(runAgent({...options,prompt:'x'.repeat(25000)}),/context limit/);assert.equal(calls,1);
});

test('ordinary roles cannot access agent endpoints or self-assert owner privileges',async()=>{const {agentService}=await import('../agent-service.mjs');const {canUseAgents}=await import('../admin-api.mjs');const route=agentService({db:null,approved:[],lockedModels:async()=>new Set()});for(const role of ['member','builder','researcher','admin']){const user={id:'ordinary',role,isAdmin:true,canUseAgents:true};assert.equal(canUseAgents(user),false);for(const [method,path]of [['GET','/api/agents'],['POST','/api/agents'],['POST','/api/agents/definitions']]){let status;await route({req:{method},url:new URL('https://test'+path),user,send:code=>status=code});assert.equal(status,403);}}assert.equal(canUseAgents({id:'dev',role:'developer'}),true);assert.equal(canUseAgents({id:'dev',role:'dev'}),true);route.stop();});
