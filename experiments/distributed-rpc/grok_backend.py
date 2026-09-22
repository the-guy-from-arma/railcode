"""Authenticated Ollama-compatible preview adapter for ThunderLink's gateway."""
import fcntl,hmac,json,os,socket,threading,time,urllib.request
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import service
from grok_stage import OFFLOAD_UNITS

MODEL='grok-1'
KEY=os.environ.get('EXPERIMENT_KEY','')
state={'status':'idle'}
loading=threading.Lock();chat=threading.Lock()
process=None;lease=None;last_used=0;tunnels=False
HEARTBEAT_SECONDS=10
GENERATION_SECONDS=540

class GenerationGuard:
    """Keep the public stream alive even while native prefill blocks reads."""
    def __init__(self,handler,active_process,streaming):
        self.handler=handler;self.active_process=active_process;self.streaming=streaming
        self.finished=threading.Event();self.cancelled=threading.Event()
        self.write_lock=threading.Lock();self.cancel_lock=threading.Lock()
        self.started=time.monotonic();self.visible=False;self.error=None;self.pulse=None
        self.timer=threading.Timer(GENERATION_SECONDS,self.cancel,args=('Generation exceeded the preview time limit',))
        self.timer.daemon=True
    def emit(self,event):
        with self.write_lock:
            if event.get('done'):self.finished.set();self.timer.cancel()
            if event.get('message',{}).get('content'):self.visible=True
            self.handler.wfile.write(json.dumps(event).encode()+b'\n');self.handler.wfile.flush()
    def heartbeat(self):
        with self.write_lock:
            if self.finished.is_set():return
            event={'status':'generating' if self.visible else 'processing','elapsed_seconds':round(time.monotonic()-self.started)}
            self.handler.wfile.write(json.dumps(event).encode()+b'\n');self.handler.wfile.flush()
    def keep_alive(self):
        while not self.finished.wait(HEARTBEAT_SECONDS):
            try:self.heartbeat()
            except OSError:
                self.cancel('Client disconnected');return
    def start(self):
        # A blocked downstream socket must not hold the single model indefinitely.
        self.handler.connection.settimeout(5)
        if self.streaming:
            self.handler.send_response(200)
            for key,value in [('Content-Type','application/x-ndjson'),('Cache-Control','no-cache, no-transform'),('X-Accel-Buffering','no')]:self.handler.send_header(key,value)
            self.handler.end_headers();self.heartbeat()
            self.pulse=threading.Thread(target=self.keep_alive,daemon=True);self.pulse.start()
        self.timer.start()
    def cancel(self,reason):
        with self.cancel_lock:
            if self.cancelled.is_set() or self.finished.is_set():return
            self.error=reason;self.cancelled.set()
            state.update(status='interrupted',error=reason)
            # Only this request's process may be stopped, never a future load.
            if self.active_process:service.terminate(self.active_process)
    def close(self):
        self.finished.set();self.timer.cancel()
        if self.timer.is_alive():self.timer.join()
        if self.pulse:self.pulse.join()

def completion_event(item,limit):
    event={'model':MODEL,'message':{'role':'assistant','content':item.get('content','')},'done':bool(item.get('stop'))}
    if event['done']:
        event.update(eval_count=item.get('tokens_predicted',0),prompt_eval_count=item.get('tokens_evaluated',0),
            done_reason='length' if item.get('stopped_limit') or item.get('stop_type')=='limit' or item.get('tokens_predicted',0)>=limit else 'stop')
    return event

def model_file():
    proof=json.loads(Path('/data/grok-compatible-manifest.json').read_text())
    if proof.get('state')!='complete' or not proof.get('tensorBytesPreserved'):raise ValueError('Verified conversion required')
    root=Path('/tmp/thunderlink-grok-compatible')
    for item in proof['files']:
        path=(root/item['path']).resolve()
        if path.parent!=root or not path.is_file() or path.stat().st_size!=item['bytes']:raise ValueError('Checkpoint not ready')
    return root/proof['files'][0]['path']

