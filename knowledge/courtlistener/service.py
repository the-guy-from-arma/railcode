"""Railway-only streaming import coordinator and bounded search shards.

No archives are saved: HTTPS -> BZ2 decoder -> CSV -> authenticated shard batches.
Deployment credentials stay with the operator, never in this service.
"""
import bz2, concurrent.futures, csv, hashlib, hmac, io, json, os, re, threading, time
import urllib.error, urllib.parse, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from .store import COLLECTIONS, Full, Store

SNAPSHOT = '2026-06-30'
BUCKET = 'https://com-courtlistener-storage.s3-us-west-2.amazonaws.com/'
SIZES = dict(zip(COLLECTIONS, [81180,2457231057,5014469248,54561543156,
    684404751,526206545,288095061,279626492,127359644]))
csv.field_size_limit(32*1024**2)

def request(url, key, body=None, timeout=60):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(url, data=data, headers={
        'Authorization': 'Bearer '+key, 'Content-Type': 'application/json'})
    # Registered service endpoints never redirect credentials.
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *args):
            raise ValueError('Unexpected service redirect')
    with urllib.request.build_opener(NoRedirect).open(req, timeout=timeout) as response:
        raw = response.read(8*1024**2+1)
        if len(raw)>8*1024**2:
            raise ValueError('Response exceeds limit')
        return json.loads(raw)

def iter_records(response):
    with bz2.BZ2File(response, 'rb') as decoded:
        with io.TextIOWrapper(decoded, encoding='utf-8', newline='') as text:
            # PostgreSQL COPY CSV export uses backslash as the escape character.
            for row in csv.DictReader(text, escapechar='\\', doublequote=False):
                if None in row:
                    raise ValueError('Malformed CSV row')
                yield row

