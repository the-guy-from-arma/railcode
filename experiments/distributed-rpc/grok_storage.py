"""Authenticated immutable checkpoint slices; no model data passes through the PC."""
import hashlib, hmac, json, os, shutil, socket, threading
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

TOTAL=65270868992
CHUNK=4400000000
INDEX=int(os.environ.get('SHARD_INDEX','-1'))
KEY=os.environ.get('EXPERIMENT_KEY','')
ROOT=Path('/data/grok-shard')
LOCK=threading.Lock()

def expected_size(index):
    if not 0 <= index < 15:raise ValueError('Invalid shard index')
    return min(CHUNK,TOTAL-index*CHUNK)

def metadata():
    file=ROOT/'metadata.json'
    return json.loads(file.read_text()) if file.exists() else None

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def answer(self,code,body):
        data=json.dumps(body).encode();self.send_response(code);self.send_header('Content-Length',str(len(data)));self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(data)
    def authorized(self):return hmac.compare_digest(self.headers.get('Authorization',''),'Bearer '+KEY)
    def do_GET(self):
        if self.path=='/health':return self.answer(200,{'ok':True})
        if not self.authorized():return self.answer(401,{'error':'Unauthorized'})
        meta=metadata()
        if self.path=='/status':return self.answer(200,{'index':INDEX,'expectedBytes':expected_size(INDEX),'stored':meta})
        if self.path!='/chunk' or not meta:return self.answer(404,{'error':'Not found'})
        file=ROOT/'weights.chunk'
        if file.stat().st_size!=meta['bytes']:return self.answer(500,{'error':'Stored size mismatch'})
        self.send_response(200);self.send_header('Content-Length',str(meta['bytes']));self.send_header('X-Content-SHA256',meta['sha256']);self.end_headers()
        with file.open('rb') as source:
            while block:=source.read(1024**2):self.wfile.write(block)
    def do_POST(self):
        if not self.authorized():return self.answer(401,{'error':'Unauthorized'})
        if self.path!='/upload':return self.answer(404,{'error':'Not found'})
        import re
        digest=self.headers.get('X-Content-SHA256','')
        if self.headers.get('Content-Length')!=str(expected_size(INDEX)) or not re.fullmatch('[0-9a-f]{64}',digest):
            return self.answer(400,{'error':'Invalid pinned chunk length or digest'})
        if not LOCK.acquire(False):return self.answer(409,{'error':'Busy'})
        try:
            if metadata():return self.answer(409,{'error':'Immutable chunk already exists','stored':metadata()})
            size=expected_size(INDEX)
            if shutil.disk_usage(ROOT).free<size+128*1024**2:return self.answer(507,{'error':'Insufficient persistent space'})
            self.connection.settimeout(120)
            sha=hashlib.sha256();remaining=size
            with (ROOT/'weights.partial').open('wb') as output:
                while remaining:
                    block=self.rfile.read(min(1024**2,remaining))
                    if not block:raise ValueError('Incomplete upload')
                    sha.update(block);output.write(block);remaining-=len(block)
                output.flush();os.fsync(output.fileno())
            if sha.hexdigest()!=digest:raise ValueError('Checksum mismatch')
            (ROOT/'weights.partial').replace(ROOT/'weights.chunk')
            meta={'index':INDEX,'bytes':size,'sha256':digest,'offset':INDEX*CHUNK}
            (ROOT/'metadata.partial').write_text(json.dumps(meta));(ROOT/'metadata.partial').replace(ROOT/'metadata.json')
            self.answer(201,meta)
        except (OSError,ValueError) as error:
            (ROOT/'weights.partial').unlink(missing_ok=True)
            self.answer(400,{'error':str(error)})
        finally:
            (ROOT/'weights.partial').unlink(missing_ok=True);LOCK.release()

def serve():
    expected_size(INDEX)
    if len(KEY)<32 or not os.path.ismount('/data'):raise RuntimeError('Secret and persistent Railway volume required')
    ROOT.mkdir(parents=True,exist_ok=True)
    class Server(ThreadingHTTPServer):address_family=socket.AF_INET6
    Server(('::',int(os.environ.get('PORT','8082'))),Handler).serve_forever()

if __name__=='__main__':serve()
