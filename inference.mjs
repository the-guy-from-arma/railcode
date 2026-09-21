import {readFile} from 'node:fs/promises';
import {availableParallelism} from 'node:os';
import {once} from 'node:events';
export async function cpuThreads(){let budget=Math.min(8,availableParallelism());try{const [quota,period]=(await readFile('/sys/fs/cgroup/cpu.max','utf8')).trim().split(' ');if(quota!=='max')budget=Math.min(budget,Math.max(1,Math.floor(Number(quota)/Number(period))));}catch{}return Math.max(1,Math.min(budget,Number(process.env.MODEL_THREADS)||budget));}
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
