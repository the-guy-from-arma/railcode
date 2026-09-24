const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {spawn}=require('node:child_process');
const root=path.join(__dirname,'..');
test('training lab uses public pilot branding in the page and evidence export',()=>{
 for(const file of ['ui/testing/index.html','ui/testing/history.json','scripts/build-testing-history.mjs']){
  const text=fs.readFileSync(path.join(root,file),'utf8');
  assert.doesNotMatch(text,/Qwen3-1\.7B/i);
  assert.match(text,/ThunderLink training pilot/);
 }
});
test('public evidence export rejects operational fields and redacts addresses, identities and credentials',async()=>{
 const {publicText,assertPublicHistory}=await import('../scripts/testing-public.mjs');
 const text='https://private.invalid/path Bearer super-secret-value person@example.invalid 12345678-1234-1234-1234-123456789abc 10.20.30.40 C:\\Users\\someone\\secret.txt service.railway.internal coding::hidden-model <think>private reasoning</think>';
 const safe=publicText(text);for(const s of ['private.invalid','super-secret-value','person@','12345678','10.20.30.40','someone','service.railway','coding::','private reasoning'])assert.ok(!safe.includes(s),s);
 const minimal={schemaVersion:1,rounds:[]};assert.doesNotThrow(()=>assertPublicHistory(minimal));
 for(const x of [{...minimal,serviceId:'hidden'},{...minimal,summary:'https://private.invalid'},{...minimal,summary:'alice@example.invalid'},{...minimal,summary:'10.0.0.1'}])assert.throws(()=>assertPublicHistory(x));
});
test('published scorecard preserves failures, unavailable scores and independent training comparisons',async()=>{
 const {assertPublicHistory}=await import('../scripts/testing-public.mjs');
 const h=JSON.parse(fs.readFileSync(path.join(root,'ui/testing/history.json'),'utf8'));assertPublicHistory(h);
 assert.equal(h.scores.length,32);assert.equal(h.scores.filter(s=>s.verdict==='PASS').length,10);assert.equal(h.scores.filter(s=>s.verdict==='FAIL').length,20);assert.equal(h.scores.filter(s=>s.score===null).length,2);
 assert.equal(h.rounds.find(r=>r.id==='release-screen').entries.length,302);
 assert.equal(h.rounds.find(r=>r.id==='legal-supplement').entries.length,12);
 assert.equal(h.rounds.find(r=>r.id==='fleet-reference').entries.length,155);
 assert.equal(h.rounds.find(r=>r.id==='regression-register').entries.length,139);
 for(const s of h.scores){const rows=h.rounds.find(r=>r.id==='release-screen').entries.filter(e=>e.model===s.label);assert.equal(rows.length,s.attempts,s.label);}
 assert.equal(h.training.length,5);assert.ok(h.training.every(t=>t.status==='Not approved'));
 assert.ok(h.training[3].baseline.labelAccuracy>h.training[3].candidate.labelAccuracy);
 assert.ok(h.training[4].candidate.answerableF1<0.8);assert.ok(h.training[4].candidate.abstention<90);
 assert.ok(h.rounds.some(r=>r.summary.includes('37 automated')));assert.ok(h.rounds.some(r=>r.id==='conversation-modes'));
 assert.ok(!fs.readFileSync(path.join(root,'ui/testing/app.js'),'utf8').includes('innerHTML'));
});
test('benchmark archive is public while private reports and source manifests remain inaccessible',async()=>{
 const port=18994;const child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,DATABASE_URL:'',PORT:String(port),ACCESS_KEY:'public-evidence-test-key-not-a-real-secret',MODEL_BACKENDS:'{}',PUBLIC_MODELS:'[]'},stdio:'pipe'});let stderr='';child.stderr.on('data',d=>stderr+=d);
 try{let ready=false;for(let i=0;i<160;i++){try{ready=(await fetch(`http://127.0.0.1:${port}/health`)).ok;if(ready)break;}catch{}await new Promise(r=>setTimeout(r,60));}assert.ok(ready,stderr);
  for(const p of ['/testing','/testing/','/testing/app.js','/testing/style.css','/testing/history.json','/testing/modes.png','/testing/downburst','/testing/downburst/','/testing/downburst.js','/testing/downburst.css','/testing/downburst.json','/testing/downburst-report.txt','/testing/downburst-summary.txt','/testing/research.js','/testing/research.json','/testing/research-report.txt']){const r=await fetch(`http://127.0.0.1:${port}${p}`);assert.equal(r.status,200,p);assert.match(r.headers.get('content-security-policy'),/frame-ancestors 'none'/);assert.match(r.headers.get('content-security-policy'),/script-src 'self';/);assert.equal(r.headers.get('cache-control'),'no-cache');await r.arrayBuffer();}
  for(const p of ['/reports/publication/PRIVATE-SOURCE-MANIFEST.json','/reports/release-screen-2026-09-23/platform.json','/testing/PRIVATE-SOURCE-MANIFEST.json','/testing/..%2f..%2fwork/railcode-connection.json','/testing/downburst/runtime-audit.json','/reports/downburst-benchmark-2026-09-23/results.json','/testing/downburst/results.json','/reports/internet-research-2026-09-23/results.json','/testing/research/results.json']){const r=await fetch(`http://127.0.0.1:${port}${p}`);assert.notEqual(r.status,200,p);}
  const html=await(await fetch(`http://127.0.0.1:${port}/`)).text();assert.match(html,/href="\/testing">◷/);assert.ok(!html.includes('data-settings="help"'));
 }finally{child.kill();await new Promise(resolve=>{if(child.exitCode!==null)return resolve();child.once('exit',resolve);});}
});
