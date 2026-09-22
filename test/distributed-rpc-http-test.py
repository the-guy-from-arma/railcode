# Local HTTP authorization regression coverage for the isolated control plane.
import importlib.util,json,threading,unittest,urllib.request,urllib.error
from pathlib import Path
from http.server import ThreadingHTTPServer
spec=importlib.util.spec_from_file_location('rpc_service',Path(__file__).parents[1]/'experiments/distributed-rpc/service.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class HttpTests(unittest.TestCase):
 def test_control_routes_require_secret_and_worker_cannot_start_benchmark(self):
  m.KEY='fixture-only-'+'x'*32;m.ROLE='worker';m.state={'state':'ready','role':'worker'}
  server=ThreadingHTTPServer(('127.0.0.1',0),m.Handler);thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start();base='http://127.0.0.1:'+str(server.server_port)
  try:
   self.assertTrue(json.load(urllib.request.urlopen(base+'/health'))['ok'])
   for route in ['/status','/metrics']:
    with self.assertRaises(urllib.error.HTTPError) as error:urllib.request.urlopen(base+route)
    self.assertEqual(error.exception.code,401)
   request=urllib.request.Request(base+'/status',headers={'Authorization':'Bearer '+m.KEY});self.assertEqual(json.load(urllib.request.urlopen(request))['state'],'ready')
   request=urllib.request.Request(base+'/benchmark',method='POST',headers={'Authorization':'Bearer '+m.KEY})
   with self.assertRaises(urllib.error.HTTPError) as error:urllib.request.urlopen(request)
   self.assertEqual(error.exception.code,404)
  finally:server.shutdown();server.server_close();thread.join()
if __name__=='__main__':unittest.main()
