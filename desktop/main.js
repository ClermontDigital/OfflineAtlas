// Offline Atlas on a Mac or a Windows PC: the same atlas as on a NAS, in its own window, with the map server and the
// directions engine running beside it on this computer only.
const { app, BrowserWindow, Menu, dialog, ipcMain, shell, session, net } = require('electron');
const fs = require('fs'), path = require('path');
const side = require('./sidecars');

const RELEASES = 'https://github.com/ClermontDigital/OfflineAtlas/releases';
const paths = side.locate(app.isPackaged ? process.resourcesPath : __dirname, app.isPackaged);
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const logDir = () => path.join(app.getPath('userData'), 'logs');
// big files don't belong in a Windows roaming profile
const defaultData = () => process.platform === 'win32'
  ? path.join(process.env.LOCALAPPDATA || app.getPath('userData'), 'Offline Atlas', 'data')
  : path.join(app.getPath('userData'), 'data');

let settings, atlasWin = null, setupWin = null, map = null, routes = null, updating = null, starting = null, quitting = false;

function load() {
  try { settings = JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch { settings = {}; }
  settings.data ||= defaultData();
  settings.want ||= { routes: true, numbers: true, satellite: false };
}
function save() { fs.mkdirSync(path.dirname(settingsFile()), { recursive: true }); fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)); }
const hasMap = () => fs.existsSync(path.join(settings.data, 'osm-vector.mbtiles'));
const wanted = () => Object.keys(settings.want).filter((k) => settings.want[k]);

/* --- the atlas window --- */
// one start at a time
function startAtlas() {
  starting ||= begin().finally(() => { starting = null; });
  return starting;
}
async function begin() {
  stopServers();
  fs.mkdirSync(logDir(), { recursive: true });
  try {
    routes = settings.want.routes ? await side.startRoutes({ paths, data: settings.data, log: path.join(logDir(), 'directions.log') }).catch((e) => { console.error(e); return null; }) : null;
    side.setRoutes(settings.data, routes?.url, true);
    map = await side.startMap({ paths, data: settings.data, runDir: app.getPath('userData'), log: path.join(logDir(), 'map.log') });
  } catch (e) {
    stopServers();
    const r = await dialog.showMessageBox({ type: 'error', message: "The map couldn't start.", detail: `${e.message}\n\nThe log is in ${logDir()}.`, buttons: ['Download the maps again', 'Quit'] });
    if (r.response === 0) return openSetup();
    return app.quit();
  }
  checkLatest();
  if (!atlasWin) {
    atlasWin = new BrowserWindow({ width: 1320, height: 880, minWidth: 760, minHeight: 540, show: false, backgroundColor: '#0d2a2a', title: 'Offline Atlas',
      webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
    atlasWin.once('ready-to-show', () => atlasWin.show());
    atlasWin.on('closed', () => { atlasWin = null; if (!setupWin) app.quit(); });
    keepInside(atlasWin.webContents);
  }
  atlasWin.loadURL(map.url);
}

// links to other sites open in the browser; the atlas stays the only page in its window
function keepInside(wc) {
  const local = (u) => map && u.startsWith(map.url);
  wc.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url) && !local(url)) shell.openExternal(url); return { action: 'deny' }; });
  wc.on('will-navigate', (e, url) => { if (!local(url)) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
}

// is there a newer Offline Atlas? Quietly, and only if there's internet
async function checkLatest() {
  try {
    const r = await net.fetch('https://api.github.com/repos/ClermontDigital/OfflineAtlas/releases/latest', { signal: AbortSignal.timeout(5000) });
    const tag = (await r.json()).tag_name?.replace(/^v/, '');
    if (!tag) return;
    const file = path.join(settings.data, 'places', 'edition.json'), e = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (e.latest !== tag) { e.latest = tag; fs.writeFileSync(file, JSON.stringify(e)); }
  } catch { /* offline is normal */ }
}

function stopServers() { side.stop(map); side.stop(routes); map = routes = null; }

/* --- getting the maps --- */
function openSetup() {
  if (setupWin) return setupWin.focus();
  setupWin = new BrowserWindow({ width: 780, height: 800, minWidth: 600, minHeight: 560, title: 'Offline Atlas: the maps', backgroundColor: '#0d2a2a',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false } });
  setupWin.setMenuBarVisibility(false);
  setupWin.loadFile(path.join(__dirname, 'setup.html'));
  setupWin.on('closed', () => {
    setupWin = null;
    if (updating) { side.stop(updating); updating = null; }
    if (quitting) return;
    if (atlasWin) atlasWin.focus(); else if (hasMap()) startAtlas(); else app.quit();
  });
}

ipcMain.handle('setup:state', async () => ({
  data: settings.data, want: settings.want, version: app.getVersion(), first: !hasMap(), running: !!updating,
  status: await side.status({ paths, data: settings.data }),
}));

