"""Daily price log for Which Screen. Standard library only.

Only reads pages that the cinema's robots.txt and terms allow (checked 2026-12-24). Do not add Vue: its terms
4.4 and 4.5 ban automated access. Odeon, Cineworld and Curzon refuse automated visits, Everyman's booking
pages are closed to robots, and Picturehouse publishes no prices. Put prices people have seen in sightings.csv.

Writes  rates.csv      every published rate, one line each time it changes
        sightings.csv  prices of particular showings (Omniplex automatically, any cinema by hand)
        status.json    when each cinema was last read
        ../price-log.js  what the site uses: the latest rates and the latest like-for-like sightings
Nothing is ever averaged: the most recent price seen wins.
"""
import csv, datetime as dt, html, json, pathlib, re, sys, urllib.request, zoneinfo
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
    'davidleancinema.org.uk': ('https://www.davidleancinema.org.uk/ticket-prices/', {'all': r'Adults: ' + P}),
}
OMNIPLEX = 'omniplex.co.uk-sutton'
HOLIDAYS = set(re.findall(r"'(\d{4}-\d\d-\d\d)'", (HERE.parent / 'prices.js').read_text().split('BANK_HOLIDAYS')[1].split(']')[0]))
EVENT = re.compile(r'\b(NT Live|National Theatre|RBO|Royal (Ballet|Opera)|Met(ropolitan)? Opera|Exhibition on Screen|Marathon|Quiz|Double Bill|Triple Bill|Panto|Concert|Q&A)\b', re.I)
FORMATS = {'imax': 'IMAX', '4dx': '4DX', 'screenx': 'ScreenX', 'dolby-cinema': 'Dolby Cinema'}
SIGHT = ['seen_on', 'cinema', 'show_date', 'show_time', 'screen', 'format', 'price', 'source']


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40) as r:
        return r.read().decode('utf8', 'replace')


def text(page):
    page = re.sub(r'<(script|style)\b.*?</\1>', ' ', page, flags=re.S | re.I)
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', page)))


def read_rates(venue):
    url, patterns = PAGES[venue]
    t, out = text(get(url)), {}
    for name, pattern in patterns.items():
        m = re.search(pattern, t)
        if not m:
            raise ValueError(f'"{name}" not found, the page may have changed')
        value = float(m[1]) / (100 if ')p' in pattern else 1)
        if not (0.2 if name in ('fee', 'threeD') else 2) <= value <= 40:
            raise ValueError(f'"{name}" read as {value}, which looks wrong')
        out[name] = value
    return out


def read_omniplex():
    page = get('https://www.omniplexcinemas.co.uk/cinema/sutton')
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
    for venue, job in jobs.items():
        found, problem = job.result()
        st = status.setdefault(venue, {'last_read': None})
        st['problem'] = problem
        if problem:
            print(f'PROBLEM {venue}: {problem}')
            continue
        st['last_read'] = TODAY
        if venue == OMNIPLEX:
            # One line per showing: today's reading replaces an earlier one only if the price moved.
            seen = {(r['cinema'], r['show_date'], r['show_time'], r['screen']): r['price'] for r in sightings}
            fresh = [r for r in found if seen.get((r['cinema'], r['show_date'], r['show_time'], r['screen'])) != r['price']]
            sightings += fresh
            print(f'{venue}: {len(found)} showings read, {len(fresh)} new')
            continue
        for rate, price in found.items():
            if latest.get((venue, rate)) != price:
                log.append({'seen_on': TODAY, 'cinema': venue, 'rate': rate, 'price': f'{price:g}'})
                latest[venue, rate] = price
                print(f'{venue}: {rate} is now {price:.2f}')
    save('rates.csv', ['seen_on', 'cinema', 'rate', 'price'], log)
    save('sightings.csv', SIGHT, sightings)
    (HERE / 'status.json').write_text(json.dumps(status, indent=1, sort_keys=True) + '\n')

    rates = {}
    for (venue, rate), price in latest.items():
        rates.setdefault(venue, {})[rate] = price
    # Like for like: same cinema, weekday (or bank holiday), part of day, screen and format. Latest sighting wins.
    # Prices checked by hand also stand, marked "about", for that cinema's other showings in the same band: Tuesday to
    # Thursday or Friday to Sunday (and bank holidays), evening or daytime. Mondays are often cheap, so they stand alone.
    like, exact, about = {}, {}, {}
    oldest = (NOW.date() - dt.timedelta(days=120)).isoformat()
    for r in sorted((r for r in sightings if r['seen_on'] >= oldest), key=lambda r: r['seen_on']):
        day = dt.date.fromisoformat(r['show_date'])
        hour = int(r['show_time'][:2])
        part = 'e' if hour >= 18 or hour < 5 else 'a' if hour >= 12 else 'd'
        week = 'h' if r['show_date'] in HOLIDAYS else str(day.isoweekday() % 7)
        price = float(r['price'])
        if r['source'] == 'checked by hand' and not r['format']:
            band = 'peak' if week in 'h06' or (week == '5' and part == 'e') else 'mon' if week == '1' else 'mid'
            about.setdefault(r['cinema'], {})[band + ('|e' if part == 'e' else '|d')] = [price, r['seen_on']]
        like.setdefault(r['cinema'], {})['|'.join((week, part, r['screen'], r['format']))] = [price, r['seen_on']]
        if day >= NOW.date():
            exact.setdefault(r['cinema'], {})['|'.join((r['show_date'], r['show_time'], r['screen']))] = price
    read = [s['last_read'] for s in status.values() if s['last_read']]
    data = {'checked': max(read) if read else None, 'rates': rates, 'like': like, 'about': about, 'exact': exact}
    (HERE.parent / 'price-log.js').write_text('/* Made by log/collect.py. Do not edit. */\nconst PRICE_LOG=' + json.dumps(data, sort_keys=True, separators=(',', ':')) + ';\n')
    old = [v for v, s in status.items() if not s['last_read'] or (NOW.date() - dt.date.fromisoformat(s['last_read'])).days > 7]
    if old:
        print('Not read for over a week: ' + ', '.join(old))
    return bool(old)


if __name__ == '__main__':
    sys.exit(main())
