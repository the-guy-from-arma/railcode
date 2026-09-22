"""Railway-only SaulLM archive: seven equal persistent slices, verified before use."""
import hashlib, hmac, json, os, shutil, socket, threading, time, urllib.request
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import service
from grok_archive import verify, read_json

TOTAL = 28448466848
COUNT = 7
REVISION = '80fb1eaf4929602349000c7d9dfa5606ff6c324a'
FILENAME = 'SaulLM-54B-Instruct.Q4_K_M.gguf'
DIGEST = '434d9bdd756afd6a99a5e52e3207424f29485e8fef8010e687bdd4d76963e9d1'
URL = f'https://huggingface.co/mradermacher/SaulLM-54B-Instruct-GGUF/resolve/{REVISION}/{FILENAME}'
ROOT = Path('/data/saul54')
STATE = {'state': 'starting', 'deploymentId': os.environ.get('RAILWAY_DEPLOYMENT_ID')}
KEY = os.environ.get('EXPERIMENT_KEY', '')

def partition(index):
    if type(index) is not int or not 0 <= index < COUNT:
        raise ValueError('Invalid slice index')
    start, end = TOTAL * index // COUNT, TOTAL * (index + 1) // COUNT
    return start, end - start

def checksum(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()

def download(index):
    offset, size = partition(index)
    ROOT.mkdir(parents=True, exist_ok=True)
    target, metadata = ROOT/'weights.chunk', ROOT/'metadata.json'
    if target.exists() and metadata.exists():
        previous = json.loads(metadata.read_text())
        if (previous.get('index'), previous.get('offset'), previous.get('bytes'), previous.get('revision')) == (index, offset, size, REVISION) and target.stat().st_size == size and checksum(target) == previous.get('sha256'):
            return previous
        raise RuntimeError('Stored slice failed validation; refusing to overwrite it')
    partial = ROOT/'weights.partial'
    partial.unlink(missing_ok=True)
    if shutil.disk_usage(ROOT).free < size + 128*1024**2:
        raise RuntimeError('Insufficient persistent volume capacity')
    req = urllib.request.Request(URL+f'?slice={index}', headers={'Range':f'bytes={offset}-{offset+size-1}'})
    sha, written = hashlib.sha256(), 0
    try:
        with urllib.request.urlopen(req, timeout=120) as response, partial.open('wb') as output:
            if response.status != 206 or response.headers.get('Content-Range') != f'bytes {offset}-{offset+size-1}/{TOTAL}':
                raise RuntimeError('Publisher did not honor exact byte range')
            while written < size:
                data = response.read(min(1024**2, size-written))
                if not data: raise RuntimeError('Truncated publisher range')
                output.write(data); sha.update(data); written += len(data)
                STATE.update(state='downloading', downloadedBytes=written, expectedBytes=size)
            if response.read(1): raise RuntimeError('Oversized publisher range')
            output.flush(); os.fsync(output.fileno())
        result = dict(index=index, offset=offset, bytes=size, sha256=sha.hexdigest(), revision=REVISION)
        partial.replace(target)
        (ROOT/'metadata.partial').write_text(json.dumps(result))
        (ROOT/'metadata.partial').replace(metadata)
        return result
    finally:
        partial.unlink(missing_ok=True)

def restore():
    nodes = []
    deadline = time.monotonic()+7200
    for index in range(COUNT):
        host = 'saul54-coordinator' if index == 0 else f'saul54-worker-{index}'
        url = f'http://{host}.railway.internal:8080'
        while True:
            try:
                status = read_json(url+'/status', KEY)
                item = status.get('stored')
                offset, size = partition(index)
                if not item or (item['index'], item['offset'], item['bytes'], item['revision']) != (index, offset, size, REVISION):
                    raise RuntimeError('Waiting for verified slice')
                nodes.append({**item, 'url':url}); break
            except Exception:
                if time.monotonic() > deadline: raise
                STATE.update(state='waiting-for-slices', waitingFor=index); time.sleep(10)
    destination = Path('/tmp/thunderlink-saul54')
    verify([dict(path=FILENAME, size=TOTAL, sha256=DIGEST)], nodes, KEY, lambda progress: STATE.update(progress), destination)
    (ROOT/'archive.json').write_text(json.dumps(nodes, indent=2))
    STATE.update(state='archive-verified', verifiedBytes=TOTAL, sha256=DIGEST, modelPath=str(destination/FILENAME))
    # Read tensor metadata only after verifying the entire publisher checkpoint.
    from gguf import GGUFReader
    reader = GGUFReader(str(destination/FILENAME))
    layers, other = {}, {}
    for tensor in reader.tensors:
        parts = tensor.name.split('.')
        key = int(parts[1]) if len(parts)>2 and parts[0]=='blk' else None
        if key is None: other[tensor.name] = int(tensor.n_bytes)
        else: layers[key] = layers.get(key,0)+int(tensor.n_bytes)
    allocation = {'layers':layers, 'other':other, 'totalTensorBytes':sum(layers.values())+sum(other.values())}
    (ROOT/'tensor-sizes.json').write_text(json.dumps(allocation, indent=2))
    STATE.update(tensorSizes=allocation)

def bootstrap(index):
    try:
        if not os.environ.get('RAILWAY_DEPLOYMENT_ID') or not os.path.ismount('/data'):
            raise RuntimeError('Mounted Railway volume required; local downloads prohibited')
        STATE.update(index=index, expectedBytes=partition(index)[1])
        STATE['stored'] = download(index)
        STATE['state'] = 'stored-awaiting-full-verification'
        if index:
            service.DATA.mkdir(parents=True, exist_ok=True)
            service.bootstrap()
            if service.state['state']=='failed': raise RuntimeError(service.state['error'])
            STATE['rpcReady'] = True
        else:
            restore()
            service.spawn(['python','/app/saul_backend.py'], ROOT/'adapter.log')
    except Exception as error:
        STATE.update(state='failed', error=str(error)); print(str(error), flush=True)

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args): pass
    def send(self, code, data):
        body=json.dumps(data).encode(); self.send_response(code)
        self.send_header('Content-Type','application/json'); self.send_header('Content-Length',str(len(body)))
        self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        if self.path=='/health': return self.send(200, {'ok':True})
        if not KEY or not hmac.compare_digest(self.headers.get('Authorization',''), 'Bearer '+KEY):
            return self.send(401, {'error':'Unauthorized'})
        if self.path=='/status': return self.send(200, STATE)
        if self.path=='/metrics': return self.send(200, service.metrics())
        if self.path=='/chunk' and STATE.get('stored'):
            self.send_response(200); self.send_header('Content-Length',str(STATE['stored']['bytes'])); self.end_headers()
            with (ROOT/'weights.chunk').open('rb') as source: shutil.copyfileobj(source,self.wfile,1024**2)
            return
        self.send(404, {'error':'Not found'})

if __name__=='__main__':
    if len(KEY)<32: raise RuntimeError('Private authentication key required')
    index=int(os.environ['SHARD_INDEX']); partition(index)
    threading.Thread(target=bootstrap,args=(index,),daemon=True).start()
    class Server(ThreadingHTTPServer): address_family=socket.AF_INET6
    Server(('::',int(os.environ.get('PORT','8080'))),Handler).serve_forever()
