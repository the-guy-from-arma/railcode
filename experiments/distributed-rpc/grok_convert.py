"""Lossless legacy Grok expert packing. Runs on Railway after archive verification."""
import hashlib,json,os,re,time
from collections import Counter,OrderedDict
from pathlib import Path
import numpy as np
import gguf

def convert(inputs, output, release_sources=False, report=lambda state:None, split_bytes=3800000000, dry_run=False):
    output=Path(output)
    if output.exists() and any(output.iterdir()):raise ValueError('Conversion output must be empty')
    output.mkdir(parents=True,exist_ok=True)
    readers=[gguf.GGUFReader(str(path)) for path in inputs]
    groups=OrderedDict();remaining=Counter()
    for source,reader in enumerate(readers):
        for tensor in reader.tensors:
            match=re.fullmatch(r'(blk\.\d+\.ffn_(?:gate|down|up))\.(\d+)\.weight',tensor.name)
            name=match[1]+'_exps.weight' if match else tensor.name
            groups.setdefault(name,[]).append((int(match[2]) if match else -1,source,tensor))
            remaining[source]+=1
    # Validate the entire plan before writing or releasing any original file.
    for name,parts in groups.items():
        if name.endswith('_exps.weight'):
            parts.sort(key=lambda part:part[0])
            if [p[0] for p in parts]!=list(range(8)):raise ValueError('Missing or duplicated Grok expert')
            first=parts[0][2]
            if any(tuple(t.shape)!=tuple(first.shape) or t.tensor_type!=first.tensor_type or t.n_bytes!=first.n_bytes for _,_,t in parts):raise ValueError('Expert shapes or quantization differ')
        elif len(parts)!=1:raise ValueError('Duplicate tensor')
    if dry_run:
        return {'state':'validated','sourceTensors':sum(remaining.values()),'convertedTensors':len(groups),
                'tensorBytes':sum(t.n_bytes for parts in groups.values() for _,_,t in parts),
                'largestMergedTensor':max(sum(t.n_bytes for _,_,t in parts) for parts in groups.values())}
    writer=gguf.GGUFWriter(output/'grok-compatible.gguf','grok',split_max_size=split_bytes)
    for name,field in readers[0].fields.items():
        if name.startswith(('GGUF.','split.')) or name=='general.architecture':continue
        writer.add_key_value(name,field.contents(),field.types[0],sub_type=field.types[-1] if len(field.types)>1 else None)
    for name,parts in groups.items():
        first=parts[0][2];shape=(len(parts),*first.data.shape) if len(parts)>1 else first.data.shape
        writer.add_tensor_info(name,shape,first.data.dtype,sum(t.n_bytes for _,_,t in parts),raw_dtype=first.tensor_type)
    writer.write_header_to_file();writer.write_kv_data_to_file();writer.write_ti_data_to_file()
    expected={};written=0
    try:
        for name,parts in groups.items():
            tensor=np.stack([t.data for _,_,t in parts]) if len(parts)>1 else parts[0][2].data
            expected[name]=hashlib.sha256(memoryview(tensor).cast('B')).hexdigest()
            writer.write_tensor_data(tensor);written+=tensor.nbytes
            del tensor
            for _,source,_ in parts:
                remaining[source]-=1
                if remaining[source]==0 and release_sources:
                    # All data from this source is already written. The original
                    # remains recoverable from the fully verified volume archive.
                    readers[source].data._mmap.close()
                    Path(inputs[source]).unlink()
            report({'state':'converting','tensors':len(expected),'bytes':written,'expectedTensors':len(groups)})
    finally:writer.close()
    verified=0;files=[]
    for path in sorted(output.glob('*.gguf')):
        reader=gguf.GGUFReader(str(path))
        for tensor in reader.tensors:
            if hashlib.sha256(memoryview(tensor.data).cast('B')).hexdigest()!=expected[tensor.name]:raise ValueError('Converted tensor bytes changed')
            verified+=1
        digest=hashlib.sha256(memoryview(reader.data).cast('B')).hexdigest()
        files.append({'path':path.name,'bytes':path.stat().st_size,'sha256':digest})
        reader.data._mmap.close()
        report({'state':'verifying-conversion','tensors':verified,'expectedTensors':len(groups)})
    if verified!=len(groups):raise ValueError('Converted tensor count mismatch')
    return {'state':'complete','tensorBytesPreserved':True,'verifiedTensors':verified,'tensorBytes':written,'files':files}

if __name__=='__main__':
    if not os.environ.get('RAILWAY_DEPLOYMENT_ID'):raise RuntimeError('Railway only')
    statefile=Path('/data/grok-conversion-status.json')
    def report(state):statefile.write_text(json.dumps(state))
    try:
        deadline=time.monotonic()+7200
        while True:
            proof=Path('/data/grok-archive-final-status.json')
            try:proof=json.loads(proof.read_text())
            except Exception:proof={}
            if proof.get('state')=='complete' and proof.get('verifiedBytes')==65270868992 and proof.get('verifiedFiles')==9:break
            if proof.get('state')=='failed':raise RuntimeError('Archive verification failed; refusing source release')
            if time.monotonic()>deadline:raise TimeoutError('Verified persistent archive required')
            report({'state':'waiting-for-verified-archive'});time.sleep(15)
        inputs=sorted(Path('/tmp/thunderlink-grok').glob('*.gguf'))
        if len(inputs)!=9:raise ValueError('All nine verified original files required')
        result=convert(inputs,Path('/tmp/thunderlink-grok-compatible'),release_sources=True,report=report)
        Path('/data/grok-compatible-manifest.json').write_text(json.dumps(result,indent=2));report(result)
    except Exception as error:report({'state':'failed','error':str(error)});raise
