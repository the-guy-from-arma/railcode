'use strict';
const valid=v=>typeof v==='string'&&/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/.test(v);
function compare(a,b){if(!valid(a)||!valid(b))throw Error('Invalid release version');const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<3;i++)if(x[i]!==y[i])return Math.sign(x[i]-y[i]);return 0;}
function updateStatus(current,data){
 if(!data?.available)return {current,available:false};
 const r=data.release;if(!r||!valid(r.version)||!valid(r.minimumVersion)||compare(r.minimumVersion,r.version)>0||!/^[a-f0-9]{64}$/.test(r.sha256)||!Number.isSafeInteger(r.size)||r.size<1024||r.size>256*1024*1024)throw Error('Invalid update information');
 return {current,version:r.version,available:compare(r.version,current)>0,required:compare(current,r.minimumVersion)<0,canDownload:data.canDownload===true};
}
module.exports={updateStatus,compare};
