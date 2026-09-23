const {test}=require('node:test'),assert=require('node:assert/strict');
test('developer keys fail closed on role, scope, writes and unknown endpoints',async()=>{
 const {developerAccessRoute}=await import('../developer-access.mjs');let owner={id:'alice',role:'developer',key_id:'one',scopes:['tasks.read']},accessed;
 const route=developerAccessRoute({db:{accessKeyUser:async()=>owner,limit:async()=>true,agentList:async u=>{accessed=u.id;return[];}}});
 const call=async(path,method='GET')=>{let result;await route({req:{method,headers:{authorization:'Bearer token'}},url:new URL('https://test/api/developer/'+path),send:(status,data)=>result={status,data}});return result;};
 assert.equal((await call('tasks')).status,200);assert.equal(accessed,'alice');assert.equal((await call('library')).status,403);assert.equal((await call('tasks','POST')).status,403);assert.equal((await call('../admin/users')).status,403);owner={...owner,role:'member'};assert.equal((await call('tasks')).status,401);owner=null;assert.equal((await call('tasks')).status,401);
});
