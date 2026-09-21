(()=>{
 const $=id=>document.getElementById(id);let initialized=false,busy=false;
 const el=(tag,text,cls)=>{const node=document.createElement(tag);node.textContent=text;if(cls)node.className=cls;return node;};
 async function api(path,body){const r=await fetch(path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});const v=await r.json();if(!r.ok)throw Error(v.error||'Request failed');return v;}
 async function refresh(){
  if(busy)return;busy=true;
  try{
   const data=await api('/api/agents');$('workspace').hidden=false;
   $('status').textContent=data.configurationError?'Connection configuration needs attention.':!data.connections.length?'No MCP connections configured yet. Add approved connections in Railway to enable the pilot.':!data.models.length?'Choose a tested model in Railway AGENT_MODELS to enable tasks.':'Connections configured · read-only pilot';
   if(!initialized){
    for(const c of data.connections){const label=el('label','', 'connection'),check=document.createElement('input');check.type='checkbox';check.value=c.id;label.append(check,document.createTextNode(c.label),el('p',c.tools.join(' · ')||'No tools approved','hint'));$('connections').append(label);}
    for(const m of data.models){const option=el('option',m.label);option.value=m.name;$('model').append(option);}initialized=true;
   }
   $('start').disabled=!data.connections.length||!data.models.length||data.tasks.some(t=>['queued','running'].includes(t.state));
   const fragment=document.createDocumentFragment();
   for(const t of data.tasks){const card=el('article','', 'task');card.append(el('h3',t.prompt),el('p',t.state,'state'));const events=el('ol','');for(const e of t.events||[])if(e.kind!=='complete')events.append(el('li',e.text));card.append(events);if(t.answer)card.append(el('p',t.answer,'answer'));if(['queued','running'].includes(t.state)){const cancel=el('button','Stop task');cancel.type='button';cancel.onclick=async()=>{try{await api('/api/agents/'+t.id+'/cancel',{});await refresh();}catch(e){$('status').textContent=e.message;}};card.append(cancel);}fragment.append(card);}$('tasks').replaceChildren(fragment);
  }catch(e){$('status').textContent=e.message;}finally{busy=false;}
 }
 $('task-form').onsubmit=async e=>{e.preventDefault();$('start').disabled=true;try{await api('/api/agents',{model:$('model').value,prompt:$('prompt').value,connections:[...$('connections').querySelectorAll('input:checked')].map(c=>c.value)});$('prompt').value='';await refresh();}catch(e){$('status').textContent=e.message;$('start').disabled=false;}};
 void refresh();setInterval(()=>{if(!document.hidden)void refresh();},3000);
})();
