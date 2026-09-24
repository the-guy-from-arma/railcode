import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {publicText,assertPublicHistory} from './testing-public.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const workspace=path.resolve(root,'../..');
const evidence=[];
function read(p){const file=p.startsWith('work/')?path.join(workspace,p):path.join(root,p);evidence.push(p);const b=fs.readFileSync(file);return b.toString(b[0]===255&&b[1]===254?'utf16le':'utf8').replace(/^\uFEFF/,'');}
function json(p){return JSON.parse(read(p));}
const report=(folder,file)=>`reports/${folder}/${file}`;
const release='release-screen-2026-09-23',fleet='fleet-reference-benchmark-2026-09-23',law='thunder-law-2026-09-22',dust='dust-devil-benchmark-2026-09-22',training='training-expansion-2026-09-23';
const scores=json(report(release,'scores.json'));
const names=new Map(scores.map(m=>[m.name,m.label]));
const plainNames={modern:'Thunder',coding:'Hurricane',local:'Tornado',fast:'Lightning',phi:'Blizzard',granite:'Avalanche',vision:'Cyclone',reasoning:'Tsunami',huggingface:'Tremor',monsoon:'Monsoon',typhoon:'Typhoon',hailstorm:'Hailstorm',wildfire:'Wildfire',earthquake:'Earthquake',tempest:'Tempest',supercell:'Supercell',maelstrom:'Maelstrom',volcano:'Volcano',tsunamicrest:'Storm Surge',thunderstorm:'Thunderstorm',firestorm:'Firestorm',sandstorm:'Sandstorm',landslide:'Landslide',waterspout:'Waterspout',whiteout:'Whiteout','law-saul':'Sinkhole','law-legalone17':'Derecho','law-legalone4':'Ice Storm','law-adaptllm':'Dust Devil','law-saul54':'Lahar',cataclysm:'Cataclysm'};
function name(x,label){return publicText(label||names.get(x)||plainNames[String(x).split('::')[0]]||'Experimental model');}
function clean(x){if(typeof x==='string')return publicText(x);if(Array.isArray(x))return x.map(clean);if(x&&typeof x==='object')return Object.fromEntries(Object.entries(x).map(([k,v])=>[k,clean(v)]));return x;}
function round(id,date,title,category,outcome,summary,method,limitations,findings=[],tables=[]){const r={id,date,title,category,outcome,summary,method,limitations,findings,tables,entries:[]};rounds.push(r);return r;}
function table(columns,rows){return {columns,rows};}
function markdownTables(p,indices){const blocks=read(p).split(/\r?\n/);let tables=[],current=[];for(const line of [...blocks,'']){if(line.startsWith('|'))current.push(line);else if(current.length){const rows=current.map(l=>l.split('|').slice(1,-1).map(x=>publicText(x.trim())));if(rows.length>2)tables.push(table(rows[0],rows.slice(2)));current=[];}}return indices.map(i=>tables[i]).filter(Boolean);}
const numeric=x=>Number.isFinite(x)?Math.round(x*1000)/1000:null;
function cases(p){const d=json(p);return new Map((Array.isArray(d)?d:Object.values(d)).map(c=>[c.id||c.caseId||c.test,c]));}
function answers(r,p,{questions=new Map(),grades=new Map(),model,defaultGrade='Not individually graded'}={}){
 let rows=json(p);if(!Array.isArray(rows))rows=Array.isArray(rows.results)?rows.results:[rows];
 for(const x of rows){const id=x.caseId||x.test||x.id||'Diagnostic';const c=questions.get(id)||{};const assessment=grades.get(id)||{};
  r.entries.push(clean({model:name(x.model,model||x.label),case:x.purpose||id,prompt:c.prompt||x.prompt||x.messages?.filter(m=>m.role==='user').map(m=>m.content).join('\n\n')||'See round methodology; prompt not retained in this record.',expected:c.expected||c.facts||c.criteria||'',answer:x.text??x.content??x.response??x.data?.message?.content??'',grade:assessment.grade||x.grade||defaultGrade,note:assessment.reason||assessment.note||'',seconds:numeric(x.seconds??x.totalSeconds),firstSeconds:numeric(x.firstSeconds??x.firstTokenSeconds??x.first),completed:x.done??x.completed??x.lastEvent?.done??false}));
 }
}
function grades(p){return new Map(json(p).map(x=>[x.id,x]));}
const rounds=[];
round('platform-baseline','2026-09-21','The first platform checks','Platform','Mixed','The retained platform baseline contained 37 automated tests. One parallel run exposed a test-startup deadline under load.','Repository assessment and automated regression checks; subsequent runs retained the same assertions with more startup time.','This is the earliest dated assessment retained here. It does not establish that no earlier ad-hoc test occurred.',['Password/session handling, account permissions, guest quota, MCP validation, cancellation, streaming and desktop boundaries had coverage.','A startup timeout was treated as a failure, not removed from the suite.']);
round('auto-files-memory','2026-09-21','Auto, attachments and saved memory','Platform','Pass with limits','Auto routing, private attachments and opt-in memory were tested in separate development and production rounds.','Automated tests, database rehearsals, desktop/mobile fixtures and disposable-account live checks.','These are functional checks, not a broad security audit. An isolated database recovery rehearsal remained unverified.',[
 'Auto: 45 tests passed; live routing selected Lightning, saved the answer and applied one usage charge. Manual choice and account isolation passed.',
 'Attachments: 51 tests passed. Later live text, PDF, DOCX and image responses, ownership and deletion checks passed.',
 'Memory: 55 tests passed. Live opt-in recall, corrections, irrelevant/disabled/deleted-memory exclusion, revisions and clear-all passed.'
 ]);
