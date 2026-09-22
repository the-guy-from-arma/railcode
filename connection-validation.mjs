import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import Ajv from 'ajv';
// Third-party schemas can contain expensive regular expressions. Never compile or
// execute them on the shared gateway's event loop.
if(!isMainThread){
 try{const validate=new Ajv({strict:false,allErrors:false,validateFormats:false}).compile(workerData.schema);parentPort.postMessage(!!validate(workerData.value));}catch{parentPort.postMessage(false);}
}
export function validateToolValue(schema,value,{timeout=2000,signal}={}){
 return new Promise((resolve,reject)=>{
  if(signal?.aborted)return reject(Error('Validation cancelled'));
  const worker=new Worker(new URL(import.meta.url),{workerData:{schema,value},resourceLimits:{maxOldGenerationSizeMb:48,stackSizeMb:4},execArgv:[]});let finished=false;
  const finish=(error,valid)=>{if(finished)return;finished=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);void worker.terminate();error?reject(error):resolve(valid);};
  const abort=()=>finish(Error('Validation cancelled'));
  const timer=setTimeout(()=>finish(Error('Tool schema validation exceeded its time limit')),timeout);
  signal?.addEventListener('abort',abort,{once:true});worker.once('message',v=>finish(null,v===true));worker.once('error',()=>finish(Error('Tool schema validation failed')));worker.once('exit',()=>{if(!finished)finish(Error('Tool schema validator stopped'));});
 });
}
