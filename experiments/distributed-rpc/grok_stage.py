"""Railway-only, pinned Grok staging. Never invoked by local build or tests."""
import hashlib
import json
import os
import shutil
import threading
import time
import urllib.request
from pathlib import Path
import service as control

MANIFEST = json.loads(Path(__file__).with_name('grok-manifest.json').read_text())
ROOT = Path('/tmp/thunderlink-grok')
OFFLOAD_UNITS = (6,7,7,7,7,7,7,6,6)
# The current runtime counts the output projection as one offload unit.
CPU_LAYERS = 65 - sum(OFFLOAD_UNITS)
WORKER_LAYERS = (*OFFLOAD_UNITS[:-1],OFFLOAD_UNITS[-1]-1)


def memory_plan(layer_bytes):
    if len(layer_bytes)!=64 or CPU_LAYERS+sum(WORKER_LAYERS)!=64:
        raise ValueError('Incomplete layer allocation')
    cursor=CPU_LAYERS;workers=[]
    for count in WORKER_LAYERS:
        workers.append(sum(layer_bytes[cursor:cursor+count]));cursor+=count
    workers[-1]+=553648128+24576  # tied output embedding plus final norm
    if any(size>7000000000 for size in workers):
        raise ValueError('Worker weights leave insufficient inference memory')
    return {'cpuLayerBytes':sum(layer_bytes[:CPU_LAYERS]),'cpuWeightBytes':sum(layer_bytes[:CPU_LAYERS])+553648128,'workerWeightBytes':workers}


def validate_manifest(manifest):
    import re
    files = manifest['files']
    if len(files) != 9 or sum(f['size'] for f in files) != 65270868992:
        raise ValueError('Incomplete Grok checkpoint')
    for i, item in enumerate(files, 1):
        if item['path'] != f'IQ1_S/grok-1-IQ1_S-{i:05d}-of-00009.gguf':
            raise ValueError('Invalid checkpoint filename')
        if not re.fullmatch('[0-9a-f]{64}', item['sha256']):
            raise ValueError('Missing checksum')
    if manifest['repository'] != 'Arki05/Grok-1-GGUF' or manifest['revision'] != 'd4359f592cfb45165813558f2cb33ca042ae9403':
        raise ValueError('Unapproved model source')
    return files


def stage():
    try:
        # Refuse local execution even if accidentally called by development scripts.
        if not os.environ.get('RAILWAY_DEPLOYMENT_ID') or not os.path.ismount('/data'):
            raise RuntimeError('Staging requires Railway and a mounted results volume')
        files = validate_manifest(MANIFEST)
        ROOT.mkdir(parents=True, exist_ok=True)
        compatible_file=Path('/data/grok-compatible-manifest.json')
        compatible_root=Path('/tmp/thunderlink-grok-compatible')
        if compatible_file.exists():
            saved=json.loads(compatible_file.read_text())
            if saved.get('state')=='complete' and saved.get('tensorBytesPreserved') and all(
                (compatible_root/item['path']).is_file() and (compatible_root/item['path']).stat().st_size==item['bytes'] for item in saved['files']):
                control.state.update(state='staged',verified=True,compatible=True,publicEnabled=False)
                return
        archive=Path('/data/grok-archive-manifest.json')
        if archive.exists() and not any(ROOT.glob('*.gguf')):
            from grok_archive import verify
            control.state.update(state='restoring',totalBytes=sum(f['size'] for f in files))
            verify(files,json.loads(archive.read_text()),control.KEY,
                lambda progress:control.state.update(**{**progress,'state':'restoring'}),restore_root=ROOT)
        remaining = sum(f['size'] for f in files if not (ROOT / Path(f['path']).name).exists())
        available = shutil.disk_usage(ROOT).free
        if available < remaining + 4 * 1024**3:
            raise RuntimeError(f'Insufficient temporary disk: {available} available, {remaining} plus reserve required')
        control.state.update(state='downloading', totalBytes=sum(f['size'] for f in files), completedFiles=0, downloadedBytes=0)
        completed = 0
        for index, item in enumerate(files):
            dest = ROOT / Path(item['path']).name
            if dest.exists():
                with dest.open('rb') as source:
                    valid = dest.stat().st_size == item['size'] and hashlib.file_digest(source, 'sha256').hexdigest() == item['sha256']
                if not valid:
                    dest.unlink()
                else:
                    completed += item['size']
                    control.state.update(completedFiles=index + 1, downloadedBytes=completed)
                    continue
            partial = dest.with_suffix('.partial')
            url = f"https://huggingface.co/{MANIFEST['repository']}/resolve/{MANIFEST['revision']}/{item['path']}"
            for attempt in range(3):
                digest = hashlib.sha256()
                count = 0
                try:
                    with urllib.request.urlopen(url, timeout=120) as response, partial.open('wb') as output:
                        while block := response.read(4 * 1024**2):
                            count += len(block)
                            if count > item['size']:
                                raise ValueError('Checkpoint exceeds pinned size')
                            output.write(block)
                            digest.update(block)
                            control.state.update(file=index + 1, fileBytes=count, downloadedBytes=completed + count)
                    if count != item['size'] or digest.hexdigest() != item['sha256']:
                        raise ValueError('Checkpoint checksum mismatch')
                    partial.replace(dest)
                    break
                except Exception:
                    partial.unlink(missing_ok=True)
                    if attempt == 2:
                        raise
                    time.sleep(5 * (attempt + 1))
            completed += item['size']
            control.state.update(completedFiles=index + 1, downloadedBytes=completed)
        proof=Path('/data/grok-archive-final-status.json')
        if archive.exists() and proof.exists() and json.loads(proof.read_text()).get('state')=='complete':
            from grok_convert import convert
            result=convert([ROOT/Path(item['path']).name for item in files],compatible_root,release_sources=True,
                report=lambda progress:control.state.update(**progress))
            compatible_file.write_text(json.dumps(result,indent=2))
        control.state.update(state='staged', verified=True, storage='Verified volume archive' if archive.exists() else 'Railway temporary disk', model='Grok-1 IQ1_S', publicEnabled=False)
    except Exception as error:
        control.state.update(state='failed', error=str(error))
    finally:
        if os.environ.get('RAILWAY_DEPLOYMENT_ID') and os.path.ismount('/data'):
            Path('/data/grok-staging-result.json').write_text(json.dumps(control.state, indent=2))


