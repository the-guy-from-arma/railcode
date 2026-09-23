const {test}=require('node:test'),assert=require('node:assert/strict');
test('training availability is owner-controlled, independently reversible and includes Auto',async()=>{
 process.env.ADMIN_USER_IDS='11111111-1111-4111-8111-111111111111';
 const {adminRoute}=await import('../admin-api.mjs');const training=new Set(),cancelled=[];
 const db={lockedModels:async()=>new Set(['normal']),trainingModels:async()=>training,setModelTraining:async(m,v)=>v?training.add(m):training.delete(m)};
 async function call(route,body,user={id:process.env.ADMIN_USER_IDS},method='POST'){let result;await adminRoute({req:{method},url:new URL('https://test/api/admin/'+route),json:async()=>body,send:(status,value)=>result={status,value},db,user,approved:[{name:'normal',label:'Thunder'}],cancel:f=>cancelled.push(f)});return result;}
 for(const role of ['member','developer','admin'])assert.equal((await call('model-training',{model:'normal',unavailableForTraining:true},{id:'other',role})).status,403);
 for(const body of [{model:'unknown',unavailableForTraining:true},{model:'normal',unavailableForTraining:'true'}])assert.equal((await call('model-training',body)).status,400);
 assert.equal((await call('model-training',{model:'normal',unavailableForTraining:true})).status,200);
 assert.deepEqual(cancelled,[{model:'normal'},{model:'thunderlink-auto'}]);
 assert.equal((await call('models',null,undefined,'GET')).value.models[0].unavailableForTraining,true);
 assert.equal((await call('model-training',{model:'normal',unavailableForTraining:false})).status,200);
 const restored=(await call('models',null,undefined,'GET')).value.models[0];assert.equal(restored.unavailableForTraining,false);assert.equal(restored.locked,true);
 assert.equal((await call('model-training',{model:'thunderlink-auto',unavailableForTraining:true})).status,200);assert.ok(training.has('thunderlink-auto'));
});
test('Auto lock rejects before quota, routing or model calls',async()=>{
 const {autoChat}=await import('../auto-chat.mjs');let result;
 await autoChat({db:{},lockedModels:async()=>new Set(['thunderlink-auto'])})({user:{id:'user'},input:{},send:(status,value)=>result={status,value}});
 assert.equal(result.status,403);assert.equal(result.value.code,'MODEL_TRAINING_UNAVAILABLE');
});
test('training state persists separately and audit is transactional',async()=>{
 const {operationsStore}=await import('../operations-store.mjs');const calls=[];
 const client={query:async(sql,args)=>{calls.push({sql,args});return {rows:[]};},release(){}};
 const db=await operationsStore({query:async sql=>({rows:sql.startsWith('SELECT model FROM model_training')?[{model:'normal'}]:[]}),connect:async()=>client});
 assert.deepEqual([...await db.trainingModels()],['normal']);await db.setModelTraining('normal',true,'owner');
 assert.equal(calls[0].sql,'BEGIN');assert.equal(calls.at(-1).sql,'COMMIT');assert.deepEqual(calls[1].args,['normal',true]);assert.deepEqual(calls[2].args,['owner','model.training.unavailable','normal']);
});
