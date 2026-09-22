const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {Workspace}=require('../desktop/code/workspace.cjs');
const {projectTools,applyUnified,runCommand}=require('../desktop/code/code-tools.cjs');
const {Approvals,codingTask,inferStep}=require('../desktop/code/coding-task.cjs');
async function fixture(t){const root=await fs.mkdtemp(path.join(os.tmpdir(),'thunder-code-agent-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));const workspace=await Workspace.open(root);await workspace.create('sample.txt',false,'first\nsecond\n');return {root,workspace,signal:new AbortController().signal};}
test('Ask, Plan and Review expose only validated read tools and omit credentials',async t=>{
 const {root,workspace,signal}=await fixture(t);await fs.writeFile(path.join(root,'config.js'),'const api_key = "sample-sensitive-test-value";');
 for(const mode of ['ask','plan','review']){const tools=await projectTools({workspace,mode,signal,approve:()=>assert.fail('read-only approval')});assert.equal(tools.some(t=>t.write),false);const read=tools.find(t=>t.name==='read_file');assert.match((await read.call({path:'sample.txt'})).content,/first/);assert.equal((await read.call({path:'../outside'})).isError,true);assert.equal((await read.call({path:'config.js'})).isError,true);await assert.rejects(read.call({path:'sample.txt',command:'bad'}),/argument fields/);}
});
test('Code writes require approval and recheck the file after approval',async t=>{
 const {workspace,signal}=await fixture(t);let count=0,decline=false,conflict=false;
 const tools=await projectTools({workspace,mode:'code',signal,approve:async()=>{count++;if(decline)throw Error('Declined');if(conflict){const f=await workspace.read('sample.txt');await workspace.save('sample.txt','user edit\n',f.hash);}}});const call=(name,args)=>tools.find(t=>t.name===name).call(args);
 const first=await workspace.read('sample.txt');decline=true;assert.equal((await call('edit_file',{path:'sample.txt',expected_hash:first.hash,old_text:'first',new_text:'changed'})).isError,true);assert.equal((await workspace.read('sample.txt')).content,first.content);
 decline=false;conflict=true;assert.equal((await call('edit_file',{path:'sample.txt',expected_hash:first.hash,old_text:'first',new_text:'changed'})).isError,true);assert.equal((await workspace.read('sample.txt')).content,'user edit\n');conflict=false;
 await call('create_file',{path:'created.txt',content:'one\ntwo\n'});let f=await workspace.read('created.txt');const patch=await call('apply_patch',{path:'created.txt',expected_hash:f.hash,patch:'@@ -1,2 +1,2 @@\n one\n-two\n+three\n'});assert.equal(patch.isError,undefined);assert.equal((await workspace.read('created.txt')).content,'one\nthree\n');
 f=await workspace.read('created.txt');await call('rename_file',{path:'created.txt',to:'renamed.txt',expected_hash:f.hash});await call('delete_file',{path:'renamed.txt',expected_hash:f.hash});await assert.rejects(workspace.read('renamed.txt'));assert.equal(count,6);
});
test('Unsaved editor drafts cannot be overwritten and patch context cannot drift',async t=>{
 const {workspace,signal}=await fixture(t),f=await workspace.read('sample.txt');let approvals=0;
 const tools=await projectTools({workspace,mode:'code',signal,dirty:()=>true,approve:async()=>approvals++});assert.equal((await tools.find(t=>t.name==='edit_file').call({path:'sample.txt',expected_hash:f.hash,old_text:'first',new_text:'changed'})).isError,true);assert.equal(approvals,0);
 assert.throws(()=>applyUnified('first\n','@@ -1 +1 @@\n-wrong\n+changed\n'),/context/);assert.equal(applyUnified('one\r\ntwo\r\n','@@ -1,2 +1,2 @@\n one\n-two\n+three\n'),'one\r\nthree\r\n');
});
test('Approvals are single-use and cancellation rejects pending work',async()=>{
 const events=[],a=new Approvals(e=>events.push(e)),c=new AbortController();const first=a.request({action:'Edit'},c.signal);a.decide(events[0].id,true);await first;assert.throws(()=>a.decide(events[0].id,true),/no longer/);
 const next=a.request({action:'Command'},c.signal);c.abort();await assert.rejects(next,/stopped/);assert.equal(a.pending.size,0);
});
test('Invalid generated tool arguments get one bounded correction without executing tools',async()=>{
 const signal=new AbortController().signal,input={mode:'plan',model:'test',messages:[{role:'user',content:'Plan a fix'}]},events=[];let calls=0;
 const result=await inferStep({request:async(route,body)=>{calls++;if(calls===1)throw Error('Invalid tool argument fields');assert.equal(body.messages.at(-1).role,'user');assert.match(body.messages.at(-1).content,/mode is plan/);return {message:{role:'assistant',content:'A read-only plan'}};}},input,signal,async e=>events.push(e));
 assert.equal(calls,2);assert.equal(input.messages.length,1);assert.equal(result.message.content,'A read-only plan');assert.equal(events.length,1);
 calls=0;await assert.rejects(inferStep({request:async()=>{calls++;throw Error('Invalid tool argument fields');}},input,signal,async()=>{}),/Invalid/);assert.equal(calls,2);
 calls=0;await assert.rejects(inferStep({request:async()=>{calls++;throw Error('Account access changed');}},input,signal,async()=>{}),/Account/);assert.equal(calls,1);
});
test('Commands recheck drafts after approval and refresh the workspace after execution',async t=>{
 const {workspace,signal}=await fixture(t);let dirty=false,changes=0;
 let tools=await projectTools({workspace,mode:'code',signal,dirty:()=>dirty,approve:async()=>{dirty=true;},onChange:async()=>changes++});
 const rejected=await tools.find(t=>t.name==='run_command').call({command:'exit 0'});assert.equal(rejected.isError,true);assert.match(rejected.error,/draft changed/);assert.equal(changes,0);
 dirty=false;tools=await projectTools({workspace,mode:'code',signal,approve:async()=>{},onChange:async p=>{assert.equal(p,'.');changes++;}});
 const result=await tools.find(t=>t.name==='run_command').call({command:'exit 0'});assert.equal(result.exitCode,0);assert.equal(changes,1);
});
test('Real validation commands return exit status, bounded output, timeout and cancellation',async t=>{
 const {workspace,signal}=await fixture(t),win=process.platform==='win32';
 const result=await runCommand(workspace,win?"[Console]::WriteLine('VALIDATION_OK'); exit 7":"printf VALIDATION_OK; exit 7",10,signal);assert.equal(result.exitCode,7);assert.match(result.stdout,/VALIDATION_OK/);assert.equal(result.isError,true);
 const started=Date.now(),timeout=await runCommand(workspace,win?'Start-Sleep -Seconds 20':'sleep 20',1,signal);assert.equal(timeout.reason,'timeout');assert.ok(Date.now()-started<6000,'timeout must terminate promptly');
 const c=new AbortController(),cancelledAt=Date.now(),pending=runCommand(workspace,win?'Start-Sleep -Seconds 20':'sleep 20',20,c.signal);setTimeout(()=>c.abort(),300);assert.equal((await pending).reason,'cancelled');assert.ok(Date.now()-cancelledAt<6000,'cancellation must terminate promptly');
});
test('Desktop task uses the shared loop to inspect, approve, edit and finish with persisted progress',async t=>{
 const {workspace,signal}=await fixture(t),states=[],events=[];let step=0,approvalCount=0;
 const account={me:async()=>({id:'test'}),request:async(route,{messages})=>{assert.equal(route,'/api/code/infer');step++;if(step===1)return {message:{role:'assistant',content:'',tool_calls:[{function:{name:'read_file',arguments:{path:'sample.txt'}}}]}};if(step===2){const f=JSON.parse(messages.at(-1).content);return {message:{role:'assistant',content:'',tool_calls:[{function:{name:'edit_file',arguments:{path:'sample.txt',expected_hash:f.hash,old_text:'first',new_text:'updated'}}}]}};}assert.equal(JSON.parse(messages.at(-1).content).isError,undefined);return {message:{role:'assistant',content:'Updated sample.txt; validation was not run.'}};}};
 const checkpoints=new (require('../desktop/code/checkpoints.cjs').Checkpoints)(path.join(workspace.root,'checkpoint-test'));
 const task=await codingTask({workspace,checkpoints,projectContext:async()=> 'Project convention: preserve the second line.',mode:'code',model:'thunderlink-auto',prompt:'Update the first line',signal,account,approvals:{request:async detail=>{approvalCount++;assert.equal(detail.before,'first\nsecond\n');assert.equal(detail.after,'updated\nsecond\n');}},emit:e=>events.push(e.type),dirty:()=>false,onTask:async t=>states.push(t.state)});
 assert.equal(task.state,'completed');assert.equal(approvalCount,1);assert.equal((await workspace.read('sample.txt')).content,'updated\nsecond\n');assert.ok(states.includes('waiting_for_approval'));assert.ok(events.includes('workspace-changed'));assert.ok(task.events.some(e=>e.kind==='tool_complete'));assert.equal((await checkpoints.list(workspace))[0].files[0].path,'sample.txt');await checkpoints.revert(workspace,task.id,'sample.txt');assert.equal((await workspace.read('sample.txt')).content,'first\nsecond\n');
});
