/* Offline Atlas: the page. No outside requests: everything comes from this server. */
(async () => {
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const embed = params.has('embed');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // always ask the server: it lets browsers keep the list of maps for a month, which would hide one that's been added since
  const json = (url) => fetch(url, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  // is the server there? When maps are saved on this device (offline.js) the page opens without it
  const reach = () => { const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 4000); return fetch('version.json?live', { cache: 'no-store', signal: stop.signal }).then((r) => r.ok).catch(() => false).finally(() => clearTimeout(timer)); };
  const reached = reach();
  const [cfg, towns, tiles, app, edition, routing, live] = await Promise.all([...['atlas.config.json', 'places/towns.json', 'tiles/index.json', 'version.json', 'places/edition.json', 'places/routes.json'].map(json), reached]);
  const away = !live && !!navigator.serviceWorker?.controller;
  const numbered = !away && tiles?.includes('numbers') ? await json('places/numbers.json') : null;
  cfg.towns = towns; cfg.numbers = !!numbered;
  const [W, S, E, N] = cfg.bounds;
  const cell = cfg.cell;
  const cols = Math.ceil((E - W) / cell), rows = Math.ceil((N - S) / cell);

  const letter = (i) => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26));
  const gridRef = (lon, lat) => {
    const c = Math.floor((lon - W) / cell), r = Math.floor((N - lat) / cell);
    return c < 0 || r < 0 || c >= cols || r >= rows ? '' : letter(c) + (r + 1);
  };
  const notice = (msg, ms = 0) => { const n = $('notice'); clearTimeout(notice.t); n.textContent = msg; n.hidden = !msg; if (msg && ms) notice.t = setTimeout(() => (n.hidden = true), ms); };

  $('edition').textContent = `of ${cfg.region}`;
  if (cfg.numbers) $('q-label').textContent = 'Type an address, town, road, creek, station or bore'; else document.querySelector('#credit .numbers').hidden = true;
  $('splash-sub').textContent = `The complete map of ${cfg.region}, no internet required`;
  document.title = `Offline Atlas of ${cfg.region}`;

  // which copy this is, so two of them can be compared with no internet
  const day = (iso, opts = { day: 'numeric', month: 'long', year: 'numeric' }) => { const d = new Date(`${iso}T12:00`); return iso && !isNaN(d) ? d.toLocaleDateString('en-AU', opts) : ''; };
  const month = (ym) => day(ym && `${ym}-01`, { month: 'long', year: 'numeric' });
  const version = app?.version || '', mapDay = day(edition?.map);
  // which release of the national address file the street numbers are from
  const numbersFrom = cfg.numbers ? [numbered.source, month(numbered.release)].filter(Boolean).join(', ') : '';
  const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
  $('splash-edition').textContent = [version && `Version ${version}`, mapDay && `map of ${day(edition.map, { month: 'long', year: 'numeric' })}`].filter(Boolean).join(', ');
  const routesFrom = routing ? day(routing.osm) : '';
  $('about').replaceChildren(...[['Atlas version', version], ['Map', mapDay], ['Place names downloaded', day(edition?.places)], ['Street numbers', numbersFrom], ['Road network for directions', routesFrom], ['Satellite pictures downloaded', tiles?.includes('satellite') && day(edition?.satellite)]].filter(([, v]) => v).map(([k, v]) => { const li = document.createElement('li'), b = document.createElement('b'); b.textContent = v; li.append(`${k}: `, b); return li; }));
  if (edition?.latest && version && newer(edition.latest, version)) $('about').append(Object.assign(document.createElement('li'), { textContent: `Version ${edition.latest} is out. ${edition.app ? 'Help, Get the Newest Version downloads it.' : 'The README says how to update.'}` }));
  if (numbersFrom && edition?.addressFile > numbered.release) $('about').append(Object.assign(document.createElement('li'), { textContent: `The ${month(edition.addressFile)} address file is out. This copy gets it when a set made from it is published.` }));

  cfg.graticule = { type: 'FeatureCollection', features: [] };
  const dense = (a, b, f) => Array.from({ length: 25 }, (_, i) => f(a + ((b - a) * i) / 24));
  const addLine = (coordinates) => cfg.graticule.features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } });
  for (let i = 0; i <= cols; i++) addLine(dense(N - rows * cell, N, (y) => [W + i * cell, y]));
  for (let i = 0; i <= rows; i++) addLine(dense(W, W + cols * cell, (x) => [x, N - i * cell]));

  // #zoom/lat/lon in the address opens the atlas at a spot, and is kept up to date for bookmarks
  const hash = location.hash.match(/^#([\d.]+)\/(-?[\d.]+)\/(-?[\d.]+)$/);
  const start = hash ? { zoom: +hash[1], center: [+hash[3], +hash[2]] } : { zoom: cfg.zoom, center: cfg.center };
  const intro = !embed && !hash && !sessionStorage.getItem('atlas-opened');
  const my = (lat) => (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2;
  const home = () => {
    const { clientWidth: w, clientHeight: h } = map.getContainer(), y0 = my(N), y1 = my(S), mid = (y0 + y1) / 2;
    return { center: [(W + E) / 2, (Math.atan(Math.sinh(Math.PI * (1 - 2 * mid))) * 180) / Math.PI], zoom: Math.min(Math.log2(w / 512 / ((E - W) / 360)), Math.log2(h / 512 / (y1 - y0))) };
  };

  /* --- which map to draw --- */
  const hasPhotos = !away && !!tiles?.includes('satellite');
  const asked = params.get('look') || (embed ? '' : localStorage.getItem('atlas-look')) || 'atlas';
  let look = atlasLooks[asked] && (asked !== 'satellite' || hasPhotos) ? asked : 'atlas';

  if (typeof maplibregl === 'undefined') { notice("The map program didn't load. Check the atlas container is running, then refresh."); return; }
  const globeZoom = cfg.globeZoom = Math.log2(Math.min(innerWidth, innerHeight)) - 8.15;
  const SPIN_LAT = -12;
  const map = window.atlas = new maplibregl.Map({
    container: 'map', style: atlasStyle(cfg, look), attributionControl: false, maxZoom: 18, minZoom: 0.5, maxPitch: 0, dragRotate: false,
    ...(intro ? { center: [20, SPIN_LAT], zoom: globeZoom } : { zoom: start.zoom, center: start.center }),
  });
  map.touchZoomRotate.disableRotation(); map.keyboard.disableRotation?.();
  atlasIcons(map, look);
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  map.addControl(new maplibregl.ScaleControl({ maxWidth: 140, unit: 'metric' }), 'bottom-left');
  if (isSecureContext) map.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }), 'top-right');
  let complained = false;
  map.on('error', (e) => {
    if (!/tiles\/osm-vector/.test(String(e.error?.url || e.error?.message || ''))) return;
    // away from the server, a piece of map that isn't saved is no fault: say so, and how to get back to what is
    // (504 is sw.js answering for a server that went out of reach after the page opened)
    if (away || e.error?.status === 504) { if (map.getZoom() > 7.5) notice("This part of the map isn't saved on this device. Zoom out, or choose Maps and Show a saved area.", 6000); return; }
    if (complained) return;
    complained = true; notice('The detailed map is missing. Run update.sh to download it, then refresh.');
  });

  /* --- opening: the globe turns, then flies in --- */
  const root = document.documentElement;
  if (intro) {
    root.classList.add('globe'); $('splash').hidden = false; $('splash').focus({ preventScroll: true });
    // how big the globe looks from the map's camera, so its shading fits
    const R = (512 * 2 ** globeZoom) / (2 * Math.PI) / Math.cos((SPIN_LAT * Math.PI) / 180), eye = 1.5 * map.getContainer().clientHeight;
    root.style.setProperty('--globe', (eye * R) / Math.sqrt((eye + R) ** 2 - R ** 2));
    let turning = !calm, last = performance.now();
    const spin = (t) => { if (!turning) return; const c = map.getCenter(); map.setCenter([c.lng + Math.min(60, t - last) * 0.011, c.lat]); last = t; requestAnimationFrame(spin); };
    map.once('load', () => requestAnimationFrame((t) => { last = t; spin(t); }));
    const open = () => {
      turning = false; $('splash').hidden = true; root.classList.add('flying'); sessionStorage.setItem('atlas-opened', '1');
      map.once('moveend', () => { root.classList.remove('globe', 'flying'); rulers(); });
      if (calm) map.jumpTo(home());
      else map.flyTo({ ...home(), duration: 3200, essential: true });
    };
    $('splash').addEventListener('click', open, { once: true });
  } else if (!hash) map.jumpTo(home());

  /* --- the lettered edge --- */
  const edgesOf = (root) => Object.fromEntries(['top', 'bottom', 'left', 'right'].map((s) => [s, root.querySelector(`.ruler.${s}`)]));
  const screenEdges = edgesOf(document.querySelector('.plate'));
  const STEPS = [10, 5, 2, 1, 0.5, 0.25, 0.1, 0.05, 0.02, 0.01, 0.005, 0.002, 0.001];
  // where the black and white bars and the grid letters go along each edge, in the map's own pixels
  function edgeMarks(m) {
    const { clientWidth: w, clientHeight: h } = m.getContainer();
    const side = (len, at, origin, dir, count, label) => {
      // sample along the edge, so it's right on the curved globe too
      const n = Math.max(8, Math.round(len / 12)), pts = [], ticks = [], labels = [];
      for (let i = 0; i <= n; i++) { const p = (len * i) / n; pts.push([p, at(p)]); }
      const where = (v) => { for (let i = 1; i < pts.length; i++) { const [p0, a] = pts[i - 1], [p1, b] = pts[i]; if ((a - v) * (b - v) <= 0 && a !== b && Math.abs(a - b) < 60) return p0 + ((p1 - p0) * (v - a)) / (b - a); } return null; };
      const lo = Math.min(pts[0][1], pts[n][1]), hi = Math.max(pts[0][1], pts[n][1]), perDeg = len / Math.max(1e-6, hi - lo);
      const step = STEPS.filter((s) => s * perDeg >= 26).pop() || 10;
      for (let k = Math.floor(lo / step); k <= hi / step; k++) {
        if (((k % 2) + 2) % 2) continue;
        const a = where(k * step) ?? (k * step < lo ? (dir > 0 ? 0 : len) : null), b = where((k + 1) * step) ?? ((k + 1) * step > hi ? (dir > 0 ? len : 0) : null);
        if (a == null || b == null) continue;
        ticks.push([Math.min(a, b), Math.abs(b - a)]);
      }
      for (let i = 0; i < count; i++) {
        const g0 = origin + dir * i * cell, g1 = origin + dir * (i + 1) * cell;
        if (Math.max(g0, g1) < lo || Math.min(g0, g1) > hi) continue;
        const a = where(g0) ?? 0, b = where(g1) ?? len;
        if (b - a < 15) continue;
        labels.push([(a + b) / 2, String(label(i))]);
      }
      return { len, ticks, labels };
    };
    const mid = m.getCenter().lng, near = (v) => v - 360 * Math.round((v - mid) / 360);
    const X = (y) => (p) => near(m.unproject([p, y]).lng), Y = (x) => (p) => m.unproject([x, p]).lat;
    return { top: side(w, X(0), W, 1, cols, letter), bottom: side(w, X(h), W, 1, cols, letter), left: side(h, Y(0), N, -1, rows, (i) => i + 1), right: side(h, Y(w), N, -1, rows, (i) => i + 1) };
  }
  function rulers(m = map, edges = screenEdges) {
    const marks = edgeMarks(m);
    for (const [s, el] of Object.entries(edges)) {
      const { len, ticks, labels } = marks[s], css = s === 'top' || s === 'bottom' ? ['left', 'width'] : ['top', 'height'], pc = (v) => `${((v / len) * 100).toFixed(3)}%`;
      const out = document.createDocumentFragment();
      for (const [a, l] of ticks) { const t = document.createElement('i'); t.style.cssText = `${css[0]}:${pc(a)};${css[1]}:${pc(l)}`; out.append(t); }
      for (const [p, text] of labels) { const t = document.createElement('b'); t.textContent = text; t.style[css[0]] = pc(p); out.append(t); }
      el.replaceChildren(out);
    }
  }

  /* --- status bar --- */
  const dm = (v, p, n) => { const a = Math.abs(v), d = Math.floor(a), m = ((a - d) * 60).toFixed(2); return `${d}° ${m.padStart(5, '0')}′ ${v < 0 ? n : p}`; };
  function status(ll = map.getCenter()) {
    $('s-grid').textContent = gridRef(ll.lng, ll.lat) || '–';
    $('s-pos').textContent = `${dm(ll.lat, 'N', 'S')}  ${dm(ll.lng, 'E', 'W')}`;
    const mpp = (40075016.7 * Math.cos((map.getCenter().lat * Math.PI) / 180)) / (512 * 2 ** map.getZoom());
    const s = mpp / 0.000264583, mag = 10 ** Math.floor(Math.log10(s)), nice = Math.round(s / mag * 2) / 2 * mag;
    $('s-scale').textContent = `Scale 1:${Math.round(nice).toLocaleString('en-AU').replaceAll(',', ' ')}`;
  }
  let queued = false;
  const refresh = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; if (!root.classList.contains('globe')) rulers(); if (!embed) status(); }); };
  map.on('move', refresh); map.on('resize', refresh); map.on('load', refresh);
  map.on('mousemove', (e) => { if (!embed) status(e.lngLat); });
  if (!embed) map.on('moveend', () => { if (root.classList.contains('globe')) return; const c = map.getCenter(); history.replaceState(null, '', `#${map.getZoom().toFixed(2)}/${c.lat.toFixed(5)}/${c.lng.toFixed(5)}`); });
  const say = (t) => { $('s-place').textContent = t; };
  say('Drag to move. Scroll or pinch to zoom.');

  /* --- pins, from the Finder and from Home Assistant --- */
  let found = null, outside = [];
  const pins = (m = map) => m.getSource('pins')?.setData({ type: 'FeatureCollection', features: [...outside, ...(found ? [found] : []), ...stopPins()].map((p) => ({ type: 'Feature', properties: { label: p.label, icon: p.icon }, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } })) });
  map.on('load', () => pins());

  /* --- Maps: the same place in other inks, or from above --- */
  const lookButtons = [...document.querySelectorAll('#looks > button')];
  const paintKey = (dl, C) => {
    for (const k of dl.querySelectorAll('.road')) { k.style.setProperty('--a', C[k.dataset.ink]); k.style.setProperty('--b', C[`${k.dataset.ink}Edge`]); }
    for (const [v, c] of Object.entries({ track: C.track, rail: C.rail, river: C.river, border: C.border, route: C.route, bg: C.dark ? C.sea : C.paper, ink: C.ink })) dl.style.setProperty(`--k-${v}`, c);
  };
  const paintRose = (el, C) => { for (const [v, c] of Object.entries({ ink: C.ink, paper: C.paper, point: C.red })) el.style.setProperty(`--rose-${v}`, c); };
  function inks() {
    const C = atlasLooks[look];
    paintRose(document.querySelector('.plate'), C);
    document.documentElement.style.setProperty('--sea', C.sea); document.documentElement.classList.toggle('dark', !!C.dark);
    for (const b of lookButtons) b.setAttribute('aria-pressed', b.value === look);
    paintKey(document.querySelector('#key dl'), C);
  }
  function setLook(next) {
    if (next === look) return;
    look = next; inks(); if (!embed) localStorage.setItem('atlas-look', look);
    map.once('style.load', () => { atlasIcons(map, look); pins(); drawLine(); drawRoute(); kept?.draw(); });
    map.setStyle(atlasStyle(cfg, look), { diff: false });
  }
  for (const b of lookButtons) {
    if (b.value === 'satellite' && !hasPhotos) { b.disabled = true; b.querySelector('small').textContent = away ? 'Not kept on this device.' : 'Not downloaded. Set ATLAS_SATELLITE=yes in .env, then run update.sh.'; }
    b.addEventListener('click', () => setLook(b.value));
  }
  inks();
  if (asked === 'satellite' && !hasPhotos) notice("The satellite pictures aren't downloaded, so this is the atlas map.", 6000);

  /* --- maps saved on this device, for when the server is out of reach (offline.js). Not in the app, which has it all --- */
  let kept = null;
  if (!embed && !edition?.app) {
    import('./offline.js').then((m) => m.keeping({ map, cfg, edition, version, away, $, notice, day })).then((k) => { kept = k; if (map.loaded()) k.draw(); else map.once('load', () => k.draw()); }).catch(() => {});
    if (away) {
      notice('Away from the atlas: showing the maps saved on this device.', 7000);
      // back in reach (home again, or the server was only slow): open the page afresh from the server. A phone's
      // Home Screen app has no reload button, and keeps the page alive for days
      const back = async () => { if (!document.hidden && await reach()) location.reload(); };
      document.addEventListener('visibilitychange', back); setInterval(back, 30000);
    }
  }

  /* --- Finder --- */
  const KINDS = { P: 'Town', PPLA: 'State capital', PPLC: 'Capital city', PPLX: 'Suburb', PPLL: 'Locality', HMSD: 'Homestead', FRM: 'Farm', STM: 'Creek or river', WLL: 'Bore or well', WTRH: 'Waterhole', SPNG: 'Spring', DAM: 'Dam', LK: 'Lake', RSV: 'Reservoir', RES: 'Reserve', PRK: 'Park', MT: 'Mountain', HLL: 'Hill', ISL: 'Island', BCH: 'Beach', BAY: 'Bay', HSP: 'Hospital', AIRP: 'Airport', RSTN: 'Railway station' };
  const WEIGHT = { ADDRESS: -20, ROAD: 2.5, PPLC: 0, PPLA: 0, PPL: 1, PPLX: 2, PPLL: 2, HSP: 2, AIRP: 2, PRK: 3, ISL: 3, STM: 4, LK: 4, DAM: 4, MT: 4, BCH: 4, WTRH: 4, SPNG: 4 };
  const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f'’.]/g, '').toLowerCase().replace(/\bmt\b/g, 'mount').replace(/\bst\b/g, 'saint').replace(/\bck\b/g, 'creek');
  let places = null, loading = null, byName = new Map();
  const loadPlaces = () => loading ??= fetch('places/places.tsv').then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); }).then((t) => {
    places = t.split('\n').filter(Boolean).map((l) => { const [name, code, state, lat, lon, pop] = l.split('\t'); return { name, key: fold(name), code, state, lat: +lat, lon: +lon, pop: +pop || 0 }; });
    byName = new Map(); for (const p of places) if (p.code.startsWith('PPL')) byName.has(p.key) ? byName.get(p.key).push(p) : byName.set(p.key, [p]);
  }).catch(() => { loading = null; $('count').textContent = away ? "The place names aren't saved on this device. Next time, tick With place names for the Finder when you save a map." : "The list of places isn't here yet. Run update.sh to download it."; });
  const kindOf = (p) => (p.code === 'ADDRESS' ? p.kind : p.code === 'ROAD' ? (p.near ? `Road near ${p.near}` : 'Road') : KINDS[p.code] || (p.code.startsWith('PPL') ? 'Town' : 'Place'));

  // road names come in small files by their first two letters, so only the piece being searched is ever loaded
  const SHORT = { st: 'street', rd: 'road', ln: 'lane', ave: 'avenue', av: 'avenue', dr: 'drive', hwy: 'highway', ct: 'court', cres: 'crescent', pl: 'place', tce: 'terrace', pde: 'parade', cct: 'circuit', cl: 'close', blvd: 'boulevard', trk: 'track' };
  const roadKey = (s) => fold(s.trim().toLowerCase().split(/\s+/).map((w, i) => (i && SHORT[w]) || w).join(' '));
  const pieceOf = (w) => { const two = [...w].slice(0, 2).join(''); return /^[a-z0-9]{1,2}$/.test(two) ? two : [...two].map((c) => c.codePointAt(0).toString(16)).join('-'); };
  const folded = new Map(), foldOnce = (s) => { if (!folded.has(s)) folded.set(s, fold(s)); return folded.get(s); };
  let roadIndex, pieces = new Map();
  async function roadsFor(q) {
    roadIndex ??= (await json('places/roads/index.json')) || { roads: 0, common: [], files: {} };
    const words = q.split(/[^\p{L}\p{N}_]+/u).filter((w) => w.length > 1), piece = pieceOf(words.find((w) => !roadIndex.common.includes(w)) || words[0] || '');
    if (!roadIndex.files[piece]) return [];
    if (!pieces.has(piece)) {
      if (pieces.size > 5) pieces.clear();
      pieces.set(piece, fetch(`places/roads/${piece}.tsv`).then((r) => (r.ok ? r.text() : '')).then((t) => t.split('\n').filter(Boolean).map((l) => { const [name, near, state, lat, lon] = l.split('\t'); return { name, key: fold(name), code: 'ROAD', near, where: ` ${foldOnce(near)} ${foldOnce(state)}`, state, lat: +lat, lon: +lon, pop: 0 }; })).catch(() => { pieces.delete(piece); return []; }));
    }
    return pieces.get(piece);
  }
  /* street numbers: "12 George St Dubbo". The index says which map tiles a street's numbers are in, and the tiles say exactly where */
  const STATES = { NSW: 'New South Wales', VIC: 'Victoria', QLD: 'Queensland', WA: 'Western Australia', SA: 'South Australia', TAS: 'Tasmania', ACT: 'Australian Capital Territory', NT: 'Northern Territory', OT: 'Other territories' };
  let streetIndex; const streetPieces = new Map(), numberTiles = new Map();
  async function streetsFor(words) {
    streetIndex ??= (await json('places/streets/index.json')) || { common: [], files: {} };
    const piece = pieceOf(words.find((w) => !streetIndex.common.includes(w)) || words[0] || '');
    if (!streetIndex.files[piece]) return [];
    if (!streetPieces.has(piece)) {
      if (streetPieces.size > 3) streetPieces.clear();
      streetPieces.set(piece, fetch(`places/streets/${piece}.tsv`).then((r) => (r.ok ? r.text() : '')).then((t) => t.split('\n').filter(Boolean).map((l) => { const [name, suburb, state, post, spans] = l.split('\t'); return { name, key: fold(name), suburb, state, post, spans, where: ` ${foldOnce(suburb)} ${state.toLowerCase()} ${foldOnce(STATES[state] || '')} ${post} ` }; })).catch(() => { streetPieces.delete(piece); return []; }));
    }
    return streetPieces.get(piece);
  }
  // reads the points out of one street number tile
  async function readTile(x, y) {
    const id = `${x}/${y}`;
    if (numberTiles.size > 60) numberTiles.clear();
    if (!numberTiles.has(id)) numberTiles.set(id, fetch(`tiles/numbers/14/${id}`, { cache: 'no-cache' }).then((r) => (r.ok ? r.arrayBuffer() : new ArrayBuffer(0))).then((buffer) => {
      const bytes = new Uint8Array(buffer), utf8 = new TextDecoder(), points = [];
      const varint = (s) => { let v = 0, m = 1, b; do { b = bytes[s.i++]; v += (b & 127) * m; m *= 128; } while (b > 127); return v; };
      const each = (from, to, fn) => { const s = { i: from }; while (s.i < to) { const k = varint(s), n = varint(s); if ((k & 7) === 2) { fn(k >> 3, s.i, s.i + n); s.i += n; } } };
      const list = (from, to) => { const s = { i: from }, out = []; while (s.i < to) out.push(varint(s)); return out; };
      each(0, bytes.length, (f, a, b) => {
        const values = [], features = [];
        each(a, b, (k, c, d) => { if (k === 4) each(c, d, (_, e, g) => values.push(utf8.decode(bytes.subarray(e, g)))); if (k === 2) { const o = {}; each(c, d, (n, e, g) => { if (n === 2) o.tags = list(e, g); if (n === 4) o.at = list(e, g); }); features.push(o); } });
        for (const { tags, at } of features) points.push({ number: values[tags[1]], street: values[tags[3]], lon: ((x + at[1] / 2 / 4096) / 16384) * 360 - 180, lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + at[2] / 2 / 4096)) / 16384))) * 180) / Math.PI });
      });
      return points;
    }).catch(() => { numberTiles.delete(id); return []; }));
    return numberTiles.get(id);
  }
  const numberOf = (s) => +(s.match(/\d+/) || [0])[0];
  async function addressesFor(typed) {
    // an optional unit, then "lot 5" or "12", "12a" or "12-14", then the street
    const m = cfg.numbers && typed.trim().match(/^(?:(?:unit|flat|shop|suite|apartment|apt|u)\s*\w+[\s,/]+|\w+\s*\/\s*)?(lot\s*)?(\d+)([a-z]?)(?:\s*-\s*\d+[a-z]?)?[\s,]+(.*\p{L}{2}.*)$/iu);
    if (!m) return [];
    const lot = !!m[1], wanted = +m[2], letter = m[3].toUpperCase(), rest = roadKey(m[4].replace(/,/g, ' ')), words = rest.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const c = map.getCenter(), here = { lat: c.lat, lon: c.lng };
    const picked = [];
    for (const s of await streetsFor(words)) {
      const whole = rest === s.key || rest.startsWith(`${s.key} `), names = ` ${s.key}`;
      let tail = whole ? rest.slice(s.key.length).split(' ').filter(Boolean) : words.filter((w) => !names.includes(` ${w}`));
      if (!whole && (words.length - tail.length < 1 || !names.startsWith(` ${words[0]}`))) continue;
      const strange = tail.filter((w) => !s.where.includes(` ${w}`));
      const [x, y] = s.spans.split('.').slice(0, 2).map((v) => parseInt(v, 36));
      const at = { lon: ((x + 0.5) / 16384) * 360 - 180, lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / 16384))) * 180) / Math.PI };
      let far = 0;
      if (strange.length) {
        // they may have typed the nearest town instead of the locality the address is officially in
        const town = nearTown(strange.join(' '), at);
        if (town > 50) continue;
        far = 5 + town / 10;
      }
      picked.push([(whole ? 0 : 4) + far + (tail.length > strange.length ? 0 : Math.min(30, km(here, at) / 40)), s, whole, tail.length > 0 && !strange.length]);
    }
    picked.sort((a, b) => a[0] - b[0]);
    const found = await Promise.all(picked.slice(0, 24).map(async ([score, s, whole, sure]) => {
      const label = `${s.name}, ${s.suburb}`, spans = s.spans.split(';').map((t) => t.split('.').map((v) => parseInt(v, 36)));
      const near = spans.filter(([, , lo, hi]) => wanted >= lo && wanted <= hi);
      const from = (near.length ? near : spans.sort((a, b) => Math.min(Math.abs(a[2] - wanted), Math.abs(a[3] - wanted)) - Math.min(Math.abs(b[2] - wanted), Math.abs(b[3] - wanted)))).slice(0, 6);
      const points = (await Promise.all(from.map(([x, y]) => readTile(x, y)))).flat().filter((p) => p.street === label && p.number.startsWith('Lot') === lot);
      let best = null;
      for (const p of points) {
        const [first, last] = p.number.replace('Lot ', '').split('-'), a = numberOf(first), b = last ? numberOf(last) : a;
        const inside = wanted >= a && wanted <= b && (last || true), off = inside ? (last ? 0.3 : 0) + (first.replace(/[\d\W]/g, '') === letter ? 0 : 0.2) : Math.min(Math.abs(a - wanted), Math.abs(b - wanted)) + ((a - wanted) % 2 ? 0.9 : 0.5);
        if (!best || off < best[0]) best = [off, p];
      }
      if (!best) return null;
      const exact = best[0] < 0.5, p = best[1];
      // not every number is listed: offer the closest one, but only on the very street they named
      if (!exact && (!whole || best[0] > 60)) return null;
      return { score: score + (exact ? 0 : sure ? 2 : 50), exact, sure, name: `${p.number} ${s.name}`, code: 'ADDRESS', kind: `${exact ? '' : `Closest number listed to ${lot ? 'lot ' : ''}${wanted}${letter}. `}${s.suburb}`, suburb: s.suburb, near: '', state: [s.state, s.post].filter(Boolean).join(' '), lat: p.lat, lon: p.lon, pop: 0 };
    }));
    const good = found.filter(Boolean).sort((a, b) => a.score - b.score), right = good.some((p) => p.exact);
    return good.filter((p) => p.exact || p.sure || !right).slice(0, right ? 12 : 3);
  }
  // how far a spot is from the closest place by this name, in km
  const nearTown = (name, at) => { let best = Infinity; for (const p of byName.get(name) || []) best = Math.min(best, km(p, at)); return best; };
  const km = (a, b) => { const r = Math.PI / 180, h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
  // everything in the index that fits what's typed, best first: [score, place] pairs, or null if the index isn't here
  async function lookup(typed) {
    if (!places) await loadPlaces();
    const q = fold(typed.trim()), rq = roadKey(typed);
    const [roads, addresses] = await Promise.all([roadsFor(rq), addressesFor(typed)]);
    if (!places) return null;
    if (q.length < 2) return [];
    const c = map.getCenter(), here = { lat: c.lat, lon: c.lng }, local = map.getZoom() > 6;
    const hits = [];
    const scan = (list, ...asked) => { for (const p of list) {
      let fit = Infinity;
      for (const q of asked) { const i = p.key.indexOf(q); if (i === 0 || p.key[i - 1] === ' ') fit = Math.min(fit, p.key === q ? 0 : i ? 20 : 8); }
      // "pitt street dubbo": the road's name, then where it is
      if (fit === Infinity && p.where) { const all = ` ${p.key}${p.where}`; if (asked.some((q) => q.includes(' ') && q.split(/[ ,]+/).every((w) => all.includes(` ${w}`)))) fit = asked.some((q) => q.startsWith(`${p.key} `) || q.startsWith(`${p.key},`)) ? 4 : 12; }
      if (fit === Infinity) continue;
      hits.push([fit + (WEIGHT[p.code] ?? (p.code.startsWith('PPL') ? 1 : 5)) - Math.log10(p.pop + 1) * 1.6 + (local ? Math.min(12, km(here, p) / 60) : km(here, p) / 2000), p]);
    } };
    scan(places, q); scan(roads, rq, q);
    hits.sort((a, b) => a[0] - b[0]); hits.unshift(...addresses.map((p) => [0, p]));
    return hits;
  }
  let turn = 0;
  async function search() {
    const mine = ++turn, ul = $('hits');
    if (!places) $('count').textContent = 'Opening the index.';
    const hits = await lookup($('q').value);
    if (mine !== turn || !hits) return;
    if (fold($('q').value.trim()).length < 2) { ul.replaceChildren(); $('count').textContent = `${places.length.toLocaleString('en-AU')} places${roadIndex.roads ? ` and ${roadIndex.roads.toLocaleString('en-AU')} roads` : ''} in the index.`; return; }
    $('count').textContent = hits.length ? (hits.length > 60 ? `${hits.length.toLocaleString('en-AU')} found, best 60 shown.${hits.slice(0, 60).some(([, p]) => p.code === 'ROAD') ? " Add the town's name to narrow it down." : ''}` : `${hits.length} found.`) : 'Nothing by that name. Try fewer letters.';
    ul.replaceChildren(...hits.slice(0, 60).map(([, p]) => {
      const li = document.createElement('li'), b = document.createElement('button'), n = document.createElement('b'), s = document.createElement('small'), g = document.createElement('span');
      b.type = 'button'; n.textContent = p.name; s.textContent = [kindOf(p), p.state].filter(Boolean).join(', '); g.textContent = gridRef(p.lon, p.lat);
      b.append(n, s, g); b.addEventListener('click', () => go(p)); li.append(b); return li;
    }));
    ul.scrollTop = 0;
  }
  const narrow = () => innerWidth <= 820;
  function go(p) {
    found = { ...p, label: p.name, icon: 'atlas-pin' }; pins();
    map[calm ? 'jumpTo' : 'flyTo']({ center: [p.lon, p.lat], zoom: p.code === 'ADDRESS' ? 17.2 : p.code === 'ROAD' ? 14.5 : p.pop > 200000 ? 9.5 : p.code.startsWith('PPL') ? 12 : 13, ...(calm ? {} : { duration: 1800 }) });
    say(`${p.name}. ${kindOf(p)}${p.state ? `, ${p.state}` : ''}${p.pop ? `. Population ${p.pop.toLocaleString('en-AU')}` : ''}`);
    if (narrow()) panel('finder', false);
  }
  let typing; $('q').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(search, 120); });
  $('q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(typing); search().then(() => $('hits').querySelector('button')?.click()); } if (e.key === 'ArrowDown') { e.preventDefault(); $('hits').querySelector('button')?.focus(); } });
  $('hits').addEventListener('keydown', (e) => { const li = document.activeElement.closest('li'); if (!li || !/^Arrow(Up|Down)$/.test(e.key)) return; e.preventDefault(); (e.key === 'ArrowDown' ? li.nextElementSibling : li.previousElementSibling)?.firstChild.focus(); });

  const buttons = { finder: $('b-find'), route: $('b-route'), looks: $('b-looks'), key: $('b-key'), printing: $('b-print') };
  const left = ['finder', 'route']; // the Finder and Directions share the left-hand side, the rest the right
  const sideOf = (id) => (left.includes(id) ? 'left' : 'right');
  function panel(id, show = $(id).hidden) {
    for (const other of Object.keys(buttons)) if (other === id || narrow() || (show && sideOf(id) === sideOf(other))) { const on = other === id && show; $(other).hidden = !on; buttons[other].setAttribute('aria-expanded', on); }
    map.resize();
    if (id === 'finder' && show) { $('q').focus(); $('q').select(); search(); }
    if (id === 'route') routePanel(show);
    if (id === 'printing' && show) printPanel();
  }
  for (const [id, b] of Object.entries(buttons)) b.addEventListener('click', () => panel(id));
  $('b-home').addEventListener('click', () => { found = null; pins(); say(`The whole of ${cfg.region}.`); map[calm ? 'jumpTo' : 'flyTo'](home()); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!$('r-suggest').hidden) { hideSuggest(); return; } for (const id of Object.keys(buttons)) if (!$(id).hidden) panel(id, false); if (measuring) measure(false); } if (e.key === '/' && !/INPUT/.test(document.activeElement.tagName) && !embed) { e.preventDefault(); panel('finder', true); } });

  /* --- Measure --- */
  let measuring = false, line = [];
  const drawLine = (m = map) => m.getSource('measure').setData({ type: 'FeatureCollection', features: [...line.map((c) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: c } })), ...(line.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: line } }] : [])] });
  function measure(on = !measuring) {
    measuring = on; line = []; drawLine(); $('b-measure').setAttribute('aria-pressed', on); cursor();
    on ? map.doubleClickZoom.disable() : map.doubleClickZoom.enable();
    say(on ? 'Measure: click each point along the way. Click Measure again to finish.' : 'Drag to move. Scroll or pinch to zoom.');
  }
  $('b-measure').addEventListener('click', () => measure());
  map.on('click', (e) => {
    if (!measuring) return;
    line.push([e.lngLat.lng, e.lngLat.lat]); drawLine();
    let d = 0; for (let i = 1; i < line.length; i++) d += km({ lon: line[i - 1][0], lat: line[i - 1][1] }, { lon: line[i][0], lat: line[i][1] });
    say(line.length < 2 ? 'Now click the next point.' : `${d < 10 ? d.toFixed(2) : d < 100 ? d.toFixed(1) : Math.round(d).toLocaleString('en-AU')} km in a straight line${line.length > 2 ? `, over ${line.length - 1} legs` : ''}.`);
  });

  /* --- Directions: the routing engine beside the atlas (Valhalla) works them out from OpenStreetMap's roads --- */
  // on the secure address (https.sh) the routing engine is passed on under /routes: a secure page can't ask a plain port
  const router = routing && !away ? String(edition?.routesUrl || (location.protocol === 'https:' ? `${location.origin}/routes` : `${location.protocol}//${location.hostname}:${edition?.routesPort || 8096}`)).replace(/\/$/, '') : '';
  const HOW = { auto: 'by car', pedestrian: 'on foot', bicycle: 'by bike', boat: 'by boat' };
  // By boat needs no engine: the page works the way out itself from the map's water (water.js)
  const KNOT = 1852 / 3600, KNOTS = [4, 6, 10, 15, 20, 30];
  const waters = { tiles: `${location.origin}/tiles/osm-vector/tiles.json`, world: `${location.origin}/world.json`, states: `${location.origin}/states.json` };
  const POINTS = [['north', '↑'], ['north-east', '↗'], ['east', '→'], ['south-east', '↘'], ['south', '↓'], ['south-west', '↙'], ['west', '←'], ['north-west', '↖']];
  const LETTERS = 'ABCDEFGHIJ';
  // the way each turn goes, for the list and the printed pages
  const TURN = { 1: '●', 2: '●', 3: '●', 4: '⚑', 5: '⚑', 6: '⚑', 7: '↑', 8: '↑', 9: '↗', 10: '→', 11: '↘', 12: '↷', 13: '↶', 14: '↙', 15: '←', 16: '↖', 17: '↑', 18: '↗', 19: '↖', 20: '↗', 21: '↖', 22: '↑', 23: '↗', 24: '↖', 25: '↑', 26: '↻', 27: '↗', 28: '≈', 29: '≈', 37: '↗', 38: '↖' };
  const restored = (() => { try { return JSON.parse(sessionStorage.getItem('atlas-route')) || {}; } catch { return {}; } })();
  let mode = HOW[restored.mode] && (router || restored.mode === 'boat') ? restored.mode : router ? 'auto' : 'boat', avoidDirt = !!restored.dirt, knots = KNOTS.includes(restored.knots) ? restored.knots : 6;
  let stops = Array.isArray(restored.stops) && restored.stops.length >= 2 ? restored.stops.slice(0, 10) : [{}, {}];
  let trips = [], chosen = 0, routeTurn = 0, pickInto = null, stepAt = null;
  const has = (s) => Number.isFinite(s?.lat) && Number.isFinite(s?.lon);
  const fmtKm = (k) => (k < 1 ? `${Math.max(10, Math.round(k * 100) * 10)} m` : k < 10 ? `${k.toFixed(1)} km` : `${Math.round(k).toLocaleString('en-AU')} km`);
  const fmtTime = (s) => { const m = Math.max(1, Math.round(s / 60)), h = Math.floor(m / 60); return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`; };
  // Valhalla sends each leg's line as a polyline with six decimals
  const decode = (s) => { const out = []; let i = 0, lat = 0, lon = 0; while (i < s.length) { for (const k of [0, 1]) { let r = 0, sh = 0, b; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32); const d = r & 1 ? ~(r >> 1) : r >> 1; if (k) lon += d; else lat += d; } out.push([lon / 1e6, lat / 1e6]); } return out; };
  // the road a way mostly uses, to tell the choices apart
  const via = (t) => { const by = new Map(); for (const l of t.legs) for (const m of l.maneuvers) { const n = m.street_names?.[0]; if (n) by.set(n, (by.get(n) || 0) + m.length); } return [...by].sort((a, b) => b[1] - a[1])[0]?.[0]; };
  const summary = (t) => t.boat ? `${fmtKm(t.summary.length)} (${(t.summary.length / 1.852).toFixed(t.summary.length < 18.52 ? 1 : 0)} nautical miles) by water, about ${t.summary.time > 172800 ? `${Math.floor(t.summary.time / 86400)} days ${Math.round((t.summary.time % 86400) / 3600)} h without stopping` : fmtTime(t.summary.time)} at ${knots} knots.` : `${fmtKm(t.summary.length)}, about ${fmtTime(t.summary.time)} ${HOW[mode]}${avoidDirt && mode !== 'pedestrian' ? ', keeping off dirt roads where it can' : ''}.${t.summary.has_ferry ? ' Includes a ferry.' : ''}`;

  function stopPins() {
    const last = stops.length - 1;
    return stops.map((s, i) => (has(s) ? { lat: s.lat, lon: s.lon, label: LETTERS[i], icon: i === 0 ? 'atlas-pin-green' : i === last ? 'atlas-pin' : 'atlas-pin-gold' } : null)).filter(Boolean);
  }
  function routeData() {
    const f = [];
    trips.forEach((t, i) => { if (i !== chosen) f.push({ type: 'Feature', properties: { alt: true, i }, geometry: { type: 'LineString', coordinates: t.line } }); });
    if (trips[chosen]) f.push({ type: 'Feature', properties: { alt: false, i: chosen }, geometry: { type: 'LineString', coordinates: trips[chosen].line } });
    if (stepAt) f.push({ type: 'Feature', properties: { step: true }, geometry: { type: 'Point', coordinates: stepAt } });
    return { type: 'FeatureCollection', features: f };
  }
  function drawRoute(m = map) { m.getSource('route')?.setData(routeData()); }
  function cursor() { map.getCanvas().style.cursor = measuring || (!$('route').hidden && pickInto != null) ? 'crosshair' : ''; }

  function drawStops() {
    const last = stops.length - 1;
    $('r-stops').replaceChildren(...stops.map((s, i) => {
      const li = document.createElement('li'), mark = document.createElement('b'), input = document.createElement('input'), x = document.createElement('button');
      const what = i === 0 ? 'From' : i === last ? 'To' : `Stop ${LETTERS[i]}`;
      mark.textContent = LETTERS[i]; mark.className = i === 0 ? 'from' : i === last ? 'to' : 'via'; mark.setAttribute('aria-hidden', 'true');
      Object.assign(input, { type: 'search', autocomplete: 'off', spellcheck: false, value: s.name || s.text || '', placeholder: i === 0 ? 'From' : i === last ? 'To' : 'A stop on the way' });
      input.setAttribute('aria-label', what); input.setAttribute('autocapitalize', 'words');
      x.type = 'button'; x.className = 'x'; x.textContent = '×'; x.setAttribute('aria-label', stops.length > 2 ? `Remove stop ${LETTERS[i]}` : `Clear ${what}`);
      x.hidden = stops.length <= 2 && !input.value;
      input.addEventListener('focus', () => { pickInto = i; cursor(); say(`${what}: type a place or an address, or click the map.`); });
      input.addEventListener('input', () => { stops[i] = { text: input.value }; x.hidden = stops.length <= 2 && !input.value; forget(); clearTimeout(drawStops.t); drawStops.t = setTimeout(() => suggest(i, input), 150); });
      input.addEventListener('keydown', (e) => {
        const first = $('r-suggest').querySelector('button');
        if (e.key === 'ArrowDown' && first && !$('r-suggest').hidden) { e.preventDefault(); first.focus(); }
        if (e.key === 'Enter') { e.preventDefault(); clearTimeout(drawStops.t); suggest(i, input).then(() => $('r-suggest').querySelector('button')?.click()); }
      });
      x.addEventListener('click', () => { if (stops.length > 2) stops.splice(i, 1); else stops[i] = {}; hideSuggest(); drawStops(); pins(); changed(); });
      li.append(mark, input, x); return li;
    }));
    $('r-add').disabled = stops.length >= 10;
  }
  function hideSuggest() { $('r-suggest').hidden = true; $('r-suggest').replaceChildren(); ++suggestTurn; }
  let suggestTurn = 0;
  async function suggest(i, input) {
    const mine = ++suggestTurn, ul = $('r-suggest');
    if (fold(input.value.trim()).length < 2) { hideSuggest(); return; }
    const hits = await lookup(input.value);
    if (mine !== suggestTurn || !input.isConnected) return;
    if (!hits) { ul.replaceChildren(Object.assign(document.createElement('li'), { textContent: "The list of places isn't here yet. Run update.sh to download it." })); }
    else if (!hits.length) ul.replaceChildren(Object.assign(document.createElement('li'), { textContent: 'Nothing by that name. Try fewer letters, or click the map.' }));
    else ul.replaceChildren(...hits.slice(0, 8).map(([, p]) => {
      const li = document.createElement('li'), b = document.createElement('button'), n = document.createElement('b'), s = document.createElement('small');
      b.type = 'button'; n.textContent = p.name; s.textContent = [kindOf(p), p.state].filter(Boolean).join(', ');
      b.append(n, s); b.addEventListener('click', () => setStop(i, p)); li.append(b); return li;
    }));
    ul.style.top = `${input.offsetTop + input.offsetHeight + 2}px`; ul.hidden = false;
  }
  $('r-suggest').addEventListener('keydown', (e) => {
    const li = document.activeElement.closest('li'); if (!li || !/^Arrow(Up|Down)$/.test(e.key)) return; e.preventDefault();
    const to = e.key === 'ArrowDown' ? li.nextElementSibling : li.previousElementSibling;
    if (to) to.querySelector('button')?.focus(); else if (e.key === 'ArrowUp') $('r-stops').children[pickInto]?.querySelector('input').focus();
  });
  // picking a suggestion keeps the typing box focused, so the list doesn't close under the pointer
  $('r-suggest').addEventListener('mousedown', (e) => e.preventDefault());
  $('route').addEventListener('focusout', () => setTimeout(() => { if (!$('route').contains(document.activeElement)) hideSuggest(); }, 150));

  function setStop(i, p) {
    const name = p.code === 'ADDRESS' ? `${p.name}, ${p.suburb}` : p.code === 'ROAD' && p.near ? `${p.name}, near ${p.near}` : p.name;
    stops[i] = { name, lat: p.lat, lon: p.lon, ...(p.marked ? { marked: true } : {}) };
    hideSuggest(); drawStops(); pins();
    const next = stops.findIndex((s) => !has(s));
    pickInto = next >= 0 ? next : null; cursor();
    if (next >= 0 && !narrow()) $('r-stops').children[next].querySelector('input').focus();
    changed();
  }
  function forget() {
    ++routeTurn; trips = []; chosen = 0; stepAt = null; drawRoute();
    $('r-options').replaceChildren(); $('r-steps').replaceChildren(); $('r-status').textContent = 'Type a place or an address for each end, or click the map.';
    for (const el of document.querySelectorAll('.route-key')) el.hidden = true;
  }
  function changed(fit = true) {
    try { sessionStorage.setItem('atlas-route', JSON.stringify({ mode, dirt: avoidDirt, knots, stops: stops.map((s) => (has(s) ? s : {})) })); } catch { /* private browsing */ }
    if (has(stops[0]) && has(stops[stops.length - 1])) routeNow(stops.filter(has), fit); else forget();
  }
  const why = (d) => {
    const c = d?.error_code;
    if (c === 171 || c === 172) return `One of the points isn't near a road it can use ${HOW[mode]}. Put it on a road, or closer to one.`;
    if (c >= 150 && c <= 158) return `That's further than directions ${HOW[mode]} go. Try by car, or add stops along the way.`;
    if (c === 442 || c === 170 || c === 443) return `There's no way between these ${HOW[mode]} on the map.${avoidDirt && mode !== 'pedestrian' ? ' Try without keeping off dirt roads.' : ''}`;
    return `The directions engine couldn't do that${d?.error ? `: ${d.error}` : ''}.`;
  };
  /* The way by water, leg by leg, made to look like what the road engine sends so the list, the map and the printed
     pages treat it the same. A step is a stretch that keeps to one point of the compass. */
  async function boatNow(set, fit) {
    const mine = ++routeTurn;
    stepAt = null; $('r-options').replaceChildren(); $('r-steps').replaceChildren(); $('r-status').textContent = 'Working out the way by water.';
    let W, legs;
    try {
      W = await import('./water.js'); legs = [];
      for (let i = 0; i < set.length - 1; i++) { legs.push(await W.boatWay(maplibregl, waters, set[i], set[i + 1], () => mine === routeTurn)); }
    } catch (e) {
      if (mine !== routeTurn || e?.code === 'stopped') return;
      trips = []; drawRoute();
      $('r-status').textContent = e?.code === 'from' || e?.code === 'to' ? "One of the points isn't near water on the map. Put it on the water, or closer to it."
        : e?.code === 'apart' ? "No water on the map joins these. There may be a lock, a weir or a dam between them, or it's too far to follow a river in one go: add a stop along the way."
          : "The way by water couldn't be worked out on this device.";
      return;
    }
    if (mine !== routeTurn) return;
    const point = (p, q) => POINTS[Math.round(W.bearing(p, q) / 45) % 8];
    const trip = { boat: true, legs: legs.map((leg, li) => {
      const line = leg.line, least = Math.max(60, leg.metres / 60), maneuvers = [];
      let cur = null;
      for (let i = 0; i < line.length - 1; i++) {
        const d = W.between(line[i], line[i + 1]), pt = point(line[i], line[i + 1]);
        // a new step when the heading changes for long enough to matter
        if (!cur || (pt !== cur.pt && d >= least)) { cur = { type: maneuvers.length ? 8 : 1, pt, arrow: pt[1], begin_shape_index: i, length: 0 }; maneuvers.push(cur); }
        cur.length += d / 1000;
      }
      maneuvers.forEach((m, i) => { m.instruction = i ? `Turn to the ${m.pt[0]}` : `Head ${m.pt[0]}${li ? '' : leg.ashore[0] > 60 ? `, from the water ${fmtKm(leg.ashore[0] / 1000)} from the start` : ''}`; });
      maneuvers.push({ type: 4, arrow: '⚑', begin_shape_index: line.length - 1, length: 0, instruction: `${li === legs.length - 1 ? 'Arrive' : `Stop ${LETTERS[li + 1]}`}${leg.ashore[1] > 60 ? `: the nearest water is ${fmtKm(leg.ashore[1] / 1000)} away` : ''}` });
      return { maneuvers, summary: { length: leg.metres / 1000, time: leg.metres / (knots * KNOT) } };
    }) };
    trip.shapes = legs.map((l) => l.line); trip.line = trip.shapes.flatMap((c, i) => (i ? c.slice(1) : c));
    trip.summary = { length: trip.legs.reduce((a, l) => a + l.summary.length, 0), time: trip.legs.reduce((a, l) => a + l.summary.time, 0) };
    trips = [trip]; chosen = 0; showTrips();
    if (fit) fitRoute();
  }
  async function routeNow(set, fit = true) {
    if (mode === 'boat') return boatNow(set, fit);
    const mine = ++routeTurn;
    if (!router) return;
    stepAt = null; $('r-options').replaceChildren(); $('r-steps').replaceChildren(); $('r-status').textContent = 'Working out the way.';
    // on foot or a bike, a ferry only when there's no other way: the engine has no timetables, so it can't know the wait
    const options = mode === 'auto' ? { auto: { exclude_unpaved: avoidDirt } } : mode === 'bicycle' ? { bicycle: { bicycle_type: 'Hybrid', avoid_bad_surfaces: avoidDirt ? 0.9 : 0.25, use_ferry: 0 } } : { pedestrian: { use_ferry: 0 } };
    const body = { locations: set.map((s) => ({ lat: s.lat, lon: s.lon, type: 'break' })), costing: mode, costing_options: options, units: 'kilometers', language: 'en-GB', roundabout_exits: false, alternates: set.length === 2 ? 2 : 0 };
    let res, data;
    try {
      res = await fetch(`${router}/route?json=${encodeURIComponent(JSON.stringify(body))}`, AbortSignal.timeout ? { signal: AbortSignal.timeout(180000) } : {});
      data = await res.json();
    } catch {
      if (mine === routeTurn) { trips = []; drawRoute(); $('r-status').textContent = edition?.app ? "The directions engine isn't answering. Quit Offline Atlas and open it again." : "The directions engine isn't answering. Start the offline-atlas-routes container, then try again."; }
      return;
    }
    if (mine !== routeTurn) return;
    if (!res.ok || !data?.trip) { trips = []; drawRoute(); $('r-status').textContent = why(data); return; }
    trips = [data.trip, ...(data.alternates || []).map((a) => a.trip).filter(Boolean)].map((t) => {
      const shapes = t.legs.map((l) => decode(l.shape));
      // Valhalla's British English says "Move left" for a slight turn: Australians bear left
      for (const l of t.legs) for (const mv of l.maneuvers) mv.instruction = (mv.instruction || '').replace(/^Move (left|right)\b/, 'Bear $1');
      return { ...t, shapes, line: shapes.flatMap((c, i) => (i ? c.slice(1) : c)) };
    });
    chosen = 0; nameMarked(); showTrips();
    if (fit) fitRoute();
  }
  const plain = (s) => (s?.name || '').replace(/ \(marked on the map\)$/, '');  // for titles and file names
  // a point marked on the map is named after the road it's on, once the route says which
  function nameMarked() {
    const t = trips[0], set = stops.filter(has);
    if (t.boat) return;
    set.forEach((s, i) => {
      if (!s.marked || s.named) return;
      const leg = t.legs[Math.min(i, t.legs.length - 1)], ms = leg.maneuvers, road = i < t.legs.length ? ms[0]?.street_names?.[0] : ms[ms.length - 2]?.street_names?.[0];
      if (road) { s.name = `${road} (marked on the map)`; s.named = true; }
    });
    drawStops();
  }
  function fitRoute() {
    const b = new maplibregl.LngLatBounds(); for (const c of trips[chosen].line) b.extend(c);
    map.fitBounds(b, { padding: narrow() ? 40 : 70, maxZoom: 16, ...(calm ? { duration: 0 } : { duration: 1400 }) });
  }
  function showTrips() {
    const t = trips[chosen], set = stops.filter(has);
    $('r-options').replaceChildren(...(trips.length > 1 ? trips.map((x, i) => {
      const li = document.createElement('li'), b = document.createElement('button'), n = document.createElement('b'), s = document.createElement('small'), road = via(x);
      b.type = 'button'; b.setAttribute('aria-pressed', i === chosen); n.textContent = `${fmtKm(x.summary.length)}, ${fmtTime(x.summary.time)}`; s.textContent = `${i ? 'Another way' : 'Quickest'}${road ? `, mostly ${road}` : ''}`;
      b.append(n, s); b.addEventListener('click', () => { chosen = i; stepAt = null; showTrips(); }); li.append(b); return li;
    }) : []));
    const out = []; let at = 0;
    t.legs.forEach((leg, li) => {
      if (t.legs.length > 1) out.push(Object.assign(document.createElement('li'), { className: 'leg', textContent: `${LETTERS[li]} to ${LETTERS[li + 1]}: ${set[li + 1]?.name || ''}, ${fmtKm(leg.summary.length)}` }));
      for (const mv of leg.maneuvers) {
        const item = document.createElement('li'), b = document.createElement('button'), arrow = document.createElement('i'), text = document.createElement('span'), odo = document.createElement('b'), start = at;
        b.type = 'button'; arrow.textContent = mv.arrow || TURN[mv.type] || '↑'; arrow.setAttribute('aria-hidden', 'true'); text.textContent = mv.instruction;
        if (mv.length > 0 && !/^[456]$/.test(mv.type)) text.append(Object.assign(document.createElement('small'), { textContent: `Then ${fmtKm(mv.length)}` }));
        odo.textContent = `${start.toFixed(1)} km`; odo.title = 'Distance from the start';
        b.append(arrow, text, odo);
        b.addEventListener('click', () => {
          stepAt = trips[chosen].shapes[li][mv.begin_shape_index]; drawRoute();
          map[calm ? 'jumpTo' : 'flyTo']({ center: stepAt, zoom: Math.max(map.getZoom(), 15), ...(calm ? {} : { duration: 1200 }) });
          say(`${start.toFixed(1)} km: ${mv.instruction}`); if (narrow()) panel('route', false);
        });
        item.append(b); out.push(item); at += mv.length;
      }
    });
    $('r-steps').replaceChildren(...out); $('r-steps').scrollTop = 0;
    $('r-status').textContent = summary(t); say(summary(t));
    for (const el of document.querySelectorAll('.route-key')) el.hidden = false;
    drawRoute();
  }
  async function routePanel(show) {
    hideSuggest();
    if (!show) { pickInto = null; cursor(); return; }
    const last = stops.length - 1;
    // something found in the Finder becomes where you're going
    if (found && !has(stops[last]) && !stops[last].text) { const p = found; found = null; setStop(last, p); }
    drawStops();
    const next = stops.findIndex((s) => !has(s));
    pickInto = next >= 0 ? next : null; cursor();
    if (next >= 0 && !narrow()) $('r-stops').children[next].querySelector('input').focus();
    if (!trips.length && !$('r-status').textContent.startsWith('Working')) {
      $('r-status').textContent = 'Type a place or an address for each end, or click the map.';
      if (!router) { $('r-roads').hidden = false; $('r-roads').textContent = away ? 'By road needs the atlas, which is out of reach. By boat works from the maps saved on this device.' : edition?.app ? 'By road needs the road network. Choose Download and Update Maps (Ctrl+U, or Cmd+U on a Mac) and tick Directions.' : "By road isn't set up on this copy. The README says how to add it."; return; }
      if (mode === 'boat') return;
      const up = await fetch(`${router}/status`, AbortSignal.timeout ? { signal: AbortSignal.timeout(5000) } : {}).then((r) => r.ok).catch(() => false);
      if (!up && !trips.length) $('r-status').textContent = "The directions engine isn't running. Start the offline-atlas-routes container, then try again.";
    }
  }
  for (const b of document.querySelectorAll('#r-modes button')) {
    b.setAttribute('aria-pressed', b.value === mode);
    b.disabled = !router && b.value !== 'boat';
    b.addEventListener('click', () => { mode = b.value; for (const o of document.querySelectorAll('#r-modes button')) o.setAttribute('aria-pressed', o.value === mode); extras(); changed(); });
  }
  // what goes under the stops: dirt roads for wheels, a speed and a warning for a boat
  function extras() { $('r-dirt').hidden = mode === 'pedestrian' || mode === 'boat'; $('r-boat').hidden = mode !== 'boat'; }
  extras();
  $('r-knots').replaceChildren(...KNOTS.map((k) => Object.assign(document.createElement('option'), { value: k, textContent: `${k} knots`, selected: k === knots })));
  $('r-knots').addEventListener('change', () => { knots = +$('r-knots').value; changed(false); });
  $('r-unpaved').checked = avoidDirt;
  $('r-unpaved').addEventListener('change', () => { avoidDirt = $('r-unpaved').checked; changed(); });
  $('r-add').addEventListener('click', () => { if (stops.length >= 10) return; stops.splice(stops.length - 1, 0, {}); drawStops(); $('r-stops').children[stops.length - 2].querySelector('input').focus(); });
  $('r-swap').addEventListener('click', () => { stops.reverse(); drawStops(); pins(); changed(); });
  $('r-clear').addEventListener('click', () => { stops = [{}, {}]; drawStops(); pins(); changed(); if (!narrow()) $('r-stops').querySelector('input').focus(); });
  map.on('click', (e) => {
    if (measuring || $('route').hidden || pickInto == null || !stops[pickInto]) return;
    const { lng, lat } = e.lngLat, g = gridRef(lng, lat);
    setStop(pickInto, { name: `Marked on the map${g ? ` in ${g}` : ''}`, lat, lon: lng, marked: true });
  });
  map.on('click', 'route-alt', (e) => { const i = e.features?.[0]?.properties?.i; if (!measuring && Number.isInteger(i) && trips[i]) { chosen = i; stepAt = null; showTrips(); } });
  map.on('mouseenter', 'route-alt', () => { if (!measuring) map.getCanvas().style.cursor = 'pointer'; });
  map.on('mouseleave', 'route-alt', cursor);
  map.once('load', () => { drawRoute(); if ((router || mode === 'boat') && has(stops[0]) && has(stops[stops.length - 1])) changed(false); });

  /* --- Print, Save as PDF and Save as image: the pages are drawn on a canvas, so all three come out the same --- */
  const sheet = $('sheet');
  const PAPERS = { a4: { w: 297, h: 210, name: 'A4' }, letter: { w: 279.4, h: 215.9, name: 'Letter' } };
  const MM = 25.4, PT = 0.3528, EDGE = 9, RULER = 5, NICE = [1, 2, 5];
  let paper = localStorage.getItem('atlas-paper');
  if (!PAPERS[paper]) paper = /-(US|CA|MX|PH)$/i.test(navigator.language || '') ? 'letter' : 'a4';
  let sheetReady = false, busy = false;
  const sans = (k, pt, weight = '') => `${weight} ${(pt * PT * k).toFixed(2)}px Arial, Helvetica, sans-serif`.trim();
  const today = () => new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });

  // the compass rose and the logo, ready before anything is drawn, so the browser's own Print menu can use them too
  const assets = { roses: {} };
  const image = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
  async function loadAssets() {
    if (assets.ready) return;
    const font = await fetch('fonts/cinzel-latin-700-normal.woff2').then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => { if (!b) return ''; let s = ''; const u = new Uint8Array(b); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); }).catch(() => '');
    const symbol = document.getElementById('rose').innerHTML, face = font ? `<style>@font-face{font-family:Cinzel;font-weight:700;src:url(data:font/woff2;base64,${font}) format('woff2')}</style>` : '';
    await Promise.all([
      document.fonts?.load('700 20px Cinzel').catch(() => {}),
      image('img/disc.svg').then((i) => (assets.disc = i)),
      ...Object.entries(atlasLooks).map(([id, C]) => image(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 140" width="560" height="560">${face}${symbol.replaceAll('var(--rose-ink)', C.ink).replaceAll('var(--rose-paper)', C.paper).replaceAll('var(--rose-point)', C.red)}</svg>`)}`).then((i) => (assets.roses[id] = i))),
    ]);
    assets.ready = true;
  }
  map.once('idle', () => setTimeout(loadAssets, 1500));

  const wrap = (g, text, width) => { const lines = []; let line = ''; for (const w of text.split(/\s+/).filter(Boolean)) { const t = line ? `${line} ${w}` : w; if (line && g.measureText(t).width > width) { lines.push(line); line = w; } else line = t; } if (line) lines.push(line); return lines; };
  const clip = (g, text, width) => { if (g.measureText(text).width <= width) return text; let t = text; while (t.length > 1 && g.measureText(`${t}…`).width > width) t = t.slice(0, -1); return `${t.trimEnd()}…`; };
  // the key's entries, read from the Key panel so the two always agree
  const keyEntries = () => [...document.querySelectorAll('#key dt')].filter((dt) => !dt.hidden).map((dt) => {
    const i = dt.querySelector('.k'), b = dt.querySelector('.sym');
    return { kind: i ? [...i.classList].find((c) => c !== 'k') : [...b.classList].find((c) => c !== 'sym'), ink: i?.dataset.ink, bg: b?.style.background, glyph: b?.textContent, label: dt.nextElementSibling.textContent };
  });
  const creditText = (C) => { const c = $('credit').cloneNode(true); if (!C.photo) c.querySelector('.photo').remove(); if (!cfg.numbers) c.querySelector('.numbers').remove(); if (!routing) c.querySelector('.routes').remove(); return c.textContent.replace(/\s+/g, ' ').trim(); };

  // where everything goes on the page, in mm: the key and the credit decide how much room the map has
  const scratch = document.createElement('canvas').getContext('2d');
  function planPage(P, ink, aspect) {
    const C = atlasLooks[ink], cw = P.w - 2 * EDGE, k = 10;
    scratch.font = sans(k, 8);
    const rows = [[]]; let x = 0;
    for (const e of keyEntries()) { const w = 9.5 + scratch.measureText(e.label).width / k; if (x && x + w > cw - 4) { rows.push([]); x = 0; } rows[rows.length - 1].push({ ...e, x }); x += w + 5; }
    scratch.font = sans(k, 6.5);
    const credit = wrap(scratch, creditText(C), cw * k);
    const keyH = rows.length * 4 + 2.4, top = EDGE + 11, foot = 5.6 + keyH + 1.4 + credit.length * 2.6;
    const maxW = cw - 2 * RULER, maxH = P.h - EDGE - top - foot - 2 * RULER, a = aspect || maxW / maxH;
    let mw = maxW, mh = maxW / a; if (mh > maxH) { mh = maxH; mw = mh * a; }
    const plate = { x: (P.w - mw) / 2 - RULER, y: top, w: mw + 2 * RULER, h: mh + 2 * RULER };
    return { P, C, ink, cw, rows, credit, keyH, plate, map: { x: plate.x + RULER, y: top + RULER, w: mw, h: mh } };
  }
  const blank = (P, dpi) => { const k = dpi / MM, c = document.createElement('canvas'); c.width = Math.round(P.w * k); c.height = Math.round(P.h * k); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); return { c, g, k }; };
  function header(g, k, P, title, right) {
    const y = EDGE * k;
    if (assets.disc) g.drawImage(assets.disc, EDGE * k, y, 8 * k, 8 * k);
    g.fillStyle = '#000'; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    g.font = `700 ${(17 * PT * k).toFixed(2)}px Cinzel, 'Times New Roman', serif`; g.fillText('Offline Atlas', (EDGE + 11) * k, y + 6.6 * k);
    const x = (EDGE + 11) * k + g.measureText('Offline Atlas').width + 3 * k;
    g.font = sans(k, 10, '700'); const rw = g.measureText(right).width; g.textAlign = 'right'; g.fillText(right, (P.w - EDGE) * k, y + 6.2 * k); g.textAlign = 'left';
    g.font = `italic ${(15 * PT * k).toFixed(2)}px 'Times New Roman', Times, serif`; g.fillText(clip(g, title, (P.w - EDGE) * k - rw - 4 * k - x), x, y + 6.4 * k);
  }
  function swatch(g, k, e, x, y, C) {
    const w = 8 * k, line = (color, lw, dash) => { g.save(); g.strokeStyle = color; g.lineWidth = lw * k; g.setLineDash((dash || []).map((d) => d * k)); g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y); g.stroke(); g.restore(); };
    const dot = (cx, r, fill, stroke, lw) => { g.beginPath(); g.arc(cx, y, r * k, 0, 7); g.fillStyle = fill; g.fill(); if (stroke) { g.lineWidth = lw * k; g.strokeStyle = stroke; g.stroke(); } };
    const mid = x + w / 2;
    if (e.kind === 'road') { g.fillStyle = C[`${e.ink}Edge`]; g.fillRect(x, y - 1.15 * k, w, 2.3 * k); g.fillStyle = C[e.ink]; g.fillRect(x, y - 0.7 * k, w, 1.4 * k); }
    else if (e.kind === 'track') line(C.track, 0.55, [1.3, 0.8]);
    else if (e.kind === 'rail') { line(C.rail, 0.45); g.fillStyle = C.rail; for (let t = 0.5; t < 8; t += 1.7) g.fillRect(x + t * k, y - 0.8 * k, 0.45 * k, 1.6 * k); }
    else if (e.kind === 'state') line(C.border, 0.55, [1.6, 0.6, 0.3, 0.6]);
    else if (e.kind === 'water') line(C.river, 0.8);
    else if (e.kind === 'route') { g.save(); g.globalAlpha = 0.62; line(C.route, 2); g.restore(); }
    else if (e.kind === 'star') { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = (i % 2 ? 0.8 : 1.9) * k; g[i ? 'lineTo' : 'moveTo'](mid + q * Math.cos(a), y + q * Math.sin(a)); } g.closePath(); g.fillStyle = '#c9302c'; g.fill(); g.lineWidth = 0.2 * k; g.strokeStyle = '#1d1b16'; g.stroke(); }
    else if (e.kind === 'ring') { dot(mid, 1.4, '#fff', '#1d1b16', 0.35); dot(mid, 0.5, '#1d1b16'); }
    else if (e.kind === 'dot') dot(mid, 0.9, '#fff', '#1d1b16', 0.35);
    else if (e.kind === 'sign') { const s = 3.6 * k; g.fillStyle = e.bg || '#333'; g.fillRect(mid - s / 2, y - s / 2, s, s); g.lineWidth = 0.2 * k; g.strokeStyle = '#1d1b16'; g.strokeRect(mid - s / 2, y - s / 2, s, s); g.fillStyle = '#fff'; g.font = sans(k, 8, '700'); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(e.glyph || '', mid, y + 0.15 * k); g.textAlign = 'left'; g.textBaseline = 'alphabetic'; }
  }
  // what to call the page: the route, the pin, or the biggest place on it
  function pageTitle(m) {
    const set = stops.filter(has);
    if (trips[chosen] && set.length > 1) return `${plain(set[0])} to ${plain(set[set.length - 1])}`;
    const b = m.getBounds(), inView = (p) => p && b.contains([p.lon, p.lat]);
    const layers = ['towns', 'capital', 'city', 'town', 'village', 'suburb', 'hamlet'].filter((id) => m.getLayer(id)), size = (f) => +(f.properties.population ?? f.properties.pop ?? 0);
    const biggest = m.queryRenderedFeatures({ layers }).sort((x, y) => size(y) - size(x))[0]?.properties.name;
    return inView(found) ? [found.name, found.suburb, found.near ? `near ${found.near}` : found.state].filter(Boolean).join(', ') : m.getZoom() < 5 || !biggest ? cfg.region : `${biggest} and around`;
  }
  // the map page: the map drawn again for paper, in a ruled frame with its grid letters, scale, compass, key and credits
  function drawMapPage(src, m, L, dpi) {
    const { P, C } = L, { c, g, k } = blank(P, dpi), box = (r) => [r.x * k, r.y * k, r.w * k, r.h * k];
    const title = pageTitle(m), b = m.getBounds(), sq = (lon, lat) => gridRef(Math.min(E - 1e-6, Math.max(W, lon)), Math.max(S + 1e-6, Math.min(N, lat))), a = sq(b.getWest(), b.getNorth()), z = sq(b.getEast(), b.getSouth());
    header(g, k, P, title, a === z ? `Grid square ${a}` : `Grid squares ${a} to ${z}`);
    g.lineWidth = 0.5 * k; g.strokeStyle = '#000'; g.strokeRect(...box({ x: L.plate.x + 0.25, y: L.plate.y + 0.25, w: L.plate.w - 0.5, h: L.plate.h - 0.5 }));
    g.drawImage(src, ...box(L.map));
    g.lineWidth = 0.25 * k; g.strokeRect(...box(L.map));
    // the black and white bars and grid letters, from the same sums as the screen's
    const marks = edgeMarks(m), fx = (L.map.w * k) / marks.top.len, fy = (L.map.h * k) / marks.left.len, mx = L.map.x * k, my = L.map.y * k, mw = L.map.w * k, mh = L.map.h * k, t = 1.3 * k, gap = 2.9 * k;
    g.fillStyle = '#000'; g.font = sans(k, 7.5, '700'); g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [p, l] of marks.top.ticks) g.fillRect(mx + p * fx, my - t, l * fx, t);
    for (const [p, l] of marks.bottom.ticks) g.fillRect(mx + p * fx, my + mh, l * fx, t);
    for (const [p, l] of marks.left.ticks) g.fillRect(mx - t, my + p * fy, t, l * fy);
    for (const [p, l] of marks.right.ticks) g.fillRect(mx + mw, my + p * fy, t, l * fy);
    for (const [p, s] of marks.top.labels) g.fillText(s, mx + p * fx, my - gap);
    for (const [p, s] of marks.bottom.labels) g.fillText(s, mx + p * fx, my + mh + gap);
    for (const [p, s] of marks.left.labels) g.fillText(s, mx - gap, my + p * fy);
    for (const [p, s] of marks.right.labels) g.fillText(s, mx + mw + gap, my + p * fy);
    // a scale bar about a fifth of the map wide
    const centre = m.getCenter(), across = ((40075016.7 * Math.cos((centre.lat * Math.PI) / 180)) / (512 * 2 ** m.getZoom())) * marks.top.len, mag = 10 ** Math.floor(Math.log10(across / 5));
    const bar = NICE.map((n) => n * mag).filter((n) => n <= across / 4).pop() || mag, bw = (bar / across) * mw, bx = mx + 2.5 * k, by = my + mh - 3.8 * k, bh = 1.8 * k;
    for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#fff' : '#000'; g.fillRect(bx + (i * bw) / 4, by, bw / 4, bh); }
    g.lineWidth = 0.25 * k; g.strokeStyle = '#000'; g.strokeRect(bx, by, bw, bh);
    const label = bar >= 1000 ? `${bar / 1000} km` : `${bar} m`; g.font = sans(k, 8.5); g.textAlign = 'left'; const lw = g.measureText(label).width;
    g.fillStyle = '#fff'; g.fillRect(bx + bw + 1.5 * k, by - 0.6 * k, lw + 2 * k, bh + 1.2 * k); g.fillStyle = '#000'; g.fillText(label, bx + bw + 2.5 * k, by + bh / 2);
    if (assets.roses[L.ink]) g.drawImage(assets.roses[L.ink], mx + mw - 27 * k, my + mh - 27 * k, 25 * k, 25 * k);
    // the facts, the key and the credits
    const t0 = trips[chosen];
    const facts = `Centre ${dm(centre.lat, 'N', 'S')}, ${dm(centre.lng, 'E', 'W')}. North is at the top. ${mapDay ? `Map of ${mapDay}, printed` : 'Printed'} ${today()}.${t0 ? ` Route: ${summary(t0)}` : ''}${numbersFrom && m.getZoom() >= 16 ? ` Street numbers from ${numbersFrom}.` : ''}${version ? ` Offline Atlas ${version}.` : ''}`;
    g.textBaseline = 'alphabetic'; g.fillStyle = '#000'; g.font = sans(k, 8.5); g.fillText(clip(g, facts, L.cw * k), EDGE * k, (L.plate.y + L.plate.h + 4.3) * k);
    const ky = L.plate.y + L.plate.h + 5.6;
    g.fillStyle = C.dark ? C.sea : C.paper; g.fillRect(EDGE * k, ky * k, L.cw * k, L.keyH * k);
    g.font = sans(k, 8);
    L.rows.forEach((row, r) => { const y = (ky + 1.2 + r * 4 + 2) * k; for (const e of row) { const x = (EDGE + 2 + e.x) * k; swatch(g, k, e, x, y, C); g.font = sans(k, 8); g.fillStyle = C.ink; g.textBaseline = 'middle'; g.fillText(e.label, x + 9.5 * k, y); } });
    g.textBaseline = 'alphabetic'; g.fillStyle = '#333'; g.font = sans(k, 6.5);
    L.credit.forEach((l, i) => g.fillText(l, EDGE * k, (ky + L.keyH + 1.4 + 2.1 + i * 2.6) * k));
    c.title = title;
    return c;
  }
  // the turn-by-turn pages: two columns, and the distance from the start beside each turn, for checking the odometer
  function directionPages(P, dpi, t) {
    const k = dpi / MM, set = stops.filter(has), cw = P.w - 2 * EDGE, colW = (cw - 8) / 2, textW = colW - 7 - 19, top = EDGE + 22, bottom = P.h - EDGE - 7;
    scratch.font = sans(10, 9);
    const items = []; let at = 0;
    t.legs.forEach((leg, li) => {
      if (t.legs.length > 1) items.push({ head: `${LETTERS[li]} to ${LETTERS[li + 1]}: ${set[li + 1]?.name || ''}, ${fmtKm(leg.summary.length)}, about ${fmtTime(leg.summary.time)}`, h: 6.5 });
      for (const mv of leg.maneuvers) {
        const lines = wrap(scratch, mv.instruction, textW * 10), then = mv.length > 0 && ![4, 5, 6].includes(mv.type);
        items.push({ mv, at, lines, then, h: lines.length * 3.7 + (then ? 3.2 : 0) + 2 }); at += mv.length;
      }
    });
    // fill the left column, then the right, then a new page
    const pages = [[]]; let col = 0, y = top;
    for (const it of items) {
      if (y + it.h > bottom) { if (col) { pages.push([]); col = 0; } else col = 1; y = top; }
      pages[pages.length - 1].push({ ...it, x: EDGE + col * (colW + 8), y }); y += it.h;
    }
    const name = `${plain(set[0])} to ${plain(set[set.length - 1])}`, n = pages.length;
    return pages.map((list, p) => {
      const { c, g } = blank(P, dpi);
      header(g, k, P, `Directions: ${name}`, `Page ${p + 2} of ${n + 1}`);
      g.fillStyle = '#000'; g.font = sans(k, 11, '700'); g.fillText(clip(g, summary(t), cw * k), EDGE * k, (EDGE + 15.5) * k);
      g.font = sans(k, 8); g.fillStyle = '#444'; g.fillText(t.boat ? 'The figure beside each step is the distance from the start. A guide only, not for navigation.' : 'The figure beside each turn is the distance from the start, to check against the odometer.', EDGE * k, (EDGE + 19.5) * k);
      g.strokeStyle = '#999'; g.lineWidth = 0.2 * k; g.beginPath(); g.moveTo((EDGE + colW + 4) * k, top * k); g.lineTo((EDGE + colW + 4) * k, bottom * k); g.stroke();
      for (const it of list) {
        const x = it.x * k, y = it.y * k;
        if (it.head) { g.fillStyle = '#000'; g.font = sans(k, 9.5, '700'); g.fillText(clip(g, it.head, colW * k), x, y + 4.2 * k); continue; }
        g.fillStyle = '#e9e4d3'; g.fillRect(x, y + 0.6 * k, 5.4 * k, 5.4 * k); g.strokeStyle = '#1d1b16'; g.lineWidth = 0.2 * k; g.strokeRect(x, y + 0.6 * k, 5.4 * k, 5.4 * k);
        g.fillStyle = '#000'; g.font = sans(k, 11, '700'); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(it.mv.arrow || TURN[it.mv.type] || '↑', x + 2.7 * k, y + 3.4 * k); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
        g.font = sans(k, 9); it.lines.forEach((l, i) => g.fillText(l, x + 7 * k, y + (3.4 + i * 3.7) * k));
        if (it.then) { g.font = sans(k, 7.5); g.fillStyle = '#555'; g.fillText(`Then ${fmtKm(it.mv.length)}`, x + 7 * k, y + (3.4 + it.lines.length * 3.7 - 0.5) * k); }
        g.fillStyle = '#000'; g.font = sans(k, 9, '700'); g.textAlign = 'right'; g.fillText(`${it.at.toFixed(1)} km`, x + colW * k, y + 3.4 * k); g.textAlign = 'left';
      }
      g.fillStyle = '#333'; g.font = sans(k, 6.5);
      const foot = t.boat ? `The way by water was worked out by Offline Atlas from where OpenStreetMap${mapDay ? ` of ${mapDay}` : ''} shows water. It doesn't know depths, tides, bridge heights, locks, weirs, speed limits or closed waters. A guide only, not for navigation. Printed ${today()}.${version ? ` Offline Atlas ${version}.` : ''}` : `Directions worked out by Valhalla from the OpenStreetMap road network${routesFrom ? ` of ${routesFrom}` : ''}. Roads change, and tracks can close after rain: check before you go. Printed ${today()}.${version ? ` Offline Atlas ${version}.` : ''}`;
      wrap(g, foot, cw * k).forEach((l, i) => g.fillText(l, EDGE * k, (P.h - EDGE - 3.6 + i * 2.6) * k));
      c.title = `Directions ${p + 1}`;
      return c;
    });
  }
  // the map drawn again off screen at print resolution: what's on screen, or the whole route
  async function drawPages(dpi = 300) {
    await loadAssets();
    const P = PAPERS[paper], ink = look === 'night' ? 'atlas' : look, trip = trips[chosen], L = planPage(P, ink, null);
    const box = document.createElement('div'), bw = 1000, bh = Math.round((bw * L.map.h) / L.map.w);
    box.className = 'print-box'; box.style.width = `${bw}px`; box.style.height = `${bh}px`; document.body.append(box);
    const { clientWidth: w, clientHeight: h } = map.getContainer(), whole = trip && $('p-fit').checked;
    let where = { center: map.getCenter(), zoom: map.getZoom() + Math.log2(Math.min(bw / w, bh / h)) };
    if (whole) { const b = new maplibregl.LngLatBounds(); for (const c of trip.line) b.extend(c); for (const s of stops.filter(has)) b.extend([s.lon, s.lat]); where = { bounds: b, fitBoundsOptions: { padding: { top: 60, bottom: 60, left: 50, right: 50 }, maxZoom: 16 } }; }
    let m;
    try {
      m = new maplibregl.Map({ container: box, style: atlasStyle(cfg, ink), ...where, interactive: false, attributionControl: false, fadeDuration: 0, pixelRatio: Math.min(4, ((L.map.w / MM) * dpi) / bw), canvasContextAttributes: { preserveDrawingBuffer: true } });
      atlasIcons(m, ink);
      await m.once('load'); pins(m); drawLine(m); drawRoute(m);
      await Promise.race([m.once('idle'), new Promise((r) => setTimeout(r, 30000))]);
      return [drawMapPage(m.getCanvas(), m, L, dpi), ...(trip ? directionPages(P, dpi, trip) : [])];
    } finally { m?.remove(); box.remove(); }
  }
  function showSheet(pages) {
    const P = PAPERS[paper];
    $('page-size').textContent = `@page { size: ${P.w}mm ${P.h}mm; margin: 0; }`;
    for (const c of pages) { c.style.width = `${P.w}mm`; c.style.height = `${P.h}mm`; }
    sheet.replaceChildren(...pages); sheetReady = true;
  }
  // a PDF needs nothing but the page pictures: the map page as a JPEG, the directions squeezed without loss where the browser can
  async function pdfImage(c, photo) {
    if (!photo && typeof CompressionStream === 'function') {
      const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, rgb = new Uint8Array(c.width * c.height * 3);
      for (let i = 0, j = 0; i < px.length; i += 4) { rgb[j++] = px[i]; rgb[j++] = px[i + 1]; rgb[j++] = px[i + 2]; }
      return { filter: 'FlateDecode', data: new Uint8Array(await new Response(new Blob([rgb]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()) };
    }
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.9));
    return { filter: 'DCTDecode', data: new Uint8Array(await blob.arrayBuffer()) };
  }
  async function makePdf(pages, P, title) {
    const pt = (mm) => ((mm / MM) * 72).toFixed(2), Wd = pt(P.w), Ht = pt(P.h), enc = new TextEncoder(), chunks = [], at = [];
    let size = 0;
    const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; chunks.push(b); size += b.length; };
    const obj = (n, head, data) => { at[n] = size; put(`${n} 0 obj\n${head}\n`); if (data) { put('stream\n'); put(data); put('\nendstream\n'); } put('endobj\n'); };
    const text = (s) => { let h = '<FEFF'; for (let i = 0; i < s.length; i++) h += s.charCodeAt(i).toString(16).padStart(4, '0'); return `${h}>`; };
    const d = new Date(), two = (v) => String(v).padStart(2, '0');
    put(new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52, 10, 37, 226, 227, 207, 211, 10]));
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + i * 3} 0 R`).join(' ')}] >>`);
    obj(3, `<< /Title ${text(title)} /Creator ${text(`Offline Atlas ${version}`.trim())} /CreationDate (D:${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}) >>`);
    for (let i = 0; i < pages.length; i++) {
      const c = pages[i], img = await pdfImage(c, i === 0), draw = enc.encode(`q ${Wd} 0 0 ${Ht} 0 0 cm /P Do Q`);
      obj(4 + i * 3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${Wd} ${Ht}] /Resources << /XObject << /P ${5 + i * 3} 0 R >> >> /Contents ${6 + i * 3} 0 R >>`);
      obj(5 + i * 3, `<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /${img.filter} /Length ${img.data.length} >>`, img.data);
      obj(6 + i * 3, `<< /Length ${draw.length} >>`, draw);
    }
    const xref = size, count = at.length;
    put(`xref\n0 ${count}\n0000000000 65535 f \n${at.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(chunks, { type: 'application/pdf' });
  }
  const download = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
  const fileName = (title) => `Offline Atlas - ${title}`.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 100);
  function printPanel() {
    const route = !!trips[chosen];
    for (const r of document.querySelectorAll('#printing input[name=paper]')) r.checked = r.value === paper;
    $('p-fit-row').hidden = !route;
    $('p-what').textContent = route ? 'A landscape page with the map and your route, then the directions, turn by turn, on the pages after it.' : "One landscape page of what's on the map, drawn again at about 300 dpi.";
    $('p-png').lastChild.textContent = route ? 'Save as images' : 'Save as image';  // keeps its icon
  }
  for (const r of document.querySelectorAll('#printing input[name=paper]')) r.addEventListener('change', () => { paper = r.value; localStorage.setItem('atlas-paper', paper); });
  async function output(what) {
    if (busy) return;
    busy = true; const before = $('s-place').textContent, note = (t) => { $('p-status').textContent = t; say(t); };
    for (const b of document.querySelectorAll('#printing .big')) b.disabled = true;
    let pages = [];
    try {
      note('Drawing the pages.');
      pages = await drawPages(300);
      const name = fileName(pages[0].title);
      if (what === 'print') { showSheet(pages); note(''); say(before); window.print(); pages = []; return; }
      if (what === 'pdf') { note('Making the PDF.'); download(await makePdf(pages, PAPERS[paper], pages[0].title), `${name}.pdf`); note(`Saved "${name}.pdf", ${pages.length} ${pages.length > 1 ? 'pages' : 'page'}.`); return; }
      for (let i = 0; i < pages.length; i++) {
        const blob = await new Promise((ok) => pages[i].toBlob(ok, 'image/png'));
        download(blob, pages.length > 1 ? `${name} (${i + 1} of ${pages.length}).png` : `${name}.png`);
        if (i < pages.length - 1) await new Promise((r) => setTimeout(r, 600));
      }
      note(pages.length > 1 ? `Saved ${pages.length} images: the map, then the directions.` : `Saved "${name}.png".`);
    } catch (e) { console.error(e); note("The pages couldn't be drawn. Zoom in a little and try again."); }
    finally { busy = false; for (const b of document.querySelectorAll('#printing .big')) b.disabled = false; for (const c of pages) c.width = 0; }
  }
  $('p-print').addEventListener('click', () => output('print'));
  $('p-pdf').addEventListener('click', () => output('pdf'));
  $('p-png').addEventListener('click', () => output('png'));
  addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'p') { e.preventDefault(); output('print'); } });
  // the browser's own Print menu can't wait for a fresh drawing, so it gets what's on the screen
  addEventListener('beforeprint', () => {
    if (sheetReady) return;
    try { map.redraw(); const { clientWidth: w, clientHeight: h } = map.getContainer(), P = PAPERS[paper]; showSheet([drawMapPage(map.getCanvas(), map, planPage(P, look, w / h), 150), ...(trips[chosen] ? directionPages(P, 150, trips[chosen]) : [])]); } catch (e) { console.error(e); }
  });
  addEventListener('afterprint', () => { sheetReady = false; for (const c of sheet.children) c.width = 0; sheet.replaceChildren(); });

  /* --- Home Assistant card: it sends pins and where to look --- */
  const ICONS = { red: 'atlas-pin', blue: 'atlas-pin-blue', green: 'atlas-pin-green', gold: 'atlas-pin-gold' };
  addEventListener('message', (e) => {
    const m = e.data; if (e.source !== parent || !m || m.source !== 'offline-atlas-card') return;
    const ok = (p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
    if (Array.isArray(m.pins)) { outside = m.pins.filter(ok).slice(0, 200).map((p) => ({ lat: p.lat, lon: p.lon, label: String(p.label ?? '').slice(0, 60), icon: ICONS[p.color] || ICONS.red })); pins(); }
    if (ok(m.view)) { const to = { center: [m.view.lon, m.view.lat], zoom: Math.min(18, Math.max(1, +m.view.zoom || 12)) }; m.view.move && !calm ? map.easeTo(to) : map.jumpTo(to); }
  });
  if (embed) map.once('load', () => parent.postMessage({ source: 'offline-atlas', ready: true }, '*'));
})();
