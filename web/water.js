/* Boat directions: the way across water between two points, worked out in the page from the map's own water.
 *
 * There's no network of waterways to follow as there is for roads, so the water itself is the road. The map's sea,
 * rivers, canals and lakes are drawn white on black on a hidden map, the picture becomes a grid of water and land,
 * and the shortest way through the water cells is found, kept off the banks where there's room.
 *
 * One picture can't be both fine enough for a canal and wide enough for a coast, so each end gets a stack of pictures
 * centred on it, each several times wider and coarser than the last, and the two stacks meet in one picture that holds
 * both ends. Near each end the way is found on the fine pictures; far from both, on a coarse one.
 *
 * It knows where the water is and nothing else: not depth, tides, bridge heights, locks, weirs, speed limits or
 * closed waters. It is a guide to which way the water goes, not for navigation.
 */
const N = 1024;          // cells along each side of a picture
// The map zoom each level is drawn at: a cell is 4 m at the equator at the finest (3 to 3.7 m in Australia), then 25 m,
// 150 m and 300 m. The map's tiles hold rivers drawn as lines from zoom 9 and the sea from zoom 8, so those two levels
// sit exactly there, and the two coarsest (1.9 km and 11 km) are drawn from the atlas's outline of the world's land.
const ZOOM = [14.2, 11.6, 9, 8, 5.4, 2.8];
const OUTLINE = 4;       // the first level drawn from the outline
const EARTH = 40075016.686;
const SNAP = 300;        // an end may be this many fine cells (about a kilometre) from the water
const POND = 5000;       // water of fewer cells than this (about 6 hectares) with no way out isn't where a trip starts

let host = null, hidden = null;

function style(src) {
  const fill = (id, source, layer, color, show) => ({ id, type: 'fill', source, ...(layer ? { 'source-layer': layer } : {}), layout: { visibility: show ? 'visible' : 'none' }, paint: { 'fill-color': color, 'fill-antialias': false } });
  return {
    version: 8,
    sources: { osm: { type: 'vector', url: src.tiles }, world: { type: 'geojson', data: src.world }, states: { type: 'geojson', data: src.states } },
    layers: [{ id: 'ground', type: 'background', paint: { 'background-color': '#000' } },
      fill('ocean', 'osm', 'ocean', '#fff', true), fill('water', 'osm', 'water_polygons', '#fff', true),
      // a river or canal drawn only as a line, or too thin to show at this size, still joins up; a dam stops it
      { id: 'thin', type: 'line', source: 'osm', 'source-layer': 'water_lines', filter: ['all', ['in', ['get', 'kind'], ['literal', ['river', 'canal']]], ['!=', ['get', 'tunnel'], true]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 3 } },
      fill('dam', 'osm', 'dam_polygons', '#000', true),
      { id: 'dam-line', type: 'line', source: 'osm', 'source-layer': 'dam_lines', paint: { 'line-color': '#000', 'line-width': 2.5 } },
      fill('world', 'world', null, '#000', false), fill('states', 'states', null, '#000', false)],
  };
}

