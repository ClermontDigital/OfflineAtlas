"""The desktop app's update.sh: downloads the map and its extras into a data folder, and says how it's going.

    python atlas_data.py update --data DIR --web DIR [--want routes,numbers,satellite] [--versatiles PATH] [--force]
    python atlas_data.py status --data DIR

Every line it prints is JSON, for the app to show: {"part": "map", "text": "...", "done": 123, "total": 456},
then {"part": "map", "ready": true} when a part is finished, {"error": "...", "part": "map"} if one fails, and
{"finished": true} at the end. It does what update.sh does for a Docker copy, from the same places, so the two stay
alike: change one, change the other.
"""
import argparse, datetime, email.utils, hashlib, io, json, os, re, shutil, ssl, subprocess, sys, tarfile, threading, time
import urllib.error, urllib.request, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
REGION, COUNTRY, AREA = 'australia-oceania/australia', 'AU', 'australia'
MAP_URL = f'https://download.geofabrik.de/{REGION}/{AREA}-shortbread-1.0.mbtiles'
RELEASES = 'https://api.github.com/repos/ClermontDigital/OfflineAtlas/releases'
SATELLITE_URL = 'https://download.versatiles.org/satellite-raster/satellite-raster.versatiles'
MAX_AGE = 90 * 86400
AGENT = 'OfflineAtlas-desktop'

try:  # the bundled Python has no certificates of its own
    import certifi
    TLS = ssl.create_default_context(cafile=certifi.where())
except ImportError:
    TLS = ssl.create_default_context()


class Stop(Exception):
    """A part can't be finished. The message is for people."""


def say(**m):
    print(json.dumps(m), flush=True)


def note(part, text, **m):
    say(part=part, text=text, **m)


def request(url, method='GET', headers=None, timeout=30):
    return urllib.request.urlopen(urllib.request.Request(url, method=method, headers={'User-Agent': AGENT, **(headers or {})}),
                                  timeout=timeout, context=TLS)


def fetch(url, timeout=30):
    with request(url, timeout=timeout) as r:
        return r.read()


def fetch_json(url, timeout=30):
    return json.loads(fetch(url, timeout))


def head(url):
    with request(url, 'HEAD') as r:
        return int(r.headers.get('Content-Length') or 0), r.headers.get('Last-Modified') or ''


def size(path):
    return os.path.getsize(path) if os.path.exists(path) else 0


def get(url, path, part, label, total=0):
    """Downloads url to path, carrying on from what's already there. Gives up after five tries that bring nothing."""
    fails, last = 0, 0.0
    while True:
        had = size(path)
        try:
            with request(url, headers={'Range': f'bytes={had}-'} if had else None, timeout=60) as r:
                if had and r.status != 206:  # the server sent the whole file again
                    had = 0
                total = total or had + int(r.headers.get('Content-Length') or 0)
                with open(path, 'ab' if had else 'wb') as f:
                    while True:
                        chunk = r.read(1 << 20)
                        if not chunk:
                            break
                        f.write(chunk)
                        had += len(chunk)
                        if time.time() - last > 0.5:
                            last = time.time()
                            note(part, label, done=had, total=total)
            note(part, label, done=had, total=total)
            return
        except urllib.error.HTTPError as e:
            if e.code == 416 and had:  # already complete
                return
            if e.code in (403, 404, 410):
                raise Stop(f"The download isn't there ({e.code}). Try again later.")
            err = e
        except (OSError, urllib.error.URLError) as e:
            err = e
        fails = 0 if size(path) > had else fails + 1
        if fails >= 5:
            raise Stop(f"The download keeps failing ({err}). Check the internet connection, then try again: it carries on where it stopped.")
        note(part, f'{label} The connection dropped, carrying on in a moment.', done=size(path), total=total)
        time.sleep(10)


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        while (c := f.read(1 << 22)):
            h.update(c)
    return h.hexdigest()


def due(path, force):
    return force or not os.path.exists(path) or time.time() - os.path.getmtime(path) > MAX_AGE


def room(data, need, part):
    free = shutil.disk_usage(data).free
    if need > free:
        raise Stop(f'Not enough room: this needs {need // 1048576:,} MB and the drive has {free // 1048576:,} MB free.')


def release_of(path):
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f).get('release') or ''
    except (OSError, ValueError):
        return ''


def newest_tag(prefix):
    """The year and month of the newest pre-release named prefix-YYYY-MM, or '' if there's none or no internet."""
    try:
        tags = [r['tag_name'] for r in fetch_json(f'{RELEASES}?per_page=100')]
    except Exception:
        return None
    found = sorted(t[len(prefix) + 1:] for t in tags if re.fullmatch(re.escape(prefix) + r'-\d{4}-\d{2}', t))
    return found[-1] if found else ''


