import sys,json,threading,unittest,urllib.request,urllib.error
from pathlib import Path
from unittest.mock import patch
from http.server import ThreadingHTTPServer
sys.path.insert(0,str(Path(__file__).parents[1]/'experiments/distributed-rpc'))
import grok_backend as backend
class BackendTests(unittest.TestCase):
    def test_request_validation(self):
        self.assertIn('User: Hello',backend.prompt_from([{'role':'user','content':'Hello'}]))
        for messages in [[],[{'role':'tool','content':'x'}],[{'role':'user','content':'x','images':['x']}]]:
            with self.assertRaises(ValueError):backend.prompt_from(messages)
    def test_auth_inventory_and_cold_chat_do_not_bypass_warmup(self):
        backend.KEY='test-only-'+'a'*32;backend.state={'status':'idle'}
        server=ThreadingHTTPServer(('127.0.0.1',0),backend.Handler);thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        url='http://127.0.0.1:'+str(server.server_port)
        def request(path,body=None,auth=True):
            return urllib.request.urlopen(urllib.request.Request(url+path,data=json.dumps(body).encode() if body else None,headers={'Authorization':'Bearer '+backend.KEY} if auth else {}))
        try:
            with self.assertRaises(urllib.error.HTTPError) as e:request('/api/tags',auth=False)
            self.assertEqual(e.exception.code,401)
            with patch.object(backend,'model_file',return_value=Path('/fixture')):
                with request('/api/tags') as response:self.assertEqual(json.load(response)['models'][0]['name'],'grok-1')
                with request('/api/models') as response:self.assertEqual(json.load(response)['models'][0]['name'],'grok-1')
            with patch.object(backend,'begin_load') as load:
                with self.assertRaises(urllib.error.HTTPError) as e:request('/api/chat',{'model':'grok-1','messages':[{'role':'user','content':'Hello'}]})
                self.assertEqual(e.exception.code,503);load.assert_called_once()
                with self.assertRaises(urllib.error.HTTPError) as e:request('/api/chat',{'model':'other','messages':[]})
                self.assertEqual(e.exception.code,400)
        finally:server.shutdown();server.server_close();thread.join()
if __name__=='__main__':unittest.main()
