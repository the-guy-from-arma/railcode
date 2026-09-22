'use strict';
const {git,gitStatus,relativeName,hash}=require('./workspace.cjs');
const {fileState}=require('./checkpoints.cjs');
async function repository(workspace){if(!(await gitStatus(workspace.root)).repository)throw Error('Open a Git repository root');}
async function blob(workspace,ref,name){relativeName(name);await workspace.resolve(name,{missing:true});try{const value=await git(workspace.root,['show',ref+':'+name]);if(value.includes('\0'))throw Error('Binary diff is not supported');return value;}catch(e){if(/does not exist|exists on disk, but not in|unknown revision|invalid object name|bad revision/.test(e.stderr||''))return '';throw e;}}
async function diffPair(workspace,name,staged=false){await repository(workspace);return {path:name,before:await blob(workspace,staged?'HEAD':'',name),after:staged?await blob(workspace,'',name):(await fileState(workspace,name))?.content||''};}
async function fingerprint(workspace){return hash(await git(workspace.root,['status','--porcelain=v1','-z','--untracked-files=all'])+await git(workspace.root,['diff','--no-ext-diff','--no-textconv'])+await git(workspace.root,['diff','--cached','--no-ext-diff','--no-textconv'])+await git(workspace.root,['rev-parse','HEAD']).catch(()=>''));}
class GitReview{
 constructor(){this.pending=new Map();}
 async plan(workspace,action,args={}){
  await repository(workspace);if(!['stage','unstage','commit','branch','switch'].includes(action))throw Error('Unsupported Git action');
  const status=await gitStatus(workspace.root);let file;
  if(['stage','unstage'].includes(action)){relativeName(args.path);await workspace.resolve(args.path,{missing:true});if(!status.files.some(f=>f.path===args.path))throw Error('Refresh changes before selecting a file');file=await fileState(workspace,args.path);}
  if(action==='commit'){if(typeof args.message!=='string'||!args.message.trim()||args.message.length>2000)throw Error('Enter a commit message');const staged=(await git(workspace.root,['diff','--cached','--name-only','-z'])).split('\0').filter(Boolean);if(!staged.length)throw Error('Stage files before committing');staged.forEach(relativeName);}
  if(['branch','switch'].includes(action)){if(typeof args.name!=='string'||args.name.startsWith('-')||args.name.length>150)throw Error('Invalid branch name');await git(workspace.root,['check-ref-format','--branch',args.name]);if(action==='switch'&&(await git(workspace.root,['status','--porcelain=v1','--untracked-files=all'])).trim())throw Error('Commit or preserve all changes before switching branches');}
  const id=require('node:crypto').randomUUID(),item={root:workspace.root,action,args:{...args},fingerprint:await fingerprint(workspace),fileHash:file?.hash,at:Date.now()};this.pending.clear();this.pending.set(id,item);return {id,action,args:item.args,summary:action==='commit'?(await git(workspace.root,['diff','--cached','--stat'])).slice(0,8000):action==='stage'?'Stage the exact file bytes without running Git filters.':action==='switch'?'Switch the clean working tree to '+args.name:action+' '+(args.path||args.name)};
 }
 async execute(workspace,id){const item=this.pending.get(id);this.pending.delete(id);if(!item||item.root!==workspace.root||Date.now()-item.at>120000)throw Error('Git approval expired');if(await fingerprint(workspace)!==item.fingerprint)throw Error('Git changed during approval; review again');const a=item.args,root=workspace.root;
  if(item.action==='stage'){const f=await fileState(workspace,a.path);if(f?.hash!==item.fileHash)throw Error('File changed during approval');if(!f)await git(root,['update-index','--force-remove','--',a.path]);else{const mode=(await git(root,['ls-files','--stage','--',a.path])).startsWith('100755')?'100755':'100644';const oid=(await git(root,['hash-object','-w','--no-filters','--',a.path])).trim();if((await workspace.read(a.path)).hash!==f.hash)throw Error('File changed during staging');await git(root,['update-index','--add','--cacheinfo',mode+','+oid+','+a.path]);}}
  if(item.action==='unstage'){const head=await git(root,['rev-parse','--verify','HEAD']).catch(()=>null);await git(root,head?['reset','-q','HEAD','--',a.path]:['update-index','--force-remove','--',a.path]);}
  if(item.action==='commit')await git(root,['-c','commit.gpgSign=false','commit','-m',a.message]);
  if(item.action==='branch')await git(root,['branch',a.name]);if(item.action==='switch')await git(root,['switch','--no-guess',a.name]);return gitStatus(root);
 }
}
async function history(workspace){await repository(workspace);return git(workspace.root,['log','-30','--date=short','--format=%H %ad %s']);}
async function commitInfo(workspace,sha){await repository(workspace);if(!/^[a-f0-9]{40,64}$/.test(sha))throw Error('Choose a commit from history');return git(workspace.root,['show','--no-ext-diff','--no-textconv','--format=fuller','--stat',sha]);}
module.exports={GitReview,diffPair,history,commitInfo};
