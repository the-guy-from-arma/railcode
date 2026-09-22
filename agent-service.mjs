import {setTimeout as delay} from 'node:timers/promises';
import {runAgent} from './agent-runtime.mjs';
import {roleCanUse,canUseAgents} from './admin-api.mjs';
import {connectionError} from './connection-network.mjs';
export function agentService({db,approved,lockedModels,infer,modelCatalog=async()=>[],personal}){
 const allowed=new Set((process.env.AGENT_MODELS||'').split(',').map(x=>x.trim()).filter(Boolean));
 let busy=false;const controllers=new Map();
 async function eligible(user,model){return canUseAgents(user)&&allowed.has(model)&&approved.some(m=>m.name===model)&&!(await lockedModels()).has(model)&&roleCanUse(user,model,await db.modelAccess());}
 async function permitted(user,ids,revisions){if(!user||!Array.isArray(ids)||!ids.length||ids.length>3||new Set(ids).size!==ids.length)return false;const rows=await db.connectionsList(user);return ids.every(id=>rows.some(c=>c.id===id&&c.enabled&&c.grants.length&&(!revisions||revisions[id]===c.revision)));}
 async function tick(){
  if(!db||busy)return;busy=true;let task,controller;const clients=[];
  try{
   task=await db.agentClaim();if(!task)return;controller=new AbortController();controllers.set(task.id,controller);
   const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(300000)]);
   const authorize=async()=>{const owner=await db.agentOwner(task);if(!task.config?.revisions||!await eligible(owner,task.model)||!await permitted(owner,task.connections,task.config.revisions))throw Error('Task permission changed');if(task.config.agent){const a=await db.agentDefinition(owner,task.config.agent);if(!a||a.revision!==task.config.agentRevision)throw Error('Agent changed');}return owner;};
   const owner=await authorize();
   for(const [index,id] of task.connections.entries()){const row=await db.connectionGet(owner,id);await db.agentEvent(task.id,{kind:'connection',text:'Connecting to '+row.label});clients.push(await db.connectionExclusive(owner,id,()=>personal.open(owner,row,{signal,namespace:'service'+(index+1)})));}
   const tools=clients.flatMap(c=>c.tools);if(!tools.length)throw Error('No approved tools available');
   const beforeTool=async(tool,args)=>{const owner=await authorize(),id=await db.approvalCreate(owner,task.id,tool.displayName||tool.name,args);await db.agentEvent(task.id,{kind:'approval',text:'Waiting for your approval: '+(tool.displayName||tool.name)});while(true){signal.throwIfAborted();await authorize();const state=await db.approvalGet(id);if(state==='approved')break;if(state!=='pending')throw Error('Action declined');await delay(1000,undefined,{signal});}await authorize();};
   const answer=await runAgent({catalog:await modelCatalog(owner),prompt:task.prompt,instructions:task.config.instructions||'',label:approved.find(m=>m.name===task.model)?.label,tools,signal,authorize,beforeTool,event:e=>db.agentEvent(task.id,e),infer:async input=>infer(task.model,input,await authorize())});
   await db.agentFinish(task.id,'completed',answer);
  }catch(e){console.error('Agent task failed:',e.name);if(task)await db.agentFinish(task.id,'failed',e.message==='Task context limit reached'?'This task exceeds the model context budget. Select fewer tools or shorten the task and agent instructions.':'Task stopped. An action may have been declined, a permission changed, or the connection/model became unavailable. Check its settings before starting a new task.').catch(()=>{});
  }finally{controller?.abort();await Promise.allSettled(clients.map(c=>c.close()));if(task)controllers.delete(task.id);busy=false;}
 }
 const timer=db?setInterval(()=>void tick(),1500):null;timer?.unref();
 const route=async({req,url,user,send,json})=>{
  if(!user)return send(403,{error:'Sign in to use agent tasks.'});if(!canUseAgents(user))return send(403,{error:'Agent Mode is available to developer accounts only.'});if(!db)return send(503,{error:'Task database unavailable'});
  try{
   const path=url.pathname;
   if(req.method==='GET'&&path==='/api/agents'){const models=[];for(const m of approved)if(await eligible(user,m.name))models.push({name:m.name,label:m.label});return send(200,{models,connections:(await db.connectionsList(user)).filter(c=>c.enabled&&c.grants.length).map(c=>({id:c.id,label:c.label,tools:c.grants})),agents:await db.agentsList(user),approvals:await db.approvalsList(user),tasks:await db.agentList(user)});}
   const definition=path.match(/^\/api\/agents\/definitions(?:\/([0-9a-f-]{36}))?$/);
   if(definition){const id=definition[1];if(req.method==='DELETE'&&id)return send(await db.agentDefinitionDelete(user,id)?200:404,{ok:true});if(!['POST','PUT'].includes(req.method))return send(405,{error:'Method not allowed'});const input=await json(req,10000);if(typeof input.name!=='string'||!input.name.trim()||input.name.length>80||typeof input.instructions!=='string'||input.instructions.length>3000)throw connectionError('Use a name up to 80 characters and instructions up to 3,000 characters.');if(!await eligible(user,input.model)||!await permitted(user,input.connections))throw connectionError('Choose an available model and 1–3 enabled connections.',403);return send(200,{agent:await db.agentDefinitionSave(user,input,id,input.revision)});}
   const approval=path.match(/^\/api\/agents\/approvals\/([0-9a-f-]{36})$/);
   if(approval&&req.method==='POST'){const {decision}=await json(req,1000);if(!['approved','denied'].includes(decision))throw connectionError('Choose approve or deny.');return send(await db.approvalDecide(user,approval[1],decision)?200:404,{ok:true});}
   if(req.method==='POST'&&path==='/api/agents'){
    const input=await json(req,12000);if(typeof input.prompt!=='string'||!input.prompt.trim()||input.prompt.length>6000)throw connectionError('Enter a task of up to 6,000 characters.');
    let definition;if(input.agent){if(!/^[0-9a-f-]{36}$/.test(input.agent))throw connectionError('Agent not found.',404);definition=await db.agentDefinition(user,input.agent);if(!definition)throw connectionError('Agent not found.',404);input.model=definition.model;input.connections=definition.connections;}
    if(!await eligible(user,input.model)||!await permitted(user,input.connections))throw connectionError('Choose an available model and 1–3 enabled connections.',403);
    if(await db.agentPending()>=30)throw connectionError('The task queue is busy. Please try again shortly.',429);if(!await db.limit('agent:'+user.id,20,3600))throw connectionError('Task limit reached. Try again later.',429);
    const rows=await db.connectionsList(user);input.config={revisions:Object.fromEntries(rows.filter(c=>input.connections.includes(c.id)).map(c=>[c.id,c.revision])),...(definition?{agent:definition.id,agentRevision:definition.revision,instructions:definition.instructions}:{})};return send(202,await db.agentCreate(user,input));
   }
   const detail=path.match(/^\/api\/agents\/([0-9a-f-]{36})$/);if(req.method==='GET'&&detail){const task=await db.agentGet(user,detail[1]);return task?send(200,{task}):send(404,{error:'Task not found'});}
   const cancel=path.match(/^\/api\/agents\/([0-9a-f-]{36})\/cancel$/);if(req.method==='POST'&&cancel){if(!await db.agentCancel(user,cancel[1]))return send(404,{error:'Active task not found'});controllers.get(cancel[1])?.abort();return send(200,{ok:true});}return send(404,{error:'Not found'});
  }catch(e){if(e.code==='23505')return send(409,{error:'You already have a queued or running task.'});if(e.status)return send(e.status,{error:e.message});throw e;}
 };
 route.connections=()=>[];route.stop=()=>clearInterval(timer);return route;
}
