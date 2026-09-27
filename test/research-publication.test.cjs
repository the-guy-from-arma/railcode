const{test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
test('research publication has matching tabs, safe text rendering and public allowlisted routes',()=>{
 const html=fs.readFileSync(path.join(root,'ui/testing/index.html'),'utf8'),app=fs.readFileSync(path.join(root,'ui/testing/app.js'),'utf8'),renderer=fs.readFileSync(path.join(root,'ui/testing/research.js'),'utf8'),server=fs.readFileSync(path.join(root,'server.mjs'),'utf8');
 assert.match(html,/id="research-tab"[^>]*aria-controls="research-panel"/);assert.match(html,/id="research-panel"[^>]*aria-labelledby="research-tab"/);assert.match(app,/loadResearchReport/);assert.match(app,/\['journal','downburst','media','research','fleet'\]/);assert.doesNotMatch(renderer,/innerHTML|insertAdjacentHTML/);
 for(const file of ['research.js','research.json','research-report.txt'])assert.ok(server.includes("'/testing/"+file+"'"));
});
test('research evidence preserves every model and reviewed answer without operational details',async()=>{
 const {assertPublicHistory}=await import('../scripts/testing-public.mjs');const d=JSON.parse(fs.readFileSync(path.join(root,'ui/testing/research.json')));assertPublicHistory(d);
 assert.ok(d.scores.length>=30);assert.ok(d.rounds[0].entries.length>100);
 for(const s of d.scores){const rows=d.rounds[0].entries.filter(e=>e.model===s.label);assert.ok(rows.length);if(s.verdict==='UNAVAILABLE')assert.equal(s.score,null);else {assert.equal(rows.length,14);assert.ok(rows.every(e=>['PASS','PARTIAL','FAIL'].includes(e.grade)));}}
 assert.doesNotMatch(JSON.stringify(d),/\b(?:qwen|gemma|granite|deepseek|saullm|adaptllm)\b|Heatwave|Duststorm|Riptide/i);
});
