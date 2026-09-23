import sys
from pathlib import Path
import unittest
sys.path.insert(0, str(Path(__file__).parents[1]/'training'))
from grading import boolean_label, boolean_summary


class GradingTests(unittest.TestCase):
    def test_accuracy_does_not_penalize_extra_explanation(self):
        result = boolean_summary([{'prediction': 'No, because the passage contradicts it.', 'expected': 'No.'}, {'prediction': 'Yes and no', 'expected': 'Yes.'}])
        self.assertEqual(result['correct'], 1)
        self.assertEqual(result['accuracy'], 0.5)
        self.assertEqual(result['unclassified'], 1)
        with self.assertRaises(ValueError):
            boolean_summary([{'prediction': 'Unclear', 'expected': 'Unclear'}])

    def test_label_is_distinct_from_format_compliance(self):
        self.assertEqual(boolean_label('**Yes**, the passage supports this.'), 'yes')
        self.assertEqual(boolean_label('No. This is not supported.'), 'no')
        for text in ('Yes and no.', 'Yes/no', 'No or yes', 'Yesterday', 'Nobody', 'I am unsure.', 'The text says yes.'):
            self.assertIsNone(boolean_label(text))


if __name__ == '__main__':
    unittest.main()
