'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
class StateStore {
  constructor(folder){this.file=path.join(folder,'workspace-state.json');this.state={version:1,recent:[],projects:{},settings:{fontSize:14,restoreProject:true},window:{width:1440,height:940}};this.queue=Promise.resolve();}
  async load(){
    await fs.mkdir(path.dirname(this.file),{recursive:true});
    for(const name of [this.file,this.file+'.bak'])try{const s=JSON.parse(await fs.readFile(name,'utf8'));if(s.version===1&&Array.isArray(s.recent)&&s.projects&&s.settings&&s.window){this.state=s;break;}}catch{}
    return this.state;
  }
  save(){
    const snapshot=JSON.stringify(this.state);
    const result=this.queue.then(async()=>{await fs.writeFile(this.file+'.tmp',snapshot,{mode:0o600});await fs.copyFile(this.file,this.file+'.bak').catch(e=>{if(e.code!=='ENOENT')throw e;});await fs.rename(this.file+'.tmp',this.file);});
    this.queue=result.catch(()=>{});return result;
  }
  project(root){return this.state.projects[root]??={tabs:[],active:null,conversations:[],selected:null};}
  async open(root){this.state.lastProject=root;this.state.recent=[root,...this.state.recent.filter(p=>p!==root)].slice(0,15);this.project(root);await this.save();}
}
module.exports={StateStore};
