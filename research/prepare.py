"""Pinned, Railway-only source preparation and CPU multilingual passage ranking."""
import hashlib, hmac, json, os, pathlib, shutil, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from huggingface_hub import HfApi, hf_hub_download
ROOT=pathlib.Path('/data/research'); ROOT.mkdir(parents=True,exist_ok=True)
STATE={'state':'preparing','trained':False,'files':[]}
LOCK=threading.Lock()
ASSETS=[('dataset','CohereLabs/aya_dataset','f9ea04583f02a8f86404ff6c58bf75fe637df8a2',['README.md','data/train-00000-of-00001.parquet','data/test-00000-of-00001.parquet']),('model','BAAI/bge-m3','5617a9f61b028005a4858fdac845db406aefb181',['README.md','onnx/Constant_7_attr__value','onnx/config.json','onnx/model.onnx','onnx/model.onnx_data','onnx/sentencepiece.bpe.model','onnx/special_tokens_map.json','onnx/tokenizer.json','onnx/tokenizer_config.json'])]
def save(): (ROOT/'status.json').write_text(json.dumps(STATE))
def prepare():
    global SESSION,TOKENIZER
    try:
        for kind,repo,revision,files in ASSETS:
            info=HfApi().repo_info(repo,repo_type=kind,revision=revision,files_metadata=True)
            selected=[s for s in info.siblings if s.rfilename in files]
            if len(selected)!=len(files): raise ValueError('Pinned file missing')
            target=ROOT/('aya' if kind=='dataset' else 'embedding')
            if shutil.disk_usage(ROOT).free < sum(s.size for s in selected)+1_000_000_000: raise ValueError('Insufficient Railway volume space')
            for entry in selected:
                p=pathlib.Path(hf_hub_download(repo,entry.rfilename,repo_type=kind,revision=revision,local_dir=target))
                if p.stat().st_size!=entry.size: raise ValueError('Size mismatch')
                digest=hashlib.file_digest(p.open('rb'),'sha256').hexdigest()
                expected=entry.lfs.sha256 if entry.lfs else None
                if expected and digest!=expected: raise ValueError('Digest mismatch')
                STATE['files'].append({'collection':repo,'file':entry.rfilename,'bytes':entry.size,'sha256':digest,'publisherChecksum':bool(expected)});save()
        import pyarrow.parquet as pq
        STATE['splits']={s:pq.read_metadata(ROOT/'aya'/'data'/f'{s}-00000-of-00001.parquet').num_rows for s in ['train','test']}
        STATE['testPolicy']='Test split retained separately; never included in training.'
        import onnxruntime as ort
        from tokenizers import Tokenizer
        options=ort.SessionOptions();options.intra_op_num_threads=4;options.inter_op_num_threads=1
        SESSION=ort.InferenceSession(str(ROOT/'embedding/onnx/model.onnx'),sess_options=options,providers=['CPUExecutionProvider'])
        TOKENIZER=Tokenizer.from_file(str(ROOT/'embedding/onnx/tokenizer.json'));TOKENIZER.enable_truncation(max_length=512);TOKENIZER.enable_padding(pad_id=1,pad_token='<pad>')
        STATE['state']='ready';STATE['readyAt']=time.time();save()
    except Exception as e:
        STATE['state']='failed';STATE['error']=type(e).__name__+': '+str(e)[:300];save()

def rank(query,texts):
    import numpy as np
    encoded=TOKENIZER.encode_batch([query]+texts)
    available={'input_ids':np.array([e.ids for e in encoded],dtype=np.int64),'attention_mask':np.array([e.attention_mask for e in encoded],dtype=np.int64),'token_type_ids':np.array([e.type_ids for e in encoded],dtype=np.int64)}
    result=SESSION.run(None,{i.name:available[i.name] for i in SESSION.get_inputs()})[0]
    vectors=result[:,0,:] if result.ndim==3 else result
    vectors=vectors/np.maximum(np.linalg.norm(vectors,axis=1,keepdims=True),1e-12)
    return (vectors[1:]@vectors[0]).tolist()

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def send(self,status,data):
        b=json.dumps(data).encode();self.send_response(status);self.send_header('Content-Type','application/json');self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(b)
    def authorized(self):
        key=os.environ.get('ACCESS_KEY','');return len(key)>=32 and hmac.compare_digest(self.headers.get('Authorization',''),'Bearer '+key)
    def do_GET(self):
        if self.path=='/health':return self.send(200,{'ok':True})
        if not self.authorized():return self.send(401,{'error':'Unauthorized'})
        return self.send(200,STATE) if self.path=='/status' else self.send(404,{'error':'Not found'})
    def do_POST(self):
        if not self.authorized():return self.send(401,{'error':'Unauthorized'})
        if self.path!='/rank':return self.send(404,{'error':'Not found'})
        if STATE['state']!='ready':return self.send(503,{'error':'Retrieval model is not ready'})
        if not LOCK.acquire(False):return self.send(429,{'error':'Ranker busy'})
        try:
            self.connection.settimeout(10)
            size=int(self.headers.get('Content-Length','0'))
            if not 0<size<=40000:raise ValueError('Invalid body size')
            d=json.loads(self.rfile.read(size));q=d['query'];texts=d['texts']
            if not isinstance(q,str) or not 1<=len(q)<=800 or not isinstance(texts,list) or not 1<=len(texts)<=8 or any(not isinstance(t,str) or len(t)>4000 for t in texts):raise ValueError('Invalid rank input')
            started=time.monotonic();self.send(200,{'scores':rank(q,texts),'seconds':time.monotonic()-started})
        except (ValueError,KeyError):self.send(400,{'error':'Invalid rank input'})
        except Exception:self.send(500,{'error':'Ranking failed'})
        finally:LOCK.release()
if __name__=='__main__':
    threading.Thread(target=prepare,daemon=True).start()
    ThreadingHTTPServer(('0.0.0.0',int(os.environ.get('PORT','8080'))),Handler).serve_forever()
