import {randomUUID} from 'node:crypto';
import {memoryError} from './memory.mjs';
const fields='id,title,content,revision,created_at,updated_at';
export async function memoryStore(pool){
 const migration=await pool.connect();
 try{
  await migration.query('BEGIN');await migration.query('SELECT pg_advisory_xact_lock(84731004)');
  await migration.query(`CREATE TABLE IF NOT EXISTS platform_migrations(version TEXT PRIMARY KEY,applied_at TIMESTAMPTZ NOT NULL DEFAULT now());
   CREATE TABLE IF NOT EXISTS memory_preferences(user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,enabled BOOLEAN NOT NULL DEFAULT false,revision INT NOT NULL DEFAULT 0);
   CREATE TABLE IF NOT EXISTS user_memories(id UUID PRIMARY KEY,user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,title TEXT NOT NULL CHECK(char_length(title) BETWEEN 1 AND 80),content TEXT NOT NULL CHECK(char_length(content) BETWEEN 1 AND 500),revision INT NOT NULL DEFAULT 0,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
   CREATE UNIQUE INDEX IF NOT EXISTS memories_owner_title ON user_memories(user_id,lower(title));
   INSERT INTO platform_migrations(version) VALUES('003-user-memory') ON CONFLICT DO NOTHING;`);
  await migration.query('COMMIT');
 }catch(e){await migration.query('ROLLBACK');throw e;}finally{migration.release();}
 async function write(user,operation){
  const c=await pool.connect();try{
   await c.query('BEGIN');
   if(!(await c.query('SELECT id FROM users WHERE id=$1 AND suspended=false FOR UPDATE',[user.id])).rowCount)throw memoryError('Please sign in again.',401);
   const result=await operation(c);await c.query('COMMIT');return result;
  }catch(e){await c.query('ROLLBACK');if(e.code==='23505')throw memoryError('A memory already uses that title. Edit it or choose another title.',409);throw e;}finally{c.release();}
 }
 return {
  async memorySnapshot(user){
   const {rows:[state]}=await pool.query(`SELECT COALESCE(p.enabled,false) enabled,COALESCE(p.revision,0) revision,COALESCE((SELECT jsonb_agg(m ORDER BY m.updated_at DESC,m.id) FROM (SELECT ${fields} FROM user_memories WHERE user_id=$1) m),'[]'::jsonb) memories FROM users u LEFT JOIN memory_preferences p ON p.user_id=u.id WHERE u.id=$1 AND u.suspended=false`,[user.id]);
   return state||{enabled:false,revision:0,memories:[]};
  },
  setMemoryEnabled(user,enabled,revision){return write(user,async c=>{
   const previous=(await c.query('SELECT revision FROM memory_preferences WHERE user_id=$1',[user.id])).rows[0]?.revision||0;
   if(previous!==revision)throw memoryError('Memory settings changed on another device. Reload and try again.',409);
   return (await c.query('INSERT INTO memory_preferences(user_id,enabled,revision) VALUES($1,$2,1) ON CONFLICT(user_id) DO UPDATE SET enabled=$2,revision=memory_preferences.revision+1 RETURNING enabled,revision',[user.id,enabled])).rows[0];
  });},
  createMemory(user,input){return write(user,async c=>{
   const {rows:[{count}]}=await c.query('SELECT count(*)::int count FROM user_memories WHERE user_id=$1',[user.id]);
   if(count>=50)throw memoryError('You can save up to 50 memories. Delete or update one first.',413);
   return (await c.query(`INSERT INTO user_memories(id,user_id,title,content) VALUES($1,$2,$3,$4) RETURNING ${fields}`,[randomUUID(),user.id,input.title,input.content])).rows[0];
  });},
  updateMemory(user,id,input,revision){return write(user,async c=>{
   const row=(await c.query('SELECT revision FROM user_memories WHERE id=$1 AND user_id=$2',[id,user.id])).rows[0];
   if(!row)throw memoryError('Memory not found.',404);
   if(row.revision!==revision)throw memoryError('This memory changed on another device. Reload and try again.',409);
   return (await c.query(`UPDATE user_memories SET title=$3,content=$4,revision=revision+1,updated_at=now() WHERE id=$1 AND user_id=$2 RETURNING ${fields}`,[id,user.id,input.title,input.content])).rows[0];
  });},
  deleteMemory(user,id){return write(user,async c=>(await c.query('DELETE FROM user_memories WHERE id=$1 AND user_id=$2',[id,user.id])).rowCount);},
  clearMemories(user){return write(user,c=>c.query('DELETE FROM user_memories WHERE user_id=$1',[user.id]));}
 };
}
