(()=>{
 const select=document.getElementById('chat-model'),name=document.getElementById('model-name'),prompt=document.getElementById('prompt'),trigger=document.getElementById('model-trigger'),menu=document.getElementById('model-menu'),options=document.getElementById('model-options');
 function closeMenu(restore=false){menu.hidden=true;trigger.setAttribute('aria-expanded','false');if(restore)trigger.focus();}
 function positionMenu(){const rect=trigger.getBoundingClientRect(),view=window.visualViewport,left=view?.offsetLeft||0,top=view?.offsetTop||0,width=view?.width||innerWidth;menu.style.width=Math.min(280,width-24)+'px';menu.style.maxHeight=Math.max(100,Math.min(420,rect.top-top-20))+'px';menu.style.left=Math.max(left+12,Math.min(rect.right-menu.offsetWidth,left+width-menu.offsetWidth-12))+'px';menu.style.top=Math.max(top+12,rect.top-menu.offsetHeight-8)+'px';}
 function renderMenu(){options.replaceChildren();for(const option of select.options){if(!option.value||(option.disabled&&!option.dataset.comingSoon&&!option.dataset.unavailableForTraining))continue;const item=document.createElement('button');item.type='button';item.disabled=option.disabled;item.setAttribute('role','menuitemradio');item.setAttribute('aria-checked',String(option.value===select.value));item.tabIndex=-1;const text=document.createElement('span'),label=document.createElement('strong'),purpose=document.createElement('small'),check=document.createElement('span');const full=option.textContent,split=full.indexOf(' (');label.textContent=split<0?full:full.slice(0,split);purpose.textContent=(split<0?'':full.slice(split+1))+(option.dataset.unavailableForTraining?' · Unavailable for training':option.dataset.comingSoon?' · Coming soon':'');text.append(label,purpose);check.className='model-check';check.textContent=option.value===select.value?'✓':'';check.setAttribute('aria-hidden','true');item.append(text,check);item.addEventListener('click',()=>{if(select.disabled)return;select.value=option.value;select.dispatchEvent(new Event('change',{bubbles:true}));closeMenu(true);});options.append(item);}}
 function openMenu(last=false){if(trigger.disabled)return;renderMenu();menu.hidden=false;trigger.setAttribute('aria-expanded','true');positionMenu();const items=[...options.children].filter(item=>!item.disabled);(last?items.at(-1):items.find(item=>item.getAttribute('aria-checked')==='true')||items[0])?.focus({preventScroll:true});}
 trigger.addEventListener('click',()=>menu.hidden?openMenu():closeMenu());
 trigger.addEventListener('keydown',event=>{if(['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();openMenu(event.key==='ArrowUp');}});
 menu.addEventListener('keydown',event=>{const items=[...options.children],index=items.indexOf(document.activeElement);let next;if(event.key==='Escape'){event.preventDefault();closeMenu(true);return;}if(event.key==='Tab'){closeMenu(true);return;}if(event.key==='ArrowDown')next=(index+1)%items.length;if(event.key==='ArrowUp')next=(index-1+items.length)%items.length;if(event.key==='Home')next=0;if(event.key==='End')next=items.length-1;if(next!==undefined){event.preventDefault();items[next]?.focus();}});
 document.addEventListener('pointerdown',event=>{if(!menu.hidden&&!menu.contains(event.target)&&!trigger.contains(event.target))closeMenu();});
 window.addEventListener('resize',()=>closeMenu());
 window.visualViewport?.addEventListener('resize',()=>closeMenu());
 window.syncModelPicker=()=>{
  const full=select.selectedOptions[0]?.textContent||'Choose model';
  name.textContent=select.value?full.split(' (')[0]:'Choose model';
  select.title=full;
  trigger.disabled=select.disabled||![...select.options].some(option=>option.value&&!option.disabled);
  trigger.setAttribute('aria-label','Select model: '+full);
  if(!menu.hidden){if(trigger.disabled)closeMenu();else{renderMenu();positionMenu();}}
 };
 select.addEventListener('change',window.syncModelPicker);
 new MutationObserver(window.syncModelPicker).observe(select,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['disabled']});
 function resize(){prompt.style.height='auto';const max=parseFloat(getComputedStyle(prompt).maxHeight);prompt.style.height=Math.min(prompt.scrollHeight,max)+'px';}
 prompt.addEventListener('input',resize);
 window.resizeComposer=resize;
 window.addEventListener('resize',resize);
 document.getElementById('composer').addEventListener('submit',()=>requestAnimationFrame(resize));
 window.syncModelPicker();
})();
