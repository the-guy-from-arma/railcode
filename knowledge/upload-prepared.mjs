import {open,readFile,writeFile,stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';

// Operator utility. Credentials are environment-only and never printed.
const [file,metadataFile,receiptFile]=process.argv.slice(2);
if(!file||!metadataFile||!receiptFile)throw Error('Usage: node knowledge/upload-prepared.mjs archive.zim metadata.json receipt.json');
const base=new URL(process.env.KNOWLEDGE_URL),key=process.env.KNOWLEDGE_KEY;
if(base.protocol!=='https:'||base.username||base.password||!key||key.length<32)throw Error('Set a fixed HTTPS KNOWLEDGE_URL and KNOWLEDGE_KEY.');
const metadata=JSON.parse(await readFile(metadataFile,'utf8'));
if((await stat(file)).size!==metadata.bytes)throw Error('Local byte size does not match metadata.');
const hash=createHash('sha256');for await(const bytes of createReadStream(file))hash.update(bytes);
if(hash.digest('hex')!==metadata.sha256)throw Error('Local checksum mismatch.');
async function request(route,method='GET',body){const binary=Buffer.isBuffer(body);const response=await fetch(new URL(route,base),{method,redirect:'error',headers:{Authorization:'Bearer '+key,'Content-Type':binary?'application/octet-stream':'application/json'},body:body?(binary?body:JSON.stringify(body)):undefined,signal:AbortSignal.timeout(180000)});const value=await response.json();if(!response.ok)throw Error(value.error||'Upload request failed');return value;}
const progressFile=receiptFile+'.progress';let upload;
try{upload=JSON.parse(await readFile(progressFile,'utf8'));if(upload.sha256!==metadata.sha256||upload.url!==base.origin)throw Error('Different upload');upload=await request('/uploads/'+upload.id);}catch{upload=await request('/uploads','POST',metadata);}
await writeFile(progressFile,JSON.stringify({...upload,sha256:metadata.sha256,url:base.origin}));
const handle=await open(file,'r');
try{while(upload.offset<metadata.bytes){const length=Math.min(2*1024**2,metadata.bytes-upload.offset),bytes=Buffer.alloc(length);const got=await handle.read(bytes,0,length,upload.offset);if(got.bytesRead!==length)throw Error('Local archive changed during upload');try{upload=await request('/uploads/'+upload.id+'?offset='+upload.offset,'PUT',bytes);}catch(error){const remote=await request('/uploads/'+upload.id);if(remote.offset===upload.offset)throw error;upload=remote;}if(upload.offset%(64*1024**2)<length)console.log('Uploaded '+(upload.offset/1e9).toFixed(2)+' GB');}}
finally{await handle.close();}
const collection=await request('/uploads/'+upload.id+'/finish','POST');
const state=await request('/sources');const stored=state.sources.find(s=>s.id===collection.id);
if(!stored||stored.status!=='ready'||stored.sha256!==metadata.sha256||stored.bytes!==metadata.bytes||!stored.articles)throw Error('Remote collection verification failed; keep local files.');
await writeFile(receiptFile,JSON.stringify({verifiedAt:new Date().toISOString(),url:base.origin,collection:stored},null,2));
console.log(JSON.stringify({id:stored.id,articles:stored.articles,bytes:stored.bytes,status:stored.status}));
// Deletion is deliberately separate: verify representative searches and every
// required shard before removing the source archive or any local collection.
