const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
export async function loadMediaReport(root){
 try{
  const r=await fetch('/testing/media.json',{cache:'no-cache'});if(!r.ok)throw Error();const data=await r.json();if(data.schemaVersion!==1)throw Error();
  root.replaceChildren();root.append(el('p','GENERATION LAB / RAILWAY CPU TRIAL','eyebrow'),el('h2','From words to pictures—and motion.'),el('p',data.summary));
  const note=el('aside',data.release,'note');root.append(note);
  const flow=el('div',undefined,'media-flow');for(const t of ['Pinned weights','Integrity checks','Real prompts','Visual & speed review','Release decision'])flow.append(el('span',t));root.append(flow);
  const cards=el('div',undefined,'media-grid');
  for(const model of data.models){
   const card=el('article',undefined,'media-card');card.append(el('span',model.kind,'eyebrow'),el('h3',model.name),el('strong',model.status,'badge '+(model.status==='PASS'?'pass':model.status==='FAIL'?'fail':'mixed')),el('p',model.description));
   if(model.runs.length)card.append(el('p',`${model.runs.filter(r=>r.status==='PASS').length} passed · ${model.runs.filter(r=>r.status==='PARTIAL').length} partial · ${model.runs.filter(r=>r.status==='FAIL').length} failed reviewed checks`,'media-tally'));
   const first=model.runs.find(run=>/^[a-z0-9-]+\.png$/.test(run.artifact||''));if(first){const preview=el('img',undefined,'media-preview');preview.src='/testing/media-output/'+first.artifact;preview.alt='Actual generated output: '+first.prompt;preview.loading='lazy';card.append(preview);}
   const source=el('a','Source model ↗');const u=new URL(model.source);if(u.origin==='https://huggingface.co'){source.href=u.href;source.rel='noopener noreferrer';card.append(source);}
   card.append(el('p',model.integrity));
   const advanced=el('div',undefined,'advanced-only');advanced.append(el('p',model.configuration),el('p',model.license));card.append(advanced);
   for(const run of model.runs){const d=el('details');d.append(el('summary',run.label+' · '+run.status),el('p',run.prompt),el('p',run.finding));const timing=el('p',run.timing,'advanced-only');d.append(timing);if(run.review)d.append(el('p',run.review,'advanced-only'));const preview=run.poster||run.artifact;if(/^[a-z0-9-]+\.png$/.test(preview||'')){const media=el('img');media.src='/testing/media-output/'+preview;media.alt=run.poster?'First, middle and last generated video frames':run.prompt;media.loading='lazy';media.style.width='100%';d.append(media);}if(/^[a-z0-9-]+\.mp4$/.test(run.artifact||'')){const link=el('a','Open original diagnostic clip ↗');link.href='/testing/media-output/'+run.artifact;link.target='_blank';link.rel='noopener noreferrer';d.append(link);}card.append(d);}
   cards.append(card);
  }
  root.append(cards,el('h3','What a pass requires'),el('p',data.method));
  const a=el('a','Read the complete report ↓');a.href='/testing/media-report.txt';root.append(a,el('p','Snapshot: '+data.updated,'footnote'));
 }catch{root.textContent='The media testing report could not be loaded. Please refresh to try again.';}
}