async function picture(maplibregl, src, center, level) {
  if (!hidden) {
    host = document.createElement('div');
    Object.assign(host.style, { position: 'fixed', left: '-20000px', top: '0', width: `${N}px`, height: `${N}px`, visibility: 'hidden', pointerEvents: 'none' });
    host.setAttribute('aria-hidden', 'true'); document.body.append(host);
    hidden = new maplibregl.Map({ container: host, style: style(src), center, zoom: 10, interactive: false, attributionControl: false, fadeDuration: 0, pixelRatio: 1, renderWorldCopies: false, maxZoom: 22, canvasContextAttributes: { preserveDrawingBuffer: true, antialias: false } });
    await hidden.once('load');
  }
  const m = hidden, zoom = ZOOM[level], far = level >= OUTLINE;
  m.setPaintProperty('ground', 'background-color', far ? '#fff' : '#000');
  for (const id of ['ocean', 'water', 'thin', 'dam', 'dam-line']) m.setLayoutProperty(id, 'visibility', far ? 'none' : 'visible');
  for (const id of ['world', 'states']) m.setLayoutProperty(id, 'visibility', far ? 'visible' : 'none');
  m.jumpTo({ center, zoom, bearing: 0, pitch: 0 });
  await Promise.race([new Promise((r) => { m.once('idle', r); m.triggerRepaint(); }), new Promise((r) => setTimeout(r, 25000))]);
  const c = document.createElement('canvas'); c.width = N; c.height = N;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(m.getCanvas(), 0, 0, N, N);
  const px = g.getImageData(0, 0, N, N).data, water = new Uint8Array(N * N);
  for (let i = 0, p = 0; i < water.length; i++, p += 4) water[i] = px[p] > 110 ? 1 : 0;
  const a = maplibregl.MercatorCoordinate.fromLngLat(m.unproject([0, 0])), b = maplibregl.MercatorCoordinate.fromLngLat(m.unproject([N, N]));
  const grid = { level, water, x0: a.x, y0: a.y, sx: (b.x - a.x) / N, sy: (b.y - a.y) / N, rowM: new Float32Array(N) };
  if (!far) seams(grid, Math.min(14, Math.floor(zoom)));
  for (let y = 0; y < N; y++) {
    const my = grid.y0 + (y + 0.5) * grid.sy, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * my)));
    grid.rowM[y] = grid.sx * EARTH * Math.cos(lat);   // metres across a cell in this row
  }
  banks(grid);
  src.seen?.(grid);   // for tests
  return grid;
}

// Water is cut into the map's tiles, and where two tiles meet the drawing can leave a hair of land across a river.
// Along each of those lines, land a cell or two thick with water on both sides of it is water.
function seams(g, z) {
  const w = g.water, n = 2 ** z;
  for (let k = Math.ceil(g.x0 * n); k / n < g.x0 + N * g.sx; k++) {
    const c = Math.round((k / n - g.x0) / g.sx); if (c < 2 || c > N - 2) continue;
    for (let y = 0, i = c; y < N; y++, i += N) if (w[i - 2] && w[i + 1]) { w[i - 1] = 1; w[i] = 1; }
  }
  for (let k = Math.ceil(g.y0 * n); k / n < g.y0 + N * g.sy; k++) {
    const r = Math.round((k / n - g.y0) / g.sy); if (r < 2 || r > N - 2) continue;
    for (let x = 0, i = r * N; x < N; x++, i++) if (w[i - 2 * N] && w[i + N]) { w[i - N] = 1; w[i] = 1; }
  }
}

// how many cells each water cell is from land (up to 30), so the way can keep off the banks
function banks(g) {
  const d = new Uint8Array(N * N), w = g.water;
  for (let i = 0; i < d.length; i++) d[i] = w[i] ? 30 : 0;
  for (let y = 1; y < N - 1; y++) for (let x = 1, i = y * N + 1; x < N - 1; x++, i++) if (d[i]) d[i] = Math.min(d[i], d[i - 1] + 1, d[i - N] + 1, d[i - N - 1] + 1, d[i - N + 1] + 1);
  for (let y = N - 2; y > 0; y--) for (let x = N - 2, i = y * N + x; x > 0; x--, i--) if (d[i]) d[i] = Math.min(d[i], d[i + 1] + 1, d[i + N] + 1, d[i + N + 1] + 1, d[i + N - 1] + 1);
  g.off = d;
}

const cellOf = (g, mx, my) => { const x = Math.floor((mx - g.x0) / g.sx), y = Math.floor((my - g.y0) / g.sy); return x < 0 || y < 0 || x >= N || y >= N ? -1 : y * N + x; };
const mercOf = (g, i) => [g.x0 + ((i % N) + 0.5) * g.sx, g.y0 + (Math.floor(i / N) + 0.5) * g.sy];

function nearestWater(g, mx, my, only = null) {
  const cx = Math.floor((mx - g.x0) / g.sx), cy = Math.floor((my - g.y0) / g.sy);
  let best = -1, bd = Infinity;
  for (let r = 0; r <= SNAP && best < 0; r++) {
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
      if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== r || x < 1 || y < 1 || x >= N - 1 || y >= N - 1) continue;
      const i = y * N + x; if (!g.water[i] || (only && only[i] === Infinity)) continue;
      // not the very edge of the water where there's better a step away
      const dd = (x - cx) ** 2 + (y - cy) ** 2 - Math.min(g.off[i], 3) * 2;
      if (dd < bd) { bd = dd; best = i; }
    }
  }
  return best;
}

