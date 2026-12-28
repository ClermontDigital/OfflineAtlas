/* Offline Atlas: maps saved on this device, for a phone or tablet that goes where the server can't be reached.
 *
 * "Save the map on screen" copies what the page needs into the browser's own storage (the Cache API): the page
 * itself, the lettering, the whole region down to zoom 7, and every piece of the map on screen down to street level.
 * web/sw.js then answers from that copy whenever the server doesn't. Browsers only allow this on a secure address
 * (https, or the computer the server runs on), which is what https.sh and web/trust.html are for.
 *
 * Saved: the map, the page, boat directions (they're worked out from the map), and the Finder's place names if
 * asked. Not saved: road directions (the routing engine is on the server), satellite pictures, road names and
 * street numbers in the Finder. */
const LIST = 'atlas-kept';                     // localStorage: what's saved, for the list
const SHELL = 'atlas-shell-', BASE = 'atlas-base', NAMES = 'atlas-names', AREA = 'atlas-area-';
const WHOLE = 7;                               // the whole region is kept down to this zoom
const DEEP = 14;                               // and a saved area down to this one, the map's deepest
const MOST = 9000;                             // pieces of map in one saved area: roughly 150 km across
const AT_ONCE = 6;
const RANGES = [0, 256, 512, 768, 1024, 1280, 7680, 7936, 8192, 8448, 9472, 9728];
const FONTS = ['noto_sans_regular', 'noto_sans_bold', 'libre_baskerville_regular_italic'];
const PAGE = ['./', 'index.html', 'trust.html', 'atlas.css', 'atlas.js', 'style.js', 'water.js', 'offline.js', 'manifest.webmanifest',
  'lib/load.mjs', 'lib/maplibre-gl.mjs', 'lib/maplibre-gl-worker.mjs', 'lib/maplibre-gl.css',
  'atlas.config.json', 'version.json', 'world.json', 'states.json', 'fonts/cinzel-latin-700-normal.woff2',
  'img/disc.svg', 'img/marble.png', 'img/stars.png', 'img/icon-192.png', 'img/icon-512.png', 'img/apple-touch-icon.png',
  'img/look-atlas.jpg', 'img/look-chart.jpg', 'img/look-night.jpg', 'img/look-satellite.jpg',
  'places/towns.json', 'places/edition.json', 'places/routes.json', 'places/numbers.json', 'places/https.json',
  'tiles/index.json', 'tiles/osm-vector/tiles.json'];
// fetched past sw.js and the browser's own cache, so what's saved is what the server has now
const DIRECT = { cache: 'no-store', headers: { 'x-atlas-direct': '1' } };

const here = (path) => new URL(path, location.href).href;
const col = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
const row = (lat, z) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z);
const span = ([w, s, e, n], z) => { const top = 2 ** z - 1, fit = (v) => Math.min(top, Math.max(0, v)); return [fit(col(w, z)), fit(row(n, z)), fit(col(e, z)), fit(row(s, z))]; };
/* How many pieces of map cover these edges between two zooms, and their addresses. */
export function pieces(edges, from, to) {
  let n = 0; for (let z = from; z <= to; z++) { const [x0, y0, x1, y1] = span(edges, z); n += (x1 - x0 + 1) * (y1 - y0 + 1); }
  return n;
}
function* addresses(edges, from, to) {
  for (let z = from; z <= to; z++) { const [x0, y0, x1, y1] = span(edges, z); for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) yield here(`tiles/osm-vector/${z}/${x}/${y}`); }
}
const size = (bytes) => (bytes < 1048576 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : bytes < 1048576 * 1024 ? `${Math.round(bytes / 1048576)} MB` : `${(bytes / 1073741824).toFixed(1)} GB`);

export class KeepError extends Error { constructor(why) { super(why); this.why = why; } }

