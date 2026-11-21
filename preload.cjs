// Preload script for secure Dual-Monitor Electron window & IPC synchronization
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

  // Kontrol Jendela & Multi-Monitor
  exitFullscreen: () => ipcRenderer.send('exit-fullscreen'),
  enterFullscreen: () => ipcRenderer.send('enter-fullscreen'),
  openDevTools: () => ipcRenderer.send('open-devtools'),
  restartApp: () => ipcRenderer.send('restart-app'),
  shutdownApp: () => ipcRenderer.send('shutdown-app'),
  getDisplays: () => ipcRenderer.invoke('get-displays'),
  openMimicWindow: () => ipcRenderer.send('open-mimic-window'),
  closeMimicWindow: () => ipcRenderer.send('close-mimic-window'),
  moveMimicToDisplay: (displayId) => ipcRenderer.send('move-mimic-to-display', displayId),
  toggleMimicFullscreen: () => ipcRenderer.send('toggle-mimic-fullscreen'),

  // Sinkronisasi State Real-Time (Window 1 -> Main -> Window 2)
  syncHmiState: (state) => ipcRenderer.send('hmi:sync-state', state),
  requestHmiState: () => ipcRenderer.send('hmi:request-state'),
  onStateUpdated: (callback) => subscribeChannel('hmi:state-updated', callback),
  onRequestState: (callback) => subscribeChannel('hmi:request-state', callback),

  // Aksi Kontrol Manual dari Mimic Panel (Window 2 -> Main -> Window 1)
  sendMimicAction: (action) => ipcRenderer.send('mimic:control-action', action),
  onRemoteAction: (callback) => subscribeChannel('hmi:remote-action', callback),

  // Sinyal Input Hardware / Arduino Mega 2560 USB Serial (Main -> Kedua Window serentak)
  sendHardwareSignal: (payload) => ipcRenderer.send('hardware:button-event', payload),
  onHardwareButtonUpdate: (callback) => subscribeChannel('hardware:button-update', callback),
  onDisplaysChanged: (callback) => subscribeChannel('displays:changed', callback),

  // Pemilihan USB Serial Port Arduino Mega 2560 di Electron
  setPreferredSerialPort: (portName) => ipcRenderer.send('serial:set-preferred-port', portName),
  selectSerialPort: (portId) => ipcRenderer.send('serial:select-port-response', portId),
  onSerialPortsAvailable: (callback) => subscribeChannel('serial:ports-available', callback)
});

window.addEventListener('DOMContentLoaded', () => {
  console.log('Electron Dual-Monitor IPC bridge initialized under secure contextIsolation.');
});
