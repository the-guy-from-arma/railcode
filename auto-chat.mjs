import {applyChatMode} from './chat-modes.mjs';
import {addKnowledge} from './knowledge-client.mjs';
import {once} from 'node:events';
import {AUTO_MODEL,classifyRequest,rankModels,boundedHistory} from './auto-router.mjs';
import {executeAuto} from './provider-stream.mjs';
import {identityMessages} from './identity.mjs';
import {personalize} from './profile.mjs';
import {roleCanUse} from './admin-api.mjs';
import {attachContext} from './file-extract.mjs';
import {memoryContext,addMemories} from './memory.mjs';

export function autoChat({db,approved,inventory,lockedModels,runs,capacity,fetchResponse,knowledge,acquire}) {
  return async ({input,user,session,res,send,attachments=null}) => {
    if(!user||!db)return send(403,{error:'Sign in to use ThunderLink Auto.'});
    if((await lockedModels()).has(AUTO_MODEL))return send(403,{code:'MODEL_TRAINING_UNAVAILABLE',error:'ThunderLink Auto is temporarily unavailable. Please choose another model.'});
    if(!Array.isArray(input.messages)||!input.messages.length||input.messages.length>500||input.messages.some(m=>!m||!['user','assistant'].includes(m.role)||typeof m.content!=='string'||m.images?.length)||input.messages.at(-1).role!=='user')return send(400,{error:'Send text messages and attach images through the file upload control.'});
    if(input.conversationId&&(typeof input.conversationId!=='string'||!/^[0-9a-f-]{36}$/.test(input.conversationId)||!await db.get(user,input.conversationId)))return send(404,{error:'Conversation not found'});
    const scope=input.conversationId?user.id+':'+input.conversationId:user.id;
    if(runs.hasUser?runs.hasUser(user.id):runs.has(scope))return send(409,{code:'CHAT_ACTIVE',error:'You already have an active or queued request. Wait for it to finish or stop it before sending another.'});
    if(runs.size>=capacity)return send(429,{code:'MODEL_BUSY',error:'Chat is busy. Please try again shortly.'});
    const run=runs.start(user.id,AUTO_MODEL,scope),signal=AbortSignal.any([run.controller.signal,AbortSignal.timeout(1500000)]);
    res.once('close',()=>run.stop());let releaseSlot,queued=false,queuedEvent,heartbeat,requestId,output='',lastProgress=0,progress=Promise.resolve();
    try {
      const mode=input.conversationMode||'chat',category=attachments?.images.length?'vision':mode==='plan'?'planning':mode==='research'?'research':classifyRequest(input.messages),snapshot=await inventory.get(),locks=await lockedModels(),access=await db.modelAccess();
      signal.throwIfAborted();const currentUser=await db.user(session);if(!currentUser)return send(401,{error:'Please sign in again.'});
      const candidates=rankModels(approved,{category,installed:new Set(snapshot.models.map(m=>m.name)),locks,permitted:name=>roleCanUse(currentUser,name,access)});
      if(!candidates.length)return send(503,{error:'No permitted model is available for Auto right now. Please try again shortly.'});
      const profile=await db.profile(currentUser);
      const references=knowledge?await knowledge.context(input.messages,{live:mode==='research'}):[];
      const prepare=async model=>{
        const memories=await memoryContext(db,currentUser,input.messages);
        const base=addMemories(personalize(identityMessages([],{label:model.label,inputMode:input.inputMode==='voice'?'voice':'text',catalog:candidates}),profile),memories);
        // Bounded character budget is a conservative heuristic, not exact tokenization.
        const budget=Math.max(1000,Math.min(16000,(model.contextLimit-model.outputLimit)*3)-JSON.stringify(base).length);
        const referenceSize=references.length?5500:0;
        const attachmentSize=attachments?JSON.stringify(attachments.excerpts).length+500:0;
        const history=attachContext(boundedHistory(input.messages,Math.max(1000,budget-attachmentSize-referenceSize)),attachments);
        if(history.length<input.messages.length)base[0].content+=' Earlier conversation turns were omitted to fit this model. Ask for missing context if needed.';
        if(category==='research'&&!references.length)base[0].content+=' No relevant sources were retrieved for this request. Do not claim a successful search or verification without supplied live evidence.';
        return applyChatMode(addKnowledge([...base,...history],references),mode,references);
      };
      await prepare(candidates[0]); // Reject an oversized latest message before consuming quota.
      if(!await db.consumeChat(currentUser,await db.roleLimit(currentUser)))return send(429,{error:'Your fair-use request allowance is used up. Check Usage for the reset time.'});
      if(input.stream===true){res.writeHead(200,{'Content-Type':'application/x-ndjson','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'});res.flushHeaders();}
      const emit=async event=>{if(input.stream===true&&!res.destroyed&&!res.write(JSON.stringify(event)+'\n'))await once(res,'drain',{signal});};
      heartbeat=setInterval(()=>{if(input.stream===true&&!res.destroyed)res.write(JSON.stringify(queued?(queuedEvent||{status:'queued',position:1}):{status:'loading'})+'\n');},10000);
      const result=await executeAuto({candidates,signal,prepare,fetchResponse,firstResponseMs:attachments?.images.length?90000:45000,
        authorize:async model=>{const actor=await db.user(session);if(!actor)throw Object.assign(Error('Please sign in again.'),{status:401});return !(await lockedModels()).has(model.name)&&roleCanUse(actor,model.name,await db.modelAccess());},
        onAttempt:async(model,attempt,messages)=>{
          run.model=model.name;queued=true;try{releaseSlot=await acquire?.(model.name,signal,event=>{queuedEvent=event;if(input.stream===true&&!res.destroyed)res.write(JSON.stringify(event)+'\n');});}finally{queued=false;}await emit({status:'loading'});output='';lastProgress=0;requestId=await db.beginRequest(currentUser,{model:model.name,messages,conversationId:input.conversationId,routing:{mode:'auto',category,attempt,fallback:attempt>1}});
          console.log(JSON.stringify({event:'auto.route',requestId,model:model.label,category,attempt}));
        },
        onEvent:async event=>{
          if(event.routing)event.routing={...event.routing,category,requestId};
          if(event.message?.content){output+=event.message.content;if(Date.now()-lastProgress>2000){lastProgress=Date.now();const id=requestId,text=output;progress=progress.then(()=>db.progressRequest(id,text)).catch(()=>{});}}
          await emit(event);
        },
        onFinish:async(model,result)=>{releaseSlot?.();releaseSlot=null;await progress;if(requestId)try{await db.finishRequest(requestId,result);}catch(e){console.error('Auto usage recording failed:',e.code||e.name);}requestId=null;},
      });
      if(input.stream===true)res.end();else send(200,{message:{role:'assistant',content:output},done:true,routing:{label:result.label,category,attempt:result.attempt}});
    } catch(error) {
      const message=signal.aborted?'The response timed out or was stopped.':error.status?error.message:'Auto could not finish this response. Please try again or select a model.';
      if(!res.destroyed){if(res.headersSent){res.write(JSON.stringify({error:message})+'\n');res.end();}else send(error.status||503,{error:message});}
    } finally {releaseSlot?.();clearInterval(heartbeat);run.stop();}
  };
}
