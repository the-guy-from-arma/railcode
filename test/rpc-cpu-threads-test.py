import sys,unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path('outputs/railcode/experiments/distributed-rpc').resolve()))
import service
class CpuQuotaTests(unittest.TestCase):
 def test_live_quota_and_override(self):
  with patch.object(service.os,'sched_getaffinity',create=True,return_value=set(range(32))),patch.object(service.Path,'read_text',return_value='1600000 100000'),patch.dict(service.os.environ,{},clear=True):
   self.assertEqual(service.cpu_threads(),16)
   with patch.dict(service.os.environ,{'MODEL_THREADS':'8'}):self.assertEqual(service.cpu_threads(),8)
   with patch.dict(service.os.environ,{'MODEL_THREADS':'999'}):self.assertEqual(service.cpu_threads(),16)
   with patch.dict(service.os.environ,{'MODEL_THREADS':'invalid'}):self.assertEqual(service.cpu_threads(),16)
 def test_safety_cap(self):
  with patch.object(service.os,'sched_getaffinity',create=True,return_value=set(range(64))),patch.object(service.Path,'read_text',return_value='max 100000'),patch.dict(service.os.environ,{},clear=True):self.assertEqual(service.cpu_threads(),24)
 def test_missing_quota(self):
  with patch.object(service.os,'sched_getaffinity',create=True,return_value=set(range(32))),patch.object(service.Path,'read_text',side_effect=OSError()),patch.dict(service.os.environ,{},clear=True):self.assertEqual(service.cpu_threads(),2)
if __name__=='__main__':unittest.main()


