import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
export function validModel(name){return typeof name==='string'&&name.length<=200&&(/^[a-zA-Z0-9][a-zA-Z0-9_.-]*(?:\/[a-zA-Z0-9_.-]+)?(?::[a-zA-Z0-9_.-]+)?$/.test(name)||/^hf\.co\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9_.-]+(?::[a-zA-Z0-9_.-]+)?$/.test(name));}
export function modelManager(upstream){
 let job=null;
 async function installed(signal){const r=await fetch(upstream+'/api/tags',{signal:signal||AbortSignal.timeout(15000)});if(!r.ok)throw Error('Ollama is not ready');return r.json();}
 async function pull(model){
  if(!validModel(model))throw Error('Enter an Ollama model name or hf.co/owner/repository:quantization');
  if(job?.state==='running')throw Error('A model download is already running');
  job={id:randomUUID(),model,state:'running',status:'Starting download',completed:0,total:0};const current=job;
  if(model.startsWith('hf.co/')){
   current.source=model;current.model='hf-'+model.slice(6).replace('/','-');
   const proc=spawn('/opt/huggingface/bin/python',[new URL('./deploy/hf-import.py',import.meta.url).pathname,model,current.model,current.id],{stdio:['ignore','pipe','pipe']});let errors='';
   proc.stdout.on('data',b=>{for(const line of b.toString().split('\n')){try{Object.assign(current,JSON.parse(line));}catch{}}});
   proc.stderr.on('data',b=>{errors=(errors+b.toString()).slice(-4000);});
   proc.on('error',e=>{current.state='failed';current.error=e.message;});proc.on('close',code=>{current.state=code===0?'complete':'failed';if(code!==0)current.error=errors.slice(-1200)||'Hugging Face import failed';});return current;
  }
  (async()=>{try{const r=await fetch(upstream+'/api/pull',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model,stream:true}),signal:AbortSignal.timeout(7200000)});if(!r.ok)throw Error((await r.text()).slice(0,500));let buffer='';const decoder=new TextDecoder();for await(const chunk of r.body){buffer+=decoder.decode(chunk,{stream:true});let n;while((n=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,n);buffer=buffer.slice(n+1);if(!line.trim())continue;const event=JSON.parse(line);if(event.error)throw Error(event.error);Object.assign(current,event);}}if(buffer.trim()){const e=JSON.parse(buffer);if(e.error)throw Error(e.error);Object.assign(current,e);}if(current.status!=='success')throw Error('Download ended before Ollama confirmed success');current.state='complete';}catch(e){current.state='failed';current.error=e.message;}})();return job;
 }
 return {installed,pull,status:()=>job};
}
