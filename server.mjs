import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {timingSafeEqual} from 'node:crypto';
import {modelManager,validModel} from './models.mjs';
const key=process.env.ACCESS_KEY;
if(!key||key.length<24)throw Error('ACCESS_KEY must be at least 24 characters');
const upstream=process.env.OLLAMA_URL||'http://127.0.0.1:11434';
const models=modelManager(upstream);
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
  if(req.method==='GET'&&url.pathname==='/api/models')return send(200,await models.installed());
  if(req.method==='GET'&&url.pathname==='/api/download')return send(200,{job:models.status()});
  if(req.method==='GET'&&url.pathname==='/api/catalog'){
   const q=(url.searchParams.get('q')||'Qwen3').slice(0,100);
   const target=new URL('https://huggingface.co/api/models');target.search=new URLSearchParams({search:q,filter:'gguf',sort:'downloads',direction:'-1',limit:'20'});
   const r=await fetch(target,{signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('Hugging Face search failed');
   return send(200,{models:(await r.json()).map(m=>({id:m.id,downloads:m.downloads,gated:m.gated,model:'hf.co/'+m.id}))});
  }
  if(req.method==='POST'&&url.pathname==='/api/install'){
   let body='';for await(const chunk of req){body+=chunk;if(body.length>1000)return send(413,{error:'Request too large'});}
   try{return send(202,await models.pull(JSON.parse(body).model));}catch(e){return send(400,{error:e.message});}
  }
  if(req.method!=='POST'||req.url!=='/api/chat')return send(404,{error:'Not found'});
  if(active>=2)return send(429,{error:'Model is busy; try again shortly'});
  let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>2000000)return send(413,{error:'Request too large'});}
  const input=JSON.parse(body);if(!Array.isArray(input.messages))return send(400,{error:'messages required'});
  if(!validModel(input.model))return send(400,{error:'Invalid model name'});
  const installed=await models.installed();if(!installed.models.some(m=>m.name===input.model||m.name===input.model+':latest'))return send(400,{error:'Install this model in Models first'});
  active++;const controller=new AbortController();res.on('close',()=>controller.abort());
  try{const r=await fetch(upstream+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:input.model,messages:input.messages,tools:input.tools||[],stream:false,think:false,keep_alive:'5m',options:{num_ctx:16384}}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(600000)])});res.writeHead(r.status,{'Content-Type':'application/json'});res.end(await r.text());}finally{active--;}
 }catch(e){if(!res.headersSent)send(502,{error:e.message});else res.end();}
}).listen(Number(process.env.PORT||8080),'0.0.0.0');
