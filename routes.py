#!/usr/bin/env python3
"""Builds the road network that Directions use, from OpenStreetMap.

You don't need this for Australia: update.sh downloads a finished network. It's here for making the next one, or for
building one for another region. Needs Docker, Python 3, about 6 GB of free space for Australia (more for a bigger
region) and 8 GB of memory. Australia takes about half an hour on a recent computer.

    python3 routes.py                    build for the region in .env (ATLAS_REGION)
    python3 routes.py --region europe/ireland-and-northern-ireland
    python3 routes.py --pbf FILE         build from an .osm.pbf you already have
    python3 routes.py --install          then put it in data/routes for this copy to use

Writes data/routes-build/routes-<region>.tar.gz, with a .sha256 beside it, holding:
    tiles.tar                the road network, for the Valhalla routing engine
    routes.json              which region, the date of the OpenStreetMap data, and when it was built
    ABOUT-THE-ROUTES.txt     where it came from and the licence
"""
import argparse, datetime, email.utils, hashlib, json, os, re, shutil, subprocess, sys, tarfile, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.path.join(HERE, 'data', 'routes-build')
NOTE = '''Road network for Offline Atlas: {name}, from OpenStreetMap data of {osm}

(c) OpenStreetMap contributors. This road network is a database made from OpenStreetMap, and like OpenStreetMap it is
available under the Open Database License (ODbL) 1.0: https://opendatacommons.org/licenses/odbl/1-0/
The OpenStreetMap data came from Geofabrik: https://download.geofabrik.de/{region}.html

It was built with the Valhalla routing engine {valhalla} (MIT licence, https://github.com/valhalla/valhalla), with
no changes to the data beyond what Valhalla does to turn a map into a road network. It comes with no warranty: roads
change, tracks close after rain, and the map can be wrong. Check before you rely on it.
'''


def env():
    """Settings from .env, as update.sh reads them."""
    out = {}
    try:
        for line in open(os.path.join(HERE, '.env')):
            m = re.match(r'\s*([A-Z_]+)=(.*)', line)
            if m:
                out[m[1]] = m[2].strip().strip('"\'')
    except FileNotFoundError:
        pass
    return out


def image():
    """The routing engine's image, from docker-compose.yml, so the build and the server always match."""
    for line in open(os.path.join(HERE, 'docker-compose.yml')):
        m = re.match(r'\s*image:\s*(\S*valhalla\S*)', line)
        if m:
            return m[1]
    sys.exit('No Valhalla image in docker-compose.yml')


def download(url, path):
    """Carries on from where it stopped. Returns the date the file was made."""
    with urllib.request.urlopen(urllib.request.Request(url, method='HEAD'), timeout=60) as r:
        size, made = int(r.headers['Content-Length']), r.headers['Last-Modified']
    stamp = path + '.made'
    if os.path.exists(path) and os.path.getsize(path) == size and open(stamp).read() == made:
        print(f'Already have {os.path.basename(path)}')
    else:
        if not os.path.exists(stamp) or open(stamp).read() != made:
            for p in (path, path + '.part'):
                if os.path.exists(p):
                    os.remove(p)
        open(stamp, 'w').write(made)
        part = path + '.part'
        while (have := os.path.getsize(part) if os.path.exists(part) else 0) < size:
            print(f'Downloading {url}: {have // 1048576} of {size // 1048576} MB', flush=True)
            try:
                req = urllib.request.Request(url, headers={'Range': f'bytes={have}-'} if have else {})
                with urllib.request.urlopen(req, timeout=120) as r, open(part, 'ab') as f:
                    shutil.copyfileobj(r, f, 1 << 20)
            except OSError as e:
                print(f'  dropped ({e}), carrying on', flush=True)
                time.sleep(10)
        os.rename(part, path)
    return datetime.datetime(*email.utils.parsedate(made)[:6]).date().isoformat()


