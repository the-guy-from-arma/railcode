const roles=new Set(['vad','stt','kokoro','vibevoice']);
export function voiceGateway({db,fetcher=fetch,services=JSON.parse(process.env.VOICE_SERVICES||'{}'),key=process.env.VOICE_ACCESS_KEY||''}){
 const active=new Set();let total=0;
 return async function({req,res,url,user,send}){
  if(!user)return send(403,{error:'Sign in to use voice.'});
  if(req.method==='GET'&&url.pathname==='/api/voice/status'){
   const entries=await Promise.all(Object.entries(services).filter(([role])=>roles.has(role)).map(async([role,base])=>{try{const r=await fetcher(base+'/health',{headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(4000)});return [role,r.ok&&(await r.json()).ready===true];}catch{return [role,false];}}));
   return send(200,{services:Object.fromEntries(entries),voices:[{id:'af_heart',label:'Breeze'},{id:'am_michael',label:'Ember'}]});
  }
  const role=url.pathname.split('/')[3];
  if(req.method!=='POST'||!roles.has(role)||!services[role])return send(404,{error:'This voice service is not available.'});
  if(total>=8||active.has(user.id))return send(429,{error:'Voice is busy. Please try again shortly.'});
  active.add(user.id);total++;
  const controller=new AbortController();res.once('close',()=>controller.abort());
  try{
   if(!await db.limit('voice:'+user.id,240,600))return send(429,{error:'Please take a short break before using voice again.'});
   const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>(role==='vad'||role==='stt'?1500000:5000))return send(413,{error:'Voice request is too large.'});chunks.push(chunk);}
   const r=await fetcher(services[role]+'/infer',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':role==='vad'||role==='stt'?'audio/wav':'application/json'},body:Buffer.concat(chunks),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(120000)])});
   if(!r.ok){await r.body?.cancel();return send([400,413,429,503].includes(r.status)?r.status:502,{error:r.status===429?'Voice is busy. Please try again.':r.status===400?'That voice recording could not be processed.':'Voice is warming up or unavailable. Please try again shortly.'});}
   const data=Buffer.from(await r.arrayBuffer());if(data.length>20*1024*1024)return send(502,{error:'Voice response exceeded the limit.'});
   res.writeHead(200,{'Content-Type':role==='vad'||role==='stt'?'application/json':'audio/wav','Cache-Control':'no-store'});res.end(data);
  }catch(e){if(!res.headersSent&&!res.destroyed)send(503,{error:'Voice could not finish. Please try again.'});}
  finally{active.delete(user.id);total--;}
 };
}
