#!/usr/bin/env python3
"""Builds the Finder's road names from the map. Run by update.sh; needs only Python 3.

Reads the street names out of the map's closest zoom level and writes data/places/roads/: one small file for each
pair of starting letters, so a phone only ever loads the part it's searching. Works in pieces to keep memory low.
"""
import json, math, os, re, shutil, sqlite3, sys, time, unicodedata, zlib

HERE = os.path.dirname(os.path.abspath(__file__))
# the desktop app keeps its data and pages elsewhere, and says where
DATA, WEB = os.environ.get('ATLAS_DATA') or os.path.join(HERE, 'data'), os.environ.get('ATLAS_WEB') or os.path.join(HERE, 'web')
MAP, PLACES, OUT = (os.path.join(DATA, p) for p in ('osm-vector.mbtiles', 'places/places.tsv', 'places/roads'))
Z = 14
SKIP = {'rail', 'light_rail', 'subway', 'tram', 'narrow_gauge', 'funicular', 'monorail', 'runway', 'taxiway', 'bus_guideway'}
# words too common to look a road up by
COMMON = set('road street lane drive avenue court place way close crescent highway track trail parade terrace circuit '
             'boulevard grove loop walk path esplanade rise view mews link access service freeway motorway the of and '
             'to on off ramp onramp offramp north south east west'.split())


def varint(b, i):
    r = s = 0
    while True:
        c = b[i]
        i += 1
        r |= (c & 127) << s
        if c < 128:
            return r, i
        s += 7


def fields(b):
    i, end = 0, len(b)
    while i < end:
        k, i = varint(b, i)
        t = k & 7
        if t == 2:
            n, i = varint(b, i)
            yield k >> 3, b[i:i + n]
            i += n
        elif t == 0:
            v, i = varint(b, i)
            yield k >> 3, v
        else:
            i += 8 if t == 1 else 4


def numbers(b):
    out, i = [], 0
    while i < len(b):
        v, i = varint(b, i)
        out.append(v)
    return out