def main():
    settings = env()
    ap = argparse.ArgumentParser(description='Builds the road network for Directions.')
    ap.add_argument('--region', default=settings.get('ATLAS_REGION', 'australia-oceania/australia'), help='a Geofabrik folder, like australia-oceania/australia')
    ap.add_argument('--pbf', help='an OpenStreetMap .osm.pbf file you already have')
    ap.add_argument('--date', help='with --pbf: the date of its data (YYYY-MM-DD), if not the date of the file')
    ap.add_argument('--install', action='store_true', help='put it in data/routes for this copy to use')
    ap.add_argument('--threads', type=int, default=min(4, os.cpu_count() or 4), help='how many to build with (default 4: more is quicker but needs more memory)')
    a = ap.parse_args()
    area = a.region.rstrip('/').split('/')[-1]
    name = settings.get('ATLAS_NAME') or area.replace('-', ' ').title()
    if shutil.which('docker') is None:
        sys.exit('Needs Docker')
    os.makedirs(WORK, exist_ok=True)
    pbf = os.path.join(WORK, f'{area}.osm.pbf')
    if a.pbf:
        shutil.copyfile(a.pbf, pbf) if os.path.abspath(a.pbf) != pbf else None
        osm = a.date or datetime.date.fromtimestamp(os.path.getmtime(a.pbf)).isoformat()
    else:
        osm = download(f'https://download.geofabrik.de/{a.region}-latest.osm.pbf', pbf)
    print(f'OpenStreetMap data of {osm}', flush=True)

    img = image()
    valhalla = img.rsplit(':', 1)[-1]
    out = os.path.join(WORK, 'out')
    shutil.rmtree(out, ignore_errors=True)
    os.makedirs(out)
    # admins: which side of the road people drive on, and each country's access rules. No time zones: they need
    # another download, and only matter for leaving at a set time
    steps = ' && '.join([
        'valhalla_build_config --mjolnir-tile-dir /work/tiles --mjolnir-tile-extract /work/out/tiles.tar --mjolnir-admin /work/admins.sqlite '
        f'--mjolnir-timezone /work/none.sqlite --mjolnir-concurrency {a.threads} > /work/build.json',
        f'valhalla_build_admins -c /work/build.json /work/{area}.osm.pbf',
        f'valhalla_build_tiles -c /work/build.json /work/{area}.osm.pbf',
        'valhalla_build_extract -c /work/build.json --overwrite',
        'rm -rf /work/tiles /work/*.bin',
    ])
    started = time.time()
    print(f'Building with {img}. This takes a while.', flush=True)
    subprocess.run(['docker', 'run', '--rm', '-v', f'{WORK}:/work', img, 'sh', '-c', steps], check=True)
    tiles = os.path.join(out, 'tiles.tar')
    if not os.path.exists(tiles) or os.path.getsize(tiles) < 1 << 20:
        sys.exit('The build made no road network')

    about = {'region': name, 'source': a.region, 'osm': osm, 'built': datetime.date.today().isoformat(),
             'release': osm[:7], 'valhalla': valhalla, 'size': os.path.getsize(tiles)}
    json.dump(about, open(os.path.join(out, 'routes.json'), 'w'))
    open(os.path.join(out, 'ABOUT-THE-ROUTES.txt'), 'w').write(NOTE.format(name=name, osm=osm, region=a.region, valhalla=valhalla))
    shutil.copyfile(os.path.join(out, 'ABOUT-THE-ROUTES.txt'), os.path.join(WORK, 'ABOUT-THE-ROUTES.txt'))  # the release notes
    pack = os.path.join(WORK, f'routes-{area}.tar.gz')
    with tarfile.open(pack, 'w:gz', compresslevel=6) as t:
        for f in ('tiles.tar', 'routes.json', 'ABOUT-THE-ROUTES.txt'):
            t.add(os.path.join(out, f), f)
    h = hashlib.sha256()
    with open(pack, 'rb') as f:
        while (c := f.read(1 << 22)):
            h.update(c)
    open(pack + '.sha256', 'w').write(f'{h.hexdigest()}  {os.path.basename(pack)}\n')
    print(f'Road network: {os.path.getsize(tiles) // 1048576} MB, packed into {os.path.basename(pack)} '
          f'({os.path.getsize(pack) // 1048576} MB) in {(time.time() - started) / 60:.0f} minutes', flush=True)

    if a.install:
        dest, new = os.path.join(HERE, 'data', 'routes'), os.path.join(HERE, 'data', 'routes.new')
        shutil.rmtree(new, ignore_errors=True)
        os.makedirs(new)
        for f in ('tiles.tar', 'routes.json', 'ABOUT-THE-ROUTES.txt'):
            shutil.move(os.path.join(out, f), os.path.join(new, f))
        shutil.rmtree(dest, ignore_errors=True)
        os.rename(new, dest)
        os.makedirs(os.path.join(HERE, 'data', 'places'), exist_ok=True)
        shutil.copyfile(os.path.join(dest, 'routes.json'), os.path.join(HERE, 'data', 'places', 'routes.json'))
        print('Installed in data/routes. Start it with: docker compose up -d')
    shutil.rmtree(out, ignore_errors=True)


if __name__ == '__main__':
    main()
