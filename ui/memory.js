(()=>{
 const $=id=>document.getElementById(id);let state=null,editing=null,busy=false,generation=0;
 async function request(path='',method='GET',body){
  const response=await fetch('/api/memory'+path,{method,headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});
  const result=await response.json();if(!response.ok)throw Error(result.error||'Unable to manage memory.');return result;
 }
 function resetEditor(){editing=null;$('memory-title').value='';$('memory-content').value='';$('memory-save').textContent='Save memory';$('memory-cancel').hidden=true;}
 function lock(value){busy=value;$('memory-controls').disabled=value||!state;}
 function render(){
  $('memory-enabled').checked=!!state?.enabled;$('memory-count').textContent=(state?.memories.length||0)+' / 50 saved';
  $('memory-list').replaceChildren();
  for(const memory of state?.memories||[]){
   const card=document.createElement('article'),title=document.createElement('h4'),text=document.createElement('p'),actions=document.createElement('div');card.className='memory-item';title.textContent=memory.title;text.textContent=memory.content;actions.className='memory-actions';
   const edit=document.createElement('button');edit.type='button';edit.textContent='Edit';edit.setAttribute('aria-label','Edit memory '+memory.title);edit.onclick=()=>{if(busy)return;editing=memory;$('memory-title').value=memory.title;$('memory-content').value=memory.content;$('memory-save').textContent='Update memory';$('memory-cancel').hidden=false;$('memory-title').focus();};
   const remove=document.createElement('button');remove.type='button';remove.textContent='Delete';remove.setAttribute('aria-label','Delete memory '+memory.title);remove.onclick=()=>confirmDelete(memory);
   actions.append(edit,remove);card.append(title,text,actions);$('memory-list').append(card);
  }
  if(!state?.memories.length)$('memory-list').textContent='No memories saved. Add a short fact you want to keep.';
  $('memory-clear').hidden=!state?.memories.length;lock(busy);
 }
 window.clearMemorySettings=()=>{generation++;state=null;resetEditor();render();$('memory-status').textContent='';$('memory-delete-dialog').close();};
 window.loadMemorySettings=async()=>{
  const ticket=++generation;state=null;resetEditor();render();lock(true);$('memory-status').textContent='Loading memory…';
  try{const result=await request();if(ticket!==generation)return;state=result;render();$('memory-status').textContent='';}
  catch(e){if(ticket===generation)$('memory-status').textContent=e.message;}
  finally{if(ticket===generation)lock(false);}
 };
 async function change(operation){
  if(busy||!state)return;const ticket=generation;lock(true);$('memory-status').textContent='';
  try{await operation();const result=await request();if(ticket!==generation)return;state=result;resetEditor();render();$('memory-status').textContent='Saved to your account.';}
  catch(e){if(ticket===generation){$('memory-status').textContent=e.message;render();}}
  finally{if(ticket===generation)lock(false);}
 }
 $('memory-enabled').onchange=()=>{const enabled=$('memory-enabled').checked;void change(()=>request('/preferences','PUT',{enabled,revision:state.revision}));};
 window.saveMemory=()=>{
  const input={title:$('memory-title').value.trim(),content:$('memory-content').value.trim()};
  if(!input.title||!input.content){$('memory-status').textContent='Enter a title and a short fact first.';return;}
  const item=editing;void change(()=>request(item?'/'+item.id:'',item?'PUT':'POST',{...input,...(item?{revision:item.revision}:{})}));
 };
 $('memory-save').onclick=window.saveMemory;$('memory-cancel').onclick=resetEditor;
 function confirmDelete(memory){
  if(busy)return;const ticket=generation;
  $('memory-delete-title').textContent=memory?'Delete this memory?':'Delete all saved memories?';$('memory-delete-name').textContent=memory?.title||'All saved facts will be removed from your account.';
  $('memory-delete-confirm').onclick=()=>{if(ticket!==generation)return;$('memory-delete-dialog').close();void change(()=>request(memory?'/'+memory.id:'','DELETE',memory?undefined:{confirm:'delete-all-memories'}));};$('memory-delete-dialog').showModal();
 }
 $('memory-clear').onclick=()=>confirmDelete(null);$('memory-delete-cancel').onclick=()=>$('memory-delete-dialog').close();
 $('memory-reload').onclick=()=>{if(!busy)void window.loadMemorySettings();};
})();
