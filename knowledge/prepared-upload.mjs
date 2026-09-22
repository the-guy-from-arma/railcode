import {open,rm} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import path from 'node:path';

const fail=(message,status=400)=>Object.assign(Error(message),{status});
const MAX_CHUNK=16*1024**2;

// Authenticated operators upload locally rebuilt archives in bounded chunks.
// The API takes collection metadata, never a filesystem path.
export function preparedUploads(directory,{disk,register,verify}){
 let active=null,writing=false,starting=false;
 async function start(metadata){
  if(active||starting)throw fail('A prepared collection upload is already in progress.',409);
  starting=true;
  try{
  const bytes=metadata.bytes;
  if(!Number.isSafeInteger(bytes)||bytes<1||!/^([a-f0-9]{64})$/.test(metadata.sha256))throw fail('Exact byte size and SHA-256 are required.');
  const space=await disk();
  if(space.busy)throw fail('Wait for the existing import.',409);
  if(space.used+bytes+64*1024**2>space.budget||space.free<bytes+256*1024**2)throw fail('Prepared collection does not fit the volume with operating headroom.');
  const id=randomUUID(),file=path.join(directory,'stage-'+id+'.zim');
  const handle=await open(file,'wx',0o600);await handle.close();
  active={id,file,metadata,offset:0};return {id,offset:0,maxChunkBytes:MAX_CHUNK};
  }finally{starting=false;}
 }
 async function chunk(id,offset,stream){
  if(!active||active.id!==id)throw fail('Upload not found.',404);
  if(writing)throw fail('Another chunk is being written.',409);
  if(!Number.isSafeInteger(offset)||offset!==active.offset)throw fail('Upload offset mismatch.',409);
  writing=true;let count=0;const upload=active;const handle=await open(upload.file,'r+');
  try{
   for await(const bytes of stream){count+=bytes.length;if(count>MAX_CHUNK||offset+count>upload.metadata.bytes)throw fail('Chunk exceeds the reserved size.',413);
    let written=0;while(written<bytes.length){const result=await handle.write(bytes,written,bytes.length-written,offset+count-bytes.length+written);written+=result.bytesWritten;}
   }
   await handle.sync();upload.offset+=count;return {id,offset:upload.offset};
  }catch(error){await handle.truncate(offset);throw error;}finally{await handle.close();writing=false;}
 }
 async function finish(id){
  if(!active||active.id!==id)throw fail('Upload not found.',404);
  if(writing)throw fail('Upload is busy.',409);
  const upload=active;if(upload.offset!==upload.metadata.bytes)throw fail('Upload is incomplete.',409);
  writing=true;
  try{
   const hash=createHash('sha256');for await(const bytes of createReadStream(upload.file))hash.update(bytes);
   if(hash.digest('hex')!==upload.metadata.sha256)throw fail('Prepared collection checksum mismatch.');
   const info=await verify(upload.file);const result=await register(upload.file,upload.metadata,info);
   active=null;return result;
  }finally{writing=false;}
 }
 async function cancel(id){if(!active||active.id!==id)throw fail('Upload not found.',404);if(writing)throw fail('Upload is busy.',409);await rm(active.file,{force:true});active=null;}
 return {start,chunk,finish,cancel,get busy(){return active!==null||starting;},status(id){if(!active||active.id!==id)throw fail('Upload not found.',404);return{id,offset:active.offset,maxChunkBytes:MAX_CHUNK};}};
}