class Coordinator:
    def __init__(self, directory):
        self.directory = Path(directory)
        self.file = self.directory/'import.json'
        self.lock = threading.RLock()
        self.running = False
        self.stopping = threading.Event()
        self.state = json.loads(self.file.read_text()) if self.file.exists() else {
            'snapshot':SNAPSHOT, 'nodes':[], 'progress':{}, 'status':'idle', 'sealed':[]}
        if self.state['status'] in ('running','waiting_for_capacity'):
            self.state['status']='interrupted'
            self.save()

    def save(self):
        with self.lock:
            temp = self.file.with_suffix('.tmp')
            temp.write_text(json.dumps(self.state), encoding='utf-8')
            os.chmod(temp, 0o600)
            temp.replace(self.file)

    def status(self):
        with self.lock:
            return {k:v for k,v in self.state.items() if k!='nodes'} | {
                'nodes':[{'id':n['id']} for n in self.state['nodes']]}

    def register(self, node):
        url=urllib.parse.urlparse(node.get('url',''))
        if (url.scheme!='https' or not url.hostname or not url.hostname.endswith('.up.railway.app')
            or url.username or url.password or url.port or url.path not in ('','/') or url.query or url.fragment
            or not re.fullmatch(r'[a-z0-9-]{1,64}',node.get('id','')) or len(node.get('key',''))<32):
            raise ValueError('Invalid Railway shard')
        with self.lock:
            old=next((n for n in self.state['nodes'] if n['id']==node['id']),None)
            if old and old!=node:
                raise ValueError('Shard identity cannot change during import')
            if not old:
                if len(self.state['nodes'])>=200:
                    raise ValueError('Deployment safety limit reached; review capacity')
                self.state['nodes'].append(node)
                self.save()

    def start(self):
        with self.lock:
            if self.running:
                return
            if not self.state['nodes']:
                raise ValueError('Register a healthy shard first')
            self.running=True
            self.stopping.clear()
            threading.Thread(target=self.run, daemon=True).start()

    def deliver(self, collection, number, rows):
        batch=f'{SNAPSHOT}:{collection}:{number}'
        while not self.stopping.is_set():
            nodes=[n for n in self.state['nodes'] if n['id'] not in self.state['sealed']]
            if not nodes:
                self.state['status']='waiting_for_capacity'
                self.save()
                self.stopping.wait(10)
                continue
            pending=self.state.get('pending')
            node=next((n for n in nodes if pending and pending['batch']==batch and n['id']==pending['node']),nodes[-1])
            self.state['pending']={'batch':batch,'node':node['id']}
            self.save()
            for attempt in range(5):
                try:
                    request(node['url']+'/ingest',node['key'],{'batch':batch,'collection':collection,'rows':rows})
                    self.state['status']='running'
                    return
                except urllib.error.HTTPError as e:
                    if e.code==507:
                        self.state['sealed'].append(node['id'])
                        self.state.pop('pending',None)
                        self.save()
                        break
                    if e.code<500:
                        raise
                    if attempt==4:
                        raise
                    self.stopping.wait(2**attempt)
                except (TimeoutError,OSError):
                    if attempt==4:
                        raise
                    self.stopping.wait(2**attempt)
        raise InterruptedError('Import stopped')

    def run(self):
        try:
            self.state['status']='running'
            self.state.pop('error',None)
            self.save()
            for collection in COLLECTIONS:
                progress=self.state['progress'].setdefault(collection,{'rows':0,'batches':0})
                if progress.get('complete'):
                    continue
                url=BUCKET+f'bulk-data/{collection}-{SNAPSHOT}.csv.bz2'
                self.state['collection']=collection
                self.save()
                # A restart replays the immutable compressed stream, skips confirmed rows,
                # and retries the same idempotent batch. No full archive staging required.
                req=urllib.request.Request(url,headers={'Accept-Encoding':'identity','User-Agent':'ThunderLink-Knowledge/1.0'})
                with urllib.request.urlopen(req,timeout=120) as response:
                    if response.url!=url or int(response.headers.get('Content-Length','0'))!=SIZES[collection]:
                        raise ValueError('Publisher archive identity/size changed')
                    etag=response.headers.get('ETag')
                    if progress.get('etag') and progress['etag']!=etag:
                        raise ValueError('Publisher archive changed; do not mix snapshots')
                    progress['etag']=etag
                    self.save()
                    batch=[];size=0;seen=0
                    for row in iter_records(response):
                        if self.stopping.is_set():
                            raise InterruptedError('Import stopped')
                        seen+=1
                        if seen<=progress['rows']:
                            continue
                        row_size=len(json.dumps(row,ensure_ascii=False).encode())
                        if row_size>24*1024**2:
                            raise ValueError('Oversized record requires explicit importer adjustment')
                        if batch and (len(batch)>=64 or size+row_size>2*1024**2):
                            self.deliver(collection,progress['batches'],batch)
                            progress['rows']+=len(batch);progress['batches']+=1
                            self.save();batch=[];size=0
                        batch.append(row);size+=row_size
                    if batch:
                        self.deliver(collection,progress['batches'],batch)
                        progress['rows']+=len(batch);progress['batches']+=1
                    if seen!=progress['rows']:
                        raise ValueError('Archive row accounting failed')
                    progress['complete']=True
                    self.save()
            self.state['status']='complete'
        except InterruptedError:
            self.state['status']='interrupted'
        except Exception as error:
            self.state['status']='failed'
            self.state['error']=f'{type(error).__name__}: {error}'[:500]
        finally:
            self.running=False
            self.save()

    def fanout(self,path,body=None):
        nodes=list(self.state['nodes'])
        def one(n):
            try:
                return n['id'],request(n['url']+path,n['key'],body,timeout=8)
            except Exception:
                return n['id'],None
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            return list(pool.map(one,nodes))

    def lookup(self,collection,ids):
        if not ids:
            return {}
        out={}
        for _,response in self.fanout('/lookup',{'collection':collection,'ids':list(set(ids))[:32]}):
            for row in (response or {}).get('records',[]):
                out[str(row.get('id'))]=row
        return out

    def search(self,q):
        results=[];unavailable=[]
        for node,response in self.fanout('/search?q='+urllib.parse.quote(q)):
            if response is None:
                unavailable.append(node)
                continue
            for rank,item in enumerate(response.get('results',[])):
                results.append(item|{'rank':rank,'nodeId':node})
        results.sort(key=lambda r:(r['rank'],r.get('score',0)))
        unique={}
        for r in results:
            unique.setdefault((r['collection'],r['id']),r)
        results=list(unique.values())[:8]
        opinions=self.lookup('opinions',[r['id'] for r in results if r['collection']=='opinions'])
        cluster_ids=[o.get('cluster_id') for o in opinions.values() if o.get('cluster_id')]
        cluster_ids += [r['id'] for r in results if r['collection']=='opinion-clusters']
        clusters=self.lookup('opinion-clusters',cluster_ids)
        for r in results:
            cluster=clusters.get(str(opinions.get(r['id'],{}).get('cluster_id'))) if r['collection']=='opinions' else clusters.get(r['id'])
            cluster=cluster or {}
            r.update(title=cluster.get('case_name') or f"CourtListener {r['collection']} #{r['id']}",
                source='CourtListener',snapshotDate=SNAPSHOT,
                url=f"https://www.courtlistener.com/opinion/{cluster['id']}/" if cluster.get('id') else 'https://www.courtlistener.com/',
                decisionDate=cluster.get('date_filed'))
        return dict(results=results,partial=bool(unavailable),unavailable=unavailable)