def load():
    global process,lease,tunnels,last_used
    try:
        proof=Path('/data/grok-operator-status.json')
        if proof.exists() and json.loads(proof.read_text()).get('state') in ('loading','generating'):
            raise ValueError('The bounded trial is still using the workers')
        path=model_file()
        lease=Path('/data/grok-model.lock').open('a')
        fcntl.flock(lease,fcntl.LOCK_EX|fcntl.LOCK_NB)
        if not tunnels:
            for i in range(9):service.tunnel('127.0.0.1',53001+i,(f'grok-worker-{i+1}.railway.internal',int(os.environ.get('RPC_BRIDGE_PORT','50053'))))
            tunnels=True
        args=['llama-server','-m',str(path),'--host','127.0.0.1','--port','8084','-c','8192','-t',str(service.cpu_threads()),'-tb',str(service.cpu_threads()),'--parallel','1','--no-warmup','--fit','off','--load-mode','none','--no-repack','-b','32','-ub','16',
              '--rpc',','.join(f'127.0.0.1:{53001+i}' for i in range(9)),'--device',','.join(f'RPC{i}' for i in range(9)),
              '--tensor-split',','.join(map(str,OFFLOAD_UNITS)),'--split-mode','layer','-ngl',str(sum(OFFLOAD_UNITS))]
        process=service.spawn(args,Path('/data/grok-backend.log'))
        start=time.monotonic()
        while True:
            if process.poll() is not None:raise RuntimeError('Model process exited during load; inspect backend log')
            try:service.request('http://127.0.0.1:8084/health',timeout=2);break
            except Exception:
                if time.monotonic()-start>1800:raise TimeoutError('Model load timed out')
                time.sleep(2)
        state.update(status='ready',loadSeconds=time.monotonic()-start);last_used=time.monotonic()
    except Exception as error:
        if process:service.terminate(process)
        if lease:lease.close();lease=None
        state.update(status='failed',error=str(error))
    finally:loading.release()

def begin_load():
    if state['status']=='ready' and process and process.poll() is None:return False
    if not loading.acquire(False):return False
    state.clear();state.update(status='loading');threading.Thread(target=load,daemon=True).start();return True

