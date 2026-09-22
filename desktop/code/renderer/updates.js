(()=>{
 const button=document.createElement('button');button.textContent='Check for updates';button.id='checkUpdates';document.querySelector('footer').prepend(button);
 let busy=false;
 async function check(manual=false){if(busy)return;busy=true;try{const update=await window.thunderCode.checkUpdates();button.textContent=update.available?(update.required?'Update required':'Update available')+' · '+update.version:manual?'Up to date · '+update.current:'Check for updates';button.dataset.available=String(update.available);button.title=update.available?'Open the ThunderLink AI developer download page':'Check the latest published Windows version';}catch{if(manual)button.textContent='Update check failed · Retry';}finally{busy=false;}}
 button.onclick=()=>button.dataset.available==='true'?window.thunderCode.openUpdates().catch(()=>{button.textContent='Could not open downloads';}):check(true);
 setTimeout(()=>check(),5000);setInterval(()=>check(),15*60*1000);window.addEventListener('focus',()=>check());
})();
