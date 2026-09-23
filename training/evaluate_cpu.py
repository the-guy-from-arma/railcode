"""Independent, untouched test-split comparison for the CPU pilot.

Run on the pilot Railway volume after training completes. This never promotes
an adapter. Detailed outputs remain on the Railway volume.
"""
import collections
import contextlib
import hashlib
import json
import os
from pathlib import Path
import re
import time
from pipeline import atomic_json


def tokens(text):
    return re.findall(r'\w+', re.sub(r'\b(a|an|the)\b', ' ', text.lower()))


def f1(prediction, expected):
    a, b = tokens(prediction), tokens(expected)
    common = sum((collections.Counter(a) & collections.Counter(b)).values())
    return 2 * common / (len(a) + len(b)) if a and b else float(a == b)


def run(root):
    if not os.environ.get('RAILWAY_SERVICE_ID'):
        raise RuntimeError('Evaluation is Railway-only')
    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer
    from peft import PeftModel
    torch.set_num_threads(8)
    torch.manual_seed(41)
    result = json.loads((root/'result.json').read_text())
    checkpoint = root/'models' / ('models--'+result['model']['model'].replace('/', '--')) / 'snapshots' / result['model']['revision']
    tok = AutoTokenizer.from_pretrained(checkpoint, local_files_only=True, trust_remote_code=False)
    samples = []
    counts = {True: 0, False: 0}
    exclusion = os.environ.get('EVALUATION_EXCLUDE')
    excluded = {r['id'] for g in json.loads(Path(exclusion).read_text()) for r in g['rows']} if exclusion else set()
    per_group = 8 if excluded else 4
    path = root/'data/grounded-answers'/result['dataGeneration']/'test.jsonl'
    h = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024*1024), b''):
            h.update(chunk)
    with path.open(encoding='utf8') as stream:
        for line in stream:
            row = json.loads(line)
            identity = hashlib.sha256(line.encode()).hexdigest()
            if identity in excluded:
                continue
            expected = row['messages'][-1]['content']
            supported = expected != 'The passage does not state the answer.'
            if counts[supported] == per_group:
                continue
            ids = tok.apply_chat_template(row['messages'][:-1], tokenize=True, add_generation_prompt=True, enable_thinking=False)
            if len(ids) > 384:
                continue
            samples.append({'id': identity, 'ids': ids, 'expected': expected, 'supported': supported})
            counts[supported] += 1
            if len(samples) == per_group * 2:
                break
    if len(samples) != per_group * 2:
        raise ValueError('Insufficient balanced test examples')
    base = AutoModelForCausalLM.from_pretrained(checkpoint, local_files_only=True, trust_remote_code=False, torch_dtype=torch.float32, attn_implementation='eager')
    model = PeftModel.from_pretrained(base, root/'adapter-candidate', local_files_only=True, is_trainable=False)
    model.eval()
    summaries = {}
    details = []
    for name in ('baseline', 'candidate'):
        rows = []
        with model.disable_adapter() if name == 'baseline' else contextlib.nullcontext():
            for sample in samples:
                ids = torch.tensor([sample['ids']])
                start = time.monotonic()
                with torch.no_grad():
                    output = model.generate(input_ids=ids, attention_mask=torch.ones_like(ids), max_new_tokens=48, do_sample=False, pad_token_id=tok.eos_token_id)
                answer = tok.decode(output[0, ids.shape[1]:], skip_special_tokens=True).strip()
                rows.append({'id': sample['id'], 'supported': sample['supported'], 'exactMatch': tokens(answer) == tokens(sample['expected']), 'f1': f1(answer, sample['expected']), 'seconds': time.monotonic()-start, 'outputTokens': int(output.shape[1]-ids.shape[1]), 'prediction': answer, 'expected': sample['expected']})
        summaries[name] = {'examples': len(rows), 'exactMatch': sum(x['exactMatch'] for x in rows)/len(rows), 'tokenF1': sum(x['f1'] for x in rows)/len(rows), 'meanSeconds': sum(x['seconds'] for x in rows)/len(rows), 'atOutputLimit': sum(x['outputTokens'] == 48 for x in rows)}
        summaries[name]['groups'] = {str(flag): {'examples': per_group, 'exactMatch': sum(r['exactMatch'] for r in rows if r['supported']==flag)/per_group, 'tokenF1': sum(r['f1'] for r in rows if r['supported']==flag)/per_group} for flag in [True,False]}
        details.append({'model': name, 'rows': rows})
        atomic_json(root/'evaluation-progress.json', summaries)
    subgroup_gate = all(summaries['candidate']['groups'][flag]['tokenF1'] >= summaries['baseline']['groups'][flag]['tokenF1'] for flag in ['True','False'])
    report = {'status': 'completed', 'officialTestSha256': h.hexdigest(), 'excludedPriorTestExamples': len(excluded), 'evaluatedIds': [s['id'] for s in samples], 'modelRevision': result['model']['revision'], 'summaries': summaries, 'noExactMatchRegression': summaries['candidate']['exactMatch'] >= summaries['baseline']['exactMatch'], 'noAnswerabilitySubgroupRegression': subgroup_gate, 'promotion': 'not_approved', 'limitations': ['Small test sample only; short-passage filter and balanced sample are not representative of the full dataset.', 'Single reference answer used for span scoring; wording-equivalent answers may score lower.', 'This evaluates grounding, not legal advice, coding, conversation or jurisdictional competence.']}
    atomic_json(root/'evaluation-details.json', details)
    atomic_json(root/'evaluation.json', report)
    print(json.dumps(report), flush=True)


if __name__ == '__main__':
    run(Path(os.environ.get('TRAINING_DIR', '/data/cpu-pilot')))
