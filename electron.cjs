const { app, BrowserWindow, Menu, ipcMain, screen, session, safeStorage, dialog, shell, powerSaveBlocker } = require('electron');
const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const os = require('os');
const express = require('express');
const http = require('http');
const https = require('https');
const WebSocket = require('ws');
const { setupDataVaultIpcHandlers } = require('./electron-data-vault.cjs');

// Cegah Chromium/Electron memperlambat timer heartbeat USB Serial Arduino Mega saat jendela tidak fokus / tertutup jendela lain
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');

let powerSaveBlockerId = null;

// Deteksi otomatis apakah paket Electron yang dijalankan adalah aplikasi khusus Admin Ticketing
const isTicketingElectronApp =
  process.env.VITE_APP_MODE === 'ticketing' || /ticketing/i.test(app.getName());

if (process.platform === 'win32' && typeof app.setAppUserModelId === 'function') {
  app.setAppUserModelId(
    isTicketingElectronApp
      ? 'com.farikariauperkasa.lisaadminticketing'
      : 'com.farikariauperkasa.lisabatchingplant'
  );
}

// ============================================================================
// 1. LOCAL EXPRESS & WEBSOCKET HUB SERVER (PORT 3001)
//    Mendukung Dual-Monitor Mimic, Tablet Remote LAN & Sinkronisasi Arduino Mega 2560 USB
// ============================================================================
const localApp = express();
localApp.use(express.json());
localApp.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Cache-Control, Pragma, Accept, Authorization, X-Requested-With');
  res.header('Access-Control-Allow-Private-Network', 'true');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
const localServer = http.createServer(localApp);
const localWss = new WebSocket.Server({ server: localServer });

let localClients = [];
let mainWindow = null;
let mimicWindow = null;

// Cache state terbaru di Main Process agar Window 2 selalu mendapat sinkronisasi instan
let latestPlantState = {
  batchId: '',
  batchingPlantCode: 'PKU-BP#1',
  batchingPlantName: 'BATCHING PLANT BP-01 PKU',
  activeRecipeName: '',
  activeVolume: 0,
  activeMixingCount: 1,
  activePelanggan: '',
  activeLokasi: '',
  autoStartTime: '',
  isDone: false,
  gatePasir1SiloOpen: false,
  gatePasir2SiloOpen: false,
  gatePasirHopperOpen: false,
  gateBatu1SiloOpen: false,
  gateBatu2SiloOpen: false,
  gateBatuHopperOpen: false,
  activeSiloSemen: 'Silo 1',
  screwSemenActive: false,
  gateSemenHopperOpen: false,
  valveWaterActive: false,
  gateWaterHopperOpen: false,
  conveyorBottomActive: false,
  conveyorUpperActive: false,
  waitingHopperGateOpen: false,
  mixerDoorPercent: 0,
  mixerDoorStateText: 'CLOSED',
  mixerDoor1OpenActive: false,
  mixerDoor2OpenActive: false,
  mixerDoor3OpenActive: false,
  mixerDoorClosingActive: false,
  compressorActive: false,
  vibratorActive: false,
  klaksonActive: false,
  mixerShaftActive: false,
  admixInActive: false,
  admixOutActive: false,
  isAuto: false,
  isRunning: false,
  isPaused: false,
  isPowerOn: false,
  batchingMode: 'MANUAL',
  batchingPlantMode: 'SYSTEM_1',
  operationMode: 'PRODUKSI',
  productionState: 'IDLE',
  semiAutoDosing: {
    pasir1: false,
    pasir2: false,
    batu1: false,
    batu2: false,
    semen: false,
    air: false,
    admix: false
  },
  hardwareButtons: {}
};

function resolvePlantSlot(code) {
  const raw = String(code || '').toUpperCase();
  if (/BP\s*[-_#]?\s*3\b|BP0?3\b|\b3$/.test(raw)) return 'BP3';
  if (/BP\s*[-_#]?\s*2\b|BP0?2\b|\b2$/.test(raw)) return 'BP2';
  return 'BP1';
}

function buildAdminNoteStatusSnapshot() {
  const s = latestPlantState || {};
  return {
    ok: true,
    plantSlot: resolvePlantSlot(s.batchingPlantCode),
    batchingPlantCode: s.batchingPlantCode || 'PKU-BP#1',
    batchingPlantName: s.batchingPlantName || 'BATCHING PLANT',
    batchId: s.batchId || '',
    recipeName: s.activeRecipeName || '',
    volume: Number(s.activeVolume) || 0,
    mixingCycles: Number(s.activeMixingCount) || 1,
    productionState: s.productionState || 'IDLE',
    isRunning: Boolean(s.isRunning),
    isPaused: Boolean(s.isPaused),
    isDone: Boolean(s.isDone),
    pelanggan: s.activePelanggan || '',
    lokasi: s.activeLokasi || '',
    startTime: s.autoStartTime || '',
    updatedAt: Date.now()
  };
}

// Helper: Kirim pesan IPC ke semua window aktif secara bersamaan tanpa delay
function broadcastToAllWindows(channel, payload) {
  const targets = [mainWindow, mimicWindow];
  for (const win of targets) {
    if (win && !win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
      win.webContents.send(channel, payload);
    }
  }
}

// Helper: Kirim pesan ke window tertentu
function sendToWindow(win, channel, payload) {
  if (win && !win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
    win.webContents.send(channel, payload);
  }
}

// Helper: Proses sinyal input hardware (dari Arduino Mega 2560 USB Serial / bridge IPC)
function handleHardwareInputSignal(data, source = 'arduino-usb') {
  if (!data || typeof data !== 'object') return;

  const enrichedPayload = {
    ...data,
    _source: source,
    _ts: Date.now()
  };

  if (data.btn && typeof data.btn === 'object') {
    latestPlantState.hardwareButtons = {
      ...(latestPlantState.hardwareButtons || {}),
      ...data.btn
    };
  }

  // Broadcast serentak dari Main Process ke Layar 1 (Monitoring) & Layar 2 (Mimic Panel)
  broadcastToAllWindows('hardware:button-update', enrichedPayload);
}

function hasActiveHmiWsHost() {
  return localClients.some((c) => c._isHmiHost && c.readyState === WebSocket.OPEN);
}

function broadcastStateToWsClients(states) {
  const payload = JSON.stringify({ type: 'STATE_UPDATE', states });
  localClients.forEach((c) => {
    if (!c._isHmiHost && c.readyState === WebSocket.OPEN) {
      c.send(payload);
    }
  });
}

// Cache & broadcast khusus Animasi Presentasi Manajemen (3 Batching Plant + RFID)
// Terhubung langsung ke dist-presentasi/index.html (file://) maupun browser LAN melalui port 3001
let latestPresentationLiveBySlot = {};

function publishPresentationLiveUpdate(payload, excludeWs = null) {
  if (!payload || typeof payload !== 'object') return;
  const slot = typeof payload.plantSlot === 'string' && payload.plantSlot ? payload.plantSlot : 'BP#1';
  latestPresentationLiveBySlot[slot] = payload;
  const raw = JSON.stringify({ type: 'PRESENTATION_LIVE_UPDATE', payload });
  localClients.forEach((c) => {
    if (c !== excludeWs && c.readyState === WebSocket.OPEN) {
      try {
        c.send(raw);
      } catch (e) {}
    }
  });
}

// Safety Watchdog untuk Android / Tablet LAN:
// Jika koneksi Wi-Fi putus mendadak saat operator menahan tombol momentary (Pasir, Batu, Pintu Mixer, Klakson),
// server otomatis mengirim perintah OFF agar gate/pintu tidak nyangkut terbuka.
const ALWAYS_HOLD_DEVICE_KEYS = new Set(['mixerDoorOpen', 'mixerDoorClose', 'klakson']);
const MANUAL_HOLD_DEVICE_KEYS = new Set(['pasir1', 'pasir2', 'batu1', 'batu2']);

function dispatchRemoteActionToHmi(actionPayload, excludeWs = null) {
  const raw = JSON.stringify(actionPayload);
  let deliveredViaWs = false;
  localClients.forEach((c) => {
    if (c !== excludeWs && c._isHmiHost && c.readyState === WebSocket.OPEN) {
      try {
        c.send(raw);
        deliveredViaWs = true;
      } catch (e) {}
    }
  });
  if (!deliveredViaWs) {
    sendToWindow(mainWindow, 'hmi:remote-action', actionPayload);
  }
}

function releaseClientHeldMomentaryKeys(ws) {
  if (!ws || ws._isHmiHost || !ws._heldMomentaryKeys || ws._heldMomentaryKeys.size === 0) {
    return;
  }
  const keysToRelease = Array.from(ws._heldMomentaryKeys);
  ws._heldMomentaryKeys.clear();
  for (const deviceKey of keysToRelease) {
    dispatchRemoteActionToHmi(
      {
        type: 'TOGGLE_DEVICE',
        deviceKey,
        valForce: false,
        _safetyAutoRelease: true
      },
      ws
    );
  }
}

localWss.on('connection', (ws) => {
  ws._isHmiHost = false;
  ws._isAlive = true;
  ws._lastActivity = Date.now();
  ws._heldMomentaryKeys = new Set();
  localClients.push(ws);

  ws.on('pong', () => {
    ws._isAlive = true;
    ws._lastActivity = Date.now();
  });

  // Kirim state cache terbaru seketika agar HP Android / Tablet & Animasi Presentasi langsung sinkron saat konek
  try {
    ws.send(JSON.stringify({ type: 'STATE_UPDATE', states: latestPlantState }));
    ws.send(JSON.stringify({ type: 'PRESENTATION_LIVE_SNAPSHOT', snapshots: latestPresentationLiveBySlot }));
  } catch (e) {}

  localClients.forEach((c) => {
    if (c !== ws && c.readyState === WebSocket.OPEN) {
      c.send(JSON.stringify({ type: 'REQUEST_STATE' }));
    }
  });
  sendToWindow(mainWindow, 'hmi:request-state', {});
  sendToWindow(mainWindow, 'presentation:request-sync', {});

  ws.on('message', (message) => {
    try {
      ws._isAlive = true;
      ws._lastActivity = Date.now();

      const raw = message.toString();
      const data = JSON.parse(raw);

      // Balas heartbeat PING langsung dengan PONG ringan agar tidak memicu broadcast storm
      if (data.type === 'PING') {
        try {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'PONG', timestamp: Date.now() }));
          }
        } catch (e) {}
        return;
      }

      // Balas REQUEST_STATE segera dengan cache terbaru + minta snapshot fresh dari HMI utama
      if (data.type === 'REQUEST_STATE') {
        try {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'STATE_UPDATE', states: latestPlantState }));
          }
        } catch (e) {}
      }

      // Balas permintaan snapshot Live HMI khusus halaman animasi presentasi
      if (data.type === 'REQUEST_PRESENTATION_LIVE') {
        try {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'PRESENTATION_LIVE_SNAPSHOT', snapshots: latestPresentationLiveBySlot }));
          }
        } catch (e) {}
        sendToWindow(mainWindow, 'presentation:request-sync', {});
        return;
      }

      // Terima update Live HMI dari klien WebSocket presentasi/HMI lain dan relai ke semua klien
      if (data.type === 'PRESENTATION_LIVE_UPDATE' && data.payload && typeof data.payload === 'object') {
        publishPresentationLiveUpdate(data.payload, ws);
        return;
      }

      // Terima perintah Konfirmasi Tap RFID dari halaman Presentasi -> teruskan ke jendela HMI utama (.exe)
      if (data.type === 'PRESENTATION_CONFIRM_RFID') {
        sendToWindow(mainWindow, 'presentation:confirm-rfid', data.payload || {});
        return;
      }

      // Catat client HMI utama yang mengirim STATE_UPDATE & simpan state terbaru
      if (data.type === 'STATE_UPDATE' && data.states && typeof data.states === 'object') {
        ws._isHmiHost = true;
        latestPlantState = { ...latestPlantState, ...data.states };
      }

      // Lacak tombol hold/momentary milik client remote (Android/Tablet) untuk safety auto-OFF jika Wi-Fi putus
      if (!ws._isHmiHost) {
        if (data.type === 'TOGGLE_DEVICE' && typeof data.deviceKey === 'string') {
          const isAlwaysHold = ALWAYS_HOLD_DEVICE_KEYS.has(data.deviceKey);
          const isManualHold =
            MANUAL_HOLD_DEVICE_KEYS.has(data.deviceKey) &&
            latestPlantState.batchingMode !== 'SEMI_AUTO';
          if (isAlwaysHold || isManualHold) {
            if (data.valForce === true) {
              ws._heldMomentaryKeys.add(data.deviceKey);
            } else if (data.valForce === false) {
              ws._heldMomentaryKeys.delete(data.deviceKey);
            }
          }
        } else if (data.type === 'MIXER_DOOR_OPEN') {
          const pressed =
            data.valForce !== undefined
              ? Boolean(data.valForce)
              : data.active !== undefined
                ? Boolean(data.active)
                : Boolean(data.pressed ?? true);
          if (pressed) ws._heldMomentaryKeys.add('mixerDoorOpen');
          else ws._heldMomentaryKeys.delete('mixerDoorOpen');
        } else if (data.type === 'MIXER_DOOR_CLOSE') {
          const pressed =
            data.valForce !== undefined
              ? Boolean(data.valForce)
              : data.active !== undefined
                ? Boolean(data.active)
                : Boolean(data.pressed ?? true);
          if (pressed) ws._heldMomentaryKeys.add('mixerDoorClose');
          else ws._heldMomentaryKeys.delete('mixerDoorClose');
        }
      }

      // Deteksi input hardware / tombol panel via bridge WebSocket lokal
      if (data.type === 'HARDWARE_INPUT' || data.btn !== undefined || data.estop !== undefined) {
        handleHardwareInputSignal(data, 'arduino-usb');
      }

      // Relay ke klien WebSocket lainnya (Android / Tablet / Sticky Note / browser preview)
      localClients.forEach((c) => {
        if (c !== ws && c.readyState === WebSocket.OPEN) {
          c.send(JSON.stringify(data));
        }
      });

      // Jika client HMI utama belum tersambung via WS, teruskan perintah remote via Electron IPC
      const isRemoteControlMsg = [
        'START_BATCH',
        'STOP_BATCH',
        'TOGGLE_PAUSE',
        'PAUSE_BATCH',
        'RESUME_BATCH',
        'SET_BATCHING_MODE',
        'TOGGLE_DEVICE',
        'MIXER_DOOR_OPEN',
        'MIXER_DOOR_CLOSE',
        'UPDATE_BATCH_CONFIG',
        'UPDATE_BATCH_CUSTOMER'
      ].includes(data.type);
      if (isRemoteControlMsg && !hasActiveHmiWsHost()) {
        sendToWindow(mainWindow, 'hmi:remote-action', data);
      } else if (data.type === 'REQUEST_STATE' && !hasActiveHmiWsHost()) {
        sendToWindow(mainWindow, 'hmi:request-state', {});
      }
    } catch (err) {
      console.error('Local Server WS message err:', err);
    }
  });

  ws.on('close', () => {
    releaseClientHeldMomentaryKeys(ws);
    localClients = localClients.filter((c) => c !== ws);
  });

  ws.on('error', () => {
    releaseClientHeldMomentaryKeys(ws);
  });
});

// Sweep koneksi Android/Tablet LAN tiap 5 detik untuk mendeteksi Wi-Fi putus mendadak & auto-OFF tombol hold
const wsHeartbeatInterval = setInterval(() => {
  localClients.forEach((ws) => {
    if (ws._isHmiHost || ws.readyState !== WebSocket.OPEN) return;
    if (ws._isAlive === false) {
      releaseClientHeldMomentaryKeys(ws);
      try {
        ws.terminate();
      } catch (e) {}
      return;
    }
    ws._isAlive = false;
    try {
      ws.ping();
    } catch (e) {
      releaseClientHeldMomentaryKeys(ws);
    }
  });
}, 5000);
if (typeof wsHeartbeatInterval.unref === 'function') {
  wsHeartbeatInterval.unref();
}

const builtDistPath = path.join(__dirname, 'dist');
localApp.use(express.static(builtDistPath));

// Endpoint HTTP status & health-check untuk Android / Tablet LAN
localApp.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    port: 3001,
    wsClients: localClients.length,
    hmiConnected: hasActiveHmiWsHost() || !!mainWindow,
    batchingPlantCode: latestPlantState.batchingPlantCode || 'PKU-BP#1',
    batchingPlantName: latestPlantState.batchingPlantName || 'BATCHING PLANT',
    batchingMode: latestPlantState.batchingMode || 'MANUAL',
    batchingPlantMode: latestPlantState.batchingPlantMode || 'SYSTEM_1',
    isPowerOn: Boolean(latestPlantState.isPowerOn),
    timestamp: Date.now()
  });
});

localApp.get('/api/state', (_req, res) => {
  res.json({ ok: true, states: latestPlantState });
});

// Endpoint HTTP Live HMI untuk Animasi Presentasi Manajemen (dist-presentasi/index.html & LAN)
localApp.get('/api/presentation/live', (_req, res) => {
  res.json({ ok: true, snapshots: latestPresentationLiveBySlot, timestamp: Date.now() });
});

localApp.post('/api/presentation/live', (req, res) => {
  const payload = req.body && typeof req.body === 'object' ? (req.body.payload || req.body) : null;
  if (!payload || typeof payload !== 'object' || !payload.plantSlot) {
    return res.status(400).json({ ok: false, error: 'Payload presentasi tidak valid.' });
  }
  publishPresentationLiveUpdate(payload, null);
  return res.json({ ok: true });
});

localApp.post('/api/presentation/confirm-rfid', (req, res) => {
  const body = req.body && typeof req.body === 'object' ? (req.body.payload || req.body) : {};
  sendToWindow(mainWindow, 'presentation:confirm-rfid', body);
  return res.json({ ok: true });
});

// Endpoint HTTP LAN untuk Sticky Note Admin Produksi (BP1, BP2, BP3)
localApp.get('/api/admin-note/status', (_req, res) => {
  res.json(buildAdminNoteStatusSnapshot());
});

localApp.post('/api/admin-note/customer', (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const pelanggan = typeof body.pelanggan === 'string' ? body.pelanggan.trim() : '';
  const lokasi = typeof body.lokasi === 'string' ? body.lokasi.trim() : '';
  const batchId = typeof body.batchId === 'string' ? body.batchId.trim() : '';
  const updatedBy = typeof body.updatedBy === 'string' ? body.updatedBy.trim() : 'Admin Produksi';

  if (!pelanggan && !lokasi) {
    return res.status(400).json({ ok: false, error: 'Pelanggan atau lokasi harus diisi.' });
  }

  latestPlantState = {
    ...latestPlantState,
    activePelanggan: pelanggan,
    activeLokasi: lokasi
  };

  const actionPayload = {
    type: 'UPDATE_BATCH_CUSTOMER',
    batchId,
    pelanggan,
    lokasi,
    updatedBy
  };

  sendToWindow(mainWindow, 'hmi:remote-action', actionPayload);
  const wsMsg = JSON.stringify(actionPayload);
  localClients.forEach((c) => {
    if (c.readyState === WebSocket.OPEN) {
      c.send(wsMsg);
    }
  });

  res.json({
    ok: true,
    status: buildAdminNoteStatusSnapshot()
  });
});

// ============================================================================
// ENDPOINT INTEGRASI LAN: LISA ADMIN TICKETING <-> HMI PRODUKSI
// Additive & read-only terhadap arsip produksi — tidak mengganggu mesin mixing / Arduino
// ============================================================================
const ticketingLanState = {
  integrationMode: 'TIKETING', // 'TIKETING' | 'NON_TIKETING'
  openedJalurById: new Map(),
  recentDispatches: [],
  liveCompletedLoads: [],
  liveCompletedLoadIds: new Set(),
  nextLiveLoadSeq: 0,
  dispatchStatusById: new Map(),
  activeRunningBatch: null
};

function setTicketingIntegrationMode(mode) {
  const normalized = String(mode || '').toUpperCase() === 'NON_TIKETING' ? 'NON_TIKETING' : 'TIKETING';
  const prev = ticketingLanState.integrationMode;
  ticketingLanState.integrationMode = normalized;
  if (normalized === 'NON_TIKETING') {
    // Saat HMI masuk mode Mandiri, batalkan dispatch PENDING_HMI yang belum diproses agar Ticketing tidak menggantung
    for (const [dId, st] of ticketingLanState.dispatchStatusById.entries()) {
      if (st && st.status === 'PENDING_HMI') {
        ticketingLanState.dispatchStatusById.set(dId, {
          ...st,
          status: 'REJECTED',
          reason: 'HMI beralih ke mode Non-Tiketing (Mandiri)',
          updatedAt: new Date().toISOString()
        });
      }
    }
    ticketingLanState.activeRunningBatch = null;
  }
  if (prev !== normalized) {
    console.log(`[TicketingBridge] Mode integrasi HMI diubah: ${prev} -> ${normalized}`);
  }
  return normalized;
}

function setTicketingActiveRunningBatch(payload) {
  try {
    if (!payload || typeof payload !== 'object' || payload.isRunning === false) {
      const hadActive = Boolean(ticketingLanState.activeRunningBatch);
      ticketingLanState.activeRunningBatch = null;
      // Jika HMI resmi kembali STANDBY tanpa proses berjalan, pastikan tidak ada dispatch ACCEPTED yang menggantung
      let clearedStaleAccepted = false;
      for (const [dId, st] of ticketingLanState.dispatchStatusById.entries()) {
        if (st && st.status === 'ACCEPTED') {
          ticketingLanState.dispatchStatusById.set(dId, {
            ...st,
            status: 'REJECTED',
            reason: 'Proses di HMI telah berhenti (Standby tanpa data produksi)',
            updatedAt: new Date().toISOString()
          });
          clearedStaleAccepted = true;
        }
      }
      if (hadActive || clearedStaleAccepted) {
        broadcastActiveJalurListToHmi();
      }
      return null;
    }
    const vol = Number(payload.volume);
    const topup = Number(payload.topupVolume);
    const dispatchId = typeof payload.dispatchId === 'string' ? payload.dispatchId.trim() : '';
    const jalurId = typeof payload.jalurId === 'string' ? payload.jalurId.trim() : '';
    const pelanggan = typeof payload.pelanggan === 'string' ? payload.pelanggan.trim() : '';
    const lokasi = typeof payload.lokasi === 'string' ? payload.lokasi.trim() : '';
    const nowIso = new Date().toISOString();

    ticketingLanState.activeRunningBatch = {
      batchId: typeof payload.batchId === 'string' ? payload.batchId.trim() : '',
      dispatchId,
      jalurId,
      namaJalur: typeof payload.namaJalur === 'string' ? payload.namaJalur.trim() : '',
      pelanggan,
      lokasi,
      mutuBeton: normalizeTicketingMutu(payload.mutuBeton || ''),
      volume: Number.isFinite(vol) && vol > 0 ? Math.round(vol * 100) / 100 : 0,
      topupVolume: Number.isFinite(topup) && topup > 0 ? Math.round(topup * 100) / 100 : 0,
      isIndependent: Boolean(payload.isIndependent !== undefined ? payload.isIndependent : !dispatchId),
      plantCode: latestPlantState.batchingPlantCode || 'PKU-BP#1',
      startedAt: typeof payload.startedAt === 'string' && payload.startedAt.trim() ? payload.startedAt.trim() : nowIso,
      updatedAt: nowIso
    };
    broadcastActiveJalurListToHmi();
    return ticketingLanState.activeRunningBatch;
  } catch (err) {
    console.warn('[TicketingBridge] Gagal memperbarui activeRunningBatch:', err?.message || err);
    return null;
  }
}

function upsertTicketingDispatchStatus(payload) {
  try {
    if (!payload || typeof payload !== 'object') return null;
    const dispatchId = typeof payload.dispatchId === 'string' ? payload.dispatchId.trim() : '';
    if (!dispatchId) return null;
    const prev = ticketingLanState.dispatchStatusById.get(dispatchId) || {};
    const nextStatus = String(payload.status || prev.status || 'PENDING_HMI').trim().toUpperCase();
    const record = {
      dispatchId,
      jalurId: typeof payload.jalurId === 'string' && payload.jalurId.trim()
        ? payload.jalurId.trim()
        : (prev.jalurId || ''),
      status: nextStatus,
      volume: Number.isFinite(Number(payload.volume)) && Number(payload.volume) > 0
        ? Number(payload.volume)
        : (Number(prev.volume) || 0),
      reason: typeof payload.reason === 'string' ? payload.reason.trim() : (prev.reason || ''),
      updatedAt: new Date().toISOString()
    };
    ticketingLanState.dispatchStatusById.set(dispatchId, record);
    if (ticketingLanState.dispatchStatusById.size > 400) {
      const oldestKey = ticketingLanState.dispatchStatusById.keys().next().value;
      if (oldestKey) ticketingLanState.dispatchStatusById.delete(oldestKey);
    }
    return record;
  } catch (err) {
    console.warn('[TicketingBridge] Gagal memperbarui status dispatch:', err?.message || err);
    return null;
  }
}

function recordCompletedLoadsForTicketing(batches) {
  try {
    if (!Array.isArray(batches) || batches.length === 0) return;
    const nowMs = Date.now();
    const maxAgeMs = 6 * 60 * 60 * 1000; // Abaikan backfill arsip lama (> 6 jam) agar tidak memicu popup palsu saat startup
    const plantCode = latestPlantState.batchingPlantCode || 'PKU-BP#1';
    for (const rec of batches) {
      if (!rec || typeof rec !== 'object' || !rec.id) continue;
      if (String(rec.status || 'sukses').toLowerCase() === 'gagal') continue;
      const id = String(rec.id).trim();
      if (!id || ticketingLanState.liveCompletedLoadIds.has(id)) continue;
      const parsedDt = extractLocalIsoDateFromRecord(rec.timestamp) || extractLocalIsoDateFromRecord(nowMs);
      const recordTsMs = parsedDt ? parsedDt.dateObj.getTime() : nowMs;
      if (nowMs - recordTsMs > maxAgeMs) continue;

      const ticketingDispatchId = typeof rec.ticketingDispatchId === 'string' ? rec.ticketingDispatchId.trim() : '';
      const ticketingJalurId = typeof rec.ticketingJalurId === 'string' ? rec.ticketingJalurId.trim() : '';
      const ticketingNamaJalur = typeof rec.ticketingNamaJalur === 'string' ? rec.ticketingNamaJalur.trim() : '';

      if (ticketingDispatchId) {
        upsertTicketingDispatchStatus({
          dispatchId: ticketingDispatchId,
          jalurId: ticketingJalurId,
          status: 'COMPLETED',
          volume: Number(rec.volume) || 0
        });
      }

      ticketingLanState.nextLiveLoadSeq += 1;
      const item = {
        seq: ticketingLanState.nextLiveLoadSeq,
        id,
        completedAtMs: nowMs,
        timestamp: parsedDt ? parsedDt.dateObj.toISOString() : new Date(nowMs).toISOString(),
        operationalDate: parsedDt ? parsedDt.isoDate : new Date(nowMs).toISOString().slice(0, 10),
        mutuBeton: normalizeTicketingMutu(rec.recipeName || ''),
        volume: Math.round((Number(rec.volume) || 0) * 100) / 100,
        slump: String(rec.slump || '').trim(),
        pelanggan: String(rec.pelanggan || '').trim(),
        lokasi: String(rec.lokasi || '').trim(),
        noKendaraan: String(rec.noKendaraan || '').trim(),
        sopir: String(rec.sopir || '').trim(),
        operatorName: String(rec.operatorName || '').trim() || 'Operator',
        plantCode,
        productionMode: String(rec.productionMode || 'AUTO').trim(),
        ticketingDispatchId,
        ticketingJalurId,
        ticketingNamaJalur
      };
      ticketingLanState.liveCompletedLoadIds.add(id);
      ticketingLanState.liveCompletedLoads.unshift(item);

      // Jika batch yang baru selesai adalah batch yang sedang berjalan di HMI, segera bersihkan activeRunningBatch
      if (ticketingLanState.activeRunningBatch) {
        const curAct = ticketingLanState.activeRunningBatch;
        const sameBatchId = curAct.batchId && curAct.batchId === id;
        const sameDispatchId = curAct.dispatchId && ticketingDispatchId && curAct.dispatchId === ticketingDispatchId;
        const sameJalurId = curAct.jalurId && ticketingJalurId && curAct.jalurId === ticketingJalurId;
        const sameLoc =
          curAct.pelanggan &&
          curAct.lokasi &&
          curAct.pelanggan.toLowerCase() === item.pelanggan.toLowerCase() &&
          curAct.lokasi.toLowerCase() === item.lokasi.toLowerCase();
        if (sameBatchId || sameDispatchId || sameJalurId || sameLoc) {
          ticketingLanState.activeRunningBatch = null;
        }
      }
    }
    if (ticketingLanState.liveCompletedLoads.length > 120) {
      const removed = ticketingLanState.liveCompletedLoads.splice(120);
      for (const r of removed) {
        ticketingLanState.liveCompletedLoadIds.delete(r.id);
      }
    }
    // Langsung perbarui daftar Sisa Request Buka Jalur di layar HMI (untuk produksi independent berturut-turut)
    broadcastActiveJalurListToHmi();
  } catch (err) {
    console.warn('[TicketingBridge] Gagal mencatat completed load:', err?.message || err);
  }
}

