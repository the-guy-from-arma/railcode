import {randomBytes,randomUUID} from 'node:crypto';
export async function adminStore(pool,{digest,hashPassword}){
 await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS suspended BOOLEAN NOT NULL DEFAULT false;
 ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_version INTEGER NOT NULL DEFAULT 0;
 CREATE TABLE IF NOT EXISTS model_locks(model TEXT PRIMARY KEY,locked BOOLEAN NOT NULL DEFAULT false,updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS password_resets(token_hash TEXT PRIMARY KEY,user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires_at TIMESTAMPTZ NOT NULL);
 CREATE TABLE IF NOT EXISTS admin_audit(id BIGSERIAL PRIMARY KEY,actor TEXT NOT NULL,action TEXT NOT NULL,target TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now());`);
 async function transaction(fn){const c=await pool.connect();try{await c.query('BEGIN');const result=await fn(c);await c.query('COMMIT');return result;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
 const audit=(c,actor,action,target)=>c.query('INSERT INTO admin_audit(actor,action,target) VALUES($1,$2,$3)',[actor,action,target]);
 const missing=()=>Object.assign(Error('Account not found'),{status:404});
 async function target(c,id){const row=(await c.query('SELECT id,email,suspended FROM users WHERE id=$1 FOR UPDATE',[id])).rows[0];if(!row)throw missing();return row;}
 async function revoke(c,id){await c.query('UPDATE users SET auth_version=auth_version+1 WHERE id=$1',[id]);await c.query('DELETE FROM sessions WHERE user_id=$1',[id]);await c.query('DELETE FROM password_resets WHERE user_id=$1',[id]);}
 return {
  async configureAdminPassword(email,password,ids,verifyPassword){
   if(!email||password.length<12||password.length>128||!ids.size)throw Error('Invalid administrator password configuration');
   return transaction(async c=>{const row=(await c.query('SELECT id,password_hash FROM users WHERE email=$1 FOR UPDATE',[email])).rows[0];if(!row||!ids.has(row.id))throw Error('Configured administrator login must match ADMIN_USER_IDS');if(await verifyPassword(password,row.password_hash))return false;await c.query('UPDATE users SET password_hash=$2 WHERE id=$1',[row.id,await hashPassword(password)]);await revoke(c,row.id);await audit(c,'railway-service','account.environment_password',row.id);return true;});
  },
  async adminUsers(search='',page=0){return(await pool.query('SELECT id,email,role,suspended,created_at FROM users WHERE email ILIKE $1 ORDER BY created_at DESC,id LIMIT 51 OFFSET $2',['%'+search+'%',page*50])).rows;},
  async adminCreate(email,actor){return transaction(async c=>{const id=randomUUID();await c.query('INSERT INTO users(id,email,password_hash) VALUES($1,$2,$3)',[id,email,await hashPassword(randomBytes(48).toString('hex'))]);await audit(c,actor,'account.create',id);return{id,email};});},
  async adminSuspend(id,suspended,actor){return transaction(async c=>{await target(c,id);await c.query('UPDATE users SET suspended=$2 WHERE id=$1',[id,suspended]);await revoke(c,id);await audit(c,actor,suspended?'account.suspend':'account.restore',id);});},
  async adminEmail(id,email,actor){return transaction(async c=>{await target(c,id);await c.query('UPDATE users SET email=$2 WHERE id=$1',[id,email]);await revoke(c,id);await audit(c,actor,'account.email',id);});},
  async adminDelete(id,confirmation,actor){return transaction(async c=>{const row=await target(c,id);if(row.email!==confirmation)throw Object.assign(Error('Type the account email to confirm deletion'),{status:400});await c.query('DELETE FROM users WHERE id=$1',[id]);await audit(c,actor,'account.delete',id);});},
  async adminReset(id,actor,minutes){return transaction(async c=>{const row=await target(c,id);if(row.suspended)throw Object.assign(Error('Restore this account before resetting its password'),{status:409});await revoke(c,id);const token=randomBytes(32).toString('hex');await c.query("INSERT INTO password_resets VALUES($1,$2,now()+$3*interval '1 minute')",[digest(token),id,minutes]);await audit(c,actor,'account.password_reset',id);return{token,expiresInMinutes:minutes};});},
  async resetPassword(token,password){const hash=await hashPassword(password);return transaction(async c=>{const id=(await c.query('SELECT user_id FROM password_resets WHERE token_hash=$1 AND expires_at>now()',[digest(token)])).rows[0]?.user_id;if(!id)return false;const row=await target(c,id);if(row.suspended)return false;const result=await c.query('DELETE FROM password_resets WHERE token_hash=$1 AND expires_at>now() RETURNING user_id',[digest(token)]);if(!result.rowCount)return false;await c.query('UPDATE users SET password_hash=$2 WHERE id=$1',[id,hash]);await revoke(c,id);await audit(c,id,'account.password_changed',id);return true;});},
  async lockedModels(){return new Set((await pool.query('SELECT model FROM model_locks WHERE locked=true')).rows.map(r=>r.model));},
  async modelLock(model,locked,actor){return transaction(async c=>{await c.query('INSERT INTO model_locks(model,locked) VALUES($1,$2) ON CONFLICT(model) DO UPDATE SET locked=excluded.locked,updated_at=now()',[model,locked]);await audit(c,actor,locked?'model.lock':'model.unlock',model);});},
  async adminAudit(){return(await pool.query('SELECT id,actor,action,target,created_at FROM admin_audit ORDER BY id DESC LIMIT 100')).rows;}
 };
}
