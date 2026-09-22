'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const ORIGIN='https://ai.thunderlink.online';
class Account {
  constructor(folder,safeStorage){this.file=path.join(folder,'session.bin');this.storage=safeStorage;}
  async token(){try{return this.storage.decryptString(await fs.readFile(this.file));}catch{return '';}}
  async request(route,body,{signal,stream=false}={}){
    const token=await this.token();
    const r=await fetch(ORIGIN+route,{method:body?'POST':'GET',redirect:'error',headers:{'Content-Type':'application/json','X-Railcode-Client':'desktop',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined,signal:signal||AbortSignal.timeout(30000)});
    if(stream)return r;
    const data=await r.json();if(!r.ok)throw Error(data.error||'ThunderLink service unavailable');return data;
  }
  async login(email,password){
    if(typeof email!=='string'||email.length>254||typeof password!=='string'||password.length>128)throw Error('Invalid sign-in');
    if(!this.storage.isEncryptionAvailable())throw Error('Windows credential encryption is unavailable');
    const data=await this.request('/api/auth/login',{email,password});
    if(typeof data.token!=='string'||!/^[a-f0-9]{64}$/.test(data.token))throw Error('Server did not return a desktop session');
    await fs.writeFile(this.file,this.storage.encryptString(data.token),{mode:0o600});return data.user;
  }
  async me(){if(!await this.token())return null;return (await this.request('/api/auth/me')).user;}
  async logout(){let error;try{await this.request('/api/auth/logout',{});}catch(e){error=e;}await fs.rm(this.file,{force:true});return {ok:true,warning:error?'Signed out on this computer. Server revocation could not be confirmed; the session will expire automatically.':null};}
}
module.exports={Account,ORIGIN};
