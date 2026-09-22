import hashlib, importlib.util, json, tempfile, threading, unittest, urllib.request, urllib.error
from pathlib import Path
from http.server import ThreadingHTTPServer
spec=importlib.util.spec_from_file_location('storage',Path(__file__).parents[1]/'experiments/distributed-rpc/grok_storage.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class StorageTests(unittest.TestCase):
    def test_partition_covers_exact_checkpoint(self):
        self.assertEqual(sum(m.expected_size(i) for i in range(15)),65270868992)
        self.assertTrue(all(m.expected_size(i)<=4400000000 for i in range(15)))
        for i in [-1,15]:
            with self.assertRaises(ValueError):m.expected_size(i)
    def test_authenticated_checksum_upload_and_immutable_readback(self):
        with tempfile.TemporaryDirectory() as tmp:
            original=(m.CHUNK,m.TOTAL,m.INDEX,m.ROOT,m.KEY)
            m.CHUNK=m.TOTAL=32;m.INDEX=0;m.ROOT=Path(tmp);m.KEY='test-secret-'+'a'*32
            server=ThreadingHTTPServer(('127.0.0.1',0),m.Handler);thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
            url='http://127.0.0.1:'+str(server.server_port)
            def req(route,data=None,digest=None,auth=True):
                headers={'Authorization':'Bearer '+m.KEY} if auth else {}
                if digest:headers['X-Content-SHA256']=digest
                return urllib.request.urlopen(urllib.request.Request(url+route,data=data,headers=headers))
            body=b'a'*32;sha=hashlib.sha256(body).hexdigest()
            try:
                with self.assertRaises(urllib.error.HTTPError) as e:req('/chunk',auth=False)
                self.assertEqual(e.exception.code,401)
                with self.assertRaises(urllib.error.HTTPError):req('/upload',body,'0'*64)
                self.assertFalse((m.ROOT/'weights.partial').exists());self.assertFalse((m.ROOT/'weights.chunk').exists())
                with req('/upload',body,sha) as response:self.assertEqual(response.status,201)
                with req('/chunk') as response:
                    self.assertEqual(response.read(),body);self.assertEqual(response.headers['X-Content-SHA256'],sha)
                with self.assertRaises(urllib.error.HTTPError) as e:req('/upload',body,sha)
                self.assertEqual(e.exception.code,409)
                with req('/status') as response:self.assertEqual(json.load(response)['stored']['bytes'],32)
            finally:
                server.shutdown();server.server_close();thread.join()
                m.CHUNK,m.TOTAL,m.INDEX,m.ROOT,m.KEY=original
if __name__=='__main__':unittest.main()
