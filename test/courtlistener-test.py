import bz2, io, json, sys, tempfile, unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'knowledge'))
from courtlistener.store import Store, Full
from courtlistener.service import Coordinator, iter_records

class CourtTests(unittest.TestCase):
    def test_real_index_persistence_idempotence_and_originals(self):
        with tempfile.TemporaryDirectory() as d:
            store=Store(d,100_000_000)
            row={'id':'123','cluster_id':'77','plain_text':'Habeas corpus protects liberty. '+('other words '*900)+' Sixth Amendment counsel.','html':'<p>Original</p>'}
            store.ingest('batch','opinions',[row])
            self.assertTrue(store.ingest('batch','opinions',[row])['duplicate'])
            self.assertEqual(store.status()['counts']['opinions'],1)
            self.assertEqual(Store(d).lookup('opinions',['123']),[row])
            self.assertTrue(store.search('Sixth Amendment'))
            with self.assertRaises(ValueError):store.ingest('batch','opinions',[{'id':'different'}])
            with self.assertRaises(ValueError):store.ingest('next','opinions',[row|{'html':'changed'}])
            self.assertEqual(store.status()['counts']['opinions'],1)

    def test_capacity_rejects_without_committing(self):
        with tempfile.TemporaryDirectory() as d:
            store=Store(d,1000)
            with self.assertRaises(Full):store.ingest('b','opinions',[{'id':'1','plain_text':'test'}])
            self.assertEqual(store.lookup('opinions',['1']),[])

    def test_stream_postgres_csv_quotes_and_multiline(self):
        text='"id","plain_text"\n"1","A \\"quoted\\" ruling\nsecond line"\n'
        rows=list(iter_records(io.BytesIO(bz2.compress(text.encode()))))
        self.assertEqual(rows,[{'id':'1','plain_text':'A "quoted" ruling\nsecond line'}])

    def test_registry_credentials_isolated_and_restart(self):
        with tempfile.TemporaryDirectory() as d:
            c=Coordinator(d)
            node={'id':'shard-1','url':'https://example.up.railway.app','key':'x'*40}
            c.register(node);c.register(node)
            self.assertEqual(len(c.status()['nodes']),1)
            self.assertNotIn('x'*40,json.dumps(c.status()))
            with self.assertRaises(ValueError):c.register(node|{'id':'bad','url':'http://localhost'})
            c.state['status']='running';c.save()
            self.assertEqual(Coordinator(d).status()['status'],'interrupted')

if __name__=='__main__': unittest.main()
