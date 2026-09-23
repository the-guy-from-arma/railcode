import {AUTO_MODEL,AUTO_LABEL} from './auto-router.mjs';
import {presentation,validVersion} from './model-presentation.mjs';
import {validRole} from './operations-store.mjs';
import {legalPreview} from './legal-models.mjs';
export const adminIds=new Set((process.env.ADMIN_USER_IDS||'').split(',').map(s=>s.trim()).filter(Boolean));
export const adminLogin=(process.env.ADMIN_LOGIN_EMAIL||'').trim().toLowerCase();
export const isAdmin=user=>!!user&&adminIds.has(user.id);
export const canUseAgents=user=>!!user&&(isAdmin(user)||['dev','developer'].includes(user.role));
export const publicUser=user=>user?{id:user.id,email:user.email,role:user.role||'member',isAdmin:isAdmin(user),canUseAgents:canUseAgents(user),passwordManagedByRailway:!!process.env.ADMIN_PASSWORD&&isAdmin(user)&&user.email===adminLogin,...(user.suspended!==undefined?{suspended:user.suspended,created_at:user.created_at}:{})}:null;
export const validEmail=email=>typeof email==='string'&&email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
export const forcedLocks=new Set((process.env.LOCKED_MODELS||'').split(',').map(s=>s.trim()).filter(Boolean));
export const roleCanUse=(user,model,access)=>(!legalPreview(model)||canUseAgents(user))&&(isAdmin(user)||!access.has(model)||access.get(model).includes(user?.role||'member'));
export async function adminRoute({req,url,send,json,db,user,internal,approved,cancel,monitor,runtime}){
 if(!internal&&!isAdmin(user))return send(403,{error:'Administrator access required'});
 if(!db)return send(503,{error:'Account database unavailable'});
 const actor=user?.id||'railway-service';
 const managed=[...approved,{name:AUTO_MODEL,label:AUTO_LABEL}];
 const route=url.pathname.slice('/api/admin/'.length);
 if(req.method==='GET'&&route==='overview')return send(200,{...await db.overview(),runtime:runtime()});
 if(req.method==='GET'&&route==='infrastructure')return send(200,await monitor.snapshot());
 if(req.method==='GET'&&route==='logs')return send(200,await monitor.logs(url.searchParams.get('service'),url.searchParams.get('kind')||'runtime'));
 if(req.method==='GET'&&route==='roles')return send(200,{roles:await db.roles()});
 if(req.method==='GET'&&['requests','conversations'].includes(route)){const page=Math.max(0,Math.min(10000,Math.floor(Number(url.searchParams.get('page'))||0))),search=(url.searchParams.get('search')||'').slice(0,200);const items=await(route==='requests'?db.requestFeed(search,page):db.conversationFeed(search,page));return send(200,{items:items.slice(0,50),page,hasMore:items.length>50});}
 const inspection=route.match(/^(requests|conversations)\/([0-9a-f-]{36})$/);if(req.method==='GET'&&inspection){const item=await db.inspect(inspection[1]==='requests'?'request':'conversation',inspection[2],actor);return send(item?200:404,item||{error:'Not found'});}
 if(req.method==='GET'&&route==='accounts'){const page=Math.max(0,Math.min(10000,Number(url.searchParams.get('page'))||0));const users=await db.adminUsers((url.searchParams.get('search')||'').slice(0,254),Math.floor(page));return send(200,{users:users.slice(0,50).map(publicUser),hasMore:users.length>50,page});}
 if(req.method==='GET'&&route==='models'){const locks=await db.lockedModels(),access=db.modelAccess?await db.modelAccess():new Map(),settings=db.modelPresentation?await db.modelPresentation():new Map();const training=db.trainingModels?await db.trainingModels():new Set();return send(200,{models:managed.map(m=>({name:m.name,...presentation(m,settings),unavailableForTraining:training.has(m.name),locked:locks.has(m.name)||forcedLocks.has(m.name),environmentLocked:forcedLocks.has(m.name),roles:access.get(m.name)??null}))});}
 if(req.method==='GET'&&route==='audit')return send(200,{events:await db.adminAudit()});
 if(!['POST','DELETE'].includes(req.method))return send(405,{error:'Method not allowed'});
 const input=await json(req,4000);
 if(req.method==='POST'&&route==='model-training'){if(!managed.some(m=>m.name===input.model)||typeof input.unavailableForTraining!=='boolean')return send(400,{error:'Choose a model and a valid training availability setting.'});await db.setModelTraining(input.model,input.unavailableForTraining,actor);if(input.unavailableForTraining){cancel({model:input.model});if(input.model!==AUTO_MODEL)cancel({model:AUTO_MODEL});}return send(200,{ok:true});}
 if(req.method==='POST'&&route==='roles'){if(!validRole(input.id)||typeof input.label!=='string'||!input.label.trim()||input.label.length>40||!Number.isInteger(input.dailyLimit)||input.dailyLimit<1||input.dailyLimit>100000)return send(400,{error:'Use a role ID, a label, and a daily limit between 1 and 100,000.'});await db.saveRole(input.id,input.label.trim(),input.dailyLimit,actor);return send(200,{ok:true});}
 if(req.method==='POST'&&route==='model-presentation'){if(!approved.some(m=>m.name===input.model)||typeof input.comingSoon!=='boolean'||!validVersion(input.version))return send(400,{error:'Choose a model, Coming soon setting, and version such as 1 or 0.5.'});await db.saveModelPresentation(input.model,input.comingSoon,input.version,actor);if(input.comingSoon)cancel({model:input.model});return send(200,{ok:true});}
 if(req.method==='POST'&&route==='model-access'){const roles=await db.roles();if(!approved.some(m=>m.name===input.model)||(input.roles!==null&&(!Array.isArray(input.roles)||input.roles.length>100||input.roles.some(r=>!roles.some(x=>x.id===r)))))return send(400,{error:'Invalid model or roles'});await db.saveModelAccess(input.model,input.roles===null?null:[...new Set(input.roles)],actor);cancel({model:input.model});return send(200,{ok:true});}
 if(req.method==='POST'&&route==='models'){if(typeof input.locked!=='boolean'||!approved.some(m=>m.name===input.model))return send(400,{error:'Invalid model'});if(forcedLocks.has(input.model)&&!input.locked)return send(409,{error:'This model is locked by Railway LOCKED_MODELS. Remove that variable entry first.'});await db.modelLock(input.model,input.locked,actor);if(input.locked)cancel({model:input.model});return send(200,{ok:true});}
 if(req.method==='POST'&&route==='accounts'){if(!internal)return send(403,{error:'Account provisioning is available only through Railway administration'});const email=String(input.email||'').trim().toLowerCase();if(!email||(!validEmail(email)&&email!==adminLogin))return send(400,{error:'Invalid email'});return send(201,await db.adminCreate(email,actor));}
 const match=route.match(/^accounts\/([0-9a-f-]{36})(?:\/(suspension|email|reset|role))?$/);if(!match)return send(404,{error:'Not found'});
 const [,id,action]=match;
 if(action==='reset'&&process.env.ADMIN_PASSWORD&&adminIds.has(id)){const owner=(await db.adminUsers(adminLogin,0)).find(u=>u.id===id&&u.email===adminLogin);if(owner)return send(409,{error:'This administrator password is managed by Railway ADMIN_PASSWORD. Update that variable and redeploy to change it.'});}
 if(adminIds.has(id)&&!(action==='reset'&&(internal||user?.id===id)))return send(409,{error:'Administrator accounts are protected. Change their access through Railway ADMIN_USER_IDS.'});
 if(req.method==='DELETE'&&!action){await db.adminDelete(id,String(input.confirmEmail||''),actor);cancel({user:id});return send(200,{ok:true});}
 if(req.method!=='POST')return send(405,{error:'Method not allowed'});
 if(action==='role'){if(!(await db.roles()).some(r=>r.id===input.role))return send(400,{error:'Choose an existing role'});await db.assignRole(id,input.role,actor);cancel({user:id});return send(200,{ok:true});}
 if(action==='suspension'){if(typeof input.suspended!=='boolean')return send(400,{error:'Invalid suspension state'});await db.adminSuspend(id,input.suspended,actor);cancel({user:id});return send(200,{ok:true});}
 if(action==='email'){const email=String(input.email||'').trim().toLowerCase();if(!validEmail(email)||email===adminLogin)return send(400,{error:'Enter a valid, non-reserved email'});await db.adminEmail(id,email,actor);cancel({user:id});return send(200,{ok:true});}
 if(action==='reset'){const minutes=Math.max(5,Math.min(60,Number(process.env.ADMIN_RESET_TTL_MINUTES)||30));const reset=await db.adminReset(id,actor,minutes);cancel({user:id});return send(200,{resetUrl:'https://ai.thunderlink.online/#reset='+reset.token,expiresInMinutes:reset.expiresInMinutes});}
 return send(404,{error:'Not found'});
}