/* A fetch past sw.js that gives up after 20 seconds, or as soon as `halt` is switched. */
async function ask(url, halt) {
  const mine = new AbortController(), timer = setTimeout(() => mine.abort(), 20000), off = () => mine.abort();
  halt?.addEventListener('abort', off);
  try { return halt?.aborted ? null : await fetch(url, { ...DIRECT, signal: mine.signal }); } catch { return null; }
  finally { clearTimeout(timer); halt?.removeEventListener('abort', off); }
}
/* Puts something in a cache, and says which kind of trouble it was when the browser won't. */
async function put(cache, url, answer) {
  try { await cache.put(url, answer); } catch (e) { throw new KeepError(e?.name === 'QuotaExceededError' ? 'full' : 'storage'); }
}

/* Copies a list of addresses into a cache, a few at a time. Carries on from what's already there unless `again`.
 * `tell(done, total, bytes)` is called as it goes. Switching `halt` (an AbortSignal) stops it, and so does the first
 * thing that goes wrong: nothing is left running behind an error. */
async function copy(into, list, { again = false, halt = null, tell = () => {}, optional = false } = {}) {
  const cache = await caches.open(into).catch(() => { throw new KeepError('storage'); });
  const have = again ? new Set() : new Set((await cache.keys()).map((r) => r.url));
  const stop = new AbortController(), ended = () => stop.abort();
  if (halt?.aborted) throw new KeepError('stopped');
  halt?.addEventListener('abort', ended);
  let done = 0, bytes = 0, next = 0;
  const one = async (url) => {
    if (have.has(url)) return;
    for (let go = 0; ; go++) {
      if (stop.signal.aborted) throw new KeepError('stopped');
      const res = await ask(url, stop.signal);
      if (stop.signal.aborted) throw new KeepError('stopped');
      // 204 is the server saying this piece of map is empty (open sea, say): that's kept too, so it isn't asked for again
      if (res && res.status === 204) return put(cache, url, new Response(null, { status: 204 }));
      if (res && res.ok) {
        const body = await res.arrayBuffer().catch(() => null);
        if (body) { await put(cache, url, new Response(body, { headers: { 'Content-Type': res.headers.get('Content-Type') || 'application/octet-stream' } })); bytes += body.byteLength; return; }
      } else if (res && (res.status === 404 || optional)) return;
      if (go >= 3) throw new KeepError('server');
      await new Promise((r) => setTimeout(r, 1500 * (go + 1)));
    }
  };
  const worker = async () => { while (next < list.length && !stop.signal.aborted) { const url = list[next++]; await one(url); done++; tell(done, list.length, bytes); } };
  try { await Promise.all(Array.from({ length: Math.min(AT_ONCE, list.length) }, () => worker().catch((e) => { stop.abort(); throw e; }))); }
  finally { halt?.removeEventListener('abort', ended); }
  if (halt?.aborted) throw new KeepError('stopped');
  return bytes;
}

/* Everything the page itself is made of: the fixed list above, plus whatever this page has actually loaded, so a file
 * added to the atlas later isn't forgotten here. */
function pageFiles() {
  const mine = performance.getEntriesByType('resource').map((r) => r.name).filter((u) => {
    if (!u.startsWith(location.origin + '/')) return false;
    const { pathname, search } = new URL(u);
    return !search && !/^\/(tiles\/[^/]+\/\d|routes\/|places\/(roads|streets|places\.tsv))/.test(pathname) && !pathname.endsWith('/sw.js');
  });
  const lettering = FONTS.flatMap((f) => RANGES.map((r) => `glyphs/${f}/${r}-${r + 255}.pbf`));
  return [...new Set([...PAGE, ...lettering].map(here).concat(mine))];
}

const list = () => { try { return JSON.parse(localStorage.getItem(LIST)) || []; } catch { return []; } };
const remember = (areas) => { try { localStorage.setItem(LIST, JSON.stringify(areas)); } catch { /* private browsing */ } };

