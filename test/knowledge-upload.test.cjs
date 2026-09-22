const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),{Readable}=require('node:stream'),{createHash}=require('node:crypto');
test('prepared uploads enforce size, ordered bounded chunks, checksum, and exclusive reservations',async()=>{
 const {preparedUploads}=await import('../knowledge/prepared-upload.mjs');const root=await fs.mkdtemp(path.join(os.tmpdir(),'tl-upload-'));let registered=0;const content=Buffer.from('archive bytes');const metadata={bytes:content.length,sha256:createHash('sha256').update(content).digest('hex')};const upload=preparedUploads(root,{disk:async()=>({used:0,budget:1024**3,free:1024**3,busy:false}),verify:async file=>{assert.deepEqual(await fs.readFile(file),content);return{articles:1};},register:async(_file,_metadata,info)=>{registered++;return info;}});
 try{const attempts=await Promise.allSettled([upload.start(metadata),upload.start(metadata)]);assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);const id=attempts.find(x=>x.status==='fulfilled').value.id;
 await assert.rejects(upload.chunk(id,1,Readable.from([content])),/offset/);assert.equal(upload.status(id).offset,0);
 await assert.rejects(upload.chunk(id,0,Readable.from([Buffer.alloc(content.length+1)])),/reserved/);assert.equal(upload.status(id).offset,0);
 await upload.chunk(id,0,Readable.from([content.subarray(0,4)]));await assert.rejects(upload.finish(id),/incomplete/);await upload.chunk(id,4,Readable.from([content.subarray(4)]));assert.equal((await upload.finish(id)).articles,1);assert.equal(registered,1);assert.equal(upload.busy,false);
 const bad=await upload.start({...metadata,sha256:'0'.repeat(64)});await upload.chunk(bad.id,0,Readable.from([content]));await assert.rejects(upload.finish(bad.id),/checksum/);assert.equal(registered,1);await upload.cancel(bad.id);assert.equal(upload.busy,false);
 await assert.rejects(upload.start({...metadata,bytes:1024**3}),/headroom/);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
