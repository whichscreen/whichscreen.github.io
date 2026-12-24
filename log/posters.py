"""Collects poster, year, synopsis and directors from TMDB for every listed film, and writes them to small files.

python3 log/posters.py FOLDER      (needs TMDB_KEY, TMDB's API Read Access Token or API key)

posters.json has the posters and years, which the front page needs. about/0.json to about/19.json have the synopses and
directors: a film's page fetches only the one its id falls in. Films TMDB has nothing for are looked up on Wikipedia by the page.

Run each morning by .github/workflows/posters.yml, which replaces the `posters` branch with the result. TMDB's terms
allow nothing of theirs to be kept for more than 6 months, so the files are made afresh each time and never go in main.
"""
import base64, collections, datetime as dt, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

UA = {'User-Agent': 'WhichScreen/1.0 (+https://whichscreen.github.io)'}
LISTINGS = 'https://clusterflick.com/datasets/'
PATH = re.compile(r'/[\w-]+\.(jpg|png)')
SHARDS = 20  # synopses are split by film id into this many small files; index.html uses the same number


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


def short(text, most=420):
    """Whole sentences, as many as fit."""
    text = ' '.join((text or '').split())
    if len(text) <= most:
        return text
    cut = max(text.rfind(end, 0, most) for end in ('. ', '! ', '? ', '." ', '.\u201d '))
    return text[:cut + 1].strip() if cut > 80 else text[:most].rsplit(' ', 1)[0].rstrip(',;:-') + '…'


def pick(x):
    """The few facts kept about one film."""
    path, date = x.get('poster_path') or '', x.get('release_date') or ''
    crew = [c.get('name') for c in (x.get('credits') or {}).get('crew') or [] if c.get('job') == 'Director' and c.get('name')]
    return {'p': path if PATH.fullmatch(path) else '', 'y': int(date[:4]) if re.match(r'(19|20)\d\d-', date) else 0,
            't': short(x.get('overview')), 'd': list(dict.fromkeys(crew))[:6],
            'g': [g['id'] for g in x.get('genres') or []], 'l': x.get('original_language') or '', 'v': x.get('vote_count') or 0,
            'a': x.get('vote_average') or 0, 'm': x.get('runtime') or 0, 'n': x.get('title') or '',
            'k': [k['name'] for k in (x.get('keywords') or {}).get('keywords') or []]}


def refused(key, e):
    """Why TMDB turned the key down, in words that give nothing of the key away."""
    try:
        said = json.load(e)
        said = f"TMDB says: {said['status_message']} (code {int(said['status_code'])})"
    except (ValueError, KeyError, TypeError, OSError):
        said = 'TMDB gave no reason.'
    if re.fullmatch(r'[0-9a-f]{32}', key):
        kind = 'It is a short API key of the right length.'
    elif re.fullmatch(r'eyJ[\w-]+\.[\w-]+\.[\w-]+', key):
        middle, end = key.split('.')[1:]
        try:
            whole = 'api_read' in json.loads(base64.urlsafe_b64decode(middle + '=' * (-len(middle) % 4))).get('scopes', [])
        except (ValueError, AttributeError):
            whole = False
        kind = 'It is a Read Access Token, ' + ('and looks complete.' if whole and len(end) == 43 else 'but its middle part is damaged.' if not whole else 'but its last part is too short.' if len(end) < 43 else 'but there is something extra on the end.')
    else:
        kind = 'It is not shaped like a key or a token.'
    return f'TMDB did not accept TMDB_KEY. {said} {kind}'


def main(folder):
    key = re.sub(r'^bearer\s+|[\s"\']', '', os.environ.get('TMDB_KEY', '').strip(), flags=re.I)
    brief, why = bool(re.fullmatch(r'[0-9a-f]{32}', key)), collections.Counter()
    if not key:
        print('No TMDB_KEY yet, so nothing to do')
        return
    ask = sorted(listed(time.time() * 1000))
    print(len(ask), 'films listed')

    def one(i):
        try:
            return i, pick(get(f'https://api.themoviedb.org/3/movie/{i}?append_to_response=credits,keywords' + (f'&api_key={key}' if brief else ''),
                               {} if brief else {'Authorization': 'Bearer ' + key}))
        except urllib.error.HTTPError as e:
            if e.code == 401:
                stop(refused(key, e))
            why[e.code] += e.code != 404
            return i, {} if e.code == 404 else None
        except (OSError, ValueError) as e:
            why[type(e).__name__] += 1
            return i, None
    first = [one(i) for i in ask[:1]]  # a wrong key stops here
    with ThreadPoolExecutor(6) as pool:
        got = first + list(pool.map(one, ask[1:]))
    failed, films = sum(x is None for _, x in got), {i: x for i, x in got if x}
    posters = {str(i): x['p'] for i, x in films.items() if x['p']}
    print(len(posters), 'posters,', sum(bool(x['t']) for x in films.values()), 'synopses,', sum(bool(x['d']) for x in films.values()), 'with directors,', failed, 'lookups failed')
    if failed > len(ask) / 10 or not posters:
        stop(f'Too little came back, so the last list is kept: {len(posters)} posters, {failed} of {len(ask)} lookups failed {dict(why)}')
    made = dt.date.today().isoformat()

    def write(name, data):
        with open(os.path.join(folder, name), 'w') as f:
            json.dump({'made': made, **data}, f, separators=(',', ':'), ensure_ascii=False)
    os.makedirs(os.path.join(folder, 'about'), exist_ok=True)
    write('posters.json', {'posters': posters, 'years': {str(i): x['y'] for i, x in films.items() if x['y']}})
    write('facts.json', {'films': {str(i): {k: x[k] for k in 'ynglvamdk'} for i, x in films.items()}})
    for n in range(SHARDS):
        write(f'about/{n}.json', {'films': {str(i): {k: x[k] for k in 'td' if x[k]} for i, x in films.items() if i % SHARDS == n and (x['t'] or x['d'])}})


if __name__ == '__main__':
    main(sys.argv[1])
