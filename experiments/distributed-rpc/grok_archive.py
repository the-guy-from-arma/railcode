"""Streaming shard transfer and end-to-end checkpoint verification on Railway."""
import hashlib, http.client, json, os, time, urllib.parse, urllib.request
from pathlib import Path

def spans(files, offset, length):
    if offset<0 or length<0 or offset+length>sum(f['size'] for f in files):raise ValueError('Invalid archive range')
    for item in files:
        if offset>=item['size']:
            offset-=item['size'];continue
        size=min(length,item['size']-offset)
        if size:yield item,offset,size
        length-=size;offset=0
        if not length:break

def blocks(root, files, offset, length):
    for item, start, size in spans(files,offset,length):
        path=root/Path(item['path']).name
        if path.stat().st_size!=item['size']:raise ValueError('Source checkpoint incomplete')
        with path.open('rb') as source:
            source.seek(start)
            while size:
                data=source.read(min(size,1024**2))
                if not data:raise ValueError('Source truncated')
                size-=len(data);yield data

def read_json(url,key):
    req=urllib.request.Request(url,headers={'Authorization':'Bearer '+key})
    with urllib.request.urlopen(req,timeout=30) as response:return json.load(response)

def backup(root, files, nodes, key, report):
    results=[]
    for node in nodes:
        deadline=time.monotonic()+7200
        while True:
            try:
                for item,_,_ in spans(files,node['offset'],node['bytes']):
                    path=root/Path(item['path']).name
                    if not path.exists() or path.stat().st_size!=item['size']:raise ValueError('Waiting for verified source files')
                status=read_json(node['url']+'/status',key)
                if status['index']!=node['index'] or status['expectedBytes']!=node['bytes']:raise ValueError('Storage node assignment mismatch')
                break
            except Exception:
                if time.monotonic()>deadline:raise
                report({'state':'waiting','index':node['index']});time.sleep(15)
        sha=hashlib.sha256()
        for block in blocks(root,files,node['offset'],node['bytes']):sha.update(block)
        digest=sha.hexdigest()
        if status['stored']:
            if status['stored']['sha256']!=digest:raise ValueError('Immutable stored chunk differs')
        else:
            report({'state':'uploading','index':node['index']})
            parsed=urllib.parse.urlsplit(node['url'])
            conn=(http.client.HTTPSConnection if parsed.scheme=='https' else http.client.HTTPConnection)(parsed.hostname,parsed.port,timeout=120)
            try:
                conn.putrequest('POST','/upload');conn.putheader('Authorization','Bearer '+key);conn.putheader('Content-Length',str(node['bytes']));conn.putheader('X-Content-SHA256',digest);conn.endheaders()
                for block in blocks(root,files,node['offset'],node['bytes']):conn.send(block)
                response=conn.getresponse();answer=json.loads(response.read(8192))
                if response.status!=201 or answer.get('sha256')!=digest:raise ValueError('Upload verification failed: '+str(answer))
            finally:conn.close()
        results.append({**node,'sha256':digest})
        report({'state':'stored','completed':len(results),'bytes':sum(r['bytes'] for r in results)})
    return results

def verify(files, nodes, key, report, restore_root=None):
    file_index=0;file_bytes=0;file_sha=hashlib.sha256();verified=[]
    output=None
    if restore_root is not None:
        import shutil
        restore_root=Path(restore_root);restore_root.mkdir(parents=True,exist_ok=True)
        if shutil.disk_usage(restore_root).free<sum(f['size'] for f in files)+4*1024**3:
            raise ValueError('Insufficient space for complete checkpoint restoration')
    try:
        for node in nodes:
            req=urllib.request.Request(node['url']+'/chunk',headers={'Authorization':'Bearer '+key})
            chunk_sha=hashlib.sha256();count=0
            with urllib.request.urlopen(req,timeout=120) as response:
                if int(response.headers['Content-Length'])!=node['bytes']:raise ValueError('Stored length mismatch')
                while data:=response.read(1024**2):
                    count+=len(data)
                    if count>node['bytes']:raise ValueError('Oversized stored chunk')
                    chunk_sha.update(data)
                    cursor=0
                    while cursor<len(data):
                        take=min(len(data)-cursor,files[file_index]['size']-file_bytes)
                        if restore_root is not None:
                            if output is None:output=(restore_root/(Path(files[file_index]['path']).name+'.partial')).open('wb')
                            output.write(data[cursor:cursor+take])
                        file_sha.update(data[cursor:cursor+take]);file_bytes+=take;cursor+=take
                        if file_bytes==files[file_index]['size']:
                            if output is not None:output.close();output=None
                            if file_sha.hexdigest()!=files[file_index]['sha256']:raise ValueError('Reassembled checkpoint checksum mismatch')
                            if restore_root is not None:
                                destination=restore_root/Path(files[file_index]['path']).name
                                (restore_root/(destination.name+'.partial')).replace(destination)
                            verified.append(files[file_index]['path']);file_index+=1;file_bytes=0;file_sha=hashlib.sha256()
            if count!=node['bytes'] or chunk_sha.hexdigest()!=node['sha256']:raise ValueError('Stored slice checksum mismatch')
            report({'state':'verifying','verifiedFiles':len(verified),'verifiedSlices':node['index']+1})
        if len(verified)!=len(files) or file_bytes:raise ValueError('Incomplete checkpoint archive')
    finally:
        if output is not None:output.close()

    return verified

if __name__=='__main__':
    if not os.environ.get('RAILWAY_DEPLOYMENT_ID'):raise RuntimeError('Railway only')
    key=os.environ['EXPERIMENT_KEY'];root=Path('/tmp/thunderlink-grok')
    files=json.loads(Path('/app/grok-manifest.json').read_text())['files']
    nodes=json.loads(Path('/data/grok-operator/storage-nodes.json').read_text())
    statefile=Path('/data/grok-archive-status.json')
    def report(state):statefile.write_text(json.dumps(state));print(json.dumps(state),flush=True)
    try:
        stored=backup(root,files,nodes,key,report)
        Path('/data/grok-archive-manifest.json').write_text(json.dumps(stored,indent=2))
        verified=verify(files,stored,key,report)
        report({'state':'complete','verifiedFiles':len(verified),'verifiedBytes':sum(f['size'] for f in files),'volumes':len(stored)})
    except Exception as error:
        report({'state':'failed','error':str(error)});raise