def names_in(tile):
    """(name, x, y) for each named road in a tile, x and y from 0 to 1."""
    if tile[:2] == b'\x1f\x8b':
        tile = zlib.decompress(tile, 31)
    if b'street_labels' not in tile:
        return
    for f, layer in fields(tile):
        if f != 3 or b'street_labels' not in layer[:24]:
            continue
        features, keys, values, extent = [], [], [], 4096
        for f, v in fields(layer):
            if f == 2:
                features.append(v)
            elif f == 3:
                keys.append(v)
            elif f == 4:
                values.append(next((x for k, x in fields(v) if k == 1), None))
            elif f == 5:
                extent = v
        if b'name' not in keys:
            return
        key_name, key_kind = keys.index(b'name'), keys.index(b'kind') if b'kind' in keys else -1
        seen = set()
        for feature in features:
            tags = geometry = None
            for f, v in fields(feature):
                if f == 2:
                    tags = numbers(v)
                elif f == 4:
                    geometry = v
            if not tags or not geometry:
                continue
            found = dict(zip(tags[::2], tags[1::2]))
            name = values[found[key_name]] if key_name in found else None
            if not name or name in seen:
                continue
            kind = values[found[key_kind]] if key_kind in found else None
            if kind and kind.decode() in SKIP:
                continue
            seen.add(name)
            # the middle of the line, so the pin lands on the road
            g, x, y, points, i = numbers(geometry), 0, 0, [], 0
            while i < len(g):
                command, count = g[i] & 7, g[i] >> 3
                i += 1
                if command == 7:
                    continue
                for _ in range(count):
                    x += (g[i] >> 1) ^ -(g[i] & 1)
                    y += (g[i + 1] >> 1) ^ -(g[i + 1] & 1)
                    i += 2
                    points.append((x, y))
            x, y = points[len(points) // 2]
            yield name.decode('utf-8', 'replace').replace('\t', ' ').replace('\n', ' ').strip(), x / extent, y / extent


def fold(s):
    s = ''.join(c for c in unicodedata.normalize('NFD', s) if not '\u0300' <= c <= '\u036f' and c not in "'’.").lower()
    for short, full in (('mt', 'mount'), ('st', 'saint'), ('ck', 'creek')):
        s = re.sub(rf'\b{short}\b', full, s)
    return s


def shard(word):
    two = word[:2]
    return two if re.fullmatch('[a-z0-9]{1,2}', two) else '-'.join(format(ord(c), 'x') for c in two)


def towns():
    """Towns and suburbs by quarter-degree square, to say what each road is near."""
    grid = {}
    with open(PLACES, encoding='utf-8') as f:
        for line in f:
            name, code, state, lat, lon, pop = line.rstrip('\n').split('\t')
            if not code.startswith('PPL'):
                continue
            lat, lon, pop = float(lat), float(lon), int(pop or 0)
            # someone looking for a road knows the town better than the paddock name next to it
            handicap = 0 if code == 'PPLX' or pop >= 1000 or code in ('PPLA', 'PPLC') else 3 if pop else 15
            grid.setdefault((math.floor(lat * 4), math.floor(lon * 4)), []).append((lat, lon, handicap, name, state))
    return grid


def nearest(grid, lat, lon):
    a, b, squash = math.floor(lat * 4), math.floor(lon * 4), math.cos(math.radians(lat))
    for reach in (1, 3, 8):
        best = None
        for i in range(a - reach, a + reach + 1):
            for j in range(b - reach, b + reach + 1):
                for p in grid.get((i, j), ()):
                    d = math.hypot(p[0] - lat, (p[1] - lon) * squash) * 111 + p[2]
                    if best is None or d < best[0]:
                        best = (d, p)
        if best and (best[0] <= reach * 25 or reach == 8):
            return best[1][3], best[1][4]
    return '', ''


def main():
    started, grid, work = time.time(), towns(), OUT + '.part'
    shutil.rmtree(work, ignore_errors=True)
    os.makedirs(work)
    limit = int(os.environ.get('ATLAS_ROADS_TEST', 0))
    waiting, held, tiles, n = {}, 0, 0, 2 ** Z
    # the map file spills over into the neighbours: keep to the atlas's own area
    with open(os.path.join(WEB, 'atlas.config.json'), encoding='utf-8') as f:
        west, south, east, north = json.load(f)['bounds']
    across = [int((lon + 180) / 360 * n) for lon in (west, east)]
    up = [int((1 + math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n) for lat in (south, north)]

    def put_away():
        for s, lines in waiting.items():
            with open(os.path.join(work, s), 'a', encoding='utf-8') as f:
                f.writelines(lines)
        waiting.clear()

    db = sqlite3.connect(f'file:{MAP}?mode=ro', uri=True)
    db.execute('pragma cache_size=-8000')
    # a tile this small has no named road in it. The + reads the file in order, far quicker on a hard disk than hopping about
    for column, row, tile in db.execute('select tile_column, tile_row, tile_data from tiles where +zoom_level=? and tile_column between ? and ? '
                                        'and tile_row between ? and ? and length(tile_data)>90', (Z, *across, *up)):
        near = None
        for name, x, y in names_in(tile):
            lon = (column + x) / n * 360 - 180
            lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (n - 1 - row + y) / n))))
            near = near or nearest(grid, lat, lon)
            line = f'{name}\t{near[0]}\t{near[1]}\t{lat:.4f}\t{lon:.4f}\n'
            words = [w for w in re.split(r'[^\w]+', fold(name)) if w]
            for s in {shard(w) for w in words if w not in COMMON} or {shard(w) for w in words[:1]}:
                waiting.setdefault(s, []).append(line)
                held += 1
        if held > 60000:
            put_away()
            held = 0
        tiles += 1
        if limit and tiles >= limit:
            break
    put_away()

    # a road crosses many tiles: keep one line for each place it runs through
    roads, files = 0, {}
    for s in sorted(os.listdir(work)):
        path, same = os.path.join(work, s), {}
        with open(path, encoding='utf-8') as f:
            for line in f:
                name, town, state, lat, lon = line.rstrip('\n').split('\t')
                same.setdefault((name, town, state), []).append((lat, lon))
        with open(path + '.tsv', 'w', encoding='utf-8') as f:
            for (name, town, state), spots in sorted(same.items()):
                f.write('\t'.join((name, town, state, *spots[len(spots) // 2])) + '\n')
                if shard(next((w for w in re.split(r'[^\w]+', fold(name)) if w and w not in COMMON), '')) == s:
                    roads += 1
        os.remove(path)
        files[s] = len(same)
    if len(files) < 20 and not limit:
        sys.exit('Road names: found almost none, so the old list stays')
    with open(os.path.join(work, 'index.json'), 'w') as f:
        json.dump({'roads': roads, 'common': sorted(COMMON), 'files': files}, f, separators=(',', ':'))
    shutil.rmtree(OUT, ignore_errors=True)
    os.rename(work, OUT)
    print(f'{roads} road names from {tiles} tiles in {time.time() - started:.0f} s')


if __name__ == '__main__':
    main()