def replace_dir(new, dest):
    old = dest + '.old'
    shutil.rmtree(old, ignore_errors=True)
    if os.path.exists(dest):
        os.replace(dest, old)
    os.replace(new, dest)
    shutil.rmtree(old, ignore_errors=True)


def remove(*paths):
    for p in paths:
        if os.path.isdir(p):
            shutil.rmtree(p, ignore_errors=True)
        elif os.path.exists(p):
            os.remove(p)


# --- the parts, in the order update.sh does them ---

def do_map(data, force):
    part, path = 'map', os.path.join(data, 'osm-vector.mbtiles')
    if not due(path, force):
        return note(part, 'Up to date.', ready=True)
    try:
        want, build = head(MAP_URL)
    except Exception as e:
        if os.path.exists(path):
            return note(part, "Couldn't check for a newer map, so this one stays.", ready=True)
        raise Stop(f"Couldn't reach the map download ({e}). Check the internet connection.")
    tmp, stamp = path + '.part', path + '.build'
    # the file is rebuilt every day, so only carry on with a part that came from the same build
    if build != (open(stamp).read().strip() if os.path.exists(stamp) else ''):
        remove(tmp)
    with open(stamp, 'w') as f:
        f.write(build + '\n')
    room(data, want - size(tmp), part)
    if size(tmp) != want:
        get(MAP_URL, tmp, part, f'Downloading the map ({want // 1048576:,} MB).', want)
    with open(tmp, 'rb') as f:
        ok = size(tmp) == want and f.read(15) == b'SQLite format 3'
    if not ok:
        remove(tmp)
        raise Stop("The map didn't download properly. Try again.")
    os.replace(tmp, path)
    os.utime(path)
    note(part, 'Ready.', ready=True)


def do_places(data, force):
    part, tsv = 'places', os.path.join(data, 'places', 'places.tsv')
    if not due(tsv, force):
        return note(part, 'Up to date.', ready=True)
    note(part, 'Downloading the place names.')
    try:
        zipped = fetch(f'https://download.geonames.org/export/dump/{COUNTRY}.zip', 300)
        admin1 = fetch('https://download.geonames.org/export/dump/admin1CodesASCII.txt', 120).decode('utf-8')
    except Exception as e:
        if os.path.exists(tsv):
            return note(part, "Couldn't reach the place names, so the old ones stay.", ready=True)
        raise Stop(f"Couldn't download the place names ({e}). Try again.")
    state = {k[len(COUNTRY) + 1:]: v for k, v, *_ in (l.split('\t') for l in admin1.splitlines() if l.startswith(COUNTRY + '.'))}
    kinds = set('HMSD STM WLL WTRH SPNG DAM LK RSV RES PRK MT HLL ISL BCH BAY HSP AIRP RSTN'.split())
    rows = []
    # name, kind, state, latitude, longitude, population: the kinds worth looking up on a map
    with zipfile.ZipFile(io.BytesIO(zipped)) as z, z.open(f'{COUNTRY}.txt') as f:
        for line in io.TextIOWrapper(f, encoding='utf-8'):
            c = line.rstrip('\n').split('\t')
            if len(c) < 15:
                continue
            if (c[6] == 'P' and c[7] not in ('PPLQ', 'PPLH', 'PPLW')) or c[7] in kinds:
                rows.append(f'{c[1]}\t{c[7]}\t{state.get(c[10], "")}\t{float(c[4]):.4f}\t{float(c[5]):.4f}\t{c[14]}\n')
    if len(rows) <= 100:
        raise Stop("The place names didn't download properly. Try again.")
    os.makedirs(os.path.dirname(tsv), exist_ok=True)
    with open(tsv + '.new', 'w', encoding='utf-8', newline='\n') as f:
        f.writelines(rows)
    os.replace(tsv + '.new', tsv)
    note(part, f'{len(rows):,} places ready.', ready=True)


