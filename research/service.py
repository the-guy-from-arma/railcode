"""Authenticated, bounded research adapter. Downloads execute on Railway only."""
import concurrent.futures
import datetime
import hmac
import http.client
import ipaddress
import json
import os
import socket
import ssl
import threading
import time
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAX_BYTES = 2_000_000
SLOTS = threading.BoundedSemaphore(4)

def public_target(url):
    p = urllib.parse.urlsplit(url)
    if p.scheme != 'https' or not p.hostname or p.username or p.password or p.port not in (None, 443):
        raise ValueError('Only public HTTPS sources are allowed')
    addresses = list(dict.fromkeys(a[4][0] for a in socket.getaddrinfo(p.hostname, 443, type=socket.SOCK_STREAM)))
    if not addresses or any(not ipaddress.ip_address(a).is_global for a in addresses):
        raise ValueError('Non-public destination blocked')
    return p, addresses[0]

class PinnedHTTPS(http.client.HTTPSConnection):
    def __init__(self, hostname, address):
        super().__init__(hostname, timeout=6, context=ssl.create_default_context())
        self.address = address
    def connect(self):
        self.sock = self._context.wrap_socket(socket.create_connection((self.address, 443), self.timeout), server_hostname=self.host)

def fetch_public(url):
    deadline=time.monotonic()+12
    for _ in range(4):
        if time.monotonic()>deadline: raise ValueError('Source deadline exceeded')
        p, address = public_target(url)
        conn = PinnedHTTPS(p.hostname, address)
        try:
            conn.request('GET', urllib.parse.urlunsplit(('', '', p.path or '/', p.query, '')), headers={'User-Agent':'ThunderLinkResearch/0.1', 'Accept':'text/html,text/plain', 'Accept-Encoding':'identity'})
            r = conn.getresponse()
            if r.status in (301,302,303,307,308):
                url = urllib.parse.urljoin(url, r.getheader('Location') or '')
                continue
            if r.status != 200 or not any(t in (r.getheader('Content-Type') or '') for t in ('text/html','text/plain','application/xhtml')):
                raise ValueError('Source cannot be read')
            chunks=[]; size=0
            while True:
                if time.monotonic()>deadline: raise ValueError('Source deadline exceeded')
                chunk=r.read1(min(65536,MAX_BYTES+1-size))
                if not chunk:break
                size+=len(chunk)
                if size>MAX_BYTES:raise ValueError('Source exceeds size limit')
                chunks.append(chunk)
            return url, b''.join(chunks)
        finally:
            conn.close()
    raise ValueError('Too many redirects')

def excerpt(hit):
    import trafilatura
    url, body = fetch_public(hit['url'])
    data = trafilatura.extract(body, output_format='json', with_metadata=True, include_comments=False)
    if not data: raise ValueError('No readable article')
    item = json.loads(data)
    text = (item.get('text') or '').strip()
    if len(text)<100: raise ValueError('Insufficient source text')
    return {'title':str(item.get('title') or hit.get('title') or url)[:200], 'url':url, 'text':text[:4000], 'source':'Live web', 'snapshotDate':datetime.datetime.now(datetime.timezone.utc).isoformat(), 'publishedDate':item.get('date'), 'retrievalType':'live'}

def search(query, language='auto'):
    if not isinstance(query,str) or not 1<=len(query.strip())<=800: raise ValueError('Query must be 1–800 characters')
    base = os.environ['SEARCH_URL'].rstrip('/')
    url = base+'/search?'+urllib.parse.urlencode({'q':query, 'format':'json', 'language':language, 'safesearch':1})
    # This endpoint is fixed deployment configuration, never user-controlled.
    with urllib.request.urlopen(url, timeout=10) as r:
        body = r.read(MAX_BYTES+1)
    if len(body)>MAX_BYTES: raise ValueError('Search result too large')
    hits = json.loads(body).get('results',[])[:5]
    results=[]
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        futures=[pool.submit(excerpt,h) for h in hits]
        for f in futures:
            try: results.append(f.result())
            except Exception: pass
    ranked=False
    if results and os.environ.get('RANK_URL') and os.environ.get('RANK_KEY'):
        try:
            request=urllib.request.Request(os.environ['RANK_URL'].rstrip('/')+'/rank',data=json.dumps({'query':query,'texts':[x['text'] for x in results]}).encode(),headers={'Content-Type':'application/json','Authorization':'Bearer '+os.environ['RANK_KEY']})
            with urllib.request.urlopen(request,timeout=8) as response: scores=json.load(response)['scores']
            if len(scores)==len(results):
                results=[x for _,x in sorted(zip(scores,results),key=lambda pair:pair[0],reverse=True)];ranked=True
        except Exception: pass
    return {'results':results[:5], 'partial':len(results)<len(hits), 'unavailable':[], 'sourceCount':len(results), 'retrievalType':'live', 'semanticRanking':ranked}

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args): pass  # Do not log user search queries or credentials.
    def send(self, code, data):
        body=json.dumps(data).encode(); self.send_response(code); self.send_header('Content-Type','application/json'); self.send_header('Cache-Control','no-store'); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        p=urllib.parse.urlsplit(self.path)
        if p.path=='/health': return self.send(200,{'ok':True})
        key=os.environ.get('ACCESS_KEY','')
        if len(key)<32 or not hmac.compare_digest(self.headers.get('Authorization',''),'Bearer '+key): return self.send(401,{'error':'Unauthorized'})
        if p.path=='/sources': return self.send(200,{'sources':[{'title':'Live web research','kind':'live','state':'ready'}], 'storage':{'used':0,'budget':0,'free':0,'busy':False}})
        if p.path!='/search': return self.send(404,{'error':'Not found'})
        if not SLOTS.acquire(blocking=False): return self.send(429,{'error':'Research is busy'})
        try:
            q=urllib.parse.parse_qs(p.query); self.send(200,search(q.get('q',[''])[0],q.get('language',['auto'])[0]))
        except Exception: self.send(502,{'error':'Live sources are unavailable; no verification claimed'})
        finally: SLOTS.release()

if __name__=='__main__': ThreadingHTTPServer(('0.0.0.0',int(os.environ.get('PORT','8080'))),Handler).serve_forever()
