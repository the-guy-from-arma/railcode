(()=>{
 const drawer=document.getElementById('navigation-drawer'),toggle=document.getElementById('drawer-toggle'),close=document.getElementById('drawer-close'),backdrop=document.getElementById('drawer-backdrop'),page=document.getElementById('page-content'),mobile=matchMedia('(max-width:900px)');
 let opened=false,previousFocus=null;
 function setOpen(value,restore=true){
  if(value&&!opened)previousFocus=document.activeElement;
  opened=Boolean(value&&mobile.matches);
  document.body.classList.toggle('drawer-open',opened);
  toggle.setAttribute('aria-expanded',String(opened));
  backdrop.hidden=!opened;
  drawer.inert=mobile.matches&&!opened;
  page.inert=opened;
  if(opened){drawer.setAttribute('role','dialog');drawer.setAttribute('aria-modal','true');requestAnimationFrame(()=>{if(opened)close.focus({preventScroll:true});});}
  else{drawer.removeAttribute('role');drawer.removeAttribute('aria-modal');if(restore&&previousFocus?.isConnected)previousFocus.focus({preventScroll:true});previousFocus=null;}
 }
 drawer.addEventListener('transitionend',event=>{if(opened&&event.propertyName==='transform'&&!drawer.contains(document.activeElement))close.focus({preventScroll:true});});
 toggle.addEventListener('click',()=>setOpen(!opened));
 close.addEventListener('click',()=>setOpen(false));
 backdrop.addEventListener('click',()=>setOpen(false));
 drawer.addEventListener('click',e=>{if(!mobile.matches||!e.target.closest('nav button, a, #new, #account, #usage-open, #install-app'))return;setOpen(false,false);if(!document.querySelector('dialog[open]'))toggle.focus({preventScroll:true});});
 document.addEventListener('keydown',e=>{
  if(!opened)return;
  if(e.key==='Escape'){e.preventDefault();setOpen(false);}
  if(e.key==='Tab'){const focusable=[...drawer.querySelectorAll('button:not(:disabled),a[href],input,select,[tabindex="0"]')].filter(el=>el.getClientRects().length),first=focusable[0],last=focusable.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}
 });
 let start=null;
 drawer.addEventListener('touchstart',e=>{if(e.touches.length===1)start={x:e.touches[0].clientX,y:e.touches[0].clientY};},{passive:true});
 drawer.addEventListener('touchend',e=>{const end=e.changedTouches[0];if(start&&start.x-end.clientX>70&&Math.abs(start.y-end.clientY)<60)setOpen(false);start=null;},{passive:true});
 mobile.addEventListener('change',()=>setOpen(false));
 function viewport(){const v=window.visualViewport;if(v&&v.scale!==1)return;const h=v?.height||innerHeight;document.documentElement.style.setProperty('--app-height',h+'px');document.body.classList.toggle('keyboard-open',innerHeight-h>120);}
 window.visualViewport?.addEventListener('resize',viewport);
 window.addEventListener('resize',viewport);
 setOpen(false,false);viewport();
})();
