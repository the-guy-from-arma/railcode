import hmac
import json
import os
from pathlib import Path
import subprocess
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pipeline import atomic_json

root = Path(os.environ.get('TRAINING_DIR', '/data/cpu-pilot'))
key = os.environ.get('TRAINING_KEY', '')


def job():
    with (root / 'run.log').open('w') as log:
        try:
            child = subprocess.run(['python', '/app/training/cpu_pilot.py'], stdout=log, stderr=log, timeout=2700)
            if child.returncode:
                atomic_json(root / 'state.json', {'status': 'failed', 'exitCode': child.returncode})
            else:
                atomic_json(root / 'state.json', {'status': 'completed'})
        except subprocess.TimeoutExpired:
            atomic_json(root / 'state.json', {'status': 'timeout', 'limitSeconds': 2700})


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_): pass
    def do_GET(self):
        if self.path == '/health':
            status, data = 200, {'ok': True, 'service': 'ThunderLink CPU training pilot'}
        elif not hmac.compare_digest(self.headers.get('Authorization', ''), 'Bearer ' + key):
            status, data = 401, {'error': 'Unauthorized'}
        elif self.path == '/status':
            status, data = 200, {'experiments': {
                folder.name: {p.stem: json.loads(p.read_text()) for p in
                    [folder/name for name in ['state.json','pilot.json','result.json','evaluation.json','review.json','generation-progress.json']] if p.exists()}
                for folder in [root, *sorted(root.parent.glob('cpu-pilot-v[0-9]*'))] if folder.is_dir()
            }}
        else:
            status, data = 404, {'error': 'Not found'}
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)


if __name__ == '__main__':
    if not os.environ.get('RAILWAY_SERVICE_ID') or len(key) < 32:
        raise RuntimeError('Railway service and training key required')
    root.mkdir(parents=True, exist_ok=True)
    # At most one pilot per persistent volume. Restarts never silently retrain.
    if not (root/'state.json').exists():
        atomic_json(root/'state.json', {'status': 'running'})
        threading.Thread(target=job, daemon=True).start()
    elif json.loads((root/'state.json').read_text())['status'] == 'running':
        atomic_json(root/'state.json', {'status': 'interrupted'})
    ThreadingHTTPServer(('0.0.0.0', int(os.environ.get('PORT', '8080'))), Handler).serve_forever()
