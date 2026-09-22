import hashlib, importlib.util, tempfile, threading, unittest
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
spec=importlib.util.spec_from_file_location('archive',Path(__file__).parents[1]/'experiments/distributed-rpc/grok_archive.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class ArchiveTests(unittest.TestCase):
    def test_cross_file_spans_and_bounds(self):
        files=[{'path':'part/a','size':5},{'path':'part/b','size':7}]
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);(root/'a').write_bytes(b'12345');(root/'b').write_bytes(b'abcdefg')
            self.assertEqual(b''.join(m.blocks(root,files,3,7)),b'45abcde')
            self.assertEqual(b''.join(m.blocks(root,files,0,12)),b'12345abcdefg')
            with self.assertRaises(ValueError):list(m.spans(files,10,3))
            with self.assertRaises(ValueError):list(m.spans(files,-1,1))
    def test_remote_slices_reassemble_publisher_hashes(self):
        data=b'12345abcdefg';chunks=[data[:4],data[4:8],data[8:]]
        class Handler(BaseHTTPRequestHandler):
            def log_message(self,*args):pass
            def do_GET(self):
                block=chunks[int(self.path.split('/')[1])]
                self.send_response(200);self.send_header('Content-Length',str(len(block)));self.end_headers();self.wfile.write(block)
        server=ThreadingHTTPServer(('127.0.0.1',0),Handler);thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        files=[{'path':'a','size':5,'sha256':hashlib.sha256(data[:5]).hexdigest()},{'path':'b','size':7,'sha256':hashlib.sha256(data[5:]).hexdigest()}]
        nodes=[{'url':f'http://127.0.0.1:{server.server_port}/{i}','bytes':len(block),'index':i,'sha256':hashlib.sha256(block).hexdigest()} for i,block in enumerate(chunks)]
        try:
            self.assertEqual(m.verify(files,nodes,'test',lambda _:None),['a','b'])
            with tempfile.TemporaryDirectory() as directory:
                self.assertEqual(m.verify(files,nodes,'test',lambda _:None,restore_root=directory),['a','b'])
                self.assertEqual((Path(directory)/'a').read_bytes(),data[:5])
                self.assertEqual((Path(directory)/'b').read_bytes(),data[5:])
            chunks[1]=b'xxxx'
            with self.assertRaisesRegex(ValueError,'checksum'):m.verify(files,nodes,'test',lambda _:None)
        finally:server.shutdown();server.server_close();thread.join()
if __name__=='__main__':unittest.main()
