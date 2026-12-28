// preload-tv-wall.cjs
// Preload bridge ringan & strictly READ-ONLY untuk FRP TV Wall Monitor Portable
const { contextBridge, ipcRenderer } = require('electron');

function subscribeChannel(channel, callback) {
  if (typeof callback !== 'function') return () => {};
  const handler = (_event, data) => callback(data);
  ipcRenderer.on(channel, handler);
  return () => {
    ipcRenderer.removeListener(channel, handler);
  };
}

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: () => true,
  isTvWallPortable: () => true,

  // Fullscreen layar TV
  enterFullscreen: () => ipcRenderer.send('enter-fullscreen'),
  exitFullscreen: () => ipcRenderer.send('exit-fullscreen'),
  toggleFullscreen: () => ipcRenderer.send('toggle-fullscreen'),
  isFullscreen: () => ipcRenderer.invoke('is-fullscreen'),
  onFullscreenChanged: (callback) => subscribeChannel('fullscreen-changed', callback),

  // Firebase Firestore READ-ONLY (plant_live_status & plant_daily_history)
  cloudSyncGetStatus: () => ipcRenderer.invoke('cloudSync:get-status'),
  cloudSyncSaveConfig: (payload) => ipcRenderer.invoke('cloudSync:save-config', payload),
  cloudSyncClearCredentials: () => ipcRenderer.invoke('cloudSync:clear-credentials'),
  cloudSyncFetchAllLivePlants: () => ipcRenderer.invoke('cloudSync:fetch-all-live-plants'),
  tvWallFetchDailyHistory: (payload) => ipcRenderer.invoke('tvWall:fetch-daily-history', payload),
  tvWallTestConnection: () => ipcRenderer.invoke('tvWall:test-connection'),
  tvWallSelectJsonFile: () => ipcRenderer.invoke('tvWall:select-json-file'),
  onCloudSyncStatusUpdated: (callback) => subscribeChannel('cloudSync:status-updated', callback)
});