function normalizeTicketingMutu(raw) {
  const cleaned = String(raw || '')
    .replace(/^\s*beton\s+/i, '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');
  if (!cleaned) return '';
  const m = cleaned.match(/^(K|FC|FS|B)\s*-?\s*(\d+(?:\.\d+)?)(.*)$/);
  if (m) {
    const suffix = (m[3] || '').trim();
    return suffix ? `${m[1]}${m[2]} ${suffix}` : `${m[1]}${m[2]}`;
  }
  return cleaned.replace(/-/g, '');
}

function extractLocalIsoDateFromRecord(tsInput) {
  let d = null;
  if (tsInput instanceof Date && !Number.isNaN(tsInput.getTime())) {
    d = tsInput;
  } else if (typeof tsInput === 'number' && Number.isFinite(tsInput)) {
    d = new Date(tsInput);
  } else if (typeof tsInput === 'string' && tsInput.trim()) {
    const parsed = new Date(tsInput.trim());
    if (!Number.isNaN(parsed.getTime())) {
      d = parsed;
    } else {
      const m = tsInput.trim().match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/);
      if (m) {
        const candidate = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
        if (!Number.isNaN(candidate.getTime())) d = candidate;
      }
    }
  }
  if (!d || Number.isNaN(d.getTime())) return null;
  const yyyy = String(d.getFullYear());
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return { isoDate: `${yyyy}-${mm}-${dd}`, dateObj: d };
}

function calcDevPctSafe(jobMixKg, actualKg) {
  if (!(jobMixKg > 0)) return null;
  return Math.round(((actualKg - jobMixKg) / jobMixKg) * 1000) / 10;
}

function buildTicketingDailySummary(requestedDate) {
  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(String(requestedDate || ''))
    ? String(requestedDate)
    : todayIso;
  const yearMonth = targetDate.slice(0, 7);

  const resolved = resolveActiveArchiveRoot();
  const diskMonthRecords = readArchiveMonthRecords(resolved.rootDir, yearMonth) || [];
  // Gabungkan catatan disk dengan liveCompletedLoads di memori (antisipasi jeda tulis disk / sesi berjalan)
  const seenMonthIds = new Set();
  const monthRecords = [];
  for (const rec of diskMonthRecords) {
    if (!rec || typeof rec !== 'object' || !rec.id) continue;
    const idStr = String(rec.id).trim();
    if (!idStr || seenMonthIds.has(idStr)) continue;
    seenMonthIds.add(idStr);
    monthRecords.push(rec);
  }
  for (const live of ticketingLanState.liveCompletedLoads) {
    if (!live || !live.id) continue;
    const idStr = String(live.id).trim();
    if (!idStr || seenMonthIds.has(idStr)) continue;
    seenMonthIds.add(idStr);
    monthRecords.push({
      id: idStr,
      timestamp: live.timestamp,
      recipeName: live.mutuBeton,
      volume: live.volume,
      slump: live.slump,
      pelanggan: live.pelanggan,
      lokasi: live.lokasi,
      noKendaraan: live.noKendaraan,
      sopir: live.sopir,
      operatorName: live.operatorName,
      productionMode: live.productionMode,
      status: 'sukses',
      ticketingDispatchId: live.ticketingDispatchId || '',
      ticketingJalurId: live.ticketingJalurId || '',
      ticketingNamaJalur: live.ticketingNamaJalur || ''
    });
  }

  const mutuMap = new Map();
  const operatorMap = new Map();
  const customerMap = new Map();
  const matchedBatches = [];

  let totalVolume = 0;
  let minTs = null;
  let maxTs = null;

  for (const rec of monthRecords) {
    if (!rec || typeof rec !== 'object') continue;
    if (String(rec.status || 'sukses').toLowerCase() === 'gagal') continue;
    const parsedDt = extractLocalIsoDateFromRecord(rec.timestamp);
    if (!parsedDt || parsedDt.isoDate !== targetDate) continue;

    const tsMs = parsedDt.dateObj.getTime();
    if (minTs === null || tsMs < minTs) minTs = tsMs;
    if (maxTs === null || tsMs > maxTs) maxTs = tsMs;

    const vol = Number(rec.volume) || 0;
    const mutu = normalizeTicketingMutu(rec.recipeName || '');
    const opName = String(rec.operatorName || '').trim() || 'Operator';
    const pelanggan = String(rec.pelanggan || '').trim();
    const lokasi = String(rec.lokasi || '').trim();

    const t = rec.targets && typeof rec.targets === 'object' ? rec.targets : {};
    const a = rec.actuals && typeof rec.actuals === 'object' ? rec.actuals : {};
    const fallbackData = rec.data && typeof rec.data === 'object' ? rec.data : {};

    const jmPasir = (Number(t.pasir1) || 0) + (Number(t.pasir2) || 0);
    const jmBatu = (Number(t.batu1) || 0) + (Number(t.batu2) || 0);
    const jmSemen = Number(t.semen) || 0;
    const jmAir = Number(t.air) || 0;

    const rawAkPasir = (Number(a.pasir1) || 0) + (Number(a.pasir2) || 0);
    const rawAkBatu = (Number(a.batu1) || 0) + (Number(a.batu2) || 0);
    const rawAkSemen = Number(a.semen) || 0;
    const rawAkAir = Number(a.air) || 0;

    const akPasir = rawAkPasir > 0 ? rawAkPasir : (Number(fallbackData.pasir) || 0);
    const akBatu = rawAkBatu > 0 ? rawAkBatu : (Number(fallbackData.batu) || 0);
    const akSemen = rawAkSemen > 0 ? rawAkSemen : (Number(fallbackData.semen) || 0);
    const akAir = rawAkAir > 0 ? rawAkAir : (Number(fallbackData.air) || 0);

    totalVolume += vol;

    // 1. Agregasi per Mutu Beton
    const mutuKey = mutu || 'LAINNYA';
    if (!mutuMap.has(mutuKey)) {
      mutuMap.set(mutuKey, {
        mutuBeton: mutuKey,
        volume: 0,
        batchCount: 0,
        jobMix: { pasir: 0, batu: 0, semen: 0, air: 0 },
        actual: { pasir: 0, batu: 0, semen: 0, air: 0 }
      });
    }
    const mAgg = mutuMap.get(mutuKey);
    mAgg.volume += vol;
    mAgg.batchCount += 1;
    mAgg.jobMix.pasir += jmPasir;
    mAgg.jobMix.batu += jmBatu;
    mAgg.jobMix.semen += jmSemen;
    mAgg.jobMix.air += jmAir;
    mAgg.actual.pasir += akPasir;
    mAgg.actual.batu += akBatu;
    mAgg.actual.semen += akSemen;
    mAgg.actual.air += akAir;

    // 2. Agregasi per Operator yang login & bertugas saat mixing selesai
    const opKey = opName.toUpperCase();
    if (!operatorMap.has(opKey)) {
      operatorMap.set(opKey, {
        operatorName: opName,
        batchCount: 0,
        totalVolume: 0,
        jobMix: { pasir: 0, batu: 0, semen: 0, air: 0 },
        actual: { pasir: 0, batu: 0, semen: 0, air: 0 }
      });
    }
    const opAgg = operatorMap.get(opKey);
    opAgg.batchCount += 1;
    opAgg.totalVolume += vol;
    opAgg.jobMix.pasir += jmPasir;
    opAgg.jobMix.batu += jmBatu;
    opAgg.jobMix.semen += jmSemen;
    opAgg.jobMix.air += jmAir;
    opAgg.actual.pasir += akPasir;
    opAgg.actual.batu += akBatu;
    opAgg.actual.semen += akSemen;
    opAgg.actual.air += akAir;

    // 3. Agregasi per Pelanggan + Lokasi + Mutu untuk sinkron Volume Realisasi / Terkirim
    if (pelanggan || lokasi) {
      const custKey = `${pelanggan.toLowerCase()}||${lokasi.toLowerCase()}||${mutuKey}`;
      if (!customerMap.has(custKey)) {
        customerMap.set(custKey, {
          pelanggan,
          lokasi,
          mutuBeton: mutuKey,
          volume: 0,
          batchCount: 0
        });
      }
      const cAgg = customerMap.get(custKey);
      cAgg.volume += vol;
      cAgg.batchCount += 1;
    }

    const ticketingDispatchId = typeof rec.ticketingDispatchId === 'string' ? rec.ticketingDispatchId.trim() : '';
    const ticketingJalurId = typeof rec.ticketingJalurId === 'string' ? rec.ticketingJalurId.trim() : '';
    const ticketingNamaJalur = typeof rec.ticketingNamaJalur === 'string' ? rec.ticketingNamaJalur.trim() : '';

    matchedBatches.push({
      id: String(rec.id || ''),
      timestamp: parsedDt.dateObj.toISOString(),
      operationalDate: parsedDt.isoDate,
      mutuBeton: mutuKey,
      volume: Math.round(vol * 100) / 100,
      slump: String(rec.slump || '').trim(),
      pelanggan,
      lokasi,
      noKendaraan: String(rec.noKendaraan || '').trim(),
      sopir: String(rec.sopir || '').trim(),
      operatorName: opName,
      plantCode: latestPlantState.batchingPlantCode || 'PKU-BP#1',
      productionMode: String(rec.productionMode || 'AUTO').trim(),
      ticketingDispatchId,
      ticketingJalurId,
      ticketingNamaJalur
    });
  }

  const r1 = (n) => Math.round(n * 10) / 10;
  const r2 = (n) => Math.round(n * 100) / 100;

  const byMutu = Array.from(mutuMap.values()).map((m) => ({
    mutuBeton: m.mutuBeton,
    volume: r2(m.volume),
    batchCount: m.batchCount,
    jobMix: {
      pasir: r1(m.jobMix.pasir),
      batu: r1(m.jobMix.batu),
      semen: r1(m.jobMix.semen),
      air: r1(m.jobMix.air)
    },
    actual: {
      pasir: r1(m.actual.pasir),
      batu: r1(m.actual.batu),
      semen: r1(m.actual.semen),
      air: r1(m.actual.air)
    }
  }));

  const byOperator = Array.from(operatorMap.values()).map((op) => {
    const devPasirPct = calcDevPctSafe(op.jobMix.pasir, op.actual.pasir);
    const devBatuPct = calcDevPctSafe(op.jobMix.batu, op.actual.batu);
    const devSemenPct = calcDevPctSafe(op.jobMix.semen, op.actual.semen);
    const validNonAir = [devPasirPct, devBatuPct, devSemenPct].filter((v) => v !== null);
    const deviasiNonAirPct =
      validNonAir.length > 0
        ? Math.round((validNonAir.reduce((s, v) => s + v, 0) / validNonAir.length) * 10) / 10
        : null;
    return {
      operatorName: op.operatorName,
      batchCount: op.batchCount,
      totalVolume: r2(op.totalVolume),
      jobMix: {
        pasir: r1(op.jobMix.pasir),
        batu: r1(op.jobMix.batu),
        semen: r1(op.jobMix.semen),
        air: r1(op.jobMix.air)
      },
      actual: {
        pasir: r1(op.actual.pasir),
        batu: r1(op.actual.batu),
        semen: r1(op.actual.semen),
        air: r1(op.actual.air)
      },
      deviasiPasirPct: devPasirPct,
      deviasiBatuPct: devBatuPct,
      deviasiSemenPct: devSemenPct,
      deviasiNonAirPct
    };
  });

  const byCustomerLocation = Array.from(customerMap.values()).map((c) => ({
    ...c,
    volume: r2(c.volume)
  }));

  const byJalurId = {};
  const countedBatchIdsByJalur = new Map();
  const addJalurBatchVol = (jalurId, batchId, vol) => {
    const cleanJalurId = String(jalurId || '').trim();
    const cleanBatchId = String(batchId || '').trim();
    const v = Number(vol) || 0;
    if (!cleanJalurId || !(v > 0)) return;
    if (!countedBatchIdsByJalur.has(cleanJalurId)) {
      countedBatchIdsByJalur.set(cleanJalurId, new Set());
    }
    const idSet = countedBatchIdsByJalur.get(cleanJalurId);
    if (cleanBatchId && idSet.has(cleanBatchId)) return;
    if (cleanBatchId) idSet.add(cleanBatchId);
    byJalurId[cleanJalurId] = r2((byJalurId[cleanJalurId] || 0) + v);
  };

  // 1) Semua batch pada tanggal terpilih yang punya ticketingJalurId (baik dari perintah Ticketing maupun loading mandiri HMI)
  for (const b of matchedBatches) {
    if (b.ticketingJalurId) {
      addJalurBatchVol(b.ticketingJalurId, b.id, b.volume);
    }
  }

  // 2) Antisipasi lintas tengah malam / beda tanggal PC vs Laptop untuk Buka Jalur yang masih OPEN
  for (const rec of monthRecords) {
    if (!rec || typeof rec !== 'object') continue;
    if (String(rec.status || 'sukses').toLowerCase() === 'gagal') continue;
    const jId = typeof rec.ticketingJalurId === 'string' ? rec.ticketingJalurId.trim() : '';
    if (!jId) continue;
    if (ticketingLanState.openedJalurById.has(jId)) {
      addJalurBatchVol(jId, rec.id, rec.volume);
    }
  }

  // 3) Batch tanggal terpilih tanpa ticketingJalurId yang pelanggan+lokasi(+mutu) cocok dengan Buka Jalur OPEN
  const openJalursList = Array.from(ticketingLanState.openedJalurById.values()).filter(
    (j) => j && j.id && String(j.status || 'OPEN').toUpperCase() !== 'CLOSED'
  );
  if (openJalursList.length > 0) {
    const normTxt = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
    for (const b of matchedBatches) {
      if (b.ticketingJalurId) continue;
      const bPel = normTxt(b.pelanggan);
      const bLok = normTxt(b.lokasi);
      if (!bPel || !bLok) continue;
      const bMutu = normalizeTicketingMutu(b.mutuBeton);
      const exactOpen = openJalursList.find(
        (j) =>
          normTxt(j.namaKontraktor) === bPel &&
          normTxt(j.lokasiProyek) === bLok &&
          normalizeTicketingMutu(j.mutuBeton) === bMutu
      );
      if (exactOpen) {
        addJalurBatchVol(exactOpen.id, b.id, b.volume);
      } else {
        const sameLocOpen = openJalursList.filter(
          (j) => normTxt(j.namaKontraktor) === bPel && normTxt(j.lokasiProyek) === bLok
        );
        if (sameLocOpen.length === 1) {
          addJalurBatchVol(sameLocOpen[0].id, b.id, b.volume);
        }
      }
    }
  }

  return {
    ok: true,
    date: targetDate,
    plantCode: latestPlantState.batchingPlantCode || 'PKU-BP#1',
    plantName: latestPlantState.batchingPlantName || 'BATCHING PLANT',
    plantSlot: resolvePlantSlot(latestPlantState.batchingPlantCode),
    activeOperator: String(latestPlantState.operatorName || latestPlantState.activeOperatorName || '').trim(),
    isRunning: Boolean(latestPlantState.isRunning),
    startLoading: minTs !== null ? new Date(minTs).toISOString() : null,
    finishLoading: maxTs !== null ? new Date(maxTs).toISOString() : null,
    totalBatches: matchedBatches.length,
    totalVolume: r2(totalVolume),
    byMutu,
    byOperator,
    byCustomerLocation,
    byJalurId,
    dispatchStatuses: Array.from(ticketingLanState.dispatchStatusById.values()),
    activeRunningBatch: ticketingLanState.activeRunningBatch,
    batches: matchedBatches.slice(0, 200)
  };
}

localApp.get('/api/ticketing/daily-summary', (req, res) => {
  try {
    const requestedDate = typeof req.query?.date === 'string' ? req.query.date : '';
    res.json(buildTicketingDailySummary(requestedDate));
  } catch (err) {
    console.warn('[TicketingBridge] Gagal membaca daily-summary:', err?.message || err);
    res.status(500).json({ ok: false, error: 'Gagal membaca rekap produksi HMI.' });
  }
});

// Feed real-time hasil mixing selesai (1 siklus/truk) + status perintah (ACCEPTED/REJECTED/COMPLETED)
// Menggunakan nomor urut monotonik (seq) dari HMI agar 100% kebal perbedaan jam antara PC Ticketing & Laptop HMI
localApp.get('/api/ticketing/completed-loads', (req, res) => {
  try {
    const hasSinceSeq = req.query?.sinceSeq !== undefined && req.query?.sinceSeq !== '';
    const sinceSeq = hasSinceSeq ? Number(req.query.sinceSeq) || 0 : -1;
    const requestedDate = typeof req.query?.date === 'string' ? req.query.date : '';

    // Jika client mengirim sinceSeq, kembalikan hanya yang seq > sinceSeq;
    // jika tidak, kembalikan semua liveCompletedLoads sesi ini (deduplikasi ditangani aman oleh client berdasarkan id)
    const liveLoads = hasSinceSeq
      ? ticketingLanState.liveCompletedLoads.filter((item) => Number(item.seq || 0) > sinceSeq)
      : ticketingLanState.liveCompletedLoads.slice(0, 50);

    let todayLoads = [];
    if (requestedDate) {
      const summary = buildTicketingDailySummary(requestedDate);
      const baseBatches = Array.isArray(summary.batches) ? summary.batches : [];
      const seenTodayIds = new Set(baseBatches.map((b) => String(b.id || '').trim()).filter(Boolean));
      todayLoads = [...baseBatches];
      // Sertakan pula liveCompletedLoads dari Buka Jalur OPEN (antisipasi lintas tanggal/beda jam PC)
      for (const live of ticketingLanState.liveCompletedLoads) {
        const lid = String(live?.id || '').trim();
        if (!lid || seenTodayIds.has(lid)) continue;
        if (
          live.operationalDate === requestedDate ||
          (live.ticketingJalurId && ticketingLanState.openedJalurById.has(String(live.ticketingJalurId)))
        ) {
          seenTodayIds.add(lid);
          todayLoads.push(live);
        }
      }
    }
    res.json({
      ok: true,
      plantCode: latestPlantState.batchingPlantCode || 'PKU-BP#1',
      serverTimeMs: Date.now(),
      isRunning: Boolean(latestPlantState.isRunning || ticketingLanState.activeRunningBatch),
      latestSeq: ticketingLanState.nextLiveLoadSeq,
      liveLoads,
      todayLoads,
      dispatchStatuses: Array.from(ticketingLanState.dispatchStatusById.values()),
      activeRunningBatch: ticketingLanState.activeRunningBatch
    });
  } catch (err) {
    console.warn('[TicketingBridge] Gagal membaca completed-loads:', err?.message || err);
    res.status(500).json({ ok: false, error: 'Gagal membaca daftar mixing selesai.' });
  }
});

const MAX_TICKETING_DISPATCH_VOLUME = 7;

function buildActiveJalurListForHmi() {
  const list = [];
  const norm = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
  for (const raw of ticketingLanState.openedJalurById.values()) {
    if (!raw || !raw.id) continue;
    if (String(raw.status || 'OPEN').toUpperCase() === 'CLOSED') continue;
    const syncedAtMs = Number(raw.syncedAtMs) || 0;
    const volReq = Number(raw.volumeRequest ?? raw.estimasiVolume) || 0;
    const baseTerkirim = Number(raw.terkirimVolume) || 0;
    const basePending = Number(raw.pendingAtHmiVolume) || 0;

    // Hitung tambahan batch yang baru saja selesai di HMI ini sesudah sinkron terakhir dari Ticketing
    // agar Sisa Request langsung berkurang real-time saat operator produksi berturut-turut
    let extraLocalCompleted = 0;
    const jId = String(raw.id);
    const jPel = norm(raw.namaKontraktor);
    const jLok = norm(raw.lokasiProyek);
    for (const load of ticketingLanState.liveCompletedLoads) {
      const loadMs = Number(load.completedAtMs) || 0;
      if (syncedAtMs > 0 && loadMs <= syncedAtMs) continue;
      const matchedById = load.ticketingJalurId && String(load.ticketingJalurId) === jId;
      const matchedByLoc =
        !load.ticketingJalurId &&
        jPel &&
        jLok &&
        norm(load.pelanggan) === jPel &&
        norm(load.lokasi) === jLok;
      if (matchedById || matchedByLoc) {
        extraLocalCompleted += Number(load.volume) || 0;
      }
    }

    // Jika HMI sedang memproses loading mandiri untuk jalur ini, kurangkan juga dari sisaBisaDikirim
    let activeIndependentVol = 0;
    const curRun = ticketingLanState.activeRunningBatch;
    if (curRun && curRun.volume > 0) {
      const trackedDispatch =
        curRun.dispatchId && ticketingLanState.dispatchStatusById.get(curRun.dispatchId);
      const isTrackedActiveDispatch =
        trackedDispatch &&
        (trackedDispatch.status === 'ACCEPTED' || trackedDispatch.status === 'PENDING_HMI');
      if (!isTrackedActiveDispatch) {
        const matchRunId = curRun.jalurId && String(curRun.jalurId) === jId;
        const matchRunLoc =
          !curRun.jalurId &&
          jPel &&
          jLok &&
          norm(curRun.pelanggan) === jPel &&
          norm(curRun.lokasi) === jLok;
        if (matchRunId || matchRunLoc) {
          activeIndependentVol = Number(curRun.volume) || 0;
        }
      }
    }

    const terkirimVolume = Math.round((baseTerkirim + extraLocalCompleted) * 100) / 100;
    const pendingAtHmiVolume = Math.round(
      (Math.max(0, basePending - extraLocalCompleted) + activeIndependentVol) * 100
    ) / 100;
    const committed = Math.round((terkirimVolume + pendingAtHmiVolume) * 100) / 100;
    const sisaRequest = Math.round(Math.max(0, volReq - terkirimVolume) * 100) / 100;
    const sisaBisaDikirim = Math.round(Math.max(0, volReq - committed) * 100) / 100;

    list.push({
      id: jId,
      noUrut: Number(raw.noUrut) || 0,
      namaJalur: String(raw.namaJalur || '').trim(),
      mutuBeton: normalizeTicketingMutu(raw.mutuBeton),
      slump: String(raw.slump || '').trim(),
      estimasiVolume: volReq,
      volumeRequest: volReq,
      terkirimVolume,
      pendingAtHmiVolume,
      sisaRequest,
      sisaBisaDikirim,
      namaKontraktor: String(raw.namaKontraktor || '').trim(),
      lokasiProyek: String(raw.lokasiProyek || '').trim(),
      operationalDate: String(raw.operationalDate || '').trim(),
      status: 'OPEN',
      syncedAt: raw.syncedAt || raw.receivedAt || new Date().toISOString()
    });
  }
  list.sort((a, b) => (a.noUrut || 999) - (b.noUrut || 999));
  return list;
}

function broadcastActiveJalurListToHmi() {
  const payload = {
    type: 'TICKETING_ACTIVE_JALUR_SYNC',
    jalurs: buildActiveJalurListForHmi()
  };
  sendToWindow(mainWindow, 'hmi:remote-action', payload);
  const wsMsg = JSON.stringify(payload);
  localClients.forEach((c) => {
    if (c.readyState === WebSocket.OPEN) {
      c.send(wsMsg);
    }
  });
}

localApp.get('/api/ticketing/active-jalur', (req, res) => {
  try {
    const isStandalone = ticketingLanState.integrationMode === 'NON_TIKETING';
    res.json({
      ok: true,
      integrationMode: ticketingLanState.integrationMode,
      plantCode: latestPlantState.batchingPlantCode || 'PKU-BP#1',
      serverTimeMs: Date.now(),
      jalurs: isStandalone ? [] : buildActiveJalurListForHmi()
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err?.message || 'Gagal membaca daftar Buka Jalur aktif.' });
  }
});

localApp.post('/api/ticketing/jalur/sync', (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const incoming = Array.isArray(body.jalurs) ? body.jalurs : [];
    const nowIso = new Date().toISOString();
    const nowMs = Date.now();
    ticketingLanState.openedJalurById.clear();
    for (const item of incoming) {
      if (!item || !item.id) continue;
      if (String(item.status || 'OPEN').toUpperCase() === 'CLOSED') continue;
      const volReq = Number(item.volumeRequest ?? item.estimasiVolume) || 0;
      const terkirimVol = Number(item.terkirimVolume) || 0;
      const pendingVol = Number(item.pendingAtHmiVolume) || 0;
      ticketingLanState.openedJalurById.set(String(item.id), {
        ...item,
        id: String(item.id),
        status: 'OPEN',
        estimasiVolume: volReq,
        volumeRequest: volReq,
        terkirimVolume: terkirimVol,
        pendingAtHmiVolume: pendingVol,
        sisaRequest:
          item.sisaRequest !== undefined
            ? Number(item.sisaRequest) || 0
            : Math.max(0, Math.round((volReq - terkirimVol) * 100) / 100),
        sisaBisaDikirim:
          item.sisaBisaDikirim !== undefined
            ? Number(item.sisaBisaDikirim) || 0
            : Math.max(0, Math.round((volReq - (terkirimVol + pendingVol)) * 100) / 100),
        syncedAt: body.syncedAt || nowIso,
        syncedAtMs: nowMs,
        receivedAt: nowIso
      });
    }
    broadcastActiveJalurListToHmi();
    res.json({
      ok: true,
      plantCode: latestPlantState.batchingPlantCode || 'PKU-BP#1',
      openCount: ticketingLanState.openedJalurById.size
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err?.message || 'Gagal menyinkronkan Buka Jalur.' });
  }
});

localApp.post('/api/ticketing/jalur/open', (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const jalur = body.jalur && typeof body.jalur === 'object' ? body.jalur : null;
    if (jalur && jalur.id) {
      const volReq = Number(jalur.volumeRequest ?? jalur.estimasiVolume) || 0;
      const terkirimVol = Number(jalur.terkirimVolume) || 0;
      ticketingLanState.openedJalurById.set(String(jalur.id), {
        ...jalur,
        status: 'OPEN',
        estimasiVolume: volReq,
        volumeRequest: volReq,
        terkirimVolume: terkirimVol,
        pendingAtHmiVolume: Number(jalur.pendingAtHmiVolume) || 0,
        sisaRequest: Math.max(0, Math.round((volReq - terkirimVol) * 100) / 100),
        sisaBisaDikirim: Math.max(0, Math.round((volReq - terkirimVol) * 100) / 100),
        syncedAt: new Date().toISOString(),
        syncedAtMs: Date.now(),
        receivedAt: new Date().toISOString()
      });
      broadcastActiveJalurListToHmi();
    }
    res.json({
      ok: true,
      plantCode: latestPlantState.batchingPlantCode || 'PKU-BP#1',
      openCount: ticketingLanState.openedJalurById.size
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err?.message || 'Error' });
  }
});

