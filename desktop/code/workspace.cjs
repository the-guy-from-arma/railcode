'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const exec = promisify(execFile);
const MAX_FILE = 1024 * 1024;
const omitted = new Set(['node_modules', 'vendor', 'dist', 'build', '.next', '.venv', 'release']);
const protectedName = s => /^\.git$|^\.env(?:rc$|\.|$)|^\.netrc$|^\.kube$|^\.gcloud$|^\.ssh$|^\.aws$|^\.azure$|^\.npmrc$|^\.pypirc$|^credentials(?:\.|$)|^secrets?(?:\.|$)|^id_(?:rsa|ed25519|ecdsa)(?:\.|$)|\.(?:pem|p12|pfx|key)$/i.test(s);
const hash = content => crypto.createHash('sha256').update(content).digest('hex');
function relativeName(name = '.') {
  if (typeof name !== 'string' || name.length > 1000 || /[\x00-\x1f:]/.test(name) || path.isAbsolute(name)) throw Error('Use a relative project path');
  const parts = name.split(/[\\/]/);
  if (parts.some(p => p === '..' || (p !== '.' && (/[. ]$/.test(p) || /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(p))) || protectedName(p))) throw Error('Protected or invalid project path');
  return parts.filter(p => p && p !== '.').join(path.sep) || '.';
}
class Workspace {
  static async open(folder) {
    const root = await fs.realpath(folder);
    if (!(await fs.stat(root)).isDirectory()) throw Error('Choose a project directory');
    return new Workspace(root);
  }
  constructor(root) { this.root = root; this.serial = Promise.resolve(); }
  async resolve(name = '.', {missing = false} = {}) {
    name = relativeName(name);
    let target = this.root;
    for (const part of name === '.' ? [] : name.split(path.sep)) {
      target = path.join(target, part);
      try {
        const stat = await fs.lstat(target);
        if (stat.isSymbolicLink()) throw Error('Links and junctions are not accessible');
        const real = await fs.realpath(target);
        const rel = path.relative(this.root, real);
        if (rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) throw Error('Path escapes project');
      } catch (e) { if (!missing || e.code !== 'ENOENT') throw e; }
    }
    if (await fs.realpath(this.root) !== this.root) throw Error('Project location changed; reopen it');
    return target;
  }
  mutate(fn) { const result = this.serial.then(fn); this.serial = result.catch(() => {}); return result; }
  async list(name = '.') {
    const base = await this.resolve(name);
    const entries = await fs.readdir(base, {withFileTypes:true});
    return entries.filter(e => !protectedName(e.name) && !e.isSymbolicLink()).slice(0,2000).map(e => ({name:e.name,path:path.relative(this.root,path.join(base,e.name)).replaceAll('\\','/'),directory:e.isDirectory()})).sort((a,b) => Number(b.directory)-Number(a.directory)||a.name.localeCompare(b.name));
  }
  async read(name) {
    const file = await this.resolve(name), handle = await fs.open(file,'r');
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size > MAX_FILE) throw Error('Only text files up to 1 MiB can be opened');
      if (stat.nlink > 1) throw Error('Refusing to read a hard-linked file');
      const data = await handle.readFile();
      if (data.includes(0)) throw Error('Binary files are not editable');
      const content=data.toString('utf8');if(!Buffer.from(content).equals(data))throw Error('Only valid UTF-8 text files can be edited');
      return {path:name,content,hash:hash(data)};
    } finally { await handle.close(); }
  }
  async save(name, content, expected) {
    return this.mutate(async () => {
      if (typeof content !== 'string' || Buffer.byteLength(content) > MAX_FILE || typeof expected !== 'string') throw Error('Invalid file save');
      const before = await this.read(name);
      if (before.hash !== expected) throw Error('File changed on disk. Reload before saving; your draft is preserved.');
      const file = await this.resolve(name);
      // Opening r+ avoids truncation until identity and content are checked again.
      const handle = await fs.open(file,'r+');
      try {
        const stat = await handle.stat();
        if (stat.nlink > 1) throw Error('Refusing to edit a hard-linked file');
        if (hash(await handle.readFile()) !== expected) throw Error('File changed during save');
        const data = Buffer.from(content); await handle.write(data,0,data.length,0); await handle.truncate(data.length); await handle.sync();
      } finally { await handle.close(); }
      return {path:name,content,hash:hash(content)};
    });
  }
  async create(name, directory = false, content = '') {
    return this.mutate(async () => {
      const file = await this.resolve(name,{missing:true});
      if (file === this.root) throw Error('Choose a file or directory name');
      await this.resolve(path.relative(this.root,path.dirname(file)));
      if (directory) await fs.mkdir(file); else { if(typeof content!=='string'||Buffer.byteLength(content)>MAX_FILE)throw Error('Invalid new file content');const h=await fs.open(file,'wx');try{await h.writeFile(content);await h.sync();}finally{await h.close();} }
      return true;
    });
  }
  async rename(from, to, expected) {
    return this.mutate(async () => {
      const source = await this.resolve(from), dest = await this.resolve(to,{missing:true});
      if(expected!==undefined&&(await this.read(from)).hash!==expected)throw Error('File changed during approval');
      if (source === this.root || dest === this.root) throw Error('Cannot rename project root');
      try { await fs.lstat(dest); throw Error('Destination already exists'); } catch(e) { if(e.code!=='ENOENT') throw e; }
      await fs.rename(source,dest); return true;
    });
  }
  async remove(name, expected) {
    return this.mutate(async () => {
      const file = await this.resolve(name);
      if(file === this.root) throw Error('Cannot delete project root');
      if ((await fs.stat(file)).isDirectory()) { await fs.rmdir(file); } // Never recursively erase a folder.
      else { if ((await this.read(name)).hash !== expected) throw Error('File changed; review deletion again'); await fs.unlink(await this.resolve(name)); }
      return true;
    });
  }
  async search(query, text = false) {
    if(typeof query !== 'string' || !query.trim() || query.length>200) return [];
    const results=[], queue=['.']; let visited=0; const needle=query.toLowerCase(), deadline=Date.now()+5000;
    while(queue.length && visited<10000 && results.length<200 && Date.now()<deadline) {
      const dir=queue.shift(); let entries; try { entries=await this.list(dir); } catch { continue; }
      for(const entry of entries) {
        if(++visited>10000 || results.length>=200)break;
        if(entry.directory) { if(!omitted.has(entry.name))queue.push(entry.path); continue; }
        if(!text) { if(entry.path.toLowerCase().includes(needle))results.push(entry); continue; }
        try { const file=await this.read(entry.path); for(const [i,line] of file.content.split('\n').entries()) { if(line.toLowerCase().includes(needle))results.push({...entry,line:i+1,preview:line.slice(0,240)}); if(results.length>=200)break; } } catch {}
      }
    }
    return results;
  }
}
function gitExecutable() {
  if(process.platform !== 'win32') return '/usr/bin/git';
  return path.join(process.env.ProgramFiles || 'C:\\Program Files','Git','cmd','git.exe');
}
async function git(root,args) {
  const env={...process.env,GIT_OPTIONAL_LOCKS:'0',GIT_TERMINAL_PROMPT:'0'};
  for(const key of Object.keys(env)) if(/^GIT_(DIR|WORK_TREE|INDEX_FILE|CONFIG|EXEC_PATH)/.test(key))delete env[key];
  const {stdout}=await exec(gitExecutable(),['--literal-pathspecs','--no-pager','-c','safe.directory='+root,'-c','core.fsmonitor=false','-c','core.hooksPath=','-c','diff.external=','-C',root,...args],{env,timeout:15000,maxBuffer:2*MAX_FILE,windowsHide:true});
  return stdout;
}
async function gitStatus(root) {
  try {
    const inside=(await git(root,['rev-parse','--show-toplevel'])).trim();
    if(path.resolve(inside).toLowerCase()!==path.resolve(root).toLowerCase())return {repository:false,error:'Open the repository root for Git features'};
    const branch=(await git(root,['symbolic-ref','--short','-q','HEAD']).catch(()=> 'detached HEAD')).trim();
    const parts=(await git(root,['status','--porcelain=v1','-z','--untracked-files=all'])).split('\0'), files=[];
    for(let i=0;i<parts.length;i++){const p=parts[i];if(!p)continue;const status=p.slice(0,2),name=p.slice(3);if(/[RC]/.test(status))i++;try{relativeName(name);files.push({status,path:name});}catch{}}
    return {repository:true,branch,files};
  } catch(e) { return {repository:false,error:e.code==='ENOENT'?'Install Git for Windows to enable Git features':/not a git repository/i.test(e.stderr||'')?'Not a Git repository':'Git could not inspect this project: '+String(e.stderr||e.message).trim().slice(0,400)}; }
}
async function gitDiff(workspace,name,staged=false) {
  relativeName(name); await workspace.resolve(name,{missing:true});
  if(!(await gitStatus(workspace.root)).repository)throw Error('Open a Git repository root');
  return git(workspace.root,['diff','--no-ext-diff','--no-textconv',...(staged?['--cached']:[]),'--',name]);
}
module.exports={Workspace,relativeName,protectedName,hash,git,gitStatus,gitDiff,MAX_FILE};

