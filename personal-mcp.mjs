import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {validateToolValue} from './connection-validation.mjs';
import {connectionFetch,publicDestination,connectionError} from './connection-network.mjs';

export function oauthProvider({secret,save,redirectUrl,state,interactive=false}){
 const matches=(v,ctx)=>v&&(!ctx||v.issuer===ctx.issuer)?v:undefined;
 const put=async(key,value)=>{secret[key]=value;await save(secret);};
 return {
  redirectUrl,clientMetadata:{client_name:'ThunderLink AI',redirect_uris:[redirectUrl],grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:'none'},
  state:()=>state,
  clientInformation:ctx=>matches(secret.client,ctx),saveClientInformation:(v)=>put('client',v),
  tokens:ctx=>matches(secret.tokens,ctx),saveTokens:v=>put('tokens',v),
  async redirectToAuthorization(url){if(!interactive)throw connectionError('Reconnect this service in Settings.',409);const clean=new URL(url);clean.search='';await publicDestination(clean);this.authorizationUrl=url.href;},
  saveCodeVerifier:v=>put('verifier',v),codeVerifier:()=>{if(!secret.verifier)throw connectionError('Authorization expired. Connect again.');return secret.verifier;},
  saveDiscoveryState:v=>put('discovery',v),discoveryState:()=>secret.discovery,
  async invalidateCredentials(scope){if(scope==='all')for(const key of ['client','tokens','verifier','discovery'])delete secret[key];else delete secret[scope];await save(secret);}
 };
}

// Each connection is owner-scoped before reaching this adapter. Credentials stay server-side.
export async function personalMcp(row,{secret={},provider,signal=AbortSignal.timeout(90000),discover=false,namespace='service1',authorizationCode,authorizationIssuer,fetcher=connectionFetch}={}){
 if(!/^service[1-3]$/.test(namespace))throw connectionError('Invalid task connection namespace.');
 // SDK schema callbacks are synchronous. Validate both input and structured
 // output in our bounded worker below instead of its main-thread validator.
 const endpoint=new URL(row.url),client=new Client({name:'thunderlink-ai',version:'1.0.0'},{jsonSchemaValidator:{getValidator:()=>value=>({valid:true,data:value})}});
 const transport=new StreamableHTTPClientTransport(endpoint,{authProvider:provider,requestInit:{headers:row.auth==='bearer'?{Authorization:'Bearer '+secret.token}:{}},fetch:async(url,init={})=>{
  const target=new URL(url instanceof Request?url.url:url);
  // OAuth discovery and token exchange are handled by the SDK; static tokens never leave their endpoint.
  if(row.auth!=='oauth'&&target.href!==endpoint.href)throw connectionError('Endpoint change refused.');
  return fetcher(target,{...init,signal:AbortSignal.any([signal,...(init.signal?[init.signal]:[])])});
 }});
 try{
  if(authorizationCode)await transport.finishAuth(authorizationCode,authorizationIssuer);
  await client.connect(transport,{signal,timeout:30000});
  const tools=[],catalog=[];let cursor;
  for(let page=0;page<5;page++){
   const result=await client.listTools(cursor?{cursor}:undefined,{signal,timeout:30000});
   for(const t of result.tools){
    if(catalog.length>=100)throw connectionError('This server exposes more than 100 tools. Use a smaller tool set.');
    if(!/^[a-zA-Z0-9_-]{1,48}$/.test(t.name)||JSON.stringify(t.inputSchema).length>12000||JSON.stringify(t.outputSchema||{}).length>12000)continue;
    const name=namespace+'__'+t.name;
    if(name.length>64||catalog.some(x=>x.name===t.name))continue;
    const description=String(t.description||t.name).slice(0,1000);
    catalog.push({name:t.name,description,readOnly:t.annotations?.readOnlyHint===true});
    if(discover||!row.grants.includes(t.name))continue;
    tools.push({name,description,parameters:t.inputSchema,connectionId:row.id,displayName:row.label+' / '+t.name,async call(args){
     if(!await validateToolValue(t.inputSchema,args,{signal}))throw connectionError('Tool arguments did not match its schema.');
     const result=await client.callTool({name:t.name,arguments:args},{signal,timeout:30000});
     if(t.outputSchema&&!result.isError&&(!result.structuredContent||!await validateToolValue(t.outputSchema,result.structuredContent,{signal})))throw connectionError('Tool result did not match its schema.');
     const text=(result.content||[]).filter(c=>c.type==='text').map(c=>c.text).join('\n');
     return {isError:!!result.isError,content:text.slice(0,6000),truncated:text.length>6000};
    }});
   }
   cursor=result.nextCursor;if(!cursor)break;
  }
  if(cursor)throw connectionError('Tool listing exceeded its page limit.');
  return {tools,catalog,close:()=>client.close()};
 }catch(e){await client.close().catch(()=>{});throw e;}
}
