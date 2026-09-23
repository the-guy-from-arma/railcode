import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
import sys
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('pipeline', Path(__file__).parents[1] / 'training/pipeline.py')
sys.path.insert(0, str(Path(__file__).parents[1] / 'training'))
p = importlib.util.module_from_spec(spec)
spec.loader.exec_module(p)


class TrainingTests(unittest.TestCase):
    def test_boolean_grounding_keeps_source_group_and_rejects_string_labels(self):
        row = {'passage': 'Fictional fixture.', 'question': 'A question?', 'answer': True}
        positive, group = p.convert(row, {'format': 'boolq'})
        negative, other = p.convert({**row, 'answer': False}, {'format': 'boolq'})
        self.assertEqual(positive[-1]['content'], 'Yes.')
        self.assertEqual(negative[-1]['content'], 'No.')
        self.assertEqual(group, other)
        with self.assertRaises(ValueError):
            p.convert({**row, 'answer': 'false'}, {'format': 'boolq'})

    def test_download_never_runs_on_pc(self):
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaisesRegex(RuntimeError, 'Railway'):
                p.download({}, {}, Path('must-not-exist'))

    def test_url_boundaries(self):
        for url in ('http://huggingface.co/a', 'https://huggingface.co.evil.test/a', 'https://user:pass@huggingface.co/a', 'https://127.0.0.1/a'):
            self.assertFalse(p.trusted_url(url))
        self.assertTrue(p.trusted_url('https://cas-bridge.xethub.hf.co/x'))

    def test_abstention_and_source_group(self):
        entry = {'format': 'grounding'}
        first = {'context': 'A passage.', 'question': 'Unsupported question', 'answers': {'text': []}}
        messages, group = p.convert(first, entry)
        self.assertEqual(messages[-1]['content'], 'The passage does not state the answer.')
        self.assertEqual(group, p.convert({**first, 'question': 'Another question'}, entry)[1])
        self.assertEqual(p.partition(group, 'validation'), 'test')

    def test_credentials_quarantined(self):
        with self.assertRaisesRegex(ValueError, 'credential'):
            p.convert({'instruction': 'x', 'response': '-----BEGIN PRIVATE KEY-----'}, {'format': 'code'})

    def test_real_parquet_pipeline_holds_out_source_groups(self):
        import pyarrow as pa
        import pyarrow.parquet as pq
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            entry = {'id': 'fixture', 'format': 'grounding', 'subject': 'grounding', 'repo': 'test/fixture', 'revision': 'a'*40, 'license': 'test', 'files': [{'path': 'test', 'split': 'test', 'bytes': 10000, 'sha256': 'a'*64}, {'path': 'train', 'split': 'train', 'bytes': 10000, 'sha256': 'b'*64}]}
            def fixture_download(_, f, target):
                rows = [{'context': 'Shared context', 'question': f['split'], 'answers': {'text': ['Answer']}}]
                if f['split'] == 'train':
                    rows += [{'context': 'Independent text', 'question': 'Unique', 'answers': {'text': []}}] * 2
                pq.write_table(pa.Table.from_pylist(rows), target)
            with patch.object(p, 'download', fixture_download):
                report = p.prepare(entry, root, 20_000_000_000)
            self.assertEqual(report['counts']['heldoutOverlap'], 1)
            self.assertEqual(report['counts']['duplicates'], 1)
            self.assertEqual(report['counts']['test'], 1)
            self.assertEqual(report['counts']['train'] + report['counts']['validation'], 1)
            self.assertEqual(report['status'], 'prepared_not_trained')
            self.assertTrue((root / 'fixture/READY.json').exists())
            self.assertTrue(report['integrityBenchmark']['passed'])
            from audit import audit_generation
            generation = root/'fixture'/report['generation']
            with (generation/'test.jsonl').open('ab') as stream:
                stream.write((generation/'test.jsonl').read_bytes())
            with self.assertRaisesRegex(ValueError, 'count mismatch'):
                audit_generation(generation)


if __name__ == '__main__':
    unittest.main()
