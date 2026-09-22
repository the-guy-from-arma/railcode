import importlib.util,socket,threading,time,unittest
from pathlib import Path
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('rpc',Path(__file__).parents[1]/'experiments/distributed-rpc/service.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class IdleBridgeTests(unittest.TestCase):
    def test_idle_connection_survives_and_still_relays(self):
        listener=socket.socket();listener.bind(('127.0.0.1',0));listener.listen()
        def echo():
            connection,_=listener.accept()
            with connection:
                while data:=connection.recv(1024):connection.sendall(data)
        echo_thread=threading.Thread(target=echo,daemon=True);echo_thread.start()
        client,bridge=socket.socketpair();client.settimeout(3)
        real_select=m.select.select
        def short_wait(read,write,error,timeout):return real_select(read,write,error,0.02)
        relay_thread=threading.Thread(target=m.relay,args=(bridge,listener.getsockname()),daemon=True)
        try:
            with patch.object(m.select,'select',side_effect=short_wait):
                relay_thread.start();time.sleep(0.15)
                client.sendall(b'after idle');self.assertEqual(client.recv(1024),b'after idle')
                client.close();relay_thread.join(2)
                self.assertFalse(relay_thread.is_alive())
        finally:client.close();bridge.close();listener.close();echo_thread.join(2)
if __name__=='__main__':unittest.main()
