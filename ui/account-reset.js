(()=>{
 const params=new URLSearchParams(location.hash.slice(1));let token=params.get('reset');
 if(!token)return;
 window.accountResetActive=true;history.replaceState(null,'',location.pathname+location.search);
 const el=id=>document.getElementById(id),dialog=el('password-reset');dialog.showModal();
 let busy=false;
 function close(){if(busy)return;token=null;window.accountResetActive=false;el('reset-password').value='';el('reset-confirm').value='';dialog.close();if(!el('auth').open)el('auth').showModal();}
 el('reset-cancel').onclick=close;dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
 el('password-reset-form').onsubmit=async e=>{e.preventDefault();if(busy)return;if(el('reset-password').value!==el('reset-confirm').value){el('reset-error').textContent='The passwords do not match.';return;}busy=true;el('reset-submit').disabled=true;el('reset-cancel').disabled=true;
 try{const r=await fetch('/api/auth/reset',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,password:el('reset-password').value})});const v=await r.json();if(!r.ok)throw Error(v.error||'Could not set your password.');busy=false;close();el('auth-error').textContent='Password saved. Sign in with your account and new password.';}
 catch(e){el('reset-error').textContent=e.message;}finally{busy=false;el('reset-submit').disabled=false;el('reset-cancel').disabled=false;}}
})();
