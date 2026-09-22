import {mkdir,readFile,writeFile,rename,rm,stat} from 'node:fs/promises';
import {createWriteStream,createReadStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {Transform} from 'node:stream';
import {createHash,randomUUID} from 'node:crypto';
import path from 'node:path';
export const validVersion=v=>typeof v==='string'&&/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.test(v);
export function compareVersions(a,b){if(!validVersion(a)||!validVersion(b))throw Error('Invalid version');const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<3;i++)if(x[i]!==y[i])return Math.sign(x[i]-y[i]);return 0;}
export const canDownloadCode=user=>!!user&&(user.isAdmin===true||['dev','developer'].includes(user.role));
const fail=(message,status=400)=>Object.assign(Error(message),{status});
export function codeReleases(directory){
 let uploading=false;
 async function latest(){try{return JSON.parse(await readFile(path.join(directory,'code-latest.json'),'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}}
 async function publish(req){
  if(uploading)throw fail('A release is already uploading',409);
  const version=req.headers['x-code-version'],minimumVersion=req.headers['x-code-minimum-version']||'0.4.0',sha256=req.headers['x-content-sha256'];
  if(!validVersion(version)||!validVersion(minimumVersion)||compareVersions(minimumVersion,version)>0||!/^[a-f0-9]{64}$/.test(sha256||''))throw fail('Valid version, minimum version and SHA-256 required');
  uploading=true;const temporary=path.join(directory,randomUUID()+'.tmp'),manifest=temporary+'.json';
  try{
   const current=await latest();if(current&&compareVersions(version,current.version)<=0)throw fail('Publish a higher version; existing releases cannot be overwritten',409);
   await mkdir(directory,{recursive:true});let size=0,header=Buffer.alloc(0);const hash=createHash('sha256');
   await pipeline(req,new Transform({transform(chunk,_,done){size+=chunk.length;if(size>256*1024*1024)return done(fail('Release exceeds 256 MB',413));if(header.length<2)header=Buffer.concat([header,chunk]).subarray(0,2);hash.update(chunk);done(null,chunk);}}),createWriteStream(temporary,{flags:'wx',mode:0o600}));
   if(header.toString()!=='MZ'||size<1024||hash.digest('hex')!==sha256)throw fail('Invalid Windows executable or checksum mismatch');
   const release={version,minimumVersion,sha256,size,publishedAt:new Date().toISOString(),downloadPath:'/api/code-release/download?version='+version};
   await rename(temporary,path.join(directory,'ThunderLink-Code-'+version+'.exe'));
   await writeFile(manifest,JSON.stringify(release),{flag:'wx',mode:0o600});await rename(manifest,path.join(directory,'code-latest.json'));return release;
  }finally{uploading=false;await rm(temporary,{force:true});await rm(manifest,{force:true});}
 }
 async function route({req,res,url,user,internal,send}){
  if(url.pathname==='/api/admin/code-release'&&req.method==='PUT'){if(!internal)return send(403,{error:'Release publisher authorization required'});return send(200,{release:await publish(req)});}
  if(req.method!=='GET')return send(405,{error:'Method not allowed'});
  const release=await latest(),allowed=canDownloadCode(user);
  if(url.pathname==='/api/code-release')return send(200,{available:!!release,canDownload:allowed,release});
  if(url.pathname!=='/api/code-release/download')return send(404,{error:'Not found'});
  if(!allowed)return send(user?403:401,{error:'Developer access is required to download this preview.'});
  if(!release)return send(404,{error:'The developer preview has not been published yet.'});
  if(url.searchParams.get('version')&&url.searchParams.get('version')!==release.version)return send(409,{error:'A newer release is available. Check for updates again.'});
  const file=path.join(directory,'ThunderLink-Code-'+release.version+'.exe'),info=await stat(file);
  if(info.size!==release.size)throw fail('Release is unavailable',503);
  res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':release.size,'Content-Disposition':'attachment; filename="ThunderLink-Code-Setup-'+release.version+'.exe"','Cache-Control':'private, no-store','X-Content-SHA256':release.sha256});await pipeline(createReadStream(file),res);
 }
 return {route,latest,publish};
}