localApp.post('/api/ticketing/dispatch', (req, res) => {
  try {
    if (ticketingLanState.integrationMode === 'NON_TIKETING') {
      return res.status(409).json({
        ok: false,
        code: 'HMI_NON_TIKETING_MODE',
        error: 'HMI sedang berjalan dalam mode NON-TIKETING (Mandiri). Aktifkan mode TIKETING di halaman Admin HMI terlebih dahulu untuk mengirim perintah.'
      });
    }
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const dispatchId =
      typeof body.dispatchId === 'string' && body.dispatchId.trim()
        ? body.dispatchId.trim()
        : `DSP-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const parsedVol = Number(body.volume);
    const parsedTopup = body.topupVolume === undefined || body.topupVolume === null || body.topupVolume === '' ? 0 : Number(body.topupVolume);
    const parsedEstVol = Number(body.estimasiVolume);
    const parsedNoUrut = Number(body.noUrut);
    const nowIso = new Date().toISOString();

    const order = {
      dispatchId,
      jalurId: typeof body.jalurId === 'string' ? body.jalurId.trim() : '',
      noUrut: Number.isFinite(parsedNoUrut) ? parsedNoUrut : 0,
      namaJalur: typeof body.namaJalur === 'string' ? body.namaJalur.trim() : '',
      operationalDate: typeof body.operationalDate === 'string' ? body.operationalDate.trim() : '',
      mutuBeton: normalizeTicketingMutu(body.mutuBeton),
      slump: typeof body.slump === 'string' ? body.slump.trim() : '',
      estimasiVolume: Number.isFinite(parsedEstVol) && parsedEstVol > 0 ? parsedEstVol : 0,
      namaKontraktor: typeof body.namaKontraktor === 'string' ? body.namaKontraktor.trim() : '',
      lokasiProyek: typeof body.lokasiProyek === 'string' ? body.lokasiProyek.trim() : '',
      batchTujuan: typeof body.batchTujuan === 'string' ? body.batchTujuan.trim() : '',
      volume: Number.isFinite(parsedVol) && parsedVol > 0 ? parsedVol : 0,
      topupVolume: Number.isFinite(parsedTopup) && parsedTopup > 0 ? Math.round(parsedTopup * 100) / 100 : 0,
      sentAt: typeof body.sentAt === 'string' && body.sentAt.trim() ? body.sentAt.trim() : nowIso,
      receivedAt: nowIso,
      sentBy: typeof body.sentBy === 'string' && body.sentBy.trim() ? body.sentBy.trim() : 'Admin Ticketing'
    };

    if (order.volume <= 0) {
      return res.status(400).json({
        ok: false,
        error: 'Volume perintah loading harus lebih besar dari 0 m³.'
      });
    }

    if (!Number.isFinite(parsedTopup) || parsedTopup < 0 || order.topupVolume >= order.volume) {
      return res.status(400).json({
        ok: false,
        error: `Nilai Topup (${Number.isFinite(parsedTopup) ? parsedTopup : body.topupVolume} m³) harus >= 0 dan lebih kecil dari Volume perintah (${order.volume} m³).`
      });
    }

    if (order.volume > MAX_TICKETING_DISPATCH_VOLUME + 1e-6) {
      return res.status(400).json({
        ok: false,
        error: `Volume perintah (${order.volume} m³) melebihi batas maksimal ${MAX_TICKETING_DISPATCH_VOLUME} m³ per kirim (sesuai kapasitas Twin Shaft Mixer).`
      });
    }

    if (order.estimasiVolume > 0 && order.volume > order.estimasiVolume + 1e-6) {
      return res.status(400).json({
        ok: false,
        error: `Volume perintah (${order.volume} m³) tidak boleh melebihi Volume Request (${order.estimasiVolume} m³).`
      });
    }

    // Batasi maksimal 2 perintah aktif secara bersamaan di HMI (1 sedang PROSES + 1 ANTRIAN)
    // Termasuk jika HMI sedang menjalankan loading mandiri (tanpa perintah Ticketing)
    let activeOrderCountOnHmi = 0;
    let activeProsesCountOnHmi = 0;
    let activePendingCountOnHmi = 0;
    for (const st of ticketingLanState.dispatchStatusById.values()) {
      if (st.status === 'ACCEPTED') {
        activeOrderCountOnHmi += 1;
        activeProsesCountOnHmi += 1;
      } else if (st.status === 'PENDING_HMI') {
        activeOrderCountOnHmi += 1;
        activePendingCountOnHmi += 1;
      }
    }
    const curRunOnHmi = ticketingLanState.activeRunningBatch;
    const curRunTrackedAsActive =
      curRunOnHmi &&
      curRunOnHmi.dispatchId &&
      (() => {
        const st = ticketingLanState.dispatchStatusById.get(curRunOnHmi.dispatchId);
        return Boolean(st && (st.status === 'ACCEPTED' || st.status === 'PENDING_HMI'));
      })();
    if (curRunOnHmi && !curRunTrackedAsActive) {
      activeOrderCountOnHmi += 1;
      activeProsesCountOnHmi += 1;
    }
    if (activeOrderCountOnHmi >= 2) {
      return res.status(400).json({
        ok: false,
        error: `Maksimal 2 perintah aktif di HMI (${activeProsesCountOnHmi} Proses, ${activePendingCountOnHmi} Antrian). Tunggu proses di HMI selesai atau dibatalkan sebelum mengirim perintah baru.`
      });
    }

    // Validasi kumulatif sisi HMI: total terkirim + antrean perintah + loading mandiri HMI yang sedang berjalan
    // TIDAK BOLEH melampaui Volume Request!
    if (order.jalurId && order.estimasiVolume > 0) {
      const normTxt = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
      const activeJalurListNow = buildActiveJalurListForHmi();
      const matchedActiveJalur = activeJalurListNow.find((j) => j.id === order.jalurId);
      const syncedTerkirim = matchedActiveJalur ? Number(matchedActiveJalur.terkirimVolume) || 0 : 0;

      let activePendingDispatchVol = 0;
      let totalNonRejectedDispatchVol = 0;
      for (const st of ticketingLanState.dispatchStatusById.values()) {
        if (st.jalurId !== order.jalurId) continue;
        if (st.status !== 'REJECTED') {
          totalNonRejectedDispatchVol += Number(st.volume) || 0;
        }
        if (st.status === 'PENDING_HMI' || st.status === 'ACCEPTED') {
          activePendingDispatchVol += Number(st.volume) || 0;
        }
      }

      let activeIndependentForThisJalur = 0;
      if (curRunOnHmi && curRunOnHmi.volume > 0 && !curRunTrackedAsActive) {
        const matchById = curRunOnHmi.jalurId && curRunOnHmi.jalurId === order.jalurId;
        const matchByLoc =
          !curRunOnHmi.jalurId &&
          order.namaKontraktor &&
          order.lokasiProyek &&
          normTxt(curRunOnHmi.pelanggan) === normTxt(order.namaKontraktor) &&
          normTxt(curRunOnHmi.lokasi) === normTxt(order.lokasiProyek);
        if (matchById || matchByLoc) {
          activeIndependentForThisJalur = Number(curRunOnHmi.volume) || 0;
        }
      }

      const activeCommittedVol = Math.round(
        (syncedTerkirim + activePendingDispatchVol + activeIndependentForThisJalur) * 100
      ) / 100;
      const remainingAllowed = Math.max(0, Math.round((order.estimasiVolume - activeCommittedVol) * 100) / 100);
      if (order.volume > remainingAllowed + 1e-6) {
        const activeRunInfo =
          activeIndependentForThisJalur > 0
            ? ` (HMI sedang memproses loading mandiri ${activeIndependentForThisJalur} m³ untuk lokasi ini)`
            : '';
        return res.status(400).json({
          ok: false,
          remainingAllowed,
          error: `Volume perintah (${order.volume} m³) melebihi Sisa Request${activeRunInfo}! Sisa yang bisa dikirim hanya ${remainingAllowed} m³ dari Request ${order.estimasiVolume} m³.`
        });
      }
    }

    upsertTicketingDispatchStatus({
      dispatchId,
      jalurId: order.jalurId,
      status: 'PENDING_HMI',
      volume: order.volume
    });

    ticketingLanState.recentDispatches.unshift(order);
    if (ticketingLanState.recentDispatches.length > 100) {
      ticketingLanState.recentDispatches.length = 100;
    }

    // Teruskan notifikasi perintah loading ke layar HMI PC agar operator dapat klik "TERIMA"
    // (tetap dikirim meski HMI sedang sibuk sehingga masuk antrean notifikasi operator dengan aman)
    const hmiBusy = Boolean(latestPlantState.isRunning);
    const dispatchAction = {
      type: 'TICKETING_DISPATCH_ORDER',
      order
    };

    sendToWindow(mainWindow, 'hmi:remote-action', dispatchAction);
    const wsMsg = JSON.stringify(dispatchAction);
    localClients.forEach((c) => {
      if (c.readyState === WebSocket.OPEN) {
        c.send(wsMsg);
      }
    });

    try {
      if (mainWindow && !mainWindow.isDestroyed() && typeof mainWindow.flashFrame === 'function') {
        mainWindow.flashFrame(true);
      }
    } catch {
      // ignore taskbar flash errors
    }

    res.json({
      ok: true,
      accepted: true,
      queuedForOperator: true,
      dispatchId,
      hmiBusy,
      plantCode: latestPlantState.batchingPlantCode || 'PKU-BP#1'
    });
  } catch (err) {
    console.warn('[TicketingBridge] Gagal memproses dispatch:', err?.message || err);
    res.status(500).json({ ok: false, error: 'Gagal memproses perintah loading.' });
  }
});

localApp.post('/api/ticketing/dispatch-status', (req, res) => {
  try {
    const updated = upsertTicketingDispatchStatus(req.body);
    res.json({ ok: Boolean(updated), status: updated });
  } catch (err) {
    res.status(500).json({ ok: false, error: err?.message || 'Error' });
  }
});

localApp.post('/api/ticketing/cancel-dispatch', (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const dispatchId = typeof body.dispatchId === 'string' ? body.dispatchId.trim() : '';
    if (!dispatchId) {
      return res.status(400).json({ ok: false, error: 'dispatchId wajib diisi.' });
    }

    const existing = ticketingLanState.dispatchStatusById.get(dispatchId);
    const curRun = ticketingLanState.activeRunningBatch;
    const isCurrentlyRunning =
      (curRun && curRun.dispatchId && curRun.dispatchId === dispatchId) ||
      (existing && existing.status === 'ACCEPTED');

    if (isCurrentlyRunning) {
      return res.status(409).json({
        ok: false,
        alreadyProcessing: true,
        status: 'ACCEPTED',
        error:
          'Perintah sudah dikonfirmasi operator dan sedang diproses (PROSES) di HMI, tidak dapat dibatalkan dari Ticketing.'
      });
    }

    if (existing && existing.status === 'COMPLETED') {
      return res.status(409).json({
        ok: false,
        alreadyCompleted: true,
        status: 'COMPLETED',
        error: 'Perintah sudah selesai diproduksi di HMI.'
      });
    }

    const cancelledBy =
      typeof body.cancelledBy === 'string' && body.cancelledBy.trim()
        ? body.cancelledBy.trim()
        : 'Admin Ticketing';
    const reasonText =
      typeof body.reason === 'string' && body.reason.trim()
        ? body.reason.trim()
        : `Dibatalkan ${cancelledBy} saat masih dalam tahap antrian`;

    const updated = upsertTicketingDispatchStatus({
      dispatchId,
      jalurId: (existing && existing.jalurId) || (typeof body.jalurId === 'string' ? body.jalurId.trim() : ''),
      status: 'REJECTED',
      volume: (existing && existing.volume) || Number(body.volume) || 0,
      reason: reasonText
    });

    const cancelAction = {
      type: 'TICKETING_CANCEL_DISPATCH',
      dispatchId,
      reason: reasonText,
      cancelledBy
    };
    sendToWindow(mainWindow, 'hmi:remote-action', cancelAction);
    const wsMsg = JSON.stringify(cancelAction);
    localClients.forEach((c) => {
      if (c.readyState === WebSocket.OPEN) {
        c.send(wsMsg);
      }
    });

    broadcastActiveJalurListToHmi();

    res.json({
      ok: true,
      cancelled: true,
      dispatchId,
      status: updated ? updated.status : 'REJECTED',
      plantCode: latestPlantState.batchingPlantCode || 'PKU-BP#1'
    });
  } catch (err) {
    console.warn('[TicketingBridge] Gagal membatalkan antrian dispatch:', err?.message || err);
    res.status(500).json({ ok: false, error: 'Gagal membatalkan perintah antrian di HMI.' });
  }
});

localApp.post('/api/ticketing/active-batch', (req, res) => {
  try {
    const updated =
      ticketingLanState.integrationMode === 'NON_TIKETING'
        ? setTicketingActiveRunningBatch({ isRunning: false })
        : setTicketingActiveRunningBatch(req.body);
    res.json({ ok: true, activeRunningBatch: updated });
  } catch (err) {
    res.status(500).json({ ok: false, error: err?.message || 'Error' });
  }
});

localApp.post('/api/ticketing/integration-mode', (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const mode = setTicketingIntegrationMode(body.mode);
    res.json({ ok: true, integrationMode: mode });
  } catch (err) {
    res.status(500).json({ ok: false, error: err?.message || 'Error' });
  }
});

localApp.post('/api/ticketing/jalur/close', (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if (body.type === 'PRODUCTION_CLOSE') {
      ticketingLanState.openedJalurById.clear();
      broadcastActiveJalurListToHmi();
    } else if (body.jalurId) {
      ticketingLanState.openedJalurById.delete(String(body.jalurId));
      broadcastActiveJalurListToHmi();
    }
    res.json({
      ok: true,
      plantCode: latestPlantState.batchingPlantCode || 'PKU-BP#1'
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err?.message || 'Error' });
  }
});

// Endpoint HTTP opsional bagi bridge serial lokal jika mengirim sinyal via HTTP POST
localApp.post('/api/hardware/input', (req, res) => {
  handleHardwareInputSignal(req.body, 'hardware-http');
  res.json({ ok: true, deliveredTo: [!!mainWindow, !!mimicWindow] });
});

function getLocalIpv4Addresses() {
  const addresses = [];
  try {
    const interfaces = os.networkInterfaces();
    for (const k in interfaces) {
      for (const addr of interfaces[k] || []) {
        const isV4 = addr && (addr.family === 'IPv4' || addr.family === 4);
        if (isV4 && !addr.internal && addr.address) {
          addresses.push(addr.address);
        }
      }
    }
  } catch (e) {
    console.error('Failed to get local IPs:', e);
  }
  const priority = (ip) => {
    if (ip.startsWith('192.168.')) return 0;
    if (ip.startsWith('10.')) return 1;
    if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return 2;
    if (ip.startsWith('169.254.')) return 4;
    return 3;
  };
  return Array.from(new Set(addresses)).sort((a, b) => priority(a) - priority(b));
}

localApp.get('/api/local-ip', (req, res) => {
  res.json({ ips: getLocalIpv4Addresses() });
});

localApp.get('/mimic', (req, res) => {
  res.sendFile(path.join(builtDistPath, 'index.html'));
});

localApp.get('/presentasi', (req, res) => {
  const standalonePresentationPath = path.join(__dirname, 'dist-presentasi', 'index.html');
  if (fs.existsSync(standalonePresentationPath)) {
    return res.sendFile(standalonePresentationPath);
  }
  return res.redirect('/?mode=presentasi');
});

localApp.get('*', (req, res) => {
  res.sendFile(path.join(builtDistPath, 'index.html'));
});

localServer.listen(3001, '0.0.0.0', () => {
  console.log('[Dual-Monitor & Tablet Hub] Running on http://localhost:3001');
});

// ============================================================================
// 2. DUAL-MONITOR MULTI-WINDOW ARCHITECTURE (WINDOW 1 + WINDOW 2)
// ============================================================================

function getDisplayLayout() {
  const displays = screen.getAllDisplays();
  const primaryDisplay = screen.getPrimaryDisplay();
  const secondaryDisplay = displays.find((d) => d.id !== primaryDisplay.id) || null;
  return { displays, primaryDisplay, secondaryDisplay };
}

function loadRendererView(win, viewQuery) {
  const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;
  if (isDev) {
    const url = viewQuery ? `http://localhost:3000/?view=${viewQuery}` : 'http://localhost:3000';
    win.loadURL(url);
  } else {
    const filePath = path.join(__dirname, 'dist/index.html');
    if (viewQuery) {
      win.loadFile(filePath, { query: { view: viewQuery } });
    } else {
      win.loadFile(filePath);
    }
  }
}

function createMainWindow() {
  const { primaryDisplay } = getDisplayLayout();
  const { x, y, width, height } = primaryDisplay.bounds;

  mainWindow = new BrowserWindow({
    x: isTicketingElectronApp ? primaryDisplay.workArea.x : x,
    y: isTicketingElectronApp ? primaryDisplay.workArea.y : y,
    width: isTicketingElectronApp
      ? Math.min(1440, primaryDisplay.workArea.width)
      : Math.min(1920, width),
    height: isTicketingElectronApp
      ? Math.min(900, primaryDisplay.workArea.height)
      : Math.min(1080, height),
    minWidth: isTicketingElectronApp ? 1024 : undefined,
    minHeight: isTicketingElectronApp ? 640 : undefined,
    fullscreen: !isTicketingElectronApp,
    frame: isTicketingElectronApp,
    autoHideMenuBar: isTicketingElectronApp,
    movable: true,
    resizable: true,
    title: isTicketingElectronApp
      ? 'Lisa Admin Ticketing - Dispatch & Kontrol Jalur Batching Plant'
      : 'PT. Farika Riau Perkasa - SCADA Eksekusi & Monitoring (Layar 1)',
    icon: path.join(__dirname, process.platform === 'win32' ? 'build/icon.ico' : 'build/icon.png'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: false,
      preload: path.join(__dirname, 'preload.cjs')
    },
    backgroundColor: '#070b13',
    show: false
  });

  loadRendererView(mainWindow, null);

  const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;
  if (isDev) {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }

  mainWindow.once('ready-to-show', () => {
    if (isTicketingElectronApp) {
      mainWindow.maximize();
    }
    mainWindow.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    // Tutup Window 2 otomatis saat Window 1 ditutup agar tidak ada proses yatim
    if (mimicWindow && !mimicWindow.isDestroyed()) {
      mimicWindow.close();
    }
  });
}

function createMimicWindow() {
  if (mimicWindow && !mimicWindow.isDestroyed()) {
    if (mimicWindow.isMinimized()) mimicWindow.restore();
    mimicWindow.focus();
    return mimicWindow;
  }

  const { primaryDisplay, secondaryDisplay } = getDisplayLayout();

  // Jika ada Monitor ke-2, tempatkan langsung di Monitor ke-2.
  // Jika hanya 1 monitor, buka sebagai jendela mengambang yang bebas di-drag ke monitor lain.
  const targetDisplay = secondaryDisplay || primaryDisplay;
  const workArea = targetDisplay.workArea;
  const winWidth = secondaryDisplay ? Math.min(1440, workArea.width) : Math.min(1260, workArea.width - 80);
  const winHeight = secondaryDisplay ? Math.min(900, workArea.height) : Math.min(820, workArea.height - 80);
  const posX = secondaryDisplay
    ? workArea.x + Math.max(0, Math.round((workArea.width - winWidth) / 2))
    : workArea.x + 60;
  const posY = secondaryDisplay
    ? workArea.y + Math.max(0, Math.round((workArea.height - winHeight) / 2))
    : workArea.y + 50;

  mimicWindow = new BrowserWindow({
    x: posX,
    y: posY,
    width: winWidth,
    height: winHeight,
    minWidth: 920,
    minHeight: 620,
    fullscreen: false,
    frame: true, // Memungkinkan drag fleksibel antar-monitor oleh operator
    autoHideMenuBar: true,
    movable: true,
    resizable: true,
    title: 'Mimic Control Panel - Batching Plant (Layar 2)',
    icon: path.join(__dirname, process.platform === 'win32' ? 'build/icon.ico' : 'build/icon.png'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: false,
      preload: path.join(__dirname, 'preload.cjs')
    },
    backgroundColor: '#1e293b',
    show: false
  });

  loadRendererView(mimicWindow, 'mimic');

  mimicWindow.once('ready-to-show', () => {
    // Jika monitor kedua terdeteksi, maksimalkan di monitor kedua agar tampil penuh namun tetap mudah di-unmaximize/drag
    if (secondaryDisplay) {
      mimicWindow.maximize();
    }
    mimicWindow.show();
    // Kirim state terakhir langsung ke Window 2 begitu siap
    sendToWindow(mimicWindow, 'hmi:state-updated', latestPlantState);
    sendToWindow(mainWindow, 'hmi:request-state', {});
  });

  mimicWindow.on('closed', () => {
    mimicWindow = null;
  });

  return mimicWindow;
}

// ============================================================================
// 3. REAL-TIME IPC CHANNELS (MAIN <-> WINDOW 1 <-> WINDOW 2)
// ============================================================================

// Sinkronisasi state dari Layar 1 ke Main Process & diteruskan ke Layar 2 (+ fallback ke Android WS jika WS host belum aktif)
ipcMain.on('hmi:sync-state', (_event, statePayload) => {
  if (statePayload && typeof statePayload === 'object') {
    latestPlantState = { ...latestPlantState, ...statePayload };
    sendToWindow(mimicWindow, 'hmi:state-updated', latestPlantState);
    if (!hasActiveHmiWsHost()) {
      broadcastStateToWsClients(latestPlantState);
    }
  }
});

// Permintaan state awal (biasanya dari Layar 2 saat baru terbuka)
ipcMain.on('hmi:request-state', (event) => {
  if (event.sender && !event.sender.isDestroyed()) {
    event.sender.send('hmi:state-updated', latestPlantState);
  }
  sendToWindow(mainWindow, 'hmi:request-state', {});
});

// Sinkronisasi Live HMI -> Server WebSocket/HTTP Port 3001 untuk dist-presentasi/index.html
ipcMain.on('presentation:live-update', (_event, payload) => {
  if (payload && typeof payload === 'object') {
    publishPresentationLiveUpdate(payload, null);
  }
});

// Aksi kontrol manual dari Layar 2 (Mimic Panel) atau Admin Sticky Note -> diteruskan ke Layar 1 untuk eksekusi & relai
ipcMain.on('mimic:control-action', (_event, actionPayload) => {
  sendToWindow(mainWindow, 'hmi:remote-action', actionPayload);
});

// Sinyal input hardware (dari Arduino Mega 2560 USB Serial) -> broadcast ke KEDUA layar serentak
ipcMain.on('hardware:button-event', (_event, hardwarePayload) => {
  handleHardwareInputSignal(hardwarePayload, 'arduino-usb');
});

// Pilihan USB Serial Port untuk Arduino Mega 2560 di Electron (default COM50)
let preferredSerialPortName = 'COM50';
let pendingSerialPortCallback = null;

ipcMain.on('serial:set-preferred-port', (_event, portName) => {
  preferredSerialPortName = typeof portName === 'string' && portName.trim() ? portName.trim() : 'COM50';
});

ipcMain.on('serial:select-port-response', (_event, portId) => {
  if (typeof pendingSerialPortCallback === 'function') {
    const cb = pendingSerialPortCallback;
    pendingSerialPortCallback = null;
    cb(portId || '');
  }
});

// Kontrol jendela Dual-Monitor dari Renderer
ipcMain.on('open-mimic-window', () => {
  createMimicWindow();
});

ipcMain.on('close-mimic-window', () => {
  if (mimicWindow && !mimicWindow.isDestroyed()) {
    mimicWindow.close();
  }
});

ipcMain.on('restore-main-window', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});

ipcMain.handle('get-displays', () => {
  const { displays, primaryDisplay } = getDisplayLayout();
  return displays.map((d, idx) => ({
    id: d.id,
    label: d.label || `Monitor ${idx + 1}`,
    isPrimary: d.id === primaryDisplay.id,
    bounds: d.bounds,
    workArea: d.workArea
  }));
});

ipcMain.handle('network:get-local-ip', () => {
  return { ips: getLocalIpv4Addresses() };
});

ipcMain.on('move-mimic-to-display', (_event, displayId) => {
  if (!mimicWindow || mimicWindow.isDestroyed()) {
    createMimicWindow();
  }
  const displays = screen.getAllDisplays();
  const target = displays.find((d) => d.id === displayId) || displays[0];
  if (target && mimicWindow && !mimicWindow.isDestroyed()) {
    const wasMaximized = mimicWindow.isMaximized();
    if (wasMaximized) mimicWindow.unmaximize();
    mimicWindow.setBounds({
      x: target.workArea.x + 40,
      y: target.workArea.y + 40,
      width: Math.min(1366, target.workArea.width - 80),
      height: Math.min(860, target.workArea.height - 80)
    });
    if (wasMaximized) mimicWindow.maximize();
    mimicWindow.focus();
  }
});

ipcMain.on('toggle-mimic-fullscreen', () => {
  if (mimicWindow && !mimicWindow.isDestroyed()) {
    mimicWindow.setFullScreen(!mimicWindow.isFullScreen());
  }
});

// IPC Handlers bawaan administrator HMI
ipcMain.on('exit-fullscreen', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  if (win) {
    win.setFullScreen(false);
  }
});

ipcMain.on('enter-fullscreen', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  if (win) {
    win.setFullScreen(true);
  }
});

ipcMain.on('open-devtools', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
  if (win) {
    win.webContents.openDevTools({ mode: 'detach' });
  }
});

ipcMain.on('restart-app', async () => {
  try {
    await closeAllNativeSerialPortsForExit();
  } catch {}
  app.relaunch();
  app.exit(0);
});

ipcMain.on('shutdown-app', () => {
  app.quit();
});

