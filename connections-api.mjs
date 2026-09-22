import {randomUUID,randomBytes} from 'node:crypto';
import {credentialVault} from './connection-store.mjs';
import {publicURL,connectionFetch,connectionError} from './connection-network.mjs';
import {personalMcp,oauthProvider} from './personal-mcp.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const text=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
export function validateConnection(input){
 if(!text(input.label,80)||!['none','bearer','oauth'].includes(input.auth))throw connectionError('Enter a name and choose an authentication method.');
 const url=publicURL(input.url).href;
 if(input.auth==='bearer'&&(!text(input.token,8000)||/[\r\n]/.test(input.token)))throw connectionError('Enter your access token.');
 return {label:input.label.trim(),url,auth:input.auth};
}
export function importManifest(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw connectionError('Use an MCP configuration object.');
 const entries=Object.entries(input.mcpServers||{});if(!entries.length||entries.length>10)throw connectionError('Import 1–10 remote MCP servers at a time.');
 return entries.map(([label,c])=>{if(!c||c.command||c.args||c.env||c.headers)throw connectionError('Import accepts remote URLs only. Commands and credentials must not be imported.');return validateConnection({label,url:c.url,auth:c.auth||'none'});});
}
export function connectionsAPI({db,encryptionKey,origin='https://ai.thunderlink.online',connect=personalMcp,fetcher=connectionFetch}){
 let vault;try{vault=credentialVault(encryptionKey);}catch{}
 const callback=new URL('/api/connections/oauth/callback',origin).href;
 const ensure=()=>{if(!vault)throw connectionError('Connections need a server encryption key. Please contact support.',503);};
 const owned=async(user,id)=>{if(!uuid.test(id))throw connectionError('Connection not found.',404);const row=await db.connectionGet(user,id);if(!row)throw connectionError('Connection not found.',404);return row;};
 async function session(user,row,options={}){
  ensure();const secret=vault.open(user.id,row.id,row.secret);
  if(row.auth==='bearer'&&!secret.token)throw connectionError('Remove and reconnect this service.',409);
  let previous=row.secret;
  const provider=row.auth==='oauth'?oauthProvider({secret,redirectUrl:callback,state:options.state,interactive:options.interactive,save:async s=>{const next=vault.seal(user.id,row.id,s);await db.connectionSecret(user,row.id,row.revision,next,previous);previous=next;}}):undefined;
  try{return await connect(row,{secret,provider,...options});}catch(e){if(provider?.authorizationUrl&&options.interactive)return {authorizationUrl:provider.authorizationUrl,close:async()=>{}};throw e;}
 }
 const route=async({req,res,url,user,send,json})=>{
  if(!user)return send(403,{error:'Sign in to manage your connections.'});
  try{
   ensure();const path=url.pathname;
   if(path==='/api/connections/oauth/callback'&&req.method==='GET'){
    const state=url.searchParams.get('state');if(!/^[0-9a-f]{64}$/.test(state||''))throw connectionError('Invalid authorization state.');
    const attempt=await db.oauthConsume(user,state);if(!attempt)throw connectionError('Authorization expired or already used.');
    await db.connectionExclusive(user,attempt.connection_id,async()=>{const row=await owned(user,attempt.connection_id);if(row.revision!==attempt.revision||url.searchParams.has('error'))throw connectionError('Authorization was cancelled or the connection changed.');const code=url.searchParams.get('code');if(!text(code,8000))throw connectionError('Authorization code missing.');const client=await session(user,row,{authorizationCode:code,authorizationIssuer:url.searchParams.get('iss')||undefined,discover:true});try{await db.connectionUpdate(user,row.id,row.revision,{tools:client.catalog,grants:[],enabled:false});}finally{await client.close();}});
    res.writeHead(303,{Location:'/settings','Cache-Control':'no-store'});return res.end();
   }
   if(path==='/api/connections'&&req.method==='GET')return send(200,{connections:await db.connectionsList(user),callback});
   if(req.method!=='GET'&&!await db.limit('connections:'+user.id,60,3600))throw connectionError('Too many connection changes. Try again later.',429);
   if(path==='/api/connections/import'&&req.method==='POST'){
    const input=await json(req,48000);let config=input.config,source=null;
    if(input.github){const match=String(input.github).match(/^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/blob\/([^/]+)\/(.+)$/);if(!match)throw connectionError('Paste a GitHub file URL, such as /owner/repo/blob/main/mcp.json.');const [,owner,repo,ref,path]=match;
     const headers={'User-Agent':'ThunderLink-AI','Accept':'application/vnd.github+json'};
     if(input.token){if(!text(input.token,8000)||/[\r\n]/.test(input.token))throw connectionError('Invalid repository token.');headers.Authorization='Bearer '+input.token;}
     const base='https://api.github.com/repos/'+owner+'/'+repo;
     const commit=await fetcher(base+'/commits/'+encodeURIComponent(ref),{headers});if(!commit.ok)throw connectionError('Could not read that repository revision.');const {sha}=await commit.json();if(!/^[0-9a-f]{40}$/.test(sha||''))throw connectionError('Invalid repository revision.');
     const response=await fetcher(base+'/contents/'+path.split('/').map(encodeURIComponent).join('/')+'?ref='+sha,{headers});if(!response.ok)throw connectionError('Could not read the configuration file.');const file=await response.json();if(file.type!=='file'||file.size>32000||file.encoding!=='base64')throw connectionError('Choose a JSON configuration file smaller than 32 KB.');config=JSON.parse(Buffer.from(file.content,'base64').toString());source={repository:owner+'/'+repo,commit:sha,path};
    }
    return send(200,{connections:importManifest(config),source});
   }
   if(path==='/api/connections'&&req.method==='POST'){
    const input=await json(req,16000),value=validateConnection(input),id=randomUUID();return send(201,{connection:await db.connectionCreate(user,value,vault.seal(user.id,id,value.auth==='bearer'?{token:input.token}:{}),id)});
   }
   const match=path.match(/^\/api\/connections\/([0-9a-f-]{36})(?:\/(test|authorize|disconnect))?$/);
   if(!match)return send(404,{error:'Not found'});
   const [,id,action]=match;
   return await db.connectionExclusive(user,id,async()=>{
    const row=await owned(user,id);
    if(req.method==='DELETE'&&!action){await db.connectionDelete(user,id);return send(200,{ok:true});}
    if(req.method==='POST'&&action==='disconnect')return send(200,{connection:await db.connectionUpdate(user,id,row.revision,{grants:[],tools:[],enabled:false,clear:true})});
    if(req.method==='POST'&&['test','authorize'].includes(action)){
     if(action==='authorize'&&row.auth!=='oauth')throw connectionError('This connection does not use OAuth.');
     const state=randomBytes(32).toString('hex');if(action==='authorize')await db.oauthStart(user,row,state);
     const client=await session(user,row,{discover:true,interactive:action==='authorize',state});
     try{if(client.authorizationUrl)return send(200,{authorizationUrl:client.authorizationUrl});return send(200,{connection:await db.connectionUpdate(user,id,row.revision,{tools:client.catalog,grants:[],enabled:false})});}finally{await client.close();}
    }
    if(req.method==='PUT'&&!action){const input=await json(req,10000);if(input.revision!==row.revision)throw connectionError('Connection changed. Reload it.',409);if(typeof input.enabled!=='boolean'||!Array.isArray(input.grants)||input.grants.length>20||new Set(input.grants).size!==input.grants.length||input.grants.some(x=>!row.tools.some(t=>t.name===x)))throw connectionError('Choose up to 20 discovered tools.');if(input.enabled&&!input.grants.length)throw connectionError('Choose at least one tool.');return send(200,{connection:await db.connectionUpdate(user,id,row.revision,{grants:input.grants,enabled:input.enabled})});}
    return send(405,{error:'Method not allowed'});
   });
  }catch(e){return send(e.status||400,{error:e.status?e.message:'Could not connect. Check the endpoint, authentication, and server availability.'});}
 };
 route.open=session;return route;
}
