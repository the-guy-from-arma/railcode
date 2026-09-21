(()=>{
 if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));
 const button=document.getElementById('install-app'),dialog=document.getElementById('install-dialog');
 if(!button)return;
 let prompt=null;
 const standalone=matchMedia('(display-mode: standalone)');
 const update=()=>{button.hidden=standalone.matches||navigator.standalone===true;};
 standalone.addEventListener('change',update);update();
 window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();prompt=e;});
 window.addEventListener('appinstalled',()=>{prompt=null;button.hidden=true;});
 button.addEventListener('click',async()=>{
  if(prompt){const event=prompt;prompt=null;await event.prompt();await event.userChoice;return;}
  document.getElementById('install-instructions').textContent=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)?'In Safari, open Share (or the … menu), choose Add to Home Screen, and keep Open as Web App enabled if shown.':'Open your browser menu and choose Install app or Add to Home screen. If that option is unavailable, try Chrome, Edge or Safari.';
  dialog.showModal();
 });
 document.getElementById('install-close').onclick=()=>dialog.close();
})();