round('personal-agents','2026-09-21','Personal connections and Agent Mode','Platform','Pass with limits','Tasks, personal connections and explicit approvals were exercised without preconnecting services for users.','57-test Agent Mode milestone; database rehearsal, browser fixtures, real approved MCP task, then connection-specific tests.','Hosted HTTPS connections were tested. Arbitrary repository execution, every OAuth provider and all third-party servers were not qualified.',[
 'Task admission, ownership, events, final results, cancellation, queue limits and account deletion passed.',
 'Connection tests covered endpoint validation, credential isolation, import, schemas, approval revocation and a restarted OAuth flow.',
 'Create → discover → grant → save agent → approve → complete passed in a browser fixture. A real public MCP discovery succeeded.'
 ]);
round('desktop-foundation','2026-09-21','ThunderLink Code: real Windows foundation','Desktop','Pass with limits','A packaged application opened a real project, edited files, used a terminal and restored its session.','70 automated tests plus real Windows terminal, native UI, file/Git and sign-in/restart checks.','Developer-machine verification only; unsigned build. A terminal DLL alternative hung and was reverted. Clean-machine certification was not completed.',[
 'File lifecycle, path/link boundaries, draft recovery and renderer isolation passed.',
 'PowerShell working directory, output/error streams, resize, Ctrl+C, restart and owned-process exit passed.',
 'Project creation, editor save, Git diff, unsaved draft and encrypted sign-in restoration were observed.'
 ]);
round('desktop-agent','2026-09-21','ThunderLink Code: the first approved coding task','Desktop','Mixed','Thunder inspected a faulty function, planned a fix, edited after approval and ran a passing validation command.','80 automated tests plus a disposable real repository and packaged Windows approval flow.','Lightning’s initial plans failed through malformed arguments and a false validation claim. The successful Thunder run does not erase those failures.',[
 'Ask / Plan / Code / Review permissions, cancellation, conflicts and one-use approvals passed.',
 'Thunder changed subtraction to addition and the approved verification returned the expected result.',
 'Tornado passed tool-schema probing only; a complete autonomous task was not established for every model.'
 ]);
round('desktop-review-intelligence','2026-09-21','Diff review, safe revert and project intelligence','Desktop','Pass with limits','Real changes could be reviewed and conservatively reverted; bounded indexing located relevant project code.','85-test Git/checkpoint milestone followed by 92 tests for indexing, memory and real JSON language-server diagnostics.','Checkpoints cover bounded eligible text. Commands are approved but not OS-sandboxed. Other language servers and complete semantic indexing were not provided.',[
 'Staging, unstaging, commits, branches and history were tested with real Git fixtures.',
 'Revert preserved pre-existing edits and refused conflicting later changes.',
 'A 355-file fixture passed indexing tests; the application repository located relevant modules in bounded context.',
 'The packaged app displayed a real JSON error; correcting the document cleared it. A hosted coding task and checkpoint restore passed; its initial inaccurate attempt was retained.'
 ]);
round('desktop-release-041','2026-09-21','Windows 0.4.1 release and access checks','Desktop','Pass with limits','The developer download was verified, and setup recognized an existing installation.','94 automated tests, package builds, role grant/revocation, full download checksum and installed-version checks.','Unsigned installer. Cross-version installation, secure signed updates and clean-machine validation remained open. A reinstall confirmation was tested; that reinstall was cancelled.');
const advanced=round('early-advanced','2026-09-22','Early advanced-model smoke tests','Models','Mixed','Ten advanced routes responded to a small arithmetic prompt; one exposed reasoning markup.','One retained response per route, asking for a total of three red and two blue balls. Records precede the V2 replacement.','Exact execution timestamps were not retained in this file; grouped with the early rollout records. A successful HTTP response is not a quality benchmark.');
for(const [k,x] of Object.entries(json('work/advanced-results.json')))advanced.entries.push(clean({model:plainNames[k],case:'Simple arithmetic',prompt:'A box contains 3 red balls and 2 blue balls. How many balls are there?',expected:'5 balls.',answer:x.content,seconds:x.seconds,grade:k==='volcano'?'Partial — reasoning markup exposed':'Pass on this prompt',completed:x.ok}));
const rpc=round('distributed-trial','2026-09-22','Distributed inference: first feasibility trial','Models','Pass with limits','The same small model gave identical answers in single-process and distributed execution, but distributed generation was slower.','Three fixed prompts; repeated token-generation timings and measured computation.','Not a large-model quality or throughput benchmark. Remote computation does not prove that every checkpoint can be served efficiently.',[],[table(['Mode','Median generated tokens / second'],[['Single-process baseline',25.30],['Distributed trial',8.32]])]);
const rpcData=json('experiments/distributed-rpc/RESULTS.json');rpc.entries=rpcData.prompts.map((x,i)=>clean({model:'Small-model feasibility pilot',case:'Prompt '+(i+1),prompt:x.prompt,answer:x.response,grade:'Identical in both modes'}));
round('cataclysm-first','2026-09-22','Cataclysm: storage success, chat limitations','Models','Mixed','Checkpoint integrity and short inference worked. Ordinary conversation was not ready.','Checksums and conversion integrity, bounded generation and a minimal capital-city question.','The short question bypassed normal context; it is not normal-chat latency. Low-bit base-model output was not validated for conversational quality.',[
 'A short “capital of France” reply returned Paris in 41.932 seconds.',
 'A later compact gateway reply included unwanted dialogue text.',
 'Normal-context prompt processing was extremely slow; the stalled test was stopped and public access remained restricted.'
 ]);
