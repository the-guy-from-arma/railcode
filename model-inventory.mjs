// Fixed server-configured providers only; no request URL can become a probe target.
export function modelInventory({providers,ttl=10000,timeout=4000,concurrency=6,now=Date.now}) {
  let cached,expires=0,pending;
  async function collect() {
    const entries=Object.entries(providers),models=[],unavailable=[];let next=0;
    await Promise.all(Array.from({length:Math.min(concurrency,entries.length)},async()=>{
      while(next<entries.length) {
        const [id,probe]=entries[next++];const controller=new AbortController();
        let timer;
        try {
          const result=await Promise.race([probe(controller.signal),new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('Discovery timeout'));},timeout);})]);
          if(!Array.isArray(result.models))throw Error('Invalid inventory');
          models.push(...result.models.filter(m=>typeof m.name==='string').map(m=>({...m,name:id==='local'?m.name:id+'::'+m.name,backend:id})));
        } catch { unavailable.push(id); } finally { clearTimeout(timer);controller.abort(); }
      }
    }));
    cached={models,unavailable};expires=now()+ttl;return cached;
  }
  return {async get(){if(cached&&now()<expires)return cached;if(!pending)pending=collect().finally(()=>pending=null);return pending;},invalidate(){expires=0;}};
}
