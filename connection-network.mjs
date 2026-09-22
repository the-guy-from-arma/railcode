import https from 'node:https';
import {lookup} from 'node:dns/promises';
import {isIP} from 'node:net';
export const connectionError=(message,status=400)=>Object.assign(Error(message),{status});
export function publicAddress(ip){
 if(isIP(ip)===4){const [a,b,c]=ip.split('.').map(Number);return !(a===0||a===10||a===127||a>=224||a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&(b===168||b===0||b===2)||a===100&&b>=64&&b<=127||a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113);}
 // Only global-unicast IPv6; reject transition/translation and documentation ranges.
 if(isIP(ip)===6){const h=ip.toLowerCase();return /^[23][0-9a-f]{3}:/.test(h)&&!/^200[12]:|^2001:(0{0,3}[0-9a-f]{1,2}:|db8:)|^3fff:/.test(h);}
 return false;
}
export function publicURL(value){
 let u;try{u=new URL(value);}catch{throw connectionError('Enter a valid HTTPS server URL.');}
 const host=u.hostname.replace(/^\[|\]$/g,'');
 if(u.protocol!=='https:'||u.username||u.password||u.hash||u.search||u.port&&u.port!=='443'||host==='localhost'||host.endsWith('.local')||host.endsWith('.internal')||isIP(host)&&!publicAddress(host))throw connectionError('Use a public HTTPS endpoint without credentials, query parameters or a custom port.');
 return u;
}
export async function publicDestination(value){const u=publicURL(value),host=u.hostname.replace(/^\[|\]$/g,'');let timer;try{const addresses=isIP(host)?[{address:host,family:isIP(host)}]:await Promise.race([lookup(host,{all:true,verbatim:true}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(connectionError('Server lookup timed out.')),5000);})]);if(!addresses.length||addresses.some(a=>!publicAddress(a.address)))throw connectionError('Private network destinations are not allowed.');return {u,address:addresses[0]};}finally{clearTimeout(timer);}}
// DNS is validated and pinned to the socket. Redirects and proxy environment variables are never followed.
export async function connectionFetch(value,init={}){
 const url=String(value instanceof Request?value.url:value),parsed=new URL(url),clean=new URL(parsed);clean.search='';
 const {address}=await publicDestination(clean);const signal=AbortSignal.any([AbortSignal.timeout(30000),...(init.signal?[init.signal]:[])]);signal.throwIfAborted();
 const headers=Object.fromEntries(new Headers(init.headers));delete headers.host;delete headers.cookie;headers['accept-encoding']='identity';
 const body=init.body==null?undefined:typeof init.body==='string'?init.body:init.body instanceof URLSearchParams?init.body.toString():null;
 if(body===null||body&&Buffer.byteLength(body)>256000)throw connectionError('Connection request is too large.');
 return new Promise((resolve,reject)=>{
  const req=https.request(parsed,{method:init.method||'GET',headers,signal,agent:false,lookup:(_host,options,callback)=>options.all?callback(null,[address]):callback(null,address.address,address.family)},res=>{
   if(res.statusCode>=300&&res.statusCode<400){res.destroy();reject(connectionError('Connection redirects are not supported.'));return;}
   if(res.headers['content-encoding']&&res.headers['content-encoding']!=='identity'){res.destroy();reject(connectionError('Compressed connection responses are not supported.'));return;}
   let bytes=0,ended=false;const stream=new ReadableStream({start(controller){const fail=e=>{if(!ended){ended=true;controller.error(e);}res.destroy();};res.on('data',chunk=>{if(ended)return;bytes+=chunk.length;if(bytes>1048576){fail(connectionError('Connection response exceeded 1 MB.'));return;}controller.enqueue(new Uint8Array(chunk));});res.on('end',()=>{if(!ended){ended=true;controller.close();}});res.on('error',fail);res.on('aborted',()=>fail(connectionError('Connection interrupted.')));},cancel(){ended=true;res.destroy();req.destroy();}});
   const responseHeaders=new Headers();for(const [key,value]of Object.entries(res.headers))if(value!==undefined)responseHeaders.set(key,Array.isArray(value)?value.join(','):value);
   resolve(new Response([204,205,304].includes(res.statusCode)?null:stream,{status:res.statusCode,headers:responseHeaders}));
  });req.on('error',reject);if(body)req.write(body);req.end();
 });
}
