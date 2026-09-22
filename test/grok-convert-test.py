import sys,tempfile,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parents[1]/'experiments/distributed-rpc'))
import numpy as np
import gguf
from grok_convert import convert

def fixture(path,experts):
    writer=gguf.GGUFWriter(path,'grok')
    writer.add_name('synthetic-converter-test')
    writer.add_uint32('grok.expert_count',8)
    for expert in experts:
        for kind in ['gate','down','up']:
            # Synthetic bytes test lossless packing, not numerical model quality.
            tensor=np.full((2,50),expert,dtype=np.uint8)
            writer.add_tensor(f'blk.0.ffn_{kind}.{expert}.weight',tensor,raw_dtype=gguf.GGMLQuantizationType.IQ1_S)
    writer.write_header_to_file();writer.write_kv_data_to_file();writer.write_tensors_to_file();writer.close()

class ConvertTests(unittest.TestCase):
    def test_merge_across_files_preserves_expert_order_and_raw_quantized_bytes(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);inputs=[root/'a.gguf',root/'b.gguf']
            fixture(inputs[0],range(4));fixture(inputs[1],range(4,8))
            result=convert(inputs,root/'out',release_sources=True,split_bytes=1024)
            self.assertTrue(result['tensorBytesPreserved']);self.assertEqual(result['verifiedTensors'],3)
            self.assertTrue(all(not path.exists() for path in inputs))
            for path in (root/'out').glob('*.gguf'):
                reader=gguf.GGUFReader(str(path))
                for tensor in reader.tensors:
                    self.assertIn('_exps.weight',tensor.name)
                    self.assertEqual(tuple(tensor.shape),(256,2,8))
                    for index in range(8):self.assertTrue(np.all(tensor.data[index]==index))
                reader.data._mmap.close()
    def test_missing_experts_refused_before_source_release(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);source=root/'a.gguf';fixture(source,range(7))
            with self.assertRaisesRegex(ValueError,'Missing'):convert([source],root/'out',release_sources=True)
            self.assertTrue(source.exists())
if __name__=='__main__':unittest.main()
