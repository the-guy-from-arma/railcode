"""Direct Hugging Face range ingestion for a pinned persistent Railway slice."""
import hashlib,json,os,re,shutil,time,urllib.request
from pathlib import Path
from grok_archive import spans

def fetch_slice(index, manifest, root, report):
    total=65270868992;chunk=4400000000
    if not 0<=index<15 or manifest['repository']!='Arki05/Grok-1-GGUF' or manifest['revision']!='d4359f592cfb45165813558f2cb33ca042ae9403':raise ValueError('Unapproved slice or source')
    size=min(chunk,total-index*chunk);root.mkdir(parents=True,exist_ok=True)
    if (root/'metadata.json').exists():return json.loads((root/'metadata.json').read_text())
    if shutil.disk_usage(root).free<size+128*1024**2:raise ValueError('Insufficient persistent space')
    partial=root/'weights.fetch.partial';partial.unlink(missing_ok=True)
    sha=hashlib.sha256();written=0
    try:
        with partial.open('wb') as output:
            for item,start,count in spans(manifest['files'],index*chunk,size):
                if not re.fullmatch(r'IQ1_S/grok-1-IQ1_S-\d{5}-of-00009\.gguf',item['path']):raise ValueError('Unexpected source path')
                url=f"https://huggingface.co/{manifest['repository']}/resolve/{manifest['revision']}/{item['path']}?slice={index}"
                request=urllib.request.Request(url,headers={'Range':f'bytes={start}-{start+count-1}'})
                with urllib.request.urlopen(request,timeout=120) as response:
                    if response.status!=206 or response.headers.get('Content-Range')!=f"bytes {start}-{start+count-1}/{item['size']}":raise ValueError('Source did not honor exact range')
                    remaining=count
                    while remaining:
                        data=response.read(min(1024**2,remaining))
                        if not data:raise ValueError('Truncated source range')
                        output.write(data);sha.update(data);written+=len(data);remaining-=len(data)
                        report({'state':'downloading','index':index,'bytes':written,'expectedBytes':size})
                    if response.read(1):raise ValueError('Oversized source range')
            output.flush();os.fsync(output.fileno())
        result={'index':index,'offset':index*chunk,'bytes':size,'sha256':sha.hexdigest()}
        partial.replace(root/'weights.chunk')
        (root/'metadata.partial').write_text(json.dumps(result));(root/'metadata.partial').replace(root/'metadata.json')
        return result
    finally:partial.unlink(missing_ok=True)

if __name__=='__main__':
    if not os.environ.get('RAILWAY_DEPLOYMENT_ID') or not os.path.ismount('/data'):raise RuntimeError('Railway volume required')
    manifest=json.loads(Path('/data/grok-operator/grok-manifest.json').read_text())
    status=Path('/data/grok-fetch-status.json');last=[0]
    def report(state):
        if time.monotonic()-last[0]>2:status.write_text(json.dumps(state));last[0]=time.monotonic()
    try:
        deadline=time.monotonic()+180
        while Path('/data/grok-shard/weights.partial').exists():
            if time.monotonic()>deadline:raise RuntimeError('Previous upload has not released its partial file')
            report({'state':'waiting-for-previous-upload'});time.sleep(3)
        result=fetch_slice(int(os.environ['SHARD_INDEX']),manifest,Path('/data/grok-shard'),report)
        status.write_text(json.dumps({'state':'stored-awaiting-full-checkpoint-verification',**result}))
    except Exception as error:status.write_text(json.dumps({'state':'failed','error':str(error)}));raise
