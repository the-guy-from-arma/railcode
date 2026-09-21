export function usageMeter(onProgress=()=>{}){
 let buffer='',response='',inputTokens=null,outputTokens=null,done=false,error=false;const decoder=new TextDecoder();
 function event(v){if(v.error)error=true;if(typeof v.message?.content==='string'){response+=v.message.content;onProgress(response);}if(v.done===true){done=true;if(Number.isSafeInteger(v.prompt_eval_count)&&v.prompt_eval_count>=0)inputTokens=v.prompt_eval_count;if(Number.isSafeInteger(v.eval_count)&&v.eval_count>=0)outputTokens=v.eval_count;}}
 function chunk(bytes){buffer+=decoder.decode(bytes,{stream:true});let n;while((n=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,n);buffer=buffer.slice(n+1);if(line.trim()){try{event(JSON.parse(line));}catch{error=true;}}}if(buffer.length>2000000){buffer='';error=true;}}
 return{event,chunk,result(aborted=false){if(buffer.trim()){try{event(JSON.parse(buffer+decoder.decode()));}catch{error=true;}buffer='';}return{response,inputTokens,outputTokens,status:error?(aborted?'interrupted':'error'):done?'complete':'interrupted'};}};
}
