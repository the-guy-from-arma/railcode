"""Authenticated Railway-only preparation control plane; no public training trigger."""
import hmac
import json
import os
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from pipeline import atomic_json, prepare

root = Path(os.environ.get('TRAINING_DIR', '/data/training'))
catalog = json.loads((Path(__file__).parent / 'catalog.json').read_text())
key = os.environ.get('TRAINING_KEY', '')
lock = threading.Lock()
budget = int(os.environ.get('TRAINING_BUDGET_BYTES', '40000000000'))


def state():
    path = root / 'job.json'
    return json.loads(path.read_text()) if path.exists() else {'status': 'idle'}


def run(entry):
    start = time.time()
    try:
        def progress(value):
            atomic_json(root / 'job.json', {'status': 'running', 'dataset': entry['id'], 'startedAt': start, **value})
        report = prepare(entry, root, budget, progress)
        atomic_json(root / 'job.json', {'status': 'completed', 'report': report, 'seconds': time.time() - start})
    except Exception as error:
        # Never log URLs containing signed query strings or credentials.
        atomic_json(root / 'job.json', {'status': 'failed', 'dataset': entry['id'], 'errorType': type(error).__name__, 'message': str(error)[:200] if isinstance(error, ValueError) else 'Preparation failed; inspect service diagnostics.'})
    finally:
        lock.release()


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(15)

    def log_message(self, *_):
        pass

    def reply(self, status, value):
        payload = json.dumps(value).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        if self.path == '/health':
            return self.reply(200, {'ok': True, 'service': 'ThunderLink training preparation'})
        if not hmac.compare_digest(self.headers.get('Authorization', ''), 'Bearer ' + key):
            return self.reply(401, {'error': 'Unauthorized'})
        if self.path == '/status':
            return self.reply(200, {'job': state(), 'prepared': [json.loads(p.read_text()) for p in root.glob('*/READY.json')], 'weightTraining': {'status': 'separate_cpu_pilot', 'reason': 'CPU feasibility training runs in the isolated cpu-lora-pilot service; this service prepares data only.'}})
        if self.path == '/catalog':
            return self.reply(200, catalog)
        return self.reply(404, {'error': 'Not found'})

    def do_POST(self):
        if not hmac.compare_digest(self.headers.get('Authorization', ''), 'Bearer ' + key):
            return self.reply(401, {'error': 'Unauthorized'})
        if self.path != '/prepare':
            return self.reply(404, {'error': 'Not found'})
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 < length <= 1024:
                raise ValueError()
            body = json.loads(self.rfile.read(length))
            entry = next(e for e in catalog['datasets'] if e['id'] == body.get('id') and e['approvedForPreparation'])
        except (ValueError, StopIteration, AttributeError):
            return self.reply(400, {'error': 'Select an approved catalog dataset'})
        if not lock.acquire(blocking=False):
            return self.reply(409, {'error': 'A preparation job is already running'})
        atomic_json(root / 'job.json', {'status': 'queued', 'dataset': entry['id']})
        threading.Thread(target=run, args=(entry,), daemon=True).start()
        return self.reply(202, {'status': 'queued', 'dataset': entry['id']})


if __name__ == '__main__':
    if not os.environ.get('RAILWAY_SERVICE_ID') or len(key) < 32:
        raise RuntimeError('Railway service and strong TRAINING_KEY required')
    root.mkdir(parents=True, exist_ok=True)
    if state()['status'] in ('queued', 'running'):
        atomic_json(root / 'job.json', {**state(), 'status': 'interrupted'})
    server = ThreadingHTTPServer(('0.0.0.0', int(os.environ.get('PORT', '8080'))), Handler)
    server.timeout = 30
    server.serve_forever()
