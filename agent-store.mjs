import {randomUUID} from 'node:crypto';
export async function agentStore(pool){
 await pool.query(`CREATE TABLE IF NOT EXISTS agent_tasks(
 id UUID PRIMARY KEY,user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 model TEXT NOT NULL,prompt TEXT NOT NULL,connections JSONB NOT NULL,
 state TEXT NOT NULL DEFAULT 'queued',events JSONB NOT NULL DEFAULT '[]',answer TEXT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
 ALTER TABLE agent_tasks ADD COLUMN IF NOT EXISTS config JSONB NOT NULL DEFAULT '{}';
 ALTER TABLE agent_tasks ADD COLUMN IF NOT EXISTS lease_until TIMESTAMPTZ;
 CREATE UNIQUE INDEX IF NOT EXISTS agent_plan_execution ON agent_tasks(user_id,(config->>'planTaskId')) WHERE config->>'planTaskId' IS NOT NULL;
 CREATE UNIQUE INDEX IF NOT EXISTS agent_one_active_per_user ON agent_tasks(user_id) WHERE state IN ('queued','running');`);
 return {
  async agentPending(){return Number((await pool.query("SELECT count(*) AS count FROM agent_tasks WHERE state IN ('queued','running')")).rows[0].count);},
  async agentCreate(user,input){
   const c=await pool.connect();try{
    await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(84731005)');
    if(!(await c.query('SELECT id FROM users WHERE id=$1 AND suspended=false FOR UPDATE',[user.id])).rowCount)throw Object.assign(Error('Please sign in again.'),{status:403});
    if(input.config?.planTaskId){
     const plan=(await c.query("SELECT answer,state,config FROM agent_tasks WHERE id=$1 AND user_id=$2 FOR UPDATE",[input.config.planTaskId,user.id])).rows[0];
     if(!plan||plan.state!=='completed'||plan.config.mode!=='plan'||plan.answer!==input.config.approvedPlan?.text)throw Object.assign(Error('Plan changed. Reload it before execution.'),{status:409});
     const prior=(await c.query("SELECT id,state FROM agent_tasks WHERE user_id=$1 AND config->>'planTaskId'=$2",[user.id,input.config.planTaskId])).rows[0];
     if(prior){await c.query('COMMIT');return prior;}
    }
    if(Number((await c.query("SELECT count(*) count FROM agent_tasks WHERE state IN ('queued','running')")).rows[0].count)>=30)throw Object.assign(Error('The task queue is busy. Please try again shortly.'),{status:429});
    const id=randomUUID();await c.query('INSERT INTO agent_tasks(id,user_id,model,prompt,connections,config) VALUES($1,$2,$3,$4,$5,$6)',[id,user.id,input.model,input.prompt.trim(),JSON.stringify(input.connections),JSON.stringify(input.config||{})]);
    await c.query('COMMIT');return {id,state:'queued'};
   }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  },
  async agentGet(user,id){return(await pool.query("SELECT id,model,prompt,connections,state,events,answer,config->>'mode' AS mode,config->>'conversationId' AS conversation_id,config->>'planTaskId' AS plan_task_id,created_at,updated_at FROM agent_tasks WHERE id=$1 AND user_id=$2",[id,user.id])).rows[0];},
  async agentList(user){return(await pool.query("SELECT id,model,prompt,state,events,answer,config->>'mode' AS mode,config->>'conversationId' AS conversation_id,config->>'planTaskId' AS plan_task_id,created_at FROM agent_tasks WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20",[user.id])).rows;},
  async agentConversation(user,id){
   const c=await pool.connect();try{
    await c.query('BEGIN');
    const task=(await c.query("SELECT * FROM agent_tasks WHERE id=$1 AND user_id=$2 AND state='completed' FOR UPDATE",[id,user.id])).rows[0];
    if(!task||!task.answer)throw Object.assign(Error('Completed task not found.'),{status:404});
    const delivered=task.config.resultConversation;
    let conversation=(await c.query('SELECT id,title,model,messages,revision FROM conversations WHERE id=$1 AND user_id=$2 FOR UPDATE',[delivered||task.config.conversationId||null,user.id])).rows[0];
    if(delivered){if(!conversation)throw Object.assign(Error('The result conversation was deleted.'),{status:404});await c.query('COMMIT');return conversation;}
    const additions=[{role:'user',content:task.prompt},{role:'assistant',content:task.answer}];
    if(conversation){
     if(conversation.messages.length+2>200)throw Object.assign(Error('This conversation is full. Start a new task conversation.'),{status:409});
     conversation=(await c.query('UPDATE conversations SET messages=messages || $3::jsonb,revision=revision+1,updated_at=now() WHERE id=$1 AND user_id=$2 RETURNING id,title,model,messages,revision',[conversation.id,user.id,JSON.stringify(additions)])).rows[0];
    }else{
     conversation=(await c.query('INSERT INTO conversations(id,user_id,title,model,messages) VALUES($1,$2,$3,$4,$5) RETURNING id,title,model,messages,revision',[randomUUID(),user.id,task.prompt.slice(0,100),task.model,JSON.stringify([...(task.config.history||[]),...additions])])).rows[0];
    }
    await c.query("UPDATE agent_tasks SET config=config || jsonb_build_object('resultConversation',$2::text) WHERE id=$1",[id,conversation.id]);
    await c.query('COMMIT');return conversation;
   }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  },
  async agentCancel(user,id){return(await pool.query("UPDATE agent_tasks SET state='cancelled',updated_at=now() WHERE id=$1 AND user_id=$2 AND state IN ('queued','running') RETURNING id",[id,user.id])).rowCount>0;},
  async agentClaim(){
   // An abandoned run is never replayed automatically: a tool may already have run.
   await pool.query("UPDATE agent_tasks SET state='interrupted',updated_at=now(),events=events || '[{\"kind\":\"interrupted\",\"text\":\"Worker lease expired. External actions were not replayed.\"}]'::jsonb WHERE state='running' AND COALESCE(lease_until,updated_at+interval '6 minutes')<now()");
   return(await pool.query("UPDATE agent_tasks SET state='running',updated_at=now(),lease_until=now()+interval '90 seconds' WHERE id=(SELECT id FROM agent_tasks WHERE state='queued' ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *")).rows[0];
  },
  async agentHeartbeat(id){return(await pool.query("UPDATE agent_tasks SET lease_until=now()+interval '90 seconds' WHERE id=$1 AND state='running' AND lease_until>now() RETURNING id",[id])).rowCount>0;},
  async agentOwner(task){return(await pool.query("SELECT u.id,u.email,u.role FROM users u JOIN agent_tasks t ON t.user_id=u.id WHERE t.id=$1 AND t.state='running' AND t.lease_until>now() AND u.suspended=false",[task.id])).rows[0];},
  async agentEvent(id,event){await pool.query("UPDATE agent_tasks SET events=events || $2::jsonb,updated_at=now() WHERE id=$1 AND state='running' AND lease_until>now()",[id,JSON.stringify([{...event,at:new Date().toISOString()}])]);},
  async agentFinish(id,state,answer){await pool.query("UPDATE agent_tasks SET state=$2,answer=$3,updated_at=now() WHERE id=$1 AND state='running' AND lease_until>now()",[id,state,answer]);}
 };
}
