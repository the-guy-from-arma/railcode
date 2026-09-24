// Only explicitly published benchmark artifacts are reachable. No generic proxy.
export function mediaPublication(raw=process.env.MEDIA_BENCHMARK_ARTIFACTS||'{}',fetcher=fetch){
 const configured=JSON.parse(raw),cache=new Map();
 const entries=new Map();
 for(const[name,item]of Object.entries(configured)){
  if(!/^[a-z0-9-]+\.(png|mp4)$/.test(name))throw Error('Invalid publication name');
  const u=new URL(item.url);
  if(u.protocol!=='https:'||!u.hostname.endsWith('.up.railway.app')||u.username||u.password||u.port||!/^\/jobs\/[a-f0-9]{32}\/(image\.png|contact\.png|video\.mp4)$/.test(u.pathname)||u.search||u.hash)throw Error('Invalid media publication source');
  if(typeof item.key!=='string'||item.key.length<32)throw Error('Missing publication credential');
  entries.set(name,item);
 }
 return async(req,res)=>{
  if(!req.url.startsWith('/testing/media-output/'))return false;
  const name=req.url.slice('/testing/media-output/'.length),item=entries.get(name);
  if(req.method!=='GET'||!item){res.writeHead(404);res.end('Not found');return true;}
  try{
   let content=cache.get(name);
   if(!content){
    const response=await fetcher(item.url,{redirect:'error',headers:{Authorization:'Bearer '+item.key},signal:AbortSignal.timeout(60000)});
    if(!response.ok)throw Error('Unavailable');
    const chunks=[];let size=0;
    for await(const chunk of response.body){size+=chunk.length;if(size>24*1024*1024)throw Error('Oversized artifact');chunks.push(chunk);}
    content=Buffer.concat(chunks);
    if(name.endsWith('.png')&&!content.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw Error('Invalid PNG');
    if(name.endsWith('.mp4')&&content.subarray(4,8).toString()!=='ftyp')throw Error('Invalid MP4');
    if(cache.size<20)cache.set(name,content);
   }
   res.writeHead(200,{'Content-Type':name.endsWith('.png')?'image/png':'video/mp4','Content-Length':content.length,'Cache-Control':'public,max-age=3600','X-Content-Type-Options':'nosniff'});res.end(content);
  }catch{res.writeHead(503,{'Cache-Control':'no-store'});res.end('Benchmark artifact temporarily unavailable');}
  return true;
 };
}
