import hashlib, os, pathlib, runpy, tempfile, types, unittest
from unittest.mock import patch

SCRIPT=pathlib.Path(__file__).resolve().parents[1]/'deploy'/'hf-import.py'
class ImportTests(unittest.TestCase):
 def execute(self,extra=None):
  artifacts={'model-q4_0.gguf':b'model','mmproj-model-q4_0.gguf':b'projector'}
  files=[types.SimpleNamespace(rfilename=n,size=len(v)) for n,v in artifacts.items()]
  calls=[];downloads=[]
  with tempfile.TemporaryDirectory() as directory:
   env={'OLLAMA_MODELS':directory+'/models','HF_IMPORT_TEMP':directory+'/scratch','HF_MODEL_REVISION':'a'*40,'HF_MODEL_SHA256':hashlib.sha256(b'model').hexdigest(),**(extra or {})}
   def download(**kw):
    self.assertEqual(kw['revision'],'a'*40);downloads.append(kw['filename']);p=pathlib.Path(kw['local_dir'])/kw['filename'];p.write_bytes(artifacts[kw['filename']]);return str(p)
   hub=types.SimpleNamespace(HfApi=lambda:types.SimpleNamespace(model_info=lambda **kw:types.SimpleNamespace(siblings=files)),hf_hub_download=download)
   def create(args,**kw):calls.append(pathlib.Path(args[-1]).read_text())
   with patch.dict(os.environ,env,clear=True),patch.dict('sys.modules',{'huggingface_hub':hub}),patch('sys.argv',['hf-import.py','hf.co/test/repo:q4_0','test-model','job']),patch('subprocess.run',side_effect=create):
    runpy.run_path(str(SCRIPT),run_name='__main__')
   self.assertFalse((pathlib.Path(directory)/'scratch'/'job').exists())
  return calls,downloads
 def test_projector_is_not_accidentally_selected_as_weights(self):
  calls,downloads=self.execute();self.assertEqual(downloads,['model-q4_0.gguf']);self.assertEqual(len(calls),1)
 def test_pinned_vision_and_mmap_import(self):
  calls,downloads=self.execute({'HF_PROJECTOR_FILENAME':'mmproj-model-q4_0.gguf','HF_PROJECTOR_SHA256':hashlib.sha256(b'projector').hexdigest(),'HF_MODEL_USE_MMAP':'true'})
  self.assertEqual(len(downloads),2);self.assertEqual(calls[0].count('FROM '),2);self.assertIn('PARAMETER use_mmap true',calls[0])
 def test_corrupt_weights_are_rejected_before_import(self):
  with self.assertRaisesRegex(RuntimeError,'SHA256'):self.execute({'HF_MODEL_SHA256':'0'*64})
 def test_missing_projector_is_rejected(self):
  with self.assertRaisesRegex(RuntimeError,'projector'):self.execute({'HF_PROJECTOR_FILENAME':'missing.gguf'})
if __name__=='__main__':unittest.main()
