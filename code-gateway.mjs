import {toolsForMode,validateCodeArgs,codeInstructions} from './code-protocol.mjs';
import {identityMessages} from './identity.mjs';
import {rankModels} from './auto-router.mjs';
import {roleCanUse} from './admin-api.mjs';
import {presentation} from './model-presentation.mjs';
const error=(message,status=400)=>Object.assign(Error(message),{status});
export function codeGateway({db,approved,inventory,lockedModels,infer,allowedModels=(process.env.CODE_MODELS||process.env.AGENT_MODELS||'').split(',').filter(Boolean)}){
 const allow=new Set(allowedModels),busy=new Set();
 async function eligible(user){const [state,locks,access,settings]=await Promise.all([inventory.get(),lockedModels(),db.modelAccess(),db.modelPresentation?db.modelPresentation():new Map()]);const installed=new Set(state.models.map(m=>m.name));return approved.filter(m=>allow.has(m.name)&&installed.has(m.name)&&!locks.has(m.name)&&roleCanUse(user,m.name,access)).map(m=>({...m,label:presentation(m,settings).label}));}
 return async({req,res,url,user,session,send,json})=>{
  if(!user||!db)return send(403,{error:'Sign in to use ThunderLink Code tasks'});
  if(req.method==='GET'&&url.pathname==='/api/code/models')return send(200,{models:(await eligible(user)).map(m=>({name:m.name,label:m.label})),default:'thunderlink-auto'});
  if(req.method!=='POST'||url.pathname!=='/api/code/infer')return send(404,{error:'Not found'});
  try{
   const input=await json(req,48000),definitions=toolsForMode(input.mode),names=new Set(definitions.map(t=>t.name));
   if(input.tools!==undefined||!Array.isArray(input.messages)||!input.messages.length||input.messages.length>50||JSON.stringify(input.messages).length>26000)throw error('Invalid bounded coding context');
   const messages=input.messages.filter(m=>m?.role!=='system').map(m=>{
    if(!m||!['user','assistant','tool'].includes(m.role)||typeof m.content!=='string'||m.content.length>18000)throw error('Invalid coding message');
    const clean={role:m.role,content:m.content};
    if(m.role==='tool'){if(!names.has(m.tool_name))throw error('Unknown tool result');clean.tool_name=m.tool_name;}
    if(m.tool_calls!==undefined){if(m.role!=='assistant'||!Array.isArray(m.tool_calls)||m.tool_calls.length>4)throw error('Invalid tool calls');clean.tool_calls=m.tool_calls.map(c=>{validateCodeArgs(c.function?.name,c.function?.arguments,input.mode);return {function:{name:c.function.name,arguments:c.function.arguments}};});}
    return clean;
   });
   if(!messages.some(m=>m.role==='user'))throw error('A task is required');
   const choices=await eligible(user);let selected;
   if(input.model==='thunderlink-auto'){const ranked=rankModels(choices,{category:input.mode==='plan'?'planning':'coding',installed:new Set(choices.map(m=>m.name)),locks:new Set(),permitted:()=>true});selected=ranked[0]||choices[0];}else selected=choices.find(m=>m.name===input.model);
   if(!selected)throw error('No permitted coding model is ready. Please try again shortly.',503);
   if(busy.has(user.id))throw error('A coding inference is already running for this account',409);
   busy.add(user.id);const controller=new AbortController(),closed=()=>controller.abort();res.once('close',closed);
   try{
    const current=await db.user(session);if(!current||!(await eligible(current)).some(m=>m.name===selected.name))throw error('Account or model access changed',403);
    const context=identityMessages([{role:'user',content:codeInstructions(input.mode)},...messages],{environment:'code',agent:true,label:selected.label,catalog:choices,tools:[...names]});
    const result=await infer(selected.name,{messages:context,tools:definitions.map(t=>({type:'function',function:{name:t.name,description:t.description,parameters:t.parameters}})),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(180000)])},current,'code:'+user.id);
    const message=result?.message;if(message?.role!=='assistant'||message.content!==undefined&&typeof message.content!=='string')throw error('Invalid coding model response',502);
    const reply={role:'assistant',content:(message.content||'').slice(0,18000)};
    if(message.tool_calls?.length){if(!Array.isArray(message.tool_calls)||message.tool_calls.length>4)throw error('Model exceeded the tool-call limit',502);reply.tool_calls=message.tool_calls.map(c=>{validateCodeArgs(c.function?.name,c.function?.arguments,input.mode);return {function:{name:c.function.name,arguments:c.function.arguments}};});}
    return send(200,{model:selected.name,label:selected.label,message:reply});
   }finally{busy.delete(user.id);res.off('close',closed);controller.abort();}
  }catch(e){return send(e.status||400,{error:e.status||/Choose |Invalid |not permitted|Read the current/.test(e.message)?e.message:'Coding inference is unavailable. Try again shortly.'});}
 };
}
