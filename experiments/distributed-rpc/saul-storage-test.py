import unittest
from saul_entry import partition, TOTAL, COUNT

class PartitionTests(unittest.TestCase):
    def test_complete_contiguous_balanced_archive(self):
        position=0; sizes=[]
        for index in range(COUNT):
            start,size=partition(index)
            self.assertEqual(start,position)
            self.assertLess(size+128*1024**2,5_000_000_000)
            position+=size; sizes.append(size)
        self.assertEqual(position,TOTAL)
        self.assertLessEqual(max(sizes)-min(sizes),1)
    def test_invalid_indices_rejected(self):
        for index in (-1,7,True,0.5,'0'):
            with self.assertRaises(ValueError): partition(index)

if __name__=='__main__': unittest.main()
