const stop=new Set('a an the is are was were what who when where why how do does did can could would should tell me about please explain in on at to of and or for with this that it its which answer answers sentence sentences short cite citation citations relevant article articles wikipedia url source sources two three using only from give describe briefly'.split(' '));
export function topicWords(query){const topic=String(query).split(/\b(?:answer in|respond in|cite (?:a|an|the|your|sources))\b/i)[0];return [...new Set((topic.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]).filter(w=>!stop.has(w)))].slice(0,12);}
export function referenceScore(query,hit){
 const words=topicWords(query),title=new Set(topicWords(hit.title||'')),body=new Set(topicWordsBody(hit.text||''));
 if(!words.length)return 0;
 const titleMatches=words.filter(w=>title.has(w)).length,bodyMatches=words.filter(w=>body.has(w)).length;
 return (titleMatches*3+bodyMatches)/words.length;
}
function topicWordsBody(text){return String(text).toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];}
export function usableReference(query,hit){
 const text=String(hit.text||'').trim();
 // A title/docket alone is not evidence for a holding or factual answer.
 if(text.length<80||text===String(hit.title||'').trim())return false;
 try{if(!['https:','http:'].includes(new URL(hit.url).protocol))return false;}catch{return false;}
 return referenceScore(query,hit)>=0.4;
}