/* The cheapest way from the seeds to everywhere (or until `stop` says so). Costs are metres, weighted up near the
 * banks so the way keeps to the middle of a canal but doesn't wander in open water. */
function spread(g, seeds, { target = -1, goals = null, blocked = null } = {}) {
  const { water, off, rowM } = g, dist = new Float32Array(N * N).fill(Infinity), prev = new Int32Array(N * N).fill(-1);
  const R = g.level ? 2 : 7, weight = new Float32Array(31);
  for (let d = 0; d <= 30; d++) weight[d] = d >= R ? 1 : 1 + 4 * ((R - d) / R) ** 2;
  const hc = [], hi = [];   // a binary heap of costs and cells
  const push = (c, i) => { let k = hc.length; hc.push(c); hi.push(i); while (k) { const p = (k - 1) >> 1; if (hc[p] <= c) break; hc[k] = hc[p]; hi[k] = hi[p]; k = p; } hc[k] = c; hi[k] = i; };
  const pop = () => {
    const c = hc[0], i = hi[0], lc = hc.pop(), li = hi.pop(), n = hc.length;
    if (n) { let k = 0; for (;;) { let a = 2 * k + 1; if (a >= n) break; if (a + 1 < n && hc[a + 1] < hc[a]) a++; if (hc[a] >= lc) break; hc[k] = hc[a]; hi[k] = hi[a]; k = a; } hc[k] = lc; hi[k] = li; }
    return [c, i];
  };
  for (const [i, c] of seeds) if (c < dist[i]) { dist[i] = c; push(dist[i], i); }
  const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1];
  let best = Infinity, bestAt = -1;
  while (hc.length) {
    const [c, i] = pop();
    if (c > dist[i]) continue;
    if (i === target) { best = c; bestAt = i; break; }
    if (goals) { if (c >= best) break; const t = c + goals[i]; if (t < best) { best = t; bestAt = i; } }
    const x = i % N, y = (i - x) / N;
    if (x < 1 || y < 1 || x >= N - 1 || y >= N - 1) continue;
    const wi = weight[off[i]], m = rowM[y];
    for (let k = 0; k < 8; k++) {
      const j = i + DX[k] + DY[k] * N;
      if (!water[j] || (blocked && blocked[j])) continue;
      if (k > 3 && (!water[i + DX[k]] || !water[i + DY[k] * N])) continue;   // no cutting a corner of land
      const nc = Math.fround(c + (k > 3 ? 1.41421 : 1) * m * 0.5 * (wi + weight[off[j]]));   // as dist holds it
      if (nc < dist[j]) { dist[j] = nc; prev[j] = i; push(nc, j); }
    }
  }
  return { dist, prev, best, bestAt };
}

/* Where a trip starts: the nearest water to the point, and everywhere that can be reached from it. A pond, a pool or
 * a dam near the point is passed over for the next nearest water, so a place name that sits on land finds the river. */
function setOut(g, mx, my) {
  for (let go = 0; go < 8; go++) {
    const s = nearestWater(g, mx, my); if (s < 0) return null;
    const found = spread(g, [[s, 0]]);
    let n = 0, edge = false;
    for (let i = 0; i < N * N; i++) if (found.dist[i] !== Infinity) { n++; const x = i % N; if (x < 2 || x > N - 3 || i < 2 * N || i >= N * (N - 2)) edge = true; }
    if (n >= POND || edge) return { s, found };
    for (let i = 0; i < N * N; i++) if (found.dist[i] !== Infinity) g.water[i] = 0;
  }
  return null;
}

/* Carries what a fine picture found into a coarser one: each coarse cell the fine search reached starts with the
 * fine search's cost, and coarse cells inside the fine picture that it didn't reach are shut, because the fine picture
 * knows better than the coarse one what joins up. */
