"""Finds posters on TMDB for listed films that have none on Wikipedia, and writes them to one small file.

python3 log/posters.py OUT.json      (needs TMDB_KEY, TMDB's API Read Access Token or API key)

Run each morning by .github/workflows/posters.yml, which replaces the `posters` branch with the result. TMDB's terms
allow nothing of theirs to be kept for more than 6 months, so the file is made afresh each time and never goes in main.
"""
import collections, datetime as dt, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

UA = {'User-Agent': 'WhichScreen/1.0 (+https://whichscreen.github.io)'}
LISTINGS = 'https://clusterflick.com/datasets/'
PATH = re.compile(r'/[\w-]+\.(jpg|png)')


def stop(why):
    print('::error::' + why)  # shown on the run's page; never put the key in here
    sys.exit(1)


def get(url, headers={}, tries=4):
    for n in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={**UA, **headers}), timeout=30) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if n == tries - 1 or e.code not in (429, 500, 502, 503, 504):
                raise
            wait = e.headers.get('Retry-After') or ''
            time.sleep(min(int(wait), 30) if wait.isdigit() else 3 * (n + 1))
        except OSError:
            if n == tries - 1:
                raise
            time.sleep(2)


def listed(now):
    """TMDB ids of the films with a showing still to come."""
    venues = list(get(LISTINGS + 'index.json')['venues'])

    def one(v):
        try:
            rows = get(LISTINGS + 'venues/' + urllib.parse.quote(v) + '.json')
        except (OSError, ValueError):
            return None
        return {s['themoviedb']['id'] for s in rows if isinstance((s.get('themoviedb') or {}).get('id'), int)
                and any(p.get('time', 0) > now for p in s.get('performances') or [])}
    with ThreadPoolExecutor(8) as pool:
        found = list(pool.map(one, venues))
    if found.count(None) > len(found) / 4:
        stop('Too many venues could not be read')
    return set().union(*(f for f in found if f))


def on_wikipedia(ids):
    """The ids the page itself finds a poster for, by the same steps (see fetchArt in index.html)."""
    ids, names, have = sorted(ids), {}, set()
    try:
        for i in range(0, len(ids), 120):
            q = ('SELECT ?t ?n WHERE{VALUES ?t{%s} ?f wdt:P4947 ?t. ?a schema:about ?f; schema:isPartOf '
                 '<https://en.wikipedia.org/>; schema:name ?n.}' % ' '.join(f'"{t}"' for t in ids[i:i + 120]))
            for b in get('https://query.wikidata.org/sparql?' + urllib.parse.urlencode({'format': 'json', 'query': q}))['results']['bindings']:
                names[b['n']['value']] = int(b['t']['value'])
            time.sleep(.5)
        titles = list(names)
        for i in range(0, len(titles), 50):
            for x in get('https://en.wikipedia.org/w/api.php?' + urllib.parse.urlencode({
                    'action': 'query', 'format': 'json', 'formatversion': 2, 'prop': 'pageimages', 'piprop': 'thumbnail',
                    'pithumbsize': 400, 'pilicense': 'any', 'pilimit': 50, 'titles': '|'.join(titles[i:i + 50])}))['query']['pages']:
                t = x.get('thumbnail')
                if t and t['width'] / t['height'] < .85 and x['title'] in names:
                    have.add(names[x['title']])
            time.sleep(.5)
    except (OSError, ValueError, KeyError) as e:
        print('Wikipedia check stopped early, so TMDB is asked about more films:', type(e).__name__, getattr(e, 'code', ''))
    return have


def main(out):
    key = re.sub(r'^bearer\s+|[\s"\']', '', os.environ.get('TMDB_KEY', '').strip(), flags=re.I)
    short, why = bool(re.fullmatch(r'[0-9a-f]{32}', key)), collections.Counter()
    if not key:
        print('No TMDB_KEY yet, so nothing to do')
        return
    ids = listed(time.time() * 1000)
    ask = sorted(ids - on_wikipedia(ids))
    print(len(ids), 'films listed,', len(ask), 'without a poster on Wikipedia')

    def one(i):
        try:
            p = get(f'https://api.themoviedb.org/3/movie/{i}' + (f'?api_key={key}' if short else ''), {} if short else {'Authorization': 'Bearer ' + key}).get('poster_path')
            return i, p if p and PATH.fullmatch(p) else ''
        except urllib.error.HTTPError as e:
            if e.code == 401:
                stop('TMDB did not accept TMDB_KEY. It is ' + ('a short API key' if short else 'shaped like a Read Access Token' if re.fullmatch(r'eyJ[\w-]+\.[\w-]+\.[\w-]+', key) else 'not shaped like a key or a token') + '.')
            why[e.code] += e.code != 404
            return i, '' if e.code == 404 else None
        except (OSError, ValueError) as e:
            why[type(e).__name__] += 1
            return i, None
    first = [one(i) for i in ask[:1]]  # a wrong key stops here
    with ThreadPoolExecutor(6) as pool:
        got = first + list(pool.map(one, ask[1:]))
    failed = sum(p is None for _, p in got)
    posters = {str(i): p for i, p in got if p}
    print(len(posters), 'posters found on TMDB,', failed, 'lookups failed')
    if failed > len(ask) / 10 or not posters:
        stop(f'Too little came back, so the last list is kept: {len(posters)} posters, {failed} of {len(ask)} lookups failed {dict(why)}')
    with open(out, 'w') as f:
        json.dump({'made': dt.date.today().isoformat(), 'posters': posters}, f, separators=(',', ':'))


if __name__ == '__main__':
    main(sys.argv[1])