def prompt_from(messages):
    if not isinstance(messages,list) or not 1<=len(messages)<=64:raise ValueError('Messages required')
    lines=[]
    for message in messages:
        if not isinstance(message,dict) or message.get('role') not in ('system','user','assistant') or not isinstance(message.get('content'),str):raise ValueError('Text messages with valid roles required')
        if message.get('images') or message.get('tool_calls'):raise ValueError('This preview supports text only')
        lines.append(message['role'].capitalize()+': '+message['content'])
    return '\n\n'.join(lines)+'\n\nAssistant:'

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def answer(self,code,data):
        body=json.dumps(data).encode();self.send_response(code);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
    def authorized(self):return hmac.compare_digest(self.headers.get('Authorization',''),'Bearer '+KEY)
    def do_GET(self):
        if self.path=='/health':return self.answer(200,{'ok':True,'status':state['status']})
        if not self.authorized():return self.answer(401,{'error':'Unauthorized'})
        if self.path in ('/api/tags','/api/models'):
            try:model_file()
            except Exception:return self.answer(200,{'models':[]})
            return self.answer(200,{'models':[{'name':MODEL,'model':MODEL,'size':65270868992,'details':{'family':'grok','parameter_size':'314B','quantization_level':'IQ1_S'}}]})
        if self.path in ('/api/download','/status'):
            job=state.copy()
            if job.get('status')=='ready' and (not process or process.poll() is not None):job.update(status='interrupted',error='Native model is no longer running')
            return self.answer(200,{'job':job,'model':MODEL})
        self.answer(404,{'error':'Not found'})
    def do_POST(self):
        global last_used
        if not self.authorized():return self.answer(401,{'error':'Unauthorized'})
        try:
            length=int(self.headers.get('Content-Length','0'))
            if not 0<length<=262144:raise ValueError('Request too large or empty')
            body=json.loads(self.rfile.read(length))
            if not isinstance(body,dict) or body.get('model',MODEL)!=MODEL:raise ValueError('Unknown model')
            if self.path in ('/api/load','/api/install'):
                begin_load();return self.answer(202,{'job':state.copy()})
            if self.path!='/api/chat':return self.answer(404,{'error':'Not found'})
            if body.get('tools'):raise ValueError('Tool calling is unavailable for this base-model preview')
            prompt=prompt_from(body.get('messages'))
            options=body.get('options',{})
            if not isinstance(options,dict):raise ValueError('Invalid options')
            limit=options.get('num_predict',64)
            if type(limit) is not int or limit<1:raise ValueError('num_predict must be a positive integer')
            limit=min(limit,128)
            if state['status']!='ready' or not process or process.poll() is not None:
                begin_load();return self.answer(503,{'error':'Cataclysm is warming up. Please retry when its status is ready.'})
            if not chat.acquire(False):return self.answer(429,{'error':'Cataclysm is handling another request'})
        except (ValueError,TypeError,json.JSONDecodeError) as error:return self.answer(400,{'error':str(error)})
        streaming=body.get('stream') is True
        headers_sent=False
        guard=None;submitted=False
        try:
            last_used=time.monotonic()
            if state['status']!='ready' or not process or process.poll() is not None:
                begin_load();return self.answer(503,{'error':'Cataclysm is warming up. Please retry when its status is ready.'})
            tokens=service.request('http://127.0.0.1:8084/tokenize',{'content':prompt},timeout=30)['tokens']
            if len(tokens)>7900:raise ValueError('Conversation exceeds this preview’s context limit')
            guard=GenerationGuard(self,process,streaming)
            headers_sent=streaming;guard.start()
            request=urllib.request.Request('http://127.0.0.1:8084/completion',data=json.dumps({'prompt':prompt,'n_predict':limit,'temperature':0.3,'stream':streaming,'stop':['\nUser:','\nSystem:']}).encode(),headers={'Content-Type':'application/json'})
            submitted=True
            with urllib.request.urlopen(request,timeout=600) as response:
                if not streaming:
                    result=json.load(response);guard.finished.set();return self.answer(200,completion_event({**result,'stop':True},limit))
                completed=False
                for raw in response:
                    if not raw.startswith(b'data: '):continue
                    if raw.strip()==b'data: [DONE]':break
                    item=json.loads(raw[6:]);event=completion_event(item,limit)
                    guard.emit(event)
                    if event['done']:completed=True;break
                if not completed:raise RuntimeError('Native response ended without a completion event')
        except (BrokenPipeError,ConnectionResetError):
            if guard:guard.cancel('Client disconnected')
        except Exception as error:
            if guard and submitted:guard.cancel('Generation interrupted')
            message=(guard.error if guard and guard.error else str(error))[:400]
            try:
                if not headers_sent:self.answer(400 if isinstance(error,ValueError) else 502,{'error':message})
                else:guard.emit({'error':message,'done':True})
            except OSError:pass
        finally:
            if guard:guard.close()
            last_used=time.monotonic();chat.release()

def idle_monitor():
    global process,lease
    while True:
        time.sleep(30)
        if state['status']=='ready' and time.monotonic()-last_used>600 and chat.acquire(False):
            try:
                if process:service.terminate(process);process=None
                if lease:lease.close();lease=None
                state.update(status='idle')
            finally:chat.release()

if __name__=='__main__':
    if len(KEY)<32 or not os.path.ismount('/data'):raise RuntimeError('Secret and persistent volume required')
    class Server(ThreadingHTTPServer):address_family=socket.AF_INET6
    threading.Thread(target=idle_monitor,daemon=True).start()
    Server(('::',int(os.environ.get('GROK_BACKEND_PORT','8083'))),Handler).serve_forever()