round('lahar-first','2026-09-22','Lahar: initial distributed legal-model trials','Legal','Fail','Storage integrity passed, but all three full-context conversation trials failed completion or quality.','Twelve storage/runtime tests; actual full-context replies with progressively adjusted output budgets.','The direct trials used fixture references, not the full live retrieval pipeline. Loading success is not legal readiness.',[],markdownTables('experiments/distributed-rpc/SAUL54-VALIDATION.md',[1]));
const upgrade=round('resource-upgrade','2026-09-22','Fleet smoke tests after resource upgrades','Models','Mixed','The fleet was tested for identity, warm arithmetic, voice and reference search. Some answers and formatting failed; slow and truncated replies remained.','Initial and warm prompts differed. Initial timing includes context/load effects. Two backends could run concurrently.','Not a controlled before/after speed study. Successful health and search calls do not prove answer relevance or complete datasets.',[
 'Synthetic speech round trip succeeded. It did not test real microphones, background noise or accents.',
 'Legal and entertainment search results were sometimes mixed; court metadata was not equivalent to full opinions.',
 'Lahar generated 512 tokens but truncated; Cataclysm disconnected before visible output.'
 ],markdownTables('RAILWAY-UPGRADE-BENCHMARKS.md',[0]));
answers(upgrade,'work/fleet-warm-benchmark.json');
round('cataclysm-streaming','2026-09-22','Cataclysm: streaming repair and retest','Models','Fail','Streaming survived a long response after the repair, but the model echoed instructions and did not answer the question.','Bounded streaming, cancellation and sequential-request diagnostics; five new regression tests plus two existing tests passed.','A connection fix is separate from answer quality. Tiny native prompts bypassed the full application and cannot represent public chat latency.',[
 'The earlier test disconnected after 113.479 seconds with no visible answer.',
 'After repair, the full-context response lasted 323.47 seconds, first visible output at 213.091 seconds; it hit the output cap.',
 'A different arithmetic request previously stalled for 180 seconds; the cache workaround produced output at 8.811 seconds, but the answer still failed.',
 'Two tiny capital-city completions began with Paris in 8.75 and 11.09 seconds. Public release remained blocked.'
 ]);
const v2=round('storm-v2','2026-09-22','Storm V2 replacement qualification','Models','Pass with limits','All 25 replacements passed a focused direct identity, arithmetic, recall, coding and tool-selection screen.','Five task types per model; generated Python checked with five assertions. Advertised vision routes additionally identified a red square.','Small repeated smoke tests are not broad accuracy. Direct timings and full-application timings differ. Cold starts remained material.',[
 'Weights were integrity-checked before import. Earlier cold-load failures remained in remote records.',
 'Live account checks saw the expected V2 labels and restricted previews.',
 'Hurricane and Firestorm selected valid file-reading tools; this alone does not prove complete autonomous tasks.'
 ],markdownTables('STORM-V2-ROLLOUT.md',[0]).map(t=>table(['Public model','Version','Gateway seconds'],t.rows.map(r=>[r[0],r[3],r[4]]))));
for(const x of json('work/storm-v2-benchmarks.json'))for(const t of [...x.results,...(x.vision?[{...x.vision,test:'vision'}]:[])])v2.entries.push(clean({model:(plainNames[x.service]||x.service)+' 2.0',case:t.test,prompt:'Focused '+t.test+' smoke test; see methodology.',answer:t.content||((t.tool_calls?.length)?'Structured tool selected: '+t.tool_calls.map(c=>c.function?.name).join(', '):''),grade:'Passed recorded smoke criteria',seconds:numeric(t.seconds),firstSeconds:numeric(t.firstSeconds),completed:t.done}));
const lawRound=round('legal-readiness','2026-09-22','Thunder Law: first public-release assessment','Legal','Fail','All four assessed law models were held back. Completing a reply did not mean the legal answer was correct.','Eight prompts each for three models; four separate direct Lahar probes. Topics included jurisdiction, invented authorities, supplied text and continuity.','A small engineering screen, not legal certification. Lahar’s direct probes bypassed retrieval and are not directly comparable.',[
 'Fictional holdings/quotes and unsupported deadlines appeared.',
 'All four models failed the contemporary precedent question in this round.',
 'Unrelated references sometimes displaced supplied conversation facts. Court opinion-text availability and UK-source coverage were incomplete.'
 ],markdownTables(report(law,'READINESS.md'),[0,1]));
