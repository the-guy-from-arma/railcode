import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import Ajv from 'ajv';

// Operator-managed endpoints only. No user-supplied URL, command or credentials.
export function connectionConfig(raw='[]'){
 const entries=JSON.parse(raw);
 if(!Array.isArray(entries)||entries.length>10)throw Error('MCP_CONNECTIONS must contain at most ten connections');
 const ids=new Set();
 for(const c of entries){
  const u=new URL(c.url);
  if(!/^[a-z][a-z0-9_-]{0,24}$/.test(c.id)||ids.has(c.id)||u.protocol!=='https:'||u.username||u.password||u.search||u.hash||!Array.isArray(c.readOnlyTools)||c.readOnlyTools.length>30||c.readOnlyTools.some(t=>typeof t!=='string'||!t.length)||c.tokenEnv&&!/^MCP_[A-Z0-9_]+_TOKEN$/.test(c.tokenEnv))throw Error('Invalid MCP connection configuration');
  ids.add(c.id);
 }
 return entries;
}

export async function connectMcp(config,signal){
 const token=config.tokenEnv?process.env[config.tokenEnv]:null;
 if(config.tokenEnv&&!token)throw Error('Connection credential is not configured');
 const client=new Client({name:'thunderlink-ai',version:'1.0.0'});
 const endpoint=new URL(config.url);
 const transport=new StreamableHTTPClientTransport(endpoint,{requestInit:{headers:token?{Authorization:'Bearer '+token}:{}},fetch:async(url,init)=>{
  // Refuse redirects and any endpoint changes, including credential redirection.
  if(new URL(url instanceof Request?url.url:url).href!==endpoint.href)throw Error('MCP endpoint change refused');
  return fetch(url,{...init,redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(30000),...(init?.signal?[init.signal]:[])])});
 }});
 try{
  await client.connect(transport,{signal,timeout:30000});
  const ajv=new Ajv({strict:false,allErrors:false});
  const tools=[];let cursor;
  for(let page=0;page<10;page++){
   const result=await client.listTools(cursor?{cursor}:undefined,{signal,timeout:30000});
   for(const t of result.tools){
    if(!config.readOnlyTools.includes(t.name)||t.annotations?.readOnlyHint===false)continue;
    const validate=ajv.compile(t.inputSchema);
    const name=config.id+'__'+t.name;
    if(!/^[a-zA-Z0-9_-]{1,64}$/.test(name))continue;
    tools.push({name,description:String(t.description||t.name).slice(0,1500),parameters:t.inputSchema,async call(args){
     if(!validate(args))throw Error('Tool arguments did not match the tool schema');
     const result=await client.callTool({name:t.name,arguments:args},{signal,timeout:30000});
     const text=(result.content||[]).filter(c=>c.type==='text').map(c=>c.text).join('\n');
     return {isError:!!result.isError,content:text.slice(0,6000),truncated:text.length>6000};
    }});
   }
   cursor=result.nextCursor;if(!cursor)break;
  }
  return {tools,close:()=>client.close()};
 }catch(e){await client.close().catch(()=>{});throw e;}
}
