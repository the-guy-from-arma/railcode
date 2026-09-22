'use strict';
const path=require('node:path');
function assetPath(base,url,method='GET') {
  try {
    const u=new URL(url),name=decodeURIComponent(u.pathname).slice(1);
    if(u.protocol!=='thunder-code:'||u.host!=='app'||method!=='GET'||u.username||u.password||/[\\\x00-\x1f]/.test(name)||name.split('/').some(p=>p==='..'||p.includes(':')))return null;
    if(!/^(renderer\/|node_modules\/(monaco-editor\/min\/|@xterm\/(xterm|addon-fit)\/(lib|css)\/))/.test(name))return null;
    const resolved=path.resolve(base,name),relative=path.relative(base,resolved);
    return relative&&!relative.startsWith('..')&&!path.isAbsolute(relative)?resolved:null;
  }catch{return null;}
}
module.exports={assetPath};
