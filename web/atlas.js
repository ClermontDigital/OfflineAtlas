/* Offline Atlas: the page. No outside requests: everything comes from this server. */
(async () => {
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const embed = params.has('embed');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // always ask the server: it lets browsers keep the list of maps for a month, which would hide one that's been added since
  const json = (url) => fetch(url, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [cfg, towns, tiles, app, edition] = await Promise.all(['atlas.config.json', 'places/towns.json', 'tiles/index.json', 'version.json', 'places/edition.json'].map(json));
  const numbered = tiles?.includes('numbers') ? await json('places/numbers.json') : null;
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
  $('about').replaceChildren(...[['Atlas version', version], ['Map', mapDay], ['Place names downloaded', day(edition?.places)], ['Street numbers', numbersFrom], ['Satellite pictures downloaded', tiles?.includes('satellite') && day(edition?.satellite)]].filter(([, v]) => v).map(([k, v]) => { const li = document.createElement('li'), b = document.createElement('b'); b.textContent = v; li.append(`${k}: `, b); return li; }));
  if (edition?.latest && version && newer(edition.latest, version)) $('about').append(Object.assign(document.createElement('li'), { textContent: `Version ${edition.latest} is out. The README says how to update.` }));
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
  const hasPhotos = !!tiles?.includes('satellite');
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
    if (complained || !/tiles\/osm-vector/.test(String(e.error?.url || e.error?.message || ''))) return;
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
  function rulers(m = map, edges = screenEdges) {
    const { clientWidth: w, clientHeight: h } = m.getContainer();
    const side = (el, len, at, origin, dir, count, label, css) => {
      // sample along the edge, so it's right on the curved globe too
      const n = Math.max(8, Math.round(len / 12)), pts = [];
      for (let i = 0; i <= n; i++) { const p = (len * i) / n; pts.push([p, at(p)]); }
      const where = (v) => { for (let i = 1; i < pts.length; i++) { const [p0, a] = pts[i - 1], [p1, b] = pts[i]; if ((a - v) * (b - v) <= 0 && a !== b && Math.abs(a - b) < 60) return p0 + ((p1 - p0) * (v - a)) / (b - a); } return null; };
      const lo = Math.min(pts[0][1], pts[n][1]), hi = Math.max(pts[0][1], pts[n][1]), perDeg = len / Math.max(1e-6, hi - lo);
      const out = document.createDocumentFragment(), pc = (v) => `${((v / len) * 100).toFixed(3)}%`;
      const step = STEPS.filter((s) => s * perDeg >= 26).pop() || 10;
      for (let k = Math.floor(lo / step); k <= hi / step; k++) {
        if (((k % 2) + 2) % 2) continue;
        const a = where(k * step) ?? (k * step < lo ? (dir > 0 ? 0 : len) : null), b = where((k + 1) * step) ?? ((k + 1) * step > hi ? (dir > 0 ? len : 0) : null);
        if (a == null || b == null) continue;
        const t = document.createElement('i'); t.style.cssText = `${css[0]}:${pc(Math.min(a, b))};${css[1]}:${pc(Math.abs(b - a))}`; out.append(t);
      }
      for (let i = 0; i < count; i++) {
        const g0 = origin + dir * i * cell, g1 = origin + dir * (i + 1) * cell;
        if (Math.max(g0, g1) < lo || Math.min(g0, g1) > hi) continue;
        const a = where(g0) ?? 0, b = where(g1) ?? len;
        if (b - a < 15) continue;
        const t = document.createElement('b'); t.textContent = label(i); t.style[css[0]] = pc((a + b) / 2); out.append(t);
      }
      el.replaceChildren(out);
    };
    const mid = m.getCenter().lng, near = (v) => v - 360 * Math.round((v - mid) / 360);
    const X = (y) => (p) => near(m.unproject([p, y]).lng), Y = (x) => (p) => m.unproject([x, p]).lat;
    side(edges.top, w, X(0), W, 1, cols, letter, ['left', 'width']);
    side(edges.bottom, w, X(h), W, 1, cols, letter, ['left', 'width']);
    side(edges.left, h, Y(0), N, -1, rows, (i) => i + 1, ['top', 'height']);
    side(edges.right, h, Y(w), N, -1, rows, (i) => i + 1, ['top', 'height']);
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
  const pins = (m = map) => m.getSource('pins')?.setData({ type: 'FeatureCollection', features: [...outside, ...(found ? [found] : [])].map((p) => ({ type: 'Feature', properties: { label: p.label, icon: p.icon }, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } })) });
  map.on('load', () => pins());

  /* --- Maps: the same place in other inks, or from above --- */
  const lookButtons = [...document.querySelectorAll('#looks button')];
  const paintKey = (dl, C) => {
    for (const k of dl.querySelectorAll('.road')) { k.style.setProperty('--a', C[k.dataset.ink]); k.style.setProperty('--b', C[`${k.dataset.ink}Edge`]); }
    for (const [v, c] of Object.entries({ track: C.track, rail: C.rail, river: C.river, border: C.border, bg: C.dark ? C.sea : C.paper, ink: C.ink })) dl.style.setProperty(`--k-${v}`, c);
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
    map.once('style.load', () => { atlasIcons(map, look); pins(); drawLine(); });
    map.setStyle(atlasStyle(cfg, look), { diff: false });
  }
  for (const b of lookButtons) {
    if (b.value === 'satellite' && !hasPhotos) { b.disabled = true; b.querySelector('small').textContent = 'Not downloaded. Set ATLAS_SATELLITE=yes in .env, then run update.sh.'; }
    b.addEventListener('click', () => setLook(b.value));
  }
  inks();
  if (asked === 'satellite' && !hasPhotos) notice("The satellite pictures aren't downloaded, so this is the atlas map.", 6000);

  /* --- Finder --- */
  const KINDS = { P: 'Town', PPLA: 'State capital', PPLC: 'Capital city', PPLX: 'Suburb', PPLL: 'Locality', HMSD: 'Homestead', FRM: 'Farm', STM: 'Creek or river', WLL: 'Bore or well', WTRH: 'Waterhole', SPNG: 'Spring', DAM: 'Dam', LK: 'Lake', RSV: 'Reservoir', RES: 'Reserve', PRK: 'Park', MT: 'Mountain', HLL: 'Hill', ISL: 'Island', BCH: 'Beach', BAY: 'Bay', HSP: 'Hospital', AIRP: 'Airport', RSTN: 'Railway station' };
  const WEIGHT = { ADDRESS: -20, ROAD: 2.5, PPLC: 0, PPLA: 0, PPL: 1, PPLX: 2, PPLL: 2, HSP: 2, AIRP: 2, PRK: 3, ISL: 3, STM: 4, LK: 4, DAM: 4, MT: 4, BCH: 4, WTRH: 4, SPNG: 4 };
  const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f'’.]/g, '').toLowerCase().replace(/\bmt\b/g, 'mount').replace(/\bst\b/g, 'saint').replace(/\bck\b/g, 'creek');
  let places = null, loading = null, byName = new Map();
  const loadPlaces = () => loading ??= fetch('places/places.tsv').then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); }).then((t) => {
    places = t.split('\n').filter(Boolean).map((l) => { const [name, code, state, lat, lon, pop] = l.split('\t'); return { name, key: fold(name), code, state, lat: +lat, lon: +lon, pop: +pop || 0 }; });
    byName = new Map(); for (const p of places) if (p.code.startsWith('PPL')) byName.has(p.key) ? byName.get(p.key).push(p) : byName.set(p.key, [p]);
  }).catch(() => { loading = null; $('count').textContent = "The list of places isn't here yet. Run update.sh to download it."; });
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
  let turn = 0;
  async function search() {
    const mine = ++turn, q = fold($('q').value.trim()), rq = roadKey($('q').value), ul = $('hits');
    if (!places) { $('count').textContent = 'Opening the index.'; await loadPlaces(); }
    const [roads, addresses] = await Promise.all([roadsFor(rq), addressesFor($('q').value)]);
    if (mine !== turn || !places) return;
    if (q.length < 2) { ul.replaceChildren(); $('count').textContent = `${places.length.toLocaleString('en-AU')} places${roadIndex.roads ? ` and ${roadIndex.roads.toLocaleString('en-AU')} roads` : ''} in the index.`; return; }
    const c = map.getCenter(), here = { lat: c.lat, lon: c.lng }, local = map.getZoom() > 6;
    const hits = [];
    const look = (list, ...asked) => { for (const p of list) {
      let fit = Infinity;
      for (const q of asked) { const i = p.key.indexOf(q); if (i === 0 || p.key[i - 1] === ' ') fit = Math.min(fit, p.key === q ? 0 : i ? 20 : 8); }
      // "pitt street dubbo": the road's name, then where it is
      if (fit === Infinity && p.where) { const all = ` ${p.key}${p.where}`; if (asked.some((q) => q.includes(' ') && q.split(/[ ,]+/).every((w) => all.includes(` ${w}`)))) fit = asked.some((q) => q.startsWith(`${p.key} `) || q.startsWith(`${p.key},`)) ? 4 : 12; }
      if (fit === Infinity) continue;
      hits.push([fit + (WEIGHT[p.code] ?? (p.code.startsWith('PPL') ? 1 : 5)) - Math.log10(p.pop + 1) * 1.6 + (local ? Math.min(12, km(here, p) / 60) : km(here, p) / 2000), p]);
    } };
    look(places, q); look(roads, rq, q);
    hits.sort((a, b) => a[0] - b[0]); hits.unshift(...addresses.map((p) => [0, p]));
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

  const buttons = { finder: $('b-find'), looks: $('b-looks'), key: $('b-key') };
  const right = ['looks', 'key']; // these two share the right-hand side
  function panel(id, show = $(id).hidden) {
    for (const other of Object.keys(buttons)) if (other === id || narrow() || (show && right.includes(id) && right.includes(other))) { const on = other === id && show; $(other).hidden = !on; buttons[other].setAttribute('aria-expanded', on); }
    map.resize();
    if (id === 'finder' && show) { $('q').focus(); $('q').select(); search(); }
  }
  $('b-find').addEventListener('click', () => panel('finder')); $('b-key').addEventListener('click', () => panel('key')); $('b-looks').addEventListener('click', () => panel('looks'));
  $('b-home').addEventListener('click', () => { found = null; pins(); say(`The whole of ${cfg.region}.`); map[calm ? 'jumpTo' : 'flyTo'](home()); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { for (const id of Object.keys(buttons)) if (!$(id).hidden) panel(id, false); if (measuring) measure(false); } if (e.key === '/' && !/INPUT/.test(document.activeElement.tagName) && !embed) { e.preventDefault(); panel('finder', true); } });

  /* --- Measure --- */
  let measuring = false, line = [];
  const drawLine = (m = map) => m.getSource('measure').setData({ type: 'FeatureCollection', features: [...line.map((c) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: c } })), ...(line.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: line } }] : [])] });
  function measure(on = !measuring) {
    measuring = on; line = []; drawLine(); $('b-measure').setAttribute('aria-pressed', on); map.getCanvas().style.cursor = on ? 'crosshair' : '';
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

  /* --- Print: one landscape page, drawn again at about 300 dpi instead of copying the screen --- */
  const sheet = $('sheet'), sheetEdges = edgesOf(sheet);
  let sheetReady = false;
  const NICE = [1, 2, 5];
  function fillSheet(m, ink, image) {
    const { clientWidth: w, clientHeight: h } = m.getContainer(), c = m.getCenter(), C = atlasLooks[ink];
    sheet.style.setProperty('--ratio', w / h);
    $('sheet-img').src = image;
    rulers(m, sheetEdges);
    // a scale bar about a fifth of the map wide; it stays right whatever paper it's printed on
    const across = ((40075016.7 * Math.cos((c.lat * Math.PI) / 180)) / (512 * 2 ** m.getZoom())) * w, mag = 10 ** Math.floor(Math.log10(across / 5));
    const bar = NICE.map((n) => n * mag).filter((n) => n <= across / 4).pop();
    $('sheet-bar').style.setProperty('--len', bar / across); $('sheet-scale').textContent = bar >= 1000 ? `${bar / 1000} km` : `${bar} m`;
    // name the page after the pin, or the biggest place on it
    const b = m.getBounds(), inView = (p) => p && b.contains([p.lon, p.lat]);
    const layers = ['towns', 'capital', 'city', 'town', 'village', 'suburb', 'hamlet'].filter((id) => m.getLayer(id));
    const size = (f) => +(f.properties.population ?? f.properties.pop ?? 0);
    const biggest = m.queryRenderedFeatures({ layers }).sort((x, y) => size(y) - size(x))[0]?.properties.name;
    $('sheet-place').textContent = inView(found) ? [found.name, found.suburb, found.near ? `near ${found.near}` : found.state].filter(Boolean).join(', ') : m.getZoom() < 5 || !biggest ? cfg.region : `${biggest} and around`;
    const sq = (lon, lat) => gridRef(Math.min(E - 1e-6, Math.max(W, lon)), Math.max(S + 1e-6, Math.min(N, lat))), a = sq(b.getWest(), b.getNorth()), z = sq(b.getEast(), b.getSouth());
    $('sheet-grid').textContent = a === z ? `Grid square ${a}` : `Grid squares ${a} to ${z}`;
    $('sheet-facts').textContent = `Centre ${dm(c.lat, 'N', 'S')}, ${dm(c.lng, 'E', 'W')}. North is at the top. ${mapDay ? `Map of ${mapDay}, printed` : 'Printed'} ${new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' })}.${numbersFrom && m.getZoom() >= 16 ? ` Street numbers from ${numbersFrom}.` : ''}${version ? ` Offline Atlas ${version}.` : ''}`;
    paintRose(sheet, C);
    const key = document.createElement('div');
    for (const dt of document.querySelectorAll('#key dt')) { const pair = document.createElement('span'); pair.append(...dt.cloneNode(true).childNodes, dt.nextElementSibling.textContent); key.append(pair); }
    paintKey(key, C); $('sheet-key').replaceChildren(key);
    const credit = $('credit').cloneNode(true); if (!C.photo) credit.querySelector('.photo').remove(); if (!cfg.numbers) credit.querySelector('.numbers').remove(); $('sheet-credit').textContent = credit.textContent;
    sheetReady = true;
  }
  async function printPage() {
    if ($('b-print').disabled) return;
    const before = $('s-place').textContent; $('b-print').disabled = true; say('Drawing the page to print.');
    const box = document.createElement('div'); box.className = 'print-box'; document.body.append(box);
    const ink = look === 'night' ? 'atlas' : look; // a black page would only waste ink
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    let m;
    try {
      m = new maplibregl.Map({ container: box, style: atlasStyle(cfg, ink), center: map.getCenter(), zoom: map.getZoom() + Math.log2(Math.min(box.clientWidth / w, box.clientHeight / h)), interactive: false, attributionControl: false, fadeDuration: 0, pixelRatio: 3, canvasContextAttributes: { preserveDrawingBuffer: true } });
      atlasIcons(m, ink);
      await m.once('load'); pins(m); drawLine(m);
      await Promise.race([m.once('idle'), new Promise((r) => setTimeout(r, 20000))]);
      fillSheet(m, ink, m.getCanvas().toDataURL('image/png'));
      await $('sheet-img').decode();
      say(before); window.print();
    } catch (e) { console.error(e); say("The page couldn't be drawn. Zoom in a little and try again."); } finally { m?.remove(); box.remove(); $('b-print').disabled = false; }
  }
  $('b-print').addEventListener('click', printPage);
  addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'p') { e.preventDefault(); printPage(); } });
  // the browser's own Print menu can't wait for a fresh drawing, so it gets what's on the screen
  addEventListener('beforeprint', () => { if (sheetReady) return; map.redraw(); fillSheet(map, look, map.getCanvas().toDataURL('image/png')); });
  addEventListener('afterprint', () => { sheetReady = false; });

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
