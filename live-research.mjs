// Shared fleet access without forwarding conversation history or attachments.
export function researchQuery(messages,{live=false}={}){
 const q=messages.findLast(m=>m.role==='user')?.content;
 if(typeof q!=='string'||q.length>800||!q.trim())return null;
 if(/\bBearer\s|\b(?:sk-|ghp_|github_pat_|hf_)[\w-]+|\b[\w.+-]+@[\w.-]+\.[a-z]+|-----BEGIN|\b[A-Z]:\\|(?:password|api[_ -]?key|secret|token)\s*[:=]/i.test(q))return null;
 return live||/\b(latest|current|today|recent|search the web|look up|online sources)\b/i.test(q)?q.trim():null;
}
export function liveResearchClient({url=process.env.RESEARCH_URL,key=process.env.RESEARCH_KEY,fetcher=fetch}={}){
 const base=url?new URL(url):null;
 if(base&&(base.protocol!=='https:'||base.username||base.password||base.search||base.hash))throw Error('Invalid research endpoint');
 return {configured:!!(base&&key),async search(q){
  if(!base||!key)return {results:[],partial:false};
  const r=await fetcher(new URL('/search?q='+encodeURIComponent(q),base),{headers:{Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(35000)});
  if(!r.ok)throw Error('Live research unavailable');
  const reader=r.body.getReader();let n=0,chunks=[];try{while(true){const x=await reader.read();if(x.done)break;n+=x.value.length;if(n>100000)throw Error('Research response too large');chunks.push(x.value);}}finally{await reader.cancel();reader.releaseLock();}
  const data=JSON.parse(Buffer.concat(chunks).toString());
  return {...data,results:(data.results||[]).slice(0,5).filter(x=>{try{const u=new URL(x.url);return u.protocol==='https:'&&!u.username&&!u.password&&typeof x.text==='string';}catch{return false;}}).map(x=>({...x,retrievalType:'live',text:x.text.slice(0,4000)}))};
 }};
}
