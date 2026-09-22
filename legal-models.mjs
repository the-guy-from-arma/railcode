// Preview eligibility is enforced in roleCanUse, including direct/Auto requests.
export const legalModels=[
 {id:'law-saul',title:'Sinkhole',repo:'mradermacher/Saul-7B-Instruct-v1-GGUF',revision:'d29201363c90e5c2caf4e01a6f315db1956f45c5',quant:'Q4_K_M',bytes:4368440448,jurisdiction:'English-language legal text',memoryGB:7},
 {id:'law-legalone17',title:'Derecho',repo:'mradermacher/LegalOne-1.7B-GGUF',revision:'db21a008f92fce7e8b63842498540a4bc30e39cc',quant:'Q4_K_M',bytes:1282440000,jurisdiction:'Primarily Chinese law; English supported',memoryGB:3},
 {id:'law-legalone4',title:'Ice Storm',repo:'mradermacher/LegalOne-4B-GGUF',revision:'b3ebd5b23879c4274c8d6dc7fc64126c4be9ca0e',quant:'Q4_K_M',bytes:2716525120,jurisdiction:'Primarily Chinese law; English supported',memoryGB:5}
].map(m=>({...m,name:m.id+'::hf-'+m.repo.replace('/','-')+':'+m.quant,label:m.title+' (Thunder Law)',category:'law',auto:false,tools:false,contextLimit:2048,outputLimit:1024}));
export const legalPreview=model=>typeof model==='string'&&model.startsWith('law-');
export function legalComingSoon(approved,visible){const ready=new Set(visible.map(m=>m.name));return approved.filter(m=>legalPreview(m.name)&&!ready.has(m.name)).map(m=>({name:m.name,label:m.label,comingSoon:true}));}
