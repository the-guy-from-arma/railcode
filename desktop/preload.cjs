const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('desktop',{
 settings:()=>ipcRenderer.invoke('settings'),saveSettings:v=>ipcRenderer.invoke('save-settings',v),
 project:()=>ipcRenderer.invoke('project'),run:v=>ipcRenderer.invoke('run',v),stop:()=>ipcRenderer.invoke('stop'),
 history:()=>ipcRenderer.invoke('history'),saveHistory:v=>ipcRenderer.invoke('save-history',v),
 api:(route,body)=>ipcRenderer.invoke('api',route,body),
 approve:(id,allow)=>ipcRenderer.send('approve',{id,allow}),
 onEvent:fn=>ipcRenderer.on('agent-event',(_,e)=>fn(e))
});
