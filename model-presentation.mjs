// ThunderLink release versions describe our model offering, not parameter size.
export const validVersion=value=>typeof value==='string'&&/^\d{1,3}(?:\.\d{1,3}){0,2}$/.test(value);
export function presentation(model,settings=new Map()){
 const saved=settings.get(model.name);
 const version=saved?.version??model.version??'1.0';
 const comingSoon=saved?.comingSoon??model.comingSoon??model.name.startsWith('law-');
 const label=String(model.label||model.name).replace(/(?: v)?\d+(?:\.\d+){0,2}(?= \(|$)/,'').trim();
 const split=label.indexOf(' (');
 return {version,comingSoon,label:split<0?`${label} ${version}`:`${label.slice(0,split)} ${version}${label.slice(split)}`};
}
export function comingSoonModels(approved,settings=new Map()){
 return new Set(approved.filter(m=>presentation(m,settings).comingSoon).map(m=>m.name));
}
