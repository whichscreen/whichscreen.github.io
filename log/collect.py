"""Daily price log for Which Screen. Standard library only.

Only reads pages that the cinema's robots.txt and terms allow (checked 2026-12-24). Do not add Vue: its terms
4.4 and 4.5 ban automated access. Odeon, Cineworld and Curzon refuse automated visits, Everyman's booking
pages are closed to robots, and Picturehouse publishes no prices. BFI, Chiswick, Regent Street and Ticketsource
(Close-Up) refuse robots too. Riverside's published price does not match its checkout, so it is left out.
Put prices people have seen in sightings.csv. robots.txt is read again on every run, and a page it closes is not read.

Writes  rates.csv      every published rate, one line each time it changes
        sightings.csv  prices of particular showings (Omniplex, BOOKING and Barbican automatically, any cinema by hand
                       or shared by visitors)
        status.json    when each cinema was last read
        ../price-log.js  what the site uses: the latest rates and the latest like-for-like sightings
Nothing is ever averaged: the most recent price seen wins.
"""
import collections, csv, datetime as dt, html, json, pathlib, re, sys, time, urllib.error, urllib.parse, urllib.request, urllib.robotparser, zoneinfo
from concurrent.futures import ThreadPoolExecutor

HERE = pathlib.Path(__file__).parent
LONDON = zoneinfo.ZoneInfo('Europe/London')
NOW = dt.datetime.now(LONDON)
TODAY = NOW.date().isoformat()
UA = {'User-Agent': 'WhichScreen/1.0 (+https://whichscreen.github.io)'}
P = r'£(\d+(?:\.\d+)?)'

