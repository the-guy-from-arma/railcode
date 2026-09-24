const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
test('public media reports use ThunderLink names and keep provenance separate',()=>{
 for(const file of ['media.json','media-report.txt','media.js']){
  const content=fs.readFileSync(path.join(root,'ui/testing',file),'utf8');
  assert.doesNotMatch(content,/\b(?:FLUX|Klein|Sana|Wan|Gemma)\b|huggingface\.co|Source model|model\.license/i,file);
 }
});
test('media evidence keeps execution distinct from reviewed quality and excludes operational fields',()=>{
 const data=JSON.parse(fs.readFileSync(path.join(root,'ui/testing/media.json')));
 assert.equal(data.schemaVersion,1);assert.equal(data.models.length,3);
 assert.match(data.release,/Not released/);
 for(const m of data.models){assert.equal(m.source,undefined);assert.equal(m.license,undefined);assert.ok(m.configuration.includes('CPU only'));for(const run of m.runs){if(run.status==='PASS')assert.match(run.review,/Visual inspection/);assert.equal(typeof run.prompt,'string');}}
 const raw=JSON.stringify(data);assert.doesNotMatch(raw,/serviceId|environmentId|ACCESS_KEY|Bearer |\.railway\.app|C:\\\\Users/);
});
test('media tab preserves the other publication tabs and uses safe DOM rendering',()=>{
 const html=fs.readFileSync(path.join(root,'ui/testing/index.html'),'utf8');for(const name of ['journal','downburst','media'])assert.ok(html.includes(`id="${name}-tab"`));
 const js=fs.readFileSync(path.join(root,'ui/testing/media.js'),'utf8');assert.doesNotMatch(js,/innerHTML|insertAdjacentHTML/);assert.match(js,/textContent/);
});
