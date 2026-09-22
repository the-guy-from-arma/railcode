'use strict';
const path=require('node:path'),{spawn}=require('node:child_process');
const {StringDecoder}=require('node:string_decoder');
const {gitStatus,gitDiff}=require('./workspace.cjs');
function redact(value){
 let text=String(value);for(const [name,secret]of Object.entries(process.env))if(/TOKEN|PASSWORD|SECRET|API_KEY|ACCESS_KEY|DATABASE_URL/i.test(name)&&secret?.length>=8)text=text.split(secret).join('[redacted]');
 return text.replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?-----END [^-]*PRIVATE KEY-----/g,'[private key omitted]').replace(/Bearer\s+[\w.\-]+/gi,'Bearer [redacted]').replace(/(?:postgres(?:ql)?|mongodb(?:\+srv)?):\/\/[^\s"']+/gi,'[database credential omitted]').replace(/((?:password|token|secret|api[_-]?key)\s*[=:]\s*["'])[^"'\r\n]{8,}(["'])/gi,'$1[redacted]$2').replace(/\b(?:sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[A-Z0-9]{16})\b/g,'[credential omitted]');
}
function publicFile(file){if(redact(file.content)!==file.content)throw Error('This file appears to contain credentials and cannot be sent to the model');return file;}
function bounded(value,max=6000){const text=redact(value);return text.length>max?text.slice(0,max)+'\n[Truncated; narrow the request or use read_file_range]':text;}
function applyUnified(content,patch){
 if(patch.includes('\\ No newline'))throw Error('Use edit_file for patches changing the final newline');
 const crlf=content.includes('\r\n'),newline=content.endsWith('\n'),source=content.replaceAll('\r\n','\n').split('\n');if(newline)source.pop();
 const lines=patch.replaceAll('\r\n','\n').split('\n');if(lines.at(-1)==='')lines.pop();
 if(lines[0]?.startsWith('--- ')){if(!lines[1]?.startsWith('+++ '))throw Error('Invalid patch headers');lines.splice(0,2);}
 const result=[];let cursor=0,i=0,hunks=0;
 while(i<lines.length){const header=lines[i++].match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(?:.*)$/);if(!header)throw Error('Use a single-file unified patch with context hunks');
  const oldCount=Number(header[2]??1),newCount=Number(header[4]??1),start=Number(header[1])-(oldCount?1:0);if(start<cursor||start>source.length)throw Error('Patch range is invalid');result.push(...source.slice(cursor,start));cursor=start;let removed=0,added=0;
  if(Number(header[3])-(newCount?1:0)!==result.length)throw Error('Patch new-file range is invalid');
  while(i<lines.length&&!lines[i].startsWith('@@ ')){const line=lines[i++],kind=line[0],value=line.slice(1);if(![' ','-','+'].includes(kind))throw Error('Invalid patch line');if(kind!=='+' ){if(source[cursor]!==value)throw Error('Patch context does not match the file');cursor++;removed++;}if(kind!=='-'){result.push(value);added++;}}
  if(removed!==oldCount||added!==newCount)throw Error('Patch line counts do not match');hunks++;
 }
 if(!hunks)throw Error('Patch has no hunks');result.push(...source.slice(cursor));return result.join(crlf?'\r\n':'\n')+(newline?(crlf?'\r\n':'\n'):'');
}
async function runCommand(workspace,command,timeoutSeconds,signal){
 signal.throwIfAborted();await workspace.resolve('.');
 const windows=process.platform==='win32',systemRoot=process.env.SystemRoot||'C:\\Windows';
 const executable=windows?path.join(systemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'):'/bin/bash';
 const env={...process.env};for(const key of Object.keys(env))if(/TOKEN|SECRET|PASSWORD|API_KEY|ACCESS_KEY|DATABASE_URL|SSH_AUTH_SOCK|ELECTRON_RUN_AS_NODE/i.test(key))delete env[key];
 if(windows)env.PSModulePath=path.join(systemRoot,'System32/WindowsPowerShell/v1.0/Modules');
 return new Promise((resolve,reject)=>{
  let stdout='',stderr='',size=0,reason=null,settled=false,killing=false,killDeadline,terminationWarning;
  const decoders={stdout:new StringDecoder('utf8'),stderr:new StringDecoder('utf8')};
  const child=spawn(executable,windows?['-NoLogo','-NoProfile','-NonInteractive','-Command',command]:['--noprofile','--norc','-c',command],{cwd:workspace.root,env,windowsHide:true,detached:!windows,stdio:['ignore','pipe','pipe']});
  const fallbackKill=()=>{terminationWarning='The shell was stopped, but descendant-process termination could not be confirmed. Inspect running processes before retrying.';child.kill();};
  const kill=why=>{if(killing||settled)return;killing=true;reason=why;killDeadline=setTimeout(()=>{child.kill();child.stdout.destroy();child.stderr.destroy();cleanup();reject(Error('Command shutdown could not be confirmed; inspect running processes before retrying'));},5000);if(windows&&child.pid){const killer=spawn(path.join(systemRoot,'System32/taskkill.exe'),['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});killer.on('error',fallbackKill);killer.on('exit',code=>{if(code!==0)fallbackKill();});}else if(child.pid){try{process.kill(-child.pid,'SIGKILL');}catch{terminationWarning='Process-group termination could not be confirmed.';child.kill('SIGKILL');}}};
  const collect=stream=>chunk=>{size+=chunk.length;if(size>128*1024){kill('output_limit');return;}const text=decoders[stream].write(chunk);if(stream==='stdout')stdout+=text;else stderr+=text;};
  child.stdout.on('data',collect('stdout'));child.stderr.on('data',collect('stderr'));
  const abort=()=>kill('cancelled'),timer=setTimeout(()=>kill('timeout'),timeoutSeconds*1000);signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();
  const cleanup=()=>{settled=true;clearTimeout(timer);clearTimeout(killDeadline);signal.removeEventListener('abort',abort);};
  child.on('error',e=>{cleanup();reject(e);});child.on('close',(exitCode,exitSignal)=>{cleanup();stdout+=decoders.stdout.end();stderr+=decoders.stderr.end();resolve({exitCode,signal:exitSignal,reason,stdout:bounded(stdout),stderr:bounded(stderr),...(terminationWarning?{terminationWarning}:{}),isError:exitCode!==0||!!reason});});
 });
}
async function projectTools({workspace,mode,signal,approve,dirty=()=>false,checkpoint,onChange=async()=>{}}){
 const {toolsForMode,validateCodeArgs}=await import('./shared/code-protocol.mjs');
 const checked=async name=>publicFile(await workspace.read(name));
 const mutation=async(args,action,detail,execute)=>{
  if((detail.before?.length||0)+(detail.after?.length||0)>64000)throw Error('This change is too large for one review. Make a smaller edit.');
  signal.throwIfAborted();if(dirty(args.path)||args.to&&dirty(args.to))throw Error('Save or close the unsaved editor draft before an agent changes this file');
  await approve({action,path:args.path,...detail});signal.throwIfAborted();
  if(dirty(args.path)||args.to&&dirty(args.to))throw Error('An editor draft changed while approval was pending');
  const result=await (checkpoint?checkpoint([args.path,...(args.to?[args.to]:[])],execute):execute());await onChange(args.path);return result;
 };
 const handlers={
  list_directory:a=>workspace.list(a.path||'.'),
  async inspect_tree(a){const entries=[],queue=[{path:a.path||'.',depth:0}];while(queue.length&&entries.length<150){signal.throwIfAborted();const dir=queue.shift();for(const e of await workspace.list(dir.path)){entries.push(e);if(entries.length>=150)break;if(e.directory&&dir.depth<(a.depth||2)-1&&!['node_modules','vendor','dist','build','.venv','release'].includes(e.name))queue.push({path:e.path,depth:dir.depth+1});}}return {entries,truncated:entries.length>=150};},
  async read_file(a){const f=await checked(a.path);return {...f,content:bounded(f.content),truncated:f.content.length>6000};},
  async read_file_range(a){const f=await checked(a.path),lines=f.content.split('\n');return {path:a.path,hash:f.hash,totalLines:lines.length,start:a.start,content:bounded(lines.slice(a.start-1,a.end).map((line,i)=>(a.start+i)+': '+line).join('\n'))};},
  search_files:a=>workspace.search(a.query),search_text:async a=>(await workspace.search(a.query,true)).map(r=>({...r,preview:bounded(r.preview,240)})),
  git_status:()=>gitStatus(workspace.root),git_diff:async a=>({diff:bounded(await gitDiff(workspace,a.path,a.staged))}),
  async create_file(a){await workspace.resolve(a.path,{missing:true});if(redact(a.content)!==a.content)throw Error('Do not write credentials through a model task');return mutation(a,'Create file',{after:a.content},async()=>{await workspace.create(a.path,false,a.content);const f=await workspace.read(a.path);return {path:f.path,hash:f.hash};});},
  async edit_file(a){const f=await checked(a.path);if(f.hash!==a.expected_hash)throw Error('File changed; read it again');if(!a.old_text||f.content.split(a.old_text).length!==2)throw Error('old_text must match exactly once');const after=f.content.replace(a.old_text,a.new_text);if(redact(after)!==after)throw Error('Do not write credentials through a model task');return mutation(a,'Edit file',{before:f.content,after},async()=>{const r=await workspace.save(a.path,after,f.hash);return {path:r.path,hash:r.hash};});},
  async apply_patch(a){const f=await checked(a.path);if(f.hash!==a.expected_hash)throw Error('File changed; read it again');const after=applyUnified(f.content,a.patch);if(redact(after)!==after)throw Error('Do not write credentials through a model task');return mutation(a,'Apply patch',{before:f.content,after},async()=>{const r=await workspace.save(a.path,after,f.hash);return {path:r.path,hash:r.hash};});},
  async rename_file(a){const f=await checked(a.path);if(f.hash!==a.expected_hash)throw Error('File changed; read it again');await workspace.resolve(a.to,{missing:true});return mutation(a,'Rename file',{to:a.to},async()=>{await workspace.rename(a.path,a.to,f.hash);return {renamed:true,to:a.to};});},
  async delete_file(a){const f=await checked(a.path);if(f.hash!==a.expected_hash)throw Error('File changed; read it again');return mutation(a,'Delete file',{before:f.content},async()=>({deleted:await workspace.remove(a.path,f.hash)}));},
  async run_command(a){if(dirty())throw Error('Save your editor drafts before running a validation command');await approve({action:'Run PowerShell command',command:a.command,timeoutSeconds:a.timeout_seconds||60,warning:'This command runs with your Windows permissions. It can access files and networks outside the project.'});signal.throwIfAborted();if(dirty())throw Error('An editor draft changed while approval was pending');try{const execute=()=>runCommand(workspace,a.command,a.timeout_seconds||60,signal);return await (checkpoint?checkpoint(null,execute):execute());}finally{await onChange('.');}}
 };
 return toolsForMode(mode).map(tool=>({...tool,async call(args){signal.throwIfAborted();validateCodeArgs(tool.name,args,mode);try{const value=await handlers[tool.name](args),serialized=JSON.stringify(value);return serialized.length>16000?{truncated:true,summary:bounded(serialized,14000)}:value;}catch(e){if(signal.aborted)throw e;return {isError:true,error:bounded(e.message,500)};}}}));
}
module.exports={projectTools,runCommand,applyUnified,redact,publicFile};
