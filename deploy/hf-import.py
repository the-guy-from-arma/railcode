"""Download a public GGUF with the official Hub SDK; import it into Ollama."""
import hashlib, json, os, pathlib, shutil, subprocess, sys
from huggingface_hub import HfApi, hf_hub_download

source, target, job_id = sys.argv[1:4]
repo_tag = source.removeprefix('hf.co/')
repo, sep, tag = repo_tag.partition(':')
tag = tag if sep and tag != 'latest' else 'Q4_K_M'
revision = os.environ.get('HF_MODEL_REVISION') or None
info = HfApi().model_info(repo_id=repo, revision=revision, files_metadata=True)
files = [f.rfilename for f in info.siblings]
explicit_file = os.environ.get('HF_MODEL_FILENAME')
matches = [f for f in files if (f == explicit_file if explicit_file else f.lower().endswith('.gguf') and tag.lower() in pathlib.PurePosixPath(f).name.lower() and 'mmproj' not in pathlib.PurePosixPath(f).name.lower())]
if len(matches) != 1:
    raise RuntimeError('Choose an exact available quantization tag; this selection matched %d GGUF files. Split GGUFs are not supported.' % len(matches))
size = next(f.size for f in info.siblings if f.rfilename == matches[0])
projector_name = os.environ.get('HF_PROJECTOR_FILENAME')
projector = next((f for f in info.siblings if f.rfilename == projector_name), None) if projector_name else None
if projector_name and (not projector or not projector.size or not projector_name.endswith('.gguf')):
    raise RuntimeError('Configured vision projector is not in the pinned repository')
total_size = (size or 0) + (projector.size if projector else 0)
maximum = int(os.environ.get('HF_MODEL_MAX_BYTES', '8000000000'))
if not size or size > maximum:
    raise RuntimeError('Selected model exceeds the configured model storage budget')
destination = pathlib.Path(os.environ.get('OLLAMA_MODELS', '/data/models'))
destination.mkdir(parents=True, exist_ok=True)
if shutil.disk_usage(destination).free < total_size + 200000000:
    raise RuntimeError('Insufficient model volume headroom; keep at least 200 MB free')
temp = pathlib.Path(os.environ.get('HF_IMPORT_TEMP', os.environ.get('HF_HOME', '/data/huggingface'))) / 'imports' / job_id
temp.mkdir(parents=True, exist_ok=True)
try:
    print(json.dumps({'status': 'Downloading GGUF from Hugging Face'}), flush=True)
    required = total_size * (2 if temp.stat().st_dev == destination.stat().st_dev else 1)
    if shutil.disk_usage(temp).free < required + 200000000:
        raise RuntimeError('Insufficient temporary download space')
    file = hf_hub_download(repo_id=repo, filename=matches[0], revision=revision, local_dir=str(temp))
    def verify(path, expected):
        if not expected:
            return
        digest = hashlib.sha256()
        with open(path, 'rb') as stream:
            for chunk in iter(lambda: stream.read(16 * 1024 * 1024), b''):
                digest.update(chunk)
        if digest.hexdigest() != expected.lower():
            raise RuntimeError('Downloaded model artifact failed SHA256 verification')
    verify(file, os.environ.get('HF_MODEL_SHA256'))
    projector_line = ''
    if projector:
        projection = hf_hub_download(repo_id=repo, filename=projector.rfilename, revision=revision, local_dir=str(temp))
        verify(projection, os.environ.get('HF_PROJECTOR_SHA256'))
        projector_line = 'FROM ' + json.dumps(projection) + '\n'
    model_file = temp / 'Modelfile'
    mmap_line = 'PARAMETER use_mmap true\n' if os.environ.get('HF_MODEL_USE_MMAP') == 'true' else ''
    model_file.write_text('FROM ' + json.dumps(file) + '\n' + projector_line + mmap_line, encoding='utf-8')
    print(json.dumps({'status': 'Importing GGUF into Ollama'}), flush=True)
    subprocess.run(['ollama', 'create', target, '-f', str(model_file)], check=True)
    print(json.dumps({'status': 'success'}), flush=True)
finally:
    # Only this job's scratch directory is removed; Ollama owns the imported weights.
    shutil.rmtree(temp)
