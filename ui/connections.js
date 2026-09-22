(()=>{
 const root=()=>document.getElementById('settings-connections');let epoch=0,account;
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
 const button=(label,fn,cls)=>{const b=el('button',label,cls);b.type='button';b.onclick=async()=>{b.disabled=true;try{await fn();}catch(e){status(e.message);}finally{b.disabled=false;}};return b;};
 const status=s=>{const n=document.getElementById('connections-status');if(n)n.textContent=s;};
 const field=(parent,title,type='text',value='')=>{const l=el('label',title),n=el(type==='textarea'?'textarea':'input');if(type!=='textarea')n.type=type;n.value=value;l.append(n);parent.append(l);return n;};
 const request=async(path,method='GET',body)=>{const r=await fetch(path,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});const v=await r.json();if(!r.ok)throw Error(v.error||'Unable to save changes.');return v;};
 const choices=(parent,title,items,value)=>{const l=el('label',title),s=el('select');for(const [v,t]of items){const o=el('option',t);o.value=v;s.append(o);}s.value=value||items[0]?.[0]||'';l.append(s);parent.append(l);return s;};
 const checks=(parent,items,values=[])=>{const nodes=[];for(const item of items){const l=el('label',null,'connection-check'),c=el('input');c.type='checkbox';c.value=item.id;c.checked=values.includes(item.id);l.append(c,el('span',item.label));parent.append(l);nodes.push(c);}return()=>nodes.filter(c=>c.checked).map(c=>c.value);};
 async function load(){
  const current=++epoch,owner=user?.id;
  if(!owner){root().replaceChildren(el('p','Sign in to manage your connections.'));return;}
  root().replaceChildren(el('p','Loading your connections…'));
  try{
   const [data,agents]=await Promise.all([request('/api/connections'),request('/api/agents')]);if(current!==epoch||user?.id!==owner)return;
   const r=root();r.replaceChildren();const notice=el('p','','connection-status');notice.id='connections-status';notice.setAttribute('role','status');r.append(notice);
   const toolbar=el('div',null,'connection-actions');toolbar.append(button('Add connection',()=>editor()),button('GitHub',()=>editor({label:'GitHub',url:'https://api.githubcopilot.com/mcp/',auth:'bearer'})),button('Import from GitHub / JSON',()=>importer()));r.append(toolbar);
   const editorHost=el('div');r.append(editorHost);
   function editor(preset={}){
    editorHost.replaceChildren();const box=el('div',null,'connection-card');box.append(el('h4','Connect a service'));const name=field(box,'Name','text',preset.label||''),url=field(box,'Remote MCP URL','url',preset.url||'');name.maxLength=80;url.placeholder='https://your-service.example/mcp';const auth=choices(box,'Authentication',[['none','No authentication'],['bearer','Personal access token'],['oauth','Sign in with OAuth']],preset.auth||'none'),token=field(box,'Access token','password');token.autocomplete='off';token.maxLength=8000;
    const help=el('p','Use a public HTTPS MCP endpoint. For GitHub, use a fine-grained personal access token limited to the repositories and permissions you need.','settings-note');box.append(help);if(preset.label==='GitHub'){const a=el('a','Create a GitHub token');a.href='https://github.com/settings/personal-access-tokens/new';a.target='_blank';a.rel='noopener noreferrer';box.append(a);}auth.onchange=()=>{token.parentElement.hidden=auth.value!=='bearer';};auth.onchange();
    box.append(el('p','OAuth uses the service’s supported discovery and client registration. If it requires a pre-registered app, use its access-token option instead.','settings-note'));
    box.append(button('Save connection',async()=>{const body={label:name.value,url:url.value,auth:auth.value,token:token.value};token.value='';await request('/api/connections','POST',body);await load();}),button('Cancel',()=>editorHost.replaceChildren()));editorHost.append(box);name.focus();
   }
   function importer(){
    editorHost.replaceChildren();const box=el('div',null,'connection-card');box.append(el('h4','Import a connection configuration'));const github=field(box,'GitHub file URL','url'),token=field(box,'Repository token (private repositories only)','password'),config=field(box,'Or paste MCP JSON','textarea');token.autocomplete='off';config.rows=5;config.placeholder='{"mcpServers":{"My service":{"url":"https://example.com/mcp"}}}';box.append(el('p','Remote endpoints only. Repository commands, environment variables, and secrets are not imported or executed.','settings-note'));const preview=el('div');box.append(button('Review import',async()=>{const body=github.value.trim()?{github:github.value.trim(),token:token.value}:{config:JSON.parse(config.value)};token.value='';const v=await request('/api/connections/import','POST',body);preview.replaceChildren();if(v.source)preview.append(el('p',v.source.repository+' · '+v.source.commit.slice(0,12),'settings-note'));for(const c of v.connections){const row=el('div',null,'connection-card');row.append(el('strong',c.label),el('p',c.url),button('Add this connection',async()=>{await request('/api/connections','POST',c);await load();}));preview.append(row);}}),button('Cancel',()=>editorHost.replaceChildren()),preview);editorHost.append(box);
   }
   if(!data.connections.length)r.append(el('p','No connections yet. Add GitHub or a remote MCP server to get started.','connection-empty'));
   for(const c of data.connections){
    const card=el('article',null,'connection-card'),heading=el('div',null,'connection-heading');heading.append(el('h4',c.label),el('span',c.enabled?'Enabled':'Not enabled','connection-badge'));card.append(heading,el('p',c.url,'connection-endpoint'));
    const actions=el('div',null,'connection-actions');actions.append(button(c.auth==='oauth'?'Sign in / reconnect':'Discover tools',async()=>{const v=await request('/api/connections/'+c.id+(c.auth==='oauth'?'/authorize':'/test'),'POST',{});if(v.authorizationUrl){location.assign(v.authorizationUrl);return;}await load();}));
    actions.append(button('Disconnect',async()=>{await request('/api/connections/'+c.id+'/disconnect','POST',{});await load();}),button('Remove',async()=>{if(!confirm('Remove '+c.label+' and its saved credentials?'))return;await request('/api/connections/'+c.id,'DELETE');await load();}));card.append(actions);
    if(c.tools.length){const details=el('details');details.append(el('summary',c.grants.length+' tools selected · manage permissions'));const list=el('div',null,'connection-tool-list'),selected=checks(list,c.tools.map(t=>({id:t.name,label:t.name+' — '+t.description})),c.grants);details.append(el('p','Choose up to 20 tools. Every action still asks for your approval.','settings-note'),list);const enabled=field(details,'Enable this connection','checkbox');enabled.checked=c.enabled;details.append(button('Save permissions',async()=>{await request('/api/connections/'+c.id,'PUT',{revision:c.revision,grants:selected(),enabled:enabled.checked});await load();}));card.append(details);}r.append(card);
   }
   r.append(el('h3','Your agents'),el('p','Save a model, instructions, and connections for recurring kinds of work.','settings-note'));
   const agentEditor=el('div');r.append(button('Create agent',()=>editAgent()),agentEditor);
   function editAgent(a={}){agentEditor.replaceChildren();const box=el('div',null,'connection-card'),name=field(box,'Agent name','text',a.name||''),instructions=field(box,'Instructions','textarea',a.instructions||'');name.maxLength=80;instructions.maxLength=3000;instructions.rows=4;const model=choices(box,'Model',agents.models.map(m=>[m.name,m.label]),a.model),list=el('div'),selected=checks(list,agents.connections,a.connections||[]);box.append(el('p','Choose 1–3 enabled connections.'),list,button('Save agent',async()=>{await request('/api/agents/definitions'+(a.id?'/'+a.id:''),a.id?'PUT':'POST',{name:name.value,instructions:instructions.value,model:model.value,connections:selected(),revision:a.revision});await load();}),button('Cancel',()=>agentEditor.replaceChildren()));agentEditor.append(box);name.focus();}
   for(const a of agents.agents||[]){const card=el('div',null,'connection-card');card.append(el('h4',a.name),el('p',a.instructions||'No extra instructions.'),button('Edit',()=>editAgent(a)),button('Delete',async()=>{if(!confirm('Delete '+a.name+'?'))return;await request('/api/agents/definitions/'+a.id,'DELETE');await load();}));r.append(card);}
   const link=el('a','Open Agent Mode →');link.href='/agents';r.append(link);window.ThunderAgents?.refresh?.();
  }catch(e){if(current===epoch&&user?.id===owner)root().replaceChildren(el('p',e.message));}
 }
 window.loadConnections=load;
 window.ThunderConnections={sync(){if(account===user?.id)return;account=user?.id;epoch++;root().replaceChildren();if(account&&document.getElementById('settings-dialog').open&&!document.querySelector('[data-section=connections]').hidden)void load();}};
})();

