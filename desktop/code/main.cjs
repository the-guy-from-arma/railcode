'use strict';
const {app,BrowserWindow,ipcMain,dialog,safeStorage,session,screen,protocol,net}=require('electron');
const path=require('node:path'),crypto=require('node:crypto');
const {pathToFileURL}=require('node:url');
const {Workspace,relativeName,gitStatus,gitDiff}=require('./workspace.cjs');
const {StateStore}=require('./state.cjs');
const {ProjectTerminal}=require('./terminal.cjs');
const {Account}=require('./auth.cjs');
const {updateStatus}=require('./updates.cjs');
const {assetPath}=require('./assets.cjs');
const {Approvals,codingTask}=require('./coding-task.cjs');
const {Checkpoints}=require('./checkpoints.cjs');
const {GitReview,diffPair,history,commitInfo}=require('./git-review.cjs');
const {Intelligence,validateMemory}=require('./intelligence.cjs');
const {JsonLsp}=require('./lsp.cjs');
let intelligence,lsp,lspReady;
let checkpoints,gitReview,reviewBusy=false;
function writableProject(){if(run||reviewBusy)throw Error('Wait for the active task or review action before changing files');return needProject();}
async function reviewAction(action){const w=writableProject();if(store.project(w.root).tabs.some(t=>t.content!==t.saved))throw Error('Save or close editor drafts before changing reviewed files');reviewBusy=true;try{return await action(w);}finally{reviewBusy=false;}}
async function confirmReview(message,detail){return (await dialog.showMessageBox(win,{type:'question',title:'Review project change',message,detail,buttons:['Cancel','Confirm'],defaultId:0,cancelId:0})).response===1;}
protocol.registerSchemesAsPrivileged([{scheme:'thunder-code',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true}}]);
app.setName('ThunderLink Code');
// Separate from old RailCode and the user's web/PWA profile.
app.setPath('userData',process.env.THUNDERLINK_CODE_DATA?path.resolve(process.env.THUNDERLINK_CODE_DATA):path.join(app.getPath('appData'),'ThunderLink Code'));
const ownsInstance=app.requestSingleInstanceLock();if(!ownsInstance)app.quit();
let win,store,workspace,account,terminal,run,approvals,closing=false;
const pendingSessions=new Set(),projectSelections=new Map();let pickingFolder=false,sessionQueue=Promise.resolve();
const entry='thunder-code://app/renderer/index.html';
function emit(event){if(event.type==='workspace-changed'&&workspace)intelligence?.invalidate(workspace.root);if(win&&!win.isDestroyed())win.webContents.send('code:event',event);}
function needProject(){if(!workspace)throw Error('Open a project folder first');return workspace;}
function snapshot(){return {root:workspace?.root||null,recent:store.state.recent,projectNames:store.state.recent.map(root=>store.project(root).name||path.basename(root)),settings:store.state.settings,project:workspace?store.project(workspace.root):null};}
async function pickFolder(){if(pickingFolder)throw Error('A folder picker is already open');pickingFolder=true;try{return await dialog.showOpenDialog(win,{title:'Add a folder to ThunderLink Code',properties:['openDirectory']});}finally{pickingFolder=false;}}
async function open(folder){
  if(run||reviewBusy)throw Error('Stop the active response before changing projects');
  const next=await Workspace.open(folder);terminal.stop();lsp?.stop();lsp=null;lspReady=null;workspace=next;await store.open(next.root);return snapshot();
}
function validateTabs(value){
  if(!value||!Array.isArray(value.tabs)||value.tabs.length>30||JSON.stringify(value).length>8e6)throw Error('Invalid workspace session');
  const tabs=value.tabs.map(t=>{relativeName(t.path);if(typeof t.hash!=='string'||typeof t.content!=='string'||t.content.length>1048576||typeof t.saved!=='string'||t.saved.length>1048576)throw Error('Invalid editor tab');return {path:t.path,hash:t.hash,content:t.content,saved:t.saved};});
  if(new Set(tabs.map(t=>t.path)).size!==tabs.length)throw Error('Duplicate tabs');
  return {tabs,active:tabs.some(t=>t.path===value.active)?value.active:null};
}
const handlers={
  async checkUpdates(){return updateStatus(app.getVersion(),await account.request('/api/code-release'));},
  openUpdates:()=>require('electron').shell.openExternal('https://ai.thunderlink.online/'),
  async bootstrap(){return {...snapshot(),user:await account.me().catch(()=>null),version:app.getVersion()};},
  async openFolder(){const pick=await pickFolder();return pick.canceled?null:open(pick.filePaths[0]);},
  async pickProjectFolder(){const pick=await pickFolder();if(pick.canceled)return null;const w=await Workspace.open(pick.filePaths[0]),id=crypto.randomUUID();projectSelections.clear();projectSelections.set(id,{root:w.root,at:Date.now()});return {id,path:w.root,name:path.basename(w.root)};},
  async createProject({selection,name}){const choice=projectSelections.get(selection);if(!choice||Date.now()-choice.at>600000)throw Error('Choose the project folder again');if(typeof name!=='string'||!name.trim()||name.length>80||/[\x00-\x1f]/.test(name))throw Error('Enter a project name up to 80 characters');await open(choice.root);store.project(choice.root).name=name.trim();await store.save();projectSelections.delete(selection);return snapshot();},
  async connections(){const user=await account.me();if(!user)throw Error('Sign in to view your personal connections');return account.request('/api/connections');},
  codeModels:()=>account.request('/api/code/models'),
  approval:({id,approved})=>approvals.decide(id,approved),
  async recent({index}){if(!Number.isInteger(index)||!store.state.recent[index])throw Error('Unknown recent project');return open(store.state.recent[index]);},
  list:({path:p})=>needProject().list(p), read:({path:p})=>needProject().read(p), save:({path:p,content,hash})=>writableProject().save(p,content,hash),
  create:({path:p,directory})=>writableProject().create(p,directory===true), rename:({from,to})=>writableProject().rename(from,to),
  async remove({path:p}){const w=writableProject();relativeName(p);const file=await w.read(p).catch(async e=>{const fs=require('node:fs/promises');if((await fs.stat(await w.resolve(p))).isDirectory())return null;throw e;});const answer=await dialog.showMessageBox(win,{type:'warning',title:'Delete project item',message:'Delete '+p+'?',detail:'Only empty directories can be deleted. This cannot be undone.',buttons:['Cancel','Delete'],defaultId:0,cancelId:0});if(answer.response!==1)return false;return w.remove(p,file?.hash);},
  search:({query,text})=>needProject().search(query,text===true), gitStatus:()=>gitStatus(needProject().root), gitDiff:({path:p,staged})=>gitDiff(needProject(),p,staged===true),
  projectIndex:({refresh})=>intelligence.index(needProject(),refresh===true),
  projectMemory:()=>store.project(needProject().root).memory||'',
  async saveMemory({memory}){store.project(needProject().root).memory=validateMemory(memory);await store.save();return true;},
  async diagnostics({path:p,content}){const w=needProject();if(!lsp||lsp.closed){lsp=new JsonLsp();lspReady=lsp.start();}const service=await lspReady;return service.validate(w,p,content);},
  reviewTasks:()=>checkpoints.list(needProject()),
  reviewDetail:({id,path:p})=>checkpoints.detail(needProject(),id,p),
  diffPair:({path:p,staged})=>diffPair(needProject(),p,staged===true),
  reviewRevert:({id,path:p})=>reviewAction(async w=>{const d=await checkpoints.detail(w,id,p);if(d.conflict||d.pending||d.reverted)throw Error('This change cannot be safely reverted');if(!await confirmReview('Revert agent changes to '+p+'?','Restores the contents recorded before this task. Pre-existing edits are preserved.'))return false;await checkpoints.revert(w,id,p);emit({type:'workspace-changed',path:p});return true;}),
  gitAction:({action,args})=>reviewAction(async w=>{const plan=await gitReview.plan(w,action,args);if(!await confirmReview(action+' project changes?',plan.summary))return false;const result=await gitReview.execute(w,plan.id);emit({type:'workspace-changed',path:'.'});return result;}),
  gitHistory:()=>history(needProject()),commitInfo:({sha})=>commitInfo(needProject(),sha),
  session({session:s}){const w=needProject(),validated=validateTabs(s);const result=sessionQueue.then(async()=>{for(const t of validated.tabs)await w.resolve(t.path,{missing:true});Object.assign(store.project(w.root),validated);await store.save();return true;});sessionQueue=result.catch(()=>{});return result;},
  async newConversation(){const p=store.project(needProject().root);if(p.conversations.length>=100)throw Error('This project has reached 100 local conversations');const c={id:crypto.randomUUID(),title:'New conversation',messages:[],created:Date.now()};p.conversations.push(c);p.selected=c.id;await store.save();return snapshot();},
  async selectConversation({id}){const p=store.project(needProject().root);if(!p.conversations.some(c=>c.id===id))throw Error('Unknown conversation');p.selected=id;await store.save();return snapshot();},
  async chat({id,prompt,mode='ask',model='thunderlink-auto'}){
    if(run||reviewBusy)throw Error('A response is running. Stop it before starting another.');
    if(typeof prompt!=='string'||!prompt.trim()||prompt.length>12000)throw Error('Enter a message up to 12,000 characters');
    const root=needProject().root,p=store.project(root),c=p.conversations.find(c=>c.id===id);if(!c)throw Error('Choose a conversation');
    run=new AbortController();const controller=run;
    try{
      const user=await account.me();if(!user)throw Error('Sign in to your ThunderLink account');controller.signal.throwIfAborted();
      if(!['ask','plan','code','review'].includes(mode)||typeof model!=='string'||model.length>200)throw Error('Invalid task mode or model');
      const history=c.messages.slice();
      c.messages.push({role:'user',content:prompt});if(c.title==='New conversation')c.title=prompt.slice(0,70);await store.save();emit({type:'conversation',conversation:c});
      const task=await codingTask({workspace,checkpoints,projectContext:async query=>(await intelligence.context(workspace,query,p.memory||'')).slice(0,Math.max(1800,5500-Math.floor(query.length/2))),mode,model,prompt,history,signal:AbortSignal.any([controller.signal,AbortSignal.timeout(600000)]),account,approvals,emit:e=>emit({...e,conversationId:id}),dirty:name=>p.tabs.some(t=>(!name||t.path===name||t.path.startsWith(name+'/'))&&t.content!==t.saved),onTask:async task=>{c.task=task;await store.save();}});
      c.messages.push({role:task.state==='completed'?'assistant':'error',content:task.answer||task.error});
    }catch(e){c.messages.push({role:'error',content:controller.signal.aborted?'Response stopped':e.message});}
    finally{run=null;await store.save();emit({type:'conversation',conversation:c});}return true;
  },
  stop(){run?.abort();return true;}, terminalStart:()=>terminal.start(needProject().root),terminalInput:({text})=>terminal.input(text),terminalResize:({cols,rows})=>terminal.resize(cols,rows),terminalStop:()=>terminal.stop(),
  login:({email,password})=>account.login(email,password),async logout(){run?.abort();return account.logout();},
  async settings({settings:s}){if(!s||!Number.isInteger(s.fontSize)||s.fontSize<10||s.fontSize>24||typeof s.restoreProject!=='boolean')throw Error('Invalid settings');store.state.settings={fontSize:s.fontSize,restoreProject:s.restoreProject};await store.save();return store.state.settings;}
};
if(ownsInstance)app.whenReady().then(async()=>{
  protocol.handle('thunder-code',async request=>{
    try{const file=assetPath(__dirname,request.url,request.method);return file?await net.fetch(pathToFileURL(file).href):new Response('Not found',{status:404});}catch{return new Response('Not found',{status:404});}
  });
  store=new StateStore(app.getPath('userData'));await store.load();account=new Account(app.getPath('userData'),safeStorage);terminal=new ProjectTerminal(emit);approvals=new Approvals(emit);checkpoints=new Checkpoints(path.join(app.getPath('userData'),'checkpoints'));gitReview=new GitReview();intelligence=new Intelligence(path.join(app.getPath('userData'),'index'));
  for(const p of Object.values(store.state.projects))for(const c of p.conversations||[])if(['running','waiting_for_approval'].includes(c.task?.state)){c.task.state='interrupted';c.task.error='The application closed before this task finished. Review existing changes before retrying.';c.messages.push({role:'error',content:c.task.error});}await store.save();
  if(store.state.settings.restoreProject&&store.state.lastProject)try{workspace=await Workspace.open(store.state.lastProject);}catch{}
  const saved=store.state.window,bounds={width:Math.min(2400,Math.max(1000,saved.width||1440)),height:Math.min(1600,Math.max(680,saved.height||940))};
  if(Number.isFinite(saved.x)&&Number.isFinite(saved.y)&&screen.getAllDisplays().some(d=>saved.x>=d.workArea.x&&saved.x<d.workArea.x+d.workArea.width-100&&saved.y>=d.workArea.y&&saved.y<d.workArea.y+d.workArea.height-100)){bounds.x=saved.x;bounds.y=saved.y;}
  win=new BrowserWindow({...bounds,minWidth:1000,minHeight:680,title:'ThunderLink Code',backgroundColor:'#141619',icon:path.join(__dirname,'renderer/icon.png'),webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true}});
  win.setMenuBarVisibility(false);
  session.defaultSession.setPermissionRequestHandler((_,__,callback)=>callback(false));session.defaultSession.setPermissionCheckHandler(()=>false);
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());win.webContents.on('will-attach-webview',e=>e.preventDefault());
  ipcMain.handle('code:request',async(e,action,args)=>{if(e.sender!==win.webContents||e.senderFrame!==win.webContents.mainFrame||e.senderFrame.url!==entry)throw Error('Untrusted IPC sender');if(closing)throw Error('Application is closing');if(typeof action!=='string'||!Object.hasOwn(handlers,action)||!args||typeof args!=='object'||Array.isArray(args))throw Error('Invalid desktop request');const result=Promise.resolve(handlers[action](args));if(['save','create','rename','remove'].includes(action)&&workspace)intelligence.invalidate(workspace.root);if(['session','chat','reviewRevert','gitAction','save','create','rename','remove'].includes(action)){pendingSessions.add(result);try{return await result;}finally{pendingSessions.delete(result);}}return result;});
  win.on('close',e=>{e.preventDefault();if(closing)return;closing=true;run?.abort();terminal.stop();lsp?.stop();store.state.window={...win.getNormalBounds(),maximized:win.isMaximized()};Promise.all([...pendingSessions]).then(()=>store.save()).then(()=>win.destroy()).catch(()=>{closing=false;dialog.showErrorBox('Could not save workspace','Close was cancelled. Free disk space and try again.');});});
  win.webContents.on('render-process-gone',()=>{run?.abort();terminal.stop();});
  app.on('second-instance',()=>{if(win.isMinimized())win.restore();win.focus();});
  await win.loadURL(entry);if(saved.maximized)win.maximize();
}).catch(e=>{console.error('ThunderLink Code startup failed',e.stack);dialog.showErrorBox('ThunderLink Code could not start',e.message);app.quit();});
app.on('window-all-closed',()=>app.quit());
