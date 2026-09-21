import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {timingSafeEqual} from 'node:crypto';
import {modelManager,validModel} from './models.mjs';
const key=process.env.ACCESS_KEY;
if(!key||key.length<24)throw Error('ACCESS_KEY must be at least 24 characters');
const upstream=process.env.OLLAMA_URL||'http://127.0.0.1:11434';
const models=modelManager(upstream);
const backends=JSON.parse(process.env.MODEL_BACKENDS||'{}');
async function remote(backend,route,body,signal){if(!Object.hasOwn(backends,backend))throw Error('Unknown model server');const r=await fetch(backends[backend]+route,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:signal||AbortSignal.timeout(15000)});const v=await r.json();if(!r.ok)throw Error(v.error||'Model server unavailable');return v;}
const assets={'/':['ui/index.html','text/html'],'/app.js':['ui/app.js','text/javascript'],'/style.css':['ui/style.css','text/css']};
let active=0;
http.createServer(async(req,res)=>{
 const send=(code,v)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(v));};
 try{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  if(req.url==='/health')return send(200,{status:'ok'});
  if(req.method==='GET'&&assets[req.url]){const [file,type]=assets[req.url];res.writeHead(200,{'Content-Type':type});return res.end(await readFile(new URL(file,import.meta.url)));}
  const token=Buffer.from(req.headers.authorization||'');const expected=Buffer.from('Bearer '+key);
  if(token.length!==expected.length||!timingSafeEqual(token,expected))return send(401,{error:'Unauthorized'});
  const url=new URL(req.url,'http://localhost');
  if(req.method==='GET'&&url.pathname==='/api/backends')return send(200,{backends:['local',...Object.keys(backends)]});
  if(req.method==='GET'&&url.pathname==='/api/models'){
   const local=await models.installed();const all=[...local.models.map(m=>({...m,backend:'local'}))],unavailable=[];
   await Promise.all(Object.keys(backends).map(async b=>{try{const v=await remote(b,'/api/models');all.push(...v.models.map(m=>({...m,name:b+'::'+m.name,backend:b})));}catch{unavailable.push(b);}}));return send(200,{models:all,unavailable});
  }
  if(req.method==='GET'&&url.pathname==='/api/download')return send(200,url.searchParams.get('backend')&&url.searchParams.get('backend')!=='local'?await remote(url.searchParams.get('backend'),'/api/download'):{job:models.status()});
  if(req.method==='GET'&&url.pathname==='/api/catalog'){
   const q=(url.searchParams.get('q')||'Qwen3').slice(0,100);
   const target=new URL('https://huggingface.co/api/models');target.search=new URLSearchParams({search:q,filter:'gguf',sort:'downloads',direction:'-1',limit:'20'});
   const r=await fetch(target,{signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('Hugging Face search failed');
   return send(200,{models:(await r.json()).map(m=>({id:m.id,downloads:m.downloads,gated:m.gated,model:'hf.co/'+m.id}))});
  }
  if(req.method==='POST'&&url.pathname==='/api/install'){
   let body='';for await(const chunk of req){body+=chunk;if(body.length>1000)return send(413,{error:'Request too large'});}
   try{const input=JSON.parse(body);return send(202,input.backend&&input.backend!=='local'?await remote(input.backend,'/api/install',{model:input.model}):await models.pull(input.model));}catch(e){return send(400,{error:e.message});}
  }
  if(req.method!=='POST'||req.url!=='/api/chat')return send(404,{error:'Not found'});
  if(active>=2)return send(429,{error:'Model is busy; try again shortly'});
  let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>2000000)return send(413,{error:'Request too large'});}
  const input=JSON.parse(body);if(!Array.isArray(input.messages))return send(400,{error:'messages required'});
  if(typeof input.model==='string'&&input.model.includes('::')){const [backend,model]=input.model.split('::');const controller=new AbortController();res.on('close',()=>controller.abort());return send(200,await remote(backend,'/api/chat',{...input,model},AbortSignal.any([controller.signal,AbortSignal.timeout(600000)])));}
  if(!validModel(input.model))return send(400,{error:'Invalid model name'});
  const installed=await models.installed();if(!installed.models.some(m=>m.name===input.model||m.name===input.model+':latest'))return send(400,{error:'Install this model in Models first'});
  active++;const controller=new AbortController();res.on('close',()=>controller.abort());
   try{const r=await fetch(upstream+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:input.model,messages:input.messages,tools:input.tools||[],stream:false,think:false,keep_alive:'5m',options:{num_ctx:8192}}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(600000)])});res.writeHead(r.status,{'Content-Type':'application/json'});res.end(await r.text());}finally{active--;}
 }catch(e){if(!res.headersSent)send(502,{error:e.message});else res.end();}
}).listen(Number(process.env.PORT||8080),'::');
