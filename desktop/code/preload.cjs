'use strict';
const {contextBridge,ipcRenderer}=require('electron');
const invoke=(action,args={})=>ipcRenderer.invoke('code:request',action,args);
contextBridge.exposeInMainWorld('thunderCode',Object.freeze({
  checkUpdates:()=>invoke('checkUpdates'),openUpdates:()=>invoke('openUpdates'),
  bootstrap:()=>invoke('bootstrap'), openFolder:()=>invoke('openFolder'), recent:index=>invoke('recent',{index}),
  pickProjectFolder:()=>invoke('pickProjectFolder'),createProject:(selection,name)=>invoke('createProject',{selection,name}),connections:()=>invoke('connections'),
  list:path=>invoke('list',{path}), read:path=>invoke('read',{path}), save:(path,content,hash)=>invoke('save',{path,content,hash}),
  create:(path,directory)=>invoke('create',{path,directory}), rename:(from,to)=>invoke('rename',{from,to}), remove:path=>invoke('remove',{path}),
  search:(query,text)=>invoke('search',{query,text}), gitStatus:()=>invoke('gitStatus'), gitDiff:(path,staged)=>invoke('gitDiff',{path,staged}),
  projectIndex:refresh=>invoke('projectIndex',{refresh}),projectMemory:()=>invoke('projectMemory'),saveMemory:memory=>invoke('saveMemory',{memory}),diagnostics:(path,content)=>invoke('diagnostics',{path,content}),
  reviewTasks:()=>invoke('reviewTasks'),reviewDetail:(id,path)=>invoke('reviewDetail',{id,path}),reviewRevert:(id,path)=>invoke('reviewRevert',{id,path}),diffPair:(path,staged)=>invoke('diffPair',{path,staged}),gitAction:(action,args)=>invoke('gitAction',{action,args}),gitHistory:()=>invoke('gitHistory'),commitInfo:sha=>invoke('commitInfo',{sha}),
  session:session=>invoke('session',{session}), newConversation:()=>invoke('newConversation'), selectConversation:id=>invoke('selectConversation',{id}),
  chat:(id,prompt,mode,model)=>invoke('chat',{id,prompt,mode,model}), stop:()=>invoke('stop'),
  codeModels:()=>invoke('codeModels'),approval:(id,approved)=>invoke('approval',{id,approved}),
  terminalStart:()=>invoke('terminalStart'), terminalInput:text=>invoke('terminalInput',{text}), terminalResize:(cols,rows)=>invoke('terminalResize',{cols,rows}), terminalStop:()=>invoke('terminalStop'),
  login:(email,password)=>invoke('login',{email,password}), logout:()=>invoke('logout'), settings:settings=>invoke('settings',{settings}),
  onEvent:callback=>{const listener=(_,event)=>callback(event);ipcRenderer.on('code:event',listener);return()=>ipcRenderer.removeListener('code:event',listener);}
}));