# venue: (page, {rate name: pattern}). Pence patterns are written with "p" after the group.
PAGES = {
    'peckhamplex.london': ('https://www.peckhamplex.london/cinema/information',
        {'all': r'Total ticket price ' + P, 'threeD': r'Additional ' + P + r' supplement for 3D'}),
    'princecharlescinema.com': ('https://princecharlescinema.com/faq/',
        {'peak': r'SINGLE PERFORMANCES £[\d.]+ / ' + P, 'matinee': r'£[\d.]+ / ' + P + r' . Weekday Matinee', 'fee': r'BOOKING FEE (\d+)p',
         'mPeak': r'SINGLE PERFORMANCES ' + P + ' / ', 'mMatinee': P + r' / £[\d.]+ . Weekday Matinee'}),
    'genesiscinema.co.uk': ('https://www.genesiscinema.co.uk/pricing',
        {'monWed': r'Adults ' + P, 'thu': r'Adults £[\d.]+ ' + P, 'friSun': r'Adults £[\d.]+ £[\d.]+ ' + P, 'threeD': r'3D Screenings \+' + P}),
    'riocinema.org.uk': ('https://riocinema.org.uk/Rio.dll/Page?p=20275&m=m&sp=32431',
        {'mon': r'MONDAY ALL DAY ' + P, 'tueThu': r'TUESDAY ALL DAY ' + P, 'friSun': r'FRIDAY ALL DAY ' + P,
         **{k: d + r' ALL DAY £[\d.]+ STANDARD £[\d.]+ CONCESSION ' + P for k, d in (('mMon', 'MONDAY'), ('mTueThu', 'TUESDAY'), ('mFriSun', 'FRIDAY'))}}),
    'actonecinema.co.uk': ('https://actonecinema.co.uk/ActOneCinema.dll/Page?p=4899&m=m&sp=5974',
        {'peak': r'Standard ' + P + ' £', 'matinee': r'Standard £[\d.]+ ' + P, 'evening': r'Standard £[\d.]+ £[\d.]+ ' + P,
         'mon': r'Standard £[\d.]+ £[\d.]+ £[\d.]+ ' + P, 'fee': r'booking fee of ' + P}),
    'arthousecrouchend.co.uk': ('https://www.arthousecrouchend.co.uk/pricing/',
        {'monTue': r'Monday & Tuesday All tickets ' + P, 'matinee': r'before 5PM Adult ' + P, 'evening': r'after 5PM Adult ' + P,
         'weekend': r'Bank Holidays Adult ' + P, 'fee': r'additional (\d+)p fee'}),
    'castlesidcup.com': ('https://castlesidcup.com/info/',
        {'mon': r'\(cheap day\) £[\d.]+ ' + P, 'matinee': r'\(before 5pm\) £[\d.]+ ' + P, 'peak': r'All other times £[\d.]+ ' + P,
         'mMon': r'\(cheap day\) ' + P, 'mMatinee': r'\(before 5pm\) ' + P, 'mPeak': r'All other times ' + P}),
    'forestcinema.co.uk': ('https://forestcinema.co.uk/Pricing',
        {'peak': r'all peak\) Adult: ' + P, 'offPeak': r'Sunday after 5pm\) Adult: ' + P, 'mon': r'Bargain Mondays: ' + P}),
    'institut-francais.org.uk': ('https://www.institut-francais.org.uk/visit-contact-us/ticket-prices/',
        {'mon': r'Mon ' + P, 'matinee': r'before 5pm ' + P, 'peak': r'after 5pm ' + P, 'fee': P + r' booking fee per transaction',
         'mMon': r'Mon £[\d.]+ ' + P, 'mMatinee': r'before 5pm £[\d.]+ ' + P, 'mPeak': r'after 5pm £[\d.]+ ' + P}),
    # A name starting with ? may be missing: the 2027 prices are a notice that will go once they are the normal ones.
    'thelexicinema.co.uk': ('https://thelexicinema.co.uk/TheLexiCinema.dll/Page?p=4&m=m&sp=1',
        {'peak': r'Bank Holidays Standard ' + P, 'evening': r'from 5pm Standard ' + P, 'friMatinee': r'FRIDAY MATINEES . before 5pm Standard ' + P,
         'mon': r'excluding Bank Holidays\) All Tickets ' + P, 'fee': r'online ?, a ' + P + ' admin fee',
         '?peak2027': r'increase in 2027\. Peak tickets will be priced at ' + P, '?matinee2027': r'Wednesdays and Fridays will be priced at ' + P}),
    'richmix.org.uk': ('https://richmix.org.uk/tickets-bookings-offers',
        {'mon': r'MON \(except Bank Holidays\) Adult: ' + P, 'matinee': r'\(before 5pm\) Adult: ' + P, 'peak': r'bank holidays \(all day\) Adult: ' + P}),
    'davidleancinema.org.uk': ('https://www.davidleancinema.org.uk/ticket-prices/', {'all': r'Adults: ' + P}),
}
OMNIPLEX = 'omniplex.co.uk-sutton'
# Booking pages that show the price of the showing: {venue: (most pages a day, compulsory fee not in the price)}.
# These pages are large, so a few are read each day, soonest showings first, with a pause between them.
BOOKING = {'thearzner.com': (10, 0), 'phoenixcinema.co.uk': (10, 0), 'thelexicinema.co.uk': (10, 1), 'thegardencinema.co.uk': (16, 0)}
BARBICAN = 'barbican.org.uk'
PAUSE = 2
HOLIDAYS = set(re.findall(r"'(\d{4}-\d\d-\d\d)'", (HERE.parent / 'prices.js').read_text().split('BANK_HOLIDAYS')[1].split(']')[0]))
EVENT = re.compile(r'\b(NT Live|National Theatre|RBO|Royal (Ballet|Opera)|Met(ropolitan)? Opera|Exhibition on Screen|Marathon|Quiz|Double Bill|Triple Bill|Panto|Concert|Q&A)\b', re.I)
FORMATS = {'imax': 'IMAX', '4dx': '4DX', 'screenx': 'ScreenX', 'dolby-cinema': 'Dolby Cinema'}
SIGHT = ['seen_on', 'cinema', 'show_date', 'show_time', 'screen', 'format', 'price', 'source']


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40) as r:
        return r.read().decode('utf8', 'replace')


robots = {}


def allowed(url):
    host = urllib.parse.urlparse(url).netloc
    if host not in robots:
        rules = urllib.robotparser.RobotFileParser()
        try:
            page = get(f'https://{host}/robots.txt')
            rules.parse([] if '<html' in page.lower() else page.splitlines())
        except urllib.error.HTTPError as e:
            if e.code not in (404, 410):
                raise
            rules.parse([])
        robots[host] = rules
    return robots[host].can_fetch(UA['User-Agent'], url)


def polite(url):
    if not allowed(url):
        raise ValueError('robots.txt no longer allows this page')
    return get(url)


def text(page):
    page = re.sub(r'<(script|style)\b.*?</\1>', ' ', page, flags=re.S | re.I)
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', page)))


