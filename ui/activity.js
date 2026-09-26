(function(root){
 const prefix='thunderlink-activity:v1:';
 const labels={queued:'Waiting in queue',request:'Request sent',waiting:'Waiting for the model',reasoning:'Preparing an answer',answer:'Writing the response',complete:'Response complete',stopped:'Response stopped',error:'Response interrupted',rejected:'Response could not start'};
 function create(model,now=Date.now()) {return {version:1,model:String(model||'').slice(0,120),started:now,elapsed:0,state:'request',steps:[{state:'request',at:0}]};}
 function advance(data,state,detail='',now=Date.now()){
  if(['complete','stopped','error','rejected'].includes(data.state))return;
  if(!Object.hasOwn(labels,state))return;
  const rank={request:0,queued:0,waiting:1,reasoning:2,answer:3};
  if(state===data.state||(rank[state]!==undefined&&rank[state]<(rank[data.state]??0)))return;
  data.elapsed=Math.max(0,Math.round((now-data.started)/1000));data.state=state;
  data.steps.push({state,at:data.elapsed,...(detail?{detail:String(detail).slice(0,500)}:{})});
 }
 function event(data,v,now=Date.now()){
  if(v.status==='queued'&&Number.isInteger(v.position)&&v.position>0){data.queuePosition=v.position;advance(data,'queued','Requests ahead: '+(v.position-1),now);}else if(v.status==='loading'||v.message?.content)delete data.queuePosition;
  if(v.routing&&typeof v.routing.label==='string'){
   data.model='ThunderLink Auto → '+v.routing.label.slice(0,120);
   if(data.steps.length<18)data.steps.push({state:'waiting',at:Math.max(0,Math.round((now-data.started)/1000)),detail:(v.routing.fallback?'Switched to ':'Selected ')+v.routing.label.slice(0,120)+(v.routing.category?' · '+v.routing.category:'')});
  }
  if(v.status==='reasoning')advance(data,'reasoning','',now);
  if(v.message?.thinking)advance(data,'reasoning','',now);
  if(v.message?.content)advance(data,'answer','',now);
  if(v.status==='loading'||v.status==='generating')advance(data,'waiting','The model may need to load before the first reply.',now);
 }
 function encode(data){return prefix+JSON.stringify(data);}
 function decode(text){try{if(!text.startsWith(prefix))return null;const d=JSON.parse(text.slice(prefix.length));if(d.version!==1||!Object.hasOwn(labels,d.state)||!Number.isFinite(d.started)||!Array.isArray(d.steps)||d.steps.length>20||d.steps.some(s=>!Object.hasOwn(labels,s.state)||!Number.isFinite(s.at)))return null;return d;}catch{return null;}}
 function mount(data,live=false){
  const el=document.createElement('details');el.className='response-activity';
  const summary=document.createElement('summary'),icon=document.createElement('span'),title=document.createElement('span'),time=document.createElement('span'),chevron=document.createElement('span');
  icon.className='activity-icon';icon.setAttribute('aria-hidden','true');title.className='activity-title';title.setAttribute('aria-live','polite');time.className='activity-time';chevron.className='activity-chevron';chevron.textContent='⌄';chevron.setAttribute('aria-hidden','true');summary.append(icon,title,time,chevron);el.append(summary);
  const body=document.createElement('div');body.className='activity-body';const model=document.createElement('p');model.className='activity-model';model.textContent=data.model;body.append(model);const list=document.createElement('ol');body.append(list);el.append(body);let count=-1;
  function update(){model.textContent=data.model;const terminal=['complete','stopped','error','rejected'].includes(data.state);el.dataset.state=data.state;icon.textContent=terminal?(data.state==='complete'?'✓':'○'):'◌';const label=data.state==='queued'?'Queued · position '+data.queuePosition:labels[data.state];if(title.textContent!==label)title.textContent=label;time.textContent=(live&&!terminal?Math.max(0,Math.round((Date.now()-data.started)/1000)):data.elapsed||0)+'s';if(count===data.steps.length)return;count=data.steps.length;list.replaceChildren();for(const step of data.steps){const li=document.createElement('li'),row=document.createElement('details'),head=document.createElement('summary');head.textContent=labels[step.state]+' · '+step.at+'s';row.append(head);const detail=document.createElement('p');detail.textContent=step.detail||({request:'Sent to '+data.model,reasoning:'The model is preparing its reply.',answer:'Answer text is arriving live.',complete:'The model finished its response.',stopped:'You stopped this response.',error:'The response did not finish.'}[step.state]||'Waiting for the first answer text.');row.append(detail);li.append(row);list.append(li);}}
  update();return {element:el,update};
 }
 const api={create,advance,event,encode,decode,mount};if(typeof module==='object'&&module.exports)module.exports=api;else root.ThunderActivity=api;
})(typeof window==='object'?window:globalThis);
