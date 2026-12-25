#!/usr/bin/env python3
"""Builds the movies file for Jono Dash from the list and two pulls. How to pull, and every shape: docs/movies.md.
The output is personal: never commit it.
  python3 tools/movies_build.py LIST.json WORKDIR OUT.json YYYY-MM-DD
LIST.json is a MovieList, or a movies file made before. WORKDIR has jw.json and lib.json (by row number, in the order of
the list's movies) and posters.json (JustWatch id -> "number/slug")."""
import json, re, sys, unicodedata
src, wd, out, asof = sys.argv[1:5]
L = json.load(open(src)); L = L.get('list', L)
def load(n):
    try: return json.load(open(f'{wd}/{n}.json'))
    except FileNotFoundError: return {}
jw, lb, pos = load('jw'), load('lib'), load('posters')
def nn(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower().replace('&', 'and').replace("'", '')
    return re.sub(r'^(the|a|an) ', '', re.sub(r'[^a-z0-9]+', ' ', s).strip())
SKIP = re.compile(r'season|series|complete|collection|volume|making of|trilogy', re.I)
facts, odd = {}, []
for i, m in enumerate(L['movies'].values()):
    k, c, names = str(i), {}, {nn(m['t'])} | {nn(a) for a in m.get('aka', [])}
    if k in jw:
        t, y, rt, g, im, tm, dr, cast, sv, rent, rent_at, path, jid = jw[k]
        names.add(nn(t))
        c = dict(rt=rt, g=[x for x in g.split(',') if x], im=im and round(im, 1), tm=tm, dir=dr, cast=cast, sv=sv, rent=rent, jw=path, p=pos.get(jid))
    lib = []
    for bid, t, sub, f, pub, key, hold, av, tot, held in lb.get(k, []):
        if not hold or not tot or (SKIP.search(t + ' ' + sub) and not m.get('tv')): continue
        if not ({nn(t), nn(t + ' ' + sub)} & names): continue
        # the disc can't be older than the movie, and remakes share titles: the record's key names the director
        if pub[:4].isdigit() and int(pub[:4]) < (m.get('y') or 0) - 1: continue
        d = [nn(x).split()[-1] for x in (c.get('dir') or '').split(', ') if nn(x)]
        if d and not any(x in nn(key) for x in d) and bid not in m.get('libok', []):
            odd.append(f"{m['t']} {m.get('y')} ({c.get('dir')}) ? {t} {pub} [{key}] {bid}")
            continue
        lib.append(dict(id=bid, f={'BLURAY': 'Blu-ray'}.get(f, f), av=av, tot=tot, held=held))
    lib.sort(key=lambda x: (-(x['av'] > 0), x['f'] != 'DVD', -x['tot']))
    if lib: c['lib'] = lib[:6]
    c = {a: b for a, b in c.items() if b not in (None, '', [], {})}
    if c: facts[m['k']] = c
json.dump(dict(kind='jono-movies', list=L, facts=dict(asof=asof, m=facts)), open(out, 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(L['movies']), 'movies,', len(facts), 'with facts,', sum('lib' in c for c in facts.values()), 'at the library,', sum('p' in c for c in facts.values()), 'posters')
if '-v' in sys.argv: print('Skipped, director differs (check):', *odd, sep='\n  ')
