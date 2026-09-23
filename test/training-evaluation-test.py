import sys
from pathlib import Path
import unittest
sys.path.insert(0, str(Path(__file__).parents[1] / 'training'))
from evaluate_cpu import f1, tokens


class EvaluationTests(unittest.TestCase):
    def test_span_scoring(self):
        self.assertEqual(f1('The red planet.', 'red planet'), 1)
        self.assertEqual(f1('blue planet', 'red planet'), 0.5)
        self.assertEqual(f1('not stated', 'nitrogen'), 0)
        self.assertEqual(tokens('A cat!'), ['cat'])


if __name__ == '__main__':
    unittest.main()
