// Keep inference ownership independent of asynchronous usage recording.
export function chatRuns(){
 const users=new Map(),runs=new Set();
 return {
  get size(){return runs.size;},
  has:user=>users.has(user),
  start(user,model){
   const controller=new AbortController();
   const run={user,model,controller,release(){runs.delete(run);if(users.get(user)===run)users.delete(user);},stop(){controller.abort();run.release();}};
   runs.add(run);if(user)users.set(user,run);return run;
  },
  cancel(filter){for(const run of runs)if((filter.user&&filter.user===run.user)||(filter.model&&filter.model===run.model))run.stop();}
 };
}
