/* Agent tasks share the chat shell, but their lifecycle belongs to the server. */
(()=>{
 const byId=id=>document.getElementById(id);
 let active=false,selected=null,snapshot=null,loading=false,submitting=false,epoch=0,owner=null,lastRender='';
 const running=t=>t&&['queued','running'].includes(t.state);
 const pane=byId('agent-pane'),list=byId('agent-history'),model=byId('agent-model'),form=byId('agent-form');
 const text=(tag,value,className)=>{const n=document.createElement(tag);n.textContent=value;if(className)n.className=className;return n;};
 const notice=value=>byId('agent-status').textContent=value;
 function controls(){
  const task=snapshot?.tasks.find(t=>t.id===selected);
  byId('agent-cancel').hidden=!running(task);byId('agent-send').disabled=submitting||!model.value||!byId('agent-connections').querySelector('input:checked')||snapshot?.tasks.some(running);
  byId('agent-new').hidden=!selected;form.hidden=!!selected;
 }
 function historyList(){
  list.replaceChildren();for(const task of snapshot?.tasks||[]){const b=text('button',task.prompt.slice(0,75)+(running(task)?' · '+task.state:''));b.type='button';b.classList.toggle('active',active&&task.id===selected);b.onclick=()=>open(task.id);list.append(b);}
  byId('agent-history-group').hidden=!user||!snapshot?.tasks.length;
 }
 function draw(){
  historyList();controls();if(!active)return;
  const task=snapshot?.tasks.find(t=>t.id===selected),signature=JSON.stringify(task||null);
  if(task)notice(running(task)?'Saved to your account. You can leave this page while the task runs.':'Task saved to your account.');
  if(signature===lastRender)return;lastRender=signature;
  const content=byId('agent-messages');content.replaceChildren();
  if(!task){const intro=text('div','','agent-intro');intro.append(text('span','AGENT MODE','agent-eyebrow'),text('h1','A task. A little teamwork.'),text('p','Research a question with connected tools. Follow each step here, or come back to the saved result.'));content.append(intro);return;}
  content.append(text('div',task.prompt,'message user'));
  const progress=text('section','','agent-progress');progress.setAttribute('aria-label','Task progress');progress.append(text('h2',task.state==='running'?'Working on your task':task.state[0].toUpperCase()+task.state.slice(1)));
  const events=text('ol','');for(const event of task.events||[]){if(event.kind==='complete')continue;events.append(text('li',event.text));}if(!events.children.length)events.append(text('li',task.state==='queued'?'Waiting for an available worker':'No tools ran.'));progress.append(events);content.append(progress);
  if(task.answer)content.append(text('div',task.answer,'message assistant'));
  if(task.state==='interrupted')content.append(text('p','The server interrupted this task. It was not replayed automatically. Start a new task to try again.','agent-note'));
  if(task.state==='cancelled')content.append(text('p','Task cancelled. A tool request already sent may finish remotely.','agent-note'));
  notice(running(task)?'Saved to your account. You can leave this page while the task runs.':'Task saved to your account.');
 }
 async function refresh(){
  if(!user||loading)return;loading=true;const token=epoch,account=user.id;
  try{
   const next=await api('/api/agents');if(token!==epoch||user?.id!==account)return;
   // A selected older task remains addressable even outside the recent list.
   if(selected&&!next.tasks.some(t=>t.id===selected)){const detail=await api('/api/agents/'+selected);if(token!==epoch||user?.id!==account)return;next.tasks.push(detail.task);}
   snapshot=next;
   const selectedModel=model.value;model.replaceChildren();for(const m of next.models){const option=text('option',m.label);option.value=m.name;model.append(option);}if(next.models.some(m=>m.name===selectedModel))model.value=selectedModel;
   const root=byId('agent-connections'),signature=JSON.stringify(next.connections);
   if(root.dataset.signature!==signature){const enabled=new Set([...root.querySelectorAll('input:checked')].map(c=>c.value));root.replaceChildren();for(const c of next.connections){const label=text('label','','agent-connection'),check=document.createElement('input');check.type='checkbox';check.value=c.id;check.checked=enabled.has(c.id);label.append(check,text('span',c.label),text('small',c.tools.length+' approved read-only tools'));root.append(label);}root.dataset.signature=signature;}
   if(!selected)notice(next.configurationError?'Connections are temporarily unavailable.':!next.connections.length?'Enable a connection in Settings → Connections, then save your changes.':!next.models.length?'No task-capable models are available for your account yet.':next.tasks.some(running)?'You already have a task running. Open it from the sidebar.':'Choose the services this task may use. Tool queries are sent to those services.');
   draw();
  }catch(e){if(token===epoch&&active)notice(e.message);}finally{loading=false;}
 }
 function leave(){active=false;pane.hidden=true;document.body.classList.remove('agent-mode');byId('agent-open').setAttribute('aria-pressed','false');if(location.pathname==='/agents')history.replaceState(null,'','/');historyList();}
 async function open(id=null){
  if(!user){showAuth();return;}if(window.thunderVoiceSubmitting||byId('voice-dialog').open)return status('End your voice conversation before opening Agent Mode.');
  active=true;selected=id;lastRender='';pane.hidden=false;document.body.classList.add('agent-mode');byId('agent-open').setAttribute('aria-pressed','true');history.replaceState(null,'','/agents');notice('Loading your tasks…');draw();byId('drawer-close').click();await refresh();
 }
 window.ThunderAgents={leave,open,sync(){
  if(owner===user?.id)return;const requested=location.pathname==='/agents';owner=user?.id;epoch++;snapshot=null;selected=null;lastRender='';byId('agent-prompt').value='';byId('agent-connections').replaceChildren();delete byId('agent-connections').dataset.signature;model.replaceChildren();leave();if(user){void refresh();if(requested)void open();}
 }};
 byId('agent-navigation').onclick=()=>byId('drawer-toggle').click();
 byId('agent-open').onclick=()=>open();byId('agent-new').onclick=()=>open();byId('agent-back').onclick=()=>{leave();render();};
 byId('agent-settings').onclick=()=>byId('account-menu').querySelector('[data-settings="connections"]').click();
 byId('agent-connections').onchange=controls;model.onchange=controls;
 byId('agent-cancel').onclick=async()=>{const id=selected;byId('agent-cancel').disabled=true;try{await api('/api/agents/'+id+'/cancel',{});await refresh();}catch(e){notice(e.message);}finally{byId('agent-cancel').disabled=false;}};
 form.onsubmit=async e=>{e.preventDefault();if(submitting)return;const prompt=byId('agent-prompt').value.trim();if(!prompt)return;submitting=true;controls();const token=epoch;try{const task=await api('/api/agents',{prompt,model:model.value,connections:[...byId('agent-connections').querySelectorAll('input:checked')].map(c=>c.value)});if(token!==epoch)return;selected=task.id;byId('agent-prompt').value='';lastRender='';await refresh();window.refreshUsage?.();}catch(e){if(token===epoch)notice(e.message);}finally{submitting=false;controls();}};
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();});
 setInterval(()=>{if(!document.hidden&&user&&(active||snapshot?.tasks.some(running)))void refresh();},3000);
 // app.js owns authentication; its render hook updates this view after sign-in/out.
 window.ThunderAgents.sync();
})();
