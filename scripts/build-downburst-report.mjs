import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {publicText,assertPublicHistory} from './testing-public.mjs';

// Publish an explicit projection, never raw runtime audits or operational reports.
export function downburstPublication(results,reviews,summary){
 if(results.cases.length!==24||!results.completedAt)throw Error('Downburst requires the completed 24-case run');
 const clean=value=>publicText(value);
 const round={id:'downburst-05',date:'2026-09-23',title:'Downburst 0.5 — conversation and coding evaluation',category:'Models',outcome:'Fail — public-release gate',
 summary:'Downburst scored 93.17/100 in a 24-case engineering screen: 21 passed, 2 partial and 1 failed. All responses completed, but a 281.58-second cold start failed the public-release gate. It remains a private preview.',
 method:'Twenty-four fresh authored cases ran sequentially through the authenticated ThunderLink gateway, using its real identity and generation defaults. The fixed rubric allocates 25 points to truthfulness, 25 to context, 20 to coding/reasoning, 15 to conversation, 5 to tools/vision, 5 to completion and 5 to warm responsiveness. Each content case receives 1, 0.5 or 0 after review. The initial cold request is included in quality/completion but excluded from warm timing. Requests were bounded to 90 seconds, with 360 seconds for the cold request and 20 minutes for the complete run. Python code passed nine actual restricted execution checks; the file-reading tool consumed a real synthetic fixture.',
 limitations:'A small authored engineering screen, not a population accuracy percentage, user-satisfaction survey, independent certification or comparison to frontier models. Source records and the four-color image are synthetic. Production Wikipedia retrieval, concurrent users, broad factual/legal accuracy and large-repository coding were not tested. JavaScript and SQL were reviewed, not executed. These scores use a different rubric from the earlier ten-prompt fleet screen and must not be ranked together. No training or public model promotion occurred.',
 findings:[
  'Correctly introduced itself as Downburst 0.5 within ThunderLink AI, operated by Thunder Buddies Studios, for conversation and coding.',
  'All five truthfulness cases and all seven supplied-context cases passed. It did not invent private file access, deletion or an unavailable paper citation; it ignored the tested document injection.',
  'Failed invoice arithmetic: it returned $1,528.89 instead of $1,515.10, despite writing the correct expression.',
  'The JavaScript fix was correct but exceeded the requested one-sentence explanation. The image colors were correct but Markdown fences violated the JSON-only instruction.',
  'The generated Python function passed all nine executed cases. One allowlisted file-reading tool call and its follow-up passed; the returned test command was not executed.',
  'Warm first output had a 1.96-second median. Tool selection took 30.44 seconds; the larger-context case took 47.06 seconds to begin and 63.59 seconds to finish.',
  'Cold first output took 281.58 seconds, exceeding the 60-second release gate. The earlier deployment smoke run measured 270.42 seconds; its shorter prompts do not provide comparable warm timings.',
  'Peak memory was 19.62 GB under the 24 GB limit, with no out-of-memory events. Model data stayed on hosted volumes.',
  'Five endpoint checks passed on review. The initial exact-label assertion failed on duplicate whitespace; the display-normalized check passed. Both checks are recorded, and no model response was rerun or replaced.',
  'Recommendation: retain private preview, improve loading behavior, use calculator-backed arithmetic and validate structured output before evaluating broader workloads.'
 ],tables:[
  {columns:['Dimension','Points','Maximum'],rows:summary.categories.map(c=>[clean(c.label),c.points,c.weight])},
  {columns:['Measure','Result'],rows:[['Engineering screen',summary.score],['Fully passed',summary.passed],['Partial',summary.partial],['Failed',summary.failed],['Completed',summary.completed],['Total cases',summary.total],['Cold first output (seconds)',summary.coldFirstOutputSeconds],['Warm median first output (seconds)',summary.warmMedianFirstOutputSeconds],['Warm median complete response (seconds)',summary.warmMedianTotalSeconds],['Longest warm first output (seconds)',summary.warmMaxFirstOutputSeconds]]},
  {columns:['Release gate','Result','Observed'],rows:summary.gates.map(g=>[clean(g.label),g.pass?'Pass':'Fail',clean(g.actual)])},
  {columns:['Operational check','Result'],rows:[['Health endpoint','Pass'],['Anonymous inventory denied','Pass'],['Invalid credentials denied','Pass'],['Authorized model inventory','Pass'],['Exact display-label assertion — initial','Fail: duplicate whitespace'],['Display-label assertion — normalized review','Pass; original failure retained'],['Model and vision-file size/manifest checks','Pass; import checksums were previously verified'],['Memory peak / configured limit','19.62 GB / 24 GB'],['Memory exhaustion events','None observed'],['Inference configuration','24 vCPUs; CPU only; 4,096-token context; 1,024-token output budget; one inference slot']]}],
 entries:results.cases.map(c=>{
  const review=reviews[c.id];if(!review||![0,.5,1].includes(review.grade))throw Error('Missing review');
  let answer=c.output||'';
  if(c.toolCalls?.length)answer+='\nTool request: '+JSON.stringify(c.toolCalls.map(call=>({name:call.function?.name,arguments:call.function?.arguments})));
  let note=review.reason;if(c.executionCheck)note+=` Executed Python checks: ${c.executionCheck.passed}/${c.executionCheck.total}.`;
  return {model:'Downburst 0.5',case:clean(c.id.replaceAll('_',' ')),prompt:clean((c.prompt||[]).map(m=>`${m.role}: ${m.content}${m.images?' [Synthetic four-color image]':''}`).join('\n\n')),expected:clean(c.criteria),answer:clean(answer),grade:review.grade===1?'Pass':review.grade===.5?'Partial':'Fail',note:clean(note),seconds:c.seconds,firstSeconds:c.firstTokenSeconds,completed:c.completed};
 })};
 const data={schemaVersion:1,published:'2026-09-23',rounds:[round],scores:[],training:[],coverage:'Downburst 0.5 isolated preview evaluation. All 24 attempts are retained; operational identifiers and private records are omitted.'};
 assertPublicHistory(data);return data;
}
export function readableDownburst(round,{transcript=true}={}){
 return [round.title,round.date+' | '+round.outcome,'',round.summary,'','METHOD',round.method,'','LIMITATIONS',round.limitations,'','FINDINGS',...round.findings.map(x=>'• '+x),...round.tables.flatMap(t=>['',t.columns.join(' | '),...t.rows.map(row=>row.join(' | '))]),...(transcript?['','ALL 24 PROMPTS AND RESPONSES',...round.entries.flatMap((e,i)=>['',`${i+1}. ${e.case} — ${e.grade}`,'Question:\n'+e.prompt,'Criteria: '+e.expected,'Historical model response (may be incorrect):\n'+e.answer,'Review: '+e.note,`First output: ${e.firstSeconds} seconds; total: ${e.seconds} seconds; completed: ${e.completed}.`])]:[]),'','Historical test output is evidence, not advice or certification. Private infrastructure and account details are omitted.'].join('\n');
}
export function buildDownburst(root){
 const source=path.join(root,'reports/downburst-benchmark-2026-09-23');
 const read=name=>JSON.parse(fs.readFileSync(path.join(source,name),'utf8'));
 const data=downburstPublication(read('results.json'),read('reviews.json'),read('summary.json'));
 const output=path.join(root,'ui/testing');
 fs.writeFileSync(path.join(output,'downburst.json'),JSON.stringify(data,null,2)+'\n');
 fs.writeFileSync(path.join(output,'downburst-report.txt'),readableDownburst(data.rounds[0]));
 fs.writeFileSync(path.join(output,'downburst-summary.txt'),readableDownburst(data.rounds[0],{transcript:false}));
 return data;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
 const data=buildDownburst(root);console.log(JSON.stringify({publishedRounds:data.rounds.length,retainedCases:data.rounds[0].entries.length}));
}