ipcMain.handle('setup:folder', async () => {
  const r = await dialog.showOpenDialog(setupWin, { title: 'Where to keep the maps', buttonLabel: 'Keep them here', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  let dir = r.filePaths[0];
  // an empty folder, or one with maps in it, is used as it is; anywhere else gets a folder of its own
  const inside = fs.readdirSync(dir).filter((f) => !f.startsWith('.'));
  if (inside.length && !inside.includes('osm-vector.mbtiles') && !inside.includes('places')) dir = path.join(dir, 'Offline Atlas maps');
  settings.data = dir; save();
  return { data: dir, status: await side.status({ paths, data: dir }) };
});

ipcMain.handle('setup:start', async (e, { want, force }) => {
  if (updating) return false;
  // unticking an extra deletes it: check first
  const status = await side.status({ paths, data: settings.data });
  const losing = [['routes', 'directions'], ['numbers', 'street numbers'], ['satellite', 'satellite pictures']].filter(([k]) => !want[k] && status[k]).map(([, n]) => n);
  if (losing.length) {
    const r = await dialog.showMessageBox(setupWin, { type: 'question', buttons: ['Delete them', 'Keep them'], defaultId: 1, cancelId: 1,
      message: `Delete the ${losing.join(' and ')}?`, detail: "They're unticked, so they'll be removed from this computer to free the space. You can download them again later." });
    if (r.response !== 0) return false;
  }
  settings.want = want; save();
  // the map server holds its files open, and Windows won't replace a file that's open
  if (atlasWin) { atlasWin.destroy(); atlasWin = null; }
  stopServers();
  fs.mkdirSync(settings.data, { recursive: true }); fs.mkdirSync(logDir(), { recursive: true });
  updating = side.runData({ paths, data: settings.data, want: wanted(), force, version: app.getVersion(), log: path.join(logDir(), 'download.log'),
    onLine: (m) => setupWin?.webContents.send('setup:progress', m) });
  const code = await updating.done;
  updating = null;
  setupWin?.webContents.send('setup:progress', { exited: code });
  return true;
});

ipcMain.handle('setup:stop', () => side.stop(updating));
// closing the window opens the atlas (or brings it forward)
ipcMain.handle('setup:open', () => setupWin?.close());
ipcMain.handle('setup:show-folder', () => shell.openPath(settings.data));
ipcMain.handle('setup:link', (e, url) => { if (url.startsWith('https://')) shell.openExternal(url); });

/* --- menus --- */
function menu() {
  const mac = process.platform === 'darwin';
  const maps = [
    { label: 'Download and Update Maps…', accelerator: 'CmdOrCtrl+U', click: openSetup },
    { label: 'Show the Map Files', click: () => shell.openPath(settings.data) },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{ role: 'appMenu', submenu: [{ role: 'about' }, { type: 'separator' }, ...maps, { type: 'separator' }, { role: 'services' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] }] : []),
    { label: 'File', submenu: [...(mac ? [] : [...maps, { type: 'separator' }]), mac ? { role: 'close' } : { role: 'quit', label: 'Exit' }] },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'reload', label: 'Start the Page Again' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' }] },
    { role: 'windowMenu' },
    { role: 'help', submenu: [
      { label: 'Offline Atlas on GitHub', click: () => shell.openExternal('https://github.com/ClermontDigital/OfflineAtlas#on-a-mac-or-a-windows-pc') },
      { label: 'Get the Newest Version', click: () => shell.openExternal(`${RELEASES}/latest`) },
      { label: 'Show the Logs', click: () => { fs.mkdirSync(logDir(), { recursive: true }); shell.openPath(logDir()); } },
    ] },
  ]));
}

/* --- starting and stopping --- */
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { const w = setupWin || atlasWin; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
  app.whenReady().then(() => {
    load(); menu();
    app.setAboutPanelOptions({ applicationName: 'Offline Atlas', applicationVersion: app.getVersion(), copyright: 'Clermont Digital. Map data © OpenStreetMap contributors.', website: 'https://github.com/ClermontDigital/OfflineAtlas' });
    // only what the atlas uses: its own position, and full screen
    session.defaultSession.setPermissionRequestHandler((wc, perm, ok) => ok(['geolocation', 'fullscreen', 'clipboard-sanitized-write'].includes(perm)));
    // Save as PDF and Save as image ask where to put the file, starting in Downloads
    session.defaultSession.on('will-download', (e, item) => item.setSaveDialogOptions({ defaultPath: path.join(app.getPath('downloads'), item.getFilename()) }));
    if (hasMap()) startAtlas(); else openSetup();
  });
  app.on('window-all-closed', () => { if (!setupWin) app.quit(); });
  app.on('before-quit', () => { quitting = true; side.stop(updating); stopServers(); });
  app.on('activate', () => { if (!atlasWin && !setupWin) (hasMap() ? startAtlas() : openSetup()); });
}
