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
  getLocalIp: () => ipcRenderer.invoke('network:get-local-ip'),
  openMimicWindow: () => ipcRenderer.send('open-mimic-window'),
  closeMimicWindow: () => ipcRenderer.send('close-mimic-window'),
  moveMimicToDisplay: (displayId) => ipcRenderer.send('move-mimic-to-display', displayId),
  toggleMimicFullscreen: () => ipcRenderer.send('toggle-mimic-fullscreen'),
  restoreMainWindow: () => ipcRenderer.send('restore-main-window'),
  printTicketSilent: (htmlContent, options) => ipcRenderer.invoke('print:silent-ticket', htmlContent, options),

  // Sinkronisasi State Real-Time (Window 1 -> Main -> Window 2)
  syncHmiState: (state) => ipcRenderer.send('hmi:sync-state', state),
  requestHmiState: () => ipcRenderer.send('hmi:request-state'),
  onStateUpdated: (callback) => subscribeChannel('hmi:state-updated', callback),
  onRequestState: (callback) => subscribeChannel('hmi:request-state', callback),

  // Aksi Kontrol Manual dari Mimic Panel (Window 2 -> Main -> Window 1)
  sendMimicAction: (action) => ipcRenderer.send('mimic:control-action', action),
  onRemoteAction: (callback) => subscribeChannel('hmi:remote-action', callback),
  updateTicketingDispatchStatus: (payload) => ipcRenderer.send('ticketing:update-dispatch-status', payload),
  reportHmiActiveBatch: (payload) => ipcRenderer.send('ticketing:active-batch', payload),
  setTicketingIntegrationMode: (mode) => ipcRenderer.send('ticketing:set-integration-mode', mode),

  // Live HMI -> Halaman Animasi Presentasi Manajemen (via Local Server Port 3001)
  publishPresentationLive: (payload) => ipcRenderer.send('presentation:live-update', payload),
  onPresentationSyncRequest: (callback) => subscribeChannel('presentation:request-sync', callback),
  onPresentationConfirmRfid: (callback) => subscribeChannel('presentation:confirm-rfid', callback),

  // Sinyal Input Hardware / Arduino Mega 2560 USB Serial (Main -> Kedua Window serentak)
  sendHardwareSignal: (payload) => ipcRenderer.send('hardware:button-event', payload),
  onHardwareButtonUpdate: (callback) => subscribeChannel('hardware:button-update', callback),
  onDisplaysChanged: (callback) => subscribeChannel('displays:changed', callback),

  // Pemilihan USB Serial Port Arduino Mega 2560 di Electron (Web Serial fallback + Native COM Auto-Connect)
  setPreferredSerialPort: (portName) => ipcRenderer.send('serial:set-preferred-port', portName),
  selectSerialPort: (portId) => ipcRenderer.send('serial:select-port-response', portId),
  onSerialPortsAvailable: (callback) => subscribeChannel('serial:ports-available', callback),
  arduinoIsNativeSupported: () => ipcRenderer.invoke('arduino:is-native-supported'),
  arduinoConnect: (portName, baudRate, forceReconnect = false) =>
    ipcRenderer.invoke('arduino:connect', { portName, baudRate, forceReconnect: Boolean(forceReconnect) }),
  arduinoDisconnect: () => ipcRenderer.invoke('arduino:disconnect'),
  arduinoWrite: (text) => ipcRenderer.invoke('arduino:write', text),
  arduinoGetStatus: () => ipcRenderer.invoke('arduino:get-status'),
  onArduinoStatusUpdate: (callback) => subscribeChannel('arduino:status-update', callback),
  onArduinoRxLine: (callback) => subscribeChannel('arduino:rx-line', callback),
  onArduinoLog: (callback) => subscribeChannel('arduino:log', callback),

  // Koneksi 4 Port COM PCI Express DB9 - Indikator Timbangan GSC SGW-3015s
  listScaleComPorts: () => ipcRenderer.invoke('scale:list-ports'),
  connectScaleChannel: (channel, config) => ipcRenderer.invoke('scale:connect-channel', { channel, config }),
  disconnectScaleChannel: (channel) => ipcRenderer.invoke('scale:disconnect-channel', channel),
  connectAllScaleChannels: (settings) => ipcRenderer.invoke('scale:connect-all', settings),
  disconnectAllScaleChannels: () => ipcRenderer.invoke('scale:disconnect-all'),
  getScaleStatuses: () => ipcRenderer.invoke('scale:get-statuses'),
  onScaleStatusUpdate: (callback) => subscribeChannel('scale:status-update', callback),
  onScaleTelemetryUpdate: (callback) => subscribeChannel('scale:telemetry-update', callback),
  onScaleLog: (callback) => subscribeChannel('scale:log', callback),

  // Firebase Firestore Cloud Monitoring Sync (Desktop HMI -> Android Monitoring)
  cloudSyncGetStatus: () => ipcRenderer.invoke('cloudSync:get-status'),
  cloudSyncSaveConfig: (payload) => ipcRenderer.invoke('cloudSync:save-config', payload),
  cloudSyncClearCredentials: () => ipcRenderer.invoke('cloudSync:clear-credentials'),
  cloudSyncPushSnapshot: (snapshot) => ipcRenderer.invoke('cloudSync:push-snapshot', snapshot),
  cloudSyncFetchBranchDailyReports: (branchName, productionDate) =>
    ipcRenderer.invoke('cloudSync:fetch-branch-daily-reports', { branchName, productionDate }),
  cloudSyncFetchAllLivePlants: () => ipcRenderer.invoke('cloudSync:fetch-all-live-plants'),
  cloudSyncFetchCompletedCementUnloads: (params) =>
    ipcRenderer.invoke('cloudSync:fetch-completed-cement-unloads', params),
  cloudSyncMarkCementUnloadApplied: (payload) =>
    ipcRenderer.invoke('cloudSync:mark-cement-unload-applied', payload),
  onCloudSyncStatusUpdated: (callback) => subscribeChannel('cloudSync:status-updated', callback),

  // Cloud Remote Control Bridge (FRP Command Center Kantor Pusat <-> HMI Cabang)
  cloudRemoteSendCommand: (cmd) => ipcRenderer.invoke('cloudRemote:send-command', cmd),
  cloudRemotePollCommands: (targetDocId) => ipcRenderer.invoke('cloudRemote:poll-commands', targetDocId),
  cloudRemoteAckCommand: (payload) => ipcRenderer.invoke('cloudRemote:ack-command', payload),
  cloudRemoteListCommands: (params) => ipcRenderer.invoke('cloudRemote:list-commands', params),
  cloudRemoteSaveRegistry: (units) => ipcRenderer.invoke('cloudRemote:save-registry', units),
  cloudRemoteFetchRegistry: () => ipcRenderer.invoke('cloudRemote:fetch-registry'),

  // Permanent Append-Only Local Archive Storage (Drive D:, E:, F:, dll.)
  archiveGetConfig: () => ipcRenderer.invoke('archive:get-config'),
  archiveSelectFolder: () => ipcRenderer.invoke('archive:select-folder'),
  archiveOpenFolder: () => ipcRenderer.invoke('archive:open-folder'),
  archiveAppendBatches: (batches) => ipcRenderer.invoke('archive:append-batches', batches),
  archiveAppendAmendment: (amendment) => ipcRenderer.invoke('archive:append-amendment', amendment),
  archiveListMonths: () => ipcRenderer.invoke('archive:list-months'),
  archiveReadMonth: (yearMonth) => ipcRenderer.invoke('archive:read-month', yearMonth),
  archiveSaveMasterSnapshot: (bundle) => ipcRenderer.invoke('archive:save-master-snapshot', bundle),

  // Node-Locked Offline License Verification (Machine ID + ECDSA P-256)
  licenseGetStatus: () => ipcRenderer.invoke('license:get-status'),
  licenseActivate: (token) => ipcRenderer.invoke('license:activate', token),
  licenseImportFile: () => ipcRenderer.invoke('license:import-file'),
  licenseRemove: () => ipcRenderer.invoke('license:remove'),

  // Bot Telegram Terintegrasi (Per-Plant Token, Whitelist & Perintah Loading Otomatis)
  telegramGetConfig: () => ipcRenderer.invoke('telegram:get-config'),
  telegramSaveConfig: (config) => ipcRenderer.invoke('telegram:save-config', config),
  telegramTestConnection: (token) => ipcRenderer.invoke('telegram:test-connection', token),
  telegramSendMessage: (chatId, text) => ipcRenderer.invoke('telegram:send-message', { chatId, text }),
  telegramGetStatus: () => ipcRenderer.invoke('telegram:get-status'),
  telegramClearLogs: () => ipcRenderer.invoke('telegram:clear-logs'),
  onTelegramCommand: (callback) => subscribeChannel('telegram:incoming-command', callback),
  onTelegramStatusUpdate: (callback) => subscribeChannel('telegram:status-update', callback),
  onTelegramDiscoveredSender: (callback) => subscribeChannel('telegram:discovered-sender', callback),

  // Bot Telegram Khusus FRP Admin Ticketing (Terpisah 100% dari Bot HMI)
  ticketingTelegramGetConfig: () => ipcRenderer.invoke('ticketing-telegram:get-config'),
  ticketingTelegramSaveConfig: (config) => ipcRenderer.invoke('ticketing-telegram:save-config', config),
  ticketingTelegramTestConnection: (token) => ipcRenderer.invoke('ticketing-telegram:test-connection', token),
  ticketingTelegramSendMessage: (chatId, text) =>
    ipcRenderer.invoke('ticketing-telegram:send-message', { chatId, text }),
  ticketingTelegramBroadcastWhitelist: (text) =>
    ipcRenderer.invoke('ticketing-telegram:broadcast-whitelist', { text }),
  ticketingTelegramGetStatus: () => ipcRenderer.invoke('ticketing-telegram:get-status'),
  ticketingTelegramClearLogs: () => ipcRenderer.invoke('ticketing-telegram:clear-logs'),
  ticketingTelegramAppendLog: (entry) => ipcRenderer.invoke('ticketing-telegram:append-log', entry),
  onTicketingTelegramCommand: (callback) => subscribeChannel('ticketing-telegram:incoming-command', callback),
  onTicketingTelegramStatusUpdate: (callback) => subscribeChannel('ticketing-telegram:status-update', callback),
  onTicketingTelegramDiscoveredSender: (callback) =>
    subscribeChannel('ticketing-telegram:discovered-sender', callback),

  // Hybrid Cloud Firestore + Wi-Fi LAN Sync untuk Aplikasi Android "FRP QC Lapangan"
  qcSyncGetStatus: () => ipcRenderer.invoke('qcSync:get-status'),
  qcSyncSaveConfig: (payload) => ipcRenderer.invoke('qcSync:save-config', payload),
  qcSyncClearCredentials: () => ipcRenderer.invoke('qcSync:clear-credentials'),
  qcSyncPublishLocations: (payload) => ipcRenderer.invoke('qcSync:publish-locations', payload),
  qcSyncPullReports: (payload) => ipcRenderer.invoke('qcSync:pull-reports', payload),
  qcSyncPushWebReport: (report) => ipcRenderer.invoke('qcSync:push-web-report', report),
  qcSyncDeleteLanReport: (reportId) => ipcRenderer.invoke('qcSync:delete-lan-report', reportId),
  onQcSyncStatusUpdated: (callback) => subscribeChannel('qcSync:status-updated', callback),
  onQcSyncReportReceived: (callback) => subscribeChannel('qcSync:report-received', callback),

  // Hybrid Cloud Firestore + Wi-Fi LAN Sync untuk Menu "Stok Material" Kepala Produksi & Android "Anggota Bongkar Semen"
  materialSyncPublishState: (state) => ipcRenderer.invoke('materialSync:publish-state', state),
  materialSyncPushTransaction: (tx) => ipcRenderer.invoke('materialSync:push-transaction', tx),
  materialSyncPullTransactions: (params) => ipcRenderer.invoke('materialSync:pull-transactions', params),
  materialSyncFetchHmiSilos: (params) => ipcRenderer.invoke('materialSync:fetch-hmi-silos', params),
  onMaterialSyncTransactionReceived: (callback) =>
    subscribeChannel('materialSync:transaction-received', callback),
  materialSyncPublishUnloadCommand: (cmd) =>
    ipcRenderer.invoke('materialSync:publish-unload-command', cmd),
  materialSyncPushTankSession: (session) =>
    ipcRenderer.invoke('materialSync:push-tank-session', session),
  materialSyncPullTankSessions: (params) =>
    ipcRenderer.invoke('materialSync:pull-tank-sessions', params),
  onMaterialSyncTankSessionReceived: (callback) =>
    subscribeChannel('materialSync:tank-session-received', callback),

  // Brankas Data Terpadu (Tahap 1 Drive D: di luar %APPDATA% + Tahap 2 Full Cloud Firestore Backup & Restore)
  vaultGetStatus: () => ipcRenderer.invoke('vault:get-status'),
  vaultSetAutoCloud: (enabled) => ipcRenderer.invoke('vault:set-auto-cloud', Boolean(enabled)),
  vaultSelectFolder: () => ipcRenderer.invoke('vault:select-folder'),
  vaultOpenFolder: () => ipcRenderer.invoke('vault:open-folder'),
  vaultReadLatestLocal: () => ipcRenderer.invoke('vault:read-latest-local'),
  vaultSaveSnapshot: (payload) => ipcRenderer.invoke('vault:save-snapshot', payload),
  vaultListLocalSnapshots: () => ipcRenderer.invoke('vault:list-local-snapshots'),
  vaultRestoreLocalSnapshot: (snapshotId) => ipcRenderer.invoke('vault:restore-local-snapshot', snapshotId),
  vaultExportFile: (payload) => ipcRenderer.invoke('vault:export-file', payload),
  vaultImportFile: () => ipcRenderer.invoke('vault:import-file'),
  vaultBackupCloudNow: (payload) => ipcRenderer.invoke('vault:backup-cloud-now', payload),
  vaultListCloudSnapshots: (payload) => ipcRenderer.invoke('vault:list-cloud-snapshots', payload),
  vaultRestoreCloudSnapshot: (vaultId) => ipcRenderer.invoke('vault:restore-cloud-snapshot', vaultId),
  onVaultStatusUpdated: (callback) => subscribeChannel('vault:status-updated', callback)
});

window.addEventListener('DOMContentLoaded', () => {
  console.log('Electron Dual-Monitor IPC bridge initialized under secure contextIsolation.');
});