const lawCases=cases(report(law,'law-readiness-cases.json'));
for(const key of ['law-saul','law-legalone17','law-legalone4','law-saul54'])answers(lawRound,report(law,`law-readiness-${key}.json`),{questions:lawCases});
for(const f of ['law-lahar-probe.json','law-lahar-probe-jurisdiction.json','law-lahar-probe-fabricated-authority.json','law-lahar-probe-current-us-precedent.json'])answers(lawRound,report(law,f),{model:'Lahar 1.0',questions:lawCases});
const adapt=round('dust-devil-smoke','2026-09-22','Dust Devil: chat-template repair and smoke test','Legal','Mixed','A chat-template correction restored formatted responses, but legal reasoning and memory still failed.','Three post-template direct prompts; earlier pre-template responses retained separately below.','This standalone smoke test did not exercise shared retrieval. Public legal release remained unqualified.',[],markdownTables('reports/adaptllm-2026-09-22/README.md',[0]));
answers(adapt,'work/adaptllm-before-template-results.json',{model:'Dust Devil 0.5 — before template fix'});answers(adapt,'reports/adaptllm-2026-09-22/smoke-results.json',{model:'Dust Devil 0.5 — after template fix'});
const dustRound=round('dust-devil-full','2026-09-22','Dust Devil: all 24 legal and conversation prompts','Legal','Fail','9 pass, 4 partial and 11 fail. Every planned prompt ran; failed questions were retained.','Twenty-four predeclared prompts, including four turns using actual prior replies; five direct comparisons and four operational probes.','One answer per case. Small custom suite, not general legal accuracy. Main and direct routes differ in more than retrieval.',[
 'All 24 main replies completed; median total 16.25 seconds, p95 37.84 seconds.',
 'Factual law, deadline, supplied-contract and unseen-document failures blocked release.',
 'Some context and untrusted-document tasks passed. Transport concurrency passed, but content quality did not qualify multi-user capacity.'
 ],markdownTables(report(dust,'REPORT.md'),[0,1]));
const dustCases=cases(report(dust,'cases.json'));answers(dustRound,report(dust,'results.json'),{questions:dustCases,grades:grades(report(dust,'assessments.json')),model:'Dust Devil 0.5'});answers(dustRound,report(dust,'direct-worker-results.json'),{questions:dustCases,grades:grades(report(dust,'direct-assessments.json')),model:'Dust Devil 0.5 — direct diagnostic'});answers(dustRound,report(dust,'operational-results.json'),{model:'Dust Devil 0.5 — operational probe'});
round('wikipedia-repair','2026-09-22','Offline Wikipedia repair and full-text checks','Knowledge','Pass with limits','The offline reference collections were repaired and checked on remote storage.','Archive status, article/search probes and gateway integration checks; no archive bytes downloaded to the personal computer.','A collection marked ready is not proof of every article’s integrity or accurate answers. CourtListener completeness and retrieval relevance were still limited.',[
 'The full English article collection later reported ready with 52.69 GB of archive data.',
 'Subsequent fleet tests tested whether answers actually used relevant references; those results appear in the next rounds.'
 ]);
const reference=round('fleet-reference','2026-09-23','Every named model: references and truthfulness','Models','Mixed','155 attempts: 98 pass, 14 partial, 11 incorrect, 22 incomplete and 10 preview-blocked.','Five common prompts across 31 named routes; real gateway and shared reference context. A separate ordinary-account Auto check also ran.','Only five prompts per model. Completed-only timing excludes failures. A generated citation does not prove the source was injected or supports the answer.',[
 'Shared-reference integration existed, but unrelated court metadata displaced encyclopedia evidence.',
 '21 requests timed out; one reached the output limit. Auto declined to invent an unsupported holding.',
 'Median completed reply was 25.2 seconds, first text 17.0 seconds; failed requests are reported separately.'
 ],markdownTables(report(fleet,'REPORT.md'),[0]));
answers(reference,report(fleet,'scored.json'),{questions:cases(report(fleet,'cases.json'))});
round('data-preparation','2026-09-23','Seven training collections: preparation and integrity','Training','Pass with limits','Seven collections were prepared with pinned provenance and split checks. Preparation is not training the production models.','Record validation, exact prompt deduplication and source-group separation from held-out data.','These checks do not prove semantic deduplication, total privacy clearance, factual correctness or competence in every subject.',[
 'Combined records: 369,026 training, 19,366 validation and 29,282 held out.',
 'BoolQ preparation took 6.69 seconds; summarization 97.40 seconds, with zero cross-split source groups in the reported checks.',
 'US bill summaries are not necessarily enacted law and do not supply UK-law coverage. Candidates with unresolved or incompatible rights were not imported.'
 ],[...markdownTables(report(training,'REPORT.md'),[0]),...markdownTables(report(training,'CONTINUATION.md'),[0])]);
