// Keep inference ownership independent of asynchronous usage recording.
export function chatRuns(){
 const users=new Map(),runs=new Set();
 return {
  get size(){return runs.size;},
  has:user=>users.has(user),
  hasUser:user=>!!user&&[...runs].some(run=>run.user===user),
  start(user,model,scope=user){
   const controller=new AbortController();
   const run={user,model,scope,controller,release(){runs.delete(run);if(users.get(scope)===run)users.delete(scope);},stop(){controller.abort();run.release();}};
   runs.add(run);if(scope)users.set(scope,run);return run;
  },
  cancel(filter){for(const run of runs)if(filter.scope?filter.scope===run.scope:((filter.user&&filter.user===run.user)||(filter.model&&filter.model===run.model)))run.stop();}
 };
}

// FIFO admission per model server. A lease lasts until inference finishes or is cancelled.
export function modelQueue({limit=64,waitMs=900000}={}){
 const groups=new Map();
 function notify(g){g.waiting.forEach((item,index)=>{try{item.progress({status:'queued',position:index+1});}catch{}});}
 function advance(key,g){if(!g.active&&g.waiting.length){const item=g.waiting.shift();g.active=true;item.cleanup();let released=false;item.resolve(()=>{if(released)return;released=true;g.active=false;advance(key,g);});}notify(g);if(!g.active&&!g.waiting.length)groups.delete(key);}
 return {acquire(key,signal,progress=()=>{}){
  signal.throwIfAborted();let g=groups.get(key);if(!g){g={active:false,waiting:[]};groups.set(key,g);}
  if(g.waiting.length>=limit)return Promise.reject(Object.assign(Error('The request queue is full. Please try again shortly.'),{status:429}));
  return new Promise((resolve,reject)=>{
   let timer;const item={resolve,progress,cleanup(){clearTimeout(timer);signal.removeEventListener('abort',cancel);}};
   const remove=error=>{const i=g.waiting.indexOf(item);if(i<0)return;g.waiting.splice(i,1);item.cleanup();reject(error);notify(g);if(!g.active&&!g.waiting.length)groups.delete(key);};
   const cancel=()=>remove(signal.reason||new Error('Request cancelled'));
   signal.addEventListener('abort',cancel,{once:true});timer=setTimeout(()=>remove(Object.assign(Error('Queue wait expired. Please submit again.'),{status:408})),waitMs);
   g.waiting.push(item);advance(key,g);
  });
 }};
}
