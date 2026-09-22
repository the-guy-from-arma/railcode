/* Agent tasks share the chat shell, but their lifecycle belongs to the server. */
(()=>{
 const byId=id=>document.getElementById(id);
 const allowed=()=>user?.canUseAgents===true;
 let active=false,selected=null,snapshot=null,loading=false,submitting=false,epoch=0,owner,lastRender='';
 const running=t=>t&&['queued','running'].includes(t.state);
 const pane=byId('agent-pane'),list=byId('agent-history'),model=byId('agent-model'),form=byId('agent-form');
 const presets=document.createElement('select');presets.setAttribute('aria-label','Saved agent');const presetWrap=document.createElement('div');presetWrap.className='agent-presets';presetWrap.append(document.createTextNode('Agent'),presets);form.prepend(presetWrap);
 const text=(tag,value,className)=>{const n=document.createElement(tag);n.textContent=value;if(className)n.className=className;return n;};
 const notice=value=>byId('agent-status').textContent=value;
 function controls(){
  const task=snapshot?.tasks.find(t=>t.id===selected);
  byId('agent-cancel').hidden=!running(task);byId('agent-send').disabled=submitting||!model.value||!byId('agent-connections').querySelector('input:checked')||snapshot?.tasks.some(running);
  byId('agent-new').hidden=!selected;form.hidden=!!selected;
 }
 function historyList(){
  list.replaceChildren();for(const task of snapshot?.tasks||[]){const b=text('button',task.prompt.slice(0,75)+(running(task)?' · '+task.state:''));b.type='button';b.classList.toggle('active',active&&task.id===selected);b.onclick=()=>open(task.id);list.append(b);}
  byId('agent-history-group').hidden=!allowed()||!snapshot?.tasks.length;
 }
 function draw(){
  historyList();controls();if(!active)return;
  const task=snapshot?.tasks.find(t=>t.id===selected),signature=JSON.stringify([task||null,snapshot?.approvals]);
  if(task)notice(running(task)?'Saved to your account. You can leave this page while the task runs.':'Task saved to your account.');
  if(signature===lastRender)return;lastRender=signature;
  const content=byId('agent-messages');content.replaceChildren();
  if(!task){const intro=text('div','','agent-intro');intro.append(text('span','AGENT MODE','agent-eyebrow'),text('h1','A task. A little teamwork.'),text('p','Research a question with connected tools. Follow each step here, or come back to the saved result.'));content.append(intro);return;}
  content.append(text('div',task.prompt,'message user'));
  const progress=text('section','','agent-progress');progress.setAttribute('aria-label','Task progress');progress.append(text('h2',task.state==='running'?'Working on your task':task.state[0].toUpperCase()+task.state.slice(1)));
  const events=text('ol','');for(const event of task.events||[]){if(event.kind==='complete')continue;events.append(text('li',event.text));}if(!events.children.length)events.append(text('li',task.state==='queued'?'Waiting for an available worker':'No tools ran.'));progress.append(events);content.append(progress);
  for(const a of snapshot?.approvals||[]){if(a.task_id!==task.id)continue;const card=text('section','','agent-approval');card.append(text('h3','Review this action'),text('p',a.tool),text('pre',JSON.stringify(a.arguments,null,2)),text('p','These arguments will be sent to your connected service.'));for(const decision of ['approved','denied']){const b=text('button',decision==='approved'?'Approve once':'Deny');b.type='button';b.onclick=async()=>{for(const n of card.querySelectorAll('button'))n.disabled=true;try{await api('/api/agents/approvals/'+a.id,{decision});await refresh();}catch(e){notice(e.message);for(const n of card.querySelectorAll('button'))n.disabled=false;}};card.append(b);}content.append(card);}
  if(task.answer)content.append(text('div',task.answer,'message assistant'));
  if(task.state==='interrupted')content.append(text('p','The server interrupted this task. It was not replayed automatically. Start a new task to try again.','agent-note'));
  if(task.state==='cancelled')content.append(text('p','Task cancelled. A tool request already sent may finish remotely.','agent-note'));
  notice(running(task)?'Saved to your account. You can leave this page while the task runs.':'Task saved to your account.');
 }
 async function refresh(){
  if(!allowed()||loading)return;loading=true;const token=epoch,account=user.id;
  try{
   const next=await api('/api/agents');if(token!==epoch||user?.id!==account)return;
   // A selected older task remains addressable even outside the recent list.
   if(selected&&!next.tasks.some(t=>t.id===selected)){const detail=await api('/api/agents/'+selected);if(token!==epoch||user?.id!==account)return;next.tasks.push(detail.task);}
   snapshot=next;const previousPreset=presets.value;presets.replaceChildren();for(const a of [{id:'',name:'Custom task'},...(next.agents||[])]){const o=text('option',a.name);o.value=a.id;presets.append(o);}if([...presets.options].some(o=>o.value===previousPreset))presets.value=previousPreset;
   const selectedModel=model.value;model.replaceChildren();for(const m of next.models){const option=text('option',m.label);option.value=m.name;model.append(option);}if(next.models.some(m=>m.name===selectedModel))model.value=selectedModel;
   const root=byId('agent-connections'),signature=JSON.stringify(next.connections);
   if(root.dataset.signature!==signature){const enabled=new Set([...root.querySelectorAll('input:checked')].map(c=>c.value));root.replaceChildren();for(const c of next.connections){const label=text('label','','agent-connection'),check=document.createElement('input');check.type='checkbox';check.value=c.id;check.checked=enabled.has(c.id);label.append(check,text('span',c.label),text('small',c.tools.length+' permitted tools'));root.append(label);}root.dataset.signature=signature;}
   if(!selected)notice(next.configurationError?'Connections are temporarily unavailable.':!next.connections.length?'Add a connection in Settings → Connections, discover its tools, and save your permissions.':!next.models.length?'No task-capable models are available for your account yet.':next.tasks.some(running)?'You already have a task running. Open it from the sidebar.':'Choose the services this task may use. Tool queries are sent to those services.');
   applyPreset();draw();
  }catch(e){if(token===epoch&&active)notice(e.message);}finally{loading=false;}
 }
 function leave(){active=false;pane.hidden=true;document.body.classList.remove('agent-mode');byId('agent-open').setAttribute('aria-pressed','false');if(location.pathname==='/agents')history.replaceState(null,'','/');historyList();}
 async function open(id=null){
  if(!allowed())return;if(window.thunderVoiceSubmitting||byId('voice-dialog').open)return status('End your voice conversation before opening Agent Mode.');
  active=true;selected=id;lastRender='';pane.hidden=false;document.body.classList.add('agent-mode');byId('agent-open').setAttribute('aria-pressed','true');history.replaceState(null,'','/agents');notice('Loading your tasks…');draw();byId('drawer-close').click();await refresh();
 }
 window.ThunderAgents={leave,open,refresh,sync(){
  window.ThunderConnections?.sync();
  byId('agent-open').hidden=!allowed();const accessKey=(user?.id||'')+':'+allowed();if(owner===accessKey)return;const requested=location.pathname==='/agents';owner=accessKey;epoch++;snapshot=null;selected=null;lastRender='';byId('agent-prompt').value='';presets.replaceChildren();byId('agent-connections').replaceChildren();delete byId('agent-connections').dataset.signature;model.replaceChildren();leave();if(allowed()){void refresh();if(requested)void open();}
 }};
 byId('agent-navigation').onclick=()=>byId('drawer-toggle').click();
 byId('agent-open').onclick=()=>open();byId('agent-new').onclick=()=>open();byId('agent-back').onclick=()=>{leave();render();};
 byId('agent-settings').onclick=()=>byId('account-menu').querySelector('[data-settings="connections"]').click();
 function applyPreset(){const a=snapshot?.agents?.find(a=>a.id===presets.value);if(a){model.value=a.model;for(const c of byId('agent-connections').querySelectorAll('input'))c.checked=a.connections.includes(c.value);}model.disabled=!!a;for(const c of byId('agent-connections').querySelectorAll('input'))c.disabled=!!a;controls();}presets.onchange=applyPreset;
 byId('agent-connections').onchange=controls;model.onchange=controls;
 byId('agent-cancel').onclick=async()=>{const id=selected;byId('agent-cancel').disabled=true;try{await api('/api/agents/'+id+'/cancel',{});await refresh();}catch(e){notice(e.message);}finally{byId('agent-cancel').disabled=false;}};
 form.onsubmit=async e=>{e.preventDefault();if(submitting)return;const prompt=byId('agent-prompt').value.trim();if(!prompt)return;submitting=true;controls();const token=epoch;try{const task=await api('/api/agents',{prompt,agent:presets.value||undefined,model:model.value,connections:[...byId('agent-connections').querySelectorAll('input:checked')].map(c=>c.value)});if(token!==epoch)return;selected=task.id;byId('agent-prompt').value='';lastRender='';await refresh();window.refreshUsage?.();}catch(e){if(token===epoch)notice(e.message);}finally{submitting=false;controls();}};
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();});
 setInterval(()=>{if(!document.hidden&&user&&(active||snapshot?.tasks.some(running)))void refresh();},3000);
 // app.js owns authentication; its render hook updates this view after sign-in/out.
 window.ThunderAgents.sync();
})();
