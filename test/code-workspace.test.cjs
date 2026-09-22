const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {Workspace,relativeName,git,gitStatus,gitDiff}=require('../desktop/code/workspace.cjs');
const {StateStore}=require('../desktop/code/state.cjs');
async function fixture(t){const root=await fs.mkdtemp(path.join(os.tmpdir(),'thunder-code-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));return {root,w:await Workspace.open(root)};}
test('Code workspace rejects traversal, Windows aliases, secrets and junctions',async t=>{
 const {root,w}=await fixture(t);for(const name of ['../outside','a/../../secret','C:\\secret','file:stream','CON.txt','dir/NUL','.git/config','.env.local','.ssh/id_rsa','a/credentials.json','file.','file ','a\0b'])assert.throws(()=>relativeName(name),undefined,name);
 const other=await fs.mkdtemp(path.join(os.tmpdir(),'thunder-outside-'));t.after(()=>fs.rm(other,{recursive:true,force:true}));await fs.writeFile(path.join(other,'outside.txt'),'outside');await fs.symlink(other,path.join(root,'escape'),process.platform==='win32'?'junction':'dir');await assert.rejects(w.read('escape/outside.txt'),/Links/);await assert.rejects(w.create('escape/new.txt'),/Links/);assert.equal((await w.list()).some(x=>x.name==='escape'),false);
});
test('Code file lifecycle protects concurrent edits, hard links, nonempty folders and binary data',async t=>{
 const {root,w}=await fixture(t);await w.create('src',true);await w.create('src/demo.js');const first=await w.read('src/demo.js');const saved=await w.save('src/demo.js','const value = 42;\n',first.hash);assert.match(saved.content,/42/);
 await fs.writeFile(path.join(root,'src/demo.js'),'user changed this');await assert.rejects(w.save('src/demo.js','overwrite',saved.hash),/changed on disk/);assert.equal((await w.read('src/demo.js')).content,'user changed this');
 await w.rename('src/demo.js','src/renamed.js');assert.equal((await w.search('renamed')).length,1);assert.equal((await w.search('changed',true))[0].line,1);await assert.rejects(w.remove('src'),/ENOTEMPTY/);
 const current=await w.read('src/renamed.js');await fs.link(path.join(root,'src/renamed.js'),path.join(root,'hard.js'));await assert.rejects(w.save('src/renamed.js','bad',current.hash),/hard-linked/);await fs.unlink(path.join(root,'hard.js'));await w.remove('src/renamed.js',current.hash);await w.remove('src');
 await fs.writeFile(path.join(root,'binary'),Buffer.from([0,1]));await assert.rejects(w.read('binary'),/Binary/);
});
test('Code Git status and diffs inspect actual tracked and untracked changes',async t=>{
 const {root,w}=await fixture(t);await git(root,['init']);await git(root,['config','user.name','ThunderLink Test']);await git(root,['config','user.email','test@example.invalid']);await fs.writeFile(path.join(root,'file.txt'),'before\n');await git(root,['add','--','file.txt']);await git(root,['commit','-m','fixture']);await fs.writeFile(path.join(root,'file.txt'),'after\n');await fs.writeFile(path.join(root,'new.txt'),'new');const status=await gitStatus(root);assert.equal(status.repository,true);assert.equal(status.files.length,2);assert.match(await gitDiff(w,'file.txt'),/\+after/);assert.match(await gitDiff(w,'file.txt'),/-before/);await assert.rejects(gitDiff(w,'../outside'));
});
test('Code state atomically restores projects, tabs, drafts, conversations and settings',async t=>{
 const {root}=await fixture(t),state=new StateStore(path.join(root,'data'));await state.load();await state.open(root);state.project(root).tabs=[{path:'test.js',content:'unsaved draft',saved:'before',hash:'abc'}];state.project(root).conversations=[{id:'one',messages:[{role:'user',content:'Explain project'}]}];state.state.settings.fontSize=17;await state.save();const reopened=new StateStore(path.join(root,'data'));await reopened.load();assert.equal(reopened.state.lastProject,root);assert.equal(reopened.project(root).tabs[0].content,'unsaved draft');assert.equal(reopened.project(root).conversations[0].messages.length,1);assert.equal(reopened.state.settings.fontSize,17);
 await reopened.save();await fs.writeFile(reopened.file,'broken');const recovered=new StateStore(path.join(root,'data'));await recovered.load();assert.equal(recovered.project(root).tabs[0].content,'unsaved draft');
});

