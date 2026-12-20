#!/usr/bin/env python3
"""Builds the street number set for Australia from G-NAF, the national address file.

You don't need this to use the atlas: update.sh downloads a finished set. It's here for making the next one, every
three months when a new G-NAF comes out, or for building your own. Needs only Python 3, about 6 GB of free space and
a computer with 8 GB of memory.

    python3 addresses.py                 find the newest G-NAF, download it and build the set
    python3 addresses.py --check         say which G-NAF is the newest, and stop
    python3 addresses.py --zip FILE      build from a G-NAF zip you already have (the GDA2020 one)

Writes data/addresses/numbers-au.tar.gz, with a .sha256 beside it, holding:
    numbers.mbtiles      a point for each street number, with the number (n) and its street (s)
    streets/*.tsv        street names for the Finder, and which map tiles each street's numbers are in
    numbers.json         which G-NAF release this is, when it was built and how many numbers it has
    ABOUT-THE-NUMBERS.txt    where they came from and the licence
"""
import argparse, collections, concurrent.futures, datetime, gzip, hashlib, heapq, io, itertools, json, math, os, re, shutil
import sqlite3, sys, tarfile, time, urllib.request, zipfile

from roads import COMMON, HERE, fold, shard

WORK = os.path.join(HERE, 'data', 'addresses')
CATALOGUE = 'https://data.gov.au/data/api/3/action/package_show?id=19432f89-dc3a-4ef3-b943-5326ef1dbecc'
STATES = ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT', 'OT']
MONTHS = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split()
Z, EXTENT = 14, 4096
ACROSS = (1 << Z) * EXTENT
# the middle of a street or a suburb isn't where the address is
VAGUE = {'STL', 'LOC'}
SUFFIX = {'N': 'North', 'S': 'South', 'E': 'East', 'W': 'West', 'NE': 'North East', 'NW': 'North West', 'SE': 'South East', 'SW': 'South West',
          'CN': 'Central', 'DE': 'Deviation', 'EX': 'Extension', 'IN': 'Inner', 'LR': 'Lower', 'ML': 'Mall', 'OF': 'Off', 'ON': 'On', 'OP': 'Overpass', 'OT': 'Outer', 'UP': 'Upper'}
DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz'
LICENCE = 'https://data.gov.au/data/dataset/19432f89-dc3a-4ef3-b943-5326ef1dbecc/resource/09f74802-08b1-4214-a6ea-3591b2753d30/download/20160226-eula-open-g-naf.pdf'
NOTE = '''Street numbers for Offline Atlas, made from G-NAF {release}

G-NAF (c) Geoscape Australia, licensed by the Commonwealth of Australia under the Open Geo-coded National Address
File (G-NAF) End User Licence Agreement. The same licence covers this file, and it comes with no warranty:
{licence}

What was changed: only the street number, street, suburb, state, postcode and position were kept. Flats were merged
into their building, and other names for the same address, addresses nobody lists any more and addresses placed only
by street or suburb were left out. The result was turned into map tiles and an index of street names.

You must not use this data to make addresses, or lists of addresses, for sending mail unless you have checked with
another source that each one can receive mail.

The original: https://data.gov.au/data/dataset/geocoded-national-address-file-g-naf
'''


def newest():
    """('2026-11', address of the zip) for the newest G-NAF on data.gov.au."""
    with urllib.request.urlopen(CATALOGUE, timeout=60) as r:
        files = json.load(r)['result']['resources']
    found = []
    for f in files:
        m = re.match(r'([A-Z]{3})[A-Z]* (20\d\d) .*G-NAF.*GDA2020', f['name'].upper())
        if m and f['format'].upper() == 'ZIP':
            found.append((f'{m[2]}-{MONTHS.index(m[1]) + 1:02}', f['url']))
    return max(found)


def rows(zf, kind, state):
    """The wanted file inside the zip, as dictionaries' worth of columns: yields the header first."""
    end = f'/Standard/{state}_{kind}_psv.psv'
    name = next(n for n in zf.namelist() if n.endswith(end))
    f = io.TextIOWrapper(zf.open(name), 'utf-8', newline='')
    for line in f:
        yield line.rstrip('\r\n').split('|')


