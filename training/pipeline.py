"""Training data preparation. Downloads are permitted only inside Railway.

Catalog entries are pinned, reviewed deployment files, never caller-supplied URLs.
No dataset code or generated code is executed.
"""
import hashlib
import json
import os
import re
import shutil
import sqlite3
import time
import urllib.request
from pathlib import Path
from urllib.parse import urlparse, quote

RESERVE = 2_000_000_000
MAX_RECORD = 120_000


def digest(value):
    return hashlib.sha256(value.encode('utf8')).hexdigest()


def atomic_json(path, value):
    temp = path.with_suffix('.tmp')
    temp.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding='utf8')
    os.replace(temp, path)


def normalized(value):
    return re.sub(r'\s+', ' ', value).strip().casefold()


def convert(row, entry):
    kind = entry['format']
    if kind == 'messages':
        messages = row['messages']
        group = next(m['content'] for m in messages if m['role'] == 'user')
    elif kind == 'code':
        group = row.get('seed') or row['instruction']
        messages = [{'role': 'user', 'content': row['instruction']},
                    {'role': 'assistant', 'content': row['response']}]
    elif kind == 'grounding':
        group = row['context']
        answers = row['answers']['text']
        messages = [{'role': 'user', 'content': 'Answer using only this passage. If it does not supply the answer, say that it is not stated.\nPassage: ' + row['context'] + '\nQuestion: ' + row['question']},
                    {'role': 'assistant', 'content': answers[0] if len(answers) else 'The passage does not state the answer.'}]
    elif kind == 'boolq':
        group = row['passage']
        if not isinstance(row['answer'], bool):
            raise ValueError('Boolean target required')
        messages = [{'role': 'user', 'content': 'Answer yes or no based on this passage.\nPassage: ' + row['passage'] + '\nQuestion: ' + row['question']},
                    {'role': 'assistant', 'content': 'Yes.' if row['answer'] else 'No.'}]
    elif kind == 'billsum':
        group = row['text']
        messages = [{'role': 'user', 'content': 'Summarize this US bill as written. Do not assume it was enacted or remains current law.\n' + row['text']},
                    {'role': 'assistant', 'content': row['summary']}]
    else:
        raise ValueError('Unreviewed converter')
    if not isinstance(messages, list) or not 2 <= len(messages) <= 40:
        raise ValueError('Invalid conversation')
    if messages[-1].get('role') != 'assistant':
        raise ValueError('Missing assistant target')
    for m in messages:
        if m.get('role') not in ('system', 'user', 'assistant') or not isinstance(m.get('content'), str) or not m['content'].strip():
            raise ValueError('Invalid message')
    clean = [{'role': m['role'], 'content': m['content']} for m in messages]
    if len(json.dumps(clean).encode('utf8')) > MAX_RECORD:
        raise ValueError('Oversize record')
    # Heuristic quarantine, not a guarantee that a dataset is free of personal data.
    if re.search(r'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\b(?:ghp|sk_live)_[A-Za-z0-9]{20,}', json.dumps(clean)):
        raise ValueError('Possible credential')
    return clean, digest(normalized(group))


def partition(group, published_split):
    if published_split != 'train':
        return 'test'
    # Stable grouping keeps a source passage/function in one split.
    n = int(group[:8], 16) % 100
    return 'validation' if n < 5 else 'train'


def trusted_url(url):
    u = urlparse(url)
    host = (u.hostname or '').lower()
    return u.scheme == 'https' and not u.username and not u.password and (u.port in (None, 443)) and (
        host == 'huggingface.co' or host.endswith('.huggingface.co') or host == 'hf.co' or host.endswith('.hf.co') or host.endswith('.xethub.hf.co'))


class SafeRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not trusted_url(newurl):
            raise ValueError('Unapproved download redirect')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def download(entry, file, target):
    if not os.environ.get('RAILWAY_SERVICE_ID'):
        raise RuntimeError('Dataset download requires Railway; local downloads are forbidden')
    if not re.fullmatch(r'[a-f0-9]{40}', entry['revision']) or not re.fullmatch(r'[a-f0-9]{64}', file['sha256']):
        raise ValueError('Pinned revision and checksum required')
    url = 'https://huggingface.co/datasets/' + entry['repo'] + '/resolve/' + entry['revision'] + '/' + quote(file['path'], safe='/')
    if not trusted_url(url):
        raise ValueError('Unapproved source')
    if target.exists() and target.stat().st_size == file['bytes']:
        h = hashlib.sha256()
        with target.open('rb') as stream:
            for chunk in iter(lambda: stream.read(1024 * 1024), b''):
                h.update(chunk)
        if h.hexdigest() == file['sha256']:
            return
    partial = target.with_suffix('.partial')
    h = hashlib.sha256()
    count = 0
    started = time.monotonic()
    try:
        opener = urllib.request.build_opener(SafeRedirect())
        with opener.open(url, timeout=60) as response, partial.open('wb') as out:
            while chunk := response.read(1024 * 1024):
                count += len(chunk)
                if count > file['bytes'] or time.monotonic() - started > 3600:
                    raise ValueError('Download exceeded bound')
                out.write(chunk)
                h.update(chunk)
        if count != file['bytes'] or h.hexdigest() != file['sha256']:
            raise ValueError('Dataset checksum/size mismatch')
        os.replace(partial, target)
    finally:
        partial.unlink(missing_ok=True)


