export const adminIds=new Set((process.env.ADMIN_USER_IDS||'').split(',').map(s=>s.trim()).filter(Boolean));
export const adminLogin=(process.env.ADMIN_LOGIN_EMAIL||'').trim().toLowerCase();
export const isAdmin=user=>!!user&&adminIds.has(user.id);
export const publicUser=user=>user?{id:user.id,email:user.email,isAdmin:isAdmin(user),passwordManagedByRailway:!!process.env.ADMIN_PASSWORD&&isAdmin(user)&&user.email===adminLogin,...(user.suspended!==undefined?{suspended:user.suspended,created_at:user.created_at}:{})}:null;
export const validEmail=email=>typeof email==='string'&&email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
export const forcedLocks=new Set((process.env.LOCKED_MODELS||'').split(',').map(s=>s.trim()).filter(Boolean));
export async function adminRoute({req,url,send,json,db,user,internal,approved,cancel}){
 if(!internal&&!isAdmin(user))return send(403,{error:'Administrator access required'});
 if(!db)return send(503,{error:'Account database unavailable'});
 const actor=user?.id||'railway-service';
 const route=url.pathname.slice('/api/admin/'.length);
 if(req.method==='GET'&&route==='accounts'){const page=Math.max(0,Math.min(10000,Number(url.searchParams.get('page'))||0));const users=await db.adminUsers((url.searchParams.get('search')||'').slice(0,254),Math.floor(page));return send(200,{users:users.slice(0,50).map(publicUser),hasMore:users.length>50,page});}
 if(req.method==='GET'&&route==='models'){const locks=await db.lockedModels();return send(200,{models:approved.map(m=>({name:m.name,label:m.label,locked:locks.has(m.name)||forcedLocks.has(m.name),environmentLocked:forcedLocks.has(m.name)}))});}
 if(req.method==='GET'&&route==='audit')return send(200,{events:await db.adminAudit()});
 if(!['POST','DELETE'].includes(req.method))return send(405,{error:'Method not allowed'});
 const input=await json(req,4000);
 if(req.method==='POST'&&route==='models'){if(typeof input.locked!=='boolean'||!approved.some(m=>m.name===input.model))return send(400,{error:'Invalid model'});if(forcedLocks.has(input.model)&&!input.locked)return send(409,{error:'This model is locked by Railway LOCKED_MODELS. Remove that variable entry first.'});await db.modelLock(input.model,input.locked,actor);if(input.locked)cancel({model:input.model});return send(200,{ok:true});}
 if(req.method==='POST'&&route==='accounts'){if(!internal)return send(403,{error:'Account provisioning is available only through Railway administration'});const email=String(input.email||'').trim().toLowerCase();if(!email||(!validEmail(email)&&email!==adminLogin))return send(400,{error:'Invalid email'});return send(201,await db.adminCreate(email,actor));}
 const match=route.match(/^accounts\/([0-9a-f-]{36})(?:\/(suspension|email|reset))?$/);if(!match)return send(404,{error:'Not found'});
 const [,id,action]=match;
 if(action==='reset'&&process.env.ADMIN_PASSWORD&&adminIds.has(id)){const owner=(await db.adminUsers(adminLogin,0)).find(u=>u.id===id&&u.email===adminLogin);if(owner)return send(409,{error:'This administrator password is managed by Railway ADMIN_PASSWORD. Update that variable and redeploy to change it.'});}
 if(adminIds.has(id)&&!(action==='reset'&&(internal||user?.id===id)))return send(409,{error:'Administrator accounts are protected. Change their access through Railway ADMIN_USER_IDS.'});
 if(req.method==='DELETE'&&!action){await db.adminDelete(id,String(input.confirmEmail||''),actor);cancel({user:id});return send(200,{ok:true});}
 if(req.method!=='POST')return send(405,{error:'Method not allowed'});
 if(action==='suspension'){if(typeof input.suspended!=='boolean')return send(400,{error:'Invalid suspension state'});await db.adminSuspend(id,input.suspended,actor);cancel({user:id});return send(200,{ok:true});}
 if(action==='email'){const email=String(input.email||'').trim().toLowerCase();if(!validEmail(email)||email===adminLogin)return send(400,{error:'Enter a valid, non-reserved email'});await db.adminEmail(id,email,actor);cancel({user:id});return send(200,{ok:true});}
 if(action==='reset'){const minutes=Math.max(5,Math.min(60,Number(process.env.ADMIN_RESET_TTL_MINUTES)||30));const reset=await db.adminReset(id,actor,minutes);cancel({user:id});return send(200,{resetUrl:'https://ai.thunderlink.online/#reset='+reset.token,expiresInMinutes:reset.expiresInMinutes});}
 return send(404,{error:'Not found'});
}