def title(s):
    s = re.sub(r"[^\W\d_]+('[^\W\d_]+)?", lambda m: m[0].capitalize(), s.lower())
    s = re.sub(r"\b([DO])'([a-z])", lambda m: f"{m[1]}'{m[2].upper()}", s)
    return re.sub(r'\bMc([a-z])', lambda m: 'Mc' + m[1].upper(), s)


def base36(n):
    out = ''
    while True:
        n, r = divmod(n, 36)
        out = DIGITS[r] + out
        if not n:
            return out


def read_state(args):
    """Writes one state's numbers to a file in tile order, and says how many there are."""
    path, state, out = args
    with zipfile.ZipFile(path) as zf:
        table = rows(zf, 'LOCALITY', state)
        col = {k: i for i, k in enumerate(next(table))}
        suburbs = {r[col['LOCALITY_PID']]: title(r[col['LOCALITY_NAME']]) for r in table}
        table = rows(zf, 'STREET_LOCALITY', state)
        col = {k: i for i, k in enumerate(next(table))}
        streets = {}
        for r in table:
            name = ' '.join(x for x in (title(r[col['STREET_NAME']]), title(r[col['STREET_TYPE_CODE']]), SUFFIX.get(r[col['STREET_SUFFIX_CODE']], '')) if x)
            streets[r[col['STREET_LOCALITY_PID']]] = name

        # where each address is, as one number: which pixel of the whole map it falls on
        table = rows(zf, 'ADDRESS_DEFAULT_GEOCODE', state)
        col = {k: i for i, k in enumerate(next(table))}
        pid, kind, lon, lat, gone = (col[k] for k in ('ADDRESS_DETAIL_PID', 'GEOCODE_TYPE_CODE', 'LONGITUDE', 'LATITUDE', 'DATE_RETIRED'))
        spot = {}
        for r in table:
            if r[kind] in VAGUE or r[gone] or not r[lon]:
                continue
            x = int((float(r[lon]) + 180) / 360 * ACROSS)
            y = int((1 - math.asinh(math.tan(math.radians(float(r[lat])))) / math.pi) / 2 * ACROSS)
            spot[r[pid]] = x * ACROSS + y

        table = rows(zf, 'ADDRESS_DETAIL', state)
        col = {k: i for i, k in enumerate(next(table))}
        c = [col[k] for k in ('ADDRESS_DETAIL_PID', 'DATE_RETIRED', 'ALIAS_PRINCIPAL', 'CONFIDENCE', 'STREET_LOCALITY_PID', 'LOCALITY_PID', 'POSTCODE',
                              'NUMBER_FIRST_PREFIX', 'NUMBER_FIRST', 'NUMBER_FIRST_SUFFIX', 'NUMBER_LAST_PREFIX', 'NUMBER_LAST', 'NUMBER_LAST_SUFFIX',
                              'LOT_NUMBER_PREFIX', 'LOT_NUMBER', 'LOT_NUMBER_SUFFIX')]
        lines = set()
        for r in table:
            pid, gone, alias, confidence, street, suburb, post, p1, n1, s1, p2, n2, s2, lp, lot, ls = (r[i] for i in c)
            # confidence -1 means none of the councils and agencies behind G-NAF list it any more
            if gone or alias != 'P' or confidence == '-1' or pid not in spot or street not in streets:
                continue
            if n1:
                number, order = f'{p1}{n1}{s1}' + (f'-{p2}{n2}{s2}' if n2 and n2 != n1 else ''), int(n1)
            elif lot:
                number, order = f'Lot {lp}{lot}{ls}', int(re.sub(r'\D', '', lot) or 0)
            else:
                continue
            x, y = divmod(spot[pid], ACROSS)
            # flats share their building's number, so they come out as one line
            lines.add(f'{x // EXTENT:05}{y // EXTENT:05}\t{streets[street]}\t{suburbs.get(suburb, "")}\t{state}\t{post}\t{order:07}\t{number}\t{x % EXTENT}\t{y % EXTENT}\n')
    del spot
    with open(out, 'w', encoding='utf-8') as f:
        f.writelines(sorted(lines))
    return state, len(lines)


