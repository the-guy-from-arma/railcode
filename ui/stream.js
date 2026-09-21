(function(root){
 async function consume(response,onEvent=()=>{}){
  if(!response.ok){const v=await response.json().catch(()=>({}));throw Object.assign(Error(v.error||'Request failed: '+response.status),{code:v.code,status:response.status});}
  const message={role:'assistant',content:''},calls=new Map();let done=false,buffer='';const decoder=new TextDecoder();
  const event=v=>{if(v.error)throw Error(v.error);if(v.message?.content)message.content+=v.message.content;for(const call of v.message?.tool_calls||[])calls.set(call.index??call.function?.index??calls.size,call);if(v.done)done=true;onEvent(v);};
  if(!response.body?.getReader)throw Error('Your browser could not open the response stream. Please reload and try again.');
  // Safari versions without ReadableStream async iteration still support readers.
  const reader=response.body.getReader();
  try{
   while(true){const {value,done:ended}=await reader.read();if(ended)break;buffer+=decoder.decode(value,{stream:true});let index;while((index=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,index);buffer=buffer.slice(index+1);if(line.trim())event(JSON.parse(line));}}
   buffer+=decoder.decode();if(buffer.trim())event(JSON.parse(buffer));if(!done)throw Error('The connection ended before the response finished. You can retry.');if(calls.size)message.tool_calls=[...calls.values()];return{message};
  }catch(error){try{await reader.cancel();}catch{}throw error;}finally{reader.releaseLock();}
 }
 if(typeof module==='object'&&module.exports)module.exports={consume};else root.RailcodeStream={consume};
})(typeof window==='object'?window:globalThis);
