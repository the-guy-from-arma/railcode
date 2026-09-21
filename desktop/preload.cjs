const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('desktop',{
 project:()=>ipcRenderer.invoke('project'),run:v=>ipcRenderer.invoke('run',v),stop:()=>ipcRenderer.invoke('stop'),
 selectModel:v=>ipcRenderer.invoke('select-model',v),toggleControl:()=>ipcRenderer.invoke('toggle-control'),
 api:(route,body,method)=>ipcRenderer.invoke('api',route,body,method),
 approve:(id,allow)=>ipcRenderer.send('approve',{id,allow}),
 onEvent:fn=>ipcRenderer.on('agent-event',(_,e)=>fn(e))
});
