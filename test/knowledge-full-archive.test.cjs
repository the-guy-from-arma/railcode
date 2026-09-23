const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');

test('publisher mirror is restricted to its Kiwix archive directory',async()=>{
 const {archiveURL}=await import('../knowledge/server.mjs');
 assert.equal(archiveURL('https://ftpmirror.your.org/pub/kiwix/zim/wikipedia/a.zim').hostname,'ftpmirror.your.org');
 for(const url of ['http://ftpmirror.your.org/pub/kiwix/zim/a.zim','https://ftpmirror.your.org/other/a.zim','https://ftpmirror.your.org/pub/kiwix/zim/../../a.zim','https://ftpmirror.your.org.evil.example/pub/kiwix/zim/a.zim'])assert.throws(()=>archiveURL(url));
});

test('ZIM registration renames the verified staging file without retaining another archive',async()=>{
 const {knowledgeStore}=await import('../knowledge/server.mjs');
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'tl-zim-register-'));
 let staged;
 try{
  const store=await knowledgeStore(dir,{budget:128*1024**2,download:async(_url,file)=>{await fs.writeFile(file,'registration fixture');staged=await fs.stat(file);return {bytes:20};},run:async()=>({articles:1})});
  await store.start({url:'https://ftpmirror.your.org/pub/kiwix/zim/test.zim',title:'Registration test',kind:'wikipedia',articleBase:'https://en.wikipedia.org/wiki/',license:'Test fixture',snapshotDate:'2026-06-01',sha256:'0'.repeat(64),maxBytes:1024});
  await store.wait();const source=store.list()[0];assert.equal(source.status,'ready');
  const files=await fs.readdir(dir);assert.equal(files.filter(f=>f.endsWith('.zim')).length,1);assert.ok(!files.some(f=>f.startsWith('stage-')));
  assert.equal((await fs.stat(path.join(dir,source.file))).ino,staged.ino);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

