// what the setup page may ask of the app, and nothing more
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('atlas', {
  state: () => ipcRenderer.invoke('setup:state'),
  folder: () => ipcRenderer.invoke('setup:folder'),
  start: (want, force) => ipcRenderer.invoke('setup:start', { want, force }),
  stop: () => ipcRenderer.invoke('setup:stop'),
  open: () => ipcRenderer.invoke('setup:open'),
  showFolder: () => ipcRenderer.invoke('setup:show-folder'),
  link: (url) => ipcRenderer.invoke('setup:link', url),
  onProgress: (fn) => ipcRenderer.on('setup:progress', (e, m) => fn(m)),
});
