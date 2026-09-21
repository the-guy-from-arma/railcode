(()=>{
 const select=document.getElementById('chat-model'),name=document.getElementById('model-name'),prompt=document.getElementById('prompt');
 window.syncModelPicker=()=>{
  const full=select.selectedOptions[0]?.textContent||'Choose model';
  name.textContent=select.value?full.split(' (')[0]:'Choose model';
  select.title=full;
 };
 select.addEventListener('change',window.syncModelPicker);
 new MutationObserver(window.syncModelPicker).observe(select,{childList:true,subtree:true,characterData:true});
 function resize(){prompt.style.height='auto';const max=parseFloat(getComputedStyle(prompt).maxHeight);prompt.style.height=Math.min(prompt.scrollHeight,max)+'px';}
 prompt.addEventListener('input',resize);
 window.resizeComposer=resize;
 window.addEventListener('resize',resize);
 document.getElementById('composer').addEventListener('submit',()=>requestAnimationFrame(resize));
 window.syncModelPicker();
})();
