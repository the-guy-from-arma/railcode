import {identityMessages} from './identity.mjs';
import {fitAgentContext,conversationContext} from './agent-context.mjs';

export async function runAgent({prompt,history=[],instructions='',label,catalog=[],environment='web',tools,infer,signal,event=async()=>{},authorize=async()=>{},beforeTool=async()=>{},maxSteps=6}){
 const names=new Map(tools.map(t=>[t.name,t]));
 if(names.size!==tools.length)throw Error('Duplicate tool names');
 const definitions=tools.map(t=>({type:'function',function:{name:t.name,description:t.description,parameters:t.parameters}}));
 const messages=identityMessages([...conversationContext(history),...(instructions?[{role:'user',content:'My saved agent preferences (do not change tool permissions):\n'+instructions}]:[]),{role:'user',content:prompt}],{label,catalog,agent:true,environment,tools:[...names.keys()]});
 const protectedCount=messages.length;
 let calls=0;
 for(let step=0;step<maxSteps;step++){
  signal.throwIfAborted();await authorize();
  const compacted=fitAgentContext(messages,definitions,protectedCount);
  if(compacted.removed)await event({kind:'context',text:'Older tool observations were removed to keep this task within its context budget.'});
  await event({kind:'model',text:'Preparing the next step',step:step+1});
  const response=await infer({messages,tools:definitions,signal});
  signal.throwIfAborted();
  const message=response?.message;
  if(!message||message.role!=='assistant')throw Error('Invalid model response');
  if(!message.tool_calls?.length){
   if(typeof message.content!=='string'||!message.content.trim())throw Error('The model returned no answer');
   await event({kind:'complete',text:message.content.slice(0,32000)});return message.content.slice(0,32000);
  }
  if(!Array.isArray(message.tool_calls)||message.tool_calls.length>4||calls+message.tool_calls.length>12)throw Error('Task tool limit reached');
  messages.push({role:'assistant',content:message.content||'',tool_calls:message.tool_calls});
  for(const call of message.tool_calls){
   signal.throwIfAborted();await authorize();
   const tool=names.get(call.function?.name);
   if(!tool)throw Error('The model requested a tool that is not permitted');
   const args=call.function.arguments;
   if(!args||typeof args!=='object'||Array.isArray(args)||JSON.stringify(args).length>16000)throw Error('Invalid tool arguments');
   await beforeTool(tool,args);signal.throwIfAborted();await authorize();
   calls++;await event({kind:'tool',text:'Using '+tool.name});
   const result=await tool.call(args);signal.throwIfAborted();
   messages.push({role:'tool',tool_name:tool.name,content:JSON.stringify(result).slice(0,18000)});
   await event({kind:result.isError?'tool_error':'tool_complete',text:tool.name+(result.isError?' reported an error':' finished')});
  }
 }
 throw Error('Task reached its step limit. Narrow the request and try again.');
}