def do_towns(data):
    """The bigger towns, for when the whole country is in view."""
    tsv, out = os.path.join(data, 'places', 'places.tsv'), os.path.join(data, 'places', 'towns.json')
    if os.path.exists(out) and os.path.getmtime(out) >= os.path.getmtime(tsv):
        return
    features = []
    with open(tsv, encoding='utf-8') as f:
        for line in f:
            name, kind, _, lat, lon, pop = line.rstrip('\n').split('\t')
            if re.fullmatch(r'PPL[A-Z0-9]*', kind) and kind not in ('PPLX', 'PPLL') and int(pop or 0) >= 2500:
                features.append({'type': 'Feature', 'properties': {'name': re.sub(r'["\\]', '', name), 'pop': int(pop),
                                 'capital': kind in ('PPLA', 'PPLC')},
                                 'geometry': {'type': 'Point', 'coordinates': [float(lon), float(lat)]}})
    with open(out + '.new', 'w', encoding='utf-8') as f:
        json.dump({'type': 'FeatureCollection', 'features': features}, f, separators=(',', ':'))
    os.replace(out + '.new', out)


def do_roads(data, web, roads_py):
    part, index = 'roads', os.path.join(data, 'places', 'roads', 'index.json')
    newer = [p for p in (os.path.join(data, 'osm-vector.mbtiles'), roads_py) if os.path.exists(index) and os.path.getmtime(p) > os.path.getmtime(index)]
    if os.path.exists(index) and not newer:
        return note(part, 'Up to date.', ready=True)
    note(part, 'Reading the road names out of the map. This takes a few minutes.')
    env = dict(os.environ, ATLAS_DATA=data, ATLAS_WEB=web)
    p = subprocess.run([sys.executable, '-B', '-s', '-E', roads_py], env=env, capture_output=True, text=True, **hidden())
    if p.returncode:
        # the Finder still has the places, so this doesn't stop the rest
        why = ((p.stderr or p.stdout).strip().splitlines() or [''])[-1]
        return note(part, f"That didn't work, so the Finder only knows places. {why}".strip(), ready=True)
    # roads.py says "671590 road names from 783936 tiles in 31 s"
    got = re.match(r'(\d+) road names', p.stdout.strip())
    note(part, f'{int(got.group(1)):,} road names ready.' if got else 'Ready.', ready=True)


def do_satellite(data, web, versatiles, want, force):
    part, path = 'satellite', os.path.join(data, 'satellite.versatiles')
    if not want:
        if os.path.exists(path):
            remove(path)
            note(part, 'Removed.')
        return
    if os.path.exists(path) and not force:
        return note(part, 'Ready.', ready=True)
    if not versatiles:
        raise Stop("This copy can't download satellite pictures.")
    room(data, 4 << 30, part)
    with open(os.path.join(web, 'atlas.config.json'), encoding='utf-8') as f:
        bounds = ','.join(str(b) for b in json.load(f)['bounds'])
    work = os.path.join(data, 'satellite')
    os.makedirs(work, exist_ok=True)
    out = os.path.join(work, 'satellite.versatiles')
    remove(out)
    label = 'Downloading the satellite pictures (about 3,600 MB). If this is interrupted, it starts again.'
    note(part, label, done=0, total=3_550_000_000)
    with open(os.path.join(work, 'log.txt'), 'w') as log:
        p = subprocess.Popen([versatiles, 'convert', '--bbox', bounds, '--max-zoom', '12', SATELLITE_URL, out],
                             stdout=log, stderr=subprocess.STDOUT, **hidden())
        while p.poll() is None:
            time.sleep(1)
            note(part, label, done=size(out), total=max(3_550_000_000, size(out)))
    if p.returncode or not os.path.exists(out):
        raise Stop(f"The satellite pictures didn't download (see {os.path.join(work, 'log.txt')}). Try again.")
    os.replace(out, path)
    shutil.rmtree(work, ignore_errors=True)
    note(part, f'{size(path) // 1048576:,} MB ready.', ready=True)


def get_pack(data, part, tag, name, label):
    """A pre-release download beside the atlas: checks its checksum and unpacks it into a new folder."""
    url = f'https://github.com/ClermontDigital/OfflineAtlas/releases/download/{tag}/{name}.tar.gz'
    try:
        want_sum = fetch(url + '.sha256', 60).decode()[:64]
        want, _ = head(url)
    except Exception as e:
        raise Stop(f"Couldn't reach the download ({e}). Try again.")
    room(data, want * 3, part)
    pack = os.path.join(data, f'{tag}.tar.gz')
    get(url, pack, part, f'{label} ({want // 1048576:,} MB).', want)
    note(part, 'Checking the download.')
    if sha256(pack) != want_sum:
        remove(pack)
        raise Stop("The download wasn't right, so it was thrown away. Try again.")
    note(part, 'Unpacking.')
    new = os.path.join(data, f'{part}.new')
    shutil.rmtree(new, ignore_errors=True)
    with tarfile.open(pack) as t:
        t.extractall(new, filter='data')
    remove(pack)
    return new