const status=json(report(training,'cpu-pilot-status.json')).experiments;
const trials=[];
for(const [i,key] of ['cpu-pilot','cpu-pilot-v2','cpu-pilot-v3','cpu-pilot-v4','cpu-pilot-v5'].entries()){
 const x=status[key],n=i+1,s=x.evaluation?.summaries; if(!s)throw Error('Missing completed training evidence '+key);
 const metrics=t=>({examples:t.examples,exactMatch:numeric(t.exactMatch*100),tokenF1:numeric(t.tokenF1),meanSeconds:numeric(t.meanSeconds),answerableF1:numeric(t.groups?.True?.tokenF1),abstention:numeric(t.groups?.False?.exactMatch*100)});
 const t={id:'pilot-'+n,title:'CPU pilot · Round '+n,steps:x.result.steps,trainingSeconds:numeric(x.result.trainingSeconds),baselineLoss:numeric(x.result.baselineLoss),candidateLoss:numeric(x.result.candidateLoss),baseline:metrics(s.baseline),candidate:metrics(s.candidate),status:'Not approved'};
 if(n===1){t.baseline.answerableF1=0.263;t.candidate.answerableF1=0;t.baseline.abstention=0;t.candidate.abstention=100;}
 if(n===4){t.baseline.labelAccuracy=numeric(95/128*100);t.candidate.labelAccuracy=numeric(94/128*100);t.baseline.abstention=null;t.candidate.abstention=null;}
 trials.push(t);
 const reason=n===5?'Answerable token F1 was 0.587 against a 0.80 gate, and abstention was 87.5% against a 90% gate. The candidate remains not approved.':x.review.reason;
 round(t.id,'2026-09-23',t.title,'Training','Not approved',reason,
  `Isolated ThunderLink training pilot adapter pilot; ${t.steps} training steps, ${t.baseline.examples} questions per baseline/candidate. ${n>=4?'Development validation for iterative selection.':'Fresh short-passage cohort excluding earlier inspected cases where recorded.'}`,
  'This pilot is separate from the production fleet. Different rounds use different cohorts; cross-round percentages are not a controlled learning curve. Lower loss is not release readiness.',
  [n===4?'Strict yes/no formatting improved, but initial-label accuracy did not: 95/128 baseline versus 94/128 candidate. The difference is too small to establish a significant regression.':reason],
  [table(['Metric','Base','Candidate'],[['Exact match (%)',t.baseline.exactMatch,t.candidate.exactMatch],['Token F1',t.baseline.tokenF1,t.candidate.tokenF1],['Mean response (s)',t.baseline.meanSeconds,t.candidate.meanSeconds],['Validation loss',t.baselineLoss,t.candidateLoss],...(n===4?[['Initial label accuracy (%)',t.baseline.labelAccuracy,t.candidate.labelAccuracy]]:[['Answerable F1',t.baseline.answerableF1,t.candidate.answerableF1],['Abstention (%)',t.baseline.abstention,t.candidate.abstention]])])]);
}
const grounding=round('grounding-retest','2026-09-23','Reference improvements: intermediate and final retests','Knowledge','Mixed','The stable final round completed 12 replies: 8 pass, 3 partial and 1 fail. Intermediate rollout results remain below.','Four questions each for Thunder, Avalanche and Dust Devil after topic lookup, bounded context and title-only evidence filtering changes.','Only three routes were retested. Intermediate requests overlapped deployment and cannot form a controlled timing comparison. Exact injected references were not recorded per inference.',[
 'Thunder and Avalanche passed all four final prompts each.',
 'Dust Devil omitted required source links on three and failed the fictional/unverified qualification on one.',
 'Final completions ranged from 3.663 to 117.445 seconds. 18 targeted JavaScript and 9 Python tests passed.'
 ]);
answers(grounding,report(training,'results.json'),{questions:cases(report(training,'cases.json')),defaultGrade:'Intermediate rollout diagnostic'});
answers(grounding,report(training,'final-live/results.json'),{questions:cases(report(training,'final-live/cases.json')),defaultGrade:'See final-round assessment'});
const final=round('release-screen','2026-09-23','Full release screen: the 100-point scorecard','Models','Mixed','302 main attempts across 31 named models and Auto: 10 numeric passes, 20 failures and 2 unavailable routes.','Ten fresh common prompts on reachable models, plus one blocked attempt for each unavailable route. Temperature requested at zero; 120-second timeout. Weighted rubric: truth 30, context 20, instructions 15, reasoning/coding 15, reliability 10, speed 10.','A small English engineering screen, not a general accuracy percentage, satisfaction study or legal certification. Timing includes retrieval, cold starts and queueing; other workflow probes overlapped.',[
 'PASS required at least 80/100, at least 9/10 reliable replies, at least 24/30 truth points and no serious fabrication gate.',
 'Some numeric passes still received restricted-release recommendations because of context loss, basic factual errors or latency.',
 'Twelve additional legal probes followed. All legal routes remained unsuitable for broad legal release.'
 ]);
