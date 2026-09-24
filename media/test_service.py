import importlib.util, unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location('service',Path(__file__).with_name('service.py'))
service=importlib.util.module_from_spec(spec)
spec.loader.exec_module(service)

class RequestTests(unittest.TestCase):
    def test_valid_request(self):
        self.assertEqual(service.validate({'prompt':' a tree '})['prompt'],'a tree')
    def test_untrusted_arguments(self):
        for body in [None,[],{'prompt':'x','model':'evil'},{'prompt':'x','path':'../../x'},{'prompt':'x','seed':True},{'prompt':'x','seed':-1},{'prompt':'x','profile':'unbounded'},{'prompt':'x'*2001},{'prompt':' '}]:
            with self.subTest(body=type(body).__name__):
                with self.assertRaises(ValueError):service.validate(body)
    def test_pinned_files(self):
        for model in service.MODELS.values():
            self.assertRegex(model['revision'],r'^[a-f0-9]{40}$')
            self.assertLess(model['weightBytes'],40_000_000_000)
            for f in model['files']:
                self.assertNotIn('..',f['path'])
                self.assertFalse(f['path'].startswith('/'))
                self.assertFalse(f['path'].endswith('.bin'))
                if f['path'].endswith('.safetensors'):self.assertRegex(f['sha256'],r'^[a-f0-9]{64}$')

if __name__=='__main__':unittest.main()
