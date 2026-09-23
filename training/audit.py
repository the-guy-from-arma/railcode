"""Dataset integrity benchmark; this does not measure model quality."""
import hashlib
from contextlib import closing
import json
from pathlib import Path
import sqlite3
import time


def audit_generation(folder):
    start = time.monotonic()
    report = json.loads((folder/'report.json').read_text())
    splits = {}
    for split in ('train', 'validation', 'test'):
        count = 0
        checksum = hashlib.sha256()
        with (folder/(split+'.jsonl')).open('rb') as stream:
            for line in stream:
                checksum.update(line)
                row = json.loads(line)
                if row['split'] != split or row['messages'][-1]['role'] != 'assistant':
                    raise ValueError('Invalid prepared split or target')
                if not row['dataset'] or not row['revision'] or not row['license']:
                    raise ValueError('Missing provenance')
                count += 1
        if count != report['counts'][split]:
            raise ValueError('Prepared count mismatch')
        splits[split] = {'records': count, 'sha256': checksum.hexdigest()}
    with closing(sqlite3.connect((folder/'dedup.sqlite').resolve().as_uri()+'?mode=ro', uri=True)) as db:
        overlap = db.execute('SELECT COUNT(*) FROM (SELECT grouping FROM records GROUP BY grouping HAVING COUNT(DISTINCT split)>1)').fetchone()[0]
    if overlap:
        raise ValueError('Source groups cross dataset splits')
    return {'benchmark': 'dataset_integrity_not_model_quality', 'passed': True,
            'splits': splits, 'sourceGroupOverlap': overlap, 'seconds': time.monotonic()-start}


if __name__ == '__main__':
    import sys
    print(json.dumps(audit_generation(Path(sys.argv[1]))))
