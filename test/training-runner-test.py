import os
import sys
from pathlib import Path
import unittest
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).parents[1]/'training'))
from experiment_runner import validate, run


class RunnerTests(unittest.TestCase):
    def test_existing_and_traversal_identifiers_rejected(self):
        for identifier in ('../other', 'cpu-pilot-v1', 'cpu-pilot-v3', 'cpu-pilot-v4/other'):
            with self.assertRaises(ValueError):
                validate(identifier, 'grounding-balanced')
        with self.assertRaises(ValueError):
            validate('cpu-pilot-v4', 'arbitrary-dataset')
        validate('cpu-pilot-v4', 'boolean-grounding')
        validate('cpu-pilot-v10', 'grounding-expanded')

    def test_local_execution_forbidden(self):
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaisesRegex(RuntimeError, 'Railway'):
                run('cpu-pilot-v4', 'boolean-grounding')


if __name__ == '__main__':
    unittest.main()
