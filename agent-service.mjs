import {connectionConfig,connectMcp} from './mcp-client.mjs';
import {runAgent} from './agent-runtime.mjs';
import {isAdmin,roleCanUse} from './admin-api.mjs';

export function agentService({db,approved,lockedModels,infer,modelCatalog=async()=>[],connect=connectMcp}){
 let connections=[],configurationError=false;
 try{connections=connectionConfig(process.env.MCP_CONNECTIONS||'[]');}catch{configurationError=true;console.error('Invalid MCP_CONNECTIONS configuration');}
 const allowed=new Set((process.env.AGENT_MODELS||'').split(',').map(x=>x.trim()).filter(Boolean));
 let busy=false;const controllers=new Map();
 const publicConnection=c=>c.public===true&&!c.tokenEnv;
 async function eligible(user,model){return !!user&&(isAdmin(user)||connections.some(publicConnection))&&allowed.has(model)&&approved.some(m=>m.name===model)&&!(await lockedModels()).has(model)&&roleCanUse(user,model,await db.modelAccess());}
 async function permitted(user,ids){if(isAdmin(user))return ids.every(id=>connections.some(c=>c.id===id));const profile=await db.profile(user);return ids.every(id=>profile.connections.includes(id)&&connections.some(c=>c.id===id&&publicConnection(c)));}
 async function tick(){
  if(!db||busy)return;busy=true;
  let task,controller,clients=[];
  try{
   task=await db.agentClaim();if(!task)return;
   controller=new AbortController();controllers.set(task.id,controller);
   const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(300000)]);
   const authorize=async()=>{const owner=await db.agentOwner(task);if(!await eligible(owner,task.model)||!await permitted(owner,task.connections))throw Error('Task permission changed');};
   await authorize();
   if(configurationError)throw Error('MCP configuration unavailable');
   for(const id of task.connections){
    const c=connections.find(c=>c.id===id);if(!c)throw Error('Connection no longer available');
    await db.agentEvent(task.id,{kind:'connection',text:'Connecting to '+(c.label||c.id)});
    clients.push(await connect(c,signal));
   }
   const tools=clients.flatMap(c=>c.tools);if(!tools.length)throw Error('No approved tools available');
   const answer=await runAgent({catalog:await modelCatalog(await db.agentOwner(task)),prompt:task.prompt,label:approved.find(m=>m.name===task.model)?.label,tools,signal,authorize,event:e=>db.agentEvent(task.id,e),infer:async input=>{
    const owner=await db.agentOwner(task);if(!owner)throw Error('Task permission changed');
    return infer(task.model,input,owner);
   }});
   await db.agentFinish(task.id,'completed',answer);
  }catch(e){
   console.error('Agent task failed:',e.name);
   if(task)await db.agentFinish(task.id,'failed','Task could not complete. Check the connection, model availability, and task limits before retrying.').catch(()=>{});
  }finally{
   controller?.abort();await Promise.allSettled(clients.map(c=>c.close()));if(task)controllers.delete(task.id);busy=false;
  }
 }
 const timer=db?setInterval(()=>void tick(),1500):null;timer?.unref();
 const route=async({req,url,user,send,json})=>{
  if(!user)return send(403,{error:'Sign in to use agent tasks.'});
  if(!isAdmin(user)&&!connections.some(publicConnection))return send(403,{error:'Agent tasks are currently in an administrator pilot.'});
  if(!db)return send(503,{error:'Task database unavailable'});
  if(req.method==='GET'&&url.pathname==='/api/agents'){
   const available=[];for(const m of approved)if(await eligible(user,m.name))available.push({name:m.name,label:m.label});
   const profile=await db.profile(user);
   return send(200,{pilot:true,configurationError,models:available,connections:connections.filter(c=>isAdmin(user)||publicConnection(c)&&profile.connections.includes(c.id)).map(c=>({id:c.id,label:c.label||c.id,tools:c.readOnlyTools})),tasks:await db.agentList(user)});
  }
  if(req.method==='POST'&&url.pathname==='/api/agents'){
   const input=await json(req,12000);
   if(configurationError)return send(503,{error:'MCP configuration needs attention.'});
   if(typeof input.prompt!=='string'||!input.prompt.trim()||input.prompt.length>6000||!Array.isArray(input.connections)||!input.connections.length||input.connections.length>3||new Set(input.connections).size!==input.connections.length||input.connections.some(id=>!connections.some(c=>c.id===id)))return send(400,{error:'Choose a connection and enter a task of up to 6,000 characters.'});
   if(!await eligible(user,input.model)||!await permitted(user,input.connections))return send(403,{error:'Enable an available connection in Settings and choose an allowed model.'});
   if(await db.agentPending()>=30)return send(429,{error:'The task queue is busy. Please try again shortly.'});
   if(!await db.limit('agent:'+user.id,20,3600))return send(429,{error:'Agent pilot limit reached. Try again later.'});
   try{return send(202,await db.agentCreate(user,input));}catch(e){if(e.code==='23505')return send(409,{error:'You already have a queued or running agent task.'});if(e.status)return send(e.status,{error:e.message});throw e;}
  }
  const detail=url.pathname.match(/^\/api\/agents\/([0-9a-f-]{36})$/);
  if(req.method==='GET'&&detail){const task=await db.agentGet(user,detail[1]);return task?send(200,{task}):send(404,{error:'Task not found'});}
  const cancel=url.pathname.match(/^\/api\/agents\/([0-9a-f-]{36})\/cancel$/);
  if(req.method==='POST'&&cancel){if(!await db.agentCancel(user,cancel[1]))return send(404,{error:'Active task not found'});controllers.get(cancel[1])?.abort();return send(200,{ok:true});}
  return send(404,{error:'Not found'});
 };
 route.connections=()=>connections.filter(publicConnection).map(c=>({id:c.id,label:c.label||c.id,tools:c.readOnlyTools}));
 return route;
}
