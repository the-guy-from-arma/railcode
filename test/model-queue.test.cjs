const {test}=require('node:test'),assert=require('node:assert/strict');
test('FIFO positions, cancellation, independent providers and idempotent release',async()=>{
 const {modelQueue}=await import('../chat-runs.mjs');const q=modelQueue();
 const a=new AbortController(),b=new AbortController(),c=new AbortController();
 const release=await q.acquire('downburst',a.signal),positions=[];
 const second=q.acquire('downburst',b.signal,e=>positions.push(['b',e.position]));
 const third=q.acquire('downburst',c.signal,e=>positions.push(['c',e.position]));
 const other=await q.acquire('other',a.signal);other();
 assert.deepEqual(positions.at(-1),['c',2]);
 const rejected=assert.rejects(second);b.abort();await rejected;
 assert.deepEqual(positions.at(-1),['c',1]);release();const next=await third;release();
 let fourthStarted=false;const fourth=q.acquire('downburst',a.signal).then(r=>{fourthStarted=true;return r;});
 await new Promise(r=>setImmediate(r));assert.equal(fourthStarted,false);next();(await fourth)();
});
test('bounded queues reject overflow and expire without occupying a slot',async()=>{
 const {modelQueue}=await import('../chat-runs.mjs');const q=modelQueue({limit:1,waitMs:20}),c=new AbortController();
 const release=await q.acquire('one',c.signal),waiting=q.acquire('one',c.signal);
 await assert.rejects(q.acquire('one',c.signal),e=>e.status===429);
 await assert.rejects(waiting,e=>e.status===408);release();(await q.acquire('one',c.signal))();
});
test('account occupancy spans conversations and cancellation releases it',async()=>{
 const {chatRuns}=await import('../chat-runs.mjs');const r=chatRuns(),run=r.start('alice','downburst','alice:conversation');
 assert.equal(r.hasUser('alice'),true);assert.equal(r.hasUser('bob'),false);run.stop();assert.equal(r.hasUser('alice'),false);
});
test('activity exposes updated queue positions and clears them on admission',()=>{
 const a=require('../ui/activity.js'),state=a.create('Downburst');a.event(state,{status:'queued',position:3});assert.equal(state.state,'queued');
 a.event(state,{status:'queued',position:1});assert.equal(state.queuePosition,1);a.event(state,{status:'loading'});assert.equal(state.state,'waiting');assert.equal(state.queuePosition,undefined);
});
