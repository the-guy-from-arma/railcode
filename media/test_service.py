import importlib.util, unittest, os, threading, http.client, json
from pathlib import Path
spec=importlib.util.spec_from_file_location('service',Path(__file__).with_name('service.py'))
service=importlib.util.module_from_spec(spec)
spec.loader.exec_module(service)

class RequestTests(unittest.TestCase):
    def test_http_authorization_and_busy_worker(self):
        os.environ['ACCESS_KEY']='test-only-key-not-a-real-secret-123456'
        server=service.ThreadingHTTPServer(('127.0.0.1',0),service.Handler)
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        def request(method,path,body=None,auth=False):
            c=http.client.HTTPConnection('127.0.0.1',server.server_port,timeout=2)
            headers={'Authorization':'Bearer '+os.environ['ACCESS_KEY']} if auth else {}
            c.request(method,path,body=json.dumps(body) if body is not None else None,headers=headers)
            r=c.getresponse();status=r.status;r.read();c.close();return status
        try:
            self.assertEqual(request('GET','/health'),200)
            self.assertEqual(request('GET','/status'),401)
            self.assertEqual(request('POST','/jobs',{'prompt':'tree'}),401)
            self.assertEqual(request('GET','/jobs/../../etc/passwd',auth=True),404)
            self.assertEqual(request('POST','/jobs',{'prompt':'tree','repo':'evil'},True),400)
            self.assertEqual(request('POST','/jobs',{'prompt':'tree'},True),409)
        finally:server.shutdown();server.server_close();thread.join()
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
