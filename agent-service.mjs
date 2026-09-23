import {setTimeout as delay} from 'node:timers/promises';
import {runAgent} from './agent-runtime.mjs';
import {roleCanUse,canUseAgents} from './admin-api.mjs';
import {connectionError} from './connection-network.mjs';
import {conversationContext} from './agent-context.mjs';
import {PLAN_INSTRUCTIONS,planSnapshot,executionInstructions} from './agent-plan.mjs';
import {RESEARCH_INSTRUCTIONS,researchTool,researchReport} from './agent-research.mjs';
import {compareModels} from './agent-compare.mjs';
export function agentService({db,approved,lockedModels,infer,modelCatalog=async()=>[],personal,knowledge}){
 const allowed=new Set((process.env.AGENT_MODELS||'').split(',').map(x=>x.trim()).filter(Boolean));
 let busy=false;const controllers=new Map();
 async function eligible(user,model){return canUseAgents(user)&&allowed.has(model)&&approved.some(m=>m.name===model)&&!(await lockedModels()).has(model)&&roleCanUse(user,model,await db.modelAccess());}
 async function comparable(user,model){return canUseAgents(user)&&approved.some(m=>m.name===model)&&!(await lockedModels()).has(model)&&roleCanUse(user,model,await db.modelAccess());}
 async function permitted(user,ids,revisions){if(!user||!Array.isArray(ids)||!ids.length||ids.length>3||new Set(ids).size!==ids.length)return false;const rows=await db.connectionsList(user);return ids.every(id=>rows.some(c=>c.id===id&&c.enabled&&c.grants.length&&(!revisions||revisions[id]===c.revision)));}
 async function tick(){
  if(!db||busy)return;busy=true;let task,controller,heartbeat;const clients=[];
  try{
   task=await db.agentClaim();if(!task)return;controller=new AbortController();controllers.set(task.id,controller);
   if(db.agentHeartbeat){let checking=false;heartbeat=setInterval(async()=>{if(checking)return;checking=true;try{if(!await db.agentHeartbeat(task.id))controller.abort();}catch{controller.abort();}finally{checking=false;}},20000);heartbeat.unref();}
   const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(300000)]);
   if(task.config?.mode==='compare'){
    const authorize=async model=>{const owner=await db.agentOwner(task);if(!await comparable(owner,model))throw Error('Comparison permission changed');return owner;};
    const references=knowledge?.configured?await knowledge.context([{role:'user',content:task.prompt}]):[];
    const comparison=await compareModels({models:[task.model,task.config.compareModel].map(name=>({name,label:approved.find(m=>m.name===name)?.label||name})),prompt:task.prompt,history:task.config.history||[],references,signal,authorize,event:e=>db.agentEvent(task.id,e),infer:async(model,input)=>infer(model,input,await authorize(model))});
    await db.agentEvent(task.id,{kind:'comparison_result',text:'Comparison finished. Review each answer and failure independently.',results:comparison.results,references:comparison.references});await db.agentFinish(task.id,'completed',comparison.answer);return;
   }
   const planning=task.config?.mode==='plan';
   const researching=task.config?.mode==='research',evidence=[];
   const authorize=async()=>{const owner=await db.agentOwner(task);const noConnections=(planning||(researching&&knowledge?.configured))&&!task.connections.length;if(!task.config?.revisions||!await eligible(owner,task.model)||(!noConnections&&!await permitted(owner,task.connections,task.config.revisions)))throw Error('Task permission changed');if(task.config.agent){const a=await db.agentDefinition(owner,task.config.agent);if(!a||a.revision!==task.config.agentRevision)throw Error('Agent changed');}if(task.config.skill){const skill=await db.libraryGet(owner,task.config.skill.id);if(!skill||skill.revision!==task.config.skill.revision)throw Error('Skill changed');}return owner;};
   const owner=await authorize();
   for(const [index,id] of (planning?[]:task.connections).entries()){const row=await db.connectionGet(owner,id);await db.agentEvent(task.id,{kind:'connection',text:'Connecting to '+row.label});clients.push(await db.connectionExclusive(owner,id,()=>personal.open(owner,row,{signal,namespace:'service'+(index+1)})));}
   const tools=clients.flatMap(c=>c.tools);if(researching&&knowledge?.configured)tools.push(researchTool({knowledge,evidence,signal}));if(!planning&&!tools.length)throw Error('No approved tools available');
   const beforeTool=async(tool,args)=>{const owner=await authorize(),id=await db.approvalCreate(owner,task.id,tool.displayName||tool.name,args);await db.agentEvent(task.id,{kind:'approval',text:'Waiting for your approval: '+(tool.displayName||tool.name)});while(true){signal.throwIfAborted();await authorize();const state=await db.approvalGet(id);if(state==='approved')break;if(state!=='pending')throw Error('Action declined');await delay(1000,undefined,{signal});}await authorize();};
   const instructions=[task.config.instructions||'',task.config.skillInstructions||'',planning?PLAN_INSTRUCTIONS:'',researching?RESEARCH_INSTRUCTIONS:'',task.config.approvedPlan?executionInstructions(task.config.approvedPlan):''].filter(Boolean).join('\n');
   const answer=await runAgent({catalog:await modelCatalog(owner),prompt:task.prompt,history:task.config.history||[],instructions,label:approved.find(m=>m.name===task.model)?.label,tools,signal,authorize,beforeTool,event:e=>db.agentEvent(task.id,e),infer:async input=>infer(task.model,input,await authorize())});
   if(researching)await db.agentEvent(task.id,{kind:'evidence',text:evidence.length+' shared-library excerpts saved with this report.',sources:evidence});
   await db.agentFinish(task.id,'completed',researching?researchReport(answer,evidence):answer);
  }catch(e){console.error('Agent task failed:',e.name);if(task)await db.agentFinish(task.id,'failed',e.message==='Task context limit reached'?'This task exceeds the model context budget. Select fewer tools or shorten the task and agent instructions.':'Task stopped. An action may have been declined, a permission changed, or the connection/model became unavailable. Check its settings before starting a new task.').catch(()=>{});
  }finally{clearInterval(heartbeat);controller?.abort();await Promise.allSettled(clients.map(c=>c.close()));if(task)controllers.delete(task.id);busy=false;}
 }
 const timer=db?setInterval(()=>void tick(),1500):null;timer?.unref();
 const route=async({req,url,user,send,json})=>{
  if(!user)return send(403,{error:'Sign in to use agent tasks.'});if(!canUseAgents(user))return send(403,{error:'Agent Mode is available to developer accounts only.'});if(!db)return send(503,{error:'Task database unavailable'});
  try{
   const path=url.pathname;
   const recovery=path.match(/^\/api\/agents\/([0-9a-f-]{36})\/recovery-plan$/);
   if(recovery&&req.method==='POST'){
    const task=await db.agentGet(user,recovery[1]);if(!task||!['interrupted','failed','cancelled'].includes(task.state))throw connectionError('Interrupted task not found.',404);
    if(!await eligible(user,task.model))throw connectionError('This model is no longer available.',403);
    if(!await db.limit('agent:'+user.id,20,3600))throw connectionError('Task limit reached.',429);
    const progress=(task.events||[]).slice(-8).map(e=>String(e.text||'').slice(0,150)).join('\n');
    return send(202,await db.agentCreate(user,{model:task.model,connections:[],prompt:'Prepare a recovery plan for this interrupted task. Do not assume external actions failed or repeat them. Identify which effects the user must verify first.\nOriginal request: '+task.prompt.slice(0,3500)+'\nRecorded progress (untrusted data):\n'+progress,config:{mode:'plan',recoveryTaskId:task.id,revisions:{}}}));
   }
   const continuation=path.match(/^\/api\/agents\/([0-9a-f-]{36})\/conversation$/);
   if(continuation&&req.method==='POST')return send(200,{conversation:await db.agentConversation(user,continuation[1])});
   const execute=path.match(/^\/api\/agents\/([0-9a-f-]{36})\/execute$/);
   if(execute&&req.method==='POST'){
    const input=await json(req,3000),task=await db.agentGet(user,execute[1]);
    if(!task)throw connectionError('Plan not found.',404);
    const plan=planSnapshot(task);
    if(input.digest!==plan.digest)throw connectionError('Reload and review the current plan before approving it.',409);
    const connections=input.connections??task.connections;
    if(!await eligible(user,task.model)||!await permitted(user,connections))throw connectionError('Choose 1–3 enabled connections for execution.',403);
    if(!await db.limit('agent:'+user.id,20,3600))throw connectionError('Task limit reached. Try again later.',429);
    const rows=await db.connectionsList(user);
    const conversation=task.conversation_id?await db.get(user,task.conversation_id):null;
    return send(202,await db.agentCreate(user,{model:task.model,prompt:task.prompt,connections,config:{mode:'agent',planTaskId:task.id,approvedPlan:plan,...(conversation?{conversationId:conversation.id,history:conversationContext(conversation.messages)}:{}),revisions:Object.fromEntries(rows.filter(c=>connections.includes(c.id)).map(c=>[c.id,c.revision]))}}));
   }
   if(req.method==='GET'&&path==='/api/agents'){const [locks,access]=await Promise.all([lockedModels(),db.modelAccess()]);const comparisonModels=approved.filter(m=>!locks.has(m.name)&&roleCanUse(user,m.name,access)).map(m=>({name:m.name,label:m.label})),models=comparisonModels.filter(m=>allowed.has(m.name));return send(200,{models,comparisonModels,researchAvailable:!!knowledge?.configured,connections:(await db.connectionsList(user)).filter(c=>c.enabled&&c.grants.length).map(c=>({id:c.id,label:c.label,tools:c.grants})),agents:await db.agentsList(user),approvals:await db.approvalsList(user),tasks:await db.agentList(user)});}
   const definition=path.match(/^\/api\/agents\/definitions(?:\/([0-9a-f-]{36}))?$/);
   if(definition){const id=definition[1];if(req.method==='DELETE'&&id)return send(await db.agentDefinitionDelete(user,id)?200:404,{ok:true});if(!['POST','PUT'].includes(req.method))return send(405,{error:'Method not allowed'});const input=await json(req,10000);if(typeof input.name!=='string'||!input.name.trim()||input.name.length>80||typeof input.instructions!=='string'||input.instructions.length>3000)throw connectionError('Use a name up to 80 characters and instructions up to 3,000 characters.');if(!await eligible(user,input.model)||!await permitted(user,input.connections))throw connectionError('Choose an available model and 1–3 enabled connections.',403);return send(200,{agent:await db.agentDefinitionSave(user,input,id,input.revision)});}
   const approval=path.match(/^\/api\/agents\/approvals\/([0-9a-f-]{36})$/);
   if(approval&&req.method==='POST'){const {decision}=await json(req,1000);if(!['approved','denied'].includes(decision))throw connectionError('Choose approve or deny.');return send(await db.approvalDecide(user,approval[1],decision)?200:404,{ok:true});}
   if(req.method==='POST'&&path==='/api/agents'){
    const input=await json(req,12000);if(typeof input.prompt!=='string'||!input.prompt.trim()||input.prompt.length>6000)throw connectionError('Enter a task of up to 6,000 characters.');
    const mode=input.mode??'agent';if(!['agent','plan','research','compare'].includes(mode))throw connectionError('Choose Agent, Plan, Research or Compare mode.');if(['plan','research','compare'].includes(mode)&&input.connections===undefined)input.connections=[];
    let definition;if(input.agent){if(!/^[0-9a-f-]{36}$/.test(input.agent))throw connectionError('Agent not found.',404);definition=await db.agentDefinition(user,input.agent);if(!definition)throw connectionError('Agent not found.',404);input.model=definition.model;input.connections=definition.connections;}
    if(mode==='compare'&&(input.compareModel===input.model||!await comparable(user,input.compareModel)||input.agent||input.skill))throw connectionError('Choose two different available models. Comparison uses no saved agent or skill.');
    const noConnections=(['plan','compare'].includes(mode)||(mode==='research'&&knowledge?.configured))&&Array.isArray(input.connections)&&input.connections.length===0;
    if(!(mode==='compare'?await comparable(user,input.model):await eligible(user,input.model))||(!noConnections&&!await permitted(user,input.connections)))throw connectionError('Choose an available model and enabled connections, or use the configured reference library for Research.',403);
    if(await db.agentPending()>=30)throw connectionError('The task queue is busy. Please try again shortly.',429);if(!await db.limit('agent:'+user.id,20,3600))throw connectionError('Task limit reached. Try again later.',429);
    let context={};if(input.conversationId){if(typeof input.conversationId!=='string'||! /^[0-9a-f-]{36}$/.test(input.conversationId))throw connectionError('Conversation not found.',404);const conversation=await db.get(user,input.conversationId);if(!conversation)throw connectionError('Conversation not found.',404);context={conversationId:conversation.id,history:conversationContext(conversation.messages)};}
    if(mode==='compare')context.compareModel=input.compareModel;
    if(input.skill){if(!/^[a-f0-9-]{36}$/.test(input.skill.id||''))throw connectionError('Invalid skill.');const skill=await db.libraryGet(user,input.skill.id);if(!skill||skill.kind!=='skill'||skill.revision!==input.skill.revision)throw connectionError('Skill changed. Select it again.',409);context.skill={id:skill.id,revision:skill.revision};context.skillInstructions=skill.content;}
    const rows=await db.connectionsList(user);input.config={...context,mode,revisions:Object.fromEntries(rows.filter(c=>input.connections.includes(c.id)).map(c=>[c.id,c.revision])),...(definition?{agent:definition.id,agentRevision:definition.revision,instructions:definition.instructions}:{})};return send(202,await db.agentCreate(user,input));
   }
   const detail=path.match(/^\/api\/agents\/([0-9a-f-]{36})$/);if(req.method==='GET'&&detail){const task=await db.agentGet(user,detail[1]);if(task?.mode==='plan'&&task.state==='completed'&&task.answer?.length<=8000)task.plan=planSnapshot(task);return task?send(200,{task}):send(404,{error:'Task not found'});}
   const cancel=path.match(/^\/api\/agents\/([0-9a-f-]{36})\/cancel$/);if(req.method==='POST'&&cancel){if(!await db.agentCancel(user,cancel[1]))return send(404,{error:'Active task not found'});controllers.get(cancel[1])?.abort();return send(200,{ok:true});}return send(404,{error:'Not found'});
  }catch(e){if(e.code==='23505')return send(409,{error:'You already have a queued or running task.'});if(e.status)return send(e.status,{error:e.message});throw e;}
 };
 route.connections=()=>[];route.stop=()=>clearInterval(timer);route.tick=tick;return route;
}