// Silent Printout langsung ke Default Printer komputer (khusus Continous Form Setengah A4 / 5.5 inch, Monokrom Pekat Dot Matrix)
ipcMain.handle('print:silent-ticket', async (_event, htmlContent) => {
  if (typeof htmlContent !== 'string' || !htmlContent.trim()) {
    return { ok: false, error: 'Konten tiket cetak kosong.' };
  }

  let printWin = null;
  try {
    // 210mm x 139.7mm (Setengah A4 / Continuous Paper 9.5" x 5.5") pada 96 DPI ≈ 794 x 528 px
    printWin = new BrowserWindow({
      show: false,
      width: 794,
      height: 528,
      backgroundColor: '#ffffff',
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true
      }
    });

    await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(htmlContent)}`);
    await new Promise((resolve) => setTimeout(resolve, 200));

    const runPrint = (useCustomPageSize) =>
      new Promise((resolve) => {
        if (!printWin || printWin.isDestroyed()) {
          resolve({ ok: false, error: 'Jendela cetak tertutup sebelum selesai.' });
          return;
        }
        const printOptions = {
          silent: true,
          printBackground: false, // Hindari dither/arsiran abu-abu yang bikin pita dot matrix pudar
          color: false, // Paksa monokrom 1-bit agar printer dot matrix memukul hitam pekat penuh (#000000)
          margins: { marginType: 'none' }, // Margin diatur presisi via CSS @page agar muat 1 lembar 5.5 inch
          ...(useCustomPageSize
            ? {
                pageSize: {
                  width: 210000, // 210 mm dalam mikron
                  height: 139700 // 139.7 mm = tepat 5.5 inch (setengah A4 / continuous form)
                }
              }
            : {})
        };
        printWin.webContents.print(printOptions, (success, failureReason) => {
          resolve({
            ok: Boolean(success),
            error: success ? null : (failureReason || 'Gagal mengirim perintah cetak ke default printer.')
          });
        });
      });

    // Coba dengan ukuran kertas eksplisit 210mm x 139.7mm (5.5 inch); jika driver printer menolak custom pageSize, fallback otomatis tanpa pageSize
    let printResult = await runPrint(true);
    if (!printResult.ok) {
      printResult = await runPrint(false);
    }

    return printResult;
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  } finally {
    if (printWin && !printWin.isDestroyed()) {
      printWin.close();
    }
  }
});

// ============================================================================
// 4. APP LIFECYCLE & USB SERIAL PORT PERMISSION (ARDUINO MEGA 2560)
// ============================================================================
function setupSerialPortHandlers() {
  const ses = session.defaultSession;

  ses.setPermissionCheckHandler((_webContents, permission) => {
    if (permission === 'serial') return true;
    return false;
  });

  ses.setDevicePermissionHandler((details) => {
    if (details.deviceType === 'serial') return true;
    return false;
  });

  ses.on('select-serial-port', (event, portList, webContents, callback) => {
    event.preventDefault();

    if (!Array.isArray(portList) || portList.length === 0) {
      sendToWindow(BrowserWindow.fromWebContents(webContents) || mainWindow, 'serial:ports-available', []);
      callback('');
      return;
    }

    const formattedPorts = portList.map((p) => ({
      portId: p.portId,
      portName: p.portName || '',
      displayName: p.displayName || p.portName || 'USB Serial Device',
      vendorId: p.vendorId || '',
      productId: p.productId || '',
      serialNumber: p.serialNumber || ''
    }));

    // Prioritaskan kecocokan port COM pilihan operator jika ada & unik
    if (preferredSerialPortName && preferredSerialPortName !== 'DISCONNECTED') {
      const exactMatch = formattedPorts.find(
        (p) => p.portName.toUpperCase() === preferredSerialPortName.toUpperCase()
      );
      if (exactMatch) {
        callback(exactMatch.portId);
        return;
      }
    }

    // Jika hanya ada 1 perangkat Arduino Mega USB (VID 2341/2A03/1A86/0403/10C4), auto-pilih langsung
    const knownMegaVids = ['2341', '2a03', '1a86', '0403', '10c4', '067b', '9025'];
    const megaCandidates = formattedPorts.filter((p) =>
      knownMegaVids.includes(String(p.vendorId || '').toLowerCase()) ||
      /mega|arduino|ch340|usb\s*serial/i.test(p.displayName)
    );
    if (formattedPorts.length === 1 && megaCandidates.length === 1) {
      callback(formattedPorts[0].portId);
      return;
    }

    // Batalkan callback sebelumnya bila ada
    if (typeof pendingSerialPortCallback === 'function') {
      try { pendingSerialPortCallback(''); } catch {}
    }
    pendingSerialPortCallback = callback;

    const targetWin = BrowserWindow.fromWebContents(webContents) || mainWindow;
    sendToWindow(targetWin, 'serial:ports-available', formattedPorts);
  });
}

// ============================================================================
// 5. PCI EXPRESS RS-232 DB9 - 4 INDIKATOR TIMBANGAN GSC SGW-3015s MANAGER
// ============================================================================
let SerialPortClass = null;
let serialPortLoadError = null;
try {
  const spMod = require('serialport');
  SerialPortClass = spMod.SerialPort || spMod.default?.SerialPort || spMod;
} catch (err) {
  serialPortLoadError = err?.message || String(err);
  console.warn('[SGW-3015s] Modul serialport belum tersedia:', serialPortLoadError);
}

const SCALE_CHANNELS = ['pasir', 'batu', 'semen', 'air'];
const scaleConnections = {};
for (const ch of SCALE_CHANNELS) {
  scaleConnections[ch] = {
    channel: ch,
    portInstance: null,
    config: null,
    buffer: '',
    status: 'DISCONNECTED', // DISCONNECTED | CONNECTING | CONNECTED | ERROR
    weight: 0,
    rawWeightKg: 0,
    stable: null,
    overload: false,
    rawFrame: '',
    error: null,
    lastUpdated: 0,
    lastLogTime: 0,
    lastBroadcastWeight: null,
    lastTelemetryBroadcastAt: 0,
    lastStatusBroadcastAt: 0,
    manualDisconnect: true,
    reconnectTimer: null
  };
}

function normalizeScaleChannel(ch) {
  if (ch === 'airAditif' || ch === 'air_aditif') return 'air';
  return SCALE_CHANNELS.includes(ch) ? ch : null;
}

function splitSgw3015sFramesMain(buffer) {
  const parts = String(buffer || '').split(/\r\n|\r|\n|\x03/);
  const remainder = parts.pop() ?? '';
  const frames = parts
    .map((p) => p.replace(/[\x00-\x02\x04-\x1F\x7F]/g, '').trim())
    .filter((p) => p.length > 0);
  return { frames, remainder };
}

function parseSgw3015sFrameMain(rawInput) {
  const rawFrame = String(rawInput || '').replace(/[\x00-\x1F\x7F]/g, '').trim();
  if (!rawFrame) {
    return { valid: false, overload: false, stable: null, mode: null, rawWeightKg: null, weightKg: null, rawFrame };
  }
  const upper = rawFrame.toUpperCase();
  let stable = null;
  if (/\bST\b|^ST[, ]/.test(upper)) stable = true;
  else if (/\bUS\b|^US[, ]/.test(upper)) stable = false;

  let mode = null;
  if (/\b(GS|GROSS)\b|[, ]GS[, ]/.test(upper)) mode = 'GROSS';
  else if (/\b(NT|NET)\b|[, ]NT[, ]/.test(upper)) mode = 'NET';

  if (/\b(OL|OFL|OVER|ERR|ERROR)\b/.test(upper) || /------|\+\+\+\+\+\+|H---|L---/.test(upper)) {
    return { valid: false, overload: true, stable, mode, rawWeightKg: null, weightKg: null, rawFrame };
  }

  let unit = 'kg';
  if (/(?:^|[\d\s,])KG\b/i.test(rawFrame)) unit = 'kg';
  else if (/(?:^|[\d\s,])(TON|MT|T)\b/i.test(rawFrame)) unit = 'ton';
  else if (/(?:^|[\d\s,])LB\b/i.test(rawFrame)) unit = 'lb';
  else if (/(?:^|[\d\s,])G\b/i.test(rawFrame)) unit = 'g';

  const match = rawFrame.match(/([+-])?\s*(\d+(?:[.,]\d+)?)/);
  if (!match) {
    return { valid: false, overload: false, stable, mode, rawWeightKg: null, weightKg: null, rawFrame };
  }

  const sign = match[1] === '-' ? -1 : 1;
  let numToken = match[2];
  if (numToken.includes(',') && !numToken.includes('.')) {
    const parts = numToken.split(',');
    if (parts.length === 2 && parts[1].length <= 2) {
      numToken = `${parts[0]}.${parts[1]}`;
    } else {
      numToken = numToken.replace(/,/g, '');
    }
  } else {
    numToken = numToken.replace(/,/g, '');
  }

  const parsedNum = Number(numToken);
  if (!Number.isFinite(parsedNum)) {
    return { valid: false, overload: false, stable, mode, rawWeightKg: null, weightKg: null, rawFrame };
  }

  let rawWeightKg = sign * parsedNum;
  if (unit === 'g') rawWeightKg = rawWeightKg / 1000;
  else if (unit === 'ton') rawWeightKg = rawWeightKg * 1000;
  else if (unit === 'lb') rawWeightKg = rawWeightKg * 0.45359237;

  const roundedRaw = Math.round(rawWeightKg * 10) / 10;
  const weightKg = Math.max(0, roundedRaw);
  return { valid: true, overload: false, stable, mode, rawWeightKg: roundedRaw, weightKg, rawFrame };
}

function getScaleStatusSnapshot(ch) {
  const entry = scaleConnections[ch];
  return {
    channel: entry.channel,
    status: entry.status,
    port: entry.config?.port || 'DISCONNECTED',
    baudRate: entry.config?.baudRate || '9600',
    weight: entry.weight,
    rawWeightKg: entry.rawWeightKg,
    stable: entry.stable,
    overload: entry.overload,
    rawFrame: entry.rawFrame,
    error: entry.error,
    lastUpdated: entry.lastUpdated
  };
}

function broadcastScaleStatus(ch) {
  broadcastToAllWindows('scale:status-update', getScaleStatusSnapshot(ch));
}

function broadcastScaleLog(ch, message, type = 'info') {
  broadcastToAllWindows('scale:log', {
    channel: ch,
    message: `[${new Date().toLocaleTimeString()}] [SGW-3015s ${ch.toUpperCase()}] ${message}`,
    type,
    timestamp: Date.now()
  });
}

function clearScaleReconnectTimer(entry) {
  if (entry.reconnectTimer) {
    clearTimeout(entry.reconnectTimer);
    entry.reconnectTimer = null;
  }
}

function closeScalePortOnly(entry) {
  clearScaleReconnectTimer(entry);
  return new Promise((resolve) => {
    const portObj = entry.portInstance;
    entry.portInstance = null;
    entry.buffer = '';
    entry.lastBroadcastWeight = null;
    entry.lastTelemetryBroadcastAt = 0;
    entry.lastStatusBroadcastAt = 0;
    if (!portObj) {
      resolve();
      return;
    }
    try {
      portObj.removeAllListeners();
      if (portObj.isOpen) {
        portObj.close(() => resolve());
      } else {
        resolve();
      }
    } catch {
      resolve();
    }
  });
}

function mapParityValue(p) {
  const lower = String(p || 'none').toLowerCase();
  if (lower === 'even') return 'even';
  if (lower === 'odd') return 'odd';
  return 'none';
}

function scheduleScaleReconnect(ch) {
  const entry = scaleConnections[ch];
  if (!entry || entry.manualDisconnect || !entry.config || !entry.config.port || entry.config.port === 'DISCONNECTED') {
    return;
  }
  clearScaleReconnectTimer(entry);
  entry.reconnectTimer = setTimeout(() => {
    entry.reconnectTimer = null;
    if (!entry.manualDisconnect && entry.config) {
      connectScaleChannel(ch, entry.config);
    }
  }, 3000);
}

async function disconnectScaleChannel(rawChannel) {
  const ch = normalizeScaleChannel(rawChannel);
  if (!ch) return { ok: false, error: 'Channel tidak dikenal' };
  const entry = scaleConnections[ch];
  entry.manualDisconnect = true;
  await closeScalePortOnly(entry);
  entry.status = 'DISCONNECTED';
  entry.error = null;
  broadcastScaleStatus(ch);
  broadcastScaleLog(ch, `Koneksi ${entry.config?.port || 'COM'} diputus.`, 'warning');
  return getScaleStatusSnapshot(ch);
}

async function connectScaleChannel(rawChannel, config) {
  const ch = normalizeScaleChannel(rawChannel);
  if (!ch) return { ok: false, error: 'Channel tidak dikenal' };
  const entry = scaleConnections[ch];

  if (!config || !config.port || config.port === 'DISCONNECTED') {
    await disconnectScaleChannel(ch);
    return getScaleStatusSnapshot(ch);
  }

  const targetPort = String(config.port).trim();
  const normalizedPort = targetPort.toUpperCase();

  // Pastikan tidak bentrok port COM yang sama dengan channel indikator lain
  for (const otherCh of SCALE_CHANNELS) {
    if (otherCh === ch) continue;
    const other = scaleConnections[otherCh];
    if (
      other.portInstance &&
      other.portInstance.isOpen &&
      String(other.config?.port || '').trim().toUpperCase() === normalizedPort
    ) {
      entry.status = 'ERROR';
      entry.config = { ...config, port: targetPort };
      entry.error = `Port ${targetPort} sedang dipakai indikator ${otherCh.toUpperCase()}`;
      broadcastScaleStatus(ch);
      broadcastScaleLog(ch, entry.error, 'error');
      return getScaleStatusSnapshot(ch);
    }
  }

  entry.manualDisconnect = false;
  entry.config = {
    port: targetPort,
    baudRate: String(config.baudRate || '9600'),
    dataBits: String(config.dataBits || '8'),
    parity: String(config.parity || 'None'),
    stopBits: String(config.stopBits || '1')
  };

  await closeScalePortOnly(entry);

  if (!SerialPortClass) {
    entry.status = 'ERROR';
    entry.error = `Driver serialport tidak aktif: ${serialPortLoadError || 'unavailable'}`;
    broadcastScaleStatus(ch);
    broadcastScaleLog(ch, entry.error, 'error');
    return getScaleStatusSnapshot(ch);
  }

  entry.status = 'CONNECTING';
  entry.error = null;
  broadcastScaleStatus(ch);

  const baudRate = parseInt(entry.config.baudRate, 10) || 9600;
  const dataBits = parseInt(entry.config.dataBits, 10) === 7 ? 7 : 8;
  const parity = mapParityValue(entry.config.parity);
  const stopBits = parseInt(entry.config.stopBits, 10) === 2 ? 2 : 1;

  return new Promise((resolve) => {
    try {
      const sp = new SerialPortClass({
        path: targetPort,
        baudRate,
        dataBits,
        parity,
        stopBits,
        autoOpen: false
      });

      entry.portInstance = sp;

      sp.on('data', (chunk) => {
        try {
          const text = chunk.toString('ascii');
          entry.buffer += text;
          // Proteksi buffer meluap bila kabel noise tanpa delimiter
          if (entry.buffer.length > 2048) {
            entry.buffer = entry.buffer.slice(-512);
          }

          const { frames, remainder } = splitSgw3015sFramesMain(entry.buffer);
          entry.buffer = remainder;

          let latestValid = null;
          let latestOverload = null;
          const now = Date.now();

          for (const frame of frames) {
            const parsed = parseSgw3015sFrameMain(frame);
            if (parsed.overload) {
              latestOverload = parsed;
            } else if (parsed.valid && parsed.weightKg !== null) {
              latestValid = parsed;
            }
          }

          if (latestOverload && !latestValid) {
            const hadOverload = entry.overload;
            entry.rawFrame = latestOverload.rawFrame;
            entry.overload = true;
            entry.stable = latestOverload.stable;
            entry.lastUpdated = now;
            entry.error = `OVERLOAD/ERROR (${latestOverload.rawFrame})`;
            if (!hadOverload || now - entry.lastStatusBroadcastAt >= 500) {
              entry.lastStatusBroadcastAt = now;
              broadcastScaleStatus(ch);
            }
            if (now - entry.lastLogTime >= 2000) {
              entry.lastLogTime = now;
              broadcastScaleLog(ch, `Peringatan indikator ${targetPort}: ${latestOverload.rawFrame}`, 'warning');
            }
          } else if (latestValid) {
            const prevWeight = entry.lastBroadcastWeight;
            const hadErrorOrOverload = Boolean(entry.overload || entry.error);
            const weightChanged = prevWeight === null || prevWeight !== latestValid.weightKg;

            entry.rawFrame = latestValid.rawFrame;
            entry.overload = false;
            entry.stable = latestValid.stable;
            entry.lastUpdated = now;
            entry.weight = latestValid.weightKg;
            entry.rawWeightKg = latestValid.rawWeightKg;
            entry.error = null;

            // Kirim instan saat berat berubah; saat berat diam, kirim heartbeat tiap 200ms agar IPC tidak menumpuk
            if (weightChanged || hadErrorOrOverload || now - entry.lastTelemetryBroadcastAt >= 200) {
              entry.lastBroadcastWeight = latestValid.weightKg;
              entry.lastTelemetryBroadcastAt = now;
              broadcastToAllWindows('scale:telemetry-update', {
                channel: ch,
                [ch]: latestValid.weightKg,
                weight: latestValid.weightKg,
                rawWeightKg: latestValid.rawWeightKg,
                stable: latestValid.stable,
                overload: false,
                rawFrame: latestValid.rawFrame,
                port: targetPort,
                timestamp: now
              });
            }

            if (weightChanged || hadErrorOrOverload || now - entry.lastStatusBroadcastAt >= 500) {
              entry.lastStatusBroadcastAt = now;
              broadcastScaleStatus(ch);
            }

            if (now - entry.lastLogTime >= 3000) {
              entry.lastLogTime = now;
              broadcastScaleLog(
                ch,
                `RX ${targetPort}: ${latestValid.weightKg.toFixed(1)} kg (${latestValid.stable === true ? 'ST' : latestValid.stable === false ? 'US' : 'RAW'}) [${latestValid.rawFrame}]`,
                'rx'
              );
            }
          }
        } catch (parseErr) {
          console.error(`[SGW-3015s ${ch}] Data parse error:`, parseErr);
        }
      });

      sp.on('error', (err) => {
        const msg = err?.message || String(err);
        entry.status = 'ERROR';
        entry.error = msg;
        broadcastScaleStatus(ch);
        broadcastScaleLog(ch, `Error pada ${targetPort}: ${msg}`, 'error');
        if (!entry.manualDisconnect) {
          scheduleScaleReconnect(ch);
        }
      });

      sp.on('close', () => {
        if (entry.portInstance === sp) {
          entry.portInstance = null;
          if (!entry.manualDisconnect) {
            entry.status = 'ERROR';
            entry.error = `Port ${targetPort} terputus, mencoba hubung ulang...`;
            broadcastScaleStatus(ch);
            broadcastScaleLog(ch, entry.error, 'warning');
            scheduleScaleReconnect(ch);
          } else {
            entry.status = 'DISCONNECTED';
            broadcastScaleStatus(ch);
          }
        }
      });

      sp.open((openErr) => {
        if (openErr) {
          const msg = openErr?.message || String(openErr);
          entry.status = 'ERROR';
          entry.error = `Gagal buka ${targetPort}: ${msg}`;
          entry.portInstance = null;
          broadcastScaleStatus(ch);
          broadcastScaleLog(ch, entry.error, 'error');
          if (!entry.manualDisconnect) {
            scheduleScaleReconnect(ch);
          }
          resolve(getScaleStatusSnapshot(ch));
          return;
        }

        entry.status = 'CONNECTED';
        entry.error = null;
        broadcastScaleStatus(ch);
        broadcastScaleLog(
          ch,
          `Terhubung ke ${targetPort} (${baudRate} bps, ${dataBits}${parity[0].toUpperCase()}${stopBits}) - GSC SGW-3015s siap baca.`,
          'success'
        );
        resolve(getScaleStatusSnapshot(ch));
      });
    } catch (err) {
      entry.status = 'ERROR';
      entry.error = err?.message || String(err);
      entry.portInstance = null;
      broadcastScaleStatus(ch);
      broadcastScaleLog(ch, entry.error, 'error');
      resolve(getScaleStatusSnapshot(ch));
    }
  });
}

function setupScaleIndicatorIpcHandlers() {
  ipcMain.handle('scale:list-ports', async () => {
    if (!SerialPortClass) {
      return {
        supported: false,
        ports: [],
        error: serialPortLoadError || 'Modul serialport tidak tersedia.'
      };
    }
    try {
      const list = await SerialPortClass.list();
      return {
        supported: true,
        ports: (list || []).map((p) => ({
          path: p.path,
          friendlyName: p.friendlyName || p.pnpId || p.manufacturer || p.path,
          manufacturer: p.manufacturer || '',
          serialNumber: p.serialNumber || '',
          vendorId: p.vendorId || '',
          productId: p.productId || ''
        })),
        error: null
      };
    } catch (err) {
      return {
        supported: true,
        ports: [],
        error: err?.message || String(err)
      };
    }
  });

  ipcMain.handle('scale:connect-channel', async (_event, payload) => {
    const { channel, config } = payload || {};
    return connectScaleChannel(channel, config);
  });

  ipcMain.handle('scale:disconnect-channel', async (_event, channel) => {
    return disconnectScaleChannel(channel);
  });

  ipcMain.handle('scale:connect-all', async (_event, settingsObj) => {
    if (!settingsObj || typeof settingsObj !== 'object') {
      return {};
    }
    const jobs = [
      connectScaleChannel('pasir', settingsObj.pasir),
      connectScaleChannel('batu', settingsObj.batu),
      connectScaleChannel('semen', settingsObj.semen),
      connectScaleChannel('air', settingsObj.airAditif || settingsObj.air)
    ];
    const results = await Promise.all(jobs);
    return {
      pasir: results[0],
      batu: results[1],
      semen: results[2],
      air: results[3]
    };
  });

  ipcMain.handle('scale:disconnect-all', async () => {
    const results = await Promise.all(SCALE_CHANNELS.map((ch) => disconnectScaleChannel(ch)));
    return {
      pasir: results[0],
      batu: results[1],
      semen: results[2],
      air: results[3]
    };
  });

  ipcMain.handle('scale:get-statuses', () => {
    const snap = {};
    for (const ch of SCALE_CHANNELS) {
      snap[ch] = getScaleStatusSnapshot(ch);
    }
    return snap;
  });
}

// ============================================================================
// 5B. NATIVE SERIALPORT MANAGER - ARDUINO MEGA 2560 KONTROLER (AUTO COM50)
//     Heartbeat, Write Queue, Watchdog & Auto-Reconnect dikelola langsung di
//     Main Process Node.js agar kebal throttling browser & tidak pernah putus palsu.
// ============================================================================
const arduinoNativeState = {
  portInstance: null,
  portName: 'COM50',
  baudRate: 115200,
  buffer: '',
  status: 'DISCONNECTED', // DISCONNECTED | CONNECTING | CONNECTED | RECONNECTING | ERROR
  error: null,
  manualDisconnect: false,
  reconnectTimer: null,
  heartbeatTimer: null,
  connectInProgress: false,
  connectedAt: 0,
  lastRxAt: 0,
  rxPacketsInBootWindow: 0,
  periodicRxDetected: false,
  consecutiveWriteErrors: 0,
  pendingRelayFrame: null,
  pendingControlWrites: [],
  isWritePumpActive: false
};

function getArduinoNativeSnapshot() {
  return {
    nativeSupported: Boolean(SerialPortClass),
    status: arduinoNativeState.status,
    portName: arduinoNativeState.portName,
    baudRate: arduinoNativeState.baudRate,
    error: arduinoNativeState.error
  };
}

function broadcastArduinoStatus() {
  broadcastToAllWindows('arduino:status-update', getArduinoNativeSnapshot());
}

function broadcastArduinoLog(message, type = 'info') {
  broadcastToAllWindows('arduino:log', {
    message,
    type,
    portName: arduinoNativeState.portName
  });
}

function clearArduinoReconnectTimer() {
  if (arduinoNativeState.reconnectTimer) {
    clearTimeout(arduinoNativeState.reconnectTimer);
    arduinoNativeState.reconnectTimer = null;
  }
}

function stopArduinoNativeHeartbeat() {
  if (arduinoNativeState.heartbeatTimer) {
    clearInterval(arduinoNativeState.heartbeatTimer);
    arduinoNativeState.heartbeatTimer = null;
  }
}

function clearArduinoPendingWrites() {
  arduinoNativeState.pendingRelayFrame = null;
  while (arduinoNativeState.pendingControlWrites.length > 0) {
    const item = arduinoNativeState.pendingControlWrites.shift();
    try {
      item?.resolve(false);
    } catch {}
  }
}

function closeArduinoPortOnly() {
  return new Promise((resolve) => {
    stopArduinoNativeHeartbeat();
    clearArduinoPendingWrites();
    const portObj = arduinoNativeState.portInstance;
    arduinoNativeState.portInstance = null;
    arduinoNativeState.buffer = '';
    if (!portObj) {
      resolve();
      return;
    }
    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    const safetyTimer = setTimeout(done, 800);
    try {
      portObj.removeAllListeners();
      if (portObj.isOpen) {
        portObj.close(() => {
          clearTimeout(safetyTimer);
          done();
        });
      } else {
        clearTimeout(safetyTimer);
        done();
      }
    } catch {
      clearTimeout(safetyTimer);
      done();
    }
  });
}

function scheduleArduinoReconnect(delayMs = 2000) {
  if (arduinoNativeState.manualDisconnect) return;
  if (!arduinoNativeState.portName || arduinoNativeState.portName.toUpperCase() === 'DISCONNECTED') return;
  if (arduinoNativeState.reconnectTimer) return;

  arduinoNativeState.reconnectTimer = setTimeout(() => {
    arduinoNativeState.reconnectTimer = null;
    if (arduinoNativeState.manualDisconnect) return;
    if (arduinoNativeState.status === 'CONNECTED' && arduinoNativeState.portInstance?.isOpen) return;
    void connectArduinoNative(arduinoNativeState.portName, arduinoNativeState.baudRate, true, true);
  }, delayMs);
}

function handleArduinoNativeUnexpectedDrop(reasonMsg, retryDelayMs = 1500) {
  if (arduinoNativeState.manualDisconnect) return;
  const portLabel = arduinoNativeState.portName || 'COM50';
  arduinoNativeState.error = reasonMsg || 'Koneksi terputus';
  arduinoNativeState.status = 'RECONNECTING';
  broadcastArduinoStatus();
  broadcastArduinoLog(
    `Koneksi ${portLabel} terputus (${arduinoNativeState.error}). Menyambung ulang otomatis...`,
    'warning'
  );
  void closeArduinoPortOnly().then(() => scheduleArduinoReconnect(retryDelayMs));
}

function startArduinoNativeHeartbeat() {
  stopArduinoNativeHeartbeat();
  arduinoNativeState.heartbeatTimer = setInterval(() => {
    const sp = arduinoNativeState.portInstance;
    if (arduinoNativeState.manualDisconnect || arduinoNativeState.status !== 'CONNECTED') {
      stopArduinoNativeHeartbeat();
      return;
    }

    if (!sp || !sp.isOpen) {
      handleArduinoNativeUnexpectedDrop('Port COM tertutup secara tidak terduga');
      return;
    }

    const now = Date.now();
    const sinceConnect = now - arduinoNativeState.connectedAt;

    // Beri jeda bootloader Arduino Mega (~1.6 dtk) kecuali Arduino sudah lebih dulu mengirim data
    if (sinceConnect >= 1600 || arduinoNativeState.lastRxAt > arduinoNativeState.connectedAt) {
      void writeArduinoNative('PING_HB\n');
    }

    // Watchdog RX silence hanya aktif jika firmware Arduino terbukti mengirim telemetri/PONG berkala
    // (sehingga firmware yang diam saat idle TIDAK pernah diputus secara palsu!).
    if (
      arduinoNativeState.periodicRxDetected &&
      sinceConnect > 12000 &&
      now - arduinoNativeState.lastRxAt > 15000
    ) {
      handleArduinoNativeUnexpectedDrop('Tidak ada respon data >15 detik (USB macet)');
    }
  }, 1000);
}

function writeRawToArduinoPort(sp, text) {
  return new Promise((resolve) => {
    if (!sp || !sp.isOpen || arduinoNativeState.portInstance !== sp) {
      resolve({ ok: false, fatal: true, errMsg: 'Port tidak terbuka' });
      return;
    }
    let settled = false;
    const finish = (result) => {
      if (!settled) {
        settled = true;
        resolve(result);
      }
    };
    // Guard timeout 3 detik agar driver CH340 yang macet tidak menggantung queue selamanya
    const writeTimeout = setTimeout(() => {
      finish({ ok: false, fatal: false, errMsg: 'Write timeout (>3 detik)' });
    }, 3000);

    try {
      sp.write(String(text), 'utf8', (err) => {
        clearTimeout(writeTimeout);
        if (err) {
          const msg = err?.message || String(err);
          const isFatal = /not open|closed|access denied|file not found|device|disconnected|unplugged|io error/i.test(msg);
          finish({ ok: false, fatal: isFatal, errMsg: msg });
          return;
        }
        finish({ ok: true, fatal: false, errMsg: null });
      });
    } catch (err) {
      clearTimeout(writeTimeout);
      const msg = err?.message || String(err);
      finish({ ok: false, fatal: true, errMsg: msg });
    }
  });
}

async function pumpArduinoNativeWriteQueue() {
  if (arduinoNativeState.isWritePumpActive) return;
  arduinoNativeState.isWritePumpActive = true;

  try {
    while (
      arduinoNativeState.status === 'CONNECTED' &&
      arduinoNativeState.portInstance &&
      arduinoNativeState.portInstance.isOpen &&
      (arduinoNativeState.pendingRelayFrame !== null || arduinoNativeState.pendingControlWrites.length > 0)
    ) {
      const sp = arduinoNativeState.portInstance;

      if (arduinoNativeState.pendingRelayFrame !== null) {
        const relayEntry = arduinoNativeState.pendingRelayFrame;
        arduinoNativeState.pendingRelayFrame = null;
        const res = await writeRawToArduinoPort(sp, relayEntry.text);
        relayEntry.resolvers.forEach((fn) => {
          try { fn(res.ok); } catch {}
        });

        if (res.ok) {
          arduinoNativeState.consecutiveWriteErrors = 0;
        } else {
          arduinoNativeState.consecutiveWriteErrors += 1;
          console.error('[Arduino Native] Relay write error:', res.errMsg);
          if (res.fatal || arduinoNativeState.consecutiveWriteErrors >= 3) {
            handleArduinoNativeUnexpectedDrop(`Gagal kirim data (${res.errMsg})`);
            break;
          }
        }
        continue;
      }

      const ctrl = arduinoNativeState.pendingControlWrites.shift();
      if (ctrl) {
        const res = await writeRawToArduinoPort(sp, ctrl.text);
        try { ctrl.resolve(res.ok); } catch {}

        if (res.ok) {
          arduinoNativeState.consecutiveWriteErrors = 0;
        } else {
          arduinoNativeState.consecutiveWriteErrors += 1;
          console.error('[Arduino Native] Control write error:', res.errMsg);
          if (res.fatal || arduinoNativeState.consecutiveWriteErrors >= 3) {
            handleArduinoNativeUnexpectedDrop(`Gagal kirim keepalive (${res.errMsg})`);
            break;
          }
        }
      }
    }
  } finally {
    arduinoNativeState.isWritePumpActive = false;
    if (
      arduinoNativeState.status === 'CONNECTED' &&
      arduinoNativeState.portInstance &&
      arduinoNativeState.portInstance.isOpen &&
      (arduinoNativeState.pendingRelayFrame !== null || arduinoNativeState.pendingControlWrites.length > 0)
    ) {
      setImmediate(() => {
        void pumpArduinoNativeWriteQueue();
      });
    }
  }
}

async function disconnectArduinoNative() {
  arduinoNativeState.manualDisconnect = true;
  arduinoNativeState.connectInProgress = false;
  clearArduinoReconnectTimer();
  await closeArduinoPortOnly();
  arduinoNativeState.status = 'DISCONNECTED';
  arduinoNativeState.error = null;
  broadcastArduinoStatus();
  broadcastArduinoLog(`Port ${arduinoNativeState.portName} diputus atas permintaan operator.`, 'warning');
  return getArduinoNativeSnapshot();
}

async function connectArduinoNative(portNameInput, baudRateInput, isAutoRetry = false, forceReconnect = false) {
  if (!SerialPortClass) {
    return {
      nativeSupported: false,
      ok: false,
      status: 'ERROR',
      portName: portNameInput || 'COM50',
      baudRate: Number(baudRateInput) || 115200,
      error: serialPortLoadError || 'Modul serialport native tidak tersedia.'
    };
  }

  const targetPort = String(portNameInput || arduinoNativeState.portName || 'COM50').trim() || 'COM50';
  const targetBaud = parseInt(String(baudRateInput || arduinoNativeState.baudRate || 115200), 10) || 115200;

  if (targetPort.toUpperCase() === 'DISCONNECTED') {
    await disconnectArduinoNative();
    return { ...getArduinoNativeSnapshot(), ok: false };
  }

  // Jika sedang dalam proses membuka port yang sama dan bukan forceReconnect, hindari bentrok open ganda
  if (
    arduinoNativeState.connectInProgress &&
    !forceReconnect &&
    arduinoNativeState.portName.toUpperCase() === targetPort.toUpperCase()
  ) {
    broadcastArduinoStatus();
    return { ...getArduinoNativeSnapshot(), ok: arduinoNativeState.status === 'CONNECTED' };
  }

  // Jika sudah tersambung sehat pada port & baud yang sama (dan bukan forceReconnect),
  // jangan reset Arduino — tapi SELALU broadcast status agar UI Renderer tetap 100% sinkron!
  if (
    !forceReconnect &&
    arduinoNativeState.status === 'CONNECTED' &&
    arduinoNativeState.portInstance &&
    arduinoNativeState.portInstance.isOpen &&
    arduinoNativeState.portName.toUpperCase() === targetPort.toUpperCase() &&
    arduinoNativeState.baudRate === targetBaud
  ) {
    broadcastArduinoStatus();
    return { ...getArduinoNativeSnapshot(), ok: true };
  }

  arduinoNativeState.connectInProgress = true;
  arduinoNativeState.manualDisconnect = false;
  arduinoNativeState.portName = targetPort;
  arduinoNativeState.baudRate = targetBaud;
  preferredSerialPortName = targetPort;
  clearArduinoReconnectTimer();

  await closeArduinoPortOnly();

  arduinoNativeState.status = isAutoRetry ? 'RECONNECTING' : 'CONNECTING';
  arduinoNativeState.error = null;
  broadcastArduinoStatus();
  broadcastArduinoLog(
    isAutoRetry
      ? `Mencoba menyambung ulang ke Arduino pada ${targetPort} (${targetBaud} bps)...`
      : `Membuka koneksi langsung ke Arduino pada ${targetPort} (${targetBaud} bps)...`,
    'info'
  );

  return new Promise((resolve) => {
    try {
      const sp = new SerialPortClass({
        path: targetPort,
        baudRate: targetBaud,
        dataBits: 8,
        parity: 'none',
        stopBits: 1,
        rtscts: false,
        xon: false,
        xoff: false,
        xany: false,
        hupcl: false,
        autoOpen: false
      });

      arduinoNativeState.portInstance = sp;
      arduinoNativeState.buffer = '';

      sp.on('data', (chunk) => {
        if (arduinoNativeState.portInstance !== sp) return;
        const now = Date.now();
        arduinoNativeState.lastRxAt = now;
        if (now - arduinoNativeState.connectedAt <= 12000) {
          arduinoNativeState.rxPacketsInBootWindow += 1;
          if (arduinoNativeState.rxPacketsInBootWindow >= 3) {
            arduinoNativeState.periodicRxDetected = true;
          }
        }
        const text = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk || '');
        arduinoNativeState.buffer += text;
        if (arduinoNativeState.buffer.length > 4096) {
          arduinoNativeState.buffer = arduinoNativeState.buffer.slice(-1024);
        }
        const lines = arduinoNativeState.buffer.split(/\r?\n/);
        arduinoNativeState.buffer = lines.pop() || '';
        for (const rawLine of lines) {
          const cleaned = rawLine.trim();
          if (cleaned.length > 0) {
            broadcastToAllWindows('arduino:rx-line', cleaned);
          }
        }
      });

      sp.on('error', (err) => {
        if (arduinoNativeState.portInstance !== sp) return;
        const msg = err?.message || String(err);
        if (!arduinoNativeState.manualDisconnect) {
          handleArduinoNativeUnexpectedDrop(msg, 1500);
        }
      });

      sp.on('close', () => {
        if (arduinoNativeState.portInstance !== sp) return;
        stopArduinoNativeHeartbeat();
        clearArduinoPendingWrites();
        arduinoNativeState.portInstance = null;
        if (!arduinoNativeState.manualDisconnect) {
          arduinoNativeState.status = 'RECONNECTING';
          broadcastArduinoStatus();
          broadcastArduinoLog(`Koneksi ${targetPort} terputus. Reconnect otomatis dalam 1.5 detik...`, 'warning');
          scheduleArduinoReconnect(1500);
        } else {
          arduinoNativeState.status = 'DISCONNECTED';
          broadcastArduinoStatus();
        }
      });

      sp.open((openErr) => {
        arduinoNativeState.connectInProgress = false;

        if (arduinoNativeState.portInstance !== sp) {
          try {
            if (sp.isOpen) sp.close();
          } catch {}
          resolve({ ...getArduinoNativeSnapshot(), ok: false });
          return;
        }

        if (openErr) {
          const msg = openErr.message || String(openErr);
          arduinoNativeState.portInstance = null;
          arduinoNativeState.error = msg;
          if (!arduinoNativeState.manualDisconnect) {
            arduinoNativeState.status = 'RECONNECTING';
            broadcastArduinoStatus();
            broadcastArduinoLog(`${targetPort} belum tersedia (${msg}). Mencoba ulang otomatis setiap 2 detik...`, 'warning');
            scheduleArduinoReconnect(2000);
          } else {
            arduinoNativeState.status = 'DISCONNECTED';
            broadcastArduinoStatus();
          }
          resolve({ ...getArduinoNativeSnapshot(), ok: false });
          return;
        }

        // Stabilkan sinyal kontrol DTR/RTS pada adapter USB-Serial CH340/Mega2560
        try {
          if (typeof sp.set === 'function') {
            sp.set({ dtr: true, rts: false }, () => {});
          }
        } catch {}

        const now = Date.now();
        arduinoNativeState.status = 'CONNECTED';
        arduinoNativeState.error = null;
        arduinoNativeState.connectedAt = now;
        arduinoNativeState.lastRxAt = now;
        arduinoNativeState.rxPacketsInBootWindow = 0;
        arduinoNativeState.periodicRxDetected = false;
        arduinoNativeState.consecutiveWriteErrors = 0;

        startArduinoNativeHeartbeat();
        broadcastArduinoStatus();
        broadcastArduinoLog(`USB SERIAL TERHUBUNG LANGSUNG KE ARDUINO (${targetPort} @ ${targetBaud} bps)!`, 'success');
        resolve({ ...getArduinoNativeSnapshot(), ok: true });
      });
    } catch (err) {
      arduinoNativeState.connectInProgress = false;
      const msg = err?.message || String(err);
      arduinoNativeState.portInstance = null;
      arduinoNativeState.error = msg;
      arduinoNativeState.status = arduinoNativeState.manualDisconnect ? 'DISCONNECTED' : 'RECONNECTING';
      broadcastArduinoStatus();
      broadcastArduinoLog(`Gagal inisialisasi ${targetPort}: ${msg}`, 'error');
      if (!arduinoNativeState.manualDisconnect) {
        scheduleArduinoReconnect(2000);
      }
      resolve({ ...getArduinoNativeSnapshot(), ok: false });
    }
  });
}

function writeArduinoNative(text) {
  return new Promise((resolve) => {
    const sp = arduinoNativeState.portInstance;
    if (!sp || !sp.isOpen || arduinoNativeState.status !== 'CONNECTED') {
      resolve(false);
      return;
    }

    const payload = String(text);

    // Coalesce frame RELAY terbaru agar selalu menjadi prioritas utama dan tidak pernah antre lama
    if (payload.startsWith('RELAY:')) {
      if (arduinoNativeState.pendingRelayFrame) {
        arduinoNativeState.pendingRelayFrame.text = payload;
        arduinoNativeState.pendingRelayFrame.resolvers.push(resolve);
      } else {
        arduinoNativeState.pendingRelayFrame = { text: payload, resolvers: [resolve] };
      }
      void pumpArduinoNativeWriteQueue();
      return;
    }

    // Hindari penumpukan PING_HB ganda di antrean
    if (payload === 'PING_HB\n' && arduinoNativeState.pendingControlWrites.some((w) => w.text === 'PING_HB\n')) {
      resolve(true);
      return;
    }

    arduinoNativeState.pendingControlWrites.push({ text: payload, resolve });
    void pumpArduinoNativeWriteQueue();
  });
}

async function closeAllNativeSerialPortsForExit() {
  arduinoNativeState.manualDisconnect = true;
  arduinoNativeState.connectInProgress = false;
  clearArduinoReconnectTimer();
  await closeArduinoPortOnly();
  for (const ch of SCALE_CHANNELS) {
    scaleConnections[ch].manualDisconnect = true;
    await closeScalePortOnly(scaleConnections[ch]);
  }
}

function setupArduinoNativeIpcHandlers() {
  ipcMain.handle('arduino:is-native-supported', () => ({
    supported: Boolean(SerialPortClass),
    error: serialPortLoadError
  }));

  ipcMain.handle('arduino:connect', async (_event, payload) => {
    const { portName, baudRate, forceReconnect } = payload || {};
    return connectArduinoNative(portName || 'COM50', baudRate || 115200, false, Boolean(forceReconnect));
  });

  ipcMain.handle('arduino:disconnect', async () => {
    return disconnectArduinoNative();
  });

  ipcMain.handle('arduino:write', async (_event, text) => {
    return writeArduinoNative(text);
  });

  ipcMain.handle('arduino:get-status', () => {
    return getArduinoNativeSnapshot();
  });
}

// ============================================================================
// 6. FIREBASE FIRESTORE CLOUD MONITORING SYNC ENGINE (DESKTOP HMI -> ANDROID)
//    Menulis langsung ke Firestore Named Database menggunakan Google OAuth2
//    Service Account JWT (Node built-in crypto + https, tanpa dependency berat)
// ============================================================================
const DEFAULT_CLOUD_PROJECT_ID = 'farika-batching-plant-3adc0';
const DEFAULT_CLOUD_DATABASE_ID = '(default)';
const GOOGLE_OAUTH_TOKEN_HOST = 'oauth2.googleapis.com';
const GOOGLE_OAUTH_TOKEN_PATH = '/token';
const FIRESTORE_API_HOST = 'firestore.googleapis.com';
const CLOUD_SYNC_CONFIG_FILENAME = 'cloud-sync-config.json';
const DROP_IN_SERVICE_ACCOUNT_FILENAME = 'firebase-service-account.json';

let cloudSyncState = {
  enabled: true,
  projectId: process.env.FIREBASE_PROJECT_ID || DEFAULT_CLOUD_PROJECT_ID,
  databaseId: process.env.FIREBASE_DATABASE_ID || DEFAULT_CLOUD_DATABASE_ID,
  source: 'none', // 'userData' | 'env' | 'file' | 'none'
  credentials: null, // { client_email, private_key, project_id }
  tokenCache: { accessToken: null, expiresAt: 0 },
  lastSyncAt: null,
  lastSyncOk: null,
  lastError: null,
  lastDocId: null,
  lastSummary: null,
  inFlight: false
};

function isValidFirebaseProjectId(val) {
  return typeof val === 'string' && /^[a-zA-Z0-9-]{4,80}$/.test(val.trim());
}

function isValidFirestoreDatabaseId(val) {
  return typeof val === 'string' && /^(\(default\)|[a-zA-Z0-9-]{3,100})$/.test(val.trim());
}

function sanitizeFirestoreDocSegment(raw, fallback) {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '')
    .slice(0, 48);
  return cleaned || fallback;
}

function parseAndValidateServiceAccount(rawInput) {
  let obj = rawInput;
  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      throw new Error('JSON Service Account kosong.');
    }
    try {
      obj = JSON.parse(trimmed);
    } catch {
      // Coba decode base64 jika datang dari environment variable ter-encode
      try {
        const decoded = Buffer.from(trimmed, 'base64').toString('utf8');
        obj = JSON.parse(decoded);
      } catch {
        throw new Error('Format JSON Service Account tidak valid. Pastikan seluruh isi file .json disalin dengan benar.');
      }
    }
  }
  if (!obj || typeof obj !== 'object') {
    throw new Error('Objek Service Account tidak valid.');
  }
  if (obj.type !== 'service_account') {
    throw new Error('Field "type" harus bernilai "service_account".');
  }
  const clientEmail = typeof obj.client_email === 'string' ? obj.client_email.trim() : '';
  const privateKeyRaw = typeof obj.private_key === 'string' ? obj.private_key : '';
  const privateKey = privateKeyRaw.replace(/\\n/g, '\n').trim();
  const projectId = typeof obj.project_id === 'string' ? obj.project_id.trim() : '';

  if (!clientEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clientEmail)) {
    throw new Error('Field "client_email" tidak valid pada Service Account JSON.');
  }
  if (!privateKey.includes('-----BEGIN') || !privateKey.includes('PRIVATE KEY-----')) {
    throw new Error('Field "private_key" tidak valid pada Service Account JSON.');
  }
  if (projectId && !isValidFirebaseProjectId(projectId)) {
    throw new Error('Field "project_id" tidak valid pada Service Account JSON.');
  }

  return {
    client_email: clientEmail,
    private_key: privateKey,
    project_id: projectId || DEFAULT_CLOUD_PROJECT_ID
  };
}

function getCloudSyncConfigPath() {
  return path.join(app.getPath('userData'), CLOUD_SYNC_CONFIG_FILENAME);
}

function encryptSecretString(plainText) {
  try {
    if (safeStorage && typeof safeStorage.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable()) {
      return {
        encrypted: true,
        value: safeStorage.encryptString(plainText).toString('base64')
      };
    }
  } catch (err) {
    console.warn('[CloudSync] safeStorage encrypt fallback:', err?.message || err);
  }
  return {
    encrypted: false,
    value: Buffer.from(plainText, 'utf8').toString('base64')
  };
}

function decryptSecretString(payload) {
  if (!payload || typeof payload.value !== 'string') return '';
  const buf = Buffer.from(payload.value, 'base64');
  if (payload.encrypted) {
    if (!safeStorage || typeof safeStorage.decryptString !== 'function') {
      throw new Error('safeStorage decrypt tidak tersedia di sistem ini.');
    }
    return safeStorage.decryptString(buf);
  }
  return buf.toString('utf8');
}

function getCloudSyncPublicStatus() {
  return {
    supported: true,
    configured: Boolean(cloudSyncState.credentials && cloudSyncState.credentials.private_key),
    enabled: Boolean(cloudSyncState.enabled),
    source: cloudSyncState.source,
    projectId: cloudSyncState.projectId,
    databaseId: cloudSyncState.databaseId,
    clientEmail: cloudSyncState.credentials?.client_email || '',
    lastSyncAt: cloudSyncState.lastSyncAt,
    lastSyncOk: cloudSyncState.lastSyncOk,
    lastError: cloudSyncState.lastError,
    lastDocId: cloudSyncState.lastDocId,
    lastSummary: cloudSyncState.lastSummary
  };
}

function broadcastCloudSyncStatus() {
  broadcastToAllWindows('cloudSync:status-updated', getCloudSyncPublicStatus());
}

function loadCloudSyncConfigFromDiskOrEnv() {
  cloudSyncState.tokenCache = { accessToken: null, expiresAt: 0 };

  // 1. Cek konfigurasi tersimpan di app.getPath('userData')
  try {
    const cfgPath = getCloudSyncConfigPath();
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      if (typeof parsed.enabled === 'boolean') cloudSyncState.enabled = parsed.enabled;
      if (isValidFirebaseProjectId(parsed.projectId)) cloudSyncState.projectId = parsed.projectId.trim();
      if (isValidFirestoreDatabaseId(parsed.databaseId)) cloudSyncState.databaseId = parsed.databaseId.trim();

      if (parsed.clientEmail && parsed.privateKeyPayload) {
        const decryptedKey = decryptSecretString(parsed.privateKeyPayload);
        cloudSyncState.credentials = parseAndValidateServiceAccount({
          type: 'service_account',
          client_email: parsed.clientEmail,
          private_key: decryptedKey,
          project_id: cloudSyncState.projectId
        });
        cloudSyncState.source = 'userData';
        cloudSyncState.lastError = null;
        return;
      }
    }
  } catch (err) {
    console.warn('[CloudSync] Gagal membaca konfigurasi userData:', err?.message || err);
  }

  // 2. Cek environment variable FIREBASE_SERVICE_ACCOUNT_JSON atau FIREBASE_SERVICE_ACCOUNT_PATH
  try {
    if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON && process.env.FIREBASE_SERVICE_ACCOUNT_JSON.trim()) {
      const creds = parseAndValidateServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
      cloudSyncState.credentials = creds;
      if (!process.env.FIREBASE_PROJECT_ID && creds.project_id) {
        cloudSyncState.projectId = creds.project_id;
      }
      cloudSyncState.source = 'env';
      cloudSyncState.lastError = null;
      return;
    }
    if (process.env.FIREBASE_SERVICE_ACCOUNT_PATH && fs.existsSync(process.env.FIREBASE_SERVICE_ACCOUNT_PATH)) {
      const raw = fs.readFileSync(process.env.FIREBASE_SERVICE_ACCOUNT_PATH, 'utf8');
      const creds = parseAndValidateServiceAccount(raw);
      cloudSyncState.credentials = creds;
      if (!process.env.FIREBASE_PROJECT_ID && creds.project_id) {
        cloudSyncState.projectId = creds.project_id;
      }
      cloudSyncState.source = 'env';
      cloudSyncState.lastError = null;
      return;
    }
  } catch (err) {
    console.warn('[CloudSync] Gagal membaca kredensial dari env:', err?.message || err);
  }

  // 3. Auto-detect file drop-in `firebase-service-account.json` di userData atau samping executable (untuk deployment 10 cabang)
  const candidateFiles = [
    path.join(app.getPath('userData'), DROP_IN_SERVICE_ACCOUNT_FILENAME)
  ];
  if (app.isPackaged) {
    candidateFiles.push(path.join(path.dirname(process.execPath), DROP_IN_SERVICE_ACCOUNT_FILENAME));
  }
  for (const filePath of candidateFiles) {
    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf8');
        const creds = parseAndValidateServiceAccount(raw);
        cloudSyncState.credentials = creds;
        if (creds.project_id && isValidFirebaseProjectId(creds.project_id)) {
          cloudSyncState.projectId = creds.project_id;
        }
        cloudSyncState.source = 'file';
        cloudSyncState.lastError = null;
        return;
      }
    } catch (err) {
      console.warn('[CloudSync] File drop-in tidak valid:', err?.message || err);
    }
  }

  cloudSyncState.credentials = null;
  cloudSyncState.source = 'none';
}

function persistCloudSyncConfigToDisk() {
  const cfgPath = getCloudSyncConfigPath();
  const payload = {
    enabled: Boolean(cloudSyncState.enabled),
    projectId: cloudSyncState.projectId,
    databaseId: cloudSyncState.databaseId,
    clientEmail: cloudSyncState.credentials?.client_email || '',
    privateKeyPayload: cloudSyncState.credentials?.private_key
      ? encryptSecretString(cloudSyncState.credentials.private_key)
      : null,
    updatedAt: Date.now()
  };
  fs.writeFileSync(cfgPath, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 });
}

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function httpsJsonRequest({ hostname, path: reqPath, method, headers, body, timeoutMs = 12000 }) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname,
        port: 443,
        path: reqPath,
        method,
        headers: headers || {},
        timeout: timeoutMs
      },
      (res) => {
        let chunks = '';
        res.on('data', (d) => { chunks += d; });
        res.on('end', () => {
          let parsed = null;
          try {
            parsed = chunks ? JSON.parse(chunks) : null;
          } catch {
            parsed = { raw: chunks };
          }
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve({ statusCode: res.statusCode, data: parsed });
          } else {
            const errDetail =
              parsed?.error?.message ||
              parsed?.error_description ||
              parsed?.error ||
              `HTTP ${res.statusCode}`;
            reject(new Error(`HTTP ${res.statusCode}: ${errDetail}`));
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('Koneksi ke Google Firebase timeout (periksa jaringan internet PC).'));
    });
    req.on('error', (err) => {
      reject(new Error(`Gagal terhubung ke server Cloud: ${err?.message || String(err)}`));
    });

    if (body) {
      req.write(body);
    }
    req.end();
  });
}

async function getGoogleOAuthAccessToken() {
  if (!cloudSyncState.credentials) {
    throw new Error('Kunci Service Account Firebase belum terpasang.');
  }
  const now = Date.now();
  if (cloudSyncState.tokenCache.accessToken && now < cloudSyncState.tokenCache.expiresAt - 300000) {
    return cloudSyncState.tokenCache.accessToken;
  }

  const iat = Math.floor(now / 1000);
  const exp = iat + 3600;
  const jwtHeader = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const jwtClaim = base64UrlEncode(
    JSON.stringify({
      iss: cloudSyncState.credentials.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: `https://${GOOGLE_OAUTH_TOKEN_HOST}${GOOGLE_OAUTH_TOKEN_PATH}`,
      iat,
      exp
    })
  );

  const unsignedJwt = `${jwtHeader}.${jwtClaim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsignedJwt);
  signer.end();
  const signature = base64UrlEncode(signer.sign(cloudSyncState.credentials.private_key));
  const assertion = `${unsignedJwt}.${signature}`;

  const formBody = `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${encodeURIComponent(assertion)}`;

  const { data } = await httpsJsonRequest({
    hostname: GOOGLE_OAUTH_TOKEN_HOST,
    path: GOOGLE_OAUTH_TOKEN_PATH,
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Content-Length': Buffer.byteLength(formBody)
    },
    body: formBody
  });

  if (!data || !data.access_token) {
    throw new Error('Gagal mendapatkan token autentikasi Google OAuth2.');
  }

  const expiresInSec = Number(data.expires_in) || 3600;
  cloudSyncState.tokenCache = {
    accessToken: data.access_token,
    expiresAt: now + expiresInSec * 1000
  };
  return data.access_token;
}

async function patchFirestoreDocument(collectionName, documentId, fieldsObject, accessToken) {
  const safeProject = encodeURIComponent(cloudSyncState.projectId);
  const safeDatabase = encodeURIComponent(cloudSyncState.databaseId);
  const safeCollection = encodeURIComponent(collectionName);
  const safeDocId = encodeURIComponent(documentId);

  const reqPath = `/v1/projects/${safeProject}/databases/${safeDatabase}/documents/${safeCollection}/${safeDocId}`;
  const body = JSON.stringify({ fields: fieldsObject });

  return httpsJsonRequest({
    hostname: FIRESTORE_API_HOST,
    path: reqPath,
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(body)
    },
    body
  });
}

async function pushPlantSnapshotToFirestore(snapshot) {
  if (!cloudSyncState.credentials) {
    return {
      ok: false,
      skipped: true,
      error: 'Kunci Service Account Firebase belum terpasang.',
      status: getCloudSyncPublicStatus()
    };
  }
  if (!cloudSyncState.enabled) {
    return {
      ok: false,
      skipped: true,
      error: 'Sinkronisasi otomatis sedang dinonaktifkan.',
      status: getCloudSyncPublicStatus()
    };
  }
  if (cloudSyncState.inFlight) {
    return {
      ok: false,
      skipped: true,
      error: 'Sinkronisasi sebelumnya masih berjalan.',
      status: getCloudSyncPublicStatus()
    };
  }

  const branchName = String(snapshot?.branchName || 'PEKANBARU').trim().toUpperCase() || 'PEKANBARU';
  const bpCodeFull = String(snapshot?.bpCodeFull || 'PKU-BP#1').trim().toUpperCase() || 'PKU-BP#1';
  const bpLabel = bpCodeFull.length <= 4 ? bpCodeFull : bpCodeFull.slice(-4);
  const bpFullName = String(snapshot?.bpFullName || 'BATCHING PLANT').trim().toUpperCase() || 'BATCHING PLANT';
  const productionDate = /^\d{4}-\d{2}-\d{2}$/.test(String(snapshot?.productionDate || ''))
    ? String(snapshot.productionDate)
    : new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const todayVolumeM3 = Math.max(0, Math.round((Number(snapshot?.todayVolumeM3) || 0) * 100) / 100);
  const todayBatchCount = Math.max(0, Math.floor(Number(snapshot?.todayBatchCount) || 0));
  const currentConcreteGrade = String(snapshot?.currentConcreteGrade || '').trim().slice(0, 60);
  const activeOperatorName = String(snapshot?.activeOperatorName || snapshot?.operatorName || '').trim().slice(0, 60);
  const statusStr = snapshot?.status === 'ACTIVE' ? 'ACTIVE' : 'IDLE';
  const rawMixingVol = Number(snapshot?.currentMixingVolumeM3);
  const currentMixingVolumeM3 =
    statusStr === 'ACTIVE' && Number.isFinite(rawMixingVol) && rawMixingVol > 0
      ? Math.round(rawMixingVol * 100) / 100
      : 0;
  const lastUpdatedMillis = Date.now();

  const branchSeg = sanitizeFirestoreDocSegment(branchName, 'CABANG');
  const codeSeg = sanitizeFirestoreDocSegment(bpCodeFull, 'BP1');
  const docId = `${branchSeg}__${codeSeg}`;
  const historyDocId = `${productionDate}__${docId}`;

  cloudSyncState.inFlight = true;
  try {
    const accessToken = await getGoogleOAuthAccessToken();

    const dailyReportJsonStr =
      typeof snapshot?.dailyReportJson === 'string' && snapshot.dailyReportJson.trim()
        ? snapshot.dailyReportJson.trim().slice(0, 28000)
        : '';

    const liveMirrorJsonStr =
      typeof snapshot?.liveMirrorJson === 'string' && snapshot.liveMirrorJson.trim()
        ? snapshot.liveMirrorJson.trim().slice(0, 14000)
        : '';
    const remoteControlEnabled = Boolean(snapshot?.remoteControlEnabled);
    const remoteLockOperator = String(snapshot?.remoteLockOperator || '').trim().slice(0, 60);

    const liveFields = {
      branchName: { stringValue: branchName },
      bpCodeFull: { stringValue: bpCodeFull },
      bpLabel: { stringValue: bpLabel },
      bpFullName: { stringValue: bpFullName },
      productionDate: { stringValue: productionDate },
      todayVolumeM3: { doubleValue: todayVolumeM3 },
      currentMixingVolumeM3: { doubleValue: currentMixingVolumeM3 },
      todayBatchCount: { integerValue: String(todayBatchCount) },
      currentConcreteGrade: { stringValue: currentConcreteGrade },
      activeOperatorName: { stringValue: activeOperatorName },
      operatorName: { stringValue: activeOperatorName },
      status: { stringValue: statusStr },
      lastUpdatedMillis: { integerValue: String(lastUpdatedMillis) },
      remoteControlEnabled: { booleanValue: remoteControlEnabled },
      remoteLockOperator: { stringValue: remoteLockOperator },
      ...(dailyReportJsonStr ? { dailyReportJson: { stringValue: dailyReportJsonStr } } : {}),
      ...(liveMirrorJsonStr ? { liveMirrorJson: { stringValue: liveMirrorJsonStr } } : {})
    };

    const historyFields = {
      productionDate: { stringValue: productionDate },
      branchName: { stringValue: branchName },
      bpCodeFull: { stringValue: bpCodeFull },
      bpLabel: { stringValue: bpLabel },
      totalVolumeM3: { doubleValue: todayVolumeM3 },
      totalBatchCount: { integerValue: String(todayBatchCount) },
      lastUpdatedMillis: { integerValue: String(lastUpdatedMillis) },
      ...(dailyReportJsonStr ? { dailyReportJson: { stringValue: dailyReportJsonStr } } : {})
    };

    await Promise.all([
      patchFirestoreDocument('plant_live_status', docId, liveFields, accessToken),
      patchFirestoreDocument('plant_daily_history', historyDocId, historyFields, accessToken)
    ]);

    cloudSyncState.lastSyncAt = lastUpdatedMillis;
    cloudSyncState.lastSyncOk = true;
    cloudSyncState.lastError = null;
    cloudSyncState.lastDocId = docId;
    cloudSyncState.lastSummary = {
      branchName,
      bpLabel,
      productionDate,
      todayVolumeM3,
      currentMixingVolumeM3,
      todayBatchCount,
      activeOperatorName,
      status: statusStr
    };

    broadcastCloudSyncStatus();
    return {
      ok: true,
      docId,
      historyDocId,
      status: getCloudSyncPublicStatus()
    };
  } catch (err) {
    const errMsg = err?.message || String(err);
    cloudSyncState.lastSyncOk = false;
    cloudSyncState.lastError = errMsg;
    if (/401|403|invalid_grant/i.test(errMsg)) {
      cloudSyncState.tokenCache = { accessToken: null, expiresAt: 0 };
    }
    broadcastCloudSyncStatus();
    return {
      ok: false,
      error: errMsg,
      status: getCloudSyncPublicStatus()
    };
  } finally {
    cloudSyncState.inFlight = false;
  }
}

function setupCloudSyncIpcHandlers() {
  loadCloudSyncConfigFromDiskOrEnv();

  ipcMain.handle('cloudSync:get-status', () => {
    return getCloudSyncPublicStatus();
  });

  ipcMain.handle('cloudSync:save-config', (_event, payload) => {
    try {
      const body = payload && typeof payload === 'object' ? payload : {};
      if (typeof body.enabled === 'boolean') {
        cloudSyncState.enabled = body.enabled;
      }
      if (typeof body.projectId === 'string' && body.projectId.trim()) {
        if (!isValidFirebaseProjectId(body.projectId.trim())) {
          return { ok: false, error: 'Project ID Firebase tidak valid.' };
        }
        cloudSyncState.projectId = body.projectId.trim();
      }
      if (typeof body.databaseId === 'string' && body.databaseId.trim()) {
        if (!isValidFirestoreDatabaseId(body.databaseId.trim())) {
          return { ok: false, error: 'Database ID Firestore tidak valid.' };
        }
        cloudSyncState.databaseId = body.databaseId.trim();
      }
      if (typeof body.serviceAccountJson === 'string' && body.serviceAccountJson.trim()) {
        const creds = parseAndValidateServiceAccount(body.serviceAccountJson);
        cloudSyncState.credentials = creds;
        if (!body.projectId && creds.project_id) {
          cloudSyncState.projectId = creds.project_id;
        }
        cloudSyncState.source = 'userData';
        cloudSyncState.tokenCache = { accessToken: null, expiresAt: 0 };
        cloudSyncState.lastError = null;
      }

      persistCloudSyncConfigToDisk();
      broadcastCloudSyncStatus();
      return { ok: true, status: getCloudSyncPublicStatus() };
    } catch (err) {
      return {
        ok: false,
        error: err?.message || String(err),
        status: getCloudSyncPublicStatus()
      };
    }
  });

  ipcMain.handle('cloudSync:clear-credentials', () => {
    try {
      cloudSyncState.credentials = null;
      cloudSyncState.source = 'none';
      cloudSyncState.tokenCache = { accessToken: null, expiresAt: 0 };
      cloudSyncState.lastSyncOk = null;
      cloudSyncState.lastError = null;
      persistCloudSyncConfigToDisk();
      broadcastCloudSyncStatus();
      return { ok: true, status: getCloudSyncPublicStatus() };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('cloudSync:push-snapshot', async (_event, snapshot) => {
    return pushPlantSnapshotToFirestore(snapshot);
  });

  ipcMain.handle('cloudSync:fetch-branch-daily-reports', async (_event, payload) => {
    if (!cloudSyncState.credentials) {
      return { ok: false, items: [], error: 'Kunci Service Account Firebase belum terpasang.' };
    }
    try {
      const targetBranch = String(payload?.branchName || '').trim().toUpperCase();
      const targetDate = String(payload?.productionDate || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
        return { ok: false, items: [], error: 'Format tanggal tidak valid (YYYY-MM-DD).' };
      }

      const accessToken = await getGoogleOAuthAccessToken();
      const safeProject = encodeURIComponent(cloudSyncState.projectId);
      const safeDatabase = encodeURIComponent(cloudSyncState.databaseId);
      const reqPath = `/v1/projects/${safeProject}/databases/${safeDatabase}/documents:runQuery`;
      const queryBody = JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'plant_daily_history' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'productionDate' },
              op: 'EQUAL',
              value: { stringValue: targetDate }
            }
          }
        }
      });

      const { data } = await httpsJsonRequest({
        hostname: FIRESTORE_API_HOST,
        path: reqPath,
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(queryBody)
        },
        body: queryBody
      });

      const rows = Array.isArray(data) ? data : [];
      const items = [];
      for (const row of rows) {
        const doc = row?.document;
        if (!doc || !doc.fields) continue;
        const f = doc.fields;
        const branch = String(f.branchName?.stringValue || '').trim().toUpperCase();
        if (targetBranch && branch !== targetBranch) continue;
        const docNameParts = String(doc.name || '').split('/');
        const docId = docNameParts[docNameParts.length - 1] || '';
        items.push({
          docId,
          branchName: branch,
          bpCodeFull: String(f.bpCodeFull?.stringValue || '').trim().toUpperCase(),
          bpLabel: String(f.bpLabel?.stringValue || '').trim().toUpperCase(),
          productionDate: String(f.productionDate?.stringValue || targetDate),
          totalVolumeM3: Number(f.totalVolumeM3?.doubleValue ?? f.totalVolumeM3?.integerValue ?? 0) || 0,
          totalBatchCount: Number(f.totalBatchCount?.integerValue ?? f.totalBatchCount?.doubleValue ?? 0) || 0,
          lastUpdatedMillis: Number(f.lastUpdatedMillis?.integerValue ?? 0) || 0,
          dailyReportJson: f.dailyReportJson?.stringValue || undefined
        });
      }

      items.sort((a, b) => a.bpLabel.localeCompare(b.bpLabel, 'id', { numeric: true }));
      return { ok: true, items };
    } catch (err) {
      return { ok: false, items: [], error: err?.message || String(err) };
    }
  });

  ipcMain.handle('cloudSync:fetch-all-live-plants', async () => {
    if (!cloudSyncState.credentials) {
      return { ok: false, items: [], error: 'Kunci Service Account Firebase belum terpasang.' };
    }
    try {
      const accessToken = await getGoogleOAuthAccessToken();
      const safeProject = encodeURIComponent(cloudSyncState.projectId);
      const safeDatabase = encodeURIComponent(cloudSyncState.databaseId);
      const reqPath = `/v1/projects/${safeProject}/databases/${safeDatabase}/documents/plant_live_status?pageSize=100`;

      const { data } = await httpsJsonRequest({
        hostname: FIRESTORE_API_HOST,
        path: reqPath,
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`
        }
      });

      const docs = Array.isArray(data?.documents) ? data.documents : [];
      const items = [];
      for (const doc of docs) {
        if (!doc || !doc.fields) continue;
        const f = doc.fields;
        const docNameParts = String(doc.name || '').split('/');
        const docId = docNameParts[docNameParts.length - 1] || '';
        const branchName = String(f.branchName?.stringValue || 'CABANG').trim().toUpperCase();
        const bpCodeFull = String(f.bpCodeFull?.stringValue || docId).trim().toUpperCase();
        const bpLabel = String(f.bpLabel?.stringValue || bpCodeFull.slice(-4)).trim().toUpperCase();
        const bpFullName = String(f.bpFullName?.stringValue || bpCodeFull).trim().toUpperCase();
        items.push({
          docId,
          branchName,
          bpCodeFull,
          bpLabel,
          bpFullName,
          productionDate: String(f.productionDate?.stringValue || ''),
          todayVolumeM3: Number(f.todayVolumeM3?.doubleValue ?? f.todayVolumeM3?.integerValue ?? 0) || 0,
          currentMixingVolumeM3: Number(f.currentMixingVolumeM3?.doubleValue ?? f.currentMixingVolumeM3?.integerValue ?? 0) || 0,
          todayBatchCount: Number(f.todayBatchCount?.integerValue ?? f.todayBatchCount?.doubleValue ?? 0) || 0,
          currentConcreteGrade: String(f.currentConcreteGrade?.stringValue || '').trim(),
          activeOperatorName: String(f.activeOperatorName?.stringValue || f.operatorName?.stringValue || '').trim(),
          operatorName: String(f.operatorName?.stringValue || f.activeOperatorName?.stringValue || '').trim(),
          status: String(f.status?.stringValue || 'IDLE').toUpperCase() === 'ACTIVE' ? 'ACTIVE' : 'IDLE',
          lastUpdatedMillis: Number(f.lastUpdatedMillis?.integerValue ?? 0) || 0,
          dailyReportJson: f.dailyReportJson?.stringValue || undefined,
          liveMirrorJson: f.liveMirrorJson?.stringValue || undefined,
          remoteControlEnabled: Boolean(f.remoteControlEnabled?.booleanValue),
          remoteLockOperator: String(f.remoteLockOperator?.stringValue || '').trim()
        });
      }

      items.sort((a, b) => {
        const cmpBranch = a.branchName.localeCompare(b.branchName, 'id', { numeric: true });
        if (cmpBranch !== 0) return cmpBranch;
        return a.bpLabel.localeCompare(b.bpLabel, 'id', { numeric: true });
      });
      return { ok: true, items };
    } catch (err) {
      const errMsg = err?.message || String(err);
      if (/401|403|invalid_grant/i.test(errMsg)) {
        cloudSyncState.tokenCache = { accessToken: null, expiresAt: 0 };
      }
      return { ok: false, items: [], error: errMsg };
    }
  });

  // ============================================================================
  // AUTO-REFILL SILO HMI DARI ANDROID "PETUGAS BONGKAR SEMEN"
  // ============================================================================
  function hmiNormalizeBranchSlug(raw) {
    const cleaned = String(raw || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    return (cleaned || 'DEFAULT').slice(0, 32);
  }

  function hmiNormalizeAlphaNum(raw) {
    return String(raw || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '');
  }

  function hmiReadFsString(field) {
    if (!field || typeof field !== 'object') return '';
    if (field.stringValue !== undefined) return String(field.stringValue).trim();
    if (field.integerValue !== undefined) return String(field.integerValue).trim();
    if (field.doubleValue !== undefined) return String(field.doubleValue).trim();
    return '';
  }

  function hmiReadFsNumber(field) {
    if (!field || typeof field !== 'object') return 0;
    if (field.doubleValue !== undefined) {
      const n = Number(field.doubleValue);
      return Number.isFinite(n) ? n : 0;
    }
    if (field.integerValue !== undefined) {
      const n = Number(field.integerValue);
      return Number.isFinite(n) ? n : 0;
    }
    if (field.stringValue !== undefined) {
      const raw = String(field.stringValue).trim().replace(/\s+/g, '');
      // Tangani format angka Indonesia "35.000" atau "35000,5" maupun standar "35000"
      const normalized = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(raw)
        ? raw.replace(/\./g, '').replace(',', '.')
        : raw.replace(',', '.');
      const n = Number(normalized);
      return Number.isFinite(n) ? n : 0;
    }
    return 0;
  }

  function hmiBranchMatches(docBranchSlug, docBranchName, myBranchName) {
    const myKey = hmiNormalizeAlphaNum(myBranchName);
    if (!myKey) return false;
    const docSlugKey = hmiNormalizeAlphaNum(docBranchSlug);
    const docNameKey = hmiNormalizeAlphaNum(docBranchName);
    const candidates = [docSlugKey, docNameKey].filter(Boolean);
    if (candidates.length === 0) return false;
    for (const c of candidates) {
      if (c === myKey) return true;
      if (c.length >= 4 && myKey.length >= 4 && (c.includes(myKey) || myKey.includes(c))) {
        return true;
      }
    }
    return false;
  }

  function hmiTargetBpMatches(rawTargetBp, myBpLabel, myBpCodeFull) {
    const targetKey = hmiNormalizeAlphaNum(rawTargetBp);
    if (!targetKey) return false;
    const labelKey = hmiNormalizeAlphaNum(myBpLabel);
    const codeKey = hmiNormalizeAlphaNum(myBpCodeFull);
    if (targetKey === labelKey || targetKey === codeKey) return true;
    if (codeKey && codeKey.endsWith(targetKey)) return true;
    if (labelKey && targetKey.endsWith(labelKey)) return true;
    // Cocokkan nomor BP (mis. "BAUNG BP#1" atau "BP 1" cocok dengan "BNG-BP#1", tapi bukan "BP#2")
    const targetBpNum = targetKey.match(/BP0*(\d+)$/)?.[1] || null;
    const myBpNum = (labelKey.match(/BP0*(\d+)$/) || codeKey.match(/BP0*(\d+)$/))?.[1] || null;
    if (targetBpNum && myBpNum && targetBpNum === myBpNum) return true;
    return false;
  }

  function hmiIsBpTargetType(rawTargetType) {
    const clean = String(rawTargetType || '').trim().toUpperCase();
    if (!clean) return false;
    if (clean.includes('BUFFER') || clean.includes('KAPSUL')) return false;
    return clean === 'BP' || clean.includes('BP') || clean.includes('BATCHING');
  }

  ipcMain.handle('cloudSync:fetch-completed-cement-unloads', async (_event, payload = {}) => {
    if (!cloudSyncState.enabled || !cloudSyncState.credentials) {
      return { ok: false, items: [], error: 'Cloud sync belum aktif.' };
    }
    try {
      const accessToken = await getGoogleOAuthAccessToken();
      const safeProject = encodeURIComponent(cloudSyncState.projectId);
      const safeDatabase = encodeURIComponent(cloudSyncState.databaseId);
      const reqPath = `/v1/projects/${safeProject}/databases/${safeDatabase}/documents:runQuery`;
      const myBranchName = String(payload.branchName || '').trim();
      const myBranchSlug = hmiNormalizeBranchSlug(myBranchName);
      const myBpLabel = String(payload.bpLabel || '').trim();
      const myBpCodeFull = String(payload.bpCodeFull || '').trim();

      // Query satu field (status == 'SELESAI') agar tidak pernah gagal karena composite index
      // maupun perbedaan penulisan branchSlug (mis. "BAUNG" vs "BAUNG_OKI")
      const queryBody = JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'cement_unload_tank_sessions' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'status' },
              op: 'EQUAL',
              value: { stringValue: 'SELESAI' },
            },
          },
          limit: 200,
        },
      });

      const { data } = await httpsJsonRequest({
        hostname: FIRESTORE_API_HOST,
        path: reqPath,
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(queryBody),
        },
        body: queryBody,
        timeoutMs: 12000,
      });

      const items = [];
      let totalDocs = 0;
      if (Array.isArray(data)) {
        for (const row of data) {
          const doc = row?.document;
          if (!doc || !doc.fields) continue;
          totalDocs += 1;
          const f = doc.fields;

          const docBranchSlug = hmiReadFsString(f.branchSlug).toUpperCase();
          const docBranchName = hmiReadFsString(f.branchName);
          if (!hmiBranchMatches(docBranchSlug, docBranchName, myBranchName)) continue;

          const targetType = hmiReadFsString(f.targetType).toUpperCase();
          if (!hmiIsBpTargetType(targetType)) continue;

          const rawTargetBp = hmiReadFsString(f.targetBp).toUpperCase();
          if (!hmiTargetBpMatches(rawTargetBp, myBpLabel, myBpCodeFull)) continue;

          const nameParts = String(doc.name || '').split('/');
          const docId = nameParts[nameParts.length - 1] || '';
          const id = hmiReadFsString(f.id) || docId;
          const volumeKg = hmiReadFsNumber(f.volumeKg);
          const tankNumber = Math.round(hmiReadFsNumber(f.tankNumber));
          if (!id || volumeKg <= 0 || tankNumber < 1 || tankNumber > 6) continue;

          items.push({
            docId,
            id,
            commandId: hmiReadFsString(f.commandId),
            branchSlug: docBranchSlug || myBranchSlug,
            branchName: docBranchName || myBranchName,
            tankNumber,
            status: 'SELESAI',
            volumeKg,
            targetType: 'BP',
            targetBp: rawTargetBp,
            targetNomor: hmiReadFsString(f.targetNomor),
            workerName: hmiReadFsString(f.workerName) || 'Petugas Bongkar',
            startedAtMillis: hmiReadFsNumber(f.startedAtMillis),
            finishedAtMillis: hmiReadFsNumber(f.finishedAtMillis),
            updatedAtMillis: hmiReadFsNumber(f.updatedAtMillis),
            hmiAppliedAtMillis: hmiReadFsNumber(f.hmiAppliedAtMillis),
          });
        }
      }
      return { ok: true, items, totalDocs };
    } catch (err) {
      const errMsg = err?.message || String(err);
      if (/401|403|invalid_grant/i.test(errMsg)) {
        cloudSyncState.tokenCache = { accessToken: null, expiresAt: 0 };
      }
      console.warn('[HMI Auto-Refill] fetch error:', errMsg);
      return { ok: false, items: [], error: errMsg };
    }
  });

  ipcMain.handle('cloudSync:mark-cement-unload-applied', async (_event, payload = {}) => {
    if (!cloudSyncState.enabled || !cloudSyncState.credentials) {
      return { ok: false, error: 'Cloud sync belum aktif.' };
    }
    try {
      const docId = String(payload.docId || '').trim();
      if (!docId) return { ok: false, error: 'docId kosong.' };
      const accessToken = await getGoogleOAuthAccessToken();
      const safeProject = encodeURIComponent(cloudSyncState.projectId);
      const safeDatabase = encodeURIComponent(cloudSyncState.databaseId);
      const safeDocId = encodeURIComponent(docId);
      const reqPath =
        `/v1/projects/${safeProject}/databases/${safeDatabase}/documents/cement_unload_tank_sessions/${safeDocId}` +
        `?updateMask.fieldPaths=hmiAppliedAtMillis&updateMask.fieldPaths=hmiAppliedByBp&updateMask.fieldPaths=hmiAppliedByOperator`;
      const bodyStr = JSON.stringify({
        fields: {
          hmiAppliedAtMillis: { integerValue: String(Number(payload.appliedAtMillis) || Date.now()) },
          hmiAppliedByBp: { stringValue: String(payload.appliedByBp || '').trim().slice(0, 60) },
          hmiAppliedByOperator: { stringValue: String(payload.appliedByOperator || '').trim().slice(0, 60) },
        },
      });
      await httpsJsonRequest({
        hostname: FIRESTORE_API_HOST,
        path: reqPath,
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(bodyStr),
        },
        body: bodyStr,
        timeoutMs: 12000,
      });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  // ============================================================================
  // CLOUD REMOTE COMMAND BRIDGE (FRP Command Center Kantor Pusat <-> HMI Cabang)
  // ============================================================================
  function parseRemoteCommandDocument(doc) {
    if (!doc || !doc.fields) return null;
    const f = doc.fields;
    const nameParts = String(doc.name || '').split('/');
    const commandId = String(f.commandId?.stringValue || nameParts[nameParts.length - 1] || '').trim();
    if (!commandId) return null;
    let payload = {};
    try {
      const rawP = f.payloadJson?.stringValue || '';
      if (rawP) payload = JSON.parse(rawP);
    } catch {
      payload = {};
    }
    const execRaw = Number(f.executedAtMs?.integerValue ?? 0);
    return {
      commandId,
      targetDocId: String(f.targetDocId?.stringValue || '').trim(),
      targetBranch: String(f.targetBranch?.stringValue || '').trim().toUpperCase(),
      targetBpCode: String(f.targetBpCode?.stringValue || '').trim().toUpperCase(),
      type: String(f.type?.stringValue || 'PING_HEARTBEAT').trim().toUpperCase(),
      payload,
      issuedBy: String(f.issuedBy?.stringValue || 'Operator Pusat').trim(),
      stationId: String(f.stationId?.stringValue || 'HQ-01').trim(),
      createdAtMs: Number(f.createdAtMs?.integerValue ?? 0) || 0,
      expiresAtMs: Number(f.expiresAtMs?.integerValue ?? 0) || 0,
      status: String(f.status?.stringValue || 'PENDING').trim().toUpperCase(),
      resultMessage: String(f.resultMessage?.stringValue || '').trim(),
      executedAtMs: Number.isFinite(execRaw) && execRaw > 0 ? execRaw : null
    };
  }

  ipcMain.handle('cloudRemote:send-command', async (_event, cmd) => {
    if (!cloudSyncState.credentials) {
      return { ok: false, error: 'Kunci Service Account Firebase belum terpasang.' };
    }
    try {
      const commandId = sanitizeFirestoreDocSegment(cmd?.commandId || `CMD_${Date.now()}`, `CMD_${Date.now()}`);
      const targetDocId = String(cmd?.targetDocId || '').trim();
      if (!targetDocId) {
        return { ok: false, error: 'Target unit BP tidak valid.' };
      }
      const now = Date.now();
      const createdAtMs = Number(cmd?.createdAtMs) || now;
      const expiresAtMs = Number(cmd?.expiresAtMs) || (now + 45000);
      const payloadJson = JSON.stringify(cmd?.payload && typeof cmd.payload === 'object' ? cmd.payload : {}).slice(0, 6000);
      const fields = {
        commandId: { stringValue: commandId },
        targetDocId: { stringValue: targetDocId },
        targetBranch: { stringValue: String(cmd?.targetBranch || '').trim().toUpperCase() },
        targetBpCode: { stringValue: String(cmd?.targetBpCode || '').trim().toUpperCase() },
        type: { stringValue: String(cmd?.type || 'PING_HEARTBEAT').trim().toUpperCase() },
        payloadJson: { stringValue: payloadJson },
        issuedBy: { stringValue: String(cmd?.issuedBy || 'Operator Pusat').trim().slice(0, 60) },
        stationId: { stringValue: String(cmd?.stationId || 'HQ-01').trim().slice(0, 40) },
        createdAtMs: { integerValue: String(createdAtMs) },
        expiresAtMs: { integerValue: String(expiresAtMs) },
        status: { stringValue: 'PENDING' },
        resultMessage: { stringValue: '' },
        executedAtMs: { integerValue: '0' }
      };

      const accessToken = await getGoogleOAuthAccessToken();
      await patchFirestoreDocument('plant_remote_commands', commandId, fields, accessToken);
      return {
        ok: true,
        command: {
          commandId,
          targetDocId,
          targetBranch: fields.targetBranch.stringValue,
          targetBpCode: fields.targetBpCode.stringValue,
          type: fields.type.stringValue,
          payload: cmd?.payload || {},
          issuedBy: fields.issuedBy.stringValue,
          stationId: fields.stationId.stringValue,
          createdAtMs,
          expiresAtMs,
          status: 'PENDING',
          resultMessage: '',
          executedAtMs: null
        }
      };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('cloudRemote:poll-commands', async (_event, targetDocIdRaw) => {
    if (!cloudSyncState.credentials) {
      return { ok: false, items: [], error: 'Kunci Service Account Firebase belum terpasang.' };
    }
    const targetDocId = String(targetDocIdRaw || '').trim();
    if (!targetDocId) {
      return { ok: false, items: [], error: 'targetDocId kosong.' };
    }
    try {
      const accessToken = await getGoogleOAuthAccessToken();
      const safeProject = encodeURIComponent(cloudSyncState.projectId);
      const safeDatabase = encodeURIComponent(cloudSyncState.databaseId);
      const reqPath = `/v1/projects/${safeProject}/databases/${safeDatabase}/documents:runQuery`;
      const queryBody = JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'plant_remote_commands' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'targetDocId' },
              op: 'EQUAL',
              value: { stringValue: targetDocId }
            }
          },
          limit: 40
        }
      });

      const { data } = await httpsJsonRequest({
        hostname: FIRESTORE_API_HOST,
        path: reqPath,
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(queryBody)
        },
        body: queryBody,
        timeoutMs: 8000
      });

      const rows = Array.isArray(data) ? data : [];
      const items = [];
      for (const row of rows) {
        const parsed = parseRemoteCommandDocument(row?.document);
        if (!parsed) continue;
        if (parsed.status !== 'PENDING') continue;
        items.push(parsed);
      }
      items.sort((a, b) => a.createdAtMs - b.createdAtMs);
      return { ok: true, items };
    } catch (err) {
      return { ok: false, items: [], error: err?.message || String(err) };
    }
  });

  ipcMain.handle('cloudRemote:ack-command', async (_event, payload) => {
    if (!cloudSyncState.credentials) {
      return { ok: false, error: 'Kunci Service Account Firebase belum terpasang.' };
    }
    try {
      const commandId = String(payload?.commandId || '').trim();
      if (!commandId) return { ok: false, error: 'commandId kosong.' };
      const status = String(payload?.status || 'ACK_OK').trim().toUpperCase();
      const resultMessage = String(payload?.resultMessage || '').trim().slice(0, 300);
      const executedAtMs = Number(payload?.executedAtMs) || Date.now();

      const accessToken = await getGoogleOAuthAccessToken();
      const safeProject = encodeURIComponent(cloudSyncState.projectId);
      const safeDatabase = encodeURIComponent(cloudSyncState.databaseId);
      const safeDocId = encodeURIComponent(commandId);
      const maskQuery = 'updateMask.fieldPaths=status&updateMask.fieldPaths=resultMessage&updateMask.fieldPaths=executedAtMs';
      const reqPath = `/v1/projects/${safeProject}/databases/${safeDatabase}/documents/plant_remote_commands/${safeDocId}?${maskQuery}`;
      const body = JSON.stringify({
        fields: {
          status: { stringValue: status },
          resultMessage: { stringValue: resultMessage },
          executedAtMs: { integerValue: String(executedAtMs) }
        }
      });

      await httpsJsonRequest({
        hostname: FIRESTORE_API_HOST,
        path: reqPath,
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body)
        },
        body
      });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('cloudRemote:list-commands', async (_event, params) => {
    if (!cloudSyncState.credentials) {
      return { ok: false, items: [], error: 'Kunci Service Account Firebase belum terpasang.' };
    }
    try {
      const targetDocId = String(params?.targetDocId || '').trim();
      const limit = Math.max(10, Math.min(120, Number(params?.limit) || 60));
      const accessToken = await getGoogleOAuthAccessToken();
      const safeProject = encodeURIComponent(cloudSyncState.projectId);
      const safeDatabase = encodeURIComponent(cloudSyncState.databaseId);

      let items = [];
      if (targetDocId) {
        const reqPath = `/v1/projects/${safeProject}/databases/${safeDatabase}/documents:runQuery`;
        const queryBody = JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'plant_remote_commands' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'targetDocId' },
                op: 'EQUAL',
                value: { stringValue: targetDocId }
              }
            },
            limit
          }
        });
        const { data } = await httpsJsonRequest({
          hostname: FIRESTORE_API_HOST,
          path: reqPath,
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(queryBody)
          },
          body: queryBody
        });
        for (const row of (Array.isArray(data) ? data : [])) {
          const parsed = parseRemoteCommandDocument(row?.document);
          if (parsed) items.push(parsed);
        }
      } else {
        const reqPath = `/v1/projects/${safeProject}/databases/${safeDatabase}/documents/plant_remote_commands?pageSize=${limit}`;
        const { data } = await httpsJsonRequest({
          hostname: FIRESTORE_API_HOST,
          path: reqPath,
          method: 'GET',
          headers: { Authorization: `Bearer ${accessToken}` }
        });
        for (const doc of (Array.isArray(data?.documents) ? data.documents : [])) {
          const parsed = parseRemoteCommandDocument(doc);
          if (parsed) items.push(parsed);
        }
      }

      items.sort((a, b) => b.createdAtMs - a.createdAtMs);
      return { ok: true, items: items.slice(0, limit) };
    } catch (err) {
      return { ok: false, items: [], error: err?.message || String(err) };
    }
  });

  ipcMain.handle('cloudRemote:save-registry', async (_event, units) => {
    if (!cloudSyncState.credentials) {
      return { ok: false, error: 'Kunci Service Account Firebase belum terpasang.' };
    }
    try {
      const accessToken = await getGoogleOAuthAccessToken();
      const jsonStr = JSON.stringify(Array.isArray(units) ? units : []).slice(0, 120000);
      await patchFirestoreDocument(
        'command_center_registry',
        'master_units',
        {
          unitsJson: { stringValue: jsonStr },
          updatedAtMs: { integerValue: String(Date.now()) }
        },
        accessToken
      );
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('cloudRemote:fetch-registry', async () => {
    if (!cloudSyncState.credentials) {
      return { ok: false, items: [], error: 'Kunci Service Account Firebase belum terpasang.' };
    }
    try {
      const accessToken = await getGoogleOAuthAccessToken();
      const safeProject = encodeURIComponent(cloudSyncState.projectId);
      const safeDatabase = encodeURIComponent(cloudSyncState.databaseId);
      const reqPath = `/v1/projects/${safeProject}/databases/${safeDatabase}/documents/command_center_registry/master_units`;
      const { data } = await httpsJsonRequest({
        hostname: FIRESTORE_API_HOST,
        path: reqPath,
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      const raw = data?.fields?.unitsJson?.stringValue || '[]';
      const parsed = JSON.parse(raw);
      return { ok: true, items: Array.isArray(parsed) ? parsed : [] };
    } catch (err) {
      const msg = err?.message || String(err);
      if (/404|NOT_FOUND/i.test(msg)) {
        return { ok: true, items: [] };
      }
      return { ok: false, items: [], error: msg };
    }
  });
}

// ============================================================================
// 7. PERMANENT APPEND-ONLY LOCAL ARCHIVE ENGINE (ANTI-TIMPA & ANTI-HAPUS)
//    Menyimpan riwayat produksi per Tahun/Bulan (.jsonl) & Master Data
//    pada folder pilihan user (Drive D:, E:, F:, Harddisk Eksternal, dll)
// ============================================================================
const ARCHIVE_CONFIG_FILENAME = 'archive-storage-config.json';
let archiveConfigState = {
  folderPath: '',
  updatedAt: null
};
const archiveMonthIdCache = new Map();

function getArchiveConfigPath() {
  return path.join(app.getPath('userData'), ARCHIVE_CONFIG_FILENAME);
}

function getDefaultFallbackArchiveDir() {
  return path.join(app.getPath('userData'), 'Database_BP_Arsip');
}

function loadArchiveStorageConfig() {
  try {
    const cfgPath = getArchiveConfigPath();
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      if (parsed && typeof parsed.folderPath === 'string') {
        archiveConfigState.folderPath = parsed.folderPath.trim();
        archiveConfigState.updatedAt = parsed.updatedAt || null;
      }
    }
  } catch (err) {
    console.warn('[ArchiveStorage] Gagal membaca konfigurasi folder arsip:', err?.message || err);
  }
}

function persistArchiveStorageConfig() {
  try {
    fs.writeFileSync(
      getArchiveConfigPath(),
      JSON.stringify({
        folderPath: archiveConfigState.folderPath,
        updatedAt: Date.now()
      }, null, 2),
      'utf8'
    );
  } catch (err) {
    console.error('[ArchiveStorage] Gagal menyimpan konfigurasi folder arsip:', err?.message || err);
  }
}

function resolveActiveArchiveRoot() {
  const custom = archiveConfigState.folderPath;
  if (custom) {
    try {
      if (fs.existsSync(custom)) {
        fs.accessSync(custom, fs.constants.W_OK);
        return {
          rootDir: custom,
          isCustomFolder: true,
          folderMissing: false,
          configuredFolderPath: custom
        };
      }
      // Folder custom belum tersedia (misal harddisk eksternal terlepas)
      const fallback = getDefaultFallbackArchiveDir();
      fs.mkdirSync(fallback, { recursive: true });
      return {
        rootDir: fallback,
        isCustomFolder: true,
        folderMissing: true,
        configuredFolderPath: custom
      };
    } catch {
      const fallback = getDefaultFallbackArchiveDir();
      fs.mkdirSync(fallback, { recursive: true });
      return {
        rootDir: fallback,
        isCustomFolder: true,
        folderMissing: true,
        configuredFolderPath: custom
      };
    }
  }

  const fallback = getDefaultFallbackArchiveDir();
  fs.mkdirSync(fallback, { recursive: true });
  return {
    rootDir: fallback,
    isCustomFolder: false,
    folderMissing: false,
    configuredFolderPath: ''
  };
}

function extractLocalYearMonth(tsInput) {
  let d = null;
  if (tsInput instanceof Date && !Number.isNaN(tsInput.getTime())) {
    d = tsInput;
  } else if (typeof tsInput === 'number' && Number.isFinite(tsInput)) {
    d = new Date(tsInput);
  } else if (typeof tsInput === 'string' && tsInput.trim()) {
    const parsed = new Date(tsInput.trim());
    if (!Number.isNaN(parsed.getTime())) {
      d = parsed;
    } else {
      // Handle format dd/MM/yyyy, HH.mm.ss (id-ID)
      const m = tsInput.trim().match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/);
      if (m) {
        const day = Number(m[1]);
        const month = Number(m[2]) - 1;
        const year = Number(m[3]);
        const candidate = new Date(year, month, day);
        if (!Number.isNaN(candidate.getTime())) d = candidate;
      }
    }
  }
  if (!d || Number.isNaN(d.getTime())) {
    d = new Date();
  }
  const yyyy = String(d.getFullYear());
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return { year: yyyy, yearMonth: `${yyyy}-${mm}` };
}

function getMonthArchiveFilePath(rootDir, yearMonth) {
  const cleanYm = /^\d{4}-\d{2}$/.test(String(yearMonth || '')) ? String(yearMonth) : extractLocalYearMonth(new Date()).yearMonth;
  const year = cleanYm.slice(0, 4);
  const yearDir = path.join(rootDir, 'Arsip_Produksi', year);
  return {
    yearDir,
    filePath: path.join(yearDir, `${cleanYm}.jsonl`),
    yearMonth: cleanYm
  };
}

function getExistingBatchIdsSet(filePath) {
  if (archiveMonthIdCache.has(filePath)) {
    return archiveMonthIdCache.get(filePath);
  }
  const idSet = new Set();
  if (fs.existsSync(filePath)) {
    try {
      const content = fs.readFileSync(filePath, 'utf8');
      const lines = content.split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed);
          if (parsed && parsed._recordType !== 'amendment' && parsed.id) {
            idSet.add(String(parsed.id));
          }
        } catch {}
      }
    } catch (err) {
      console.warn('[ArchiveStorage] Gagal scan ID arsip:', filePath, err?.message || err);
    }
  }
  archiveMonthIdCache.set(filePath, idSet);
  return idSet;
}

