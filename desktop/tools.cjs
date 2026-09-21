const fs = require('node:fs/promises');
const path = require('node:path');
const {execFile} = require('node:child_process');
async function resolve(root, name='.') {
  if(typeof name !== 'string' || name.includes(':') || name.includes('\0')) throw Error('Invalid relative path');
  root = await fs.realpath(root);
  const target = path.resolve(root,name);
  const inside = p => p === root || p.startsWith(root + path.sep);
  if(!inside(target)) throw Error('Path is outside the project');
  let p=target;
  while(true) { try { if(!inside(await fs.realpath(p))) throw Error('Link escapes project'); break; } catch(e) { if(e.code!=='ENOENT') throw e; p=path.dirname(p); } }
  if(name.split(/[\\/]/).some(s => s === '.git' || s === '.env' || s.startsWith('.env.'))) throw Error('Protected project metadata or secrets');
  return target;
}
async function execute(root,name,args,approve) {
 if(!root) throw Error('Choose a project first');
 const file = await resolve(root,args.path || '.');
 if(name==='list_files') return (await fs.readdir(file,{withFileTypes:true})).filter(x=>!['.git','node_modules','.env'].includes(x.name)).slice(0,300).map(x=>x.name+(x.isDirectory()?'/':'')).join('\n');
 if(name==='read_file') { if((await fs.stat(file)).size>200000) throw Error('File exceeds 200KB'); return await fs.readFile(file,'utf8'); }
 if(name==='write_file') {
   if(typeof args.content!=='string' || args.content.length>200000) throw Error('Invalid content');
   let before; try {before=await fs.readFile(file,'utf8');} catch(e){if(e.code!=='ENOENT')throw e;}
   if(!await approve({name,path:args.path,before:before??'(new file)',after:args.content})) return 'User declined edit';
   await fs.mkdir(path.dirname(file),{recursive:true}); await fs.writeFile(file,args.content); return 'File saved';
 }
 if(name==='run_command') {
   if(typeof args.command!=='string' || args.command.length>10000) throw Error('Invalid command');
   if(!await approve({name,command:args.command,notice:'Runs with your Windows account permissions. Commands are not sandboxed.'})) return 'User declined command';
   return await new Promise(resolve=>execFile(process.platform==='win32'?'powershell.exe':'/bin/sh',process.platform==='win32'?['-NoProfile','-NonInteractive','-Command',args.command]:['-c',args.command],{cwd:root,timeout:60000,maxBuffer:1000000,windowsHide:true},(error,stdout,stderr)=>resolve(JSON.stringify({code:error?.code??0,stdout,stderr}))));
 }
 throw Error('Unknown tool');
}
const definitions = [
 ['list_files','List entries in a project directory',{path:{type:'string'}},[]],
 ['read_file','Read a UTF-8 project file',{path:{type:'string'}},['path']],
 ['write_file','Create or replace a file after review',{path:{type:'string'},content:{type:'string'}},['path','content']],
 ['run_command','Run a shell command after approval',{command:{type:'string'}},['command']]
].map(([name,description,properties,required])=>({type:'function',function:{name,description,parameters:{type:'object',properties,required}}}));
module.exports={resolve,execute,definitions};