def do_numbers(data, want, force):
    part, about = 'numbers', os.path.join(data, 'places', 'numbers.json')
    places = os.path.join(data, 'places')
    if not want:
        if os.path.exists(about):
            remove(os.path.join(data, 'numbers.mbtiles'), os.path.join(data, 'ABOUT-THE-NUMBERS.txt'), os.path.join(places, 'streets'), about)
            note(part, 'Removed.')
        return release_of(about)
    have, cc = release_of(about), COUNTRY.lower()
    out = newest_tag(f'numbers-{cc}')
    if out is None or out == '':
        if have:
            note(part, f"Couldn't check for a newer set, so the one from {have} stays." if out is None else 'Ready.', ready=True)
            return have
        raise Stop("Couldn't reach the street numbers. Try again." if out is None else 'There are no street numbers to download yet.')
    if out == have and os.path.exists(os.path.join(data, 'numbers.mbtiles')) and not force:
        note(part, f'Up to date, from the {month(have)} address file.', ready=True)
        return have
    new = get_pack(data, part, f'numbers-{cc}-{out}', f'numbers-{cc}', f'Downloading street numbers from the {month(out)} address file')
    if not os.path.isdir(os.path.join(new, 'streets')):
        shutil.rmtree(new, ignore_errors=True)
        raise Stop("The download wasn't right. Try again.")
    replace_dir(os.path.join(new, 'streets'), os.path.join(places, 'streets'))
    for f in ('numbers.mbtiles', 'ABOUT-THE-NUMBERS.txt'):
        os.replace(os.path.join(new, f), os.path.join(data, f))
    os.replace(os.path.join(new, 'numbers.json'), about)
    shutil.rmtree(new, ignore_errors=True)
    note(part, f'Ready, from the {month(out)} address file.', ready=True)
    return out


def do_routes(data, want, force):
    part, dest = 'routes', os.path.join(data, 'routes')
    about, shown = os.path.join(dest, 'routes.json'), os.path.join(data, 'places', 'routes.json')
    if not want:
        if os.path.exists(dest):
            remove(dest, shown)
            note(part, 'Removed.')
        return
    have = release_of(about)
    out = newest_tag(f'routes-{AREA}')
    if not out:
        if have and os.path.exists(os.path.join(dest, 'tiles.tar')):
            note(part, f"Couldn't check for a newer road network, so the one from {month(have)} stays." if out is None else 'Ready.', ready=True)
        else:
            raise Stop("Couldn't reach the road network. Try again." if out is None else 'There is no road network to download yet.')
    elif have and out <= have and os.path.exists(os.path.join(dest, 'tiles.tar')) and not force:
        note(part, f'Up to date, road network of {month(have)}.', ready=True)
    else:
        new = get_pack(data, part, f'routes-{AREA}-{out}', f'routes-{AREA}', f'Downloading the road network of {month(out)}')
        if not os.path.exists(os.path.join(new, 'tiles.tar')):
            shutil.rmtree(new, ignore_errors=True)
            raise Stop("The download wasn't right. Try again.")
        replace_dir(new, dest)
        note(part, f'Ready, road network of {month(out)}.', ready=True)
    shutil.copyfile(about, shown)


def month(ym):
    try:
        return datetime.date(int(ym[:4]), int(ym[5:7]), 1).strftime('%B %Y')
    except ValueError:
        return ym


def address_file():
    """The newest release of G-NAF, the national address file, as YYYY-MM, or '' without the internet."""
    try:
        text = fetch('https://data.gov.au/data/api/3/action/package_show?id=19432f89-dc3a-4ef3-b943-5326ef1dbecc', 30).decode()
    except Exception:
        return ''
    months = 'JANFEBMARAPRMAYJUNJULAUGSEPOCTNOVDEC'
    found = [f'{y}-{months.index(m[:3]) // 3 + 1:02d}' for m, y in re.findall(r'([A-Z]{3,9}) (20\d\d) - Geoscape G-NAF - GDA2020', text) if m[:3] in months]
    return max(found) if found else ''


def day(path):
    return datetime.date.fromtimestamp(os.path.getmtime(path)).isoformat() if os.path.exists(path) else ''