function handOn(fine, found, coarse) {
  const cost = new Float32Array(N * N).fill(Infinity), from = new Int32Array(N * N).fill(-1), shut = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) {
    const d = found.dist[i]; if (d === Infinity) continue;
    const [mx, my] = mercOf(fine, i), j = cellOf(coarse, mx, my);
    if (j >= 0 && d < cost[j]) { cost[j] = d; from[j] = i; }
  }
  // the fine picture's own edge cells are where the water carries on, so only shut what's well inside it
  const pad = 3 * fine.sx, ax = fine.x0 + pad, bx = fine.x0 + N * fine.sx - pad, ay = fine.y0 + pad, by = fine.y0 + N * fine.sy - pad;
  for (let j = 0; j < N * N; j++) {
    if (cost[j] !== Infinity) { coarse.water[j] = 1; continue; }
    const x = coarse.x0 + (j % N) * coarse.sx, y = coarse.y0 + Math.floor(j / N) * coarse.sy;
    if (x > ax && x + coarse.sx < bx && y > ay && y + coarse.sy < by) shut[j] = 1;
  }
  return { cost, from, shut };
}

// the cells from where a search started to cell i
function chain(prev, i) { const out = []; for (let k = i; k >= 0; k = prev[k]) out.push(k); return out.reverse(); }

// fewer, straighter legs: a leg may skip the cells between while it stays in water as far off the banks as its ends
function straighten(g, cells) {
  if (cells.length < 3) return cells;
  const room = g.level ? 1 : 3;
  const clear = (a, b) => {
    const ax = a % N, ay = (a - ax) / N, bx = b % N, by = (b - bx) / N, n = Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 2;
    const need = Math.min(room, g.off[a], g.off[b]);
    for (let s = 1; s < n; s++) { const i = Math.round(ay + ((by - ay) * s) / n) * N + Math.round(ax + ((bx - ax) * s) / n); if (!g.water[i] || g.off[i] < need) return false; }
    return true;
  };
  const out = [cells[0]]; let a = 0;
  while (a < cells.length - 1) {
    let lo = a + 1, hi = Math.min(cells.length - 1, a + 400);
    if (!clear(cells[a], cells[hi])) { while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (clear(cells[a], cells[mid])) lo = mid; else hi = mid; } hi = lo; }
    out.push(cells[hi]); a = hi;
  }
  // then again over the corners that are left, until none can go
  for (let pass = 0; pass < 6; pass++) {
    let cut = false;
    for (let i = 0; i < out.length - 2; i++) { let j = out.length - 1; while (j > i + 1 && !clear(out[i], out[j])) j--; if (j > i + 1) { out.splice(i + 1, j - i - 1); cut = true; } }
    if (!cut) break;
  }
  return out;
}

function lngLats(maplibregl, g, cells) { return straighten(g, cells).map((i) => { const [x, y] = mercOf(g, i), p = new maplibregl.MercatorCoordinate(x, y).toLngLat(); return [p.lng, p.lat]; }); }

export class BoatError extends Error { constructor(code) { super(code); this.code = code; } }

/* The way by water from `from` to `to` ({lat, lon}). Returns { line: [[lon, lat], …], metres }.
 * `src` is { tiles, world, states }: the map's tiles.json and the atlas's two outline files.
 * Throws BoatError('from' | 'to') when that end isn't near water, BoatError('apart') when no water joins them. */