def infer():
    """One bounded completion, no public chat access, release all loaded weights afterward."""
    process = None
    lease = None
    try:
        import fcntl
        lease=Path('/data/grok-model.lock').open('a')
        fcntl.flock(lease,fcntl.LOCK_EX|fcntl.LOCK_NB)
        workers = [f'grok-worker-{i}.railway.internal' for i in range(1, 10)]
        before = [control.request(f'http://{host}:8080/metrics', key=control.KEY, timeout=15) for host in workers]
        control.state.update(state='loading')
        for i, host in enumerate(workers):
            control.tunnel('127.0.0.1', 52001 + i, (host, int(os.environ.get('RPC_BRIDGE_PORT','50053'))))
        log = Path('/data/grok-inference.log')
        compatible=json.loads(Path('/data/grok-compatible-manifest.json').read_text())
        if compatible.get('state')!='complete' or not compatible.get('tensorBytesPreserved'):
            raise ValueError('Verified legacy expert conversion required')
        model_path=Path('/tmp/thunderlink-grok-compatible')/compatible['files'][0]['path']
        process = control.spawn(['llama-server', '-m', str(model_path),
            '--host', '127.0.0.1', '--port', '8081', '-c', '512', '-t', '2', '-tb', '2',
            '--parallel', '1', '--no-warmup', '--fit', 'off', '--load-mode', 'none', '--no-repack', '-b', '32', '-ub', '16', '-lv', '4',
            '--rpc', ','.join(f'127.0.0.1:{52001+i}' for i in range(9)),
            '--device', ','.join(f'RPC{i}' for i in range(9)), '--tensor-split', ','.join(map(str,OFFLOAD_UNITS)),
            # First five blocks stay on the coordinator. The heavier first eight
            # blocks need an unequal split: no worker exceeds 6.9 GB of weights.
            '--split-mode', 'layer', '-ngl', str(sum(OFFLOAD_UNITS))], log)
        start = time.monotonic()
        while True:
            if process.poll() is not None:
                raise RuntimeError('Loader exited: ' + log.read_text()[-6000:])
            try:
                control.request('http://127.0.0.1:8081/health', timeout=2)
                break
            except Exception:
                if time.monotonic() - start > 1800:
                    raise TimeoutError('Grok load exceeded 30 minutes')
                time.sleep(3)
        control.state.update(state='generating', loadSeconds=time.monotonic()-start)
        answer = control.request('http://127.0.0.1:8081/completion',
            {'prompt': 'The capital of France is', 'n_predict': 16, 'temperature': 0, 'seed': 123}, timeout=600)
        control.state.update(state='complete', answer=answer, workersBefore=before,
            workersAfter=[control.request(f'http://{host}:8080/metrics', key=control.KEY, timeout=15) for host in workers])
    except Exception as error:
        control.state.update(state='inference_failed', error=str(error)[-6000:])
    finally:
        if process is not None:
            control.terminate(process)
        if lease is not None:
            lease.close()
        Path('/data/grok-inference-result.json').write_text(json.dumps(control.state, indent=2))


if __name__ == '__main__':
    import socket
    from http.server import ThreadingHTTPServer
    if len(control.KEY) < 32:
        raise ValueError('EXPERIMENT_KEY required')
    class Handler(control.Handler):
        def do_POST(self):
            import hmac
            if not hmac.compare_digest(self.headers.get('Authorization', ''), 'Bearer ' + control.KEY):
                return self.send(401, {'error': 'Unauthorized'})
            if self.path != '/infer':
                return self.send(404, {'error': 'Not found'})
            # One attempt per deployment avoids duplicate listeners and runaway retries.
            if control.state['state'] != 'staged' or not control.lock.acquire(False):
                return self.send(409, {'error': 'Not ready or attempt already started'})
            control.state['state'] = 'loading'
            threading.Thread(target=infer, daemon=True).start()
            self.send(202, {'started': True})
    class Server(ThreadingHTTPServer):
        address_family = socket.AF_INET6
    threading.Thread(target=stage, daemon=True).start()
    Server(('::', int(os.environ.get('PORT', '8080'))), Handler).serve_forever()
