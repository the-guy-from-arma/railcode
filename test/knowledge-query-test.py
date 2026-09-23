import sys
from pathlib import Path
import unittest
sys.path.insert(0, str(Path(__file__).parents[1] / 'knowledge'))
from query import terms, title_candidates


class QueryTests(unittest.TestCase):
    def test_format_instructions_excluded(self):
        self.assertEqual(terms('Explain plate tectonics. Answer in two short sentences and cite a relevant Wikipedia article URL.'), ['plate', 'tectonics'])

    def test_subject_title(self):
        self.assertIn('Cellular respiration', title_candidates('Cellular respiration: what energy molecule is produced?'))
        self.assertIn('Brown v. Board of Education', title_candidates('Did Brown v. Board of Education address segregation?'))

    def test_boundaries(self):
        self.assertLessEqual(len(terms(' '.join('word'+str(i) for i in range(500)))), 12)
        self.assertLessEqual(len(title_candidates(' '.join(['Some']*100))), 20)


if __name__ == '__main__':
    unittest.main()
