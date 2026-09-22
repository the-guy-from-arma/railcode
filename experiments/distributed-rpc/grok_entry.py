import os
import runpy
import subprocess
if os.environ.get('SHARD_INDEX') is not None:
    subprocess.Popen(['python','grok_storage.py'],env={**os.environ,'PORT':'8082'})
if os.environ.get('EXPERIMENT_ROLE') != 'worker':
    subprocess.Popen(['python','grok_backend.py'])
runpy.run_path('service.py' if os.environ.get('EXPERIMENT_ROLE') == 'worker' else 'grok_stage.py', run_name='__main__')
