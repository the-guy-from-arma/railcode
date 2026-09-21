export const AUTO_MODEL = 'thunderlink-auto';
export const AUTO_LABEL = 'ThunderLink Auto (Chooses a model for your request)';
const categories = new Set(['everyday','conversation','writing','coding','research','planning','reasoning','math','multilingual','structured','vision']);
const rules = [
  ['coding', /```|\b(debug|code|coding|javascript|typescript|python|sql|function|compiler|repository|stack trace|programming|html|css)\b/i],
  ['math', /\b(calculate|equation|algebra|calculus|integral|probability|arithmetic|math|solve for)\b|\d\s*[+*/=]\s*\d/i],
  ['multilingual', /\b(translate|translation|multilingual|in spanish|in french|in german|in chinese)\b|[\u0400-\u052f\u0600-\u06ff\u3040-\u30ff\u3400-\u9fff]/i],
  ['structured', /\b(json|csv|schema|structured|table format)\b/i],
  ['research', /\b(research|sources|citations|latest|current news|look up|search the web)\b/i],
  ['planning', /\b(plan|planning|roadmap|strategy|milestones|schedule)\b/i],
  ['writing', /\b(write|rewrite|draft|story|poem|essay|email|creative|writing)\b/i],
  ['reasoning', /\b(analy[sz]e|analysis|explain|reason|reasoning|compare|evaluate|tradeoffs|why)\b/i],
  ['conversation', /\b(feel|feeling|talk|chat|lonely|conversation)\b/i],
];
export function classifyRequest(messages) {
  const recent = messages.filter(m => m.role === 'user').slice(-2);
  const latest = recent.at(-1)?.content || '';
  const text = latest.length < 80 ? recent.map(m => m.content).join('\n').slice(-8000) : latest.slice(-8000);
  return rules.find(([,pattern]) => pattern.test(text))?.[0] || 'everyday';
}
export function catalogModel(entry) {
  // Legacy purpose labels are metadata too; never inspect weather names or weight IDs.
  const purpose = String(entry.description || entry.label?.match(/\((.*)\)/)?.[1] || '');
  const explicit = Array.isArray(entry.capabilities);
  const capabilities = explicit ? entry.capabilities.filter(c => categories.has(c)) : rules.filter(([,r]) => r.test(purpose)).map(([c]) => c);
  if (!explicit && /general|assistance|everyday|simple|quick|short/i.test(purpose)) capabilities.push('everyday','conversation');
  if (!explicit && /logical|analysis|explanations|learning|instructions|reasoning/i.test(purpose)) capabilities.push('reasoning');
  if (!explicit && /visual|vision|image/i.test(purpose)) capabilities.push('vision');
  const speed = ['fast','balanced','deep'].includes(entry.speed) ? entry.speed : /short|quick|simple/i.test(purpose) ? 'fast' : 'balanced';
  return {name:entry.name,label:entry.label || 'ThunderLink model',capabilities:[...new Set(capabilities)],speed,
    priority:Number.isFinite(entry.priority) ? Math.max(-10,Math.min(10,entry.priority)) : 0,
    contextLimit:Number.isInteger(entry.contextLimit) ? Math.max(1024,Math.min(8192,entry.contextLimit)) : 4096,
    outputLimit:Number.isInteger(entry.outputLimit) ? Math.max(64,Math.min(2048,entry.outputLimit)) : 1024,
    auto:entry.auto !== false,vision:entry.vision === true,tools:entry.tools === true};
}
export function rankModels(catalog, {category,installed,locks,permitted}) {
  const score = m => (m.capabilities.includes(category) ? 100 : m.capabilities.includes('everyday') ? 10 : 0) +
    (category === 'everyday' || category === 'conversation' ? {fast:20,balanced:5,deep:0}[m.speed] : {fast:0,balanced:5,deep:7}[m.speed]) + m.priority;
  return catalog.map(catalogModel).filter(m => m.auto && installed.has(m.name) && !locks.has(m.name) && permitted(m.name) && (category !== 'vision' || m.vision))
    .sort((a,b) => score(b)-score(a) || a.name.localeCompare(b.name));
}
export function boundedHistory(messages, maxCharacters) {
  const result=[];let used=0;
  for (let i=messages.length-1;i>=0;i--) {
    const m=messages[i],cost=m.content.length+32;
    if (used+cost > maxCharacters) { if (!result.length) throw Object.assign(Error('This message is too long for Auto. Shorten it or select a model manually.'),{status:413}); break; }
    result.unshift({role:m.role,content:m.content});used+=cost;
  }
  while (result.length>1 && result[0].role!=='user') result.shift();
  return result;
}
