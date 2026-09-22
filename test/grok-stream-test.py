import io,json,sys,threading,time,unittest,urllib.request
from pathlib import Path
from unittest.mock import Mock,patch
from http.server import ThreadingHTTPServer,BaseHTTPRequestHandler
sys.path.insert(0,str(Path(__file__).parents[1]/'experiments/distributed-rpc'))
import grok_backend as backend

class StreamTests(unittest.TestCase):
    def test_heartbeats_before_delayed_native_headers_and_natural_stop(self):
        class Native(BaseHTTPRequestHandler):
            def log_message(self,*args):pass
            def do_POST(self):
                time.sleep(.18)
                self.send_response(200);self.end_headers()
                self.wfile.write(b'data: {"content":"Hello","stop":false}\n\ndata: {"content":"","stop":true,"tokens_predicted":1}\n\n')
        native=ThreadingHTTPServer(('127.0.0.1',0),Native)
        adapter=ThreadingHTTPServer(('127.0.0.1',0),backend.Handler)
        threads=[threading.Thread(target=s.serve_forever,daemon=True) for s in (native,adapter)]
        for t in threads:t.start()
        real_open=urllib.request.urlopen
        def redirect(request,**kwargs):
            if request.full_url=='http://127.0.0.1:8084/completion':
                request=urllib.request.Request('http://127.0.0.1:'+str(native.server_port),data=request.data,headers=dict(request.headers))
            return real_open(request,**kwargs)
        process=Mock();process.poll.return_value=None
        try:
            with patch.object(backend,'KEY','test-key'),patch.object(backend,'state',{'status':'ready'}),patch.object(backend,'process',process),patch.object(backend,'HEARTBEAT_SECONDS',.025),patch.object(backend.service,'request',return_value={'tokens':[1]}),patch.object(backend.urllib.request,'urlopen',side_effect=redirect),patch.object(backend.service,'terminate') as terminate:
                body={'model':'grok-1','stream':True,'messages':[{'role':'user','content':'Hello'}]}
                start=time.monotonic()
                with real_open(urllib.request.Request('http://127.0.0.1:'+str(adapter.server_port)+'/api/chat',data=json.dumps(body).encode(),headers={'Authorization':'Bearer test-key'})) as response:
                    first=json.loads(response.readline());first_time=time.monotonic()-start
                    events=[first]+[json.loads(line) for line in response if line.strip()]
                self.assertLess(first_time,.15)
                self.assertEqual(first['status'],'processing')
                self.assertGreaterEqual(sum('status' in e for e in events),3)
                self.assertEqual(events[-1]['done_reason'],'stop')
                self.assertEqual(''.join(e.get('message',{}).get('content','') for e in events),'Hello')
                terminate.assert_not_called()
                self.assertTrue(backend.chat.acquire(False));backend.chat.release()
        finally:
            for s in (native,adapter):s.shutdown();s.server_close()
            for t in threads:t.join()

    def guard(self):
        handler=Mock();handler.wfile=io.BytesIO()
        process=Mock()
        return backend.GenerationGuard(handler,process,True),handler,process

    def test_deadline_terminates_only_owned_process(self):
        with patch.object(backend,'GENERATION_SECONDS',.04),patch.object(backend.service,'terminate') as terminate,patch.object(backend,'state',{}):
            guard,handler,process=self.guard();guard.start()
            self.assertTrue(guard.cancelled.wait(1));guard.close()
            terminate.assert_called_once_with(process)
            self.assertIn('time limit',guard.error)

    def test_disconnect_cancels_and_does_not_leave_heartbeat_thread(self):
        with patch.object(backend,'HEARTBEAT_SECONDS',.02),patch.object(backend.service,'terminate') as terminate,patch.object(backend,'state',{}):
            guard,handler,process=self.guard();guard.start()
            handler.wfile=Mock();handler.wfile.write.side_effect=BrokenPipeError()
            self.assertTrue(guard.cancelled.wait(1));guard.close()
            terminate.assert_called_once_with(process)
            self.assertFalse(guard.pulse.is_alive())

    def test_completed_request_cannot_be_killed_by_late_deadline(self):
        with patch.object(backend.service,'terminate') as terminate:
            guard,handler,process=self.guard();guard.start()
            guard.emit({'done':True});guard.cancel('late timeout');guard.close()
            terminate.assert_not_called()

    def test_output_limit_is_not_a_natural_stop(self):
        event=backend.completion_event({'stop':True,'tokens_predicted':128},128)
        self.assertEqual(event['done_reason'],'length')
        event=backend.completion_event({'stop':True,'tokens_predicted':1,'stopped_limit':True},128)
        self.assertEqual(event['done_reason'],'length')

if __name__=='__main__':unittest.main()

