import importlib.util,tempfile,hashlib,unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location('rpc_service',Path(__file__).parents[1]/'experiments/distributed-rpc/service.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class DownloadTests(unittest.TestCase):
 def test_verified_reuse_and_corrupt_download_rejected(self):
  with tempfile.TemporaryDirectory() as directory:
   root=Path(directory);source=root/'source';source.write_bytes(b'fixture-only');dest=root/'model';sha=hashlib.sha256(source.read_bytes()).hexdigest()
   m.verified_download(dest,source.as_uri(),12,sha);self.assertEqual(dest.read_bytes(),source.read_bytes())
   m.verified_download(dest,'https://invalid.invalid',12,sha)
   with self.assertRaisesRegex(ValueError,'checksum'):m.verified_download(root/'bad',source.as_uri(),12,'0'*64)
   self.assertFalse((root/'bad').exists());self.assertFalse((root/'bad.partial').exists())
 def test_oversized_download_rejected(self):
  with tempfile.TemporaryDirectory() as directory:
   root=Path(directory);source=root/'source';source.write_bytes(b'oversized')
   with self.assertRaisesRegex(ValueError,'exceeds'):m.verified_download(root/'model',source.as_uri(),2,'0'*64)
   self.assertFalse((root/'model').exists())
if __name__=='__main__':unittest.main()