def read_rates(venue):
    url, patterns = PAGES[venue]
    t, out = text(polite(url)), {}
    for name, pattern in patterns.items():
        m = re.search(pattern, t)
        if not m and name[0] == '?':
            continue
        name = name.lstrip('?')
        if not m:
            raise ValueError(f'"{name}" not found, the page may have changed')
        value = float(m[1]) / (100 if ')p' in pattern else 1)
        if not (0.2 if name in ('fee', 'threeD') else 2) <= value <= 40:
            raise ValueError(f'"{name}" read as {value}, which looks wrong')
        out[name] = value
    return out


def read_omniplex():
    page = polite('https://www.omniplexcinemas.co.uk/cinema/sutton')
    shows = {}
    for s in json.loads(get(f'https://clusterflick.com/datasets/venues/{OMNIPLEX}.json')):
        for p in s['performances']:
            f = p.get('format') or {}
            # Named as on the site. Events get their own label so they never stand in for an ordinary film.
            kind = 'event' if s['category'] != 'movie' or EVENT.search(s['title']) else FORMATS.get(f.get('presentation')) or ('3D' if f.get('dimension') == '3d' else '')
            shows[p['bookingUrl'].rsplit('/', 1)[-1]] = (dt.datetime.fromtimestamp(p['time'] / 1000, LONDON), p.get('screen') or '', kind)
    rows = []
    for ident, block in re.findall(r'/booking/seats/sutton/(\d+)"(.*?)</a>', page, re.S):
        m = re.search(r'starting from (?:&pound;|£)(\d+(?:\.\d+)?)', block)
        if m and ident in shows and 2 <= float(m[1]) <= 60:
            when, screen, kind = shows[ident]
            rows.append({'seen_on': TODAY, 'cinema': OMNIPLEX, 'show_date': when.date().isoformat(), 'show_time': when.strftime('%H:%M'),
                         'screen': screen, 'format': kind, 'price': m[1], 'source': 'cinema page'})
    if not rows:
        raise ValueError('no showings with prices found, the page may have changed')
    return rows


def coming(venue):
    """Showings from now on, soonest first: (when, screen, format, booking page, film page)."""
    out = []
    for s in json.loads(get(f'https://clusterflick.com/datasets/venues/{venue}.json')):
        for p in s['performances']:
            when = dt.datetime.fromtimestamp(p['time'] / 1000, LONDON)
            if when < NOW or (p.get('status') or {}).get('soldOut'):
                continue
            f = p.get('format') or {}
            kind = 'event' if s['category'] != 'movie' or EVENT.search(s['title']) else FORMATS.get(f.get('presentation')) or ('3D' if f.get('dimension') == '3d' else '')
            out.append((when, p.get('screen') or '', kind, p.get('bookingUrl') or '', s.get('url') or ''))
    return sorted(out)


def sighting(venue, show, price, source):
    return {'seen_on': TODAY, 'cinema': venue, 'show_date': show[0].date().isoformat(), 'show_time': show[0].strftime('%H:%M'),
            'screen': show[1], 'format': show[2], 'price': f'{price:g}', 'source': source}


def due(shows, venue, sightings, days):
    """Showings never read come first, then any not read for some days."""
    last = {}
    for r in sightings:
        if r['cinema'] == venue and r['source'] != 'checked by hand':
            last[r['show_date'], r['show_time'], r['screen']] = r['seen_on']
    key = lambda s: (s[0].date().isoformat(), s[0].strftime('%H:%M'), s[1])
    old = (NOW.date() - dt.timedelta(days=days)).isoformat()
    return [s for s in shows if key(s) not in last] + [s for s in shows if last.get(key(s), '9') < old]


def band_of(date, time):
    """The part of the week a price stands for. The same bands are in aboutPrice, in prices.js."""
    day, evening = dt.date.fromisoformat(date).isoweekday(), not 5 <= int(time[:2]) < 18
    week = 'peak' if date in HOLIDAYS or day > 5 or (day == 5 and evening) else 'mon' if day == 1 else 'mid'
    return week + ('|e' if evening else '|d')


