const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),{Readable,Writable}=require('node:stream'),{createHash}=require('node:crypto');
const {updateStatus}=require('../desktop/code/updates.cjs');
test('Developer releases publish atomically, reject corrupt and old versions, and enforce download roles',async t=>{
 const {codeReleases,canDownloadCode}=await import('../code-releases.mjs');const directory=await fs.mkdtemp(path.join(os.tmpdir(),'code-release-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));const service=codeReleases(directory);
 assert.equal(canDownloadCode(null),false);assert.equal(canDownloadCode({role:'member'}),false);assert.equal(canDownloadCode({role:'developer'}),true);assert.equal(canDownloadCode({role:'dev'}),true);assert.equal(canDownloadCode({isAdmin:true}),true);
 const bytes=Buffer.alloc(2048);bytes.write('MZ');const sha=createHash('sha256').update(bytes).digest('hex');
 const request=(version,hash=sha)=>Object.assign(Readable.from([bytes]),{headers:{'x-code-version':version,'x-content-sha256':hash}});
 await assert.rejects(service.publish(request('0.4.1','0'.repeat(64))),/checksum/);assert.equal(await service.latest(),null);
 const release=await service.publish(request('0.4.1'));assert.equal(release.sha256,sha);await assert.rejects(service.publish(request('0.4.1')),/higher version/);await assert.rejects(service.publish(request('../bad')),/Valid version/);
 let status;const send=(code,value)=>{status=code;return value;};await service.route({req:{method:'GET'},url:new URL('https://example/api/code-release/download'),user:{role:'member'},send});assert.equal(status,403);
 await service.route({req:{method:'PUT'},url:new URL('https://example/api/admin/code-release'),internal:false,send});assert.equal(status,403);
 let body=[];const res=new Writable({write(chunk,_,done){body.push(chunk);done();}});res.writeHead=(code,headers)=>{status=code;assert.equal(headers['Cache-Control'],'private, no-store');};await service.route({req:{method:'GET'},res,url:new URL('https://example/api/code-release/download'),user:{role:'dev'},send});assert.equal(status,200);assert.deepEqual(Buffer.concat(body),bytes);
 await service.publish(request('0.4.2'));await service.route({req:{method:'GET'},url:new URL('https://example/api/code-release/download?version=0.4.1'),user:{role:'dev'},send});assert.equal(status,409);
});
test('Desktop update policy uses numeric versions and validates minimum supported release',()=>{
 const data={available:true,canDownload:true,release:{version:'0.4.10',minimumVersion:'0.4.2',sha256:'a'.repeat(64),size:2048}};
 assert.equal(updateStatus('0.4.1',data).required,true);assert.equal(updateStatus('0.4.9',data).required,false);assert.equal(updateStatus('0.4.9',data).available,true);assert.equal(updateStatus('0.5.0',data).available,false);
 assert.throws(()=>updateStatus('0.4.1',{...data,release:{...data.release,minimumVersion:'1.0.0'}}),/Invalid/);assert.equal(updateStatus('0.4.1',{available:false}).available,false);
});
