import {addKnowledge} from './knowledge-client.mjs';
import {identityMessages} from './identity.mjs';
import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {streamResponse} from './inference.mjs';
export const GUEST_LIMIT=5;
export function guestCookies(key){
 const sign=id=>createHmac('sha256',key).update('guest:'+id).digest('hex');
 return {create(){const id=randomBytes(24).toString('hex');return id+'.'+sign(id);},read(cookie=''){const value=cookie.split(';').map(s=>s.trim()).find(s=>s.startsWith('thunder_guest='))?.slice(14)||'';if(!/^[a-f0-9]{48}\.[a-f0-9]{64}$/.test(value))return null;const [id,sig]=value.split('.');return timingSafeEqual(Buffer.from(sig),Buffer.from(sign(id)))?id:null;}};
}
export function guestGateway({db,key,approved,backends,backendKeys,runs,capacity,lockedModels,hash,fetcher=fetch,knowledge}){
 const cookies=guestCookies(key),modelName=process.env.GUEST_MODEL||'huggingface::hf-bartowski-Qwen_Qwen3-0.6B-GGUF:Q4_K_M';
 return async({req,res,url,send,json})=>{
  if(!db)return send(503,{error:'Guest chat is temporarily unavailable.'});
  let id=cookies.read(req.headers.cookie);
  if(!id&&req.method==='GET'&&url.pathname==='/api/guest'){const value=cookies.create();id=value.split('.')[0];res.setHeader('Set-Cookie','thunder_guest='+value+'; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=31536000');}
  if(!id)return send(401,{code:'GUEST_SESSION',error:'Reload the page to start your free guest chat.'});
  const owner='guest:'+id,model=approved.find(m=>m.name===modelName);
  const available=!!model&&!(await lockedModels()).has(modelName)&&!(await db.modelAccess()).has(modelName);
  if(req.method==='GET'&&url.pathname==='/api/guest')return send(200,{limit:GUEST_LIMIT,remaining:Math.max(0,GUEST_LIMIT-await db.guestCount(hash(id))),model:available?{name:model.name,label:model.label}:null});
  if(req.method==='POST'&&url.pathname==='/api/guest/stop'){runs.cancel({user:owner});return send(200,{ok:true});}
  if(req.method!=='POST'||url.pathname!=='/api/guest/chat')return send(404,{error:'Not found'});
  const input=await json(req,32000);
  if(input.model!==modelName)return send(403,{error:'Guest chat uses Tremor. Create a free account to choose other models.'});
  if(!available)return send(503,{error:'The guest model is temporarily unavailable. Please try again later.'});
  if(!Array.isArray(input.messages)||!input.messages.length||input.messages.length>10||input.messages.some(m=>!['user','assistant'].includes(m.role)||typeof m.content!=='string'||m.content.length>4000)||input.messages.at(-1).role!=='user')return send(400,{error:'Please keep guest messages under 4,000 characters.'});
  if(runs.has(owner))return send(409,{code:'CHAT_ACTIVE',error:'Another guest reply is running. Stop it before sending another message.'});
  if(runs.size>=capacity)return send(429,{error:'Chat is busy. Please try again shortly.'});
  const run=runs.start(owner,modelName);res.once('close',()=>run.stop());
  try{
   const ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').at(-1).trim();
   if(!await db.limit('guest-network:'+hash(ip),30,86400))return send(429,{code:'GUEST_LIMIT',error:'Please create a free account to continue chatting.'});
   const used=await db.consumeGuest(hash(id));
   if(used===null)return send(401,{code:'GUEST_LIMIT',error:'You have used your five guest messages. Create a free account to keep chatting.'});
   res.setHeader('X-Guest-Remaining',String(GUEST_LIMIT-used));
   run.controller.signal.throwIfAborted();
   const references=knowledge?await knowledge.context(input.messages):[];
   const [backend,modelId]=modelName.split('::');if(!backends[backend])throw Error('Guest model unavailable');
   const signal=AbortSignal.any([run.controller.signal,AbortSignal.timeout(120000)]);
   await streamResponse(res,()=>fetcher(backends[backend]+'/api/chat',{method:'POST',headers:{Authorization:'Bearer '+(backendKeys[backend]||key),'Content-Type':'application/json'},body:JSON.stringify({model:modelId,messages:addKnowledge(identityMessages(input.messages.map(({role,content})=>({role,content})),{label:model.label,catalog:[{label:model.label}]}),references),stream:true}),signal}),signal);
  }finally{run.release();}
 };
}