def choose(shows, venue, sightings, most):
    """Half the soonest showings, half from parts of the week with prices from fewer than two dates."""
    when = lambda s: (s[0].date().isoformat(), s[0].strftime('%H:%M'))
    picked, dates = shows[:most // 2], {}
    for r in sightings:
        if r['cinema'] == venue and r['source'] != 'checked by hand' and not r['format']:
            dates.setdefault(band_of(r['show_date'], r['show_time']), set()).add(r['show_date'])
    for s in picked:
        dates.setdefault(band_of(*when(s)), set()).add(when(s)[0])
    for s in shows[most // 2:]:
        known = dates.setdefault(band_of(*when(s)), set())
        if len(picked) < most and not s[2] and len(known) < 3 and when(s)[0] not in known:
            picked.append(s)
            known.add(when(s)[0])
    return picked + [s for s in shows if s not in picked][:most - len(picked)]


def read_booking(venue, sightings):
    most, fee = BOOKING[venue]
    rows, tried = [], 0
    for show in choose([s for s in due(coming(venue), venue, sightings, 10) if 'TcsPerformance' in s[3]], venue, sightings, most):
        if tried:
            time.sleep(PAUSE)
        tried += 1
        # The first adult or standard ticket is the ordinary seat. Pay-what-you-can showings have none, so are passed over.
        m = re.search(r'(?:Adult|Standard) \(' + P + r'\)', text(polite(show[3])))
        if m and 2 <= float(m[1]) <= 60:
            rows.append(sighting(venue, show, float(m[1]) + fee, 'booking page'))
    if tried > 4 and not rows:
        raise ValueError('no prices found, the page may have changed')
    return rows


def read_barbican(_, sightings):
    shows, rows, films = coming(BARBICAN), [], []
    for s in due(shows, BARBICAN, sightings, 5):
        if s[4] not in films and s[4].startswith('https://www.barbican.org.uk/whats-on/'):
            films.append(s[4])
    for i, film in enumerate(films[:20]):
        if i:
            time.sleep(PAUSE)
        m = re.search(r'Ticket prices Standard ' + P + r' \(£', text(polite(film)))  # one price for the film, fee included
        if m and 2 <= float(m[1]) <= 60:
            rows += [sighting(BARBICAN, s, float(m[1]), 'cinema page') for s in shows if s[4] == film]
    if len(films) > 4 and not rows:
        raise ValueError('no prices found, the page may have changed')
    return rows


SHARED = 'https://firestore.googleapis.com/v1/projects/which-screen/databases/(default)/documents:runQuery'


def shared_docs():
    """Prices visitors shared in the last 30 days, oldest first. The newest 300 are plenty at this size."""
    since = (NOW - dt.timedelta(days=30)).astimezone(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    query = {'structuredQuery': {'from': [{'collectionId': 'prices'}], 'limit': 300, 'orderBy': [{'field': {'fieldPath': 't'}, 'direction': 'DESCENDING'}],
             'where': {'fieldFilter': {'field': {'fieldPath': 't'}, 'op': 'GREATER_THAN', 'value': {'timestampValue': since}}}}}
    ask = urllib.request.Request(SHARED, json.dumps(query).encode(), {**UA, 'Content-Type': 'application/json'})
    with urllib.request.urlopen(ask, timeout=40) as reply:
        docs = [d['document']['fields'] for d in json.load(reply) if 'document' in d]
    return [{k: next(iter(v.values())) for k, v in d.items()} for d in reversed(docs)]


def check_shared(docs, sightings, listings):
    """Visitors' prices are only believed when they fit. listings gives the showings of a cinema, or None if there is no such cinema.

    A coming showing must be in the listings, which also say its screen and format. A past one is taken as it was given, but
    only counts for that screen. Sharing needs a sign-in, but a booking can still be made up, so a price far from what is already known there waits
    until the same one is shared again, and no cinema gains more than 40 a day."""
    rows, known, votes, gained = [], {}, collections.Counter(), collections.Counter()
    for r in sightings:
        known.setdefault((r['cinema'], band_of(r['show_date'], r['show_time']), r['format']), []).append(float(r['price']))
    have = {(r['cinema'], r['show_date'], r['show_time'], r['screen'], float(r['price'])) for r in sightings}
    for d in docs:
        votes[d.get('c'), d.get('d'), d.get('h'), float(d.get('p') or 0)] += 1
    for d in docs:
        try:
            venue, date, clock, price = str(d['c']), str(d['d']), str(d['h']), round(float(d['p']), 2)
            when = dt.datetime.strptime(f'{date} {clock}', '%Y-%m-%d %H:%M').replace(tzinfo=LONDON)
            given = dt.datetime.fromisoformat(str(d['t'])[:19]).replace(tzinfo=dt.timezone.utc).astimezone(LONDON).date()
        except (KeyError, ValueError):
            continue
        age = (NOW - when).days
        if not (2 <= price <= 60 and -370 <= age <= 120) or not re.fullmatch(r'[a-z0-9._-]{3,80}', venue):
            continue
        shows = listings(venue)
        if shows is None:
            continue
        screen, kind, source = re.sub(r'[^\w .&:-]', '', str(d['s']))[:30].strip(), re.sub(r'[^\w ]', '', str(d['f']))[:20], 'shared'
        if when > NOW:
            fits = [s for s in shows if s[0] == when]
            exact = [s for s in fits if s[1] == screen] or (fits if len(fits) == 1 else [])
            if not exact:
                continue
            screen, kind = exact[0][1], exact[0][2]
        else:
            source = 'shared, past'
        near = known.get((venue, band_of(date, clock), kind))
        wide = near or [p for (v, _, k), seen in known.items() if v == venue and k == kind for p in seen]
        low, high = (min(near) * .6, max(near) * 1.6) if near else (min(wide) * .5, max(wide) * 2) if wide else (4, 30)
        if not low <= price <= high and votes[d['c'], d['d'], d['h'], float(d['p'])] < 2:
            continue
        key = (venue, date, clock, screen, price)
        if key not in have and gained[venue] < 40:
            gained[venue] += 1
            have.add(key)
            rows.append({'seen_on': min(given, when.date()).isoformat(), 'cinema': venue, 'show_date': date, 'show_time': clock,
                         'screen': screen, 'format': kind, 'price': f'{price:g}', 'source': source})
    return rows


def taken_back(sightings, docs):
    """Shared prices already in the log that have since been removed from the database at /dev/. Only looks where the database still would."""
    have = {(d.get('c'), d.get('d'), d.get('h'), round(float(d.get('p') or 0), 2)) for d in docs}
    since = (NOW.date() - dt.timedelta(days=25)).isoformat()
    gone = [r for r in sightings if r['source'].startswith('shared') and r['seen_on'] >= since
            and (r['cinema'], r['show_date'], r['show_time'], round(float(r['price']), 2)) not in have]
    return [] if len(docs) >= 300 or len(gone) > 50 else gone  # too many at once looks like a fault, not a decision


def read_shared(sightings):
    ids, seen = None, {}

    def listings(venue):
        nonlocal ids
        if ids is None:
            index = json.loads(get('https://clusterflick.com/datasets/index.json'))
            index = index.get('venues', index) if isinstance(index, dict) else index
            ids = {v.get('id') if isinstance(v, dict) else v for v in index}
        if venue not in ids:
            return None
        if venue not in seen:
            seen[venue] = coming(venue)
        return seen[venue]
    docs = shared_docs()
    gone = taken_back(sightings, docs)
    return check_shared(docs, [r for r in sightings if r not in gone], listings), gone


def load(name):
    f = HERE / name
    return list(csv.DictReader(f.open(newline=''))) if f.exists() else []


def save(name, fields, rows):
    with (HERE / name).open('w', newline='') as f:
        w = csv.DictWriter(f, fields, lineterminator='\n')
        w.writeheader()
        w.writerows(rows)


def attempt(fn, *a):
    for last in (False, True):
        try:
            return fn(*a), None
        except Exception as e:  # one cinema's site being down must not stop the others
            if last or isinstance(e, ValueError):
                return None, f'{type(e).__name__}: {e}'


def main():
    status = json.loads((HERE / 'status.json').read_text()) if (HERE / 'status.json').exists() else {}
    log, sightings = load('rates.csv'), load('sightings.csv')
    latest = {(r['cinema'], r['rate']): float(r['price']) for r in log}
    with ThreadPoolExecutor(6) as pool:
        jobs = {v: pool.submit(attempt, read_rates, v) for v in PAGES}
        jobs[OMNIPLEX] = pool.submit(attempt, read_omniplex)
        jobs[BARBICAN] = pool.submit(attempt, read_barbican, BARBICAN, sightings)
        given = pool.submit(attempt, read_shared, sightings)
        booking = {v: pool.submit(attempt, read_booking, v, sightings) for v in BOOKING}
    for venue, job in [*jobs.items(), *booking.items()]:
        found, problem = job.result()
        shows = job in booking.values()
        st = status.setdefault(venue + ' booking' if shows else venue, {'last_read': None})
        st['problem'] = problem
        if problem:
            print(f'PROBLEM {venue}: {problem}')
            continue
        st['last_read'] = TODAY
        if shows or venue in (OMNIPLEX, BARBICAN):
            # Omniplex: a new line only if the price moved. The others are read bit by bit, so every reading is kept to show when it was made.
            seen = {(r['cinema'], r['show_date'], r['show_time'], r['screen']): r['price'] for r in sightings}
            fresh = [r for r in found if venue != OMNIPLEX or seen.get((r['cinema'], r['show_date'], r['show_time'], r['screen'])) != r['price']]
            sightings += fresh
            print(f'{venue}: {len(found)} showings read, {len(fresh)} new')
            continue
        for rate, price in found.items():
            if latest.get((venue, rate)) != price:
                log.append({'seen_on': TODAY, 'cinema': venue, 'rate': rate, 'price': f'{price:g}'})
                latest[venue, rate] = price
                print(f'{venue}: {rate} is now {price:.2f}')
    both, problem = given.result()
    found, gone = both or ([], [])
    status['shared by visitors'] = {'last_read': (status.get('shared by visitors') or {}).get('last_read') if problem else TODAY, 'problem': problem}
    print(f'PROBLEM shared prices: {problem}' if problem else f'shared by visitors: {len(found)} new, {len(gone)} removed')
    sightings = [r for r in sightings if r not in gone] + found
    save('rates.csv', ['seen_on', 'cinema', 'rate', 'price'], log)
    save('sightings.csv', SIGHT, sightings)
    (HERE / 'status.json').write_text(json.dumps(status, indent=1, sort_keys=True) + '\n')

    write_site(status, latest, sightings)
    old = [v for v, s in status.items() if not s['last_read'] and v != 'shared by visitors' or s['last_read'] and (NOW.date() - dt.date.fromisoformat(s['last_read'])).days > 7]
    if old:
        print('Not read for over a week: ' + ', '.join(old))
    return bool(old)


def write_site(status, latest, sightings):
    """Write price-log.js from what has been collected."""
    rates = {}
    for (venue, rate), price in latest.items():
        rates.setdefault(venue, {})[rate] = price
    # Like for like: same cinema, weekday (or bank holiday), part of day, screen and format. Latest sighting wins.
    # Prices checked by hand, read from a page saved once, or shared by visitors also stand, marked "about", for that cinema's other showings in the same band: Tuesday to
    # Thursday or Friday to Sunday (and bank holidays), evening or daytime. Mondays are often cheap, so they stand alone.
    # The same goes for prices read from booking pages, once showings on two dates in the band share one. The commonest is used there,
    # because these cinemas mix cheap family and club screenings in with ordinary ones.
    like, exact, about, bands = {}, {}, {}, {}
    oldest = (NOW.date() - dt.timedelta(days=120)).isoformat()
    for r in sorted((r for r in sightings if r['seen_on'] >= oldest), key=lambda r: r['seen_on']):
        day = dt.date.fromisoformat(r['show_date'])
        hour = int(r['show_time'][:2])
        part = 'e' if hour >= 18 or hour < 5 else 'a' if hour >= 12 else 'd'
        week = 'h' if r['show_date'] in HOLIDAYS else str(day.isoweekday() % 7)
        price = float(r['price'])
        if day >= NOW.date():
            exact.setdefault(r['cinema'], {})['|'.join((r['show_date'], r['show_time'], r['screen']))] = price
        if r['source'].endswith('this film only'):  # a film sold at its own price says nothing about the others
            continue
        band = band_of(r['show_date'], r['show_time'])
        mixed = r['cinema'] in BOOKING or r['cinema'] == BARBICAN
        if mixed and r['source'] != 'checked by hand' and not r['format']:
            bands.setdefault((r['cinema'], band), {})[r['show_date'], r['show_time'], r['screen']] = (price, r['seen_on'])
        if r['source'] in ('checked by hand', 'saved page', 'shared') and not r['format'] and not mixed and not r['screen'].startswith('EPIC'):
            about.setdefault(r['cinema'], {})[band] = [price, r['seen_on']]
        if not mixed:
            like.setdefault(r['cinema'], {})['|'.join((week, part, r['screen'], r['format']))] = [price, r['seen_on']]
    for (venue, band), seen in bands.items():
        price = collections.Counter(p for p, _ in seen.values()).most_common(1)[0][0]
        if len({k[0] for k, (p, _) in seen.items() if p == price}) > 1:
            about.setdefault(venue, {})[band] = [price, max(d for p, d in seen.values() if p == price)]
    read = [s['last_read'] for v, s in status.items() if v != 'shared by visitors' and s['last_read']]
    data = {'checked': max(read) if read else None, 'rates': rates, 'like': like, 'about': about, 'exact': exact}
    (HERE.parent / 'price-log.js').write_text('/* Made by log/collect.py. Do not edit. */\nconst PRICE_LOG=' + json.dumps(data, sort_keys=True, separators=(',', ':')) + ';\n')


if __name__ == '__main__':
    sys.exit(main())
