"""Isolated, authenticated control plane for a two-worker RPC feasibility test."""
import hashlib, hmac, json, os, re, select, shutil, signal, socket, subprocess, threading, time
import urllib.request
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MODEL_URL='https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q8_0.gguf'
MODEL_BYTES=675710816
MODEL_SHA='ca59ca7f13d0e15a8cfa77bd17e65d24f6844b554a7b6c12e07a5f89ff76844e'
DATA=Path(os.environ.get('EXPERIMENT_DIR','/data/rpc-test'))
KEY=os.environ.get('EXPERIMENT_KEY','')
ROLE=os.environ.get('EXPERIMENT_ROLE','worker')
state={'state':'starting','role':ROLE}
lock=threading.Lock()
processes=[]

def cpu_threads():
    """Respect the live container quota and an optional lower operator limit."""
    available = len(os.sched_getaffinity(0)) if hasattr(os, 'sched_getaffinity') else (os.cpu_count() or 1)
    try:
        quota, period = Path('/sys/fs/cgroup/cpu.max').read_text().split()
        if quota != 'max': available = min(available, max(1, int(quota) // int(period)))
    except (OSError, ValueError, ZeroDivisionError):
        available = min(available, 2)
    try:
        requested = int(os.environ.get('MODEL_THREADS', str(available)))
    except ValueError:
        requested = available
    return max(1, min(available, requested, 24))

def verified_download(destination,url=MODEL_URL,size=MODEL_BYTES,digest=MODEL_SHA):
    def checksum(p):
        with p.open('rb') as stream:return hashlib.file_digest(stream,'sha256').hexdigest()
    if destination.exists() and destination.stat().st_size==size and checksum(destination)==digest:return
    if shutil.disk_usage(destination.parent).free<size+256*1024**2:raise ValueError('Insufficient volume space')
    part=destination.with_suffix('.partial')
    try:
        count=0;sha=hashlib.sha256()
        with urllib.request.urlopen(url,timeout=60) as response,part.open('wb') as out:
            while chunk:=response.read(1024*1024):
                count+=len(chunk)
                if count>size:raise ValueError('Download exceeds expected size')
                out.write(chunk);sha.update(chunk)
        if count!=size or sha.hexdigest()!=digest:raise ValueError('Weight checksum or size mismatch')
        part.replace(destination)
    finally:part.unlink(missing_ok=True)

def relay(source,target):
    try:
        with source,socket.create_connection(target,timeout=15) as dest:
            source.settimeout(None);dest.settimeout(None)
            while True:
                # A large model may leave later devices idle while earlier
                # devices load. The bounded coordinator owns task timeouts.
                ready,_,_=select.select([source,dest],[],[],30)
                if not ready:continue
                for sock in ready:
                    block=sock.recv(256*1024)
                    if not block:return
                    (dest if sock is source else source).sendall(block)
    except OSError:pass

def tunnel(host,port,target):
    listener=socket.socket(socket.AF_INET6 if ':' in host else socket.AF_INET,socket.SOCK_STREAM)
    listener.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1);listener.bind((host,port));listener.listen(16)
    def accept():
        while True:
            connection,_=listener.accept()
            threading.Thread(target=relay,args=(connection,target),daemon=True).start()
    threading.Thread(target=accept,daemon=True).start()

def spawn(args,log):
    handle=log.open('w');p=subprocess.Popen(args,stdout=handle,stderr=subprocess.STDOUT,start_new_session=True);handle.close();processes.append(p);return p

def terminate(p):
    if p.poll() is None:
        os.killpg(p.pid,signal.SIGTERM)
        try:p.wait(timeout=10)
        except subprocess.TimeoutExpired:os.killpg(p.pid,signal.SIGKILL);p.wait()

def metrics():
    result={'processes':[],'cacheBytes':sum(f.stat().st_size for f in Path('/data/cache').rglob('*') if f.is_file())}
    for p in processes:
        if p.poll() is not None:continue
        text=Path('/proc/'+str(p.pid)+'/status').read_text()
        stat=Path('/proc/'+str(p.pid)+'/stat').read_text().split(') ',1)[1].split()
        result['processes'].append({'pid':p.pid,'rssKB':int(re.search(r'VmRSS:\s+(\d+)',text).group(1)),'cpuSeconds':(int(stat[11])+int(stat[12]))/os.sysconf('SC_CLK_TCK')})
    for name in ('memory.current','memory.peak'):
        file=Path('/sys/fs/cgroup')/name
        if file.exists():result[name]=int(file.read_text())
    return result

def request(url,body=None,key=None,timeout=180):
    req=urllib.request.Request(url,data=json.dumps(body).encode() if body is not None else None,headers={'Content-Type':'application/json',**({'Authorization':'Bearer '+key} if key else {})})
    with urllib.request.urlopen(req,timeout=timeout) as r:return json.load(r)

def benchmark():
    try:
        result={'model':'Qwen2.5-0.5B-Instruct Q8_0','modelBytes':MODEL_BYTES,'runs':[]}
        workers=os.environ['RPC_WORKERS'].split(',')
        if len(workers)!=2 or any(not re.fullmatch(r'[a-z0-9-]+\.railway\.internal',w) for w in workers):raise ValueError('Two private Railway workers required')
        for i,host in enumerate(workers):
            request('http://'+host+':8080/metrics',key=KEY,timeout=15)
        for mode in ('baseline','distributed'):
            state.update(state='benchmarking',mode=mode)
            log=DATA/(mode+'.log')
            args=['llama-server','-m',str(DATA/'model.gguf'),'--host','127.0.0.1','--port','8081','-c','1024','-t',str(cpu_threads()),'-tb',str(cpu_threads()),'--parallel','1','--no-warmup']
            if mode=='distributed':args+=['--rpc','127.0.0.1:51001,127.0.0.1:51002','--device','RPC0,RPC1','--tensor-split','1,1','--split-mode','layer','-ngl','99']
            else:args+=['-ngl','0']
            started=time.monotonic();p=spawn(args,log)
            try:
                while True:
                    if p.poll() is not None:raise RuntimeError(mode+' server exited: '+log.read_text()[-5000:])
                    try:
                        request('http://127.0.0.1:8081/health',timeout=2);break
                    except Exception:
                        if time.monotonic()-started>180:raise TimeoutError('Model load timed out')
                        time.sleep(1)
                record={'mode':mode,'loadSeconds':time.monotonic()-started,'responses':[],'workersBefore':[request('http://'+w+':8080/metrics',key=KEY,timeout=15) for w in workers]}
                for prompt in ['Write one sentence about rain.','What is 12 plus 7? Answer briefly.','Name three common programming languages.']:
                    start=time.monotonic();answer=request('http://127.0.0.1:8081/completion',{'prompt':'<|im_start|>user\n'+prompt+'<|im_end|>\n<|im_start|>assistant\n','n_predict':48,'temperature':0,'seed':123,'cache_prompt':False})
                    record['responses'].append({'prompt':prompt,'text':answer.get('content'),'timings':answer.get('timings'),'wallSeconds':time.monotonic()-start})
                record['coordinator']=metrics()
                record['workers']=[request('http://'+w+':8080/metrics',key=KEY,timeout=15) for w in workers]
                record['runtimeLog']=log.read_text()[-14000:]
                record['allocationLog']=[line for line in log.read_text().splitlines() if any(word in line for word in ('buffer size','offload','RPC0','RPC1'))][-60:]
                result['runs'].append(record)
                (DATA/'results.json').write_text(json.dumps(result,indent=2))
            finally:terminate(p)
        state.update(state='complete',results=result)
    except Exception as e:state.update(state='failed',error=str(e)[-6000:])
    finally:lock.release()

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def send(self,code,data):
        body=json.dumps(data).encode();self.send_response(code);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
    def do_GET(self):
        if self.path=='/health':return self.send(503 if state['state']=='failed' else 200,{'ok':state['state']!='failed','role':ROLE,'state':state['state']})
        if not hmac.compare_digest(self.headers.get('Authorization',''),'Bearer '+KEY):return self.send(401,{'error':'Unauthorized'})
        if self.path=='/metrics':return self.send(200,metrics())
        if self.path=='/status':return self.send(200,state)
        if self.path=='/logs':return self.send(200,{name:(DATA/name).read_text()[-14000:] for name in ('baseline.log','distributed.log','rpc.log') if (DATA/name).exists()})
        self.send(404,{'error':'Not found'})
    def do_POST(self):
        if not hmac.compare_digest(self.headers.get('Authorization',''),'Bearer '+KEY):return self.send(401,{'error':'Unauthorized'})
        if self.path!='/benchmark' or ROLE!='coordinator':return self.send(404,{'error':'Not found'})
        if state['state'] not in ('ready','complete','failed') or not lock.acquire(False):return self.send(409,{'error':'Busy'})
        state.clear();state.update(state='benchmarking',role=ROLE);threading.Thread(target=benchmark,daemon=True).start();self.send(202,{'started':True})

def bootstrap():
    try:
        if not os.path.ismount('/data'):raise RuntimeError('Persistent /data volume is required')
        if ROLE=='worker':
            args=['ggml-rpc-server','-H','127.0.0.1','-p','50052','-t',str(cpu_threads())]
            if os.environ.get('RPC_DISK_CACHE','true')=='true':args+=['-c']
            p=spawn(args,DATA/'rpc.log')
            tunnel('::',50053,('127.0.0.1',50052));time.sleep(2)
            if p.poll() is not None:raise RuntimeError((DATA/'rpc.log').read_text()[-2000:])
        else:
            state['state']='downloading';verified_download(DATA/'model.gguf')
            workers=os.environ['RPC_WORKERS'].split(',')
            if len(workers)!=2 or any(not re.fullmatch(r'[a-z0-9-]+\.railway\.internal',w) for w in workers):raise ValueError('Invalid private workers')
            for i,host in enumerate(workers):tunnel('127.0.0.1',51001+i,(host,50053))
        state['state']='ready'
    except Exception as e:state.update(state='failed',error=str(e))

if __name__=='__main__':
    if len(KEY)<32:raise ValueError('EXPERIMENT_KEY required')
    DATA.mkdir(parents=True,exist_ok=True)
    threading.Thread(target=bootstrap,daemon=True).start()
    class Server(ThreadingHTTPServer):address_family=socket.AF_INET6
    Server(('::',int(os.environ.get('PORT','8080'))),Handler).serve_forever()

