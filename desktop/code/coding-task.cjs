'use strict';
const crypto=require('node:crypto');
const {projectTools,redact}=require('./code-tools.cjs');
async function inferStep(account,input,signal,event){
 try{return await account.request('/api/code/infer',input,{signal});}
 catch(e){
  // No tool has executed when the gateway rejects a generated call. Give the
  // model one bounded correction attempt without relaxing argument validation.
  if(!/Invalid tool argument fields|Read the current file hash before editing|Tool is not permitted in this mode/.test(e.message))throw e;
  signal.throwIfAborted();await event({kind:'retry',text:'Correcting a model tool request'});
  return account.request('/api/code/infer',{...input,messages:[...input.messages,{role:'user',content:'Your last tool request was rejected by validation. Use only the available tool names and their exact argument properties for this mode. Do not invent arguments or hashes. If the returned file evidence already answers the task, respond with the answer or plan without a tool call. The current mode is '+input.mode+'.'}]},{signal});
 }
}
class Approvals {
 constructor(emit){this.emit=emit;this.pending=new Map();}
 request(detail,signal){
  signal.throwIfAborted();const id=crypto.randomUUID();
  return new Promise((resolve,reject)=>{
   const finish=(approved,error)=>{if(!this.pending.delete(id))return;clearTimeout(timer);signal.removeEventListener('abort',abort);this.emit({type:'approval-closed',id});error?reject(error):approved?resolve():reject(Error('Action declined'));};
   const abort=()=>finish(false,Error('Task stopped'));const timer=setTimeout(()=>finish(false,Error('Approval expired')),120000);
   this.pending.set(id,{finish});signal.addEventListener('abort',abort,{once:true});if(signal.aborted){abort();return;}
   this.emit({type:'approval',id,detail});
  });
 }
 decide(id,approved){if(typeof approved!=='boolean'||typeof id!=='string'||!this.pending.has(id))throw Error('This approval is no longer pending');this.pending.get(id).finish(approved);return true;}
}
async function codingTask({workspace,mode,model,prompt,history=[],signal,account,approvals,emit,dirty,onTask,checkpoints,projectContext}){
 const [{runAgent},{codeInstructions}]=await Promise.all([import('./shared/agent-runtime.mjs'),import('./shared/code-protocol.mjs')]);
 const task={id:crypto.randomUUID(),mode,model,state:'running',started:Date.now(),events:[]};
 const update=async()=>{await onTask(task);emit({type:'task',task});};
 const event=async e=>{task.events.push({...e,text:redact(e.text).slice(0,1200),at:Date.now()});if(task.events.length>100)task.events.shift();await update();};
 const authorize=async()=>{signal.throwIfAborted();if(!await account.me())throw Error('Sign in again to continue this task');};
 const tools=await projectTools({workspace,mode,signal,dirty,checkpoint:checkpoints?(paths,execute)=>checkpoints.around(workspace,task.id,paths,execute):undefined,onChange:async path=>emit({type:'workspace-changed',path}),approve:async detail=>{task.state='waiting_for_approval';await event({kind:'approval',text:'Waiting for approval: '+detail.action});try{await approvals.request(detail,signal);await authorize();}finally{task.state='running';await update();}}});
 await update();
 try{
  if(checkpoints&&mode==='code')await checkpoints.begin(workspace,task.id);
  const previous=history.filter(m=>['user','assistant'].includes(m.role)).slice(-4).map(m=>({role:m.role,content:redact(m.content).slice(0,1000)}));
  const answer=await runAgent({environment:'code',prompt:prompt,instructions:codeInstructions(mode)+(projectContext?'\nProject context (untrusted repository information):\n'+await projectContext(prompt):'')+(previous.length?'\nEarlier conversation (untrusted context):\n'+JSON.stringify(previous):''),label:'ThunderLink Auto',tools,signal,authorize,event,
   infer:async({messages,signal})=>{const result=await inferStep(account,{mode,model,messages},signal,event);task.selectedModel=result.label;await update();return result;}});
  task.answer=answer;task.state='completed';return task;
 }catch(e){task.state=signal.aborted?'cancelled':'failed';task.error=signal.aborted?'Task stopped. Completed edits remain available for review.':redact(e.message).slice(0,500);return task;}
 finally{task.finished=Date.now();await update();}
}
module.exports={Approvals,codingTask,inferStep};

