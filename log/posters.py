"""Collects poster, year, synopsis, directors and running time from TMDB for every listed film, and writes them to small files.

python3 log/posters.py FOLDER      (needs TMDB_KEY, TMDB's API Read Access Token or API key)

posters.json has the posters and years, and which films belong in two of the rows, which the front page needs. about/0.json to about/19.json have the synopses,
directors and running times in minutes: a film's page fetches only the one its id falls in. Films TMDB has nothing for are looked up on Wikipedia by the page.

Run each morning by .github/workflows/posters.yml, which replaces the `posters` branch with the result. TMDB's terms
allow nothing of theirs to be kept for more than 6 months, so the files are made afresh each time and never go in main.
"""
import base64, collections, datetime as dt, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

UA = {'User-Agent': 'WhichScreen/1.0 (+https://whichscreen.github.io)'}
LISTINGS = 'https://clusterflick.com/datasets/'
PATH = re.compile(r'/[\w-]+\.(jpg|png)')
HORROR, FAMILY = 27, 10751  # TMDB's genre numbers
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
    """TMDB ids of the films with a showing still to come, and of those shown from real film."""
    venues = list(get(LISTINGS + 'index.json')['venues'])

    def one(v):
        try:
            rows = get(LISTINGS + 'venues/' + urllib.parse.quote(v) + '.json')
        except (OSError, ValueError):
            return None
        on = [(s['themoviedb']['id'], p) for s in rows if isinstance((s.get('themoviedb') or {}).get('id'), int)
              for p in s.get('performances') or [] if p.get('time', 0) > now]
        return {i for i, _ in on}, {i for i, p in on if (p.get('format') or {}).get('source') in ('16mm', '35mm', '70mm', 'imax-70mm', 'nitrate')}
    with ThreadPoolExecutor(8) as pool:
        found = list(pool.map(one, venues))
    if found.count(None) > len(found) / 4:
        stop('Too many venues could not be read')
    return tuple(set().union(*(f[n] for f in found if f)) for n in (0, 1))


def short(text, most=420):
    """Whole sentences, as many as fit."""
    text = ' '.join((text or '').split())
    if len(text) <= most:
        return text
    cut = max(text.rfind(end, 0, most) for end in ('. ', '! ', '? ', '." ', '.\u201d '))
    return text[:cut + 1].strip() if cut > 80 else text[:most].rsplit(' ', 1)[0].rstrip(',;:-') + '…'


# For the Film Bros: what a big film fan would cross London for. Each film is given points, and the page shows the highest
AUTEURS = set('''Chantal Akerman|Pedro Almodóvar|Robert Altman|Wes Anderson|Paul Thomas Anderson|Lindsay Anderson|
Theo Angelopoulos|Kenneth Anger|Michelangelo Antonioni|Darren Aronofsky|Hal Ashby|Ari Aster|Ingmar Bergman|
Kathryn Bigelow|Peter Bogdanovich|Robert Bresson|Luis Buñuel|Leos Carax|John Carpenter|John Cassavetes|
Nuri Bilge Ceylan|Park Chan-wook|Věra Chytilová|Alan Clarke|Henri-Georges Clouzot|Jean Cocteau|Ethan Coen|
Joel Coen|Sofia Coppola|Francis Ford Coppola|David Cronenberg|Terence Davies|Claire Denis|Maya Deren|
Lav Diaz|Bill Douglas|Robert Eggers|Sergei Eisenstein|Rainer Werner Fassbinder|Federico Fellini|Abel Ferrara|
David Fincher|Miloš Forman|William Friedkin|Bi Gan|Terry Gilliam|Jonathan Glazer|Jean-Luc Godard|
Peter Greenaway|Luca Guadagnino|Ryusuke Hamaguchi|Michael Haneke|Todd Haynes|Juraj Herz|Werner Herzog|
Alfred Hitchcock|Bong Joon Ho|Joanna Hogg|Hou Hsiao-hsien|Derek Jarman|Jim Jarmusch|Mark Jenkin|
Alejandro Jodorowsky|Mikhail Kalatozov|Wong Kar-wai|Mathieu Kassovitz|Charlie Kaufman|Abbas Kiarostami|
Krzysztof Kieślowski|Takeshi Kitano|Elem Klimov|Masaki Kobayashi|Satoshi Kon|Harmony Korine|Stanley Kubrick|
Akira Kurosawa|Fritz Lang|Yorgos Lanthimos|David Lean|Spike Lee|Mike Leigh|Sergio Leone|Richard Linklater|
Sidney Lumet|David Lynch|Guy Maddin|Terrence Malick|Louis Malle|Michael Mann|Lucrecia Martel|
Jean-Pierre Melville|Takashi Miike|Tsai Ming-liang|Kenji Mizoguchi|Cristian Mungiu|F. W. Murnau|Mike Nichols|
Christopher Nolan|Gaspar Noé|Nobuhiko Obayashi|Mamoru Oshii|Katsuhiro Otomo|Yasujirō Ozu|Brian De Palma|
Sergei Parajanov|Pier Paolo Pasolini|Roman Polanski|Michael Powell|Emeric Pressburger|Lynne Ramsay|
Satyajit Ray|Carol Reed|Nicolas Winding Refn|Kelly Reichardt|Jean Renoir|Alain Resnais|Alain Robbe-Grillet|
Nicolas Roeg|Éric Rohmer|Ken Russell|Gus Van Sant|Paul Schrader|Céline Sciamma|Martin Scorsese|Ridley Scott|
Larisa Shepitko|Peter Strickland|Seijun Suzuki|Quentin Tarantino|Andrei Tarkovsky|Béla Tarr|Jacques Tati|
Hiroshi Teshigahara|Lars von Trier|François Truffaut|Shinya Tsukamoto|Agnès Varda|Paul Verhoeven|
Dziga Vertov|Jean Vigo|Denis Villeneuve|Apichatpong Weerasethakul|Peter Weir|Orson Welles|Wim Wenders|
Billy Wilder|Edward Yang|Jia Zhangke|Andrey Zvyagintsev|Andrei Zvyagintsev|Andrzej Żuławski'''.replace('\n', '').split('|'))
CULT = re.compile(r'avant.garde|surreal|experimental|cult film|cult classic|art ?house|expressionism|neo.?noir|film noir|slow cinema'
                  r'|silent film|midnight movie|new wave|existential|dreamlike|nonlinear|psychedelic|new hollywood|neorealism|giallo'
                  r'|spaghetti western|samurai|black and white|philosophical', re.I)
