/* Agent tasks share the chat shell, but their lifecycle belongs to the server. */
(()=>{
 const byId=id=>document.getElementById(id);
 const allowed=()=>user?.canUseAgents===true;
 let active=false,selected=null,snapshot=null,loading=false,submitting=false,epoch=0,owner,lastRender='';
 const running=t=>t&&['queued','running'].includes(t.state);
 const pane=byId('agent-pane'),list=byId('agent-history'),model=byId('agent-model'),form=byId('agent-form');
 let sourceConversation=null;
 function modeSlider(select,choices,label){
  const wrap=document.createElement('div');wrap.className='mode-slider';
  const trigger=document.createElement('button');trigger.type='button';trigger.className='mode-slider-trigger';trigger.setAttribute('aria-label',label);trigger.setAttribute('aria-expanded','false');
  const panel=document.createElement('div');panel.className='mode-slider-panel';panel.hidden=true;panel.setAttribute('role','group');panel.setAttribute('aria-label',label+' selector');
  const heading=document.createElement('strong'),description=document.createElement('small');heading.className='mode-slider-heading';description.className='mode-slider-description';
  const rail=document.createElement('div');rail.className='mode-slider-rail';const dots=document.createElement('div');dots.className='mode-slider-dots';dots.setAttribute('aria-hidden','true');
  const range=document.createElement('input');range.type='range';range.min='0';range.max=String(choices.length-1);range.step='1';range.setAttribute('aria-label',label+' slider');
  const labels=document.createElement('div');labels.className='mode-slider-labels';
  const descriptions={chat:'Talk through an idea',agent:'Work with approved tools',plan:'Plan before taking action',research:'Explore sources and evidence'};
  function preview(index){const [value,name]=choices[index];heading.textContent=name;description.textContent=descriptions[value];range.setAttribute('aria-valuetext',name);rail.style.setProperty('--mode-progress',String(index/(choices.length-1)));rail.classList.toggle('has-fill',index>0);for(const [i,b]of [...labels.children].entries())b.setAttribute('aria-pressed',String(i===index));}
  function sync(){const index=Math.max(0,choices.findIndex(c=>c[0]===select.value));range.value=String(index);trigger.textContent=choices[index][1]+' ⌄';preview(index);}
  function close(focus=false){panel.hidden=true;trigger.setAttribute('aria-expanded','false');if(focus)trigger.focus();}
  function commit(index){select.value=choices[index][0];sync();close(true);select.dispatchEvent(new Event('change',{bubbles:true}));}
  choices.forEach(([value,name],i)=>{dots.append(document.createElement('i'));const button=document.createElement('button');button.type='button';button.textContent=name;button.onclick=()=>commit(i);labels.append(button);});
  range.oninput=()=>preview(Number(range.value));range.onchange=()=>commit(Number(range.value));
  trigger.onclick=()=>{const opening=panel.hidden;close();if(opening){sync();panel.hidden=false;trigger.setAttribute('aria-expanded','true');range.focus();}};
  wrap.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();close(true);}});document.addEventListener('pointerdown',e=>{if(!wrap.contains(e.target))close();});document.addEventListener('focusin',e=>{if(!wrap.contains(e.target))close();});
  select.addEventListener('change',sync);rail.append(dots,range);panel.append(heading,description,rail,labels);wrap.append(trigger,panel);select.after(wrap);select.hidden=true;sync();return{wrap,sync,close};
 }
 const modeSwitch=document.createElement('select');modeSwitch.setAttribute('aria-label','Conversation mode');modeSwitch.hidden=true;for(const [value,label]of [['chat','Chat'],['agent','Agent'],['plan','Plan'],['research','Research']])modeSwitch.add(new Option(label,value));byId('model-trigger').parentElement.before(modeSwitch);
 const conversationSlider=modeSlider(modeSwitch,[['chat','Chat'],['agent','Agent'],['plan','Plan'],['research','Research']],'Conversation mode');conversationSlider.wrap.hidden=true;
 const taskMode=document.createElement('select');taskMode.setAttribute('aria-label','Task mode');for(const [value,label]of [['agent','Agent'],['plan','Plan only'],['research','Research']])taskMode.add(new Option(label,value));form.querySelector('.agent-options').prepend(taskMode);taskMode.onchange=()=>{controls();notice(taskMode.value==='plan'?'Plan only: no connected tools will run. Review the result before choosing execution.':'Choose connections and start your task.');};
 const taskSlider=modeSlider(taskMode,[['agent','Agent'],['plan','Plan'],['research','Research']],'Task mode');
 modeSwitch.onchange=async()=>{if(!allowed())return;if(modeSwitch.value!=='agent'){if(current)current.conversationMode=modeSwitch.value;status(modeSwitch.value==='plan'?'Plan in this conversation · no actions will be executed':modeSwitch.value==='research'?'Research in this conversation · shared-library references':'Ready when you are');byId('prompt').focus();return;}if(current&&[...jobs.keys()].some(c=>c.id===current.id)){modeSwitch.value=current?.conversationMode||'chat';conversationSlider.sync();return status('Wait for this chat response before switching modes.');}taskMode.value=modeSwitch.value;taskSlider.sync();sourceConversation=current?.id||null;byId('agent-prompt').value=byId('prompt').value;await open();if(sourceConversation)notice('Continuing with the recent saved messages from this chat.');};
 const presets=document.createElement('select');presets.setAttribute('aria-label','Saved agent');const presetWrap=document.createElement('div');presetWrap.className='agent-presets';presetWrap.append(document.createTextNode('Agent'),presets);form.prepend(presetWrap);
 const text=(tag,value,className)=>{const n=document.createElement(tag);n.textContent=value;if(className)n.className=className;return n;};
 const notice=value=>byId('agent-status').textContent=value;
 function controls(){
  const task=snapshot?.tasks.find(t=>t.id===selected);
  byId('agent-cancel').hidden=!running(task);byId('agent-send').disabled=submitting||!model.value||(taskMode.value!=='plan'&&!(taskMode.value==='research'&&snapshot?.researchAvailable)&&!byId('agent-connections').querySelector('input:checked'))||snapshot?.tasks.some(running);byId('agent-send').textContent=taskMode.value==='plan'?'Create plan ↑':taskMode.value==='research'?'Research ↑':'Start task ↑';
  byId('agent-new').hidden=!selected;form.hidden=!!selected;
 }
 function historyList(){
  list.replaceChildren();for(const task of snapshot?.tasks||[]){const b=text('button',task.prompt.slice(0,75)+(running(task)?' · '+task.state:''));b.type='button';b.classList.toggle('active',active&&task.id===selected);b.onclick=()=>open(task.id);list.append(b);}
  byId('agent-history-group').hidden=!allowed()||!snapshot?.tasks.length;
 }
 function draw(){
  historyList();controls();if(!active)return;
  const task=snapshot?.tasks.find(t=>t.id===selected),signature=JSON.stringify([task||null,snapshot?.approvals,snapshot?.connections]);
  if(task)notice(running(task)?'Saved to your account. You can leave this page while the task runs.':'Task saved to your account.');
  if(signature===lastRender)return;lastRender=signature;
  const content=byId('agent-messages');content.replaceChildren();
  if(!task){const intro=text('div','','agent-intro');intro.append(text('span','AGENT MODE','agent-eyebrow'),text('h1','A task. A little teamwork.'),text('p','Research a question with connected tools. Follow each step here, or come back to the saved result.'));content.append(intro);return;}
  content.append(text('div',task.prompt,'message user'));
  const progress=text('section','','agent-progress');progress.setAttribute('aria-label','Task progress');progress.append(text('h2',task.state==='running'?'Working on your task':task.state[0].toUpperCase()+task.state.slice(1)));
  const events=text('ol','');for(const event of task.events||[]){if(event.kind==='complete')continue;events.append(text('li',event.text));}if(!events.children.length)events.append(text('li',task.state==='queued'?'Waiting for an available worker':'No tools ran.'));progress.append(events);content.append(progress);
  for(const a of snapshot?.approvals||[]){if(a.task_id!==task.id)continue;const card=text('section','','agent-approval');card.append(text('h3','Review this action'),text('p',a.tool),text('pre',JSON.stringify(a.arguments,null,2)),text('p','These arguments will be sent to your connected service.'));for(const decision of ['approved','denied']){const b=text('button',decision==='approved'?'Approve once':'Deny');b.type='button';b.onclick=async()=>{for(const n of card.querySelectorAll('button'))n.disabled=true;try{await api('/api/agents/approvals/'+a.id,{decision});await refresh();}catch(e){notice(e.message);for(const n of card.querySelectorAll('button'))n.disabled=false;}};card.append(b);}content.append(card);}
  if(task.answer)content.append(text('div',task.answer,'message assistant'));
  if(task.state==='completed'){
   const actions=text('div','','agent-options');
   const download=text('button','Export report');download.type='button';download.onclick=()=>{const blob=new Blob([task.answer||''],{type:'text/markdown;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='thunderlink-task-'+task.id+'.md';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};actions.append(download);const save=text('button','Save document');save.type='button';save.onclick=async()=>{try{await window.ThunderLibrary.saveTask(task);}catch(e){notice(e.message);}};actions.append(save);
   const evidence=(task.events||[]).find(e=>e.kind==='evidence')?.sources;
   if(evidence?.length){const details=text('details','');details.append(text('summary','Source excerpts'));for(const source of evidence){details.append(text('h3',source.id+' · '+source.title),text('p',source.url+' · Snapshot '+source.snapshotDate),text('blockquote',source.text));}content.append(details);}
   const chat=text('button','Continue in chat');chat.type='button';chat.onclick=async()=>{chat.disabled=true;try{if(task.conversation_id&&[...jobs.keys()].some(c=>c.id===task.conversation_id))throw Error('Wait for the linked chat response before adding this result.');const result=await api('/api/agents/'+task.id+'/conversation',{});const index=tasks.findIndex(c=>c.id===result.conversation.id);if(index<0)tasks.unshift(result.conversation);else tasks[index]=result.conversation;selectConversation(result.conversation);}catch(e){notice(e.message);}finally{chat.disabled=false;}};actions.append(chat);
   if(task.mode==='plan'&&task.answer?.length<=8000){
    const choices=text('details','','agent-tools');choices.append(text('summary','Connections for execution'));for(const connection of snapshot.connections){const label=text('label','','agent-connection'),check=document.createElement('input');check.type='checkbox';check.value=connection.id;label.append(check,text('span',connection.label));choices.append(label);}actions.append(choices);
    const execute=text('button','Approve plan and start');execute.type='button';execute.disabled=snapshot.tasks.some(running);execute.onclick=async()=>{execute.disabled=true;try{const detail=await api('/api/agents/'+task.id);if(detail.task.answer!==task.answer)throw Error('Plan changed. Reload and review it.');const connections=[...choices.querySelectorAll('input:checked')].map(c=>c.value);if(!connections.length){choices.open=true;throw Error('Choose connections for this execution.');}const result=await api('/api/agents/'+task.id+'/execute',{digest:detail.task.plan.digest,connections});selected=result.id;lastRender='';await refresh();}catch(e){notice(e.message);}finally{execute.disabled=false;}};actions.append(execute);actions.append(text('small','Execution still requires approval for each connected tool.'));
   }
   content.append(actions);
  }
  if(['interrupted','failed','cancelled'].includes(task.state)){const recover=text('button','Prepare recovery plan');recover.type='button';recover.onclick=async()=>{recover.disabled=true;try{const result=await api('/api/agents/'+task.id+'/recovery-plan',{});selected=result.id;lastRender='';await refresh();}catch(e){notice(e.message);}finally{recover.disabled=false;}};content.append(recover);}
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
 function leave(){active=false;modeSwitch.value='chat';conversationSlider.sync();conversationSlider.close();taskSlider.close();pane.hidden=true;document.body.classList.remove('agent-mode');byId('agent-open').setAttribute('aria-pressed','false');if(location.pathname==='/agents')history.replaceState(null,'','/');historyList();}
 async function open(id=null){
  if(!allowed())return;if(window.thunderVoiceSubmitting||byId('voice-dialog').open)return status('End your voice conversation before opening Agent Mode.');
  active=true;selected=id;lastRender='';pane.hidden=false;document.body.classList.add('agent-mode');byId('agent-open').setAttribute('aria-pressed','true');history.replaceState(null,'','/agents');notice('Loading your tasks…');draw();byId('drawer-close').click();await refresh();
 }
 window.ThunderConversationMode={value:()=>allowed()&&modeSwitch.value!=='agent'?modeSwitch.value:'chat',restore:()=>{modeSwitch.value=current?.conversationMode||'chat';conversationSlider.sync();}};
 window.ThunderAgents={leave,open,refresh,sync(){
  window.ThunderConnections?.sync();
  conversationSlider.wrap.hidden=!allowed();byId('agent-open').hidden=!allowed();const accessKey=(user?.id||'')+':'+allowed();if(owner===accessKey)return;const requested=location.pathname==='/agents';owner=accessKey;epoch++;window.ThunderLibrary?.reset();snapshot=null;selected=null;sourceConversation=null;lastRender='';byId('agent-prompt').value='';presets.replaceChildren();byId('agent-connections').replaceChildren();delete byId('agent-connections').dataset.signature;model.replaceChildren();leave();if(allowed()){void refresh();if(requested)void open();}
 }};
 byId('agent-navigation').onclick=()=>byId('drawer-toggle').click();
 byId('agent-open').onclick=()=>{sourceConversation=null;return open();};byId('agent-new').onclick=()=>{sourceConversation=null;return open();};byId('agent-back').onclick=()=>{leave();render();};
 byId('agent-settings').onclick=()=>byId('account-menu').querySelector('[data-settings="connections"]').click();
 function applyPreset(){const a=snapshot?.agents?.find(a=>a.id===presets.value);if(a){model.value=a.model;for(const c of byId('agent-connections').querySelectorAll('input'))c.checked=a.connections.includes(c.value);}model.disabled=!!a;for(const c of byId('agent-connections').querySelectorAll('input'))c.disabled=!!a;controls();}presets.onchange=applyPreset;
 byId('agent-connections').onchange=controls;model.onchange=controls;
 byId('agent-cancel').onclick=async()=>{const id=selected;byId('agent-cancel').disabled=true;try{await api('/api/agents/'+id+'/cancel',{});await refresh();}catch(e){notice(e.message);}finally{byId('agent-cancel').disabled=false;}};
 form.onsubmit=async e=>{e.preventDefault();if(submitting)return;const prompt=byId('agent-prompt').value.trim();if(!prompt)return;submitting=true;controls();const token=epoch;try{const task=await api('/api/agents',{prompt,skill:window.ThunderActiveSkill||undefined,mode:taskMode.value,conversationId:sourceConversation||undefined,agent:presets.value||undefined,model:model.value,connections:[...byId('agent-connections').querySelectorAll('input:checked')].map(c=>c.value)});if(token!==epoch)return;selected=task.id;byId('agent-prompt').value='';lastRender='';await refresh();window.refreshUsage?.();}catch(e){if(token===epoch)notice(e.message);}finally{submitting=false;controls();}};
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();});
 setInterval(()=>{if(!document.hidden&&user&&(active||snapshot?.tasks.some(running)))void refresh();},3000);
 // app.js owns authentication; its render hook updates this view after sign-in/out.
 window.ThunderAgents.sync();
})();
