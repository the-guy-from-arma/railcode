"""Rebuild a verified ZIM into independent, text-only searchable collections.

Run on a staging machine with room for the input and all outputs. Never split
raw bytes across services: every output has its own complete search index.
Uses the pinned libzim 3.7.0 entry iterator; no downloaded code is executed.
"""
import argparse
import hashlib
import html
import json
from contextlib import ExitStack
from html.parser import HTMLParser
from pathlib import Path

from libzim.reader import Archive
from libzim.writer import Creator, Item, StringProvider, Hint


class ArticleText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []
        self.ignored = 0

    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style'):
            self.ignored += 1
        elif tag in ('p', 'div', 'br', 'li', 'h1', 'h2', 'h3', 'tr'):
            self.parts.append('\n')

    def handle_endtag(self, tag):
        if tag in ('script', 'style'):
            self.ignored = max(0, self.ignored - 1)

    def handle_data(self, text):
        if not self.ignored:
            self.parts.append(text)


class ReferenceItem(Item):
    def __init__(self, title, article_path, text):
        super().__init__()
        self.title, self.article_path = title, article_path
        self.body = ('<!doctype html><html><head><meta charset="utf-8"><title>'
                     + html.escape(title) + '</title></head><body><h1>'
                     + html.escape(title) + '</h1><p>'
                     + html.escape(text).replace('\n', '</p><p>') + '</p></body></html>')

    def get_path(self): return self.article_path
    def get_title(self): return self.title
    def get_mimetype(self): return 'text/html'
    def get_contentprovider(self): return StringProvider(self.body)
    def get_hints(self): return {Hint.FRONT_ARTICLE: True}


def sha256(file):
    with open(file, 'rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def shard(source, output, expected, count=2, max_bytes=7_000_000_000):
    source, output = Path(source), Path(output)
    if sha256(source) != expected:
        raise ValueError('Source checksum mismatch')
    if output.exists():
        raise ValueError('Choose a new output directory; existing collections are never overwritten')
    archive = Archive(source)
    if not archive.has_new_namespace_scheme:
        raise ValueError('Only modern ZIM namespaces are supported')
    output.mkdir(parents=True)
    stats = {'source': source.name, 'sourceSha256': expected,
             'status': 'building', 'articles': 0, 'redirectsExcluded': 0,
             'assetsExcluded': 0, 'collections': []}
    files = [output / ('wikipedia-part-%d.zim' % (i + 1)) for i in range(count)]
    totals = [0] * count
    try:
        with ExitStack() as stack:
            writers = [stack.enter_context(Creator(file).config_indexing(True, 'eng').config_nbworkers(1)) for file in files]
            for writer in writers:
                for name in ('Title', 'Creator', 'Date', 'Language', 'License', 'Source'):
                    if name in archive.metadata_keys:
                        writer.add_metadata(name, archive.get_metadata(name).decode('utf-8', 'replace'))
                writer.add_metadata('Description', 'Text reference collection rebuilt from '+source.name)
                writer.add_metadata('OriginalChecksum', expected)
            for number in range(archive.all_entry_count):
                entry = archive._get_entry_by_id(number)
                if entry.is_redirect:
                    stats['redirectsExcluded'] += 1
                    continue
                item = entry.get_item()
                if item.mimetype.split(';')[0] != 'text/html':
                    stats['assetsExcluded'] += 1
                    continue
                # An oversized input page fails visibly, never silently drops content.
                if item.size > 10_000_000:
                    raise ValueError('Article exceeds 10 MB parser bound: '+entry.title)
                parser = ArticleText()
                parser.feed(bytes(item.content).decode('utf-8', 'replace'))
                text = '\n'.join(' '.join(line.split()) for line in ''.join(parser.parts).splitlines() if line.strip())
                bucket = int.from_bytes(hashlib.sha256(entry.path.encode()).digest()[:8], 'big') % count
                writers[bucket].add_item(ReferenceItem(entry.title, entry.path, text))
                totals[bucket] += 1
                stats['articles'] += 1
                if stats['articles'] % 10000 == 0:
                    print(json.dumps({'articles': stats['articles'], 'byCollection': totals}), flush=True)
                    if any(f.exists() and f.stat().st_size > max_bytes for f in files):
                        raise ValueError('Collection exceeds storage budget; rebuild with more collections')
        for i, file in enumerate(files):
            rebuilt = Archive(file)
            if not rebuilt.has_fulltext_index or rebuilt.article_count != totals[i]:
                raise ValueError('Output article count or search-index verification failed')
            if file.stat().st_size > max_bytes:
                raise ValueError('Final collection exceeds storage budget; not ready for deployment')
            stats['collections'].append({'file': file.name, 'bytes': file.stat().st_size,
                                         'articles': totals[i], 'sha256': sha256(file)})
        stats['status'] = 'ready'
        return stats
    except Exception as error:
        stats['status'], stats['error'] = 'failed', str(error)
        raise
    finally:
        (output / 'manifest.json').write_text(json.dumps(stats, indent=2), encoding='utf-8')


if __name__ == '__main__':
    args = argparse.ArgumentParser()
    args.add_argument('source')
    args.add_argument('output')
    args.add_argument('--sha256', required=True)
    args.add_argument('--count', type=int, choices=range(2, 11), default=2)
    args.add_argument('--max-bytes', type=int, default=7_000_000_000)
    options = args.parse_args()
    print(json.dumps(shard(options.source, options.output, options.sha256, options.count, options.max_bytes)))
