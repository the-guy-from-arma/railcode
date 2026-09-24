"""Private Railway generation laboratory. No remote code or arbitrary model selection."""
import hashlib, hmac, json, os, re, shutil, signal, subprocess, sys, threading, time, uuid
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = Path('/data')
MODELS = json.loads(Path(__file__).with_name('models.json').read_text())
LOCK = threading.Lock()
STATE = {'state': 'starting'}
ACTIVE = None

def atomic(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(value))
    tmp.replace(path)

def validate(body):
    if not isinstance(body, dict) or set(body) - {'prompt', 'seed', 'profile'}:
        raise ValueError('Unsupported input')
    prompt = body.get('prompt')
    if not isinstance(prompt, str) or not 1 <= len(prompt.strip()) <= 2000:
        raise ValueError('Prompt must contain 1–2000 characters')
    seed = body.get('seed', 42)
    if type(seed) is not int or not 0 <= seed < 2**32:
        raise ValueError('Invalid seed')
    profile = body.get('profile', 'standard')
    if profile not in ('standard', 'diagnostic'):
        raise ValueError('Invalid profile')
    return {'prompt': prompt.strip(), 'seed': seed, 'profile': profile}

def prepare():
    try:
        from huggingface_hub import hf_hub_download
        model = MODELS[os.environ['MODEL_ID']]
        directory = ROOT / 'model'
        directory.mkdir(parents=True, exist_ok=True)
        required = sum(f['size'] for f in model['files'] if not (directory / f['path']).exists())
        if shutil.disk_usage(ROOT).free < required + 4_000_000_000:
            raise RuntimeError('Insufficient volume space including working reserve')
        STATE.update(state='downloading', totalBytes=model['weightBytes'], verifiedBytes=0)
        for f in model['files']:
            p = Path(hf_hub_download(model['repo'], f['path'], revision=model['revision'], local_dir=directory))
            if p.stat().st_size != f['size']:
                raise RuntimeError('Downloaded file size mismatch')
            if f['sha256']:
                digest = hashlib.sha256()
                with p.open('rb') as src:
                    for chunk in iter(lambda: src.read(8*1024*1024), b''):
                        digest.update(chunk)
                if digest.hexdigest() != f['sha256']:
                    raise RuntimeError('Downloaded file checksum mismatch')
            STATE['verifiedBytes'] += f['size']
        STATE.update(state='ready', integrity='all sizes and available publisher SHA-256 hashes verified')
        atomic(ROOT / 'integrity.json', STATE)
    except Exception as e:
        STATE.update(state='failed', error=type(e).__name__ + ': ' + str(e)[:500])

def execute(job):
    global ACTIVE
    directory = ROOT / 'jobs' / job['id']
    atomic(directory / 'job.json', job)
    start = time.monotonic()
    try:
        with (directory / 'worker.log').open('w') as log:
            process = subprocess.Popen([sys.executable, str(Path(__file__).with_name('generate.py')), str(directory)], stdout=log, stderr=log, start_new_session=True)
            try:
                code = process.wait(timeout=1200)
                job['status'] = 'completed' if code == 0 and (directory / 'result.json').exists() else 'failed'
                job['exitCode'] = code
            except subprocess.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL)
                process.wait()
                job.update(status='timed_out', error='20-minute generation limit exceeded')
        if (directory / 'result.json').exists():
            job['result'] = json.loads((directory / 'result.json').read_text())
        if job['status'] == 'failed':
            job['error'] = 'Generation worker failed; inspect authenticated diagnostics'
    except Exception as e:
        job.update(status='failed', error=type(e).__name__)
    finally:
        job['elapsedSeconds'] = round(time.monotonic()-start, 3)
        atomic(directory / 'job.json', job)
        with LOCK:
            ACTIVE = None

class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(20)
    def log_message(self, *args):
        pass
    def send(self, status, value):
        raw = json.dumps(value).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)
    def authorized(self):
        return hmac.compare_digest(self.headers.get('Authorization', ''), 'Bearer '+os.environ['ACCESS_KEY'])
    def do_GET(self):
        if self.path == '/health':
            return self.send(200, {'ok': True})
        if not self.authorized():
            return self.send(401, {'error': 'Unauthorized'})
        if self.path == '/status':
            return self.send(200, {**STATE, 'activeJob': ACTIVE})
        match = re.fullmatch(r'/jobs/([a-f0-9]{32})(?:/(image.png|video.mp4|contact.png|worker.log))?', self.path)
        if match:
            path = ROOT / 'jobs' / match[1] / (match[2] or 'job.json')
            if path.is_file():
                self.send_response(200)
                self.send_header('Content-Type', {'image.png':'image/png','contact.png':'image/png','video.mp4':'video/mp4','worker.log':'text/plain'}.get(match[2], 'application/json'))
                self.send_header('Cache-Control', 'no-store')
                self.send_header('X-Content-Type-Options','nosniff')
                self.send_header('Content-Length', str(path.stat().st_size))
                self.end_headers()
                with path.open('rb') as source:
                    shutil.copyfileobj(source, self.wfile)
                return
        self.send(404, {'error': 'Not found'})
    def do_POST(self):
        global ACTIVE
        if not self.authorized():
            return self.send(401, {'error': 'Unauthorized'})
        if self.path != '/jobs':
            return self.send(404, {'error': 'Not found'})
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 < length <= 10000:
                raise ValueError('Invalid request size')
            body = validate(json.loads(self.rfile.read(length)))
        except (ValueError, json.JSONDecodeError):
            return self.send(400, {'error':'Invalid generation request'})
        with LOCK:
            if STATE['state'] != 'ready' or ACTIVE:
                return self.send(409, {'error':'Worker not ready or busy'})
            if shutil.disk_usage(ROOT).free < 2_000_000_000:
                return self.send(507, {'error':'Insufficient output storage'})
            job = {**body, 'id':uuid.uuid4().hex, 'model':os.environ['MODEL_ID'], 'status':'running'}
            ACTIVE = job['id']
            threading.Thread(target=execute,args=(job,),daemon=True).start()
        self.send(202, {'id':job['id']})

if __name__ == '__main__':
    if len(os.environ.get('ACCESS_KEY','')) < 32:
        raise RuntimeError('A strong service key is required')
    ROOT.mkdir(parents=True, exist_ok=True)
    for old in ROOT.glob('jobs/*/job.json'):
        item = json.loads(old.read_text())
        if item.get('status') == 'running':
            item.update(status='interrupted',error='Service restarted')
            atomic(old,item)
    threading.Thread(target=prepare,daemon=True).start()
    server = ThreadingHTTPServer(('0.0.0.0', int(os.environ.get('PORT','8080'))), Handler)
    server.serve_forever()
