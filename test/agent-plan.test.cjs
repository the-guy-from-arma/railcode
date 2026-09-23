const {test}=require('node:test'),assert=require('node:assert/strict');
test('plan snapshots bind the completed immutable text and never grant tools',async()=>{
 const {planSnapshot,executionInstructions}=await import('../agent-plan.mjs');
 const plan=planSnapshot({id:'one',mode:'plan',state:'completed',answer:'1. Read. 2. Validate.'});
 assert.match(executionInstructions(plan),/does not grant tool access/);
 assert.throws(()=>executionInstructions({...plan,text:'Changed'}),/changed/);
 for(const task of [{mode:'agent',state:'completed',answer:'x'},{mode:'plan',state:'running',answer:'x'},{mode:'plan',state:'completed',answer:'x'.repeat(8001)}])assert.throws(()=>planSnapshot(task));
});
test('web plan worker opens no connections and rejects model-invented tools',async()=>{
 const old=process.env.AGENT_MODELS;process.env.AGENT_MODELS='test';
 const {agentService}=await import('../agent-service.mjs');let finish,opened=0;const task={id:'one',model:'test',connections:[],prompt:'Prepare a plan',config:{mode:'plan',revisions:{}}};
 const db={agentClaim:async()=>task,agentOwner:async()=>({id:'alice',role:'developer'}),modelAccess:async()=>new Map(),agentEvent:async()=>{},agentFinish:async(id,state,answer)=>finish={state,answer}};
 let toolAttempt=false;
 const route=agentService({db,approved:[{name:'test'}],lockedModels:async()=>new Set(),personal:{open:async()=>{opened++;throw Error('Must not open');}},infer:async(model,input)=>{assert.deepEqual(input.tools,[]);return {message:toolAttempt?{role:'assistant',tool_calls:[{function:{name:'write',arguments:{}}}]}:{role:'assistant',content:'1. Inspect\n2. Verify'}};}});
 route.stop();try{await route.tick();assert.equal(finish.state,'completed');toolAttempt=true;await route.tick();assert.equal(finish.state,'failed');assert.equal(opened,0);}finally{route.stop();if(old===undefined)delete process.env.AGENT_MODELS;else process.env.AGENT_MODELS=old;}
});
test('plan execution requires owner access, matching digest and current connection permissions',async()=>{
 const old=process.env.AGENT_MODELS;process.env.AGENT_MODELS='test';
 const {agentService}=await import('../agent-service.mjs'),{planSnapshot}=await import('../agent-plan.mjs');
 const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',task={id,model:'test',mode:'plan',prompt:'Research',state:'completed',answer:'Read documentation.',connections:['docs']};let saved,enabled=true;
 const db={agentGet:async u=>u.id==='alice'?task:null,connectionsList:async()=>[{id:'docs',enabled,grants:['read'],revision:4}],modelAccess:async()=>new Map(),limit:async()=>true,agentCreate:async(u,input)=>{saved=input;return{id:'execution'};}};
 const route=agentService({db,approved:[{name:'test'}],lockedModels:async()=>new Set()});route.stop();
 async function request(owner,digest){let result;await route({req:{method:'POST'},url:new URL('https://test/api/agents/'+id+'/execute'),user:{id:owner,role:'developer'},json:async()=>({digest,config:{approvedPlan:{text:'forged'}}}),send:(status,data)=>result={status,data}});return result;}
 try{assert.equal((await request('bob',planSnapshot(task).digest)).status,404);assert.equal((await request('alice','wrong')).status,409);assert.equal(saved,undefined);assert.equal((await request('alice',planSnapshot(task).digest)).status,202);assert.equal(saved.config.approvedPlan.text,task.answer);assert.equal(saved.config.revisions.docs,4);enabled=false;assert.equal((await request('alice',planSnapshot(task).digest)).status,403);}finally{route.stop();if(old===undefined)delete process.env.AGENT_MODELS;else process.env.AGENT_MODELS=old;}
});
