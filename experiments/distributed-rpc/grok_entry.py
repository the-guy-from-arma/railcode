import os
import runpy
runpy.run_path('service.py' if os.environ.get('EXPERIMENT_ROLE') == 'worker' else 'grok_stage.py', run_name='__main__')