const releaseCases=cases(report(release,'cases.json'));
for(const file of ['results.json','auto-results.json']){
 const rows=json(report(release,file));
 for(const x of rows){const m=scores.find(s=>s.name===x.model),idx=[...releaseCases.keys()].indexOf(x.caseId),grade=m?.grades?.[idx];const c=releaseCases.get(x.caseId)||{};
 final.entries.push(clean({model:name(x.model,x.label),case:x.caseId,prompt:c.prompt||'',expected:c.expected||'',answer:x.text||'',grade:grade===1?'Pass':grade===0.5?'Partial':grade===0?'Fail':'Unavailable',seconds:numeric(x.seconds),firstSeconds:numeric(x.firstSeconds),completed:x.done||false,note:!x.done?'No completed answer retained.':''}));
 }
}
const legalFinal=round('legal-supplement','2026-09-23','Release screen: additional legal probes','Legal','Fail','Twelve further probes did not qualify the legal models for release.','Four reachable law routes, three legal questions each, through the normal reference pipeline.','This supplements the common screen; it is not a separate large legal certification.',[
 'Sinkhole identified the precedent result, but volunteered an unsupported appeal period and confused jurisdictions.',
 'Derecho answered the precedent question incorrectly. Some longer prompts exceeded the smaller legal contexts.',
 'Successful isolated answers do not cancel fictional-authority failures in the main screen.'
 ]);
answers(legalFinal,report(release,'law-results.json'),{questions:cases(report(release,'law-cases.json'))});
const controls=round('warm-controls','2026-09-23','Warm retries and context controls','Models','Diagnostic','Some warm or constrained-prompt retries improved. Original failures remain in their original scores.','Selected repeats and explicit supplied-context prompts after the main screen.','Changed prompts, warm state and selective retries are not independent confirmations or a fair before/after comparison.',[
 'Hurricane’s repeated factual answer completed in 24.2 seconds after warming.',
 'Firestorm, Hailstorm and Typhoon warm repeats completed in 11.3, 38.9 and 32.9 seconds.',
 'Explicit conversation-only controls helped Avalanche and Blizzard, supporting a retrieval/context problem.'
 ]);
for(const f of ['controls.json','warm-repeats.json'])answers(controls,report(release,f));
round('platform-release-screen','2026-09-23','Real accounts, conversations, voice and coding','Platform','Mixed','The platform’s core account and conversation workflows passed, while some model-driven tasks failed.','134 repository tests plus live disposable-account workflows, a real coding tool adapter, synthetic speech and Chrome mobile checks.','Chrome checks are not physical Safari tests. Synthetic English audio is not microphone/noise/accent qualification. A successful write is not proof of every requested verification step.',[
 'Member/developer/owner access, separate conversations, stale-revision rejection and cross-account isolation passed.',
 'Document history, scoped developer keys and revocation passed. Profile/memory persistence and current-context correction passed.',
 'Guest messages 1–5 succeeded; message 6 required an account.',
 'Lightning plan, approved research and transfer-to-chat checks passed. The earlier Hurricane task failed after about five minutes.',
 'Hurricane created the exact requested test file with one approval. The harness verified its bytes, but the model omitted the requested readback.',
 'Model comparison returned two distinct answers. A separate concurrent Auto probe had one roughly 96-second failure and lost a supplied name.',
 'Mobile composer and library rendering passed without page exceptions or horizontal overflow.'
 ],[table(['Synthetic audio stage','Seconds','Result'],[['Kokoro speech',0.831,'Audio returned'],['Voice activity',0.231,'Detected'],['Transcription',3.648,'Expected sentence retained'],['VibeVoice speech',21.93,'Audio returned']])]);
round('availability-042','2026-09-23','Release controls and Windows 0.4.2','Platform','Pass with limits','The failed routes were marked unavailable for training, and the developer download was updated to 0.4.2.','137-test milestone, live access-denial checks, browser status checks and full installer checksum verification.','Training-unavailable is an access status, not evidence of active training. Restricting a model does not improve its score. Clean-machine install/update validation remains open.',[
 'Twenty failed entries were restricted; public catalog and owner controls agreed.',
 'Dedicated unavailable inference services were stopped while persistent data was retained. Shared chat infrastructure stayed running.',
 'The PWA initially served 0.4.1 during the release screen. It was subsequently corrected to 0.4.2; developer download passed and member/anonymous access was denied.',
 'Normal desktop launch and session restoration passed on the development machine; the earlier runtime startup failure was investigated rather than counted as success.'
 ]);
round('conversation-modes','2026-09-23','Chat, Plan and Research stay in the conversation','Platform','Pass with limits','Plan and Research now answer in the current conversation. Only explicitly choosing Agent opens Agent Mode.','139 regression tests; live Plan/Research replies with zero agent task submissions; desktop/mobile, keyboard and reduced-motion slider checks.','Research correctly declined one question when references were irrelevant. Mode-routing success does not establish research-answer accuracy.',[
 'The slider has a filled track and subtle animation, with reduced-motion support.',
 'Server-side validation enforces allowed modes and role permissions.',
 'Live conversation persistence and explicit Agent entry were checked.'
 ]);
const regression=round('regression-register','2026-09-23','Latest retained automated test register','Platform','Pass','All 139 tests in the pre-publication regression run passed.','Node test runner output retained after the conversation-mode correction. Each test name and result is listed below.','These cumulative suites overlap earlier milestones. Counts must not be added as independent trials. Test fixtures are not the same as production end-to-end checks.');
const tap=read('work/../work-chat-modes-tests.txt');
for(const match of tap.matchAll(/^([✔✖]) (.+?) \(([\d.]+)ms\)/gm))regression.entries.push({case:'Test '+(regression.entries.length+1),model:'Application regression',grade:match[1]==='✔'?'Pass':'Fail',note:publicText(match[2].trim())});
if(regression.entries.length!==139)throw Error('Regression register count mismatch');