def prepare(entry, root, budget, progress=lambda _: None):
    import pyarrow.parquet as pq
    folder = root / entry['id']
    folder.mkdir(exist_ok=True)
    raw = folder / 'raw'
    raw.mkdir(exist_ok=True)
    total = sum(f['bytes'] for f in entry['files'])
    used = sum(p.stat().st_size for p in root.rglob('*') if p.is_file())
    # Parquet dictionary compression can be very high for repeated QA passages.
    # Reserve room for normalization plus its temporary SQLite copy and indexes.
    if used + total * 120 + RESERVE > budget or shutil.disk_usage(root).free < total * 120 + RESERVE:
        raise ValueError('Insufficient preparation budget/free space')
    output_limit = min(total * 40 + 10_000_000, (budget - used - total - RESERVE) // 3)
    for i, f in enumerate(entry['files']):
        progress({'stage': 'download', 'file': i + 1, 'files': len(entry['files'])})
        download(entry, f, raw / (f['sha256'] + '.parquet'))
    # New generation is published atomically by READY.json. An interrupted run
    # cannot accidentally become a usable training dataset.
    generation = str(time.time_ns())
    dest = folder / generation
    dest.mkdir()
    db = sqlite3.connect(dest / 'dedup.sqlite')
    db.execute('CREATE TABLE records (prompt TEXT PRIMARY KEY, grouping TEXT, split TEXT, payload TEXT)')
    db.execute('CREATE INDEX group_split ON records(grouping, split)')
    counts = {'train': 0, 'validation': 0, 'test': 0, 'rejected': 0, 'duplicates': 0, 'heldoutOverlap': 0}
    written = 0
    try:
        # Published holdouts first; any training overlap is excluded.
        for f in sorted(entry['files'], key=lambda x: x['split'] == 'train'):
            progress({'stage': 'normalize', 'split': f['split']})
            parquet = pq.ParquetFile(raw / (f['sha256'] + '.parquet'))
            for batch in parquet.iter_batches(batch_size=128):
                for row in batch.to_pylist():
                    try:
                        messages, group = convert(row, entry)
                    except (ValueError, KeyError, TypeError, StopIteration):
                        counts['rejected'] += 1
                        continue
                    prompt = digest(normalized('\n'.join(m['content'] for m in messages if m['role'] != 'assistant')))
                    split = partition(group, f['split'])
                    if split != 'test' and db.execute('SELECT 1 FROM records WHERE grouping=? AND split=? LIMIT 1', (group, 'test')).fetchone():
                        counts['heldoutOverlap'] += 1
                        continue
                    payload = json.dumps({'messages': messages, 'group': group, 'subject': entry['subject'], 'jurisdiction': f.get('jurisdiction', entry.get('jurisdiction')), 'dataset': entry['repo'], 'revision': entry['revision'], 'sourceFile': f['path'], 'publishedSplit': f.get('publishedSplit', f['split']), 'license': entry['license'], 'split': split}, ensure_ascii=False)
                    written += len(payload.encode('utf8'))
                    if written > output_limit:
                        raise ValueError('Expanded dataset exceeds budget')
                    try:
                        db.execute('INSERT INTO records VALUES (?,?,?,?)', (prompt, group, split, payload))
                    except sqlite3.IntegrityError:
                        counts['duplicates'] += 1
                db.commit()
        for split in ('train', 'validation', 'test'):
            with (dest / (split + '.jsonl')).open('w', encoding='utf8') as out:
                for (payload,) in db.execute('SELECT payload FROM records WHERE split=? ORDER BY prompt', (split,)):
                    out.write(payload + '\n')
                    counts[split] += 1
        report = {'dataset': entry['id'], 'generation': generation, 'pipelineVersion': 2, 'counts': counts, 'downloadBytes': total, 'preparedAt': time.time(), 'status': 'prepared_not_trained', 'limitations': ['Exact prompt/source-group deduplication only; semantic near-duplicate and cross-dataset contamination review still required.', 'Automated credential heuristic is not a complete privacy review.', 'Prepared data is not automatically approved for model promotion.']}
        atomic_json(dest / 'report.json', report)
        from audit import audit_generation
        report['integrityBenchmark'] = audit_generation(dest)
        atomic_json(dest / 'report.json', report)
        atomic_json(folder / 'READY.json', report)
        return report
    finally:
        db.close()
