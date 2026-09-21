(()=>{
 const dialog=document.getElementById('development-dialog');
 document.getElementById('development-info').addEventListener('click',()=>{dialog.showModal();document.getElementById('development-title').focus();});
 document.getElementById('development-close').addEventListener('click',()=>dialog.close());
})();
