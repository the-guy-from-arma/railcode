import {randomUUID} from 'node:crypto';
export async function agentStore(pool){
 await pool.query(`CREATE TABLE IF NOT EXISTS agent_tasks(
 id UUID PRIMARY KEY,user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 model TEXT NOT NULL,prompt TEXT NOT NULL,connections JSONB NOT NULL,
 state TEXT NOT NULL DEFAULT 'queued',events JSONB NOT NULL DEFAULT '[]',answer TEXT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
 ALTER TABLE agent_tasks ADD COLUMN IF NOT EXISTS config JSONB NOT NULL DEFAULT '{}';
 CREATE UNIQUE INDEX IF NOT EXISTS agent_one_active_per_user ON agent_tasks(user_id) WHERE state IN ('queued','running');`);
 return {
  async agentPending(){return Number((await pool.query("SELECT count(*) AS count FROM agent_tasks WHERE state IN ('queued','running')")).rows[0].count);},
  async agentCreate(user,input){
   const c=await pool.connect();try{
    await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(84731005)');
    if(!(await c.query('SELECT id FROM users WHERE id=$1 AND suspended=false FOR UPDATE',[user.id])).rowCount)throw Object.assign(Error('Please sign in again.'),{status:403});
    if(Number((await c.query("SELECT count(*) count FROM agent_tasks WHERE state IN ('queued','running')")).rows[0].count)>=30)throw Object.assign(Error('The task queue is busy. Please try again shortly.'),{status:429});
    const id=randomUUID();await c.query('INSERT INTO agent_tasks(id,user_id,model,prompt,connections,config) VALUES($1,$2,$3,$4,$5,$6)',[id,user.id,input.model,input.prompt.trim(),JSON.stringify(input.connections),JSON.stringify(input.config||{})]);
    await c.query('COMMIT');return {id,state:'queued'};
   }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  },
  async agentGet(user,id){return(await pool.query('SELECT id,model,prompt,connections,state,events,answer,created_at,updated_at FROM agent_tasks WHERE id=$1 AND user_id=$2',[id,user.id])).rows[0];},
  async agentList(user){return(await pool.query('SELECT id,model,prompt,state,events,answer,created_at FROM agent_tasks WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20',[user.id])).rows;},
  async agentCancel(user,id){return(await pool.query("UPDATE agent_tasks SET state='cancelled',updated_at=now() WHERE id=$1 AND user_id=$2 AND state IN ('queued','running') RETURNING id",[id,user.id])).rowCount>0;},
  async agentClaim(){
   // An abandoned run is never replayed automatically: a tool may already have run.
   await pool.query("UPDATE agent_tasks SET state='interrupted',updated_at=now() WHERE state='running' AND updated_at<now()-interval '6 minutes'");
   return(await pool.query("UPDATE agent_tasks SET state='running',updated_at=now() WHERE id=(SELECT id FROM agent_tasks WHERE state='queued' ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *")).rows[0];
  },
  async agentOwner(task){return(await pool.query("SELECT u.id,u.email,u.role FROM users u JOIN agent_tasks t ON t.user_id=u.id WHERE t.id=$1 AND t.state='running' AND u.suspended=false",[task.id])).rows[0];},
  async agentEvent(id,event){await pool.query("UPDATE agent_tasks SET events=events || $2::jsonb,updated_at=now() WHERE id=$1 AND state='running'",[id,JSON.stringify([{...event,at:new Date().toISOString()}])]);},
  async agentFinish(id,state,answer){await pool.query("UPDATE agent_tasks SET state=$2,answer=$3,updated_at=now() WHERE id=$1 AND state='running'",[id,state,answer]);}
 };
}
