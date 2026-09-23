"""Bounded Railway CPU LoRA feasibility trial, never a fleet auto-upgrade."""
import hashlib
import json
import os
import random
from pathlib import Path
import time
from pipeline import atomic_json, prepare


def run(root):
    if not os.environ.get('RAILWAY_SERVICE_ID'):
        raise RuntimeError('CPU pilot is Railway-only')
    import torch
    from huggingface_hub import snapshot_download
    from transformers import AutoModelForCausalLM, AutoTokenizer
    from peft import LoraConfig, get_peft_model
    torch.set_num_threads(8)
    torch.manual_seed(41)
    started = time.monotonic()
    root.mkdir(parents=True, exist_ok=True)
    report = root / 'pilot.json'
    def progress(stage, **extra):
        atomic_json(report, {'stage': stage, 'elapsedSeconds': time.monotonic() - started, **extra})
        print(json.dumps({'stage': stage, **extra}), flush=True)
        if time.monotonic() - started > 2400:
            raise TimeoutError('CPU feasibility budget exceeded')
    config = json.loads((Path(__file__).parent / 'cpu-pilot.json').read_text())
    catalog = json.loads((Path(__file__).parent / 'catalog.json').read_text())
    dataset_id = os.environ.get('TRAINING_DATASET', 'grounded-answers')
    if dataset_id not in ('grounded-answers', 'boolean-grounding'):
        raise ValueError('Dataset has no reviewed training/evaluation profile')
    entry = next(e for e in catalog['datasets'] if e['id'] == dataset_id)
    progress('preparing_data')
    data = root / 'data'
    data.mkdir(exist_ok=True)
    ready_file = data / entry['id'] / 'READY.json'
    ready = json.loads(ready_file.read_text()) if ready_file.exists() else prepare(entry, data, 40_000_000_000)
    generation = data / entry['id'] / ready['generation']
    progress('downloading_base', model=config['model'], revision=config['revision'])
    checkpoint = snapshot_download(config['model'], revision=config['revision'], cache_dir=root / 'models', allow_patterns=['*.json', '*.safetensors', '*.jinja', '*.txt'], max_workers=2)
    for file in config['files']:
        path = Path(checkpoint) / file['path']
        h = hashlib.sha256()
        with path.open('rb') as stream:
            for block in iter(lambda: stream.read(1024*1024), b''):
                h.update(block)
        if path.stat().st_size != file['bytes'] or h.hexdigest() != file['sha256']:
            raise ValueError('Base checkpoint integrity failure')
    tokenizer = AutoTokenizer.from_pretrained(checkpoint, local_files_only=True, trust_remote_code=False)

    def examples(split, limit, supported_fraction=0.5):
        result = []
        answerable = {True: 0, False: 0}
        with (generation / (split + '.jsonl')).open(encoding='utf8') as stream:
            for line in stream:
                row = json.loads(line)
                messages = row['messages']
                supported = (messages[-1]['content'] == 'Yes.' if dataset_id == 'boolean-grounding'
                             else messages[-1]['content'] != 'The passage does not state the answer.')
                target = int(limit * supported_fraction) if supported else limit - int(limit * supported_fraction)
                if answerable[supported] >= target:
                    continue
                prefix = tokenizer.apply_chat_template(messages[:-1], tokenize=True, add_generation_prompt=True, enable_thinking=False)
                full = tokenizer.apply_chat_template(messages, tokenize=True, enable_thinking=False)
                if full[:len(prefix)] != prefix or len(full) > 384 or len(full) <= len(prefix):
                    continue
                ids = torch.tensor([full])
                labels = ids.clone()
                labels[:, :len(prefix)] = -100
                result.append({'input_ids': ids, 'labels': labels, 'attention_mask': torch.ones_like(ids)})
                answerable[supported] += 1
                if len(result) == limit:
                    break
        if len(result) != limit:
            raise ValueError('Not enough untruncated, correctly masked examples')
        random.Random(41).shuffle(result)
        return result

    round_two = os.environ.get('PILOT_ROUND') == '2'
    count = int(os.environ.get('TRAINING_EXAMPLES', 128 if round_two else 64))
    fraction = float(os.environ.get('ANSWERABLE_FRACTION', 0.75 if round_two else 0.5))
    if not 32 <= count <= 768 or not 0.25 <= fraction <= 0.8:
        raise ValueError('Training configuration exceeds reviewed bounds')
    train = examples('train', count, fraction)
    validation = examples('validation', 32)
    progress('loading_cpu_model', trainExamples=len(train), validationExamples=len(validation))
    base = AutoModelForCausalLM.from_pretrained(checkpoint, local_files_only=True, trust_remote_code=False, torch_dtype=torch.float32, attn_implementation='eager')
    base.config.use_cache = False
    model = get_peft_model(base, LoraConfig(r=8, lora_alpha=16, lora_dropout=0.0, target_modules=['q_proj', 'v_proj'], task_type='CAUSAL_LM', bias='none'))
    parameters = [p for p in model.parameters() if p.requires_grad]

    def evaluate():
        model.eval()
        numerator = denominator = 0
        with torch.no_grad():
            for batch in validation:
                tokens = int((batch['labels'][:, 1:] != -100).sum())
                loss = model(**batch).loss.item()
                numerator += loss * tokens
                denominator += tokens
        return numerator / denominator

    progress('baseline_evaluation')
    baseline = evaluate()
    progress('training', baselineLoss=baseline, trainableParameters=sum(p.numel() for p in parameters))
    learning_rate = float(os.environ.get('LEARNING_RATE', 0.00005 if round_two else 0.0002))
    if not 0.000001 <= learning_rate <= 0.0002:
        raise ValueError('Learning rate outside reviewed bounds')
    optimizer = torch.optim.AdamW(parameters, lr=learning_rate)
    losses = []
    train_start = time.monotonic()
    model.train()
    for step, batch in enumerate(train):
        optimizer.zero_grad(set_to_none=True)
        loss = model(**batch).loss
        if not torch.isfinite(loss):
            raise ValueError('Non-finite training loss')
        loss.backward()
        torch.nn.utils.clip_grad_norm_(parameters, 1.0)
        optimizer.step()
        losses.append(loss.item())
        if (step+1) % 8 == 0:
            progress('training', step=step+1, loss=loss.item(), secondsPerStep=(time.monotonic()-train_start)/(step+1), baselineLoss=baseline)
    training_seconds = time.monotonic() - train_start
    progress('candidate_evaluation')
    candidate = evaluate()
    adapter = root / 'adapter-candidate'
    model.save_pretrained(adapter, safe_serialization=True)
    tokenizer.save_pretrained(adapter)
    result = {'status': 'completed', 'model': config, 'dataset': entry['repo'], 'datasetRevision': entry['revision'], 'dataGeneration': ready['generation'], 'round': int(os.environ.get('PILOT_ROUND', '1')), 'learningRate': learning_rate, 'supportedTrainingFraction': fraction, 'steps': len(train), 'trainingSeconds': training_seconds, 'secondsPerStep': training_seconds/len(train), 'validationExamples': len(validation), 'baselineLoss': baseline, 'candidateLoss': candidate, 'validationLossImproved': candidate < baseline, 'trainingLosses': losses, 'adapter': str(adapter), 'promotion': 'blocked_pending_independent_behavioral_and_subject_evaluation', 'limitations': ['CPU feasibility pilot only; small training/validation samples do not establish legal competence or production readiness.', 'General passage grounding trial, not a trained law specialist.', 'Earlier outcomes informed experiment settings; use validation for selection and unseen test cohorts for final confirmation.']}
    result['datasetId'] = dataset_id
    result['groupMeaning'] = 'yes/no' if dataset_id == 'boolean-grounding' else 'answerable/unanswerable'
    atomic_json(root / 'result.json', result)
    progress('completed', result=result)


if __name__ == '__main__':
    run(Path(os.environ.get('TRAINING_DIR', '/data/cpu-pilot')))
