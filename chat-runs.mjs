// Keep inference ownership independent of asynchronous usage recording.
export function chatRuns(){
 const users=new Map(),runs=new Set();
 return {
  get size(){return runs.size;},
  has:user=>users.has(user),
  start(user,model,scope=user){
   const controller=new AbortController();
   const run={user,model,scope,controller,release(){runs.delete(run);if(users.get(scope)===run)users.delete(scope);},stop(){controller.abort();run.release();}};
   runs.add(run);if(scope)users.set(scope,run);return run;
  },
  cancel(filter){for(const run of runs)if(filter.scope?filter.scope===run.scope:((filter.user&&filter.user===run.user)||(filter.model&&filter.model===run.model)))run.stop();}
 };
}
