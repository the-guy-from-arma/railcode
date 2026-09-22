'use strict';
// Real Windows ConPTY integration check; run with npm run code:test:terminal.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {ProjectTerminal}=require('./terminal.cjs');
async function verify(){
 if(process.platform!=='win32')throw Error('This acceptance check requires Windows PowerShell and ConPTY');
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'thunder-code-terminal-'));
 const previous=process.env.APPDATA;process.env.APPDATA=path.join(root,'profile');
 await fs.mkdir(path.join(process.env.APPDATA,'Microsoft/Windows/PowerShell/PSReadLine'),{recursive:true});
 let output='';const term=new ProjectTerminal(e=>{output+=e.text;});
 const waitFor=async text=>{const deadline=Date.now()+15000;while(!output.includes(text)&&Date.now()<deadline)await new Promise(r=>setTimeout(r,100));assert.ok(output.includes(text),'Terminal did not produce '+text);};
 const stopped=async pid=>{const deadline=Date.now()+8000;while(Date.now()<deadline){try{process.kill(pid,0);}catch(e){if(e.code==='ESRCH')return;throw e;}await new Promise(r=>setTimeout(r,100));}throw Error('PowerShell remained alive after Stop');};
 try{
  term.start(root);let pid=term.process.pid;await waitFor('PS ');term.resize(120,25);
  term.input("[Console]::Out.WriteLine('OUT_' + 'OK'); [Console]::Error.WriteLine('ERR_' + 'OK'); [Console]::Out.WriteLine((Get-Location).Path)\r");
  await waitFor('OUT_OK');await waitFor('ERR_OK');assert.ok(output.toLowerCase().includes(root.toLowerCase()));
  term.input('Start-Sleep -Seconds 30\r');await new Promise(r=>setTimeout(r,500));output='';term.input('\x03');await waitFor('PS ');await new Promise(r=>setTimeout(r,300));
  term.input("[Console]::Out.WriteLine('CANCEL_' + 'OK')\r");await waitFor('CANCEL_OK');term.stop();await stopped(pid);
  output='';term.start(root);pid=term.process.pid;await waitFor('PS ');term.input("[Console]::Out.WriteLine('RESTART_' + 'OK')\r");await waitFor('RESTART_OK');term.stop();await stopped(pid);
  console.log('PASS: PowerShell cwd, stdout, stderr, resize, interrupt, restart and process termination');
 }finally{term.stop();if(previous===undefined)delete process.env.APPDATA;else process.env.APPDATA=previous;await fs.rm(root,{recursive:true,force:true});}
}
verify().catch(e=>{console.error(e.message);process.exitCode=1;});
