import unittest
import io, tempfile, hashlib
from pathlib import Path
from unittest.mock import patch
import saul_entry
from saul_entry import partition, TOTAL, COUNT
from saul_runtime import allocation, prompt_from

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
    def test_memory_bound_and_complete_layer_assignment(self):
        plan=allocation({'layers':{str(i):850_000_000 for i in range(32)},'other':{'token_embd.weight':100_000_000,'output.weight':100_000_000}})
        self.assertEqual(plan['cpuLayers']+sum(plan['rpcUnits']),33)
        self.assertEqual(len(plan['weightBytes']),7)
        self.assertLessEqual(max(plan['weightBytes']),6_000_000_000)
        with self.assertRaises(ValueError):
            allocation({'layers':{str(i):2_000_000_000 for i in range(32)},'other':{}})
    def test_identity_references_and_history_preserved(self):
        prompt=prompt_from([{'role':'system','content':'ThunderLink identity'},{'role':'system','content':'Retrieved reference'},{'role':'user','content':'First question'},{'role':'assistant','content':'First answer'},{'role':'user','content':'Follow-up'}])
        self.assertEqual(prompt,'<s> [INST] ThunderLink identity\n\nRetrieved reference\n\nFirst question [/INST] First answer</s> [INST] Follow-up [/INST]')
        with self.assertRaises(ValueError): prompt_from([{'role':'assistant','content':'orphan'}])
    def test_download_persists_and_revalidates(self):
        data=b'legal-model-test-bytes'
        class Response(io.BytesIO):
            status=206
            headers={'Content-Range':f'bytes 0-{len(data)-1}/{TOTAL}'}
        with tempfile.TemporaryDirectory() as directory, patch.object(saul_entry,'ROOT',Path(directory)), patch.object(saul_entry,'partition',return_value=(0,len(data))), patch.object(saul_entry.urllib.request,'urlopen',return_value=Response(data)) as fetch:
            stored=saul_entry.download(0)
            self.assertEqual(stored['sha256'],hashlib.sha256(data).hexdigest())
            self.assertEqual(saul_entry.download(0),stored)
            self.assertEqual(fetch.call_count,1)
            (Path(directory)/'weights.chunk').write_bytes(b'x'*len(data))
            with self.assertRaises(RuntimeError): saul_entry.download(0)
    def test_ignored_range_never_commits(self):
        class Response(io.BytesIO):
            status=200
            headers={}
        with tempfile.TemporaryDirectory() as directory, patch.object(saul_entry,'ROOT',Path(directory)), patch.object(saul_entry,'partition',return_value=(0,10)), patch.object(saul_entry.urllib.request,'urlopen',return_value=Response(b'bad')):
            with self.assertRaises(RuntimeError): saul_entry.download(0)
            self.assertFalse((Path(directory)/'weights.chunk').exists())
            self.assertFalse((Path(directory)/'weights.partial').exists())

if __name__=='__main__': unittest.main()
