import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {canUseAgents} from './admin-api.mjs';
export const ACCESS_SCOPES=['tasks.read','library.read','knowledge.search'];
const hash=token=>createHash('sha256').update(token).digest('hex');
const fail=(message,status=400)=>Object.assign(Error(message),{status});
export async function developerAccessStore(pool){
 await pool.query(`CREATE TABLE IF NOT EXISTS developer_keys(id UUID PRIMARY KEY,user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,token_hash TEXT UNIQUE NOT NULL,label TEXT NOT NULL,scopes JSONB NOT NULL,expires_at TIMESTAMPTZ NOT NULL DEFAULT now()+interval '30 days',created_at TIMESTAMPTZ NOT NULL DEFAULT now());`);
 return {
  async accessKeys(user){return(await pool.query('SELECT id,label,scopes,expires_at FROM developer_keys WHERE user_id=$1 AND expires_at>now() ORDER BY created_at DESC',[user.id])).rows;},
  async accessKeyRevoke(user,id){return(await pool.query('DELETE FROM developer_keys WHERE id=$1 AND user_id=$2',[id,user.id])).rowCount>0;},
  async accessKeyCreate(user,label,scopes){
   if(typeof label!=='string'||!label.trim()||label.length>80||!Array.isArray(scopes)||!scopes.length||new Set(scopes).size!==scopes.length||scopes.some(s=>!ACCESS_SCOPES.includes(s)))throw fail('Choose a name and at least one supported scope.');
   const c=await pool.connect();try{await c.query('BEGIN');if(!(await c.query('SELECT id FROM users WHERE id=$1 AND suspended=false FOR UPDATE',[user.id])).rowCount)throw fail('Sign in again.',401);if(Number((await c.query('SELECT count(*) count FROM developer_keys WHERE user_id=$1 AND expires_at>now()',[user.id])).rows[0].count)>=20)throw fail('Revoke an existing key before creating another.',409);
    const token='tlk_'+randomBytes(32).toString('hex'),row=(await c.query('INSERT INTO developer_keys(id,user_id,token_hash,label,scopes) VALUES($1,$2,$3,$4,$5) RETURNING id,label,scopes,expires_at',[randomUUID(),user.id,hash(token),label.trim(),JSON.stringify(scopes)])).rows[0];await c.query('COMMIT');return {...row,token};
   }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  },
  async accessKeyUser(token){if(!/^tlk_[a-f0-9]{64}$/.test(token||''))return null;return(await pool.query('SELECT u.id,u.role,u.email,k.scopes,k.id AS key_id FROM developer_keys k JOIN users u ON u.id=k.user_id WHERE k.token_hash=$1 AND k.expires_at>now() AND u.suspended=false',[hash(token)])).rows[0]||null;}
 };
}
export function developerAccessRoute({db,knowledge}){return async({req,url,send})=>{
 const authorization=req.headers.authorization||'',owner=await db?.accessKeyUser(authorization.startsWith('Bearer ')?authorization.slice(7):'');
 if(!owner||!canUseAgents(owner))return send(401,{error:'A current developer API key is required.'});
 if(req.method!=='GET')return send(403,{error:'Developer keys are read-only. Submit and approve actions through ThunderLink.'});
 if(!await db.limit('developer-key:'+owner.key_id,120,3600))return send(429,{error:'API request limit reached.'});
 const suffix=url.pathname.slice('/api/developer/'.length),required=suffix==='tasks'||/^tasks\/[a-f0-9-]{36}$/.test(suffix)?'tasks.read':suffix==='library'?'library.read':suffix==='knowledge'?'knowledge.search':null;
 if(!required||!owner.scopes.includes(required))return send(403,{error:'This key does not permit that operation.'});
 if(suffix==='tasks')return send(200,{tasks:await db.agentList(owner)});
 if(suffix.startsWith('tasks/')){const task=await db.agentGet(owner,suffix.slice(6));return send(task?200:404,task?{task}:{error:'Task not found.'});}
 if(suffix==='library')return send(200,{items:await db.libraryList(owner)});
 const q=url.searchParams.get('q')||'';if(!q.trim()||q.length>800)return send(400,{error:'Enter a query of 1–800 characters.'});if(!knowledge?.configured)return send(503,{error:'Reference library unavailable.'});return send(200,await knowledge.search(q));
};}
