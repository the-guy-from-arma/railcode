const {test}=require('node:test'),assert=require('node:assert/strict');
test('Railway password requires an allowlisted owner and preserves sessions on unchanged deployments',async()=>{
 const {adminStore}=await import('../admin-store.mjs');let writes=[],row={id:'owner',password_hash:'previous'};
 const c={query:async(sql,args)=>{if(sql.startsWith('SELECT id,password_hash'))return{rows:row?[row]:[]};writes.push(sql);return{rows:[],rowCount:1};},release(){}};
 const store=await adminStore({query:async()=>{},connect:async()=>c},{digest:v=>v,hashPassword:async p=>'hashed:'+p});
 const verify=async(p,h)=>h==='hashed:'+p,pass='test-only-password-123';
 await assert.rejects(store.configureAdminPassword('owner@local',pass,new Set(['someone-else']),verify),/must match/);assert.ok(!writes.some(s=>s.startsWith('UPDATE')));
 writes=[];assert.equal(await store.configureAdminPassword('owner@local',pass,new Set(['owner']),verify),true);assert.ok(writes.some(s=>s.startsWith('UPDATE users SET password_hash')));assert.ok(writes.some(s=>s.startsWith('DELETE FROM sessions')));assert.ok(writes.some(s=>s.startsWith('DELETE FROM password_resets')));
 writes=[];row.password_hash='hashed:'+pass;assert.equal(await store.configureAdminPassword('owner@local',pass,new Set(['owner']),verify),false);assert.ok(!writes.some(s=>s.startsWith('DELETE')||s.startsWith('UPDATE')));
});
