"""Persistent, resumable dataset acquisition. Does not train or promote models."""
import hashlib,hmac,json,os,pathlib,shutil,threading,time
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from huggingface_hub import hf_hub_download
import pyarrow.parquet as pq
ROOT=pathlib.Path('/data/collections');ROOT.mkdir(parents=True,exist_ok=True)
MANIFEST=next(c for c in json.loads(pathlib.Path('/app/collections.json').read_text()) if c['id']==os.environ['COLLECTION_ID'])
FILES=MANIFEST['files'];SHARD=int(os.environ.get('SHARD_INDEX','0'));COUNT=int(os.environ.get('SHARD_COUNT','1'))
# Greedy byte balancing uses immutable manifest order and keeps every file exactly once.
bins=[[] for _ in range(COUNT)];sizes=[0]*COUNT
for f in sorted(FILES,key=lambda f:f['bytes'],reverse=True):
    i=min(range(COUNT),key=lambda i:sizes[i]);bins[i].append(f);sizes[i]+=f['bytes']
FILES=bins[SHARD]
STATE={'state':'preparing','collection':MANIFEST['id'],'revision':MANIFEST['revision'],'scope':MANIFEST['scope'],'trained':False,'searchIndexed':False,'shard':SHARD,'shards':COUNT,'expectedFiles':len(FILES),'expectedBytes':sum(f['bytes'] for f in FILES),'verifiedBytes':0,'verifiedFiles':0,'rows':0,'splits':{},'startedAt':time.time()}
def save():
    p=ROOT/'status.tmp';p.write_text(json.dumps(STATE));p.replace(ROOT/'status.json')
def prepare():
    try:
        for f in FILES:
            existing=ROOT/'data'/f['path']
            if not existing.exists() and shutil.disk_usage(ROOT).free<f['bytes']+2_000_000_000:raise ValueError('Insufficient volume headroom')
            STATE['currentFile']=f['path'];save()
            p=pathlib.Path(hf_hub_download(MANIFEST['repo'],f['path'],repo_type='dataset',revision=MANIFEST['revision'],local_dir=ROOT/'data'))
            if p.stat().st_size!=f['bytes']:raise ValueError('File size mismatch')
            with p.open('rb') as stream:digest=hashlib.file_digest(stream,'sha256').hexdigest()
            if f['sha256'] and digest!=f['sha256']:raise ValueError('Publisher checksum mismatch')
            rows=pq.read_metadata(p).num_rows if p.suffix=='.parquet' else None
            split='test' if '/test/' in f['path'] else 'train' if 'train' in f['path'] else 'other'
            if rows:STATE['rows']+=rows;STATE['splits'][split]=STATE['splits'].get(split,0)+rows
            with (ROOT/'integrity.jsonl').open('a') as log:log.write(json.dumps({'path':f['path'],'bytes':f['bytes'],'sha256':digest,'publisherChecksum':bool(f['sha256']),'rows':rows})+'\n')
            STATE['verifiedFiles']+=1;STATE['verifiedBytes']+=f['bytes'];save()
        STATE['state']='ready';STATE['completedAt']=time.time();STATE.pop('currentFile',None);save()
    except Exception as e:STATE['state']='failed';STATE['error']=type(e).__name__+': '+str(e)[:300];save()
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def send(self,code,data):
        b=json.dumps(data).encode();self.send_response(code);self.send_header('Content-Type','application/json');self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(b)
    def do_GET(self):
        if self.path=='/health':return self.send(200,{'ok':True})
        key=os.environ.get('ACCESS_KEY','')
        if len(key)<32 or not hmac.compare_digest(self.headers.get('Authorization',''),'Bearer '+key):return self.send(401,{'error':'Unauthorized'})
        if self.path=='/status':return self.send(200,{**STATE,'freeBytes':shutil.disk_usage(ROOT).free})
        return self.send(404,{'error':'Not found'})
if __name__=='__main__':
    threading.Thread(target=prepare,daemon=True).start()
    ThreadingHTTPServer(('0.0.0.0',int(os.environ.get('PORT','8080'))),Handler).serve_forever()
