"""Bounded lexical retrieval planning; instructions are not search terms."""
import re

STOP = set('a an the is are was were what who when where why how do does did can could would should tell me about please explain in on at to of and or for with this that it its which answer answers sentence sentences short cite citation citations relevant article articles wikipedia url source sources two three using only from give describe briefly'.split())


def topic(query):
    return re.split(r'(?i)\b(?:answer in|respond in|cite (?:a|an|the|your|sources)|give (?:a|the) (?:citation|url))\b', query, maxsplit=1)[0].strip()


def terms(query):
    return list(dict.fromkeys(t.lower() for t in re.findall(r'[^\W_]+', topic(query), re.UNICODE) if t.lower() not in STOP))[:12]


def title_candidates(query):
    q = topic(query)
    candidates = []
    if ':' in q and len(q.split(':', 1)[0].split()) <= 8:
        candidates.append(q.split(':', 1)[0])
    candidates += re.findall(r'["“]([^"”]{2,120})["”]', q)
    candidates += re.findall(r'\b[A-Z][\w-]*(?:\s+(?:[A-Z][\w-]*|v\.|of|the|\d+)){1,7}', q)
    words = q.split()
    while words and words[0].lower().strip('?,:') in STOP:
        words.pop(0)
    for n in range(min(7, len(words)), 0, -1):
        candidates.append(' '.join(words[:n]).strip(' ?.,:;'))
    out = []
    for name in candidates:
        parts = name.strip(' ?.,:;').split()
        while parts and parts[0].lower() in STOP:
            parts.pop(0)
        name = ' '.join(parts)
        if name and name.lower() not in STOP:
            for variant in (name, name[:1].upper() + name[1:]):
                if variant not in out:
                    out.append(variant)
    return out[:20]
