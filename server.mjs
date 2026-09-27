import {mediaPublication} from './media-publication.mjs';
const publishedMedia=mediaPublication();
import {validateChatMode,applyChatMode} from './chat-modes.mjs';
import {presentation,comingSoonModels} from './model-presentation.mjs';
import {modelResearch} from './model-research.mjs';
import {legalComingSoon} from './legal-models.mjs';
import {knowledgeClient,addKnowledge} from './knowledge-client.mjs';
import {codeReleases} from './code-releases.mjs';
import {filesAPI,conversationContext} from './files.mjs';
import {memoryRoute,memoryContext,addMemories} from './memory.mjs';
import {attachContext} from './file-extract.mjs';
import {AUTO_MODEL,AUTO_LABEL,boundedHistory} from './auto-router.mjs';
import {modelInventory} from './model-inventory.mjs';
import {autoChat} from './auto-chat.mjs';
import {validateProfile,personalize} from './profile.mjs';
import {connectionsAPI} from './connections-api.mjs';
import {developerAccessRoute} from './developer-access.mjs';
import {workspaceLibraryRoute} from './workspace-library.mjs';
import {agentService} from './agent-service.mjs';
import {codeGateway} from './code-gateway.mjs';
import {identityMessages,IDENTITY_MARKER} from './identity.mjs';
import {guestGateway} from './guest.mjs';
import {chatRuns,modelQueue} from './chat-runs.mjs';
import {modelBudget} from './model-budget.mjs';
import {voiceGateway} from './voice-gateway.mjs';
import {railwayMonitor} from './railway-monitor.mjs';
import {usageMeter} from './usage-meter.mjs';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {timingSafeEqual,createHash,randomUUID} from 'node:crypto';
import {modelManager,validModel} from './models.mjs';
import {accounts,digest} from './accounts.mjs';
import {cpuThreads,streamResponse,normalizeModelMessages} from './inference.mjs';
import {adminRoute,adminLogin,publicUser,canUseAgents,validEmail,forcedLocks,roleCanUse} from './admin-api.mjs';
const key=process.env.ACCESS_KEY;
if(!key||key.length<24)throw Error('ACCESS_KEY must be at least 24 characters');
const upstream=process.env.OLLAMA_URL||'http://127.0.0.1:11434';
const models=modelManager(upstream);
const backends=JSON.parse(process.env.MODEL_BACKENDS||'{}');
const db=process.env.DATABASE_URL?await accounts(process.env.DATABASE_URL):null;
const buildVersion=db?await db.buildVersion(process.env.RAILWAY_GIT_COMMIT_SHA):'0.0.0003';
const voice=voiceGateway({db});
const files=filesAPI({db});
const backendKeys=JSON.parse(process.env.MODEL_BACKEND_KEYS||'{}');
const approved=JSON.parse(process.env.PUBLIC_MODELS||'[]');
const monitor=railwayMonitor();
let authActive=0;
const queue=modelQueue();
const queueKey=model=>model.includes('::')?model.split('::')[0]:'local';
const runs=chatRuns(),cancel=filter=>runs.cancel(filter);
async function modelSettings(){return db?await db.modelPresentation():new Map();}
async function lockedModels(){return new Set([...forcedLocks,...(db?await db.lockedModels():[]),...(db?await db.trainingModels():[]),...comingSoonModels(approved,await modelSettings())]);}
const budget=modelBudget();
const threads=await cpuThreads();const capacity=Number(process.env.MAX_CONCURRENT_CHATS)||Math.max(2,2*(Object.keys(backends).length+1));console.log('Inference CPU threads:',threads,'gateway concurrency:',capacity);
async function modelCatalog(user){const settings=await modelSettings();const locks=await lockedModels(),access=db?await db.modelAccess():new Map();return approved.filter(m=>!locks.has(m.name)&&roleCanUse(user,m.name,access)).map(m=>({label:presentation(m,settings).label}));}
const inventory=modelInventory({providers:{local:signal=>models.installed(signal),...Object.fromEntries(Object.keys(backends).map(id=>[id,signal=>remote(id,'/api/models',undefined,signal)]))}});
const knowledge=knowledgeClient();
const research=modelResearch(process.env.RESEARCH_DIR||'/data/research');
const auto=autoChat({acquire:(model,signal,progress)=>queue.acquire(queueKey(model),signal,progress),knowledge,db,approved,inventory,lockedModels,runs,capacity,fetchResponse:async(model,messages,signal)=>{
 messages=normalizeModelMessages(messages);
 const [backend,id]=model.name.includes('::')?model.name.split('::'):['local',model.name];
 if(backend!=='local'&&!Object.hasOwn(backends,backend))throw Error('Unknown provider');
 return fetch((backend==='local'?upstream:backends[backend])+'/api/chat',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json',...(backend==='local'?{}:{Authorization:'Bearer '+(backendKeys[backend]||key)})},body:JSON.stringify({model:id,messages,stream:true,think:false,keep_alive:'30m',options:{...budget,num_thread:threads,num_ctx:model.contextLimit,num_predict:model.outputLimit}}),signal});
}});
const guest=guestGateway({knowledge,db,key,approved,backends,backendKeys,runs,capacity,lockedModels,hash:digest});
const personal=connectionsAPI({db,encryptionKey:process.env.CONNECTIONS_ENCRYPTION_KEY||createHash('sha256').update('thunderlink-connections-root:'+key).digest('hex'),origin:'https://ai.thunderlink.online'});
async function inferAgent(model,{messages,tools,signal,referenceContextProvided=false},owner,scope='agent:'+owner.id){
 if(runs.size>=capacity)throw Object.assign(Error('Inference capacity reached'),{status:429});
 if(runs.has(scope))throw Object.assign(Error('An inference is already running'),{status:409});
 const run=runs.start(owner.id,model,scope),meter=usageMeter(),started=Date.now();let requestId;messages=normalizeModelMessages(addKnowledge(messages,referenceContextProvided?[]:await knowledge.context(messages)));signal=AbortSignal.any([signal,run.controller.signal]);try{
  if(!await db.consumeChat(owner,await db.roleLimit(owner)))throw Object.assign(Error('Daily request limit reached'),{status:429});
  requestId=await db.beginRequest(owner,{model,messages});
  let result;
  if(model.includes('::')){const [backend,id]=model.split('::');result=await remote(backend,'/api/chat',{model:id,messages,tools,stream:false},signal);}
  else{const r=await fetch(upstream+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model,messages,tools,stream:false,think:false,options:{...budget,num_thread:threads,num_predict:2048}}),signal});if(!r.ok)throw Error('Agent model unavailable');result=await r.json();}
  meter.event(result);return result;
 }catch(e){meter.event({error:true});throw e;}finally{run.release();if(requestId)await db.finishRequest(requestId,{...meter.result(signal.aborted),durationMs:Date.now()-started});}
}
const accessRoute=developerAccessRoute({db,knowledge});
const libraryRoute=workspaceLibraryRoute({db});
const agents=agentService({db,approved,lockedModels,modelCatalog,personal,knowledge,infer:inferAgent});
const coding=codeGateway({db,approved,inventory,lockedModels,infer:inferAgent});
const releases=codeReleases(process.env.RELEASE_DIR||'/data/releases');
async function json(req,max=2000000){let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>max)throw Object.assign(Error('Request too large'),{status:413});}try{return JSON.parse(body);}catch{throw Object.assign(Error('Invalid JSON'),{status:400});}}
async function remote(backend,route,body,signal){if(!Object.hasOwn(backends,backend))throw Error('Unknown model server');const r=await fetch(backends[backend]+route,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+(backendKeys[backend]||key),'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:signal||AbortSignal.timeout(15000)});const v=await r.json();if(!r.ok)throw Error(v.error||'Model server unavailable');return v;}
const assets={'/testing/fleet-preview.js':['ui/testing/fleet-preview.js','text/javascript'],'/testing/fleet.html':['ui/testing/fleet.html','text/html'],'/testing/fleet.css':['ui/testing/fleet.css','text/css'],'/testing/fleet.js':['ui/testing/fleet.js','text/javascript'],'/testing/fleet-results.json':['ui/testing/fleet-results.json','application/json'],'/testing/research.js':['ui/testing/research.js','text/javascript'],'/testing/research.json':['ui/testing/research.json','application/json'],'/testing/research-report.txt':['ui/testing/research-report.txt','text/plain;charset=utf-8'],'/testing/media.js':['ui/testing/media.js','text/javascript'],'/testing/media.css':['ui/testing/media.css','text/css'],'/testing/media.json':['ui/testing/media.json','application/json'],'/testing/media-report.txt':['ui/testing/media-report.txt','text/plain;charset=utf-8'],'/testing/downburst':['ui/testing/downburst.html','text/html'],'/testing/downburst/':['ui/testing/downburst.html','text/html'],'/testing/downburst.js':['ui/testing/downburst.js','text/javascript'],'/testing/downburst.css':['ui/testing/downburst.css','text/css'],'/testing/downburst.json':['ui/testing/downburst.json','application/json'],'/testing/downburst-report.txt':['ui/testing/downburst-report.txt','text/plain;charset=utf-8'],'/testing/downburst-summary.txt':['ui/testing/downburst-summary.txt','text/plain;charset=utf-8'],'/testing/logo.svg':['ui/testing/logo.svg','image/svg+xml'],'/testing':['ui/testing/index.html','text/html'],'/testing/':['ui/testing/index.html','text/html'],'/testing/app.js':['ui/testing/app.js','text/javascript'],'/testing/style.css':['ui/testing/style.css','text/css'],'/testing/history.json':['ui/testing/history.json','application/json'],'/testing/modes.png':['ui/testing/modes.png','image/png'],'/workspace-library.js':['ui/workspace-library.js','text/javascript'],'/research.js':['ui/research.js','text/javascript'],'/code-release.js':['ui/code-release.js','text/javascript'],'/connections.js':['ui/connections.js','text/javascript'],'/connections.css':['ui/connections.css','text/css'],'/agents':['ui/index.html','text/html'],'/agent-mode.js':['ui/agent-mode.js','text/javascript'],'/agent-mode.css':['ui/agent-mode.css','text/css'],'/memory.js':['ui/memory.js','text/javascript'],'/files.js':['ui/files.js','text/javascript'],'/files.css':['ui/files.css','text/css'],'/settings':['ui/index.html','text/html'],'/settings.js':['ui/settings.js','text/javascript'],'/settings.css':['ui/settings.css','text/css'],'/activity.js':['ui/activity.js','text/javascript'],'/activity.css':['ui/activity.css','text/css'],'/voice.js':['ui/voice.js','text/javascript'],'/voice.css':['ui/voice.css','text/css'],'/audio-capture.js':['ui/audio-capture.js','text/javascript'],'/development.js':['ui/development.js','text/javascript'],'/composer.css':['ui/composer.css','text/css'],'/composer.js':['ui/composer.js','text/javascript'],'/mobile.css':['ui/mobile.css','text/css'],'/mobile.js':['ui/mobile.js','text/javascript'],'/pwa.js':['ui/pwa.js','text/javascript'],'/sw.js':['ui/sw.js','text/javascript'],'/manifest.webmanifest':['ui/manifest.webmanifest','application/manifest+json'],'/offline.html':['ui/offline.html','text/html'],'/icon-192.png':['ui/icon-192.png','image/png'],'/icon-512.png':['ui/icon-512.png','image/png'],'/dashboard.js':['ui/dashboard.js','text/javascript'],'/usage.js':['ui/usage.js','text/javascript'],'/admin':['ui/admin.html','text/html'],'/admin.js':['ui/admin.js','text/javascript'],'/admin.css':['ui/admin.css','text/css'],'/account-reset.js':['ui/account-reset.js','text/javascript'],'/tb-emblem.svg':['ui/tb-emblem.svg','image/svg+xml'],'/':['ui/index.html','text/html'],'/app.js':['ui/app.js','text/javascript'],'/stream.js':['ui/stream.js','text/javascript'],'/style.css':['ui/style.css','text/css']};

http.createServer(async(req,res)=>{
 const send=(code,v)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(v));};
 try{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  if(req.url==='/health')return send(200,{status:'ok'});
  if(await publishedMedia(req,res))return;
  if(req.method==='GET'&&['/agents.js','/agents.css'].includes(req.url)){const ext=req.url==='/agents'?'.html':req.url.slice(7);res.writeHead(200,{'Content-Type':ext==='.js'?'text/javascript':ext==='.css'?'text/css':'text/html','Cache-Control':'no-cache'});return res.end(await readFile(new URL('ui/agents'+ext,import.meta.url)));}
  if(req.url==='/download/windows')return send(404,{error:'Not found'});
  if(req.method==='GET'&&assets[req.url]){if(req.url==='/testing'||req.url.startsWith('/testing/'))res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; media-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");const [file,type]=assets[req.url];res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-cache'});const content=await readFile(new URL(file,import.meta.url));return res.end(['/','/settings','/agents'].includes(req.url)?content.toString().replace('data-build-number>0.0.0003','data-build-number>'+buildVersion):content);}
  const url=new URL(req.url,'http://localhost');
  res.setHeader('Cache-Control','no-store');
  const token=Buffer.from(req.headers.authorization||'');const expected=Buffer.from('Bearer '+key);
  const admin=token.length===expected.length&&timingSafeEqual(token,expected);
  if(req.method==='POST'&&url.pathname==='/api/admin/remove-model'){
   if(!admin)return send(403,{error:'Administrator access required'});const input=await json(req,1000);
   if(!validModel(input.model)||input.model===process.env.MODEL||approved.some(a=>a.name===input.model))return send(400,{error:'Unpublish this model before removing it; the preload model cannot be removed.'});
   if(models.status()?.state==='running')return send(409,{error:'Wait for the model download to finish'});
   const r=await fetch(upstream+'/api/delete',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:input.model})});return send(r.status,r.ok?{ok:true}:{error:'Model removal failed'});
  }
  const bearer=(req.headers.authorization||'').replace(/^Bearer /,'');
  const cookie=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('railcode_session='))?.slice(17);
  const session=bearer||cookie||'';
  const origins=new Set([process.env.PUBLIC_ORIGIN||'https://railcode-production.up.railway.app','https://ai.thunderlink.online']);
  if(!['GET','HEAD'].includes(req.method)&&req.headers.origin&&!origins.has(req.headers.origin))return send(403,{error:'Origin not allowed'});
  if(url.pathname.startsWith('/api/auth/')){
   if(!db)return send(503,{error:'Accounts are starting. Please try again shortly.'});
   if(req.method==='GET'&&url.pathname==='/api/auth/me')return send(200,{user:publicUser(await db.user(session))});
   if(req.method==='POST'&&url.pathname==='/api/auth/logout'){await db.logout(session);res.setHeader('Set-Cookie','railcode_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0');return send(200,{ok:true});}
   if(req.method==='POST'&&url.pathname==='/api/auth/reset'){
    const ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').at(-1).trim();
    if(authActive>=4||!await db.limit('reset:'+digest(ip),20,900))return send(429,{error:'Too many attempts. Try again later.'});
    const input=await json(req,4000);if(!/^[0-9a-f]{64}$/.test(input.token||'')||typeof input.password!=='string'||input.password.length<12||input.password.length>128)return send(400,{error:'Use a valid reset link and a password of 12–128 characters.'});
    if(authActive>=4)return send(429,{error:'Password reset is busy. Please try again shortly.'});authActive++;try{if(!await db.resetPassword(input.token,input.password))return send(400,{error:'This reset link is expired or has already been used.'});return send(200,{ok:true});}finally{authActive--;}
   }
   if(req.method!=='POST'||!['/api/auth/register','/api/auth/login'].includes(url.pathname))return send(404,{error:'Not found'});
   const ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').at(-1).trim();
   if(authActive>=4||!await db.limit('auth:'+digest(ip),20,900))return send(429,{error:'Too many attempts. Try again in 15 minutes.'});
   const input=await json(req,4000);const email=String(input.email||'').trim().toLowerCase(),password=input.password;
   const registration=url.pathname.endsWith('/register');
   if((!validEmail(email)&&!(email&&email===adminLogin&&!registration))||(registration&&email===adminLogin)||typeof password!=='string'||password.length<12||password.length>128)return send(400,{error:'Use a valid email and a password of 12–128 characters.'});
   if(authActive>=4)return send(429,{error:'Sign-in is busy. Please try again shortly.'});authActive++;
   try{let user;try{user=url.pathname.endsWith('/register')?await db.register(email,password):await db.login(email,password);}catch(e){if(e.code==='23505')return send(409,{error:'Unable to create this account. Try signing in.'});throw e;}
    if(!user)return send(401,{error:'Email or password is incorrect.'});const token=await db.session(user);
    res.setHeader('Set-Cookie','railcode_session='+token+'; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000');
    return send(200,{user:publicUser(user),...(req.headers['x-railcode-client']==='desktop'?{token}:{})});
   }finally{authActive--;}
  }
  const user=admin?null:await db?.user(session);
  if(url.pathname==='/api/admin/code-release'||url.pathname==='/api/code-release'||url.pathname.startsWith('/api/code-release/'))return await releases.route({req,res,url,user:publicUser(user),internal:admin,send});
  if(!admin&&!user&&url.pathname.startsWith('/api/guest'))return await guest({req,res,url,send,json});
  if(url.pathname.startsWith('/api/developer/'))return await accessRoute({req,url,send});
  if(!admin&&!user)return send(401,{error:'Sign in to your free ThunderLink AI account.'});
  if(url.pathname==='/api/files'||url.pathname.startsWith('/api/files/'))return await files({req,res,url,user,session,send});
  if(url.pathname==='/api/memory'||url.pathname.startsWith('/api/memory/'))return await memoryRoute({req,url,user,db,json,send});
  if(url.pathname==='/api/connections'||url.pathname.startsWith('/api/connections/'))return await personal({req,res,url,user,send,json});
  if(url.pathname==='/api/profile'){
   if(!user)return send(403,{error:'A user account is required'});
   if(req.method==='GET')return send(200,{profile:await db.profile(user),email:user.email,connections:agents.connections()});
   if(req.method==='PUT'){const profile=validateProfile(await json(req,12000));profile.connections=[];return send(200,{profile:await db.saveProfile(user,profile)});}
   return send(405,{error:'Method not allowed'});
  }
  if(url.pathname==='/api/workspace')return await libraryRoute({req,user,json,send});
  if(url.pathname.startsWith('/api/agents'))return await agents({req,url,user,send,json});
  if(url.pathname.startsWith('/api/code/'))return await coding({req,res,url,user,session,send,json});
  if(url.pathname.startsWith('/api/voice/'))return await voice({req,res,url,user,send});
  if(url.pathname.startsWith('/api/admin/research'))return await research.route({req,url,user,internal:admin,send,json});
  if(url.pathname.startsWith('/api/admin/knowledge'))return await knowledge.route({req,url,user,internal:admin,send,json});
  if(url.pathname.startsWith('/api/admin/'))return await adminRoute({req,url,send,json,db,user,internal:admin,approved,cancel,monitor,runtime:()=>({active:runs.size,capacity,uptime:Math.floor(process.uptime())})});
  if(req.method==='GET'&&url.pathname==='/api/usage'){if(!user)return send(403,{error:'User account required'});return send(200,await db.usage(user));}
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
   const {models:all,unavailable}=await inventory.get();const settings=await modelSettings(),scheduled=comingSoonModels(approved,settings);const locks=await lockedModels(),access=db?await db.modelAccess():new Map();const training=db?await db.trainingModels():new Set();const visible=approved.filter(a=>!locks.has(a.name)&&roleCanUse(user,a.name,access)&&all.some(m=>m.name===a.name));return send(200,{unavailableForTraining:[...approved,{name:AUTO_MODEL,label:AUTO_LABEL}].filter(a=>training.has(a.name)).map(a=>({name:a.name,...presentation(a,settings),unavailableForTraining:true})),comingSoon:approved.filter(a=>!training.has(a.name)&&(scheduled.has(a.name)||legalComingSoon(approved,visible).some(m=>m.name===a.name))).map(a=>({name:a.name,...presentation(a,settings),comingSoon:true})),models:admin?all:visible.map(a=>({name:a.name,...presentation(a,settings),tools:!!a.tools,vision:!!a.vision})),...(!admin&&!locks.has(AUTO_MODEL)&&visible.some(a=>a.auto!==false)?{auto:{name:AUTO_MODEL,label:AUTO_LABEL}}:{}),...(admin?{unavailable}:{})});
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
  if(req.method==='POST'&&url.pathname==='/api/chat/stop'){if(!user)return send(403,{error:'A user account is required'});const input=await json(req,1000);if(input.conversationId){if(typeof input.conversationId!=='string'||! /^[0-9a-f-]{36}$/.test(input.conversationId)||!await db.get(user,input.conversationId))return send(404,{error:'Conversation not found'});runs.cancel({scope:user.id+':'+input.conversationId});}else cancel({user:user.id});return send(200,{ok:true});}
  if(req.method!=='POST'||req.url!=='/api/chat')return send(404,{error:'Not found'});
  const input=await json(req);if(!Array.isArray(input.messages)||input.messages.length>500||input.messages.some(m=>!m||typeof m.content!=='string'))return send(400,{error:'messages required (maximum 500)'});
  input.conversationMode=validateChatMode(input.conversationMode,admin||canUseAgents(user));
  if(db&&(await db.trainingModels()).has(input.model))return send(403,{code:'MODEL_TRAINING_UNAVAILABLE',error:'This model is unavailable for training. Please choose another model.'});
  const chatDisabledReason=approved.find(m=>m.name===input.model)?.chatDisabledReason;
  if(chatDisabledReason)return send(503,{code:'MODEL_PREVIEW_ONLY',error:chatDisabledReason});
  const attachments=await conversationContext(db,user,input);delete input.fileIds;
  if(input.model===AUTO_MODEL)return await auto({input,user,session,res,send,attachments});
  if(attachments?.images.length&&!approved.find(m=>m.name===input.model)?.vision)return send(400,{error:'Choose Auto or a vision model to use images.'});
  if(!admin){
   input.tools=[];
   let messages=input.messages.filter(m=>['user','assistant'].includes(m.role)).map(({role,content})=>({role,content}));
   const memories=await memoryContext(db,user,messages);
   if(attachments||memories.length)messages=boundedHistory(messages,Math.max(1000,6000-JSON.stringify(memories).length));
   messages=attachContext(messages,attachments);
   input.messages=addMemories(identityMessages(messages,{label:approved.find(m=>m.name===input.model)?.label,inputMode:input.inputMode==='voice'?'voice':'text',catalog:await modelCatalog(user)}),memories);
  }
  else if(!input.messages[0]?.content?.startsWith(IDENTITY_MARKER))input.messages=identityMessages(input.messages,{label:approved.find(m=>m.name===input.model)?.label,catalog:await modelCatalog(user)});
  const references=await knowledge.context(input.messages,{live:input.conversationMode==='research'});
  input.messages=applyChatMode(addKnowledge(input.messages,references),input.conversationMode,references);delete input.conversationMode;
  if(user)input.messages=personalize(input.messages,await db.profile(user));
  input.messages=normalizeModelMessages(input.messages);
  if(!admin&&!approved.some(a=>a.name===input.model))return send(403,{error:'This model is not available for public use'});
  if(!admin&&!roleCanUse(user,input.model,await db.modelAccess()))return send(403,{error:'This model is not available for your account role.'});
  if(!admin&&(await lockedModels()).has(input.model))return send(403,{error:'This model is temporarily locked. Please choose another model.'});
  if(user&&input.conversationId&&(typeof input.conversationId!=='string'||! /^[0-9a-f-]{36}$/.test(input.conversationId)||!await db.get(user,input.conversationId)))return send(404,{error:'Conversation not found'});
  const scope=user?(input.conversationId?user.id+':'+input.conversationId:user.id):undefined;
  if(user&&runs.hasUser(user.id))return send(409,{code:'CHAT_ACTIVE',error:'You already have an active or queued request. Wait for it to finish or stop it before sending another.'});
  if(runs.size>=capacity)return send(429,{code:'MODEL_BUSY',error:'This model server is busy. Please try again shortly or choose another model.'});
  const runState=runs.start(user?.id,input.model,scope),{controller}=runState;res.once('close',()=>runState.stop());
  let releaseSlot,queueHeartbeat,requestId,lastProgress=0,progress=Promise.resolve();const started=Date.now(),meter=usageMeter(response=>{if(requestId&&Date.now()-lastProgress>2000){lastProgress=Date.now();progress=progress.then(()=>db.progressRequest(requestId,response)).catch(()=>{});}});
  try{
  const queueSignal=AbortSignal.any([controller.signal,AbortSignal.timeout(1500000)]);
  const emitQueue=event=>{if(input.stream===true&&!res.destroyed){if(!res.headersSent){res.writeHead(200,{'Content-Type':'application/x-ndjson','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'});res.flushHeaders();}res.write(JSON.stringify(event)+'\n');}};
  let queuedEvent;
  queueHeartbeat=setInterval(()=>{if(queuedEvent)emitQueue(queuedEvent);},10000);
  releaseSlot=await queue.acquire(queueKey(input.model),queueSignal,event=>{queuedEvent=event;emitQueue(event);});
  clearInterval(queueHeartbeat);queuedEvent=null;
  if(res.headersSent)emitQueue({status:'loading',position:0});
  const originalSend=send;const queueSend=(status,value)=>{if(res.headersSent){res.end(JSON.stringify(value)+'\n');return;}return originalSend(status,value);};
  if(user){const currentUser=await db.user(session);if(!currentUser)return queueSend(401,{error:'Please sign in again.'});if((await lockedModels()).has(input.model)||!roleCanUse(currentUser,input.model,await db.modelAccess()))return queueSend(403,{error:'Model access changed. Choose another model.'});if(!await db.consumeChat(user,await db.roleLimit(currentUser)))return queueSend(429,{error:'Your fair-use request allowance is used up. Check your usage panel for the reset time.'});requestId=await db.beginRequest(user,input);}
  controller.signal.throwIfAborted();
  if(typeof input.model==='string'&&input.model.includes('::')){const [backend,model]=input.model.split('::');if(!Object.hasOwn(backends,backend))return send(400,{error:'Unknown model server'});const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(600000)]);if(input.stream===true)return await streamResponse(res,()=>fetch(backends[backend]+'/api/chat',{method:'POST',headers:{Authorization:'Bearer '+(backendKeys[backend]||key),'Content-Type':'application/json'},body:JSON.stringify({...input,model}),signal}),signal,meter);const result=await remote(backend,'/api/chat',{...input,model},signal);meter.event(result);return send(200,result);}
  if(!validModel(input.model))return send(400,{error:'Invalid model name'});
  const installed=await models.installed();if(!installed.models.some(m=>m.name===input.model||m.name===input.model+':latest'))return send(400,{error:'This model is not ready yet. Please choose another model.'});
  
   const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(600000)]),run=()=>fetch(upstream+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:input.model,messages:input.messages,tools:input.tools||[],stream:input.stream===true,think:false,keep_alive:'30m',options:{...budget,num_thread:threads}}),signal});if(input.stream===true)return await streamResponse(res,run,signal,meter);const r=await run();const result=await r.json();meter.event(r.ok?result:{error:true});res.writeHead(r.status,{'Content-Type':'application/json'});res.end(JSON.stringify(result));
  }catch(e){meter.event({error:true});if(res.headersSent&&!res.destroyed){res.end(JSON.stringify({error:controller.signal.aborted?'Request stopped.':e.status?e.message:'The response could not complete. Please retry.'})+'\n');}else throw e;}finally{clearInterval(queueHeartbeat);releaseSlot?.();const result=meter.result(controller.signal.aborted);runState.release();if(requestId){await progress;try{await db.finishRequest(requestId,{...result,durationMs:Date.now()-started});}catch(e){console.error('Usage recording failed:',e.code||e.name);}}}
 }catch(e){console.error('Request failed:',e.code||e.name);if(!res.headersSent)send(e.code==='23505'?409:e.status||502,{error:e.code==='23505'?'That email is already in use.':e.status?e.message:'Service temporarily unavailable. Please try again.'});else res.end();}
}).listen(Number(process.env.PORT||8080),'::');
