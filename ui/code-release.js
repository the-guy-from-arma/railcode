(()=>{
 const card=document.createElement('section');card.className='code-preview';card.setAttribute('aria-label','ThunderLink Code preview');
 const title=document.createElement('strong');title.textContent='ThunderLink Code';const note=document.createElement('span');note.textContent='Coming soon';const link=document.createElement('a');link.textContent='Download developer preview';link.hidden=true;
 const check=document.createElement('button');check.type='button';check.textContent='Check access';check.className='code-access-check';check.setAttribute('aria-label','Check ThunderLink Code download access');
 card.append(title,note,link,check);document.getElementById('install-app').before(card);
 let sequence=0;
 async function refresh(){const own=++sequence;try{const response=await fetch('/api/code-release',{cache:'no-store',credentials:'same-origin'});if(!response.ok)throw Error('Access check failed');const data=await response.json();if(own!==sequence)return;note.textContent=data.canDownload?'You’re invited':'Coming soon';link.hidden=!(data.canDownload&&data.available);link.href=data.release?.downloadPath||'/api/code-release/download';link.textContent='Download Windows · '+(data.release?.version||'');check.hidden=data.canDownload&&data.available;}catch{if(own===sequence){note.textContent='Unable to check access';link.hidden=true;check.hidden=false;}}}
 check.onclick=refresh;window.refreshCodeRelease=refresh;window.addEventListener('focus',refresh);window.addEventListener('online',refresh);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});setInterval(()=>{if(!document.hidden)refresh();},5000);refresh();
})();

// Announce a release once per signed-in account on this browser.
(()=>{
 const model='downburst::downburst:0.5',select=document.getElementById('chat-model');
 if(!select?.options)return;
 let checking=false,shown=false;
 async function announce(){
  if(checking||shown||document.hidden||document.querySelector('dialog[open]'))return;
  const option=[...select.options].find(o=>o.value===model&&!o.disabled);if(!option)return;
  checking=true;
  try{
   const response=await fetch('/api/auth/me',{credentials:'same-origin',cache:'no-store'});
   if(!response.ok)return;const {user:account}=await response.json();if(!account)return;
   const key='thunderlink.release.downburst-0.5.'+account.id;
   try{if(localStorage.getItem(key))return;}catch{}
   if(document.querySelector('dialog[open]')||document.hidden)return;
   const dialog=document.createElement('dialog');dialog.setAttribute('aria-labelledby','downburst-release-title');
   const title=document.createElement('h2');title.id='downburst-release-title';title.textContent='Meet Downburst 0.5';
   const copy=document.createElement('p');copy.textContent='Our flagship model is here for conversation, writing, code review and debugging—all in Chat.';
   const note=document.createElement('p');note.textContent='The first reply can take longer while the model warms up. Review important answers; AI can make mistakes.';
   const report=document.createElement('a');report.href='/testing#downburst';report.textContent='Read the benchmark results';
   const actions=document.createElement('div');actions.className='actions';
   const later=document.createElement('button');later.type='button';later.textContent='Not now';later.onclick=()=>dialog.close();
   const use=document.createElement('button');use.type='button';use.className='primary';use.textContent='Try Downburst';
   use.onclick=()=>{dialog.close();document.getElementById('new').click();select.value=model;select.dispatchEvent(new Event('change',{bubbles:true}));document.getElementById('prompt').focus();};
   actions.append(later,use);dialog.append(title,copy,note,report,actions);document.body.append(dialog);
   dialog.addEventListener('close',()=>{try{localStorage.setItem(key,'seen');}catch{}dialog.remove();},{once:true});
   dialog.showModal();shown=true;
  }catch{}finally{checking=false;}
 }
 new MutationObserver(announce).observe(select,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled']});
 window.addEventListener('focus',announce);document.addEventListener('visibilitychange',announce);setInterval(announce,10000);announce();
})();