function appendBatchesToArchiveDir(rootDir, batches) {
  if (!Array.isArray(batches) || batches.length === 0) {
    return { appendedCount: 0, skippedDuplicates: 0, appendedItems: [] };
  }

  const grouped = new Map();
  for (const raw of batches) {
    if (!raw || typeof raw !== 'object' || !raw.id) continue;
    const { yearMonth } = extractLocalYearMonth(raw.timestamp);
    if (!grouped.has(yearMonth)) grouped.set(yearMonth, []);
    grouped.get(yearMonth).push(raw);
  }

  let appendedCount = 0;
  let skippedDuplicates = 0;
  const appendedItems = [];

  for (const [ym, items] of grouped.entries()) {
    const { yearDir, filePath } = getMonthArchiveFilePath(rootDir, ym);
    fs.mkdirSync(yearDir, { recursive: true });
    const existingIds = getExistingBatchIdsSet(filePath);
    const linesToAppend = [];

    for (const item of items) {
      const idStr = String(item.id);
      if (existingIds.has(idStr)) {
        skippedDuplicates++;
        continue;
      }
      existingIds.add(idStr);
      appendedItems.push(item);
      linesToAppend.push(JSON.stringify({
        ...item,
        _archivedAt: new Date().toISOString()
      }));
    }

    if (linesToAppend.length > 0) {
      fs.appendFileSync(filePath, linesToAppend.join('\n') + '\n', 'utf8');
      appendedCount += linesToAppend.length;
    }
  }

  return { appendedCount, skippedDuplicates, appendedItems };
}

