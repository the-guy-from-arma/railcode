"""Operator-launched bounded experiments. No public execution endpoint."""
import argparse
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import time
from pipeline import atomic_json

PROFILES = {
    'grounding-expanded': {'TRAINING_DATASET': 'grounded-answers', 'TRAINING_EXAMPLES': '768'},
    'boolean-grounding': {'TRAINING_DATASET': 'boolean-grounding', 'TRAINING_EXAMPLES': '256'},
}


def validate(identifier, profile):
    match = re.fullmatch(r'cpu-pilot-v([1-9][0-9]{0,2})', identifier)
    if not match or int(match.group(1)) < 4 or profile not in PROFILES:
        raise ValueError('Invalid experiment identifier or unreviewed profile')


def run(identifier, profile):
    validate(identifier, profile)
    if not os.environ.get('RAILWAY_SERVICE_ID'):
        raise RuntimeError('Experiments run only inside Railway')
    import fcntl
    with Path('/data/training.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        for p in Path('/data').glob('cpu-pilot*/state.json'):
            if json.loads(p.read_text()).get('status') in ('running', 'evaluating'):
                raise RuntimeError('Another experiment is active; retry only after it finishes')
        if shutil.disk_usage('/data').free < 5_000_000_000:
            raise RuntimeError('Insufficient experiment headroom')
        root = Path('/data')/identifier
        root.mkdir()  # Never overwrite an earlier experiment.
        for name in ('models', 'data'):
            (root/name).symlink_to(Path('/data/cpu-pilot')/name, target_is_directory=True)
        code = Path(__file__).resolve().parent
        env = {**os.environ, **PROFILES[profile], 'TRAINING_DIR': str(root),
               'PILOT_ROUND': identifier.split('-v')[-1], 'ANSWERABLE_FRACTION': '0.5',
               'LEARNING_RATE': '0.00003', 'EVALUATION_SPLIT': 'validation',
               'EVALUATION_PER_GROUP': '64', 'EVALUATION_EXCLUDE': ''}
        atomic_json(root/'configuration.json', {'profile': profile, 'trainingExamples': int(env['TRAINING_EXAMPLES']),
                    'evaluationSplit': 'validation', 'evaluationExamples': 128,
                    'promotion': 'not_approved', 'startedAt': time.time()})
        with (root/'run.log').open('w') as log:
            try:
                atomic_json(root/'state.json', {'status': 'running'})
                subprocess.run(['python', str(code/'cpu_pilot.py')], env=env, stdout=log, stderr=log, check=True, timeout=2400)
                atomic_json(root/'state.json', {'status': 'evaluating'})
                subprocess.run(['python', str(code/'evaluate_cpu.py')], env=env, stdout=log, stderr=log, check=True, timeout=1200)
                atomic_json(root/'state.json', {'status': 'completed', 'promotion': 'not_approved'})
            except Exception as error:
                atomic_json(root/'state.json', {'status': 'failed', 'errorType': type(error).__name__})
                raise


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('identifier')
    parser.add_argument('profile', choices=PROFILES)
    args = parser.parse_args()
    run(args.identifier, args.profile)
