// preload-presentasi.cjs
// Preload bridge ringan & aman untuk aplikasi desktop portable Presentasi Batching Plant FRP
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: () => true,
  isPresentationPortable: () => true,
  enterFullscreen: () => ipcRenderer.send('enter-fullscreen'),
  exitFullscreen: () => ipcRenderer.send('exit-fullscreen'),
  toggleFullscreen: () => ipcRenderer.send('toggle-fullscreen'),
  isFullscreen: () => ipcRenderer.invoke('is-fullscreen'),
  onFullscreenChanged: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, isFs) => callback(Boolean(isFs));
    ipcRenderer.on('fullscreen-changed', handler);
    return () => ipcRenderer.removeListener('fullscreen-changed', handler);
  }
});
