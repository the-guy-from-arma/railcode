"""Bounded offline reference index. No network access in this process."""
import sys,json,sqlite3,re,gzip,bz2,os
from html.parser import HTMLParser
from pathlib import Path
from query import terms, title_candidates
args=json.loads(sys.stdin.read(8000))
try:
 import resource
 # ZIM maps archive/index files. Virtual address space is not resident RAM;
 # resident usage is constrained separately by the container memory limit.
 # Leave room for the full English archive plus its mapped search index.
 memory=(96*1024**3 if args.get('op','').startswith('zim-') else 768*1024**2)
 resource.setrlimit(resource.RLIMIT_AS,(memory,memory))
except ImportError: pass

def plain(s):
 s=re.sub(r'<[^>]+>',' ',s)
 s=re.sub(r'\[\[([^]|]+)\|([^]]+)\]\]',r'\2',s)
 s=re.sub(r'\[\[([^]]+)\]\]',r'\1',s)
 return re.sub(r'\s+',' ',s).strip()


class ArticleHTML(HTMLParser):
 def __init__(self):super().__init__(convert_charrefs=True);self.parts=[];self.hidden=0
 def handle_starttag(self,tag,attrs):
  if tag in ('script','style'):self.hidden+=1
  elif tag in ('p','div','h1','h2','h3','li','br'):self.parts.append(' ')
 def handle_endtag(self,tag):
  if tag in ('script','style'):self.hidden=max(0,self.hidden-1)
 def handle_data(self,data):
  if not self.hidden:self.parts.append(data)

def excerpt(markup,query):
 parser=ArticleHTML();parser.feed(markup);text=re.sub(r'\s+',' ',''.join(parser.parts)).strip()
 words=terms(query);best=0;score=-1
 for offset in range(0,len(text),1000):
  window=set(re.findall(r'[^\W_]+',text[offset:offset+1800].lower(),re.UNICODE));value=sum(w in window for w in words)
  if value>score:score=value;best=offset
 # Retain the article's introductory definition as well as the matching
 # passage. Keyword-heavy later sections can otherwise erase essential context.
 return text[:900]+' … '+text[best:best+897] if best>=900 else text[:1800]

def run(a):
 if a['op']=='zim-check':
  from libzim.reader import Archive
  z=Archive(a['path'])
  if not z.has_fulltext_index: raise ValueError('ZIM needs a full-text search index')
  return {'articles':z.article_count}
 if a['op']=='zim-search':
  from libzim.reader import Archive
  from libzim.search import Searcher,Query
  z=Archive(a['path']);out=[]
  keywords=terms(a['query'])
  if not keywords:return []
  paths=[]
  for title in title_candidates(a['query']):
   try:
    entry=z.get_entry_by_title(title)
    if entry.path not in paths:paths.append(entry.path)
   except KeyError:pass
   if len(paths)>=2:break
  for p in Searcher(z).search(Query().set_query(' OR '.join('"'+t+'"' for t in keywords[:6]))).getResults(0,4):
   if p not in paths:paths.append(p)
  for p in paths[:4]:
   e=z.get_entry_by_path(p);item=e.get_item()
   if item.size>1000000: continue
   out.append({'title':e.title,'text':excerpt(bytes(item.content).decode('utf8','replace'),a['query']),'path':p})
  return out
 if a['op']=='search':
  if not Path(a['path']).exists(): return []
  c=sqlite3.connect('file:'+Path(a['path']).as_posix()+'?mode=ro',uri=True)
  keywords=terms(a['query'])
  if not keywords:return []
  query=' OR '.join('"'+t+'"' for t in keywords)
  return [{'title':r[0],'text':r[1],'path':r[2]} for r in c.execute("SELECT title,snippet(pages,1,'','', ' … ',64),url FROM pages WHERE pages MATCH ? ORDER BY bm25(pages,8.0,1.0,0.0) LIMIT 4",(query,))]
 if a['op']=='import':
  from defusedxml.ElementTree import iterparse
  c=sqlite3.connect(a['out']);c.execute('PRAGMA journal_mode=OFF');c.execute('PRAGMA max_page_count='+str(a['maxBytes']//4096));c.execute('CREATE VIRTUAL TABLE pages USING fts5(title,text,url UNINDEXED)')
  n=0;op=gzip.open if a['path'].endswith('.gz') else bz2.open if a['path'].endswith('.bz2') else open
  with op(a['path'],'rb') as stream:
   for _,page in iterparse(stream,events=('end',),forbid_dtd=True,forbid_entities=True,forbid_external=True):
    if page.tag.rsplit('}',1)[-1]!='page':continue
    ns=page.tag[:-4];title=page.findtext(ns+'title') or '';namespace=page.findtext(ns+'ns')
    if namespace=='0':
     text=page.findtext(ns+'revision/'+ns+'text') or ''
     if len(text)<=250000 and not text.lstrip().upper().startswith('#REDIRECT'):
      from urllib.parse import quote
      clean=plain(text)
      categories=', '.join(re.findall(r'\[\[Category:([^]|]+)',text,re.I))[:500]
      for offset in range(0,len(clean),1000):
       c.execute('INSERT INTO pages VALUES(?,?,?)',(title,('Categories: '+categories+'\n' if categories else '')+clean[offset:offset+1400],a['articleBase']+quote(title.replace(' ','_'),safe='')))
      n+=1
    page.clear()
    if n and n%1000==0:c.commit()
    if n>=500000:raise ValueError('Archive exceeds 500,000-article import limit; use a smaller collection')
  if not n:raise ValueError('No main-namespace articles found')
  c.commit();c.close();return {'articles':n}
 raise ValueError('Unknown operation')
try: print(json.dumps(run(args),ensure_ascii=False))
except Exception as e:
 print(json.dumps({'error':str(e)[:300]}));sys.exit(1)

