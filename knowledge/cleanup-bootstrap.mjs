// One-time repair for the four newly provisioned knowledge volumes that
// accidentally ran the root Qwen preload image. Never enabled on model workers.
import {readFile,realpath,rm,stat} from 'node:fs/promises';
const allowed=new Set(['b40c1297-7ca9-467a-ab55-70f58b78330c','1059f05c-99bc-4587-9224-337f12955b10','50d7825d-2812-471c-82d2-1d8ba9b69935','92b91664-37f4-4867-9bf9-fe1e1ef13747']);
export async function cleanupBootstrap(){
 if(process.env.KNOWLEDGE_CLEANUP_BOOTSTRAP_QWEN!=='1'||!allowed.has(process.env.RAILWAY_SERVICE_ID))return;
 const root='/data/models',manifest=root+'/manifests/registry.ollama.ai/library/qwen3/4b';
 let data;try{if(await realpath(root)!==root)throw Error('Unexpected models path');data=JSON.parse(await readFile(manifest,'utf8'));}catch(e){if(e.code==='ENOENT')return;throw e;}
 const entries=[data.config,...data.layers];const prefixes=['3e4cb1417446','2d54db2b9bb2','d18a5cc71b84','cff3f395ef37','e18a783aae55'];
 if(entries.length!==5||entries.some(x=>!/^sha256:[a-f0-9]{64}$/.test(x.digest)||!prefixes.some(p=>x.digest.slice(7).startsWith(p))))throw Error('Unexpected bootstrap manifest; manual review required');
 let removed=0;for(const x of entries){const p=root+'/blobs/'+x.digest.replace(':','-');try{if(await realpath(p)!==p)throw Error('Unexpected blob path');removed+=(await stat(p)).size;await rm(p);}catch(e){if(e.code!=='ENOENT')throw e;}}
 await rm(manifest);console.log('Removed accidental knowledge-volume preload bytes:',removed);
}
