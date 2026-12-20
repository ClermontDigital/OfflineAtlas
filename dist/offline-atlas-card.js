/* Offline Atlas card for Home Assistant. https://github.com/ClermontDigital/OfflineAtlas */
const VERSION = '1.4.0';
const PUTTY = '#cbc5b2', INK = '#1d1b16';

class OfflineAtlasCard extends HTMLElement {
  static getStubConfig() { return { url: `http://${location.hostname}:8095`, zoom: 11, entities: ['zone.home'] }; }
  static getConfigForm() {
    return {
      schema: [
        { name: 'url', required: true, selector: { text: { type: 'url' } } },
        { name: 'title', selector: { text: {} } },
        { name: 'entities', selector: { entity: { multiple: true, filter: [{ domain: ['zone', 'person', 'device_tracker', 'geo_location', 'sensor', 'binary_sensor'] }] } } },
        { name: 'look', selector: { select: { mode: 'dropdown', options: [{ value: 'atlas', label: 'Atlas' }, { value: 'chart', label: 'Old chart' }, { value: 'night', label: 'Night' }, { value: 'satellite', label: 'Satellite' }] } } },
        { name: 'zoom', selector: { number: { min: 2, max: 18, step: 0.5, mode: 'slider' } } },
        { name: 'height', selector: { number: { min: 200, max: 1400, step: 10, mode: 'box', unit_of_measurement: 'px' } } },
        { name: 'follow', selector: { boolean: {} } },
        { name: 'start_action', selector: { action: {} } },
      ],
      computeLabel: (s) => ({ url: 'Atlas address', title: 'Title', entities: 'Show on the map', look: 'Map', zoom: 'Zoom', height: 'Height', follow: 'Keep the first one centred', start_action: 'Start button (when the atlas is off)' })[s.name],
      computeHelper: (s) => ({ url: 'Where the atlas container runs, like http://192.168.1.10:8095', entities: 'Anything with a location. The map opens on the first one.', look: 'Satellite needs the extra download on the atlas.' })[s.name],
    };
  }

  setConfig(config) {
    let url;
    try { url = new URL(config.url); } catch { throw new Error('Set url to the address of your atlas, like http://192.168.1.10:8095'); }
    if (!/^https?:$/.test(url.protocol)) throw new Error('The atlas address has to start with http:// or https://');
    this._base = url.origin + url.pathname.replace(/\/$/, '');
    this._origin = url.origin;
    this._config = { zoom: 11, height: 480, entities: [], follow: false, ...config };
    this._entities = (this._config.entities || []).map((e) => (typeof e === 'string' ? { entity: e } : e));
    this._ready = false; this._sent = '';
    if (this.isConnected) this._build();
  }
  set hass(hass) { this._hass = hass; this._send(); }
  getCardSize() { return Math.ceil((this._config?.height || 480) / 50); }
  getGridOptions() { return { columns: 'full', rows: 8, min_columns: 6, min_rows: 4 }; }

  connectedCallback() {
    this._onMessage = (e) => { if (e.source !== this._frame?.contentWindow || e.origin !== this._origin || e.data?.source !== 'offline-atlas') return; this._ready = true; this._sent = ''; this._view = ''; this._send(); };
    addEventListener('message', this._onMessage);
    if (this._config) this._build();
  }
  disconnectedCallback() { removeEventListener('message', this._onMessage); clearTimeout(this._retry); this._frame = null; this._ready = false; }

