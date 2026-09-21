(()=>{
 const $=id=>document.getElementById(id),menu=$('account-menu'),dialog=$('settings-dialog');let menuOpen=false;
 $('account').setAttribute('aria-haspopup','true');$('account').setAttribute('aria-expanded','false');
 if(!menu.showPopover)menu.hidden=true;
 window.closeAccountMenu=()=>{menuOpen=false;if(menu.hidePopover)menu.hidePopover();else menu.hidden=true;$('account').setAttribute('aria-expanded','false');if(dialog.open)dialog.close();};
 window.toggleAccountMenu=()=>{if(menuOpen){window.closeAccountMenu();return;}const r=$('account').getBoundingClientRect();menu.style.left=Math.max(8,Math.min(r.left,innerWidth-248))+'px';menu.style.bottom=Math.max(8,innerHeight-r.top+8)+'px';menuOpen=true;if(menu.showPopover)menu.showPopover();else menu.hidden=false;$('account').setAttribute('aria-expanded','true');menu.querySelector('button').focus();};
 menu.addEventListener('toggle',e=>{menuOpen=e.newState==='open';$('account').setAttribute('aria-expanded',String(menuOpen));});
 document.addEventListener('click',e=>{if(menuOpen&&!menu.contains(e.target)&&!$('account').contains(e.target))window.closeAccountMenu();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&menuOpen){window.closeAccountMenu();$('account').focus();}});
 async function request(method='GET',body){const r=await fetch('/api/profile',{method,headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});const v=await r.json();if(!r.ok)throw Error(v.error||'Unable to load settings.');return v;}
 window.refreshProfileLabel=()=>{if(user)request().then(({profile})=>{if(user&&profile.displayName)$('account').textContent=profile.displayName;}).catch(()=>{});};
 async function open(section){
  if(menuOpen){if(menu.hidePopover)menu.hidePopover();else menu.hidden=true;menuOpen=false;}
  for(const panel of dialog.querySelectorAll('[data-section]'))panel.hidden=panel.dataset.section!==section;
  for(const b of dialog.querySelectorAll('[data-settings]'))b.setAttribute('aria-current',String(b.dataset.settings===section));
  $('settings-save').hidden=section==='help'||section==='memory';
  if(section==='memory')void window.loadMemorySettings?.();
  if(dialog.open)return;dialog.showModal();$('settings-status').textContent='Loading your settings…';$('settings-save').disabled=true;
  try{const {profile:p,email,connections}=await request();$('profile-name').value=p.displayName;$('profile-about').value=p.about;$('profile-instructions').value=p.instructions;$('profile-style').value=p.responseStyle;$('profile-email').textContent=email;$('settings-connections').replaceChildren();
   for(const c of connections){const label=document.createElement('label'),check=document.createElement('input'),description=document.createElement('small');check.type='checkbox';check.value=c.id;check.checked=p.connections.includes(c.id);description.textContent='Read-only documentation tools. Queries are sent to this service.';label.className='settings-connection';label.append(check,document.createTextNode(c.label),description);$('settings-connections').append(label);}
   if(!connections.length)$('settings-connections').textContent='No public connections are enabled yet.';
   $('settings-status').textContent='';$('settings-save').disabled=false;
  }catch(e){$('settings-status').textContent=e.message;}
 }
 document.querySelectorAll('[data-settings]').forEach(b=>b.onclick=()=>open(b.dataset.settings));
 $('settings-close').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{$('account').focus();if(location.pathname==='/settings')history.replaceState(null,'','/');});
 $('settings-form').onsubmit=async e=>{e.preventDefault();if(!dialog.querySelector('[data-section=memory]').hidden){window.saveMemory?.();return;}$('settings-save').disabled=true;try{const p={displayName:$('profile-name').value,about:$('profile-about').value,instructions:$('profile-instructions').value,responseStyle:$('profile-style').value,connections:[...$('settings-connections').querySelectorAll('input:checked')].map(c=>c.value)};await request('PUT',p);$('account').textContent=p.displayName||$('profile-email').textContent;$('settings-status').textContent='Saved to your account.';}catch(e){$('settings-status').textContent=e.message;}finally{$('settings-save').disabled=false;}};
 if(location.pathname==='/settings')void open('connections');
})();
