import fs from 'node:fs';
import {publicText} from './testing-public.mjs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const results=JSON.parse(fs.readFileSync(process.argv[2]));
const reviews=process.argv[3]?JSON.parse(fs.readFileSync(process.argv[3])):{};
const manifest=JSON.parse(fs.readFileSync(path.join(root,'media/models.json')));
const measured=v=>Number.isFinite(v)?v:'not measured';
const names={heatwave:'Heatwave 0.5',duststorm:'Duststorm 0.5',riptide:'Riptide 0.5'};
const descriptions={heatwave:'FLUX.2 Klein 4B: a four-step image candidate.',duststorm:'Sana Sprint 1.6B: a smaller two-step image candidate.',riptide:'Wan 2.1 T2V 1.3B: a CPU video feasibility candidate.'};
const report={schemaVersion:1,updated:new Date().toISOString(),summary:'We are testing image and video generation on isolated Railway CPU workers. This is a feasibility study, not a claim that these candidates are the best models overall.',release:'Not released for public generation. Download integrity, successful execution, visual quality and usable latency are separate gates.',method:'A pass requires a valid image or video, reviewed prompt adherence and visual quality, acceptable latency, and reliability. Initial probes use five English image prompts and one fixed seed; these are small engineering samples, not standard industry benchmarks. Image resolutions differ: Heatwave 512 square and Duststorm 1024 square, so timings are not a controlled model ranking. A reduced video diagnostic is not equivalent to full-resolution video. Every request uses a fresh model process, but later requests can benefit from operating-system file caching. The first post-import request is not a controlled cold-boot measurement. No score is assigned before visual review.',models:[]};
for(const[id,m]of Object.entries(manifest)){
 const r=results[id]||{},prep=r.preparation||{},runs=[];
 for(const job of r.jobs||[]){
  const result=job.result||{};
  const status=job.status==='completed'?'GENERATED · REVIEW PENDING':['failed','timed_out','interrupted'].includes(job.status)?'FAIL':'RUNNING';
  runs.push({label:String(job.case||'Generation probe').replace(/[^a-zA-Z0-9 -]/g,''),status,prompt:publicText(job.prompt), finding:job.status==='completed'?'An output file was generated. Visual quality and user-release suitability have not yet been approved.':job.status==='timed_out'?'The process exceeded the 20-minute generation deadline.':job.status==='failed'?'The generation runtime failed. This is an execution failure, not a completed quality test.':job.status==='interrupted'?'The process was interrupted.':'The request is still running; no result is claimed.',timing:Number.isFinite(job.elapsedSeconds)?`End-to-end: ${job.elapsedSeconds} seconds. Load: ${measured(result.loadSeconds)} seconds. Peak process RSS: ${measured(result.peakRssGB)} GB. Profile: ${job.profile==='diagnostic'?'diagnostic':'standard'}. Dimensions: ${Number(result.parameters?.width)||'unavailable'} × ${Number(result.parameters?.height)||'unavailable'}. Steps: ${Number(result.parameters?.num_inference_steps)||'unavailable'}. Frames: ${Number(result.parameters?.num_frames)||'still image'}.`:'Timing pending.'});
 }
 for(const run of runs){const review=reviews[id]?.[run.label];if(review&&['PASS','PARTIAL','FAIL'].includes(review.grade)&&run.status.startsWith('GENERATED')){run.status=review.grade;run.finding=publicText(review.note);run.review='Visual inspection by the coding assistant; no independent human panel. Single seed, small sample.';run.artifact=id+'-'+run.label+(id==='riptide'?'.mp4':'.png');if(id==='riptide')run.poster=id+'-'+run.label+'-contact.png';}}
 report.models.push({name:names[id],kind:m.kind==='wan'?'VIDEO':'IMAGE',status:runs.some(x=>x.status==='FAIL')?'FAIL':runs.length&&runs.every(x=>['PASS','PARTIAL'].includes(x.status))?'PROMISING · NOT RELEASED':runs.length?'TESTING':prep.state==='failed'?'PREPARATION FAILED':'PREPARING',description:descriptions[id],source:'https://huggingface.co/'+m.repo,configuration:`24 vCPU · 24 GB RAM · 50 GB volume · ${Math.round(m.weightBytes/1e7)/100} GB selected files · CPU only`,license:m.license+(id==='duststorm'?'; embedded Gemma text encoder has additional Gemma terms.':'.'),integrity:prep.state==='ready'?'Integrity passed: all selected file sizes and available publisher SHA-256 checksums verified.':prep.state==='failed'?'Preparation failed; integrity is not approved.':`Preparation pending; ${Number.isFinite(prep.verifiedBytes)?Math.round(prep.verifiedBytes/1e7)/100:0} GB verified so far.`,runs});
}
const serialized=JSON.stringify(report,null,2);
if(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b|\.railway\.app|Bearer |C:\\Users|ssh\./i.test(serialized))throw Error('Private infrastructure data in public report');
fs.writeFileSync(path.join(root,'ui/testing/media.json'),serialized+'\n');
const lines=['THUNDERLINK IMAGE & VIDEO TESTING',report.updated,'',report.summary,report.release,'',report.method];
for(const m of report.models){lines.push('',m.name+' — '+m.status,m.description,m.configuration,m.integrity,m.license,m.source);for(const r of m.runs)lines.push('',r.label+' — '+r.status,r.prompt,r.finding,r.timing,r.review||'');}
fs.writeFileSync(path.join(root,'ui/testing/media-report.txt'),lines.join('\n')+'\n');
console.log(JSON.stringify({models:report.models.length,retainedRuns:report.models.reduce((n,m)=>n+m.runs.length,0)}));
