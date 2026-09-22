(()=>{
 const card=document.createElement('section');card.className='code-preview';card.setAttribute('aria-label','ThunderLink Code preview');
 const title=document.createElement('strong');title.textContent='ThunderLink Code';const note=document.createElement('span');note.textContent='Coming soon';const link=document.createElement('a');link.textContent='Download developer preview';link.hidden=true;
 const check=document.createElement('button');check.type='button';check.textContent='Check access';check.className='code-access-check';check.setAttribute('aria-label','Check ThunderLink Code download access');
 card.append(title,note,link,check);document.getElementById('install-app').before(card);
 let sequence=0;
 async function refresh(){const own=++sequence;try{const response=await fetch('/api/code-release',{cache:'no-store',credentials:'same-origin'});if(!response.ok)throw Error('Access check failed');const data=await response.json();if(own!==sequence)return;note.textContent=data.canDownload?'You’re invited':'Coming soon';link.hidden=!(data.canDownload&&data.available);link.href=data.release?.downloadPath||'/api/code-release/download';link.textContent='Download Windows · '+(data.release?.version||'');check.hidden=data.canDownload&&data.available;}catch{if(own===sequence){note.textContent='Unable to check access';link.hidden=true;check.hidden=false;}}}
 check.onclick=refresh;window.refreshCodeRelease=refresh;window.addEventListener('focus',refresh);window.addEventListener('online',refresh);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});setInterval(()=>{if(!document.hidden)refresh();},5000);refresh();
})();
