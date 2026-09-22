import gc,sys,tempfile,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'knowledge'))
from shard_zim import ReferenceItem,shard,sha256
from libzim.writer import Creator
from libzim.reader import Archive
from libzim.search import Searcher,Query
class ShardTests(unittest.TestCase):
 def test_independent_search_indexes_and_capacity(self):
  with tempfile.TemporaryDirectory() as root:
   p=Path(root);source=p/'input.zim'
   with Creator(source).config_indexing(True,'eng').config_nbworkers(1) as writer:
    writer.add_metadata('Title','Test Wikipedia');writer.add_metadata('Date','2026-09-22')
    for i in range(20):writer.add_item(ReferenceItem('Planet '+str(i),'Planet_'+str(i),'Astronomy searchable reference number '+str(i)))
   digest=sha256(source)
   with self.assertRaisesRegex(ValueError,'checksum'):shard(source,p/'bad', '0'*64)
   result=shard(source,p/'parts',digest,2,1000000)
   self.assertEqual(result['status'],'ready');self.assertEqual(sum(x['articles'] for x in result['collections']),20)
   for collection in result['collections']:
    archive=Archive(p/'parts'/collection['file'])
    self.assertTrue(archive.has_fulltext_index)
    self.assertTrue(list(Searcher(archive).search(Query().set_query('Astronomy')).getResults(0,2)))
    self.assertEqual(archive.get_metadata('Date'),b'2026-09-22')
    del archive
   with self.assertRaisesRegex(ValueError,'never overwritten'):shard(source,p/'parts',digest)
   with self.assertRaisesRegex(ValueError,'storage budget'):shard(source,p/'too-small',digest,2,100)
   gc.collect()
if __name__=='__main__':unittest.main()
