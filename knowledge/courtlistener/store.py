"""Size-bounded, idempotent CourtListener storage. Original rows are preserved."""
import hashlib, html, json, re, shutil, sqlite3, threading, time, zlib
from contextlib import contextmanager
from pathlib import Path

COLLECTIONS = ('courts', 'opinion-clusters', 'dockets', 'opinions', 'oral-arguments',
               'citation-map', 'parentheticals', 'fjc-integrated-database', 'citations')
TEXT_FIELDS = ('plain_text', 'html_with_citations', 'html_columbia', 'html_lawbox',
               'html_anon_2020', 'html', 'html_with_citations', 'text', 'case_name',
               'case_name_full', 'docket_number', 'citation', 'name', 'short_name')

class Full(Exception):
    pass

def record_key(row):
    return str(row.get('id') or hashlib.sha256(json.dumps(row, sort_keys=True).encode()).hexdigest())

def searchable(row):
    # Prefer one full opinion representation, preserving every original field in the blob.
    text = next((row.get(k) for k in TEXT_FIELDS if row.get(k)), '')
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]*>', ' ', str(text)))).strip()

class Store:
    def __init__(self, directory, budget=3_800_000_000):
        self.directory = Path(directory)
        self.directory.mkdir(parents=True, exist_ok=True)
        self.path = self.directory / 'records.sqlite'
        self.budget = budget
        self.lock = threading.Lock()
        with self.connect() as db:
            db.executescript('''
                PRAGMA journal_mode=DELETE;
                CREATE TABLE IF NOT EXISTS records(collection TEXT, id TEXT, body BLOB,
                    PRIMARY KEY(collection,id));
                CREATE VIRTUAL TABLE IF NOT EXISTS passages USING fts5(collection UNINDEXED,
                    record_id UNINDEXED, text, tokenize='unicode61');
                CREATE TABLE IF NOT EXISTS batches(id TEXT PRIMARY KEY, digest TEXT, records INTEGER);
            ''')

    @contextmanager
    def connect(self):
        db = sqlite3.connect(self.path, timeout=20)
        db.execute('PRAGMA cache_size=-8192')
        db.execute('PRAGMA temp_store=MEMORY')
        try:
            with db:
                yield db
        finally:
            db.close()

    def status(self):
        with self.lock, self.connect() as db:
            counts = dict(db.execute('SELECT collection,count(*) FROM records GROUP BY collection'))
            used = self.path.stat().st_size
            return dict(used=used, budget=self.budget, free=shutil.disk_usage(self.directory).free,
                        counts=counts, busy=False)

    def ingest(self, batch, collection, rows):
        if collection not in COLLECTIONS or not isinstance(rows, list) or not 1 <= len(rows) <= 64:
            raise ValueError('Invalid batch')
        raw = json.dumps(rows, sort_keys=True, ensure_ascii=False).encode()
        if len(raw) > 32 * 1024**2 or any(not isinstance(r, dict) for r in rows):
            raise ValueError('Batch too large or malformed')
        digest = hashlib.sha256(collection.encode() + raw).hexdigest()
        with self.lock, self.connect() as db:
            prior = db.execute('SELECT digest FROM batches WHERE id=?', (batch,)).fetchone()
            if prior:
                if prior[0] != digest:
                    raise ValueError('Batch ID collision')
                return {'ok': True, 'duplicate': True}
            if shutil.disk_usage(self.directory).free < max(256*1024**2, len(raw)*5):
                raise Full('Volume safety reserve reached')
            if self.path.stat().st_size + len(raw)*4 + 16*1024**2 > self.budget:
                raise Full('Shard budget reached')
            for row in rows:
                key = record_key(row)
                existing = db.execute('SELECT body FROM records WHERE collection=? AND id=?', (collection,key)).fetchone()
                body = zlib.compress(json.dumps(row, ensure_ascii=False).encode(), 6)
                if existing:
                    if existing[0] != body:
                        raise ValueError('Conflicting record in immutable snapshot')
                    continue
                db.execute('INSERT INTO records VALUES(?,?,?)', (collection,key,body))
                if collection in ('opinions','opinion-clusters','dockets','parentheticals'):
                    text = searchable(row)
                    for start in range(0, len(text), 7000):
                        db.execute('INSERT INTO passages VALUES(?,?,?)', (collection,key,text[start:start+8000]))
            db.execute('INSERT INTO batches VALUES(?,?,?)', (batch,digest,len(rows)))
            allocated = db.execute('PRAGMA page_count').fetchone()[0] * db.execute('PRAGMA page_size').fetchone()[0]
            if allocated > self.budget:
                raise Full('Indexed batch exceeds shard budget')
        return {'ok': True, 'records': len(rows)}

    def lookup(self, collection, ids):
        if collection not in COLLECTIONS or len(ids) > 32:
            raise ValueError('Invalid lookup')
        with self.connect() as db:
            out = []
            for key in ids:
                row = db.execute('SELECT body FROM records WHERE collection=? AND id=?', (collection,str(key))).fetchone()
                if row:
                    out.append(json.loads(zlib.decompress(row[0])))
            return out

    def search(self, query):
        stop = set('a an the what is are how can i of in to for and with about'.split())
        words = [w for w in re.findall(r'[^\W_]+', query.lower()) if w not in stop][:12]
        if not words:
            return []
        expression = ' OR '.join('"'+w+'"' for w in words)
        with self.connect() as db:
            deadline = time.monotonic()+4
            db.set_progress_handler(lambda: int(time.monotonic()>deadline), 1000)
            rows = db.execute("SELECT collection,record_id,snippet(passages,2,'','', ' … ',50),bm25(passages) FROM passages WHERE passages MATCH ? ORDER BY bm25(passages) LIMIT 8", (expression,)).fetchall()
            return [dict(collection=c,id=i,text=t,score=s) for c,i,t,s in rows]