export async function boatWay(maplibregl, src, from, to, alive = () => true) {
  const M = (p) => maplibregl.MercatorCoordinate.fromLngLat([p.lon, p.lat]);
  const a = M(from), b = M(to), midLat = (from.lat + to.lat) / 2, perUnit = EARTH * Math.cos((midLat * Math.PI) / 180);
  const span = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) * perUnit;
  const wide = (level) => (N * perUnit) / (512 * 2 ** ZOOM[level]);   // metres across a picture
  let top = 0; while (top < ZOOM.length - 1 && wide(top) * 0.6 < span) top++;
  const draw = (c, level) => picture(maplibregl, src, c, level);
  const mid = new maplibregl.MercatorCoordinate((a.x + b.x) / 2, (a.y + b.y) / 2).toLngLat();
  const gone = () => { if (!alive()) throw new BoatError('stopped'); };

  if (top === 0) {
    const g = await draw([mid.lng, mid.lat], 0); gone();
    const out = setOut(g, a.x, a.y); if (!out) throw new BoatError('from');
    // the other end is the nearest water that can be reached, not just the nearest water
    const t = nearestWater(g, b.x, b.y, out.found.dist);
    if (t < 0) throw new BoatError(nearestWater(g, b.x, b.y) < 0 ? 'to' : 'apart');
    return finish([lngLats(maplibregl, g, chain(out.found.prev, t))], from, to);
  }

  // each end's stack of pictures, fine to coarse, and what was found on each
  const stack = async (p, m, which) => {
    const out = [];
    for (let level = 0; level < top; level++) {
      const g = await draw([p.lon, p.lat], level); gone();
      if (!level) { const o = setOut(g, m.x, m.y); if (!o) throw new BoatError(which); out.push({ g, link: null, found: o.found }); }
      else {
        const link = handOn(out[level - 1].g, out[level - 1].found, g), seeds = [];
        for (let i = 0; i < N * N; i++) if (link.cost[i] !== Infinity) seeds.push([i, link.cost[i]]);
        out.push({ g, link, found: spread(g, seeds, { blocked: link.shut }) });
      }
      await new Promise((r) => setTimeout(r));   // let the page breathe
    }
    return out;
  };
  const A = await stack(from, a, 'from'), B = await stack(to, b, 'to');
  const g = await draw([mid.lng, mid.lat], top); gone();
  const la = handOn(A[top - 1].g, A[top - 1].found, g), lb = handOn(B[top - 1].g, B[top - 1].found, g);
  const seeds = []; for (let i = 0; i < N * N; i++) if (la.cost[i] !== Infinity) seeds.push([i, la.cost[i]]);
  const shut = la.shut; for (let i = 0; i < N * N; i++) if (lb.shut[i]) shut[i] = 1;
  const f = spread(g, seeds, { goals: lb.cost, blocked: shut });
  if (f.bestAt < 0) throw new BoatError('apart');

  const across = chain(f.prev, f.bestAt), parts = [];
  // down one end's stack from a cell of the picture above it, back to that end
  const down = (S, link, cell) => {
    const legs = []; let from_ = link.from[cell];
    for (let level = top - 1; level >= 0; level--) {
      const cells = chain(S[level].found.prev, from_);
      legs.push(lngLats(maplibregl, S[level].g, cells));
      if (level) from_ = S[level].link.from[cells[0]];
    }
    return legs;   // each runs from nearer the end to further from it; the list runs coarse to fine
  };
  parts.push(...down(A, la, across[0]).reverse());
  parts.push(lngLats(maplibregl, g, across));
  parts.push(...down(B, lb, f.bestAt).map((leg) => leg.reverse()));
  return finish(parts, from, to);
}

function finish(parts, from, to) {
  const line = [];
  for (const part of parts) for (const p of part) { const q = line[line.length - 1]; if (!q || Math.abs(q[0] - p[0]) > 1e-7 || Math.abs(q[1] - p[1]) > 1e-7) line.push(p); }
  let metres = 0; for (let i = 1; i < line.length; i++) metres += between(line[i - 1], line[i]);
  return { line, metres, ashore: [between([from.lon, from.lat], line[0]), between([to.lon, to.lat], line[line.length - 1])] };
}

export function between(p, q) {
  const r = Math.PI / 180, dLat = (q[1] - p[1]) * r, dLon = (q[0] - p[0]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(p[1] * r) * Math.cos(q[1] * r) * Math.sin(dLon / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}

export function bearing(p, q) {
  const r = Math.PI / 180, y = Math.sin((q[0] - p[0]) * r) * Math.cos(q[1] * r);
  const x = Math.cos(p[1] * r) * Math.sin(q[1] * r) - Math.sin(p[1] * r) * Math.cos(q[1] * r) * Math.cos((q[0] - p[0]) * r);
  return ((Math.atan2(y, x) / r) + 360) % 360;
}
