// Public evidence is a projection, never a copy of operational records.
export function publicText(value) {
  return String(value ?? '')
    .replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, '[Internal reasoning omitted]')
    .replace(/https?:\/\/[^\s<>"')\]]+/gi, '[source link omitted]')
    .replace(/\b[a-z][a-z\d+.-]*:\/\/[^\s]+/gi, '[address omitted]')
    .replace(/\b[\w.-]+@[\w.-]+\b/g, '[account omitted]')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[identifier omitted]')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g, '[address omitted]')
    .replace(/\b(?:[a-f\d]{1,4}:){2,}[a-f\d:]+\b/gi, '[address omitted]')
    .replace(/\b[\w.-]+\.(?:internal|railway\.app|railway\.internal|example\.invalid|localhost)\b/gi, '[host omitted]')
    .replace(/\b[A-Z]:[\\/][^\s"<>]+/gi, '[local path omitted]')
    .replace(/(?:\/(?:data|app|home|tmp|proc|Users)\/)[^\s"<>]+/g, '[runtime path omitted]')
    .replace(/\b(?:Bearer\s+\S+|(?:sk-|ghp_|github_pat_|hf_)[A-Za-z0-9_-]{12,})/gi, '[credential omitted]')
    .replace(/\b[A-Za-z0-9_-]+::[A-Za-z0-9_./:-]+/g, '[internal model route omitted]')
    .replace(/\b[0-9a-f]{32,}\b/gi, '[digest omitted]')
    .replace(/\b(?:service|container|environment|project|deployment|account|user|session)[_-]?id\s*[:=]\s*\S+/gi, '[operational identifier omitted]');
}

const forbidden = /https?:\/\/|\b[\w.-]+@[\w.-]+\b|\b[0-9a-f]{8}-[0-9a-f-]{27,}\b|\b(?:\d{1,3}\.){3}\d{1,3}\b|\b[A-Z]:\\|railway\.(?:app|internal)|Bearer\s+|\b(?:sk-|ghp_|github_pat_|hf_)[\w-]{12,}|\b\w+::[\w-]+/i;
export function assertPublicHistory(history) {
  const allowed = new Set(['schemaVersion','published','coverage','rounds','scores','training','id','title','date','category','outcome','summary','method','limitations','findings','tables','columns','rows','entries','model','case','prompt','expected','answer','grade','note','seconds','firstSeconds','completed','label','score','verdict','recommendation','truth','context','instruction','reasoning','reliability','speed','medianFirstSeconds','medianTotalSeconds','attempts','serious','version','steps','trainingSeconds','baseline','candidate','examples','exactMatch','tokenF1','meanSeconds','answerableF1','abstention','labelAccuracy','status','baselineLoss','candidateLoss','evidenceCount','test','result']);
  function visit(x) {
    if (typeof x === 'string' && forbidden.test(x)) throw Error('Private data detected in public evidence');
    if (Array.isArray(x)) { x.forEach(visit); return; }
    if (x && typeof x === 'object') for (const [k,v] of Object.entries(x)) { if (!allowed.has(k)) throw Error('Non-public field: '+k); visit(v); }
  }
  visit(history);
  if (new Set(history.rounds.map(r=>r.id)).size !== history.rounds.length) throw Error('Duplicate round');
  for(const r of history.rounds) if(!r.method || !r.limitations || !r.summary) throw Error('Incomplete methodology: '+r.id);
  return history;
}
