import http from 'node:http';
import {readFile,mkdir,rename,rm,stat} from 'node:fs/promises';
import {createReadStream,createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {Transform} from 'node:stream';
import {timingSafeEqual,createHash,randomUUID} from 'node:crypto';
import {modelManager,validModel} from './models.mjs';
import {accounts,digest} from './accounts.mjs';
import {cpuThreads,streamResponse} from './inference.mjs';
const key=process.env.ACCESS_KEY;
if(!key||key.length<24)throw Error('ACCESS_KEY must be at least 24 characters');
const upstream=process.env.OLLAMA_URL||'http://127.0.0.1:11434';
const models=modelManager(upstream);
const backends=JSON.parse(process.env.MODEL_BACKENDS||'{}');
const db=process.env.DATABASE_URL?await accounts(process.env.DATABASE_URL):null;
const approved=JSON.parse(process.env.PUBLIC_MODELS||'[]');
const userActive=new Set();let authActive=0;
const threads=await cpuThreads();const capacity=Number(process.env.MAX_CONCURRENT_CHATS)||Math.max(2,2*(Object.keys(backends).length+1));console.log('Inference CPU threads:',threads,'gateway concurrency:',capacity);
const releaseDir=process.env.RELEASE_DIR||'/data/releases';let uploading=false;
async function json(req,max=2000000){let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>max)throw Object.assign(Error('Request too large'),{status:413});}try{return JSON.parse(body);}catch{throw Object.assign(Error('Invalid JSON'),{status:400});}}
async function remote(backend,route,body,signal){if(!Object.hasOwn(backends,backend))throw Error('Unknown model server');const r=await fetch(backends[backend]+route,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:signal||AbortSignal.timeout(15000)});const v=await r.json();if(!r.ok)throw Error(v.error||'Model server unavailable');return v;}
const assets={'/':['ui/index.html','text/html'],'/app.js':['ui/app.js','text/javascript'],'/stream.js':['ui/stream.js','text/javascript'],'/style.css':['ui/style.css','text/css']};
let active=0;
http.createServer(async(req,res)=>{
 const send=(code,v)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(v));};
 try{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  if(req.url==='/health')return send(200,{status:'ok'});
  if(req.method==='GET'&&req.url==='/download/windows'){let info;try{info=await stat(releaseDir+'/Railcode.exe');}catch{return send(503,{error:'Windows download is being prepared. Please try again shortly.'});}res.writeHead(200,{'Content-Type':'application/vnd.microsoft.portable-executable','Content-Disposition':'attachment; filename="Railcode.exe"','Content-Length':info.size,'Cache-Control':'no-cache'});return createReadStream(releaseDir+'/Railcode.exe').pipe(res);}
  if(req.method==='GET'&&assets[req.url]){const [file,type]=assets[req.url];res.writeHead(200,{'Content-Type':type});return res.end(await readFile(new URL(file,import.meta.url)));}
  const url=new URL(req.url,'http://localhost');
  res.setHeader('Cache-Control','no-store');
  const token=Buffer.from(req.headers.authorization||'');const expected=Buffer.from('Bearer '+key);
  const admin=token.length===expected.length&&timingSafeEqual(token,expected);
  if(req.method==='PUT'&&url.pathname==='/api/admin/desktop-release'){
   if(!admin)return send(403,{error:'Administrator access required'});
   const hash=String(req.headers['x-content-sha256']||'');if(!/^[0-9a-f]{64}$/.test(hash))return send(400,{error:'SHA-256 required'});if(uploading)return send(409,{error:'Upload already running'});
   uploading=true;const file=releaseDir+'/'+randomUUID()+'.tmp';
   try{await mkdir(releaseDir,{recursive:true});let size=0;const sha=createHash('sha256');await pipeline(req,new Transform({transform(chunk,encoding,done){size+=chunk.length;if(size>256*1024*1024)return done(Error('Release exceeds 256 MB'));sha.update(chunk);done(null,chunk);}}),createWriteStream(file,{flags:'wx'}));if(sha.digest('hex')!==hash)return send(400,{error:'Checksum mismatch'});await rename(file,releaseDir+'/Railcode.exe');return send(200,{ok:true,size,sha256:hash});}finally{uploading=false;await rm(file,{force:true});}
  }
  if(req.method==='POST'&&url.pathname==='/api/admin/remove-model'){
   if(!admin)return send(403,{error:'Administrator access required'});const input=await json(req,1000);
   if(!validModel(input.model)||input.model===process.env.MODEL||approved.some(a=>a.name===input.model))return send(400,{error:'Unpublish this model before removing it; the preload model cannot be removed.'});
   if(models.status()?.state==='running')return send(409,{error:'Wait for the model download to finish'});
   const r=await fetch(upstream+'/api/delete',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:input.model})});return send(r.status,r.ok?{ok:true}:{error:'Model removal failed'});
  }
  const bearer=(req.headers.authorization||'').replace(/^Bearer /,'');
  const cookie=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('railcode_session='))?.slice(17);
  const session=bearer||cookie||'';
  const origin=process.env.PUBLIC_ORIGIN||'https://railcode-production.up.railway.app';
  if(!['GET','HEAD'].includes(req.method)&&req.headers.origin&&req.headers.origin!==origin)return send(403,{error:'Origin not allowed'});
  if(url.pathname.startsWith('/api/auth/')){
   if(!db)return send(503,{error:'Accounts are starting. Please try again shortly.'});
   if(req.method==='GET'&&url.pathname==='/api/auth/me')return send(200,{user:await db.user(session)});
   if(req.method==='POST'&&url.pathname==='/api/auth/logout'){await db.logout(session);res.setHeader('Set-Cookie','railcode_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0');return send(200,{ok:true});}
   if(req.method!=='POST'||!['/api/auth/register','/api/auth/login'].includes(url.pathname))return send(404,{error:'Not found'});
   const ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').at(-1).trim();
   if(authActive>=4||!await db.limit('auth:'+digest(ip),20,900))return send(429,{error:'Too many attempts. Try again in 15 minutes.'});
   const input=await json(req,4000);const email=String(input.email||'').trim().toLowerCase(),password=input.password;
   if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||typeof password!=='string'||password.length<12||password.length>128)return send(400,{error:'Use a valid email and a password of 12–128 characters.'});
   if(authActive>=4)return send(429,{error:'Sign-in is busy. Please try again shortly.'});authActive++;
   try{let user;try{user=url.pathname.endsWith('/register')?await db.register(email,password):await db.login(email,password);}catch(e){if(e.code==='23505')return send(409,{error:'Unable to create this account. Try signing in.'});throw e;}
    if(!user)return send(401,{error:'Email or password is incorrect.'});const token=await db.session(user);
    res.setHeader('Set-Cookie','railcode_session='+token+'; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000');
    return send(200,{user,...(req.headers['x-railcode-client']==='desktop'?{token}:{})});
   }finally{authActive--;}
  }
  const user=admin?null:await db?.user(session);
  if(!admin&&!user)return send(401,{error:'Sign in to your free Railcode account.'});
  if(url.pathname.startsWith('/api/conversations')){
   if(!user)return send(403,{error:'A user account is required'});
   const id=url.pathname.split('/')[3];if(id&&!/^[0-9a-f-]{36}$/.test(id))return send(400,{error:'Invalid conversation'});
   if(req.method==='GET'){if(!id)return send(200,{conversations:await db.list(user)});const conversation=await db.get(user,id);return send(conversation?200:404,conversation||{error:'Conversation not found'});}
   if(req.method==='DELETE'&&id)return send(await db.remove(user,id)?200:404,{ok:true});
   if(!['POST','PUT'].includes(req.method))return send(405,{error:'Method not allowed'});
   const input=await json(req);if(typeof input.title!=='string'||!input.title.trim()||input.title.length>150||typeof input.model!=='string'||input.model.length>200)return send(400,{error:'Invalid conversation'});
   if(req.method==='POST'&&!id)return send(201,await db.create(user,input.title,input.model));
   if(req.method==='PUT'&&id){if(!Number.isInteger(input.revision)||!Array.isArray(input.messages)||input.messages.length>500||input.messages.some(m=>!['user','assistant','tool','error'].includes(m.role)||typeof m.content!=='string'))return send(400,{error:'Invalid messages'});if(!await db.get(user,id))return send(404,{error:'Conversation not found'});const saved=await db.save(user,id,input);return send(saved?200:409,saved||{error:'This conversation changed on another device. Reload it before continuing.'});}
   return send(404,{error:'Not found'});
  }
  if(['/api/install','/api/catalog','/api/backends','/api/download'].includes(url.pathname)&&!admin)return send(403,{error:'Administrator access required'});
  if(req.method==='GET'&&url.pathname==='/api/backends')return send(200,{backends:['local',...Object.keys(backends)]});
  if(req.method==='GET'&&url.pathname==='/api/models'){
   const local=await models.installed();const all=[...local.models.map(m=>({...m,backend:'local'}))],unavailable=[];
   await Promise.all(Object.keys(backends).map(async b=>{try{const v=await remote(b,'/api/models');all.push(...v.models.map(m=>({...m,name:b+'::'+m.name,backend:b})));}catch{unavailable.push(b);}}));return send(200,{models:admin?all:approved.flatMap(a=>all.some(m=>m.name===a.name)?[{name:a.name,label:a.label,tools:!!a.tools,vision:!!a.vision}]:[]),...(admin?{unavailable}:{})});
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
  const input=await json(req);if(!Array.isArray(input.messages)||input.messages.length>500)return send(400,{error:'messages required (maximum 500)'});
  if(!admin&&!approved.some(a=>a.name===input.model))return send(403,{error:'This model is not available for public use'});
  if(user){if(userActive.has(user.id))return send(429,{error:'A response is already running for your account.'});if(!await db.limit('chat:'+user.id,Number(process.env.DAILY_MESSAGE_LIMIT||200),86400))return send(429,{error:'Daily fair-use limit reached. Please return tomorrow.'});}
  if(active>=capacity||user&&userActive.has(user.id))return send(429,{error:'A response is already running. Please try again shortly.'});
  if(user)userActive.add(user.id);
  active++;
  try{
  if(typeof input.model==='string'&&input.model.includes('::')){const [backend,model]=input.model.split('::');if(!Object.hasOwn(backends,backend))return send(400,{error:'Unknown model server'});const controller=new AbortController();res.on('close',()=>controller.abort());const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(600000)]);if(input.stream===true)return await streamResponse(res,()=>fetch(backends[backend]+'/api/chat',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({...input,model}),signal}),signal);return send(200,await remote(backend,'/api/chat',{...input,model},signal));}
  if(!validModel(input.model))return send(400,{error:'Invalid model name'});
  const installed=await models.installed();if(!installed.models.some(m=>m.name===input.model||m.name===input.model+':latest'))return send(400,{error:'This model is not ready yet. Please choose another model.'});
  const controller=new AbortController();res.on('close',()=>controller.abort());
   const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(600000)]),run=()=>fetch(upstream+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:input.model,messages:input.messages,tools:input.tools||[],stream:input.stream===true,think:false,keep_alive:'30m',options:{num_ctx:8192,num_predict:4096,num_thread:threads}}),signal});if(input.stream===true)return await streamResponse(res,run,signal);const r=await run();res.writeHead(r.status,{'Content-Type':'application/json'});res.end(await r.text());
  }finally{active--;if(user)userActive.delete(user.id);}
 }catch(e){console.error('Request failed:',e.code||e.name);if(!res.headersSent)send(e.status||502,{error:e.status?e.message:'Service temporarily unavailable. Please try again.'});else res.end();}
}).listen(Number(process.env.PORT||8080),'::');
