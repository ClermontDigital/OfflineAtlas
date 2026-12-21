// The setup window: where the maps go, which extras, and how the download is going
const $ = (id) => document.getElementById(id);
const NAMES = { map: 'The map', places: 'Place names', roads: 'Road names for the Finder', routes: 'Directions', numbers: 'Street numbers', satellite: 'Satellite pictures' };
const SIZES = { map: 2.85e9, routes: 0.56e9, numbers: 0.12e9, satellite: 3.6e9 };
const EXTRAS = ['routes', 'numbers', 'satellite'];
let state, finished = null;

const gb = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`);
const month = (ym) => { const [y, m] = String(ym).split('-').map(Number); return m ? new Date(y, m - 1, 1).toLocaleDateString('en-AU', { month: 'long', year: 'numeric' }) : ym; };
const day = (d) => (d ? new Date(`${d}T00:00`).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
const want = () => Object.fromEntries(EXTRAS.map((k) => [k, $(`w-${k}`).checked]));

function show() {
  const s = state.status || {};
  $('folder').textContent = state.data;
  $('heading').textContent = state.first ? 'Get the maps' : 'Your maps';
  $('intro').textContent = state.first
    ? 'The atlas keeps its maps on this computer. Download them once, here, and it works without the internet from then on.'
    : 'These are the maps on this computer. Update looks for newer ones and downloads only what has changed.';
  $('go').textContent = state.first ? 'Download' : 'Update';
  $('open').hidden = state.first;
  $('version').textContent = `Offline Atlas ${state.version}.`;
  const have = {
    map: s.map && `You have the map of ${day(s.map)}${s.roads ? '' : ', without road names yet'}.`,
    routes: s.routes && `You have the road network of ${month(s.routes)}.`,
    numbers: s.numbers && `You have the numbers from the ${month(s.numbers)} address file.`,
    satellite: s.satellite && `You have them, downloaded ${day(s.satellite)}.`,
  };
  for (const el of document.querySelectorAll('.have')) el.textContent = have[el.dataset.for] || '';
  sum();
}

// how much is left to download, against the room on the drive
function sum() {
  const s = state.status || {}, w = want();
  const need = (s.map ? 0 : SIZES.map) + EXTRAS.reduce((n, k) => n + (w[k] && !s[k] ? SIZES[k] : 0), 0);
  const free = s.free ? ` The drive has ${gb(s.free)} free.` : '';
  $('free').textContent = need ? `About ${gb(need)} to download.${free}` : `Nothing new to download unless there's a newer version.${free}`;
}

function busy(on) {
  for (const el of document.querySelectorAll('input:not([disabled]), #change')) el.disabled = on;
  $('go').hidden = on; $('stop').hidden = !on; $('open').hidden = on || state.first;
}

function row(part) {
  let li = $(`step-${part}`);
  if (!li) {
    li = document.createElement('li'); li.id = `step-${part}`;
    li.innerHTML = '<b></b><span class="text"></span><div class="bar-out" hidden><div class="bar-in"></div></div>';
    li.querySelector('b').textContent = NAMES[part] || part;
    $('steps').append(li);
  }
  return li;
}

window.atlas.onProgress((m) => {
  if (m.part) {
    const li = row(m.part), bar = li.querySelector('.bar-out');
    if (m.error) { li.className = 'error'; li.querySelector('.text').textContent = m.error; bar.hidden = true; return; }
    if (m.text) li.querySelector('.text').textContent = m.total ? `${m.text} ${gb(m.done)} of ${gb(m.total)}.` : m.text;
    li.className = m.ready ? 'ready' : m.skipped ? 'skipped' : '';
    bar.hidden = !m.total || m.ready;
    if (m.total) li.querySelector('.bar-in').style.width = `${Math.min(100, (100 * m.done) / m.total).toFixed(1)}%`;
  }
  if (m.finished) finished = m;
  if ('exited' in m) done();
});

async function done() {
  state = await window.atlas.state();
  busy(false); show();
  const st = $('status');
  if (!finished) { st.textContent = 'Stopped. Choose Download to carry on where it left off.'; st.className = 'status bad'; }
  else if (finished.failed?.length) { st.textContent = `Not everything worked: ${finished.failed.map((p) => NAMES[p] || p).join(', ')}. Try again to carry on.`; st.className = 'status bad'; }
  else { st.textContent = 'All done. The atlas is ready, and works without the internet.'; st.className = 'status'; }
  $('open').hidden = state.first;
  if (!state.first) $('open').focus();
}

$('go').addEventListener('click', async () => {
  finished = null; $('steps').replaceChildren(); $('status').textContent = ''; $('status').className = 'status';
  const w = want();
  for (const p of ['map', 'places', 'roads', ...EXTRAS.filter((k) => w[k])]) row(p).querySelector('.text').textContent = 'Waiting.';
  $('progress').hidden = false; busy(true);
  if (!(await window.atlas.start(w, false))) { busy(false); $('progress').hidden = true; }
});
$('stop').addEventListener('click', () => window.atlas.stop());
$('open').addEventListener('click', () => window.atlas.open());
$('change').addEventListener('click', async () => { const r = await window.atlas.folder(); if (r) { state.data = r.data; state.status = r.status; state.first = !r.status.map; show(); } });
for (const k of EXTRAS) $(`w-${k}`).addEventListener('change', sum);
document.addEventListener('click', (e) => { const a = e.target.closest('a[data-link]'); if (a) { e.preventDefault(); window.atlas.link(a.href); } });

(async () => {
  state = await window.atlas.state();
  for (const k of EXTRAS) $(`w-${k}`).checked = !!state.want[k];
  show();
  if (state.running) { $('progress').hidden = false; busy(true); }
})();