def edition(data, numbers, version):
    """What this copy is, for the page to show. The app fills in where the routing engine is when it starts."""
    stamp, path = os.path.join(data, 'osm-vector.mbtiles.build'), os.path.join(data, 'places', 'edition.json')
    built = open(stamp).read().strip() if os.path.exists(stamp) else ''
    try:
        mapday = email.utils.parsedate_to_datetime(built).date().isoformat()
    except (TypeError, ValueError):
        mapday = day(os.path.join(data, 'osm-vector.mbtiles'))
    try:
        latest = fetch_json(f'{RELEASES}/latest', 15)['tag_name'].lstrip('v')
    except Exception:
        latest = ''
    old = {}
    if os.path.exists(path):
        with open(path, encoding='utf-8') as f:
            old = json.load(f)
    e = {**old, 'map': mapday, 'places': day(os.path.join(data, 'places', 'places.tsv')),
         'satellite': day(os.path.join(data, 'satellite.versatiles')), 'latest': latest or old.get('latest', ''),
         'addressFile': (address_file() if numbers and COUNTRY == 'AU' else '') or old.get('addressFile', '')}
    with open(path + '.new', 'w', encoding='utf-8') as f:
        json.dump(e, f, separators=(',', ':'))
    os.replace(path + '.new', path)


def hidden():
    """No console window flashing up on Windows."""
    return {'creationflags': 0x08000000} if os.name == 'nt' else {}


def update(a):
    data, web = os.path.abspath(a.data), os.path.abspath(a.web)
    wants = set(filter(None, (a.want or '').split(',')))
    os.makedirs(os.path.join(data, 'places'), exist_ok=True)
    roads_py = a.roads or os.path.join(HERE, 'roads.py')
    failed, numbers = [], ''
    steps = [('map', lambda: do_map(data, a.force)), ('places', lambda: do_places(data, a.force)),
             ('roads', lambda: (do_towns(data), do_roads(data, web, roads_py))),
             ('routes', lambda: do_routes(data, 'routes' in wants, a.force)),
             ('numbers', lambda: do_numbers(data, 'numbers' in wants, a.force)),
             ('satellite', lambda: do_satellite(data, web, a.versatiles, 'satellite' in wants, a.force))]
    only = set(filter(None, (a.only or '').split(',')))
    for part, step in steps:
        if only and part not in only:
            continue
        # the map and the place names are needed for everything after them
        if failed and failed[0] in ('map', 'places'):
            note(part, 'Waiting for the map.', skipped=True)
            continue
        try:
            got = step()
            if part == 'numbers':
                numbers = got
        except Stop as e:
            failed.append(part)
            say(part=part, error=str(e))
        except Exception as e:  # anything else is a fault here, not something the person can fix
            failed.append(part)
            say(part=part, error=f'Something went wrong: {e!r}')
    if os.path.exists(os.path.join(data, 'osm-vector.mbtiles')):
        edition(data, numbers, a.version)
    say(finished=True, failed=failed)


def status(a):
    data = os.path.abspath(a.data)
    p = lambda *x: os.path.join(data, *x)
    about = {}
    for name in ('routes', 'numbers'):
        about[name] = release_of(p('places', f'{name}.json')) if os.path.exists(p('places', f'{name}.json')) else ''
    try:
        with open(p('places', 'edition.json'), encoding='utf-8') as f:
            ed = json.load(f)
    except (OSError, ValueError):
        ed = {}
    say(map=ed.get('map') or day(p('osm-vector.mbtiles')) if os.path.exists(p('osm-vector.mbtiles')) else '',
        places=day(p('places', 'places.tsv')), roads=os.path.exists(p('places', 'roads', 'index.json')),
        routes=about['routes'] if os.path.exists(p('routes', 'tiles.tar')) else '',
        numbers=about['numbers'] if os.path.exists(p('numbers.mbtiles')) else '',
        satellite=day(p('satellite.versatiles')), latest=ed.get('latest', ''),
        free=shutil.disk_usage(data if os.path.isdir(data) else os.path.dirname(data) or '.').free)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('action', choices=('update', 'status'))
    ap.add_argument('--data', required=True)
    ap.add_argument('--web', default=os.path.join(HERE, '..', '..', 'web'))
    ap.add_argument('--want', default='', help='extras: routes, numbers, satellite')
    ap.add_argument('--versatiles', help='the VersaTiles program, for the satellite pictures')
    ap.add_argument('--roads', help='roads.py')
    ap.add_argument('--version', default='')
    ap.add_argument('--force', action='store_true')
    ap.add_argument('--only', default='', help='for tests: just these steps (map, places, roads, routes, numbers, satellite)')
    a = ap.parse_args()
    if a.action == 'status':
        os.makedirs(a.data, exist_ok=True)
        return status(a)
    update(a)


if __name__ == '__main__':
    main()
