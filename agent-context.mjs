// Independently implemented bounded context retention. Tool transactions stay atomic.
export function conversationContext(messages=[]) {
 const selected=[];let remaining=6000;
 for(const message of [...messages].reverse()){
  if(!['user','assistant'].includes(message?.role)||typeof message.content!=='string')continue;
  if(message.content.length>remaining)break;
  selected.unshift({role:message.role,content:message.content});remaining-=message.content.length;
  if(selected.length===12)break;
 }
 return selected;
}
export function fitAgentContext(messages, definitions, protectedCount, limit=24000) {
 const size=()=>JSON.stringify(messages).length+JSON.stringify(definitions).length;
 if(size()<=limit)return {removed:0};
 // Identity, saved preferences and the current request must never be truncated.
 if(JSON.stringify(messages.slice(0,protectedCount)).length+JSON.stringify(definitions).length>limit)
  throw Error('Task context limit reached');
 let removed=0;
 while(size()>limit){
  const start=protectedCount;
  if(start>=messages.length)throw Error('Task context limit reached');
  let end=start+1;
  while(end<messages.length&&messages[end].role==='tool')end++;
  // Keep the latest observation so the agent can respond to the tool it just used.
  if(end===messages.length)throw Error('Task context limit reached');
  removed+=end-start;messages.splice(start,end-start);
 }
 return {removed};
}
