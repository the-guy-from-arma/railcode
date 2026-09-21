import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {timingSafeEqual} from 'node:crypto';
const key=process.env.ACCESS_KEY;
if(!key||key.length<24)throw Error('ACCESS_KEY must be at least 24 characters');
const upstream=process.env.OLLAMA_URL||'http://127.0.0.1:11434';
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
  if(req.method!=='POST'||req.url!=='/api/chat')return send(404,{error:'Not found'});
  if(active>=2)return send(429,{error:'Model is busy; try again shortly'});
  let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>2000000)return send(413,{error:'Request too large'});}
  const input=JSON.parse(body);if(!Array.isArray(input.messages))return send(400,{error:'messages required'});
  if(input.model!==(process.env.MODEL||'qwen3:8b'))return send(400,{error:'Model not installed; use '+(process.env.MODEL||'qwen3:8b')});
  active++;const controller=new AbortController();res.on('close',()=>controller.abort());
  try{const r=await fetch(upstream+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:input.model,messages:input.messages,tools:input.tools||[],stream:false,think:false,keep_alive:'5m',options:{num_ctx:16384}}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(600000)])});res.writeHead(r.status,{'Content-Type':'application/json'});res.end(await r.text());}finally{active--;}
 }catch(e){if(!res.headersSent)send(502,{error:e.message});else res.end();}
}).listen(Number(process.env.PORT||8080),'0.0.0.0');
