import {randomUUID} from 'node:crypto';
import {fileError,chunkText} from './file-extract.mjs';
const metadata='id,conversation_id,name,mime,bytes,kind,created_at';
export async function fileStore(pool){
 const client=await pool.connect();
 try{
  await client.query('BEGIN');await client.query('SELECT pg_advisory_xact_lock(84731004)');
  await client.query(`CREATE TABLE IF NOT EXISTS platform_migrations(version TEXT PRIMARY KEY,applied_at TIMESTAMPTZ NOT NULL DEFAULT now());
   CREATE TABLE IF NOT EXISTS conversation_files(id UUID PRIMARY KEY,user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,name TEXT NOT NULL,mime TEXT NOT NULL,bytes INT NOT NULL CHECK(bytes BETWEEN 1 AND 5242880),stored_bytes INT NOT NULL,kind TEXT NOT NULL,content BYTEA NOT NULL,image BYTEA,created_at TIMESTAMPTZ NOT NULL DEFAULT now());
   CREATE INDEX IF NOT EXISTS files_owner_conversation ON conversation_files(user_id,conversation_id);
   CREATE TABLE IF NOT EXISTS file_chunks(file_id UUID NOT NULL REFERENCES conversation_files(id) ON DELETE CASCADE,ordinal INT NOT NULL,text TEXT NOT NULL,PRIMARY KEY(file_id,ordinal));
   INSERT INTO platform_migrations(version) VALUES('002-conversation-files') ON CONFLICT DO NOTHING;`);
  await client.query('COMMIT');
 }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
 const totalLimit=Math.min(1024,Math.max(16,Number(process.env.FILES_STORAGE_LIMIT_MB)||128))*1024*1024;
 return {
  async listFiles(user,conversation){return (await pool.query(`SELECT ${metadata} FROM conversation_files WHERE user_id=$1 AND conversation_id=$2 ORDER BY created_at`,[user.id,conversation])).rows;},
  async putFile(user,conversation,file){
   const chunks=chunkText(file.text),image=file.image?Buffer.from(file.image,'base64'):null;
   const stored=file.content.length+(image?.length||0)+chunks.reduce((sum,c)=>sum+Buffer.byteLength(c.text),0);
   const c=await pool.connect();try{
    await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(84731005)');
    if(!(await c.query('SELECT id FROM users WHERE id=$1 AND suspended=false FOR UPDATE',[user.id])).rowCount)throw fileError('Please sign in again.',401);
    if(!(await c.query('SELECT id FROM conversations WHERE id=$1 AND user_id=$2 FOR UPDATE',[conversation,user.id])).rowCount)throw fileError('Conversation not found.',404);
    const {rows:[quota]}=await c.query('SELECT COALESCE(sum(stored_bytes),0)::bigint total,COALESCE(sum(stored_bytes) FILTER(WHERE user_id=$1),0)::bigint owned,count(*) FILTER(WHERE user_id=$1)::int files,count(*) FILTER(WHERE conversation_id=$2)::int attached FROM conversation_files',[user.id,conversation]);
    if(Number(quota.total)+stored>totalLimit)throw fileError('Attachment storage is full. Please try again later.',507);
    if(Number(quota.owned)+stored>20*1024*1024||quota.files>=20)throw fileError('Your file storage is full. Delete an attachment to free space.',413);
    if(quota.attached>=5)throw fileError('A conversation can have up to five attachments.',413);
    const id=randomUUID();const {rows:[saved]}=await c.query(`INSERT INTO conversation_files(id,user_id,conversation_id,name,mime,bytes,stored_bytes,kind,content,image) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING ${metadata}`,[id,user.id,conversation,file.name,file.mime,file.content.length,stored,file.kind,file.content,image]);
    if(chunks.length)await c.query('INSERT INTO file_chunks SELECT $1,ordinal,text FROM unnest($2::int[],$3::text[]) AS chunks(ordinal,text)',[id,chunks.map(c=>c.ordinal),chunks.map(c=>c.text)]);
    await c.query('COMMIT');return saved;
   }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  },
  async getFile(user,id){return (await pool.query('SELECT name,mime,content FROM conversation_files WHERE id=$1 AND user_id=$2',[id,user.id])).rows[0];},
  async deleteFile(user,id){return (await pool.query('DELETE FROM conversation_files WHERE id=$1 AND user_id=$2',[id,user.id])).rowCount;},
  async fileContext(user,conversation,ids){
   const files=(await pool.query('SELECT id,name,kind,image FROM conversation_files WHERE user_id=$1 AND conversation_id=$2 AND id=ANY($3::uuid[]) ORDER BY created_at',[user.id,conversation,ids])).rows;
   if(files.length!==ids.length)throw fileError('An attachment was removed or does not belong to this conversation.',404);
   const chunks=(await pool.query('SELECT file_id,ordinal,text FROM file_chunks WHERE file_id=ANY($1::uuid[]) ORDER BY ordinal',[files.map(f=>f.id)])).rows;
   return files.map(f=>({...f,chunks:chunks.filter(c=>c.file_id===f.id)}));
  }
 };
}