function appendAmendmentToArchiveDir(rootDir, amendment) {
  if (!amendment || !amendment.targetId) return { ok: false };
  const { yearMonth } = extractLocalYearMonth(amendment.timestamp);
  const { yearDir, filePath } = getMonthArchiveFilePath(rootDir, yearMonth);
  fs.mkdirSync(yearDir, { recursive: true });
  const record = {
    _recordType: 'amendment',
    targetId: String(amendment.targetId),
    pelanggan: typeof amendment.pelanggan === 'string' ? amendment.pelanggan : undefined,
    lokasi: typeof amendment.lokasi === 'string' ? amendment.lokasi : undefined,
    updatedAt: new Date().toISOString()
  };
  fs.appendFileSync(filePath, JSON.stringify(record) + '\n', 'utf8');
  return { ok: true, yearMonth };
}

function scanArchiveSummary(rootDir) {
  const baseDir = path.join(rootDir, 'Arsip_Produksi');
  const months = [];
  let totalBatches = 0;
  let totalBytes = 0;

  if (!fs.existsSync(baseDir)) {
    return { months, totalBatches, totalBytes };
  }

  try {
    const yearEntries = fs.readdirSync(baseDir, { withFileTypes: true });
    for (const yEnt of yearEntries) {
      if (!yEnt.isDirectory() || !/^\d{4}$/.test(yEnt.name)) continue;
      const yearPath = path.join(baseDir, yEnt.name);
      const fileEntries = fs.readdirSync(yearPath, { withFileTypes: true });
      for (const fEnt of fileEntries) {
        if (!fEnt.isFile()) continue;
        const m = fEnt.name.match(/^(\d{4}-\d{2})\.jsonl$/);
        if (!m) continue;
        const ym = m[1];
        const fullPath = path.join(yearPath, fEnt.name);
        try {
          const stat = fs.statSync(fullPath);
          const idSet = getExistingBatchIdsSet(fullPath);
          const count = idSet.size;
          totalBatches += count;
          totalBytes += stat.size;
          months.push({
            yearMonth: ym,
            year: ym.slice(0, 4),
            month: ym.slice(5, 7),
            batchCount: count,
            fileSizeBytes: stat.size,
            filePath: fullPath
          });
        } catch {}
      }
    }
  } catch (err) {
    console.warn('[ArchiveStorage] Gagal scan direktori arsip:', err?.message || err);
  }

  months.sort((a, b) => b.yearMonth.localeCompare(a.yearMonth));
  return { months, totalBatches, totalBytes };
}

