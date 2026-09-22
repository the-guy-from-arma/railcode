const {test}=require('node:test'),assert=require('node:assert/strict');
test('admin authorization, protected owners, validation, and model locks',async()=>{
 process.env.ADMIN_USER_IDS='11111111-1111-4111-8111-111111111111';process.env.ADMIN_LOGIN_EMAIL='thunderlink@local';process.env.LOCKED_MODELS='forced';
 const {adminRoute,publicUser}=await import('../admin-api.mjs');const owner={id:process.env.ADMIN_USER_IDS,email:'thunderlink@local'},regular={id:'22222222-2222-4222-8222-222222222222',email:'test@example.invalid'};
 let calls=[],cancelled;const db={adminUsers:async()=>[owner,regular],lockedModels:async()=>new Set(['normal']),modelLock:async(...v)=>calls.push(v),adminCreate:async email=>({email}),adminReset:async()=>({token:'a'.repeat(64),expiresInMinutes:30}),adminSuspend:async(...v)=>calls.push(v)};
 async function invoke(route,{user=owner,internal=false,body={},method='POST'}={}){let result;await adminRoute({req:{method},url:new URL('https://test/api/admin/'+route),send:(status,value)=>result={status,value},json:async()=>body,db,user,internal,approved:[{name:'normal',label:'Thunder (Assistance)'},{name:'forced',label:'Hurricane (Coding)'}],cancel:f=>cancelled=f});return result;}
 assert.equal((await invoke('accounts',{user:regular,method:'GET'})).status,403);assert.equal((await invoke('models',{user:null,method:'GET'})).status,403);assert.equal((await invoke('accounts',{body:{email:'x@example.invalid'}})).status,403);
 assert.equal((await invoke('accounts',{internal:true,body:{email:''}})).status,400);assert.equal((await invoke('accounts',{internal:true,body:{email:'thunderlink@local'}})).status,201);
 for(const action of ['suspension','email'])assert.equal((await invoke('accounts/'+owner.id+'/'+action)).status,409);assert.equal((await invoke('accounts/'+owner.id,{method:'DELETE'})).status,409);
 assert.equal((await invoke('models',{body:{model:'forced',locked:false}})).status,409);assert.equal((await invoke('models',{body:{model:'unapproved',locked:true}})).status,400);assert.equal(calls.length,0);
 assert.equal((await invoke('models',{body:{model:'normal',locked:true}})).status,200);assert.deepEqual(cancelled,{model:'normal'});assert.equal(calls.length,1);
 const models=(await invoke('models',{method:'GET'})).value.models;assert.equal(models[0].locked,true);assert.equal(models[1].environmentLocked,true);
 assert.equal((await invoke('accounts/'+regular.id+'/email',{body:{email:'thunderlink@local'}})).status,400);
 const reset=await invoke('accounts/'+owner.id+'/reset');assert.equal(reset.status,200);assert.match(reset.value.resetUrl,/^https:\/\/ai.thunderlink.online\/#reset=[a-f0-9]{64}$/);
 // Download eligibility and role labels must never grant owner administration.
 for(const role of ['dev','developer','admin','administrator']){
  const account={...regular,role,isAdmin:true};
  assert.equal(publicUser(account).isAdmin,false);
  for(const route of ['accounts','roles','overview','logs','conversations'])assert.equal((await invoke(route,{user:account,method:'GET'})).status,403);
  assert.equal((await invoke('models',{user:account,body:{model:'normal',locked:false}})).status,403);
 }
 assert.equal(publicUser({...owner,password_hash:'secret',auth_version:12}).password_hash,undefined);assert.equal(publicUser(owner).isAdmin,true);assert.equal(publicUser(regular).isAdmin,false);
});
