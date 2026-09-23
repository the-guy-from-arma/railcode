import {readFile} from 'node:fs/promises';
import {availableParallelism} from 'node:os';
import {once} from 'node:events';
// Strict chat templates require alternating turns. Context remains at its original
// trust level; never turn user-provided references or preferences into system text.
export function normalizeModelMessages(messages){
 const result=[];
 for(const message of messages){
  const previous=result.at(-1);
  if(previous&&previous.role===message.role&&['user','assistant'].includes(message.role)&&
    !previous.tool_calls?.length&&!message.tool_calls?.length&&
    typeof previous.content==='string'&&typeof message.content==='string'){
   previous.content+='\n\n'+message.content;
   if(message.images?.length)previous.images=[...(previous.images||[]),...message.images];
  }else result.push({...message,...(message.images?{images:[...message.images]}:{})});
 }
 return result;
}
export function cpuThreadBudget(parallelism,configured,quotaText=''){
 const requested=Number(configured),host=Number(parallelism);
 let budget=Math.min(Number.isFinite(host)&&host>=1?Math.floor(host):1,
  Number.isFinite(requested)&&requested>=1?Math.floor(requested):8);
 const [quota,period]=quotaText.trim().split(/\s+/).map(Number);
 if(Number.isFinite(quota)&&quota>0&&Number.isFinite(period)&&period>0)
  budget=Math.min(budget,Math.max(1,Math.floor(quota/period)));
 return Math.max(1,budget);
}
export async function cpuThreads(){
 let quota='';try{quota=await readFile('/sys/fs/cgroup/cpu.max','utf8');}catch{}
 return cpuThreadBudget(availableParallelism(),process.env.MODEL_THREADS,quota);
}
export async function streamResponse(res,fetchResponse,signal,meter){
 res.writeHead(200,{'Content-Type':'application/x-ndjson','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'});res.flushHeaders();
 const start=Date.now();let received=false;
 const heartbeat=()=>{if(!res.destroyed)res.write(JSON.stringify({status:received?'generating':'loading',elapsed_seconds:Math.round((Date.now()-start)/1000)})+'\n');};heartbeat();const timer=setInterval(heartbeat,10000);
 try{const r=await fetchResponse();if(!r.ok){const v=await r.json().catch(()=>({}));throw Error(r.status===429?(v.error||'This model is busy. Try another model.'):(v.error||'Model request failed'));}
  if(!(r.headers.get('content-type')||'').includes('ndjson')){const v=await r.json();meter?.event({...v,done:true});res.write(JSON.stringify({...v,done:true})+'\n');return;}
  for await(const chunk of r.body){signal.throwIfAborted();received=true;meter?.chunk(chunk);if(!res.write(chunk))await once(res,'drain',{signal});}
 }catch(e){meter?.event({error:true});if(!res.destroyed)res.write(JSON.stringify({error:signal.aborted?'The response timed out or was stopped.':e.message})+'\n');}
 finally{clearInterval(timer);if(!res.destroyed)res.end();}
}
