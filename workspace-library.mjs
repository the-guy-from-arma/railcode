import {randomUUID} from 'node:crypto';
import {canUseAgents} from './admin-api.mjs';
const fail=(message,status=400)=>Object.assign(Error(message),{status});
export async function workspaceLibraryStore(pool){
 const migration=await pool.connect();try{await migration.query('BEGIN');await migration.query('SELECT pg_advisory_xact_lock(84731007)');await migration.query(`CREATE TABLE IF NOT EXISTS workspace_items(id UUID PRIMARY KEY,user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,kind TEXT NOT NULL,title TEXT NOT NULL,content TEXT NOT NULL,revision INT NOT NULL DEFAULT 1,source JSONB NOT NULL DEFAULT '{}',updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
 CREATE INDEX IF NOT EXISTS workspace_items_owner ON workspace_items(user_id,updated_at DESC);
 CREATE TABLE IF NOT EXISTS workspace_item_versions(item_id UUID REFERENCES workspace_items(id) ON DELETE CASCADE,revision INT NOT NULL,title TEXT NOT NULL,content TEXT NOT NULL,source JSONB NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(item_id,revision));`);await migration.query('COMMIT');}catch(e){await migration.query('ROLLBACK');throw e;}finally{migration.release();}
 return {
  async libraryList(user){return(await pool.query('SELECT id,kind,title,content,revision,source FROM workspace_items WHERE user_id=$1 ORDER BY updated_at DESC LIMIT 100',[user.id])).rows;},
  async libraryGet(user,id){return(await pool.query('SELECT id,kind,title,content,revision,source FROM workspace_items WHERE user_id=$1 AND id=$2',[user.id,id])).rows[0];},
  async libraryHistory(user,id){return(await pool.query('SELECT v.revision,v.title,v.content,v.source,v.created_at FROM workspace_item_versions v JOIN workspace_items i ON i.id=v.item_id WHERE i.user_id=$1 AND i.id=$2 ORDER BY v.revision DESC LIMIT 30',[user.id,id])).rows;},
  async libraryDelete(user,id,revision){return(await pool.query('DELETE FROM workspace_items WHERE user_id=$1 AND id=$2 AND revision=$3',[user.id,id,revision])).rowCount>0;},
  async librarySave(user,input){const c=await pool.connect();try{
   await c.query('BEGIN');if(!(await c.query('SELECT id FROM users WHERE id=$1 AND suspended=false FOR UPDATE',[user.id])).rowCount)throw fail('Sign in again.',401);
   if(!input.id&&Number((await c.query('SELECT count(*) count FROM workspace_items WHERE user_id=$1',[user.id])).rows[0].count)>=100)throw fail('Library limit reached (100 items).',409);
   const item=input.id?(await c.query('UPDATE workspace_items SET title=$3,content=$4,revision=revision+1,updated_at=now() WHERE user_id=$1 AND id=$2 AND revision=$5 AND kind=$6 RETURNING *',[user.id,input.id,input.title,input.content,input.revision,input.kind])).rows[0]:(await c.query('INSERT INTO workspace_items(id,user_id,kind,title,content,source) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',[randomUUID(),user.id,input.kind,input.title,input.content,JSON.stringify(input.source||{})])).rows[0];
   if(!item)throw fail('Item changed or was deleted. Reload before saving.',409);
   await c.query('INSERT INTO workspace_item_versions(item_id,revision,title,content,source) VALUES($1,$2,$3,$4,$5)',[item.id,item.revision,item.title,item.content,JSON.stringify(item.source)]);
   await c.query('DELETE FROM workspace_item_versions WHERE item_id=$1 AND revision<=$2',[item.id,item.revision-30]);await c.query('COMMIT');delete item.user_id;return item;
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}},
  async librarySearch(user,q){return(await pool.query("SELECT id,title,model,left(messages::text,800) AS snippet FROM conversations WHERE user_id=$1 AND (strpos(lower(title),lower($2))>0 OR strpos(lower(messages::text),lower($2))>0) ORDER BY updated_at DESC LIMIT 30",[user.id,q])).rows;}
 };
}
export async function importSkill(input,fetcher=fetch){
 if(!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(input.repository||'')||!/^[a-f0-9]{40}$/.test(input.commit||'')||! /^[A-Za-z0-9_./-]+\.md$/.test(input.path||'')||input.path.split('/').some(p=>!p||p==='.'||p==='..'))throw fail('Use owner/repository, an exact 40-character commit and a Markdown file path.');
 async function read(file,max){const url='https://raw.githubusercontent.com/'+input.repository+'/'+input.commit+'/'+file.split('/').map(encodeURIComponent).join('/');const response=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(15000)});if(!response.ok)throw fail('Pinned file could not be retrieved.',502);let bytes=0,text='';const decoder=new TextDecoder();for await(const chunk of response.body){bytes+=chunk.length;if(bytes>max)throw fail('Pinned file exceeds import size limit.');text+=decoder.decode(chunk,{stream:true});}return text+decoder.decode();}
 const content=await read(input.path,12000);if(content.length>3000)throw fail('Skill instructions must fit within 3,000 characters.');
 // License is retained as provenance, not interpreted as an automatic reuse grant.
 const license=await read('LICENSE',40000).catch(()=>null);
 return {content,source:{repository:input.repository,commit:input.commit,path:input.path,license:license||'No root LICENSE retrieved. Review the repository terms before reuse.'}};
}
export function workspaceLibraryRoute({db,fetcher}){return async({req,user,json,send})=>{
 if(!user||!canUseAgents(user))return send(403,{error:'Developer access required.'});if(req.method!=='POST')return send(405,{error:'Use POST.'});
 try{const input=await json(req,140000);if(!await db.limit('library:'+user.id,120,3600))throw fail('Library request limit reached.',429);
  if(input.action==='keys')return send(200,{keys:await db.accessKeys(user)});
  if(input.action==='create-key')return send(200,{key:await db.accessKeyCreate(user,input.label,input.scopes)});
  if(input.action==='revoke-key'){if(!/^[a-f0-9-]{36}$/.test(input.id||''))throw fail('Invalid key.');return send(await db.accessKeyRevoke(user,input.id)?200:404,{ok:true});}
  if(input.action==='list')return send(200,{items:await db.libraryList(user)});
  if(input.action==='get'){if(!/^[a-f0-9-]{36}$/.test(input.id||''))throw fail('Invalid item.');const item=await db.libraryGet(user,input.id);return send(item?200:404,item?{item}:{error:'Item not found.'});}
  if(input.action==='search'){if(typeof input.query!=='string'||!input.query.trim()||input.query.length>200)throw fail('Enter a search of 1–200 characters.');return send(200,{conversations:await db.librarySearch(user,input.query)});}
  if(input.action==='import')return send(200,await importSkill(input,fetcher));
  if(['history','delete'].includes(input.action)){if(!/^[a-f0-9-]{36}$/.test(input.id||''))throw fail('Invalid item.');if(input.action==='history')return send(200,{versions:await db.libraryHistory(user,input.id)});if(!Number.isInteger(input.revision))throw fail('Invalid revision.');return send(await db.libraryDelete(user,input.id,input.revision)?200:409,{ok:true});}
  if(input.action!=='save')throw fail('Unknown library action.');
  if(!['document','skill'].includes(input.kind)||typeof input.title!=='string'||!input.title.trim()||input.title.length>120||typeof input.content!=='string'||input.content.length>(input.kind==='skill'?3000:64000))throw fail('Check the title and content size (skills: 3,000; documents: 64,000 characters).');
  if(input.id&&(!/^[a-f0-9-]{36}$/.test(input.id)||!Number.isInteger(input.revision)))throw fail('Invalid item revision.');
  // Source metadata is user-declared; never authority, credentials or executable code.
  const source=input.source&&typeof input.source==='object'&&!Array.isArray(input.source)&&JSON.stringify(input.source).length<=45000?input.source:{};
  return send(200,{item:await db.librarySave(user,{id:input.id,revision:input.revision,kind:input.kind,title:input.title.trim(),content:input.content,source})});
 }catch(e){if(e.status)return send(e.status,{error:e.message});throw e;}
};}