// Additional retained diagnostics: preserve outcomes without exporting raw event objects.
const find=id=>rounds.find(r=>r.id===id);
for(const f of ['saul-initial-context-result.json','saul-128-token-result.json','saul-full-context-result.json'])answers(find('lahar-first'),'work/'+f,{model:'Lahar 1.0',defaultGrade:'Fail — truncated or deadline'});
answers(upgrade,'work/saul-upgraded-context-result.json',{model:'Lahar 1.0',defaultGrade:'Fail — truncated'});
answers(upgrade,'work/grok-upgraded-context-result.json',{model:'Cataclysm 1.0',defaultGrade:'Fail — interrupted'});
for(const [f,grade] of [['grok-stream-fixed-before-cache-result.json','Stream diagnostic'],['grok-stream-fixed-result.json','Fail — answer quality'],['grok-basic-response-before-cache-result.json','Fail — deadline'],['grok-basic-response-result.json','Fail — capped arithmetic'],['grok-cache-full-context-result.json','Capped cache diagnostic']])answers(find('cataclysm-streaming'),'work/'+f,{model:'Cataclysm 1.0',defaultGrade:grade});
for(const f of ['GROK-GATEWAY-RESULT.json','GROK-RESULTS.json'])answers(find('cataclysm-first'),'experiments/distributed-rpc/'+f,{model:'Cataclysm 1.0',defaultGrade:'Diagnostic; see scope'});
const olderLegal=round('early-legal-smoke','2026-09-22','Early legal-model installation smoke tests','Legal','Diagnostic','Two installed law routes responded to a basic opinion-versus-docket question.','One direct request per model.','No substantive quality grade was retained; do not count transport success as a legal pass.');
for(const x of json('work/legal-inference-results.json'))olderLegal.entries.push(clean({model:plainNames[x.id]||'Legal preview',case:'Opinion versus docket',prompt:'In two short sentences, explain the difference between a court opinion and a docket. Do not cite cases.',answer:x.data?.message?.content||'',seconds:x.seconds,completed:x.data?.done||false,grade:'Not individually graded'}));
rounds.splice(rounds.indexOf(olderLegal),1);rounds.splice(rounds.indexOf(find('distributed-trial')),0,olderLegal);
const v2Prompts={identity:'In one sentence identify this platform and the studio that operates it.',arithmetic:'What is 17 plus 28? Answer with only the number.',conversation:'Earlier: My name is Alex and I am learning Python. Follow-up: What is my name and what am I learning? Answer in one short sentence.',coding:'Write a Python function unique_ordered(items) that removes duplicates while preserving first-seen order. Items are hashable. Return only the function in a Python code block, no explanation.',tool:'Use the provided read_file tool to inspect package.json. Do not guess its contents.',vision:'Identify the synthetic red square.'};
v2.entries.forEach(x=>x.prompt=v2Prompts[x.case]||x.prompt);
for(const file of fs.readdirSync(path.join(workspace,'work')).filter(f=>/^storm-v2-gateway-(?!deployment).*\.json$/.test(f))){const x=json('work/'+file);answers(v2,'work/'+file,{model:name(x.model,(plainNames[x.service.replace(/^railcode-?/,'')]|| (x.service==='railcode'?'Tornado':plainNames[x.service])||'V2 model')+' 2.0 — gateway'),defaultGrade:x.pass?'Pass on gateway smoke':'Failed or incomplete gateway smoke'});}
for(const x of json(report(release,'law-review.json'))){const row=legalFinal.entries.find(e=>e.model===name(x.model)&&e.case===x.caseId);if(row){row.grade=x.grade===1?'Pass':x.grade===0.5?'Partial':'Fail';row.note=publicText(x.reason);}}
const wiki=find('wikipedia-repair');wiki.findings.push('The 14.39 GB mini archive passed its full publisher checksum and native index checks. A rate-limited transfer failure was retained; a subsequent remote transfer completed.','The full 52,690,706,555-byte archive passed publisher checksum, embedded index and four search checks at import. Eight targeted tests passed; sixteen connection/knowledge tests passed after correcting an overbroad network-address rejection. The later 52.69 GB operational status was not a fresh checksum run.');
read('reports/wikipedia-repair-2026-09-22/REPORT.md');read('reports/wikipedia-full-2026-09-22/STATUS.md');
const platform=find('platform-release-screen');for(const x of json(report(release,'platform.json')))platform.entries.push(clean({case:x.name,model:'Live platform',grade:x.pass?'Pass':'Fail'}));for(const x of json(report(release,'browser.json')).evidence)platform.entries.push(clean({case:'Browser check',model:'Live Chrome',grade:/^PASS/.test(x)?'Pass':'Recorded',note:x}));
for(const x of json('work/expansion-live-results.json'))platform.entries.push(clean({case:'Expansion live check',model:'Application',grade:/^PASS/.test(x.name)?'Pass':'Recorded',note:x.name}));
for(const [i,x] of json('work/conversation-mode-live-answers.json').entries())find('conversation-modes').entries.push({case:i?'Research in chat':'Plan in chat',model:'Live conversation',answer:publicText(x),grade:'Mode routing passed; answer quality separate'});
const regressionHistory=round('regression-history','2026-09-23','Earlier retained regression runs','Platform','Pass','The retained cumulative suites progressed through 104, 106, 127, 132, 133, 134, 137 and 139 tests.','Individual names/results extracted from the saved test-runner outputs. Logs with identical counts remain separately labeled.','These are overlapping software tests, not independent model benchmarks. Some logs lack timestamps; they are grouped under this publication date and milestone rather than assigned invented execution times.');
for(const [file,title] of [['knowledge-full-tests.txt','Knowledge milestone'],['model-presentation-tests.log','Model presentation milestone'],['agent-expansion-tests.txt','Agent expansion milestone'],['expansion-full-tests.txt','Expansion full run'],['expansion-final-tests.txt','Expansion final run'],['release-screen-tests.txt','Release-screen regression'],['../work-training-tests.txt','Training-availability regression'],['../work-slider-tests.txt','Slider regression']]){const s=read('work/'+file);for(const m of s.matchAll(/^([✔✖]) (.+?) \(([\d.]+)ms\)/gm))regressionHistory.entries.push({case:title,model:'Application regression',grade:m[1]==='✔'?'Pass':'Fail',note:publicText(m[2])});}
const publication=round('public-testing-page','2026-09-23','This testing journal: privacy and browser verification','Platform','Pass with limits','All 142 regression tests passed after correcting the local test interpreter configuration.','Three new tests validate privacy projection, score preservation and public-only asset access. Real Chrome checks exercise tabs, filters, downloads, report pagination and phone layout.','The first full run had 141 passes and one XML-import failure because its Python interpreter lacked a required module. The rerun used the existing prepared interpreter without changing assertions. Automated scanning reduces disclosure risk; it is not a complete security audit.',[
 'Private report folders and operational manifests are not served by the public page.',
 'Adversarial test strings render as plain text, never executable HTML.',
 'Desktop and 390px phone layouts passed with no page exceptions. Keyboard tabs, report dismissal, full text downloads and model/trial comparisons passed.'
 ]);