  _build() {
    const root = this.shadowRoot || this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>
      :host { display: block; height: 100%; }
      ha-card { height: 100%; min-height: ${Number(this._config.height) || 480}px; display: flex; flex-direction: column; overflow: hidden; background: #0e363e; }
      .title { padding: 10px 14px 4px; font: 700 18px/1.2 'Times New Roman', serif; color: #f0c24b; text-shadow: 1px 1px 0 #000; }
      .body { position: relative; flex: 1; min-height: 0; }
      iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
      .off { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 14px; padding: 20px; text-align: center; color: #f3efdf; font: 15px/1.45 Arial, Helvetica, sans-serif; }
      .off strong { font-size: 18px; color: #f0c24b; } .off p { margin: 0; max-width: 46ch; overflow-wrap: anywhere; } .row { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
      button, a { min-height: 44px; box-sizing: border-box; padding: 11px 18px; border: 0; background: ${PUTTY}; color: ${INK}; font: 700 15px Arial, Helvetica, sans-serif; text-decoration: none; cursor: pointer; box-shadow: inset 1px 1px 0 #f8f4e6, inset -1px -1px 0 #2c2a22, inset 2px 2px 0 #e4dfcf, inset -2px -2px 0 #78725f; }
      button:active, a:active { box-shadow: inset 1px 1px 0 #78725f, inset -1px -1px 0 #f8f4e6, inset 2px 2px 0 #2c2a22; }
      :focus-visible { outline: 2px dotted ${INK}; outline-offset: -6px; }
    </style><ha-card><div class="title" hidden></div><div class="body"></div></ha-card>`;
    const title = root.querySelector('.title');
    if (this._config.title) { title.hidden = false; title.textContent = this._config.title; }
    this._body = root.querySelector('.body');
    this._open();
  }

  async _open() {
    clearTimeout(this._retry); this._frame = null; this._ready = false;
    if (location.protocol === 'https:' && this._base.startsWith('http:')) {
      return this._message("Can't show the atlas here", "You're using Home Assistant over https, and browsers won't put an http page inside it. Open Home Assistant at its home address instead, or open the atlas by itself.", [this._link()]);
    }
    const token = (this._token = {});
    let up = false;
    try { await fetch(`${this._base}/atlas.config.json`, { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(6000) }); up = true; } catch { /* off, or not reachable */ }
    if (this._token !== token || !this._body) return;
    if (up) {
      const f = document.createElement('iframe'); f.title = this._config.title || 'Offline Atlas'; f.src = `${this._base}/?embed&look=${encodeURIComponent(this._config.look || 'atlas')}`;
      this._body.replaceChildren(f); this._frame = f; return;
    }
    const buttons = [this._button('Try again', () => this._open())];
    if (this._config.start_action) buttons.unshift(this._button('Start the atlas', () => this._start()));
    this._message("The atlas isn't running", `Nothing answered at ${this._base}. Start its container, then try again.`, buttons);
    this._retry = setTimeout(() => this._open(), 30000);
  }
  async _start() {
    const a = this._config.start_action, name = a.perform_action || a.service;
    if (name) { const [domain, service] = name.split('.'); try { await this._hass.callService(domain, service, a.data || a.service_data || {}, a.target); } catch (e) { return this._message("Couldn't start the atlas", e.message || String(e), [this._button('Try again', () => this._open())]); } }
    this._message('Starting the atlas', 'This takes a few seconds.', []); this._retry = setTimeout(() => this._open(), 5000);
  }
  _button(text, fn) { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.addEventListener('click', fn); return b; }
  _link() { const a = document.createElement('a'); a.textContent = 'Open the atlas'; a.href = this._base; a.target = '_blank'; a.rel = 'noopener'; return a; }
  _message(head, text, actions) {
    const d = document.createElement('div'), h = document.createElement('strong'), p = document.createElement('p'), r = document.createElement('div');
    d.className = 'off'; d.setAttribute('role', 'status'); r.className = 'row'; h.textContent = head; p.textContent = text; r.append(...actions); d.append(h, p, r); this._body.replaceChildren(d);
  }

  _send() {
    if (!this._ready || !this._hass || !this._frame) return;
    const pins = [];
    for (const e of this._entities) {
      const s = this._hass.states[e.entity], a = s?.attributes;
      if (!a || !Number.isFinite(a.latitude) || !Number.isFinite(a.longitude)) continue;
      const domain = e.entity.split('.')[0];
      pins.push({ lat: a.latitude, lon: a.longitude, label: e.name ?? a.friendly_name ?? e.entity, color: e.color || { zone: 'green', person: 'blue', device_tracker: 'blue' }[domain] || 'red' });
    }
    const now = JSON.stringify(pins);
    if (now === this._sent) return;
    this._sent = now;
    const first = pins[0], at = first && `${first.lat},${first.lon}`;
    const view = first && (!this._view || (this._config.follow && at !== this._view)) ? { lat: first.lat, lon: first.lon, zoom: this._config.zoom, move: !!this._view } : undefined;
    if (view) this._view = at;
    this._frame.contentWindow.postMessage({ source: 'offline-atlas-card', pins, view }, this._origin);
  }
}
if (!customElements.get('offline-atlas-card')) {
  customElements.define('offline-atlas-card', OfflineAtlasCard);
  (window.customCards ??= []).push({ type: 'offline-atlas-card', name: 'Offline Atlas', description: 'An atlas that works with no internet, with your home, people and sensors on it.', preview: false, documentationURL: 'https://github.com/ClermontDigital/OfflineAtlas' });
  console.info(`Offline Atlas card ${VERSION}`);
}
