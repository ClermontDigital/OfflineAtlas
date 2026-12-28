/* Offline Atlas: the part that keeps working when the server can't be reached.
 *
 * The page only switches this on once someone saves a map on their device (Maps, Save the map on screen). From then
 * on every request the page makes comes through here:
 *   - map pieces and lettering come from what's saved if it's there, and from the server if not
 *   - the page itself and its lists come from the server while it answers, so they stay current, and from what's
 *     saved when it doesn't
 * What's saved is put there by the page (web/offline.js), not by this file. */
const WAIT = 4000;        // how long the server gets to answer for the page before the saved copy is used
const WAIT_PIECE = 15000; // and for a piece of map that isn't saved: a small server can be slow without being gone
const LOOK = 30000;       // while the server isn't answering, how often to look for it again
let down = false, looked = 0;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const missing = () => new Response('', { status: 504, statusText: 'Not saved on this device' });

/* The saved copy of what's asked for. The atlas page is the same page whatever follows the ? in its address. */
async function saved(request, url) {
  if (request.mode === 'navigate' && /\/(index\.html)?$/.test(url.pathname)) {
    return (await caches.match(new URL('index.html', self.registration.scope).href)) || caches.match(self.registration.scope);
  }
  return (await caches.match(url.href)) || (url.search ? caches.match(url.href, { ignoreSearch: true }) : undefined);
}

async function fromServer(request, wait) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), wait);
  try {
    const answer = await fetch(request, { signal: stop.signal });
    down = false;
    return answer;
  } catch (e) {
    down = true; looked = Date.now();
    throw e;
  } finally { clearTimeout(timer); }
}

/* While the server is away nothing waits on it: one small request now and then finds out when it's back. */
function look() {
  if (Date.now() - looked < LOOK) return;
  looked = Date.now();
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), WAIT);
  fetch(new URL('version.json?live', self.registration.scope), { cache: 'no-store', signal: stop.signal })
    .then((r) => { if (r.ok) down = false; }).catch(() => {}).finally(() => clearTimeout(timer));
}

/* A newer copy of something that's saved replaces it, so the saved page doesn't fall behind the server's. */
async function refresh(url, answer) {
  if (!answer.ok || answer.status !== 200) return;
  const shell = await caches.open('atlas-shell');
  if (await shell.match(url.href)) await shell.put(url.href, answer);
}

self.addEventListener('fetch', (e) => {
  const request = e.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  // never answered from here: the routing engine, the page's check that the server is there, and the page fetching
  // what it's about to save
  if (url.pathname.startsWith('/routes/') || url.searchParams.has('live') || request.headers.has('x-atlas-direct')) return;
  const lasting = /^\/(tiles\/[^/]+\/\d+\/|glyphs\/)/.test(url.pathname);
  e.respondWith((async () => {
    if (lasting || down) {
      const kept = await saved(request, url);
      if (kept) return kept;
      if (down) { look(); return missing(); }
    }
    try {
      const answer = await fromServer(request, lasting ? WAIT_PIECE : WAIT);
      if (!lasting) e.waitUntil(refresh(url, answer.clone()).catch(() => {}));
      return answer;
    } catch {
      return (await saved(request, url)) || missing();
    }
  })());
});