/* Sets up the "On this device" part of the Maps panel. `away` is true when the page itself came from what's saved. */
export async function keeping({ map, cfg, edition, version, away, $, notice, day }) {
  const box = $('keep'), say = (t) => { $('keep-say').textContent = t; };
  const can = isSecureContext && 'serviceWorker' in navigator && 'caches' in self;
  box.hidden = false;
  if (!can) {
    // a plain http address: point at the page that says how to get to the secure one
    const https = await fetch('places/https.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    $('keep-save').hidden = true; $('keep-names-row').hidden = true;
    if (https) { say('To keep maps on this phone or tablet for when it\'s away from the atlas, open the atlas at its secure address. It takes a few minutes, once.'); const a = $('keep-how'); a.hidden = false; a.href = 'trust.html'; }
    else say('Maps can be kept on a phone or tablet for when it\'s away from the atlas, once whoever runs this atlas gives it a secure address. The README says how.');
    return { draw() {} };
  }

  let areas = list(), busy = null, asked = null, weighing = false, quiet = null;
  // what's listed but gone (the browser clears storage it needs back) isn't saved any more
  let there;
  try { there = new Set(await caches.keys()); } catch { $('keep-save').hidden = true; $('keep-names-row').hidden = true; say('This browser won\'t keep maps here. In a private window nothing can be kept.'); return { draw() {} }; }
  if (areas.some((a) => !there.has(AREA + a.id))) { areas = areas.filter((a) => there.has(AREA + a.id)); remember(areas); }

  const worker = async () => { await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; };
  const edges = () => { const b = map.getBounds(), [W, S, E, N] = cfg.bounds; return [Math.max(W, b.getWest()), Math.max(S, b.getSouth()), Math.min(E, b.getEast()), Math.min(N, b.getNorth())]; };
  const nearest = ([w, s, e, n]) => {
    const lon = (w + e) / 2, lat = (s + n) / 2; let best = null, d = Infinity;
    for (const f of cfg.towns?.features || []) { const [x, y] = f.geometry.coordinates; if (x < w || x > e || y < s || y > n) continue; const k = (x - lon) ** 2 + (y - lat) ** 2 - (f.properties.capital ? 1 : 0) - Math.min(f.properties.pop || 0, 500000) / 5e6; if (k < d) { d = k; best = f.properties.name; } }
    return best ? `Around ${best}` : `Map at ${Math.abs(lat).toFixed(2)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(lon).toFixed(2)}° ${lon < 0 ? 'W' : 'E'}`;
  };

  /* --- the outlines of what's saved, on the map --- */
  const draw = () => {
    const data = { type: 'FeatureCollection', features: areas.map((a) => { const [w, s, e, n] = a.edges; return { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[w, s], [e, s], [e, n], [w, n], [w, s]] } }; }) };
    if (map.getSource('kept')) return map.getSource('kept').setData(data);
    if (!map.isStyleLoaded() && !map.getStyle()) return;
    map.addSource('kept', { type: 'geojson', data });
    map.addLayer({ id: 'kept', type: 'line', source: 'kept', minzoom: 4, paint: { 'line-color': '#0e6f7a', 'line-width': 2, 'line-dasharray': [3, 2], 'line-opacity': 0.8 } });
  };

  const room = async () => {
    const e = await navigator.storage?.estimate?.().catch(() => null);
    $('keep-room').textContent = areas.length && e?.usage ? `Saved maps take up ${size(e.usage)} on this device.${e.quota && e.usage > e.quota * 0.7 ? ' That\'s most of what this browser allows.' : ''}` : '';
    // an iPhone clears a website's storage after a week unused, unless the site is on the Home Screen, and the Home
    // Screen app has storage of its own: so that's where to save
    const apple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    $('keep-tip').hidden = !(apple && !navigator.standalone);
  };

  const show = () => {
    $('keep-list').replaceChildren(...areas.map((a) => {
      const li = document.createElement('li'), b = document.createElement('b'), small = document.createElement('small'), tools = document.createElement('span');
      b.textContent = a.name;
      small.textContent = a.done ? [size(a.bytes), `saved ${day(a.date)}`, a.names && 'with place names', a.map && edition?.map && a.map < edition.map && 'older than the server\'s map'].filter(Boolean).join(', ') : a.bytes ? `Stopped part way, ${size(a.bytes)} so far` : 'Stopped before any of it was saved';
      const button = (label, fn) => { const x = document.createElement('button'); x.type = 'button'; x.textContent = label; x.disabled = (label !== 'Show' && (!!busy || weighing)) || (away && label !== 'Show' && label !== 'Remove'); x.addEventListener('click', fn); tools.append(x); };
      button('Show', () => map.fitBounds([[a.edges[0], a.edges[1]], [a.edges[2], a.edges[3]]], { padding: 30, duration: 600 }));
      button(a.done ? 'Update' : 'Carry on', () => save(a, a.done));
      button('Remove', () => remove(a));
      li.append(b, small, tools); return li;
    }));
    $('keep-save').disabled = !!busy || weighing || away; $('keep-names').disabled = !!busy || away;
    draw(); room();
  };

  /* Nothing saved any more: hand the room back and leave the browser as it was. */
  async function forget() {
    quiet?.abort();
    for (const k of await caches.keys()) if (k.startsWith('atlas-')) await caches.delete(k);
    for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
  }
  async function remove(a) {
    await caches.delete(AREA + a.id);
    areas = areas.filter((x) => x.id !== a.id); remember(areas);
    // away from the atlas the page itself has to stay saved, or it couldn't be opened again: that's tidied up
    // the next time it opens with the atlas in reach
    if (!areas.length && !away) await forget();
    say(`${a.name} is off this device.`); show();
  }

  /* The page, the lettering and the whole region at a distance: saved once, and again when the atlas or its map is
   * updated. The page goes into a cache of its own per version and the old one is only dropped once the new one is
   * complete, so what opens away from the atlas is never half of one version and half of another. */
  async function basics(job) {
    const want = `${version || 'x'}-${edition?.map || 'x'}`, stamp = here('saved-version');
    const shells = (await caches.keys()).filter((k) => k.startsWith(SHELL));
    const whole = await caches.open(SHELL + want).then((c) => c.match(stamp)).then((r) => !!r).catch(() => false);
    if (!whole) {
      await caches.delete(SHELL + want);
      await copy(SHELL + want, pageFiles(), { again: true, optional: true, ...job });
      await put(await caches.open(SHELL + want), stamp, new Response(want));
    }
    for (const k of shells) if (k !== SHELL + want) await caches.delete(k);
    // the region at a distance belongs to one map: when the server has a newer one, fetch it all again
    const base = await caches.open(BASE), of = here('saved-map'), had = await base.match(of).then((r) => r?.text()).catch(() => null);
    const newer = had !== null && had !== (edition?.map || '');
    await copy(BASE, [...addresses(cfg.bounds, 0, WHOLE)], { ...job, again: newer });
    await put(base, of, new Response(edition?.map || ''));
  }

  async function save(a, again = false) {
    if (busy) return;
    const halt = new AbortController(); busy = { stop: () => halt.abort() }; quiet?.abort();
    $('keep-ask').hidden = true; $('keep-going').hidden = false; $('keep-bar').removeAttribute('value'); say(`Saving ${a.name}.`); show();
    const job = { halt: halt.signal };
    try {
      await navigator.storage?.persist?.().catch(() => {});
      await worker();
      if (!areas.includes(a)) { areas.push(a); }
      // an Update that's stopped part way has to finish as an Update, or old pieces would pass for new
      if (again) { a.bytes = 0; a.done = false; a.redo = true; }
      again = !!a.redo;
      remember(areas);
      await basics(job);
      const all = [...addresses(a.edges, WHOLE + 1, DEEP)];
      // what's been fetched is counted as it goes, so an area stopped part way still knows its size
      let last = 0, got = 0; const before = a.bytes;
      try {
        await copy(AREA + a.id, all, { ...job, again, tell: (done, total, bytes) => {
          got = bytes; $('keep-bar').max = total; $('keep-bar').value = done;
          if (done - last >= 25 || done === total) { last = done; $('keep-count').textContent = `${Math.round((done / total) * 100)}%, ${size(before + bytes)}`; }
        } });
      } finally { a.bytes = before + got; }
      if ($('keep-names').checked || a.names) { say('Saving the place names.'); $('keep-bar').removeAttribute('value'); await copy(NAMES, [here('places/places.tsv')], { ...job, again }); a.names = true; }
      a.done = true; delete a.redo; a.date = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10); a.map = edition?.map || '';
      say(`${a.name} is saved on this device.`);
    } catch (e) {
      const why = e instanceof KeepError ? e.why : 'storage';
      if (why === 'storage' && !(e instanceof KeepError)) console.error(e);
      say({ stopped: `Stopped. What was saved of ${a.name} is kept: Carry on finishes it.`,
        server: 'The atlas stopped answering part way. Carry on finishes it when the atlas is back.',
        full: 'This device is out of room for saved maps. Remove one, or save a smaller area.',
        storage: 'This browser wouldn\'t save the map. In a private window nothing can be kept.' }[why]);
    }
    remember(areas); busy = null; $('keep-going').hidden = true; $('keep-count').textContent = ''; show();
  }

  /* How big the map on screen would be: a few pieces from each zoom are weighed, and the rest reckoned from those. */
  async function weigh(e) {
    let bytes = 0;
    for (let z = WHOLE + 1; z <= DEEP; z++) {
      const [x0, y0, x1, y1] = span(e, z), n = (x1 - x0 + 1) * (y1 - y0 + 1), picks = [];
      for (let i = 0; i < Math.min(10, n); i++) picks.push(here(`tiles/osm-vector/${z}/${x0 + Math.floor(Math.random() * (x1 - x0 + 1))}/${y0 + Math.floor(Math.random() * (y1 - y0 + 1))}`));
      const got = await Promise.all(picks.map((u) => ask(u).then((r) => (r?.ok ? r.arrayBuffer() : new ArrayBuffer(0))).then((b) => b.byteLength).catch(() => 0)));
      bytes += (got.reduce((s, v) => s + v, 0) / got.length) * n;
    }
    return bytes;
  }

  $('keep-save').addEventListener('click', async () => {
    if (busy) return;
    const e = edges();
    if (e[0] >= e[2] || e[1] >= e[3]) return say(`Move the map over ${cfg.region} first.`);
    const n = pieces(e, WHOLE + 1, DEEP);
    if (n > MOST) return say('That\'s too much map to keep in one go. Zoom in until the screen shows about a town and its district, then save. You can save as many areas as you like.');
    weighing = true; show(); say('Working out how big that is.');
    const bytes = await weigh(e), first = !(await caches.has(BASE).catch(() => false));
    weighing = false; show();
    if (busy) return;
    asked = { id: Date.now().toString(36), name: nearest(e), edges: e.map((v) => +v.toFixed(5)), bytes: 0, done: false, names: false };
    say(''); $('keep-ask-what').textContent = `${asked.name}: about ${size(bytes)}${$('keep-names').checked && !areas.some((a) => a.names) ? ', plus 9 MB of place names' : ''}.${first ? ` The first time adds about 13 MB, for the atlas itself and the whole of ${cfg.region} at a distance.` : ''}`;
    $('keep-ask').hidden = false;
  });
  $('keep-yes').addEventListener('click', () => { if (asked) save(asked); asked = null; });
  $('keep-no').addEventListener('click', () => { asked = null; $('keep-ask').hidden = true; });
  $('keep-stop').addEventListener('click', () => busy?.stop());

  if (away) say('Away from the atlas: this is the map saved on this device. Saving more needs the atlas.');
  else if (areas.length) {
    // keep the saved page and the region in step with the server's, without anyone asking
    quiet = new AbortController();
    worker().then(() => basics({ halt: quiet.signal })).catch(() => {});
  } else if (navigator.serviceWorker.controller || [...there].some((k) => k.startsWith('atlas-'))) forget().catch(() => {});
  show();
  return { draw, count: () => areas.length };
}
