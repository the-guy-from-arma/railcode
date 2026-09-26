// Normalize the existing Ollama-compatible stream at the provider boundary.
// No raw upstream errors, URLs, tools, or private reasoning leave this adapter.
export async function* providerEvents(response, signal) {
  if(!response.ok){await response.body?.cancel();throw Error('Model unavailable');}
  if(!response.body)throw Error('Empty provider response');
  const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='',finished=false;
  function normalize(v) {
    if(v.error)throw Error('Model could not respond');
    const content=typeof v.message?.content==='string'?v.message.content:'';
    if(v.message?.tool_calls?.length)throw Error('Chat model requested unsupported tools');
    return {message:{role:'assistant',content},...(v.message?.thinking?{status:'reasoning'}:{}),done:v.done===true,
      ...(Number.isSafeInteger(v.prompt_eval_count)&&v.prompt_eval_count>=0?{prompt_eval_count:v.prompt_eval_count}:{}),
      ...(Number.isSafeInteger(v.eval_count)&&v.eval_count>=0?{eval_count:v.eval_count}:{})};
  }
  try {
    while(true){signal.throwIfAborted();const {value,done}=await reader.read();if(done)break;
      buffer+=decoder.decode(value,{stream:true});if(buffer.length>262144)throw Error('Provider event exceeded limit');
      let index;while((index=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,index);buffer=buffer.slice(index+1);if(!line.trim())continue;
        const event=normalize(JSON.parse(line));finished=event.done;yield event;if(finished)return;
      }
    }
    buffer+=decoder.decode();if(buffer.trim()){const event=normalize(JSON.parse(buffer));finished=event.done;yield event;}
    if(!finished)throw Error('Incomplete provider response');
  } finally {await reader.cancel().catch(()=>{});reader.releaseLock();}
}

export async function executeAuto({candidates,authorize,prepare,fetchResponse,signal,onEvent,onAttempt=async()=>{},onFinish=async()=>{},firstResponseMs=45000}) {
  let attempted=0;
  for(const model of candidates.slice(0,3)) {
    signal.throwIfAborted();if(!await authorize(model))continue;
    const messages=await prepare(model);signal.throwIfAborted();
    const abort=new AbortController(),combined=AbortSignal.any([signal,abort.signal]);
    let timer,started=false,done=false,text='',inputTokens=null,outputTokens=null,failure;
    const attempt=++attempted,begin=Date.now();
    // Accounting/authorization failures are not inference failures to retry.
    await onAttempt(model,attempt,messages);
    try {
      signal.throwIfAborted();
      if(!await authorize(model))throw Error('Model permission changed');
      await onEvent({routing:{label:model.label,attempt,fallback:attempt>1}});
      timer=setTimeout(()=>abort.abort(),model.name.startsWith('downburst::')?360000:firstResponseMs);
      const response=await fetchResponse(model,messages,combined);
      for await(const event of providerEvents(response,combined)) {
        combined.throwIfAborted();
        if(event.message.content||event.status==='reasoning'){started=true;clearTimeout(timer);}
        text+=event.message.content;if(text.length>200000)throw Error('Response exceeded limit');
        if(event.done){if(!text.trim())throw Error('Empty model answer');done=true;inputTokens=event.prompt_eval_count??null;outputTokens=event.eval_count??null;}
        await onEvent(event);
      }
      if(!text.trim())throw Error('Empty model answer');
      return {model:model.name,label:model.label,attempt};
    } catch(error) {failure=error;if(signal.aborted)throw error;if(started)throw Error('The response was interrupted. Please retry.');}
    finally {
      clearTimeout(timer);abort.abort();
      await onFinish(model,{attempt,status:failure?(signal.aborted?'interrupted':'error'):done?'complete':'interrupted',response:text,inputTokens,outputTokens,durationMs:Date.now()-begin});
    }
  }
  throw Error('No available model could finish this request. Please try again shortly or choose a model.');
}
