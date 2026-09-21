import {validateFile,extractFile,MAX_FILE_BYTES,fileError,retrieveChunks} from './file-extract.mjs';
const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export function filesAPI({db,extract=extractFile}){
 let active=0;const owners=new Set();
 return async({req,res,url,user,session,send})=>{
  if(!user||!db)return send(403,{error:'Sign in to attach files.'});
  const id=url.pathname.split('/')[3];if(id&&!uuid(id))return send(404,{error:'File not found.'});
  if(req.method==='GET'&&id){const file=await db.getFile(user,id);if(!file)return send(404,{error:'File not found.'});res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(file.name),'Content-Security-Policy':"sandbox; default-src 'none'",'Content-Length':file.content.length});return res.end(file.content);}
  if(req.method==='DELETE'&&id)return send(await db.deleteFile(user,id)?200:404,{ok:true});
  const conversation=url.searchParams.get('conversationId');
  if(!uuid(conversation)||!await db.get(user,conversation))return send(404,{error:'Conversation not found.'});
  if(req.method==='GET'&&!id)return send(200,{files:await db.listFiles(user,conversation),limits:{maxBytes:MAX_FILE_BYTES,maxFiles:5}});
  if(req.method!=='POST'||id)return send(405,{error:'Method not allowed.'});
  if(active>=2||owners.has(user.id))return send(429,{error:'File processing is busy. Try again shortly.'});
  if(!await db.limit('file-upload:'+user.id,30,3600))return send(429,{error:'Upload limit reached. Try again later.'});
  if(active>=2||owners.has(user.id))return send(429,{error:'File processing is busy. Try again shortly.'});
  active++;owners.add(user.id);let timer;
  try{
   const chunks=[];let size=0;
   if(Number(req.headers['content-length'])>MAX_FILE_BYTES)throw fileError('Files must be no larger than 5 MB.',413);
   timer=setTimeout(()=>req.destroy(),30000);
   for await(const chunk of req){size+=chunk.length;if(size>MAX_FILE_BYTES)throw fileError('Files must be no larger than 5 MB.',413);chunks.push(chunk);}clearTimeout(timer);
   const content=Buffer.concat(chunks),name=url.searchParams.get('name'),type=validateFile(name,req.headers['content-type'],content);
   const result=await extract(type.kind,content);
   const actor=await db.user(session);if(!actor)return send(401,{error:'Please sign in again.'});
   const file=await db.putFile(actor,conversation,{...type,name,content,...result});return send(201,{file});
  }finally{clearTimeout(timer);owners.delete(user.id);active--;}
 };
}
export async function conversationContext(db,user,input){
 if(input.fileIds===undefined||Array.isArray(input.fileIds)&&!input.fileIds.length)return null;
 if(!user||!db)throw fileError('Sign in to attach files.',403);
 if(!Array.isArray(input.fileIds)||input.fileIds.length>5||input.fileIds.some(id=>!uuid(id))||new Set(input.fileIds).size!==input.fileIds.length)throw fileError('Select up to five valid attachments.');
 if(!uuid(input.conversationId)||!await db.get(user,input.conversationId))throw fileError('Conversation not found.',404);
 const files=await db.fileContext(user,input.conversationId,input.fileIds);
 const images=files.filter(f=>f.image).map(f=>({name:f.name,data:f.image.toString('base64')}));
 if(images.length>2)throw fileError('Use up to two images per message. Remove extra images before sending.');
 const query=input.messages.filter(m=>m.role==='user').slice(-2).map(m=>m.content).join('\n').slice(-8000);
 return {excerpts:retrieveChunks(files,query),images};
}
