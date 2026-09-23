import {developerAccessStore} from './developer-access.mjs';
import {workspaceLibraryStore} from './workspace-library.mjs';
import {fileStore} from './file-store.mjs';
import {memoryStore} from './memory-store.mjs';
import {defaultProfile} from './profile.mjs';
import {connectionStore} from './connection-store.mjs';
import {agentStore} from './agent-store.mjs';
import {operationsStore} from './operations-store.mjs';
import pg from 'pg';
import {adminStore} from './admin-store.mjs';
import {randomBytes,randomUUID,scrypt as scryptCallback,timingSafeEqual,createHash} from 'node:crypto';
import {promisify} from 'node:util';
const scrypt=promisify(scryptCallback);
export const digest=value=>createHash('sha256').update(value).digest('hex');
export async function hashPassword(password){const salt=randomBytes(16).toString('hex');return salt+':'+(await scrypt(password,salt,64)).toString('hex');}
export async function verifyPassword(password,encoded){const [salt,hash]=encoded.split(':');const actual=await scrypt(password,salt,64);return timingSafeEqual(actual,Buffer.from(hash,'hex'));}
export async function accounts(connectionString){
 const pool=new pg.Pool({connectionString,max:8,connectionTimeoutMillis:10000});
 pool.on('error',e=>console.error('Database connection error:',e.code));
 await pool.query(`CREATE TABLE IF NOT EXISTS users(id UUID PRIMARY KEY,email TEXT UNIQUE NOT NULL,password_hash TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires_at TIMESTAMPTZ NOT NULL);
 CREATE TABLE IF NOT EXISTS conversations(id UUID PRIMARY KEY,user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,title TEXT NOT NULL,model TEXT NOT NULL,messages JSONB NOT NULL DEFAULT '[]',revision INT NOT NULL DEFAULT 0,updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE INDEX IF NOT EXISTS conversations_owner ON conversations(user_id,updated_at DESC);
 CREATE TABLE IF NOT EXISTS guest_trials(id TEXT PRIMARY KEY,used INTEGER NOT NULL DEFAULT 0 CHECK(used BETWEEN 0 AND 5));
 CREATE TABLE IF NOT EXISTS rate_limits(key TEXT PRIMARY KEY,count INT NOT NULL,expires_at TIMESTAMPTZ NOT NULL);`);
 const cleanup=setInterval(()=>pool.query('DELETE FROM sessions WHERE expires_at<now(); DELETE FROM rate_limits WHERE expires_at<now(); DELETE FROM password_resets WHERE expires_at<now()').catch(()=>{}),3600000);cleanup.unref();
 const management=await adminStore(pool,{digest,hashPassword});
 if(process.env.ADMIN_PASSWORD)await management.configureAdminPassword((process.env.ADMIN_LOGIN_EMAIL||'').trim().toLowerCase(),process.env.ADMIN_PASSWORD,new Set((process.env.ADMIN_USER_IDS||'').split(',').map(s=>s.trim()).filter(Boolean)),verifyPassword);
 const operations=await operationsStore(pool);
 const agents=await agentStore(pool);
 const connections=await connectionStore(pool);
 const library=await workspaceLibraryStore(pool);
 const accessKeys=await developerAccessStore(pool);
 const files=await fileStore(pool);
 const memory=await memoryStore(pool);
 await pool.query("CREATE TABLE IF NOT EXISTS user_profiles(user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,settings JSONB NOT NULL DEFAULT '{}')");
 const opsCleanup=setInterval(()=>operations.cleanupOperations().catch(()=>{}),3600000);opsCleanup.unref();
 return {
  async buildVersion(revision){
   if(!revision)return '0.0.0003';
   const c=await pool.connect();
   try{
    await c.query('BEGIN');
    await c.query('SELECT pg_advisory_xact_lock(84731003)');
    await c.query('CREATE TABLE IF NOT EXISTS app_builds(revision TEXT PRIMARY KEY,number INTEGER UNIQUE NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now())');
    const existing=(await c.query('SELECT number FROM app_builds WHERE revision=$1',[revision])).rows[0];
    const number=existing?.number??(await c.query('INSERT INTO app_builds(revision,number) SELECT $1,COALESCE(MAX(number)+1,3) FROM app_builds RETURNING number',[revision])).rows[0].number;
    await c.query('COMMIT');
    return '0.0.'+String(number).padStart(4,'0');
   }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  },
  ...agents,...connections,...library,...accessKeys,
  ...files,
  ...memory,
  async profile(user){return {...defaultProfile(),...(await pool.query('SELECT settings FROM user_profiles WHERE user_id=$1',[user.id])).rows[0]?.settings};},
  async saveProfile(user,settings){await pool.query('INSERT INTO user_profiles(user_id,settings) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET settings=excluded.settings',[user.id,JSON.stringify(settings)]);return settings;},
  ...operations,
  ...management,
  async limit(key,max,seconds){const {rows}=await pool.query(`INSERT INTO rate_limits(key,count,expires_at) VALUES($1,1,now()+$2*interval '1 second') ON CONFLICT(key) DO UPDATE SET count=CASE WHEN rate_limits.expires_at<now() THEN 1 ELSE rate_limits.count+1 END,expires_at=CASE WHEN rate_limits.expires_at<now() THEN excluded.expires_at ELSE rate_limits.expires_at END RETURNING count`,[key,seconds]);return rows[0].count<=max;},
  async guestCount(id){return (await pool.query('SELECT used FROM guest_trials WHERE id=$1',[id])).rows[0]?.used||0;},
  async consumeGuest(id){const {rows}=await pool.query('INSERT INTO guest_trials(id,used) VALUES($1,1) ON CONFLICT(id) DO UPDATE SET used=guest_trials.used+1 WHERE guest_trials.used<5 RETURNING used',[id]);return rows[0]?.used??null;},
  async register(email,password){const id=randomUUID();await pool.query('INSERT INTO users(id,email,password_hash) VALUES($1,$2,$3)',[id,email,await hashPassword(password)]);return{id,email,role:'member',auth_version:0};},
  async login(email,password){const {rows}=await pool.query('SELECT * FROM users WHERE email=$1',[email]);const row=rows[0];const fallback='00000000000000000000000000000000:'+ '00'.repeat(64);if(!await verifyPassword(password,row?.password_hash||fallback)||!row||row.suspended)return null;return{id:row.id,email:row.email,role:row.role,auth_version:row.auth_version};},
  async session(user){const c=await pool.connect();try{await c.query('BEGIN');const row=(await c.query('SELECT suspended,auth_version FROM users WHERE id=$1 FOR UPDATE',[user.id])).rows[0];if(!row||row.suspended||row.auth_version!==user.auth_version)throw Object.assign(Error('Account changed. Please sign in again.'),{status:401});const token=randomBytes(32).toString('hex');await c.query("INSERT INTO sessions VALUES($1,$2,now()+interval '30 days')",[digest(token),user.id]);await c.query('COMMIT');return token;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}},
  async user(token){if(!token||token.length>200)return null;return(await pool.query('SELECT u.id,u.email,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.suspended=false',[digest(token)])).rows[0]||null;},
  async logout(token){await pool.query('DELETE FROM sessions WHERE token_hash=$1',[digest(token)]);},
  async list(user){return(await pool.query('SELECT id,title,model,revision,updated_at FROM conversations WHERE user_id=$1 ORDER BY updated_at DESC LIMIT 200',[user.id])).rows;},
  async get(user,id){return(await pool.query('SELECT id,title,model,messages,revision,updated_at FROM conversations WHERE user_id=$1 AND id=$2',[user.id,id])).rows[0];},
  async create(user,title,model){const id=randomUUID();return(await pool.query('INSERT INTO conversations(id,user_id,title,model) VALUES($1,$2,$3,$4) RETURNING id,title,model,messages,revision',[id,user.id,title,model])).rows[0];},
  async save(user,id,input){return(await pool.query('UPDATE conversations SET title=$3,model=$4,messages=$5,revision=revision+1,updated_at=now() WHERE user_id=$1 AND id=$2 AND revision=$6 RETURNING revision',[user.id,id,input.title,input.model,JSON.stringify(input.messages),input.revision])).rows[0];},
  async remove(user,id){return(await pool.query('DELETE FROM conversations WHERE user_id=$1 AND id=$2',[user.id,id])).rowCount;},
  close:()=>{clearInterval(cleanup);clearInterval(opsCleanup);return pool.end();}
 };
}