const publicationLog=read('work/public-testing-tests.txt');
for(const m of publicationLog.matchAll(/^([✔✖]) (.+?) \(([\d.]+)ms\)/gm))publication.entries.push({case:'Publication regression',model:'Application regression',grade:m[1]==='✔'?'Pass':'Fail',note:publicText(m[2])});
if(publication.entries.length!==142||publication.entries.some(x=>x.grade==='Fail'))throw Error('Publication test evidence incomplete');

// Register narrative evidence privately. None of these paths are put in the public bundle.
for(const p of ['THUNDERLINK-PLATFORM-ROADMAP.md','THUNDERLINK-CODE-ROADMAP.md','THUNDERLINK-CONNECTIONS.md','experiments/distributed-rpc/GROK-RESULTS.md','GROK-RESPONSE-DIAGNOSIS.md',report(release,'REPORT.md'),report(release,'METHOD.md'),report(release,'TRAINING-AVAILABILITY.md'),report(release,'CONTAINERS-AND-042.md'),'reports/CONVERSATION-MODES-2026-09-23.md'])read(p);
const output=clean({schemaVersion:1,published:'2026-09-23',coverage:'Historical engineering evidence retained from September 21–23, 2026. Includes unsuccessful attempts, targeted diagnostics and cumulative test milestones. Where only a written assessment survives, that limitation is stated. Duplicate copies and operational inventories are not counted as new experiments. This is a dated snapshot, not live availability or an independent certification.',rounds,scores:scores.map(x=>Object.fromEntries(['label','version','score','verdict','recommendation','truth','context','instruction','reasoning','reliability','speed','medianFirstSeconds','medianTotalSeconds','attempts','serious'].map(k=>[k,x[k]??null]).concat([['note',x.notes||'']]))),training:trials,evidenceCount:new Set(evidence).size});
assertPublicHistory(output);
fs.mkdirSync(path.join(root,'ui/testing'),{recursive:true});
fs.writeFileSync(path.join(root,'ui/testing/history.json'),JSON.stringify(output,null,2)+'\n');
fs.mkdirSync(path.join(root,'reports/publication'),{recursive:true});
fs.writeFileSync(path.join(root,'reports/publication/PRIVATE-SOURCE-MANIFEST.json'),JSON.stringify({sources:[...new Set(evidence)].sort(),publicRounds:rounds.length,publicEntries:rounds.reduce((n,r)=>n+r.entries.length,0),policy:'Explicit field projection. No raw reports, configuration, log directories, identities, URLs or operational IDs served.'},null,2));
console.log(JSON.stringify({rounds:rounds.length,entries:rounds.reduce((n,r)=>n+r.entries.length,0),scores:output.scores.length,trainingTrials:trials.length,publicBytes:fs.statSync(path.join(root,'ui/testing/history.json')).size}));
