(()=>{
 const cache=new Map();let uploading=false,loaded=null;
 const list=document.getElementById('attachments'),picker=document.getElementById('file-input'),button=document.getElementById('attach-file');
 async function load(conversation){if(!conversation?.id)return [];const result=await api('/api/files?conversationId='+conversation.id);cache.set(conversation.id,result.files);return result.files;}
 window.chatAttachments=load;
 window.renderAttachments=()=>{
  const conversation=current;button.disabled=busy||uploading;button.title=user?'Attach files (5 MB each)':'Sign in to attach files';
  list.replaceChildren();if(!user){cache.clear();loaded=null;return;}
  if(conversation?.id&&loaded!==conversation.id){loaded=conversation.id;load(conversation).then(()=>{if(current===conversation)window.renderAttachments();}).catch(e=>{if(current===conversation)status(e.message);});}
  for(const file of cache.get(conversation?.id)||[]){
   const item=document.createElement('div');item.className='attachment-chip';const link=document.createElement('a');link.href='/api/files/'+file.id;link.download=file.name;link.textContent=file.name;link.title='Download '+file.name;
   const remove=document.createElement('button');remove.type='button';remove.textContent='×';remove.setAttribute('aria-label','Delete attachment '+file.name);remove.disabled=busy||uploading;
   remove.onclick=()=>{const dialog=document.getElementById('file-delete-dialog');document.getElementById('file-delete-name').textContent=file.name;dialog.showModal();document.getElementById('file-delete-confirm').onclick=async()=>{try{await api('/api/files/'+file.id,undefined,'DELETE');cache.set(conversation.id,(cache.get(conversation.id)||[]).filter(f=>f.id!==file.id));dialog.close();window.renderAttachments();}catch(e){status(e.message);}};};
   item.append(link,remove);list.append(item);
  }
 };
 document.getElementById('file-delete-cancel').onclick=()=>document.getElementById('file-delete-dialog').close();
 button.onclick=()=>{if(!user)return showAuth();picker.click();};
 picker.onchange=async()=>{
  const selected=[...picker.files];picker.value='';if(!selected.length||uploading)return;
  if(selected.length>5||selected.some(f=>f.size>5*1024*1024||!f.size))return status('Choose up to five files, no larger than 5 MB each.');
  uploading=true;let conversation=current;const ticket=navigation;button.disabled=true;
  try{
   if(!conversation){conversation=await api('/api/conversations',{title:'Attachments · '+selected[0].name.slice(0,100),model:$('chat-model').value});tasks.unshift(conversation);if(ticket===navigation){navigation++;selectConversation(conversation);}else renderTasks();}
   if(!conversation.id)throw Error('Save this conversation before attaching files.');
   for(const file of selected){
    if(current===conversation)status('Reading '+file.name+'…');
    const response=await fetch('/api/files?'+new URLSearchParams({conversationId:conversation.id,name:file.name}),{method:'POST',credentials:'same-origin',headers:{'Content-Type':file.type||'application/octet-stream'},body:file});const result=await response.json();if(!response.ok)throw Error(result.error||'Upload failed.');
    await load(conversation);if(current===conversation)window.renderAttachments();
   }
   if(current===conversation)status('Files are ready. Ask a question about them.');
  }catch(e){status(e.message);}finally{uploading=false;window.renderAttachments();}
 };
 window.filesUploading=()=>uploading;
 window.renderAttachments();
})();
