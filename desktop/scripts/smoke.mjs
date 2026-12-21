// Checks the desktop app's helpers on this computer: the bundled Python and Valhalla, VersaTiles, the data manager,
// the map server and the directions server. CI runs it on macOS and Windows before and after packaging.
//
//   node scripts/smoke.mjs [--data DIR] [--root RESOURCES --packaged] [--skip-download]
//
// It downloads the small parts only (place names, the road network for directions, street numbers), so it doesn't
// need the 2.8 GB map. --root points it at a packaged app's resources folder to check what ships.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const sidecars = require('../sidecars.js');
const HERE = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
const root = path.resolve(opt('--root', HERE));
const packaged = args.includes('--packaged');
const data = path.resolve(opt('--data', path.join(HERE, '.cache', 'smoke-data')));
const runDir = path.join(data, '..', 'smoke-run');
const paths = sidecars.locate(root, packaged);

let failures = 0;
const ok = (what) => console.log(`ok   ${what}`);
const bad = (what, why) => { failures += 1; console.log(`FAIL ${what}: ${why}`); };
const check = (what, cond, why = '') => (cond ? ok(what) : bad(what, why));

for (const [name, file] of Object.entries(paths)) check(`${name} is there`, fs.existsSync(file), file);

// the bundled Python has what the app needs, and nothing from this computer's own Python
const py = spawnSync(paths.python, ['-B', '-s', '-E', '-c', 'import sys, ssl, sqlite3, zipfile, tarfile, certifi, valhalla; print(sys.version.split()[0], valhalla.__version__, sys.prefix)'], { encoding: 'utf8' });
check('Python imports Valhalla', py.status === 0, py.stderr || py.error);
if (py.status === 0) console.log(`     Python ${py.stdout.trim()}`);

const vt = spawnSync(paths.versatiles, ['--version'], { encoding: 'utf8' });
check('VersaTiles runs', vt.status === 0, vt.stderr || vt.error);
if (vt.status === 0) console.log(`     ${vt.stdout.trim()}`);

// the data manager: place names, then the two downloads from the pre-releases
if (!args.includes('--skip-download')) {
  fs.mkdirSync(data, { recursive: true });
  // just the steps that don't need the map
  const r = spawnSync(paths.python, ['-B', '-s', '-E', path.join(paths.scripts, 'atlas_data.py'), 'update', '--data', data, '--web', paths.web,
    '--roads', paths.roads, '--versatiles', paths.versatiles, '--want', 'routes,numbers', '--only', 'places,routes,numbers'], { encoding: 'utf8', maxBuffer: 64 << 20 });
  const out = r.stdout.trim().split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return { raw: l }; } });
  const end = out.findLast((l) => l.finished);
  for (const l of out) if (l.error || l.ready || l.raw) console.log('     ' + JSON.stringify(l));
  check('data manager finished', end && end.failed.length === 0, end ? `failed: ${end.failed.join(', ')}` : (r.stderr || 'no end line').slice(-2000));
}
check('place names', fs.existsSync(path.join(data, 'places', 'places.tsv')));
check('road network', fs.existsSync(path.join(data, 'routes', 'tiles.tar')));
check('street numbers', fs.existsSync(path.join(data, 'numbers.mbtiles')));

const st = await sidecars.status({ paths, data });
check('status reads the folder', st.routes && st.numbers && st.free > 0, JSON.stringify(st));

// the directions server answers the way the page asks: Dubbo to Orange is about 151 km by road
let routes = null, map = null;
try {
  routes = await sidecars.startRoutes({ paths, data, preferred: 47196, log: path.join(runDir, 'routes.log') });
  check('directions server started', routes, 'no road network');
  if (routes) {
    const body = { locations: [{ lat: -32.2569, lon: 148.6011 }, { lat: -33.2833, lon: 149.1 }], costing: 'auto', units: 'kilometers' };
    const res = await sidecars.get(`${routes.url}/route?json=${encodeURIComponent(JSON.stringify(body))}`, 60000);
    const km = res.status === 200 ? JSON.parse(res.body).trip.summary.length : 0;
    check('Dubbo to Orange by car', km > 140 && km < 165, `${res.status} ${km} km ${res.body.slice(0, 300)}`);
    if (km) console.log(`     ${km.toFixed(1)} km`);
    const sea = await sidecars.get(`${routes.url}/route?json=${encodeURIComponent(JSON.stringify({ locations: [{ lat: -32.2569, lon: 148.6011 }, { lat: -40, lon: 160 }], costing: 'auto' }))}`, 60000);
    check('Valhalla errors come back as JSON', sea.status >= 400 && JSON.parse(sea.body).error_code, `${sea.status} ${sea.body.slice(0, 300)}`);
    if (sea.status >= 400) console.log(`     ${sea.body.slice(0, 120)}`);
  }
  sidecars.setRoutes(data, routes?.url, true);
  const ed = JSON.parse(fs.readFileSync(path.join(data, 'places', 'edition.json'), 'utf8'));
  check('edition.json says where directions are', ed.routesUrl === routes?.url && ed.app === true, JSON.stringify(ed));

  // the map server serves the page and the place files, with or without the map itself
  map = await sidecars.startMap({ paths, data, runDir, preferred: 47195, log: path.join(runDir, 'map.log') });
  for (const [what, file] of [['the page', 'index.html'], ['the settings', 'atlas.config.json'], ['the place files', 'places/edition.json'], ['the list of maps', 'tiles/index.json']]) {
    const res = await sidecars.get(map.url + file).catch((e) => ({ status: 0, body: String(e) }));
    check(`map server serves ${what}`, res.status === 200, `${res.status} ${res.body.slice(0, 200)}`);
  }
  if (fs.existsSync(path.join(data, 'numbers.mbtiles'))) {
    const idx = await sidecars.get(map.url + 'tiles/index.json');
    check('street numbers are served', idx.body.includes('numbers'), idx.body);
  }
} catch (e) {
  bad('servers', e.stack || e);
  for (const f of ['routes.log', 'map.log']) { try { console.log(fs.readFileSync(path.join(runDir, f), 'utf8').slice(-3000)); } catch { /* none */ } }
} finally {
  sidecars.stop(routes); sidecars.stop(map);
}

console.log(failures ? `\n${failures} failed` : '\nall good');
process.exit(failures ? 1 : 0);
