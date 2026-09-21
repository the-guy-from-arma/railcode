const $=id=>document.getElementById(id); const desktop=window.desktop;
let tasks=[],current,busy=false,approvalId,webSettings={},abort;
const welcome=$('messages').innerHTML;
function save(){if(desktop)desktop.saveHistory(tasks);else localStorage.setItem('railcode-tasks',JSON.stringify(tasks));}
function renderTasks(){ $('tasks').replaceChildren(); for(const t of tasks){const b=document.createElement('button');b.textContent=t.title;b.className=t===current?'active':'';b.onclick=()=>{if(!busy){current=t;render();}};$('tasks').append(b);} }
function show(role,text){const d=document.createElement('div');d.className='message '+role;d.textContent=text;$('messages').append(d);$('messages').scrollTop=$('messages').scrollHeight;}
function render(){ $('messages').innerHTML=current?.messages.length?'':welcome;for(const m of current?.messages||[])show(m.role,m.content);$('title').textContent=current?.title||'New task';renderTasks();bindSuggestions();}
function add(role,content){if(!current)return;current.messages.push({role,content});show(role,content);save();}
function bindSuggestions(){document.querySelectorAll('[data-prompt]').forEach(b=>b.onclick=()=>{$('prompt').value=b.dataset.prompt;$('prompt').focus();});}
$('new').onclick=()=>{if(busy)return;current=null;render();};
$('project').onclick=async()=>{try{const p=await desktop.project();if(p)$('folder').textContent=p;}catch(e){$('status').textContent=e.message;}};
$('settings').onclick=async()=>{const s=desktop?await desktop.settings():webSettings;$('url').value=s.url||location.origin;$('key').value=s.key||'';$('model').value=s.model||'qwen3:8b';$('config').showModal();};
$('close-config').onclick=()=>$('config').close();
$('config-form').onsubmit=async e=>{e.preventDefault();try{const s={url:$('url').value,key:$('key').value,model:$('model').value};if(desktop)await desktop.saveSettings(s);else webSettings=s;$('connection').textContent='Connection configured';$('model-label').textContent=s.model;$('config-error').textContent='';$('config').close();}catch(e){$('config-error').textContent=e.message;}};
$('composer').onsubmit=async e=>{e.preventDefault();const prompt=$('prompt').value.trim();if(!prompt||busy)return;if(!current){current={id:Date.now(),title:prompt.slice(0,45),messages:[]};tasks.unshift(current);$('messages').replaceChildren();}add('user',prompt);$('prompt').value='';renderTasks();$('title').textContent=current.title;busy=true;$('send').disabled=true;$('stop').hidden=false;$('status').textContent='Thinking…';
 try{const input=current.messages.filter(m=>['user','assistant'].includes(m.role));if(desktop)await desktop.run(input);else{if(!webSettings.key)throw Error('Open Settings and enter your access key.');abort=new AbortController();const r=await fetch(webSettings.url+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+webSettings.key},body:JSON.stringify({model:webSettings.model,messages:input,stream:false}),signal:abort.signal});if(!r.ok)throw Error('Request failed: '+r.status);add('assistant',(await r.json()).message.content);}$('status').textContent='Task finished';}catch(e){add('error',e.message);$('status').textContent='Stopped';}finally{busy=false;$('send').disabled=false;$('stop').hidden=true;}
};
$('prompt').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();$('composer').requestSubmit();}};
$('stop').onclick=()=>desktop?desktop.stop():abort?.abort();
for(const [id,allow]of [['allow',true],['decline',false]])$(id).onclick=()=>{desktop.approve(approvalId,allow);$('approval').close();};
$('approval').addEventListener('cancel',e=>{e.preventDefault();desktop.approve(approvalId,false);$('approval').close();});
if(desktop)desktop.onEvent(e=>{if(e.type==='message')add('assistant',e.text);if(e.type==='tool')add('tool',e.name+'\n'+e.text);if(e.type==='status')$('status').textContent=e.text;if(e.type==='approval'){approvalId=e.id;$('approval-title').textContent=e.name==='write_file'?'Review file change':'Review command';$('approval-path').textContent=e.path||e.notice;$('approval-detail').textContent=e.command||'BEFORE\n'+e.before+'\n\nAFTER\n'+e.after;$('approval').showModal();}});
(async()=>{if(desktop){tasks=await desktop.history();const s=await desktop.settings();if(s.url){$('connection').textContent='Connection configured';$('model-label').textContent=s.model;}}else{$('mode').textContent='Web chat';$('project').disabled=true;$('folder').textContent='Use the desktop app to edit local files.';try{tasks=JSON.parse(localStorage.getItem('railcode-tasks')||'[]');}catch{tasks=[];}}render();})();
