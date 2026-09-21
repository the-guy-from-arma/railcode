"""Download a public GGUF with the official Hub SDK; import it into Ollama."""
import json, os, pathlib, shutil, subprocess, sys
from huggingface_hub import HfApi, hf_hub_download

source, target, job_id = sys.argv[1:4]
repo_tag = source.removeprefix('hf.co/')
repo, sep, tag = repo_tag.partition(':')
tag = tag if sep and tag != 'latest' else 'Q4_K_M'
files = HfApi().list_repo_files(repo_id=repo)
matches = [f for f in files if f.lower().endswith('.gguf') and tag.lower() in pathlib.PurePosixPath(f).name.lower()]
if len(matches) != 1:
    raise RuntimeError('Choose an exact available quantization tag; this selection matched %d GGUF files. Split GGUFs are not supported.' % len(matches))
temp = pathlib.Path(os.environ.get('HF_HOME', '/data/huggingface')) / 'imports' / job_id
temp.mkdir(parents=True, exist_ok=True)
try:
    print(json.dumps({'status': 'Downloading GGUF from Hugging Face'}), flush=True)
    file = hf_hub_download(repo_id=repo, filename=matches[0], local_dir=str(temp))
    model_file = temp / 'Modelfile'
    model_file.write_text('FROM ' + json.dumps(file) + '\n', encoding='utf-8')
    print(json.dumps({'status': 'Importing GGUF into Ollama'}), flush=True)
    subprocess.run(['ollama', 'create', target, '-f', str(model_file)], check=True)
    print(json.dumps({'status': 'success'}), flush=True)
finally:
    # Only this job's scratch directory is removed; Ollama owns the imported weights.
    shutil.rmtree(temp)