def serve():
    key=os.environ.get('COURT_KEY','')
    if len(key)<32:
        raise ValueError('COURT_KEY must contain at least 32 characters')
    directory=os.environ.get('COURT_DIR','/data/courtlistener')
    Path(directory).mkdir(parents=True,exist_ok=True)
    coordinator=Coordinator(directory) if os.environ.get('COURT_MODE')=='coordinator' else None
    store=None if coordinator else Store(directory,int(os.environ.get('COURT_BUDGET_BYTES','3800000000')))
    gate=threading.BoundedSemaphore(12)
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args):
            pass
        def send(self,status,data):
            body=json.dumps(data).encode()
            self.send_response(status);self.send_header('Content-Type','application/json')
            self.send_header('Content-Length',str(len(body)));self.send_header('Cache-Control','no-store')
            self.end_headers();self.wfile.write(body)
        def do_GET(self): self.handle_request()
        def do_POST(self): self.handle_request()
        def handle_request(self):
            self.connection.settimeout(60)
            route=urllib.parse.urlparse(self.path)
            if self.command=='GET' and route.path=='/health':
                return self.send(200,{'ok':True,'service':'courtlistener','mode':'coordinator' if coordinator else 'shard'})
            if not hmac.compare_digest(self.headers.get('Authorization',''),'Bearer '+key):
                return self.send(401,{'error':'Unauthorized'})
            if not gate.acquire(blocking=False):
                return self.send(429,{'error':'Busy'})
            try:
                body={}
                if self.command=='POST':
                    size=int(self.headers.get('Content-Length','0'))
                    if not 0<size<=34*1024**2:
                        return self.send(413,{'error':'Invalid body size'})
                    raw=self.rfile.read(size)
                    if len(raw)!=size: raise ValueError('Incomplete request')
                    body=json.loads(raw)
                q=urllib.parse.parse_qs(route.query).get('q',[''])[0][:800]
                if self.command=='GET' and route.path=='/status':
                    return self.send(200,coordinator.status() if coordinator else store.status())
                if self.command=='GET' and route.path=='/sources':
                    states=coordinator.fanout('/status') if coordinator else [('local',store.status())]
                    sources=[];used=budget=free=0
                    for ident,s in states:
                        if s:
                            used+=s['used'];budget+=s['budget'];free+=s['free']
                            sources.append(dict(id=ident,title='CourtListener '+ident,kind='reference',status='ready',
                                snapshotDate=SNAPSHOT,articles=sum(s['counts'].values()),bytes=s['used'],url=BUCKET))
                    return self.send(200,dict(sources=sources,storage=dict(used=used,budget=budget,free=free,busy=bool(coordinator and coordinator.running))))
                if self.command=='GET' and route.path=='/search':
                    return self.send(200,coordinator.search(q) if coordinator else {'results':store.search(q)})
                if self.command=='POST':
                    if coordinator and route.path=='/nodes':
                        coordinator.register(body);return self.send(200,{'ok':True})
                    if coordinator and route.path=='/start':
                        coordinator.start();return self.send(202,{'ok':True})
                    if coordinator and route.path=='/stop':
                        coordinator.stopping.set();return self.send(200,{'ok':True})
                    if store and route.path=='/ingest':
                        return self.send(200,store.ingest(body['batch'],body['collection'],body['rows']))
                    if store and route.path=='/lookup':
                        fields={'id','cluster_id','docket_id','case_name','case_name_full','date_filed','court_id','docket_number'}
                        records=[{k:v for k,v in row.items() if k in fields} for row in store.lookup(body['collection'],body['ids'])]
                        return self.send(200,{'records':records})
                self.send(404,{'error':'Not found'})
            except Full as e:
                self.send(507,{'error':str(e)})
            except (ValueError,KeyError,TypeError):
                self.send(400,{'error':'Invalid request'})
            except Exception:
                self.send(503,{'error':'CourtListener service unavailable'})
            finally:
                gate.release()
    ThreadingHTTPServer(('0.0.0.0',int(os.environ.get('PORT','8080'))),Handler).serve_forever()

if __name__=='__main__':
    serve()
