const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
export async function loadResearchReport(root){
 try{
 const r=await fetch('/testing/research.json',{cache:'no-cache'});if(!r.ok)throw Error();const d=await r.json();
 root.replaceChildren();root.append(el('p','LIVE RESEARCH / TEXT FLEET','eyebrow'),el('h2','Connected to sources. Tested on answers.'),el('p',d.summary),el('aside',d.limitations,'note'));
 const flow=el('div',undefined,'media-flow');for(const s of ['Question','Public web search','Page extraction','Passage ranking','Model answer','Evidence review'])flow.append(el('span',s));root.append(flow);
 const method=el('details');method.append(el('summary','Method, scoring and limitations'),el('p',d.method));root.append(method);
 const findings=el('ul');for(const text of d.rounds[0].findings)findings.append(el('li',text));root.append(findings);
 for(const t of d.rounds[0].tables){const box=el('details');box.append(el('summary',t.columns[0]));const table=el('table'),head=el('tr');for(const title of t.columns)head.append(el('th',title));table.append(head);for(const row of t.rows){const tr=el('tr');for(const value of row)tr.append(el('td',String(value)));table.append(tr);}box.append(table);root.append(box);}
 const a=el('a','Download readable report ↓');a.href='/testing/research-report.txt';root.append(a);
 const exportLink=el('a','Download public evidence JSON ↓');exportLink.href='/testing/research.json';exportLink.download='ThunderLink-internet-research.json';exportLink.style.marginLeft='20px';root.append(exportLink);
 for(const round of d.rounds.slice(1)){const section=el('section',undefined,'media-card');section.append(el('h3',round.title),el('strong',round.outcome,'badge fail'),el('p',round.summary),el('p',round.method));for(const e of round.entries){const detail=el('details');detail.append(el('summary',e.case+' · '+e.grade),el('p',e.note));const advanced=el('div',undefined,'advanced-only');advanced.append(el('p',e.prompt),el('pre',e.answer),el('p',e.seconds+' seconds'));detail.append(advanced);section.append(detail);}root.append(section);}
 const filter=el('input');filter.type='search';filter.placeholder='Find a model';filter.setAttribute('aria-label','Filter research benchmark models');root.append(filter);
 const grid=el('div',undefined,'media-grid');root.append(grid);
 const render=()=>{grid.replaceChildren();for(const m of d.scores.filter(m=>m.label.toLowerCase().includes(filter.value.toLowerCase())).sort((a,b)=>(b.score??-1)-(a.score??-1))){const c=el('article',undefined,'media-card');c.append(el('h3',m.label),el('strong',m.verdict,'badge '+(m.verdict==='PASS'?'pass':m.verdict==='FAIL'?'fail':'neutral')),el('p',m.score===null?'Not scored':m.score+' / 100'),el('p',m.note),el('p',m.medianTotalSeconds===null?'No completed timing':'Median response: '+m.medianTotalSeconds+' seconds'));
 if(m.medianFirstSeconds!==undefined)c.append(el('p','Median first text: '+m.medianFirstSeconds+' seconds'));const bar=el('div',undefined,'bar');const fill=el('span');fill.style.width=(m.score||0)+'%';bar.append(fill);c.append(bar);
 for(const entry of d.rounds[0].entries.filter(e=>e.model===m.label)){const x=el('details');x.append(el('summary',entry.case+' · '+entry.grade),el('p',entry.prompt),el('p','Review: '+entry.note));const advanced=el('div',undefined,'advanced-only');advanced.append(el('p','Expected: '+entry.expected),el('pre',entry.answer||'No model answer received.'),el('p','Time: '+(entry.seconds??'not measured')+' seconds'));x.append(advanced);c.append(x);}grid.append(c);}};
 filter.oninput=render;render();root.append(el('p','Published '+d.published+' · Historical engineering screen; image and video generation excluded.','footnote'));
 }catch{root.textContent='The internet research benchmark could not be loaded. Please refresh.';}
}
