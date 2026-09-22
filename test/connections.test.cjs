const {test}=require('node:test'),assert=require('node:assert/strict');
test('untrusted schema validation cannot block the gateway event loop',async()=>{
 const {validateToolValue}=await import('../connection-validation.mjs');let responsive=false;const timer=setTimeout(()=>responsive=true,20);
 await assert.rejects(validateToolValue({type:'string',pattern:'^(a+)+$'},'a'.repeat(100)+'!',{timeout:300}),/time limit/);assert.equal(responsive,true);clearTimeout(timer);
 assert.equal(await validateToolValue({type:'number'},'wrong'),false);assert.equal(await validateToolValue({type:'number'},4),true);
});
test('connection destinations reject private, metadata, credential and URL tricks',async()=>{
 const {publicURL,publicAddress}=await import('../connection-network.mjs');
 for(const ip of ['127.0.0.1','10.0.0.5','169.254.169.254','172.16.5.4','192.168.0.1','100.64.0.1','::1','fc00::1','::ffff:127.0.0.1','2002:7f00:1::','2001:db8::1'])assert.equal(publicAddress(ip),false,ip);
 for(const url of ['http://example.com','https://127.1','https://2130706433','https://foo.internal','https://user:pass@example.com','https://example.com:8080','https://example.com/?token=secret'])assert.throws(()=>publicURL(url),undefined,url);
 assert.equal(publicURL('https://example.com/mcp').href,'https://example.com/mcp');assert.equal(publicAddress('8.8.8.8'),true);assert.equal(publicAddress('2606:4700:4700::1111'),true);
});
test('connection credentials use authenticated owner-bound encryption',async()=>{
 const {credentialVault}=await import('../connection-store.mjs'),v=credentialVault('a'.repeat(40)),s=v.seal('alice','one',{token:'private'});
 assert.equal(s.includes('private'),false);assert.deepEqual(v.open('alice','one',s),{token:'private'});assert.throws(()=>v.open('bob','one',s));assert.throws(()=>v.open('alice','two',s));assert.throws(()=>credentialVault('b'.repeat(40)).open('alice','one',s));
});
test('configuration import previews remote URLs without executing code or importing credentials',async()=>{
 const {importManifest}=await import('../connections-api.mjs');assert.deepEqual(importManifest({mcpServers:{Docs:{url:'https://example.com/mcp'}}}),[{label:'Docs',url:'https://example.com/mcp',auth:'none'}]);
 for(const extra of [{command:'npx',args:['malware']},{env:{TOKEN:'secret'}},{headers:{Authorization:'secret'}}])assert.throws(()=>importManifest({mcpServers:{Docs:{url:'https://example.com',...extra}}}));
});
test('OAuth credentials are issuer-bound and noninteractive tasks cannot initiate consent',async()=>{
 const {oauthProvider}=await import('../personal-mcp.mjs');const secret={};let saves=0;const p=oauthProvider({secret,save:async()=>saves++,redirectUrl:'https://example.com/callback'});
 await p.saveTokens({access_token:'private',issuer:'https://issuer.example'});assert.equal(p.tokens({issuer:'https://other.example'}),undefined);assert.equal(p.tokens().access_token,'private');await p.saveCodeVerifier('verifier');assert.equal(p.codeVerifier(),'verifier');assert.equal(saves,2);await assert.rejects(p.redirectToAuthorization(new URL('https://example.com/authorize')),/Reconnect/);await p.invalidateCredentials('all');assert.equal(p.tokens(),undefined);
});
test('personal MCP discovers tools, grants only selected tools, and validates arguments',async()=>{
 const {personalMcp}=await import('../personal-mcp.mjs');let calls=0,headers;
 const fetcher=async(url,init)=>{headers=new Headers(init.headers);if(init.method==='GET')return new Response('',{status:405});if(init.method==='DELETE')return new Response(null,{status:204});const b=JSON.parse(init.body);if(b.id===undefined)return new Response(null,{status:202});let result={};if(b.method==='initialize')result={protocolVersion:b.params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:'fixture',version:'1'}};if(b.method==='tools/list')result={tools:[{name:'read',inputSchema:{type:'object',properties:{q:{type:'string'}},required:['q']}},{name:'write',inputSchema:{type:'object'}}]};if(b.method==='tools/call'){calls++;result={content:[{type:'text',text:'Found'}]};}return new Response(JSON.stringify({jsonrpc:'2.0',id:b.id,result}),{headers:{'content-type':'application/json'}});};
 const row={id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',label:'Mine',url:'https://example.com/mcp',auth:'bearer',grants:['read']};const c=await personalMcp(row,{secret:{token:'private'},fetcher,namespace:'service2'});try{assert.equal(c.catalog.length,2);assert.equal(c.tools.length,1);assert.equal(c.tools[0].name,'service2__read');assert.equal(c.tools[0].connectionId,row.id);assert.equal(headers.get('authorization'),'Bearer private');await assert.rejects(c.tools[0].call({q:4}),/schema/);assert.equal(calls,0);assert.match((await c.tools[0].call({q:'test'})).content,/Found/);assert.equal(calls,1);}finally{await c.close();}
});
test('tool execution waits for approval and rechecks authorization afterwards',async()=>{
 const {runAgent}=await import('../agent-runtime.mjs');let allowed=true,calls=0;
 const input={prompt:'Do a thing',tools:[{name:'act',parameters:{},call:async()=>{calls++;return {};}}],signal:AbortSignal.timeout(1000),infer:async()=>({message:{role:'assistant',tool_calls:[{function:{name:'act',arguments:{}}}]}}),authorize:async()=>{if(!allowed)throw Error('Revoked');}};
 await assert.rejects(runAgent({...input,beforeTool:async()=>{allowed=false;}}),/Revoked/);assert.equal(calls,0);allowed=true;await assert.rejects(runAgent({...input,beforeTool:async()=>{throw Error('Denied');}}),/Denied/);assert.equal(calls,0);
});
test('OAuth discovery, PKCE redirect and code exchange survive a provider restart',async()=>{
 const {personalMcp,oauthProvider}=await import('../personal-mcp.mjs');let saved={},redirect,exchange=false;
 const provider=()=>{const p=oauthProvider({secret:structuredClone(saved),save:async v=>{saved=structuredClone(v);},redirectUrl:'https://app.example/callback',state:'owner-bound-state',interactive:true});p.redirectToAuthorization=async url=>{redirect=url;};return p;};
 const json=v=>new Response(JSON.stringify(v),{headers:{'content-type':'application/json'}});
 const fetcher=async(value,init={})=>{const u=new URL(value),headers=new Headers(init.headers);
  if(u.pathname.includes('oauth-protected-resource'))return json({resource:'https://example.com/mcp',authorization_servers:['https://example.com']});
  if(u.pathname.includes('oauth-authorization-server')||u.pathname.includes('openid-configuration'))return json({issuer:'https://example.com',authorization_endpoint:'https://example.com/authorize',token_endpoint:'https://example.com/token',registration_endpoint:'https://example.com/register',response_types_supported:['code'],code_challenge_methods_supported:['S256'],token_endpoint_auth_methods_supported:['none']});
  if(u.pathname==='/register')return json({...JSON.parse(init.body),client_id:'fixture-client'});
  if(u.pathname==='/token'){const b=new URLSearchParams(init.body);assert.equal(b.get('code'),'fixture-code');assert.equal(b.get('code_verifier'),saved.verifier);exchange=true;return json({access_token:'fixture-access',token_type:'Bearer',expires_in:3600});}
  if(u.pathname==='/mcp'){if(headers.get('authorization')!=='Bearer fixture-access')return new Response('',{status:401,headers:{'WWW-Authenticate':'Bearer resource_metadata="https://example.com/.well-known/oauth-protected-resource"'}});if(init.method==='GET')return new Response('',{status:405});if(init.method==='DELETE')return new Response(null,{status:204});const b=JSON.parse(init.body);if(b.id===undefined)return new Response(null,{status:202});return json({jsonrpc:'2.0',id:b.id,result:b.method==='initialize'?{protocolVersion:b.params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:'oauth-fixture',version:'1'}}:{tools:[]}});}
  throw Error('Unexpected URL '+u.pathname);
 };
 const row={id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',url:'https://example.com/mcp',auth:'oauth',grants:[]};
 await assert.rejects(personalMcp(row,{provider:provider(),fetcher,discover:true}));assert.equal(redirect.searchParams.get('state'),'owner-bound-state');assert.equal(redirect.searchParams.get('code_challenge_method'),'S256');assert.ok(saved.verifier);assert.ok(saved.discovery);
 const client=await personalMcp(row,{provider:provider(),fetcher,discover:true,authorizationCode:'fixture-code',authorizationIssuer:'https://example.com'});await client.close();assert.equal(exchange,true);assert.equal(saved.tokens.access_token,'fixture-access');
});

