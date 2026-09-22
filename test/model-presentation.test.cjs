const {test}=require('node:test'),assert=require('node:assert/strict');
test('release state overrides availability, supports explicit release, and preserves version labels',async()=>{
 const {presentation,comingSoonModels,validVersion}=await import('../model-presentation.mjs');
 const models=[{name:'law-saul::model',label:'Sinkhole (Thunder Law)'},{name:'normal',label:'Firestorm (Coding)'},{name:'planned::grok-1',label:'Cataclysm (Advanced reasoning)',comingSoon:true}];
 assert.deepEqual(presentation(models[0]),{version:'1.0',comingSoon:true,label:'Sinkhole 1.0 (Thunder Law)'});
 const settings=new Map([['normal',{comingSoon:true,version:'0.5'}],['law-saul::model',{comingSoon:false,version:'1.1'}]]);
 assert.deepEqual([...comingSoonModels(models,settings)],['normal','planned::grok-1']);
 assert.equal(presentation(models[1],settings).label,'Firestorm 0.5 (Coding)');
 for(const value of ['1','0.5','1.2.3'])assert.equal(validVersion(value),true);
 for(const value of ['',1,'v1','1<script>','1.2.3.4'])assert.equal(validVersion(value),false);
});
test('only owners can persist release settings; validation and task cancellation enforced',async()=>{
 process.env.ADMIN_USER_IDS='11111111-1111-4111-8111-111111111111';
 const {adminRoute}=await import('../admin-api.mjs');const {presentation}=await import('../model-presentation.mjs');const settings=new Map();let cancelled=[];
 const approved=[{name:'law-saul::m',label:'Sinkhole (Thunder Law)'}];
 const db={lockedModels:async()=>new Set(),modelPresentation:async()=>settings,saveModelPresentation:async(name,comingSoon,version)=>settings.set(name,{comingSoon,version})};
 async function call(body,user={id:process.env.ADMIN_USER_IDS},method='POST'){let result;await adminRoute({req:{method},url:new URL('https://test/api/admin/'+(method==='GET'?'models':'model-presentation')),send:(status,value)=>result={status,value},json:async()=>body,db,user,approved,cancel:value=>cancelled.push(value)});return result;}
 const input={model:approved[0].name,comingSoon:true,version:'0.5'};
 assert.equal((await call(input,{id:'other',role:'developer'})).status,403);
 assert.equal((await call({...input,comingSoon:'yes'})).status,400);
 assert.equal((await call({...input,version:'bad'})).status,400);
 assert.equal((await call({...input,model:'unknown'})).status,400);
 assert.equal((await call(input)).status,200);assert.deepEqual(cancelled,[{model:input.model}]);
 const saved=(await call(null,undefined,'GET')).value.models[0];assert.equal(saved.comingSoon,true);assert.equal(saved.label,'Sinkhole 0.5 (Thunder Law)');
 assert.equal((await call({...input,comingSoon:false})).status,200);assert.equal(presentation(approved[0],settings).comingSoon,false);
});
