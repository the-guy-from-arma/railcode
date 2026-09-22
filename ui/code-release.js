(()=>{
 const card=document.createElement('section');card.className='code-preview';card.setAttribute('aria-label','ThunderLink Code preview');
 const title=document.createElement('strong');title.textContent='ThunderLink Code';const note=document.createElement('span');note.textContent='Coming soon · Your coding companion';const link=document.createElement('a');link.textContent='Download developer preview';link.hidden=true;
 card.append(title,note,link);document.getElementById('install-app').before(card);
 let sequence=0;
 async function refresh(){const own=++sequence;try{const response=await fetch('/api/code-release',{cache:'no-store'});if(!response.ok)return;const data=await response.json();if(own!==sequence)return;link.hidden=!(data.canDownload&&data.available);link.href='/api/code-release/download';link.textContent='Download Windows preview · '+(data.release?.version||'');}catch{link.hidden=true;}}
 window.refreshCodeRelease=refresh;window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});setInterval(()=>{if(!document.hidden)refresh();},60000);refresh();
})();