def varint(n):
    out = bytearray()
    while n > 127:
        out.append(n & 127 | 128)
        n >>= 7
    out.append(n)
    return bytes(out)


def part(field, data):
    return varint(field << 3 | 2) + varint(len(data)) + data


def vector_tile(points):
    """A Mapbox vector tile with one layer, numbers. points: (street, number, x, y)."""
    values, features = {}, []
    for street, number, x, y in points:
        tags = b''.join(varint(v) for v in (0, values.setdefault(number, len(values)), 1, values.setdefault(street, len(values))))
        features.append(part(2, part(2, tags) + b'\x18\x01' + part(4, b'\x09' + varint(x << 1) + varint(y << 1))))
    layer = part(1, b'numbers') + b''.join(features) + part(3, b'n') + part(3, b's')
    layer += b''.join(part(4, part(1, v.encode())) for v in values) + b'\x28' + varint(EXTENT) + b'\x78\x02'
    return gzip.compress(part(3, layer), 9, mtime=0)


def write_tiles(sources, path, release):
    """Merges the states into one map file. Returns how many numbers, and which tiles each street's numbers are in."""
    db = sqlite3.connect(path)
    db.executescript('pragma journal_mode=off; pragma synchronous=off; create table metadata (name text, value text);'
                     'create table tiles (zoom_level integer, tile_column integer, tile_row integer, tile_data blob);')
    streets, count, box = collections.defaultdict(list), 0, [180, 90, -180, -90]
    files = [open(s, encoding='utf-8') for s in sources]
    with db:
        for tile, lines in itertools.groupby(heapq.merge(*files), key=lambda l: l[:10]):
            column, row = int(tile[:5]), int(tile[5:])
            points, seen = [], set()
            for line in lines:
                _, street, suburb, state, post, order, number, x, y = line.rstrip('\n').split('\t')
                where = f'{street}, {suburb}'
                if (where, number) in seen:
                    continue
                seen.add((where, number))
                points.append((where, number, int(x), int(y)))
                spans = streets[street, suburb, state, post]
                if not spans or spans[-1][:2] != [column, row]:
                    spans.append([column, row, int(order), int(order)])
                spans[-1][3] = int(order)
            count += len(points)
            db.execute('insert into tiles values (?,?,?,?)', (Z, column, (1 << Z) - 1 - row, vector_tile(points)))
            w, e = (v / (1 << Z) * 360 - 180 for v in (column, column + 1))
            n, s = (math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * v / (1 << Z))))) for v in (row, row + 1))
            box = [min(box[0], w), min(box[1], s), max(box[2], e), max(box[3], n)]
        fields = {'vector_layers': [{'id': 'numbers', 'minzoom': Z, 'maxzoom': Z, 'fields': {'n': 'String', 's': 'String'}}]}
        about = {'name': 'Street numbers', 'format': 'pbf', 'type': 'overlay', 'minzoom': Z, 'maxzoom': Z, 'version': release,
                 'bounds': ','.join(f'{v:.4f}' for v in box), 'json': json.dumps(fields), 'attribution': 'G-NAF © Geoscape Australia'}
        db.executemany('insert into metadata values (?,?)', [(k, str(v)) for k, v in about.items()])
        db.execute('create unique index tile_index on tiles (zoom_level, tile_column, tile_row)')
    db.close()
    for f in files:
        f.close()
    return count, streets