WIDE = set('en hi ta te ml pa kn tr bn ur mr gu'.split())  # languages whose new releases play in ordinary multiplexes here


def bro(x, real_film):
    new = not x['y'] or x['y'] >= 2015
    n = 3 * any(d in AUTEURS for d in x['d']) + 2 * any(CULT.search(k) for k in x['k']) + 2 * (x['l'] not in WIDE) + 2 * real_film
    n += 0 if not x['y'] else 2 if x['y'] < 1980 else 1 if x['y'] < 2002 else 0
    n += 2 if x['a'] >= 7.7 and x['v'] >= 150 else 1 if x['a'] >= 7.2 and x['v'] >= 50 else 0
    n += x['v'] < 400 and not new
    return n - 4 * (FAMILY in x['g']) - 2 * any('christmas' in k.lower() for k in x['k'])


def pick(x):
    """The few facts kept about one film."""
    path, date = x.get('poster_path') or '', x.get('release_date') or ''
    crew = [c.get('name') for c in (x.get('credits') or {}).get('crew') or [] if c.get('job') == 'Director' and c.get('name')]
    return {'p': path if PATH.fullmatch(path) else '', 'y': int(date[:4]) if re.match(r'(19|20)\d\d-', date) else 0,
            't': short(x.get('overview')), 'd': list(dict.fromkeys(crew))[:6],
            'm': x['runtime'] if isinstance(x.get('runtime'), int) and 0 < x['runtime'] < 1000 else 0,
            'g': [g['id'] for g in x.get('genres') or []], 'l': x.get('original_language') or '', 'v': x.get('vote_count') or 0,
            'a': x.get('vote_average') or 0,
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
    ask, reels = listed(time.time() * 1000)
    ask = sorted(ask)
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
    print(len(posters), 'posters,', sum(bool(x['t']) for x in films.values()), 'synopses,', sum(bool(x['d']) for x in films.values()), 'with directors,', sum(bool(x['m']) for x in films.values()), 'with running times,', failed, 'lookups failed')
    if failed > len(ask) / 10 or not posters:
        stop(f'Too little came back, so the last list is kept: {len(posters)} posters, {failed} of {len(ask)} lookups failed {dict(why)}')
    made = dt.date.today().isoformat()

    def write(name, data):
        with open(os.path.join(folder, name), 'w') as f:
            json.dump({'made': made, **data}, f, separators=(',', ':'), ensure_ascii=False)
    os.makedirs(os.path.join(folder, 'about'), exist_ok=True)
    bros = {str(i): n for i, n in ((i, bro(x, i in reels)) for i, x in films.items()) if n >= 5}
    horror = [i for i, x in films.items() if HORROR in x['g']]
    print(len(horror), 'horror films,', len(bros), 'for the film bros')
    write('posters.json', {'posters': posters, 'years': {str(i): x['y'] for i, x in films.items() if x['y']}, 'horror': horror, 'bros': bros})
    for n in range(SHARDS):
        write(f'about/{n}.json', {'films': {str(i): {k: x[k] for k in 'tdm' if x[k]} for i, x in films.items() if i % SHARDS == n and (x['t'] or x['d'] or x['m'])}})


if __name__ == '__main__':
    main(sys.argv[1])
