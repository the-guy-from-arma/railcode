'use strict';
const {spawn}=require('node:child_process'),path=require('node:path');
const {pathToFileURL}=require('node:url');
class JsonLsp{
 constructor(){this.sequence=0;this.pending=new Map();this.documents=new Map();this.buffer=Buffer.alloc(0);this.closed=false;this.serial=Promise.resolve();}
 async start(){
  const env={};for(const key of ['SystemRoot','WINDIR','TEMP','TMP'])if(process.env[key])env[key]=process.env[key];env.ELECTRON_RUN_AS_NODE='1';
  this.child=spawn(process.execPath,[path.join(__dirname,'json-lsp-server.cjs')],{env,windowsHide:true,stdio:['pipe','pipe','pipe']});
  this.child.on('error',e=>this.fail(e));this.child.on('exit',()=>this.fail(Error('JSON language server stopped')));this.child.stdin.on('error',e=>this.fail(e));this.child.stderr.resume();
  this.child.stdout.on('data',chunk=>{try{this.buffer=Buffer.concat([this.buffer,chunk]);if(this.buffer.length>2*1024*1024)throw Error('Language server output limit exceeded');while(true){const i=this.buffer.indexOf('\r\n\r\n');if(i<0)break;const length=Number(this.buffer.subarray(0,i).toString().match(/Content-Length:\s*(\d+)/i)?.[1]);if(!Number.isInteger(length)||length<0||length>1024*1024)throw Error('Invalid language server frame');if(this.buffer.length<i+4+length)break;const value=JSON.parse(this.buffer.subarray(i+4,i+4+length));this.buffer=this.buffer.subarray(i+4+length);if(value.method&&value.id!==undefined){this.send({id:value.id,error:{code:-32601,message:'External schemas and server-initiated actions are disabled'}});}else if(value.id!==undefined){const p=this.pending.get(value.id);if(p){this.pending.delete(value.id);clearTimeout(p.timer);value.error?p.reject(Error(value.error.message)):p.resolve(value.result);}}}}catch(e){this.fail(e);this.child.kill();}});
  await this.request('initialize',{processId:null,rootUri:null,capabilities:{},initializationOptions:{handledSchemaProtocols:[],provideFormatter:false}});this.notify('initialized',{});return this;
 }
 send(message){if(this.closed)throw Error('Language server is closed');const body=Buffer.from(JSON.stringify({jsonrpc:'2.0',...message}));this.child.stdin.write(Buffer.concat([Buffer.from('Content-Length: '+body.length+'\r\n\r\n'),body]));}
 notify(method,params){this.send({method,params});}
 request(method,params){if(this.pending.size>=32)return Promise.reject(Error('Too many language server requests'));return new Promise((resolve,reject)=>{const id=++this.sequence,timer=setTimeout(()=>{this.pending.delete(id);reject(Error('Language server timed out'));},10000);this.pending.set(id,{resolve,reject,timer});try{this.send({id,method,params});}catch(e){clearTimeout(timer);this.pending.delete(id);reject(e);}});}
 validate(workspace,name,content){const result=this.serial.then(()=>this.validateDocument(workspace,name,content));this.serial=result.catch(()=>{});return result;}
 async validateDocument(workspace,name,content){
  if(!name.endsWith('.json')||typeof content!=='string'||content.length>262144)throw Error('JSON diagnostics support documents up to 256 KiB');const file=await workspace.resolve(name);const uri=pathToFileURL(file).href;
  if(!this.documents.has(uri)&&this.documents.size>=30){const old=this.documents.keys().next().value;this.notify('textDocument/didClose',{textDocument:{uri:old}});this.documents.delete(old);}
  const version=(this.documents.get(uri)||0)+1;if(version===1)this.notify('textDocument/didOpen',{textDocument:{uri,languageId:'json',version,text:content}});else this.notify('textDocument/didChange',{textDocument:{uri,version},contentChanges:[{text:content}]});this.documents.set(uri,version);
  const result=await this.request('json/validate',uri);return (Array.isArray(result)?result:[]).slice(0,100).filter(d=>d.range&&Number.isInteger(d.range.start?.line)&&Number.isInteger(d.range.start?.character)).map(d=>({path:name,line:d.range.start.line+1,column:d.range.start.character+1,message:String(d.message).slice(0,500),severity:d.severity===1?'error':'warning',source:'JSON LSP'}));
 }
 fail(e){this.closed=true;for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(e);}this.pending.clear();}
 stop(){this.fail(Error('Language server closed'));this.child?.kill();}
}
module.exports={JsonLsp};