def write_streets(streets, folder):
    """Street names in small files by their first two letters, the same way roads.py keeps road names."""
    files = collections.defaultdict(list)
    for (name, suburb, state, post), spans in sorted(streets.items()):
        where = ';'.join('.'.join(base36(v) for v in s) for s in spans)
        words = [w for w in re.split(r'[^\w]+', fold(name)) if w]
        for s in {shard(w) for w in words if w not in COMMON} or {shard(w) for w in words[:1]}:
            files[s].append(f'{name}\t{suburb}\t{state}\t{post}\t{where}\n')
    os.makedirs(folder)
    for s, lines in files.items():
        with open(os.path.join(folder, f'{s}.tsv'), 'w', encoding='utf-8') as f:
            f.writelines(lines)
    with open(os.path.join(folder, 'index.json'), 'w', encoding='utf-8') as f:
        json.dump({'streets': len(streets), 'common': sorted(COMMON), 'files': {s: len(v) for s, v in sorted(files.items())}}, f, separators=(',', ':'))


def main():
    ask = argparse.ArgumentParser(description='Builds the street number set from G-NAF.')
    ask.add_argument('--zip', help='a G-NAF zip you already have')
    ask.add_argument('--check', action='store_true', help='only say which G-NAF is the newest')
    ask.add_argument('--states', nargs='*', default=STATES, help='only these states, for a quick test')
    ask.add_argument('--out', default=WORK, help='where to build')
    args = ask.parse_args()
    started = time.time()
    if args.check or not args.zip:
        release, url = newest()
        print(f'The newest G-NAF is {release}')
        if args.check:
            return
    os.makedirs(args.out, exist_ok=True)
    path = args.zip
    if not path:
        path = os.path.join(args.out, f'gnaf-{release}.zip')
        if not os.path.exists(path):
            print('Downloading it, about 1.7 GB', flush=True)
            with urllib.request.urlopen(url, timeout=120) as r, open(path + '.part', 'wb') as f:
                shutil.copyfileobj(r, f, 1 << 20)
            os.rename(path + '.part', path)
    # the zip says which release it is, so a renamed file can't be mislabelled
    with zipfile.ZipFile(path) as zf:
        m = next(filter(None, (re.search(r'G-NAF ([A-Z]{3})[A-Z]* (20\d\d)/', n) for n in zf.namelist())))
    release = f'{m[2]}-{MONTHS.index(m[1]) + 1:02}'

    pack = os.path.join(args.out, 'pack')
    shutil.rmtree(pack, ignore_errors=True)
    os.makedirs(pack)
    jobs = [(path, s, os.path.join(pack, f'{s}.txt')) for s in args.states]
    with concurrent.futures.ProcessPoolExecutor(min(3, os.cpu_count() or 1)) as pool:
        for state, n in pool.map(read_state, jobs):
            print(f'{state}: {n:,} numbers, {time.time() - started:.0f} s', flush=True)
    count, streets = write_tiles([j[2] for j in jobs], os.path.join(pack, 'numbers.mbtiles'), release)
    for j in jobs:
        os.remove(j[2])
    write_streets(streets, os.path.join(pack, 'streets'))
    about = {'release': release, 'source': 'G-NAF', 'built': datetime.date.today().isoformat(), 'numbers': count, 'streets': len(streets)}
    with open(os.path.join(pack, 'numbers.json'), 'w', encoding='utf-8') as f:
        json.dump(about, f)

    with open(os.path.join(pack, 'ABOUT-THE-NUMBERS.txt'), 'w', encoding='utf-8') as f:
        f.write(NOTE.format(release=release, licence=LICENCE))

    done = os.path.join(args.out, 'numbers-au.tar.gz')
    with tarfile.open(done, 'w:gz', compresslevel=6) as tar:
        for name in ('ABOUT-THE-NUMBERS.txt', 'numbers.json', 'numbers.mbtiles', 'streets'):
            tar.add(os.path.join(pack, name), name)
    with open(done, 'rb') as f:
        digest = hashlib.file_digest(f, 'sha256').hexdigest() if hasattr(hashlib, 'file_digest') else hashlib.sha256(f.read()).hexdigest()
    with open(done + '.sha256', 'w', encoding='utf-8') as f:
        f.write(f'{digest}  numbers-au.tar.gz\n')
    print(f'G-NAF {release}: {count:,} numbers on {len(streets):,} streets, {os.path.getsize(done) / 1e6:.0f} MB, {time.time() - started:.0f} s')


if __name__ == '__main__':
    main()
