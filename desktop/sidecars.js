// The programs the desktop app runs beside its window: VersaTiles for the map, and Valhalla (through the bundled
// Python) for directions, both only reachable from this computer. Also used by scripts/smoke.mjs, so no Electron here.
const fs = require('fs'), path = require('path'), net = require('net'), http = require('http'), { spawn } = require('child_process');

const WIN = process.platform === 'win32';

// where everything is: in the repo while developing, in the app's resources once it's packaged
function locate(root, packaged) {
  const vendor = path.join(root, 'vendor');
  return {
    web: packaged ? path.join(root, 'web') : path.join(root, '..', 'web'),
    scripts: packaged ? path.join(root, 'python-app') : path.join(root, 'python'),
    roads: packaged ? path.join(root, 'python-app', 'roads.py') : path.join(root, '..', 'roads.py'),
    python: WIN ? path.join(vendor, 'python', 'python.exe') : path.join(vendor, 'python', 'bin', 'python3'),
    versatiles: path.join(vendor, 'versatiles', WIN ? 'versatiles.exe' : 'versatiles'),
  };
}

// the same port each time when it's free, so the page keeps its settings (they belong to its address)
function port(preferred) {
  const tryOne = (p) => new Promise((ok) => {
    const s = net.createServer().once('error', () => ok(0)).listen(p, '127.0.0.1', () => { const got = s.address().port; s.close(() => ok(got)); });
  });
  return tryOne(preferred).then((p) => p || tryOne(0));
}

function get(url, timeout = 3000) {
  return new Promise((ok, fail) => {
    const req = http.get(url, (res) => { let body = ''; res.setEncoding('utf8'); res.on('data', (d) => (body += d)); res.on('end', () => ok({ status: res.statusCode, body })); });
    req.on('error', fail); req.setTimeout(timeout, () => req.destroy(new Error('timeout')));
  });
}

async function waitFor(url, child, seconds) {
  const until = Date.now() + seconds * 1000;
  while (Date.now() < until) {
    if (child.exitCode !== null) throw new Error(`stopped (${child.exitCode})`);
    try { if ((await get(url)).status === 200) return; } catch { /* not yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('took too long to start');
}

// each helper gets a process group of its own on a Mac, so stopping it stops whatever it started too
function run(file, args, { log, env } = {}) {
  const child = spawn(file, args, { windowsHide: true, detached: !WIN, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  if (log) {
    fs.mkdirSync(path.dirname(log), { recursive: true });
    const out = fs.createWriteStream(log, { flags: 'a' });
    out.write(`\n--- ${new Date().toISOString()} ${path.basename(file)} ${args.join(' ')}\n`);
    child.stdout.pipe(out); child.stderr.pipe(out);
  } else { child.stdout.resume(); child.stderr.resume(); }
  return child;
}

// the extras are served when they've been downloaded and left out when they haven't, as on a NAS
async function startMap({ paths, data, runDir, preferred = 47095, log }) {
  const p = await port(preferred), places = path.join(data, 'places');
  const tiles = [['osm-vector', 'osm-vector.mbtiles'], ['satellite', 'satellite.versatiles'], ['numbers', 'numbers.mbtiles']]
    .filter(([, f]) => fs.existsSync(path.join(data, f))).map(([name, f]) => ({ name, src: path.join(data, f) }));
  // JSON is YAML too, and it quotes Windows paths properly
  const config = {
    server: { ip: '127.0.0.1', port: p, cache_control: 'public, max-age=86400', minimal_recompression: true },
    static: [{ src: paths.web }, { src: places, prefix: '/places' }],
    tiles,
  };
  fs.mkdirSync(runDir, { recursive: true });
  const file = path.join(runDir, 'server.yaml');
  fs.writeFileSync(file, JSON.stringify(config, null, 2));
  const child = run(paths.versatiles, ['serve', '--config', file], { log });
  await waitFor(`http://127.0.0.1:${p}/index.html`, child, 30);
  return { child, port: p, url: `http://127.0.0.1:${p}/` };
}

async function startRoutes({ paths, data, preferred = 47096, log }) {
  const routes = path.join(data, 'routes');
  if (!fs.existsSync(path.join(routes, 'tiles.tar'))) return null;
  const p = await port(preferred);
  const child = run(paths.python, ['-B', '-s', '-E', path.join(paths.scripts, 'routes_server.py'), '--routes', routes, '--port', String(p)], { log });
  await waitFor(`http://127.0.0.1:${p}/status`, child, 60);
  return { child, port: p, url: `http://127.0.0.1:${p}` };
}

// runs the data manager, handing each line it prints to onLine as an object
function runData({ paths, data, want = [], force = false, version = '', onLine, log }) {
  const args = ['-B', '-s', '-E', path.join(paths.scripts, 'atlas_data.py'), 'update', '--data', data, '--web', paths.web, '--roads', paths.roads,
    '--versatiles', paths.versatiles, '--want', want.join(','), '--version', version, ...(force ? ['--force'] : [])];
  const child = spawn(paths.python, args, { windowsHide: true, detached: !WIN, stdio: ['ignore', 'pipe', 'pipe'] });
  const out = log ? fs.createWriteStream(log, { flags: 'a' }) : null;
  let rest = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d) => {
    rest += d; const lines = rest.split('\n'); rest = lines.pop();
    for (const line of lines) { if (!line.trim()) continue; try { onLine(JSON.parse(line)); } catch { out?.write(line + '\n'); } }
  });
  child.stderr.on('data', (d) => out?.write(d));
  const done = new Promise((ok) => child.on('close', (code) => { out?.end(); ok(code); }));
  return { child, done };
}

// asks the data manager what's in a folder
function status({ paths, data }) {
  return new Promise((ok) => {
    const child = spawn(paths.python, ['-B', '-s', '-E', path.join(paths.scripts, 'atlas_data.py'), 'status', '--data', data], { windowsHide: true });
    let body = '';
    child.stdout.on('data', (d) => (body += d));
    child.on('error', () => ok({}));
    child.on('close', () => { try { ok(JSON.parse(body.trim().split('\n').pop())); } catch { ok({}); } });
  });
}

// tells the page where the routing engine is this time
function setRoutes(data, url, inApp = false) {
  const file = path.join(data, 'places', 'edition.json');
  let e = {};
  try { e = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* none yet */ }
  e.routesUrl = url || ''; e.routesPort = url ? url.split(':').pop() : ''; e.app = inApp;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(e));
}

// stops a helper and anything it started (the data manager runs roads.py and VersaTiles)
function stop(side) {
  const child = side?.child;
  if (!child || child.exitCode !== null || child.signalCode) return;
  try {
    if (WIN) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    else process.kill(-child.pid, 'SIGTERM');
  } catch { child.kill(); }
}

module.exports = { locate, startMap, startRoutes, runData, status, setRoutes, stop, get };
