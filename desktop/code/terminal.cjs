'use strict';
const path=require('node:path');
class ProjectTerminal {
  constructor(emit){this.emit=emit;this.process=null;this.generation=0;this.pending='';this.timer=null;}
  start(root){
    this.stop(); const generation=++this.generation;
    const env={...process.env};for(const key of Object.keys(env))if(/(?:TOKEN|SECRET|PASSWORD|ACCESS_KEY|API_KEY|DATABASE_URL|ELECTRON_RUN_AS_NODE)/i.test(key))delete env[key];
    // Do not inherit injected development-host PowerShell modules.
    if(process.platform==='win32')env.PSModulePath=[path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','Modules'),path.join(process.env.ProgramFiles||'C:\\Program Files','WindowsPowerShell','Modules')].join(';');
    const shell=process.platform==='win32'?path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe'):'/bin/bash';
    const p=require('node-pty').spawn(shell,process.platform==='win32'?['-NoLogo','-NoProfile']:['--noprofile','--norc'],{name:'xterm-256color',cwd:root,cols:100,rows:18,env});this.process=p;
    p.onData(data=>{if(generation!==this.generation)return;this.pending+=data;if(this.pending.length>262144)this.pending='\r\n[Output limited]\r\n'+this.pending.slice(-131072);if(!this.timer)this.timer=setTimeout(()=>{this.timer=null;const text=this.pending;this.pending='';this.emit({type:'terminal',text});},25);});
    p.onExit(({exitCode})=>{if(generation!==this.generation)return;this.process=null;this.emit({type:'terminal',text:this.pending+'\r\n[PowerShell exited '+exitCode+']\r\n'});this.pending='';});
    return {running:true};
  }
  input(text){if(typeof text!=='string'||text.length>8192)throw Error('Invalid terminal input');if(!this.process)throw Error('Start the terminal first');this.process.write(text);}
  resize(cols,rows){if(!Number.isInteger(cols)||!Number.isInteger(rows)||cols<2||cols>500||rows<2||rows>200)throw Error('Invalid terminal dimensions');this.process?.resize(cols,rows);}
  stop(){this.generation++;if(this.timer)clearTimeout(this.timer);this.timer=null;this.pending='';const p=this.process;this.process=null;if(p)try{p.kill();}catch{}return {running:false};}
}
module.exports={ProjectTerminal};


