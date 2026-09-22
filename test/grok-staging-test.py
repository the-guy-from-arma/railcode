import copy
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parents[1] / 'experiments/distributed-rpc'))
import grok_stage as stage

class ManifestTests(unittest.TestCase):
    def test_complete_pinned_model(self):
        self.assertEqual(len(stage.validate_manifest(stage.MANIFEST)), 9)

    def test_reject_missing_part(self):
        bad = copy.deepcopy(stage.MANIFEST)
        bad['files'].pop()
        with self.assertRaises(ValueError): stage.validate_manifest(bad)

    def test_reject_traversal_and_unpinned_source(self):
        for field, value in [('repository', 'evil/model'), ('revision', 'main')]:
            bad = copy.deepcopy(stage.MANIFEST); bad[field] = value
            with self.assertRaises(ValueError): stage.validate_manifest(bad)
        bad = copy.deepcopy(stage.MANIFEST); bad['files'][0]['path'] = '../../model'
        with self.assertRaises(ValueError): stage.validate_manifest(bad)

    def test_local_invocation_refuses_download(self):
        import os
        self.assertFalse(os.environ.get('RAILWAY_DEPLOYMENT_ID'))
        stage.stage()
        self.assertEqual(stage.control.state['state'], 'failed')
        self.assertIn('requires Railway', stage.control.state['error'])

if __name__ == '__main__': unittest.main()