function readArchiveMonthRecords(rootDir, yearMonth) {
  const { filePath } = getMonthArchiveFilePath(rootDir, yearMonth);
  if (!fs.existsSync(filePath)) return [];

  const recordsById = new Map();
  const orderedIds = [];
  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed);
      if (!parsed || typeof parsed !== 'object') continue;
      if (parsed._recordType === 'amendment' && parsed.targetId) {
        const key = String(parsed.targetId);
        const existing = recordsById.get(key);
        if (existing) {
          recordsById.set(key, {
            ...existing,
            ...(parsed.pelanggan !== undefined ? { pelanggan: parsed.pelanggan } : {}),
            ...(parsed.lokasi !== undefined ? { lokasi: parsed.lokasi } : {})
          });
        }
      } else if (parsed.id) {
        const key = String(parsed.id);
        if (!recordsById.has(key)) {
          orderedIds.push(key);
          recordsById.set(key, parsed);
        }
      }
    } catch {}
  }

  // Kembalikan terbaru di atas
  return orderedIds.reverse().map((id) => recordsById.get(id));
}

function setupArchiveStorageIpcHandlers() {
  loadArchiveStorageConfig();

  const buildStatus = () => {
    const resolved = resolveActiveArchiveRoot();
    const summary = scanArchiveSummary(resolved.rootDir);
    return {
      supported: true,
      mode: 'electron-fs',
      folderPath: resolved.rootDir,
      configuredFolderPath: resolved.configuredFolderPath,
      isCustomFolder: resolved.isCustomFolder,
      folderMissing: resolved.folderMissing,
      defaultFallbackPath: getDefaultFallbackArchiveDir(),
      totalMonths: summary.months.length,
      totalBatches: summary.totalBatches,
      totalBytes: summary.totalBytes,
      months: summary.months
    };
  };

  ipcMain.handle('archive:get-config', () => {
    return buildStatus();
  });

  ipcMain.handle('archive:select-folder', async () => {
    const resolved = resolveActiveArchiveRoot();
    const defaultPath = resolved.configuredFolderPath || getDefaultFallbackArchiveDir();
    const result = await dialog.showOpenDialog(mainWindow || undefined, {
      title: 'Pilih Folder Penyimpanan Arsip Database Batching Plant (Drive D:, E:, F:, dll.)',
      defaultPath: fs.existsSync(defaultPath) ? defaultPath : app.getPath('documents'),
      buttonLabel: 'Pilih Folder Ini',
      properties: ['openDirectory', 'createDirectory']
    });

    if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
      return { ok: false, canceled: true, status: buildStatus() };
    }

    const chosenDir = path.resolve(result.filePaths[0]);
    try {
      fs.mkdirSync(path.join(chosenDir, 'Arsip_Produksi'), { recursive: true });
      fs.mkdirSync(path.join(chosenDir, 'Master_Data'), { recursive: true });
      fs.accessSync(chosenDir, fs.constants.W_OK);

      // Jika sebelumnya ada data arsip di folder fallback default, salin (append-only) ke folder baru agar tidak terpisah
      const fallbackDir = getDefaultFallbackArchiveDir();
      if (path.resolve(fallbackDir) !== chosenDir && fs.existsSync(path.join(fallbackDir, 'Arsip_Produksi'))) {
        const oldSummary = scanArchiveSummary(fallbackDir);
        for (const m of oldSummary.months) {
          const oldRecords = readArchiveMonthRecords(fallbackDir, m.yearMonth);
          if (oldRecords.length > 0) {
            appendBatchesToArchiveDir(chosenDir, oldRecords);
          }
        }
      }

      archiveConfigState.folderPath = chosenDir;
      archiveConfigState.updatedAt = Date.now();
      persistArchiveStorageConfig();

      return { ok: true, canceled: false, status: buildStatus() };
    } catch (err) {
      return {
        ok: false,
        canceled: false,
        error: `Folder tidak dapat ditulisi (${err?.message || String(err)}). Silakan pilih folder lain di drive D:, E:, atau F:.`,
        status: buildStatus()
      };
    }
  });

  ipcMain.handle('archive:open-folder', async () => {
    const resolved = resolveActiveArchiveRoot();
    try {
      fs.mkdirSync(resolved.rootDir, { recursive: true });
      const errMsg = await shell.openPath(resolved.rootDir);
      return { ok: !errMsg, error: errMsg || null, folderPath: resolved.rootDir };
    } catch (err) {
      return { ok: false, error: err?.message || String(err), folderPath: resolved.rootDir };
    }
  });

  ipcMain.on('ticketing:update-dispatch-status', (_event, payload) => {
    upsertTicketingDispatchStatus(payload);
  });

  ipcMain.on('ticketing:active-batch', (_event, payload) => {
    if (ticketingLanState.integrationMode === 'NON_TIKETING') {
      setTicketingActiveRunningBatch({ isRunning: false });
      return;
    }
    setTicketingActiveRunningBatch(payload);
  });

  ipcMain.on('ticketing:set-integration-mode', (_event, mode) => {
    setTicketingIntegrationMode(mode);
  });

  ipcMain.handle('archive:append-batches', (_event, batches) => {
    try {
      const resolved = resolveActiveArchiveRoot();
      const res = appendBatchesToArchiveDir(resolved.rootDir, batches);
      // Catat HANYA batch yang benar-benar baru saja selesai mixing agar langsung muncul popup Surat Jalan di Ticketing (hanya saat mode TIKETING)
      if (
        ticketingLanState.integrationMode !== 'NON_TIKETING' &&
        res &&
        res.appendedCount > 0 &&
        Array.isArray(res.appendedItems) &&
        res.appendedItems.length > 0
      ) {
        recordCompletedLoadsForTicketing(res.appendedItems);
      }
      return {
        ok: true,
        appendedCount: res.appendedCount,
        skippedDuplicates: res.skippedDuplicates,
        status: buildStatus()
      };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('archive:append-amendment', (_event, amendment) => {
    try {
      const resolved = resolveActiveArchiveRoot();
      return appendAmendmentToArchiveDir(resolved.rootDir, amendment);
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('archive:list-months', () => {
    const resolved = resolveActiveArchiveRoot();
    return scanArchiveSummary(resolved.rootDir);
  });

  ipcMain.handle('archive:read-month', (_event, yearMonth) => {
    try {
      const resolved = resolveActiveArchiveRoot();
      const records = readArchiveMonthRecords(resolved.rootDir, yearMonth);
      return { ok: true, yearMonth, records };
    } catch (err) {
      return { ok: false, yearMonth, records: [], error: err?.message || String(err) };
    }
  });

  ipcMain.handle('archive:save-master-snapshot', (_event, bundle) => {
    try {
      if (!bundle || typeof bundle !== 'object') return { ok: false };
      const resolved = resolveActiveArchiveRoot();
      const masterDir = path.join(resolved.rootDir, 'Master_Data');
      const historyDir = path.join(masterDir, 'Riwayat_Harian');
      fs.mkdirSync(historyDir, { recursive: true });

      const today = extractLocalYearMonth(new Date());
      const now = new Date();
      const dateStr = `${today.year}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const jsonContent = JSON.stringify(bundle, null, 2);

      fs.writeFileSync(path.join(masterDir, 'Master_Data_Terbaru.json'), jsonContent, 'utf8');
      const dailyPath = path.join(historyDir, `Master_Data_${dateStr}.json`);
      fs.writeFileSync(dailyPath, jsonContent, 'utf8');
      return { ok: true, masterDir, dailyPath };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });
}

// ============================================================================
// 8. NODE-LOCKED OFFLINE LICENSE VERIFICATION (ECDSA P-256 PUBLIC KEY ONLY)
//    Aplikasi HMI hanya menyimpan Public Key -> hanya bisa memverifikasi token,
//    tidak mungkin dipakai untuk membuat/memalsukan kode lisensi baru.
// ============================================================================
const LICENSE_PUBLIC_KEY_PEM = [
  '-----BEGIN PUBLIC KEY-----',
  'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEDG7Hcncns0gQbsSFAs/gins5goAM',
  'WmrjrnXcJ2TyhN5e/Rfvcw16vpJzjH/4C0ugIn2J+1a5TflP2dfe0qZMqA==',
  '-----END PUBLIC KEY-----',
].join('\n');

const LICENSE_FILE_NAME = 'lisa_hmi_license.dat';
const LICENSE_CLOCK_FILE_NAME = 'lisa_hmi_clock.dat';
let cachedHardwareMachineId = null;

function safeExecTrim(cmd) {
  try {
    return execSync(cmd, {
      encoding: 'utf8',
      timeout: 3500,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

function getHardwareMachineId() {
  if (cachedHardwareMachineId) return cachedHardwareMachineId;

  const parts = [];
  if (process.platform === 'win32') {
    // 1. Windows Cryptography MachineGuid (stabil, tidak berubah meski ganti LAN/Wi-Fi/Hardisk D:)
    const regOut = safeExecTrim('reg query "HKLM\\SOFTWARE\\Microsoft\\Cryptography" /v MachineGuid');
    const regMatch = regOut.match(/MachineGuid\s+REG_SZ\s+([^\r\n]+)/i);
    if (regMatch && regMatch[1]) {
      parts.push('MG:' + regMatch[1].trim().toUpperCase());
    }

    // 2. Motherboard / BIOS System UUID
    let boardUuid = safeExecTrim('powershell -NoProfile -Command "(Get-CimInstance Win32_ComputerSystemProduct).UUID"');
    if (!boardUuid) {
      const wmicOut = safeExecTrim('wmic csproduct get uuid');
      const lines = wmicOut.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^uuid$/i.test(l));
      boardUuid = lines[0] || '';
    }
    if (boardUuid && !/^FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF$/i.test(boardUuid)) {
      parts.push('UUID:' + boardUuid.trim().toUpperCase());
    }

    // 3. CPU ProcessorId
    let cpuId = safeExecTrim('powershell -NoProfile -Command "(Get-CimInstance Win32_Processor | Select-Object -First 1).ProcessorId"');
    if (!cpuId) {
      const wmicCpu = safeExecTrim('wmic cpu get processorid');
      const lines = wmicCpu.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^processorid$/i.test(l));
      cpuId = lines[0] || '';
    }
    if (cpuId) {
      parts.push('CPU:' + cpuId.trim().toUpperCase());
    }
  } else {
    try {
      if (fs.existsSync('/etc/machine-id')) {
        parts.push('MID:' + fs.readFileSync('/etc/machine-id', 'utf8').trim().toUpperCase());
      }
    } catch {
      // ignore
    }
  }

  // Fallback jika semua query hardware diblokir kebijakan OS
  if (parts.length === 0) {
    const cpuModel = (os.cpus() && os.cpus()[0] && os.cpus()[0].model) || 'CPU';
    parts.push('FALLBACK:' + os.hostname() + '|' + os.arch() + '|' + cpuModel);
  }

  const fingerprint = parts.join('|');
  const hashHex = crypto
    .createHash('sha256')
    .update('LISA-BP-HMI-MACHINE-V1::' + fingerprint)
    .digest('hex')
    .toUpperCase()
    .slice(0, 16);

  cachedHardwareMachineId = `LBP-${hashHex.slice(0, 4)}-${hashHex.slice(4, 8)}-${hashHex.slice(8, 12)}-${hashHex.slice(12, 16)}`;
  return cachedHardwareMachineId;
}

function getLicenseStoragePath() {
  return path.join(app.getPath('userData'), LICENSE_FILE_NAME);
}

function getClockGuardPath() {
  return path.join(app.getPath('userData'), LICENSE_CLOCK_FILE_NAME);
}

function readEncryptedFileText(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const rawBuf = fs.readFileSync(filePath);
    if (!rawBuf || rawBuf.length === 0) return null;
    const rawStr = rawBuf.toString('utf8').trim();
    if (rawStr.startsWith('ENC:')) {
      if (safeStorage && typeof safeStorage.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable()) {
        const encBuf = Buffer.from(rawStr.slice(4), 'base64');
        return safeStorage.decryptString(encBuf);
      }
      return null;
    }
    return rawStr;
  } catch {
    return null;
  }
}

function writeEncryptedFileText(filePath, plainText) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  if (safeStorage && typeof safeStorage.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable()) {
    const encBuf = safeStorage.encryptString(plainText);
    fs.writeFileSync(filePath, 'ENC:' + encBuf.toString('base64'), 'utf8');
  } else {
    fs.writeFileSync(filePath, plainText, 'utf8');
  }
}

function readStoredLicenseToken() {
  const txt = readEncryptedFileText(getLicenseStoragePath());
  return txt ? txt.trim() : '';
}

function saveStoredLicenseToken(token) {
  writeEncryptedFileText(getLicenseStoragePath(), String(token || '').trim());
}

function clearStoredLicenseToken() {
  try {
    const p = getLicenseStoragePath();
    if (fs.existsSync(p)) fs.unlinkSync(p);
  } catch {
    // ignore
  }
}

function checkAndUpdateClockGuard() {
  const nowMs = Date.now();
  const clockPath = getClockGuardPath();
  let lastSeenMs = 0;
  try {
    const raw = readEncryptedFileText(clockPath);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Number.isFinite(Number(parsed.lastSeenMs))) {
        lastSeenMs = Number(parsed.lastSeenMs);
      }
    }
  } catch {
    // ignore
  }

  // Toleransi perubahan zona waktu / koreksi jam wajar hingga 48 jam
  const MAX_ROLLBACK_MS = 48 * 60 * 60 * 1000;
  if (lastSeenMs > 0 && nowMs + MAX_ROLLBACK_MS < lastSeenMs) {
    return { ok: false, lastSeenMs, nowMs };
  }

  if (nowMs > lastSeenMs) {
    try {
      writeEncryptedFileText(clockPath, JSON.stringify({ lastSeenMs: nowMs }));
    } catch {
      // ignore
    }
  }
  return { ok: true, lastSeenMs: Math.max(nowMs, lastSeenMs), nowMs };
}

function formatLocalIsoDate(d = new Date()) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function computeDaysRemaining(expiresIso) {
  if (!expiresIso || expiresIso === 'LIFETIME') return null;
  const parts = String(expiresIso).split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const expUtc = Date.UTC(parts[0], parts[1] - 1, parts[2]);
  return Math.ceil((expUtc - todayUtc) / (24 * 60 * 60 * 1000));
}

function verifyLicenseTokenString(rawToken, expectedMachineId) {
  const clean = String(rawToken || '').replace(/\s+/g, '').trim();
  if (!clean) {
    return {
      valid: false,
      status: 'MISSING',
      reason: 'Aplikasi belum diaktivasi. Masukkan kode lisensi dari pemilik aplikasi.',
      license: null,
    };
  }

  const parts = clean.split('.');
  if (parts.length !== 3 || parts[0] !== 'LBP1') {
    return {
      valid: false,
      status: 'INVALID_FORMAT',
      reason: 'Format kode lisensi tidak dikenali. Pastikan menyalin seluruh kode mulai dari LBP1...',
      license: null,
    };
  }

  const signingInput = `${parts[0]}.${parts[1]}`;
  let sigBuf;
  let payload;
  try {
    sigBuf = Buffer.from(parts[2], 'base64url');
    if (sigBuf.length !== 64) {
      return {
        valid: false,
        status: 'INVALID_SIGNATURE',
        reason: 'Tanda tangan digital kode lisensi tidak lengkap atau rusak.',
        license: null,
      };
    }
    const payloadJson = Buffer.from(parts[1], 'base64url').toString('utf8');
    payload = JSON.parse(payloadJson);
  } catch {
    return {
      valid: false,
      status: 'INVALID_FORMAT',
      reason: 'Isi kode lisensi rusak atau terpotong saat disalin.',
      license: null,
    };
  }

  let sigOk = false;
  try {
    sigOk = crypto.verify(
      'sha256',
      Buffer.from(signingInput, 'utf8'),
      { key: LICENSE_PUBLIC_KEY_PEM, dsaEncoding: 'ieee-p1363' },
      sigBuf
    );
  } catch {
    sigOk = false;
  }

  if (!sigOk) {
    return {
      valid: false,
      status: 'INVALID_SIGNATURE',
      reason: 'Kode lisensi tidak asli atau telah dimodifikasi (verifikasi tanda tangan digital gagal).',
      license: null,
    };
  }

  const tokenMachineId = String(payload.m || '').toUpperCase().trim();
  const isLifetime = String(payload.e || '').toUpperCase() === 'LIFETIME';
  const expiresAt = isLifetime ? 'LIFETIME' : String(payload.e || '').trim();
  const daysRemaining = isLifetime ? null : computeDaysRemaining(expiresAt);

  const licenseInfo = {
    clientName: String(payload.c || 'Plant Terdaftar'),
    serial: String(payload.s || '-'),
    machineId: tokenMachineId,
    issuedAt: String(payload.i || '-'),
    expiresAt,
    years: Number(payload.y) || 0,
    isLifetime,
    daysRemaining,
  };

  if (!tokenMachineId || tokenMachineId !== String(expectedMachineId || '').toUpperCase().trim()) {
    return {
      valid: false,
      status: 'MACHINE_MISMATCH',
      reason: `Kode lisensi ini dibuat untuk komputer lain (${tokenMachineId || '-'}), bukan untuk Machine ID komputer ini (${expectedMachineId}).`,
      license: licenseInfo,
    };
  }

  if (!isLifetime) {
    const clockCheck = checkAndUpdateClockGuard();
    if (!clockCheck.ok) {
      return {
        valid: false,
        status: 'CLOCK_TAMPERED',
        reason: 'Tanggal/jam sistem Windows terdeteksi dimundurkan. Perbaiki jam komputer Anda agar sesuai tanggal sebenarnya.',
        license: licenseInfo,
      };
    }

    const todayIso = formatLocalIsoDate(new Date());
    if (!expiresAt || todayIso > expiresAt) {
      return {
        valid: false,
        status: 'EXPIRED',
        reason: `Masa berlaku lisensi telah habis pada tanggal ${expiresAt}. Silakan minta kode perpanjangan ke pemilik aplikasi.`,
        license: licenseInfo,
      };
    }
  }

  return {
    valid: true,
    status: 'VALID',
    reason: null,
    license: licenseInfo,
  };
}

function getCurrentLicenseStatus() {
  const machineId = getHardwareMachineId();
  const storedToken = readStoredLicenseToken();
  const result = verifyLicenseTokenString(storedToken, machineId);
  return {
    ok: true,
    isElectron: true,
    machineId,
    ...result,
  };
}

function setupLicenseIpcHandlers() {
  ipcMain.handle('license:get-status', () => {
    return getCurrentLicenseStatus();
  });

  ipcMain.handle('license:activate', (_event, rawToken) => {
    const machineId = getHardwareMachineId();
    const cleanToken = String(rawToken || '').replace(/\s+/g, '').trim();
    const verification = verifyLicenseTokenString(cleanToken, machineId);
    if (!verification.valid) {
      return {
        ok: false,
        isElectron: true,
        machineId,
        ...verification,
      };
    }
    try {
      saveStoredLicenseToken(cleanToken);
      return {
        ok: true,
        isElectron: true,
        machineId,
        ...verification,
      };
    } catch (err) {
      return {
        ok: false,
        isElectron: true,
        machineId,
        valid: false,
        status: 'STORAGE_ERROR',
        reason: `Gagal menyimpan file lisensi: ${err?.message || err}`,
        license: verification.license,
      };
    }
  });

  ipcMain.handle('license:import-file', async () => {
    try {
      const parentWin = BrowserWindow.getFocusedWindow() || mainWindow || undefined;
      const picked = await dialog.showOpenDialog(parentWin, {
        title: 'Pilih File Lisensi (.lic)',
        properties: ['openFile'],
        filters: [
          { name: 'File Lisensi HMI (*.lic, *.txt)', extensions: ['lic', 'txt'] },
          { name: 'Semua File', extensions: ['*'] },
        ],
      });
      if (picked.canceled || !picked.filePaths || picked.filePaths.length === 0) {
        return { ok: false, canceled: true, ...getCurrentLicenseStatus() };
      }
      const rawContent = fs.readFileSync(picked.filePaths[0], 'utf8');
      const machineId = getHardwareMachineId();
      const cleanToken = String(rawContent || '').replace(/\s+/g, '').trim();
      const verification = verifyLicenseTokenString(cleanToken, machineId);
      if (!verification.valid) {
        return {
          ok: false,
          canceled: false,
          isElectron: true,
          machineId,
          ...verification,
        };
      }
      saveStoredLicenseToken(cleanToken);
      return {
        ok: true,
        canceled: false,
        isElectron: true,
        machineId,
        ...verification,
      };
    } catch (err) {
      return {
        ok: false,
        canceled: false,
        isElectron: true,
        machineId: getHardwareMachineId(),
        valid: false,
        status: 'READ_ERROR',
        reason: `Gagal membaca file lisensi: ${err?.message || err}`,
        license: null,
      };
    }
  });

  ipcMain.handle('license:remove', () => {
    clearStoredLicenseToken();
    return getCurrentLicenseStatus();
  });
}

// ============================================================================
// 9. TELEGRAM BOT ENGINE TERINTEGRASI (TANPA ESP32 - LANGSUNG VIA HTTPS NODE)
//    Mendukung per-plant Bot Token (terenkripsi safeStorage), Whitelist Pengirim,
//    Auto-Discover /myid, Long-Polling Anti-Stale, dan Laporan Real-Time ke HMI
// ============================================================================
const TELEGRAM_CONFIG_FILENAME = 'lisa_telegram_bot.json';
const DEFAULT_TELEGRAM_CONFIG = {
  enabled: false,
  botToken: '',
  botUsername: '',
  whitelist: [],
  requirePressureSensor: false,
  minPressurePsi: 60,
  preWarningSec: 8,
  compressorTimeoutMin: 5,
  dumpWaitBeforeHornSec: 20,
  hornRepeatIntervalSec: 15,
  dumpAlertTelegramMin: 3,
};

let tgConfig = { ...DEFAULT_TELEGRAM_CONFIG, whitelist: [] };
let tgPollSessionId = 0;
let tgPollStartedAtMs = 0;
let tgServerClockOffsetMs = 0;
let tgHasServerClock = false;
let tgInitialBacklogChecked = false;
let tgPollReq = null;
let tgPollTimer = null;
let tgLastUpdateId = 0;
let tgDiscoveredSenders = [];
let tgActivityLogs = [];
let tgBotStatus = {
  state: 'OFF', // 'OFF' | 'CONNECTING' | 'CONNECTED' | 'ERROR'
  botUsername: '',
  botFirstName: '',
  lastError: null,
  lastPollAt: null,
};

function getTelegramConfigPath() {
  return path.join(app.getPath('userData'), TELEGRAM_CONFIG_FILENAME);
}

function sanitizeTelegramConfig(input) {
  const src = input && typeof input === 'object' ? input : {};
  const rawWhitelist = Array.isArray(src.whitelist) ? src.whitelist : [];
  const seenIds = new Set();
  const cleanWhitelist = [];
  for (const item of rawWhitelist) {
    if (!item || typeof item !== 'object') continue;
    const chatId = String(item.chatId || '').trim();
    if (!chatId || seenIds.has(chatId)) continue;
    seenIds.add(chatId);
    cleanWhitelist.push({
      chatId,
      name: String(item.name || 'Pengirim').trim().slice(0, 60),
      username: String(item.username || '').trim().slice(0, 50),
      addedAt: String(item.addedAt || new Date().toISOString()),
    });
  }
  const clampNum = (v, min, max, fallback) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };
  return {
    enabled: Boolean(src.enabled),
    botToken: String(src.botToken || '').trim(),
    botUsername: String(src.botUsername || '').trim(),
    whitelist: cleanWhitelist,
    requirePressureSensor: Boolean(src.requirePressureSensor),
    minPressurePsi: clampNum(src.minPressurePsi, 10, 150, 60),
    preWarningSec: clampNum(src.preWarningSec, 0, 60, 8),
    compressorTimeoutMin: clampNum(src.compressorTimeoutMin, 1, 30, 5),
    dumpWaitBeforeHornSec: clampNum(src.dumpWaitBeforeHornSec, 5, 180, 20),
    hornRepeatIntervalSec: clampNum(src.hornRepeatIntervalSec, 5, 120, 15),
    dumpAlertTelegramMin: clampNum(src.dumpAlertTelegramMin, 1, 30, 3),
  };
}

function loadTelegramConfigFromDisk() {
  try {
    const filePath = getTelegramConfigPath();
    if (!fs.existsSync(filePath)) {
      tgConfig = { ...DEFAULT_TELEGRAM_CONFIG, whitelist: [] };
      return tgConfig;
    }
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    let botToken = '';
    if (raw.encryptedBotToken && safeStorage && safeStorage.isEncryptionAvailable()) {
      try {
        botToken = safeStorage.decryptString(Buffer.from(raw.encryptedBotToken, 'base64'));
      } catch {
        botToken = String(raw.botToken || '');
      }
    } else {
      botToken = String(raw.botToken || '');
    }
    tgConfig = sanitizeTelegramConfig({ ...raw, botToken });
  } catch (err) {
    console.warn('[TelegramBot] Gagal membaca konfigurasi:', err?.message || err);
    tgConfig = { ...DEFAULT_TELEGRAM_CONFIG, whitelist: [] };
  }
  return tgConfig;
}

function saveTelegramConfigToDisk(nextCfg) {
  const clean = sanitizeTelegramConfig(nextCfg);
  const toWrite = {
    enabled: clean.enabled,
    botUsername: clean.botUsername,
    whitelist: clean.whitelist,
    requirePressureSensor: clean.requirePressureSensor,
    minPressurePsi: clean.minPressurePsi,
    preWarningSec: clean.preWarningSec,
    compressorTimeoutMin: clean.compressorTimeoutMin,
    dumpWaitBeforeHornSec: clean.dumpWaitBeforeHornSec,
    hornRepeatIntervalSec: clean.hornRepeatIntervalSec,
    dumpAlertTelegramMin: clean.dumpAlertTelegramMin,
  };
  if (clean.botToken) {
    if (safeStorage && safeStorage.isEncryptionAvailable()) {
      toWrite.encryptedBotToken = safeStorage.encryptString(clean.botToken).toString('base64');
    } else {
      toWrite.botToken = clean.botToken;
    }
  }
  const filePath = getTelegramConfigPath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(toWrite, null, 2), 'utf8');
  tgConfig = clean;
  return tgConfig;
}

function broadcastTelegramStatus() {
  broadcastToAllWindows('telegram:status-update', {
    status: { ...tgBotStatus },
    discoveredSenders: [...tgDiscoveredSenders],
    activityLogs: [...tgActivityLogs],
  });
}

function appendTelegramLog(direction, chatId, senderName, text, status = 'INFO') {
  const entry = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    direction, // 'IN' | 'OUT' | 'SYSTEM'
    chatId: String(chatId || ''),
    senderName: String(senderName || ''),
    text: String(text || '').slice(0, 400),
    status, // 'OK' | 'REJECTED' | 'ERROR' | 'INFO'
  };
  tgActivityLogs.unshift(entry);
  if (tgActivityLogs.length > 80) tgActivityLogs = tgActivityLogs.slice(0, 80);
  broadcastTelegramStatus();
}

function recordDiscoveredTelegramSender(chatId, name, username, lastText) {
  const idStr = String(chatId || '').trim();
  if (!idStr) return;
  const filtered = tgDiscoveredSenders.filter((s) => s.chatId !== idStr);
  filtered.unshift({
    chatId: idStr,
    name: String(name || 'Pengirim').slice(0, 60),
    username: String(username || '').slice(0, 50),
    lastText: String(lastText || '').slice(0, 120),
    seenAt: new Date().toISOString(),
  });
  tgDiscoveredSenders = filtered.slice(0, 15);
  broadcastToAllWindows('telegram:discovered-sender', tgDiscoveredSenders);
  broadcastTelegramStatus();
}

function telegramApiRequest(botToken, method, bodyObj = null, timeoutMs = 35000, onReqCreated = null) {
  return new Promise((resolve, reject) => {
    const cleanToken = String(botToken || '')
      .trim()
      .replace(/[^0-9A-Za-z:_-]/g, '');
    if (!cleanToken) {
      reject(new Error('Bot Token Telegram belum diisi.'));
      return;
    }
    const payload = bodyObj ? JSON.stringify(bodyObj) : '';
    const options = {
      hostname: 'api.telegram.org',
      port: 443,
      path: `/bot${cleanToken}/${method}`,
      method: bodyObj ? 'POST' : 'GET',
      headers: bodyObj
        ? {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(payload),
          }
        : {},
      timeout: timeoutMs,
    };

    const req = https.request(options, (res) => {
      if (res.headers && res.headers.date) {
        const srvMs = Date.parse(res.headers.date);
        if (Number.isFinite(srvMs) && srvMs > 0) {
          tgServerClockOffsetMs = srvMs - Date.now();
          tgHasServerClock = true;
        }
      }
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data || '{}');
          if (parsed && parsed.ok) {
            resolve(parsed.result);
          } else {
            const desc = (parsed && parsed.description) || `HTTP ${res.statusCode}`;
            const err = new Error(desc);
            err.statusCode = res.statusCode;
            reject(err);
          }
        } catch {
          reject(new Error(`Respon Telegram tidak valid (HTTP ${res.statusCode})`));
        }
      });
    });

    if (typeof onReqCreated === 'function') {
      onReqCreated(req);
    }

    req.on('timeout', () => {
      req.destroy(new Error('Koneksi ke server Telegram timeout'));
    });

    req.on('error', (err) => {
      reject(err);
    });

    if (bodyObj) {
      req.write(payload);
    }
    req.end();
  });
}

async function sendTelegramMessage(chatId, text, tokenOverride = null) {
  const token = String(tokenOverride || tgConfig.botToken || '').trim();
  const targetId = String(chatId || '').trim();
  if (!token || !targetId || !text) {
    return { ok: false, error: 'Token, Chat ID, atau pesan kosong.' };
  }
  try {
    await telegramApiRequest(
      token,
      'sendMessage',
      {
        chat_id: targetId,
        text: String(text).slice(0, 3900),
      },
      15000
    );
    appendTelegramLog('OUT', targetId, 'Bot HMI', String(text), 'OK');
    return { ok: true, error: null };
  } catch (err) {
    const errMsg = err?.message || String(err);
    appendTelegramLog('OUT', targetId, 'Bot HMI', `Gagal kirim: ${errMsg}`, 'ERROR');
    return { ok: false, error: errMsg };
  }
}

function stopTelegramPolling() {
  tgPollSessionId += 1;
  if (tgPollTimer) {
    clearTimeout(tgPollTimer);
    tgPollTimer = null;
  }
  if (tgPollReq) {
    try {
      tgPollReq.destroy();
    } catch {}
    tgPollReq = null;
  }
  tgBotStatus = {
    ...tgBotStatus,
    state: 'OFF',
    lastError: null,
  };
  broadcastTelegramStatus();
}

function scheduleNextTelegramPoll(sessionId, delayMs) {
  if (sessionId !== tgPollSessionId) return;
  if (tgPollTimer) clearTimeout(tgPollTimer);
  tgPollTimer = setTimeout(() => {
    pollTelegramUpdatesLoop(sessionId);
  }, delayMs);
}

async function handleIncomingTelegramUpdate(update) {
  if (!update || typeof update !== 'object') return;
  const msg = update.message || update.edited_message;
  if (!msg || !msg.chat || typeof msg.text !== 'string') return;

  const text = msg.text.trim();
  if (!text) return;

  const lower = text.toLowerCase();
  const isDiscovery =
    lower.startsWith('/start') || lower.startsWith('/myid') || lower === 'myid' || lower === 'id';

  // Keselamatan Industri: Abaikan pesan lama saat batch awal saja menggunakan jam SERVER Telegram
  // (bukan jam lokal Windows agar tidak pernah membuang pesan bila jam/tanggal PC berbeda).
  if (!tgInitialBacklogChecked && !isDiscovery && tgHasServerClock && typeof msg.date === 'number') {
    const msgTimeMs = msg.date * 1000;
    const serverStartedMs = tgPollStartedAtMs + tgServerClockOffsetMs;
    if (msgTimeMs < serverStartedMs - 60000) {
      return;
    }
  }

  const chatId = String(msg.chat.id);
  const fromId = String((msg.from && msg.from.id) || msg.chat.id);
  const senderName =
    [msg.from && msg.from.first_name, msg.from && msg.from.last_name].filter(Boolean).join(' ').trim() ||
    (msg.from && msg.from.username) ||
    msg.chat.title ||
    'Pengirim Telegram';
  const username = (msg.from && msg.from.username) || '';

  const whitelistEntry = (tgConfig.whitelist || []).find(
    (w) => String(w.chatId).trim() === chatId || String(w.chatId).trim() === fromId
  );

  // Perintah bantu /start atau /myid: selalu dibalas dengan Chat ID agar mudah didaftarkan Admin
  if (lower.startsWith('/start') || lower.startsWith('/myid') || lower === 'myid' || lower === 'id') {
    recordDiscoveredTelegramSender(chatId, senderName, username, text);
    appendTelegramLog('IN', chatId, senderName, text, 'INFO');
    const regStatus = whitelistEntry
      ? `✅ Status: TERDAFTAR sebagai "${whitelistEntry.name}"`
      : '⚠️ Status: BELUM TERDAFTAR di Whitelist Plant';
    const reply =
      `🤖 Bot Batching Plant HMI Aktif\n` +
      `👤 Nama: ${senderName}${username ? ` (@${username})` : ''}\n` +
      `🆔 Chat ID Anda: ${chatId}\n` +
      `${regStatus}\n\n` +
      `Contoh perintah:\n` +
      `• loading k225 slump 10 volume 5m3 silo 2 d1\n` +
      `• k225 5 slump 10 proyek Jembatan Musi lokasi Palembang\n` +
      `• masal k225 vol 30m3 slump 12 @6 proyek Tol Baung lokasi KM 12 (produksi masal otomatis)\n` +
      `• produksi saat ini / produksi kemarin (rekap kubikasi semua plant cabang)\n` +
      `• stok silo 1? / stok semen (cek stok semen silo)\n` +
      `• mc 10 / mc -5 / mc 0 (koreksi air +10% / -5% / normal)\n` +
      `• bel (klakson ON 2 detik)\n` +
      `• pause / lanjut\n` +
      `• pemanasan (atau warm up)\n` +
      `• cuci mixer (atau cleaning)\n` +
      `• status\n` +
      `• stop / batal`;
    await sendTelegramMessage(chatId, reply);
    return;
  }

  // Periksa Whitelist
  if (!whitelistEntry) {
    recordDiscoveredTelegramSender(chatId, senderName, username, text);
    appendTelegramLog('IN', chatId, senderName, `${text} [DITOLAK: TIDAK DI WHITELIST]`, 'REJECTED');
    await sendTelegramMessage(
      chatId,
      `⛔ Akses Ditolak.\nAkun Anda belum terdaftar pada Whitelist HMI Plant.\n\n` +
        `🆔 Chat ID Anda: ${chatId}\n` +
        `Silakan berikan Chat ID ini ke Admin Batching Plant untuk diizinkan di menu Admin → Bot Telegram.`
    );
    return;
  }

  // Pengirim terverifikasi -> teruskan ke Main HMI Window untuk validasi JMF, Pre-Start Kompresor & Eksekusi
  appendTelegramLog('IN', chatId, whitelistEntry.name || senderName, text, 'OK');
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('telegram:incoming-command', {
      chatId,
      fromId,
      senderName: whitelistEntry.name || senderName,
      username,
      text,
      messageId: msg.message_id || 0,
      receivedAt: new Date().toISOString(),
    });
  } else {
    await sendTelegramMessage(chatId, '⚠️ Layar HMI utama sedang tidak siap. Silakan coba beberapa saat lagi.');
  }
}

async function pollTelegramUpdatesLoop(sessionId) {
  if (sessionId !== tgPollSessionId) return;
  if (!tgConfig.enabled || !tgConfig.botToken) {
    stopTelegramPolling();
    return;
  }

  try {
    const updates = await telegramApiRequest(
      tgConfig.botToken,
      'getUpdates',
      {
        offset: tgLastUpdateId > 0 ? tgLastUpdateId + 1 : undefined,
        timeout: 25,
        allowed_updates: ['message'],
      },
      35000,
      (req) => {
        tgPollReq = req;
      }
    );
    tgPollReq = null;
    if (sessionId !== tgPollSessionId) return;

    tgBotStatus = {
      ...tgBotStatus,
      state: 'CONNECTED',
      lastError: null,
      lastPollAt: Date.now(),
    };
    broadcastTelegramStatus();

    if (Array.isArray(updates) && updates.length > 0) {
      for (const upd of updates) {
        if (typeof upd.update_id === 'number' && upd.update_id >= tgLastUpdateId) {
          tgLastUpdateId = upd.update_id;
        }
        try {
          await handleIncomingTelegramUpdate(upd);
        } catch (handlerErr) {
          console.error('[TelegramBot] Error handle update:', handlerErr);
        }
      }
    }
    tgInitialBacklogChecked = true;

    scheduleNextTelegramPoll(sessionId, 300);
  } catch (err) {
    tgPollReq = null;
    if (sessionId !== tgPollSessionId) return;
    const msg = err?.message || String(err);
    const isConflict = err?.statusCode === 409 || msg.includes('Conflict');
    tgBotStatus = {
      ...tgBotStatus,
      state: 'ERROR',
      lastError: isConflict
        ? 'Token Bot sedang dipakai di komputer/plant lain (409 Conflict). Gunakan token berbeda per plant!'
        : msg,
    };
    broadcastTelegramStatus();
    scheduleNextTelegramPoll(sessionId, isConflict ? 10000 : 5000);
  }
}

async function startTelegramPolling() {
  stopTelegramPolling();
  if (!tgConfig.enabled || !tgConfig.botToken) {
    return;
  }
  const sessionId = ++tgPollSessionId;
  tgPollStartedAtMs = Date.now();
  tgInitialBacklogChecked = false;
  tgBotStatus = {
    state: 'CONNECTING',
    botUsername: tgConfig.botUsername || '',
    botFirstName: '',
    lastError: null,
    lastPollAt: null,
  };
  broadcastTelegramStatus();

  try {
    const me = await telegramApiRequest(tgConfig.botToken, 'getMe', null, 12000);
    if (sessionId !== tgPollSessionId) return;
    try {
      await telegramApiRequest(tgConfig.botToken, 'deleteWebhook', { drop_pending_updates: false }, 10000);
    } catch {
      // Abaikan jika deleteWebhook gagal sementara
    }
    if (sessionId !== tgPollSessionId) return;
    const username = me && me.username ? `@${me.username}` : '';
    tgBotStatus = {
      state: 'CONNECTED',
      botUsername: username,
      botFirstName: (me && me.first_name) || '',
      lastError: null,
      lastPollAt: Date.now(),
    };
    if (username && tgConfig.botUsername !== username) {
      saveTelegramConfigToDisk({ ...tgConfig, botUsername: username });
    }
    appendTelegramLog('SYSTEM', '-', 'System', `Bot Telegram aktif & terhubung (${username || 'OK'})`, 'OK');
    broadcastTelegramStatus();
    pollTelegramUpdatesLoop(sessionId);
  } catch (err) {
    if (sessionId !== tgPollSessionId) return;
    const errMsg = err?.message || String(err);
    tgBotStatus = {
      ...tgBotStatus,
      state: 'ERROR',
      lastError: `Gagal menghubungkan Bot: ${errMsg}`,
    };
    appendTelegramLog('SYSTEM', '-', 'System', `Gagal hubung Bot: ${errMsg}`, 'ERROR');
    broadcastTelegramStatus();
    // Tetap coba hubung ulang berkala jika internet baru menyala
    scheduleNextTelegramPoll(sessionId, 8000);
  }
}

function setupTelegramBotIpcHandlers() {
  loadTelegramConfigFromDisk();

  ipcMain.handle('telegram:get-config', () => {
    return {
      ok: true,
      config: { ...tgConfig, whitelist: [...tgConfig.whitelist] },
      status: { ...tgBotStatus },
      discoveredSenders: [...tgDiscoveredSenders],
      activityLogs: [...tgActivityLogs],
    };
  });

  ipcMain.handle('telegram:save-config', async (_event, nextConfig) => {
    try {
      const saved = saveTelegramConfigToDisk(nextConfig);
      if (saved.enabled && saved.botToken) {
        await startTelegramPolling();
      } else {
        stopTelegramPolling();
      }
      return {
        ok: true,
        config: { ...tgConfig, whitelist: [...tgConfig.whitelist] },
        status: { ...tgBotStatus },
        discoveredSenders: [...tgDiscoveredSenders],
        activityLogs: [...tgActivityLogs],
      };
    } catch (err) {
      return {
        ok: false,
        error: err?.message || String(err),
        config: { ...tgConfig, whitelist: [...tgConfig.whitelist] },
        status: { ...tgBotStatus },
      };
    }
  });

  ipcMain.handle('telegram:test-connection', async (_event, tokenInput) => {
    const token = String(tokenInput || tgConfig.botToken || '').trim();
    if (!token) {
      return { ok: false, error: 'Masukkan Bot Token dari @BotFather terlebih dahulu.' };
    }
    try {
      const me = await telegramApiRequest(token, 'getMe', null, 12000);
      return {
        ok: true,
        botUsername: me && me.username ? `@${me.username}` : '',
        botFirstName: (me && me.first_name) || '',
        botId: (me && me.id) || null,
        error: null,
      };
    } catch (err) {
      return {
        ok: false,
        botUsername: '',
        botFirstName: '',
        error: err?.message || String(err),
      };
    }
  });

  ipcMain.handle('telegram:send-message', async (_event, payload) => {
    const { chatId, text } = payload || {};
    return sendTelegramMessage(chatId, text);
  });

  ipcMain.handle('telegram:get-status', () => {
    return {
      status: { ...tgBotStatus },
      discoveredSenders: [...tgDiscoveredSenders],
      activityLogs: [...tgActivityLogs],
    };
  });

  ipcMain.handle('telegram:clear-logs', () => {
    tgActivityLogs = [];
    broadcastTelegramStatus();
    return { ok: true };
  });

  // Mulai polling otomatis jika sebelumnya sudah diaktifkan & token tersedia
  if (tgConfig.enabled && tgConfig.botToken) {
    startTelegramPolling();
  }
}

app.on('ready', () => {
  try {
    powerSaveBlockerId = powerSaveBlocker.start('prevent-app-suspension');
  } catch (err) {
    console.warn('[PowerSaveBlocker] Gagal mengaktifkan prevent-app-suspension:', err?.message || err);
  }
  Menu.setApplicationMenu(null);
  if (isTicketingElectronApp) {
    setupDataVaultIpcHandlers({
      app,
      ipcMain,
      dialog,
      shell,
      appType: 'TICKETING',
      getMainWindow: () => mainWindow,
      broadcastFn: broadcastToAllWindows,
      getCloudContext: () => ({
        enabled: cloudSyncState.enabled,
        projectId: cloudSyncState.projectId,
        databaseId: cloudSyncState.databaseId,
        credentials: cloudSyncState.credentials,
        branchName: 'BAUNG - OKI',
        plantCode: 'TICKETING',
      }),
    });
    // Aplikasi Admin Ticketing tidak membutuhkan serial COM/Arduino atau Mimic Window layar 2
    createMainWindow();
  } else {
    setupSerialPortHandlers();
    setupScaleIndicatorIpcHandlers();
    setupArduinoNativeIpcHandlers();
    setupCloudSyncIpcHandlers();
    setupArchiveStorageIpcHandlers();
    setupLicenseIpcHandlers();
    setupTelegramBotIpcHandlers();
    setupDataVaultIpcHandlers({
      app,
      ipcMain,
      dialog,
      shell,
      appType: 'HMI',
      getMainWindow: () => mainWindow,
      broadcastFn: broadcastToAllWindows,
      getCloudContext: () => ({
        enabled: cloudSyncState.enabled,
        projectId: cloudSyncState.projectId,
        databaseId: cloudSyncState.databaseId,
        credentials: cloudSyncState.credentials,
        branchName: (cloudSyncState.lastSummary && cloudSyncState.lastSummary.branchName) || 'BAUNG - OKI',
        plantCode: (cloudSyncState.lastSummary && cloudSyncState.lastSummary.bpCode) || 'BP-01',
      }),
    });
    createMainWindow();
    createMimicWindow();
  }

  // Pantau jika ada monitor ke-2 dipasang/dilepas secara dinamis
  screen.on('display-added', () => {
    broadcastToAllWindows('displays:changed', screen.getAllDisplays().length);
  });
  screen.on('display-removed', () => {
    broadcastToAllWindows('displays:changed', screen.getAllDisplays().length);
  });
});

app.on('before-quit', async () => {
  if (powerSaveBlockerId !== null && powerSaveBlocker.isStarted(powerSaveBlockerId)) {
    try {
      powerSaveBlocker.stop(powerSaveBlockerId);
    } catch {}
  }
  if (!isTicketingElectronApp) {
    stopTelegramPolling();
    await closeAllNativeSerialPortsForExit();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (mainWindow === null) {
    createMainWindow();
  }
  if (!isTicketingElectronApp && mimicWindow === null) {
    createMimicWindow();
  }
});
