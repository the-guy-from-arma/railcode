'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {hash,gitStatus,relativeName}=require('./workspace.cjs');
function keyName(name){const value=relativeName(name).replaceAll('\\','/');return process.platform==='win32'?value.toLowerCase():value;}
const omitted=new Set(['node_modules','vendor','dist','build','.next','.venv','release']);
async function fileState(workspace,name){try{return await workspace.read(name);}catch(e){if(e.code==='ENOENT')return null;throw e;}}
async function snapshotFiles(workspace){
 const result=Object.create(null),queue=['.'];let bytes=0,count=0;
 while(queue.length){for(const e of await workspace.list(queue.shift())){if(++count>10000)throw Error('Checkpoint scan limit reached; narrow the project before running agent commands');if(e.directory){if(!omitted.has(e.name))queue.push(e.path);continue;}try{const f=await workspace.read(e.path);bytes+=Buffer.byteLength(f.content);if(Object.keys(result).length>=2000||bytes>16*1024*1024)throw Error('Checkpoint capacity exceeded');result[keyName(e.path)]=f;}catch(error){if(/Checkpoint/.test(error.message))throw error;if(!/Binary files|Only text files|Only valid UTF-8|hard-linked/.test(error.message))throw error;}}}
 return result;
}
class Checkpoints{
 constructor(folder){this.folder=folder;this.serial=Promise.resolve();}
 file(root){return path.join(this.folder,hash(root)+'.json');}
 async load(root){try{const data=JSON.parse(await fs.readFile(this.file(root),'utf8'));if(data.root!==root||!Array.isArray(data.tasks))throw Error('Invalid checkpoint data');return data;}catch(e){if(e.code==='ENOENT')return {root,tasks:[]};throw e;}}
 async save(data){await fs.mkdir(this.folder,{recursive:true});const file=this.file(data.root);const serialized=JSON.stringify(data);if(Buffer.byteLength(serialized)>64*1024*1024)throw Error('Checkpoint storage limit reached');await fs.writeFile(file+'.tmp',serialized,{mode:0o600});await fs.rename(file+'.tmp',file);}
 transaction(fn){const p=this.serial.then(fn);this.serial=p.catch(()=>{});return p;}
 async begin(workspace,id){return this.transaction(async()=>{const data=await this.load(workspace.root);if(data.tasks.some(t=>t.id===id))throw Error('Duplicate checkpoint task');if(data.tasks.length>=100)throw Error('Checkpoint history is full; archive this project before starting more write tasks');const baseline=await gitStatus(workspace.root);data.tasks.push({id,started:Date.now(),baseline,changes:{},operations:[]});await this.save(data);});}
 async around(workspace,id,paths,execute){return this.transaction(async()=>{
  const data=await this.load(workspace.root),task=data.tasks.find(t=>t.id===id);if(!task)throw Error('Checkpoint task not found');
  if(task.operations.some(o=>o.state==='pending'))throw Error('An unfinished checkpoint requires manual review before further writes');
  const before=paths===null?await snapshotFiles(workspace):Object.fromEntries(await Promise.all([...new Set(paths.map(keyName))].map(async name=>{relativeName(name);return [name,await fileState(workspace,name)];})));
  for(const [name,value]of Object.entries(before)){const prior=Object.hasOwn(task.changes,name)?task.changes[name]:null;if(prior&&!prior.reverted&&(prior.after?.hash??null)!==(value?.hash??null))throw Error('User changes appeared after the agent edited '+name+'. Review them before continuing.');}
  const op={id:crypto.randomUUID(),state:'pending',at:Date.now(),before,command:paths===null};task.operations.push(op);await this.save(data);
  let result,error;try{result=await execute();}catch(e){error=e;}
  try{
   const after=paths===null?await snapshotFiles(workspace):Object.fromEntries(await Promise.all(Object.keys(before).map(async name=>[name,await fileState(workspace,name)])));
   for(const name of new Set([...Object.keys(before),...Object.keys(after)])){const a=Object.hasOwn(before,name)?before[name]:null,b=Object.hasOwn(after,name)?after[name]:null;if((a?.hash??null)===(b?.hash??null))continue;const old=Object.hasOwn(task.changes,name)?task.changes[name]:null;Object.defineProperty(task.changes,name,{enumerable:true,writable:true,configurable:true,value:{before:old&&!old.reverted?old.before:a,after:b,reverted:false,preExisting:task.baseline.files?.some(f=>keyName(f.path)===name)||false}});}
   op.state='complete';delete op.before;await this.save(data);
  }catch(e){throw Error('Checkpoint finalization failed; inspect files before retrying: '+e.message);}
  if(error)throw error;return result;
 });}
 async list(workspace){const data=await this.load(workspace.root);return data.tasks.map(t=>({id:t.id,started:t.started,pending:t.operations.some(o=>o.state==='pending'),baseline:t.baseline,files:Object.entries(t.changes).map(([name,c])=>({path:name,preExisting:c.preExisting,reverted:c.reverted,kind:!c.before?'added':!c.after?'deleted':'modified'}))})).reverse();}
 async detail(workspace,id,name){name=keyName(name);const data=await this.load(workspace.root),task=data.tasks.find(t=>t.id===id),c=task&&Object.hasOwn(task.changes,name)?task.changes[name]:null;if(!c)throw Error('Checkpoint file not found');const current=await fileState(workspace,name);return {...c,path:name,task:id,conflict:(current?.hash??null)!==(c.after?.hash??null),pending:task.operations.some(o=>o.state==='pending')};}
 async revert(workspace,id,name){return this.transaction(async()=>{
  name=keyName(name);const data=await this.load(workspace.root),task=data.tasks.find(t=>t.id===id),c=task&&Object.hasOwn(task.changes,name)?task.changes[name]:null;if(!c||c.reverted)throw Error('No active checkpoint for this file');if(task.operations.some(o=>o.state==='pending'))throw Error('Incomplete checkpoint requires manual review');
  const current=await fileState(workspace,name);if((current?.hash??null)!==(c.after?.hash??null))throw Error('File changed after the agent task; revert refused to preserve your changes');
  if(c.before&&c.after)await workspace.save(name,c.before.content,c.after.hash);else if(c.before)await workspace.create(name,false,c.before.content);else await workspace.remove(name,c.after.hash);
  c.reverted=true;await this.save(data);return true;
 });}
}
module.exports={Checkpoints,snapshotFiles,fileState};
