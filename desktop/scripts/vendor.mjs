// Fetches the programs the desktop app carries, for the computer this runs on, into desktop/vendor:
//   python/       Python 3.12 (python-build-standalone) with Valhalla 3.9.3 for directions, and certifi
//   versatiles/   the VersaTiles map server, the same version as the Docker copy
// Every download is checked against its published SHA-256. Run: npm run vendor
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VENDOR = path.join(HERE, '..', 'vendor'), CACHE = path.join(HERE, '..', '.cache');
const PYTHON = { release: '20261215', version: '3.12.16' };
const VALHALLA = '3.9.3';
// keep in step with the image in docker-compose.yml
const VERSATILES = (fs.readFileSync(path.join(HERE, '..', '..', 'docker-compose.yml'), 'utf8').match(/versatiles\/versatiles:(v[\d.]+)/) || [])[1];
const WIN = process.platform === 'win32';
const key = `${process.platform}-${process.arch}`;
const TARGETS = {
  'darwin-arm64': { python: 'aarch64-apple-darwin', versatiles: 'macos-aarch64' },
  'win32-x64': { python: 'x86_64-pc-windows-msvc', versatiles: 'windows-x86_64' },
};
const t = TARGETS[key];
if (!t) { console.error(`The desktop app is built for Apple silicon Macs and 64-bit Windows, not ${key}: Valhalla has no build for it.`); process.exit(1); }
if (!VERSATILES) { console.error('No VersaTiles version in docker-compose.yml'); process.exit(1); }

async function download(url, file) {
  if (fs.existsSync(file)) return file;
  console.log('Downloading', url);
  const r = await fetch(url, { headers: { 'User-Agent': 'OfflineAtlas-build' } });
  if (!r.ok) throw new Error(`${r.status} for ${url}`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.part', Buffer.from(await r.arrayBuffer()));
  fs.renameSync(file + '.part', file);
  return file;
}
const text = async (url) => { const r = await fetch(url, { headers: { 'User-Agent': 'OfflineAtlas-build' } }); if (!r.ok) throw new Error(`${r.status} for ${url}`); return r.text(); };
const sha = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function check(file, want) {
  const got = sha(file);
  if (got !== want) { fs.rmSync(file); throw new Error(`${path.basename(file)}: checksum ${got} isn't ${want}`); }
}
// both a Mac and Windows 10 or later come with a tar that unpacks .tar.gz (on Windows, its own one: Git's GNU tar
// takes C:\ for a remote computer)
const TAR = WIN ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
const untar = (file, dir) => { fs.mkdirSync(dir, { recursive: true }); execFileSync(TAR, ['-xzf', file, '-C', dir], { stdio: 'inherit' }); };

async function python() {
  const dir = path.join(VENDOR, 'python');
  const name = `cpython-${PYTHON.version}+${PYTHON.release}-${t.python}-install_only_stripped.tar.gz`;
  const base = `https://github.com/astral-sh/python-build-standalone/releases/download/${PYTHON.release}`;
  const file = await download(`${base}/${encodeURIComponent(name)}`, path.join(CACHE, name));
  const sums = await text(`${base}/SHA256SUMS`);
  const want = sums.split('\n').find((l) => l.trim().endsWith(name))?.split(/\s+/)[0];
  if (!want) throw new Error(`No checksum for ${name}`);
  check(file, want);
  fs.rmSync(dir, { recursive: true, force: true });
  untar(file, VENDOR); // unpacks into vendor/python
  const exe = WIN ? path.join(dir, 'python.exe') : path.join(dir, 'bin', 'python3');
  const pip = (...a) => execFileSync(exe, ['-m', 'pip', '--disable-pip-version-check', '--no-cache-dir', ...a], { stdio: 'inherit' });
  pip('install', '--only-binary=:all:', '--no-compile', `pyvalhalla==${VALHALLA}`, 'certifi');
  // pip itself, tests, the GUI toolkit and Valhalla's tile-building programs aren't needed to run the atlas
  pip('uninstall', '-y', 'pip');
  const lib = WIN ? path.join(dir, 'Lib') : path.join(dir, 'lib', 'python3.12');
  for (const d of ['test', 'idlelib', 'tkinter', 'turtledemo', 'ensurepip', 'lib2to3', 'pydoc_data', path.join('site-packages', 'valhalla', 'bin')]) fs.rmSync(path.join(lib, d), { recursive: true, force: true });
  for (const d of WIN ? ['tcl', 'Scripts', 'include'] : ['include', path.join('lib', 'tcl8.6'), path.join('lib', 'tk8.6'), path.join('lib', 'itcl4.2.4'), path.join('lib', 'thread2.8.9')]) fs.rmSync(path.join(dir, d), { recursive: true, force: true });
  if (!WIN) for (const f of fs.readdirSync(path.join(dir, 'lib'))) if (/^lib(tcl|tk)/.test(f)) fs.rmSync(path.join(dir, 'lib', f), { force: true });
  // only python itself in bin: the other launchers point at the computer Python was built on
  if (!WIN) for (const f of fs.readdirSync(path.join(dir, 'bin'))) if (!/^python3?(\.\d+)?$/.test(f)) fs.rmSync(path.join(dir, 'bin', f), { force: true });
  const dynload = WIN ? path.join(dir, 'DLLs') : path.join(lib, 'lib-dynload');
  for (const f of fs.readdirSync(dynload)) if (/^(_tkinter|tcl\d|tk\d)/.test(f)) fs.rmSync(path.join(dynload, f), { force: true });
  const v = execFileSync(exe, ['-B', '-s', '-E', '-c', 'import valhalla, certifi, sqlite3, ssl; print(valhalla.__version__)'], { encoding: 'utf8' }).trim();
  console.log(`Python ${PYTHON.version} with Valhalla ${v}`);
}

async function versatiles() {
  const dir = path.join(VENDOR, 'versatiles');
  const name = `versatiles-${t.versatiles}.tar.gz`;
  const base = `https://github.com/versatiles-org/versatiles-rs/releases/download/${VERSATILES}`;
  const file = await download(`${base}/${name}`, path.join(CACHE, `${VERSATILES}-${name}`));
  check(file, (await text(`${base}/${name}.sha256`)).trim().split(/\s+/)[0]);
  fs.rmSync(dir, { recursive: true, force: true });
  untar(file, dir);
  const exe = path.join(dir, WIN ? 'versatiles.exe' : 'versatiles');
  if (!fs.existsSync(exe)) throw new Error(`No ${path.basename(exe)} in ${name}: ${fs.readdirSync(dir).join(', ')}`);
  if (!WIN) fs.chmodSync(exe, 0o755);
  console.log(execFileSync(exe, ['--version'], { encoding: 'utf8' }).trim());
}

await python();
await versatiles();
fs.writeFileSync(path.join(VENDOR, 'vendor.json'), JSON.stringify({ platform: key, python: PYTHON, valhalla: VALHALLA, versatiles: VERSATILES }, null, 2));
