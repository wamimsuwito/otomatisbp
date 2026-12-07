const { app, BrowserWindow, Menu, ipcMain, screen, session } = require('electron');
const path = require('path');
const express = require('express');
const http = require('http');
const WebSocket = require('ws');

// ============================================================================
// 1. LOCAL EXPRESS & WEBSOCKET HUB SERVER (PORT 3001)
//    Mendukung Dual-Monitor Mimic, Tablet Remote LAN & Sinkronisasi Arduino Mega 2560 USB
// ============================================================================
const localApp = express();
localApp.use(express.json());
localApp.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
const localServer = http.createServer(localApp);
const localWss = new WebSocket.Server({ server: localServer });

let localClients = [];
let mainWindow = null;
let mimicWindow = null;

// Cache state terbaru di Main Process agar Window 2 selalu mendapat sinkronisasi instan saat dibuka
let latestPlantState = {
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
  batchingMode: 'MANUAL',
  operationMode: 'SIMULASI',
  productionState: 'IDLE',
  hardwareButtons: {}
};

// Helper: Kirim pesan IPC ke kedua window secara bersamaan tanpa delay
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

localWss.on('connection', (ws) => {
  ws._isHmiHost = false;
  localClients.push(ws);

  // Kirim state cache terbaru seketika agar HP Android / Tablet langsung sinkron saat konek
  try {
    ws.send(JSON.stringify({ type: 'STATE_UPDATE', states: latestPlantState }));
  } catch (e) {}

  localClients.forEach((c) => {
    if (c !== ws && c.readyState === WebSocket.OPEN) {
      c.send(JSON.stringify({ type: 'REQUEST_STATE' }));
    }
  });
  sendToWindow(mainWindow, 'hmi:request-state', {});

  ws.on('message', (message) => {
    try {
      const raw = message.toString();
      const data = JSON.parse(raw);

      // Catat client HMI utama yang mengirim STATE_UPDATE & simpan state terbaru
      if (data.type === 'STATE_UPDATE' && data.states && typeof data.states === 'object') {
        ws._isHmiHost = true;
        latestPlantState = { ...latestPlantState, ...data.states };
      }

      // Deteksi input hardware / tombol panel via bridge WebSocket lokal
      if (data.type === 'HARDWARE_INPUT' || data.btn !== undefined || data.estop !== undefined) {
        handleHardwareInputSignal(data, 'arduino-usb');
      }

      // Relay ke klien WebSocket lainnya (Android / Tablet / browser preview)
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
        'UPDATE_BATCH_CONFIG'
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
    localClients = localClients.filter((c) => c !== ws);
  });

  ws.on('error', () => {});
});

const builtDistPath = path.join(__dirname, 'dist');
localApp.use(express.static(builtDistPath));

// Endpoint HTTP status & health-check untuk Android / Tablet LAN
localApp.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    port: 3001,
    wsClients: localClients.length,
    hmiConnected: hasActiveHmiWsHost() || !!mainWindow,
    timestamp: Date.now()
  });
});

localApp.get('/api/state', (_req, res) => {
  res.json({ ok: true, states: latestPlantState });
});

// Endpoint HTTP opsional bagi bridge serial lokal jika mengirim sinyal via HTTP POST
localApp.post('/api/hardware/input', (req, res) => {
  handleHardwareInputSignal(req.body, 'hardware-http');
  res.json({ ok: true, deliveredTo: [!!mainWindow, !!mimicWindow] });
});

localApp.get('/api/local-ip', (req, res) => {
  const os = require('os');
  const interfaces = os.networkInterfaces();
  const addresses = [];
  try {
    for (const k in interfaces) {
      for (const k2 in interfaces[k]) {
        const address = interfaces[k][k2];
        if (address.family === 'IPv4' && !address.internal) {
          addresses.push(address.address);
        }
      }
    }
  } catch (e) {
    console.error('Failed to get local IPs:', e);
  }
  res.json({ ips: addresses });
});

localApp.get('/tablet', (req, res) => {
  res.sendFile(path.join(builtDistPath, 'index.html'));
});

localApp.get('/mimic', (req, res) => {
  res.sendFile(path.join(builtDistPath, 'index.html'));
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
    x,
    y,
    width: Math.min(1920, width),
    height: Math.min(1080, height),
    fullscreen: true,
    frame: false,
    movable: true,
    resizable: true,
    title: 'PT. Farika Riau Perkasa - SCADA Eksekusi & Monitoring (Layar 1)',
    icon: path.join(__dirname, process.platform === 'win32' ? 'build/icon.ico' : 'build/icon.png'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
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

// Aksi kontrol manual dari Layar 2 (Mimic Panel) -> diteruskan ke Layar 1 untuk eksekusi & relai
ipcMain.on('mimic:control-action', (_event, actionPayload) => {
  sendToWindow(mainWindow, 'hmi:remote-action', actionPayload);
});

// Sinyal input hardware (dari Arduino Mega 2560 USB Serial) -> broadcast ke KEDUA layar serentak
ipcMain.on('hardware:button-event', (_event, hardwarePayload) => {
  handleHardwareInputSignal(hardwarePayload, 'arduino-usb');
});

// Pilihan USB Serial Port untuk Arduino Mega 2560 di Electron
let preferredSerialPortName = '';
let pendingSerialPortCallback = null;

ipcMain.on('serial:set-preferred-port', (_event, portName) => {
  preferredSerialPortName = typeof portName === 'string' ? portName.trim() : '';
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

ipcMain.on('restart-app', () => {
  app.relaunch();
  app.exit(0);
});

ipcMain.on('shutdown-app', () => {
  app.quit();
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

          for (const frame of frames) {
            const parsed = parseSgw3015sFrameMain(frame);
            const now = Date.now();
            entry.rawFrame = parsed.rawFrame;
            entry.overload = parsed.overload;
            entry.stable = parsed.stable;
            entry.lastUpdated = now;

            if (parsed.overload) {
              entry.error = `OVERLOAD/ERROR (${parsed.rawFrame})`;
              broadcastScaleStatus(ch);
              if (now - entry.lastLogTime >= 2000) {
                entry.lastLogTime = now;
                broadcastScaleLog(ch, `Peringatan indikator ${targetPort}: ${parsed.rawFrame}`, 'warning');
              }
              continue;
            }

            if (parsed.valid && parsed.weightKg !== null) {
              entry.weight = parsed.weightKg;
              entry.rawWeightKg = parsed.rawWeightKg;
              entry.error = null;
              broadcastScaleStatus(ch);
              broadcastToAllWindows('scale:telemetry-update', {
                channel: ch,
                [ch]: parsed.weightKg,
                weight: parsed.weightKg,
                rawWeightKg: parsed.rawWeightKg,
                stable: parsed.stable,
                overload: false,
                rawFrame: parsed.rawFrame,
                port: targetPort,
                timestamp: now
              });
              if (now - entry.lastLogTime >= 3000) {
                entry.lastLogTime = now;
                broadcastScaleLog(
                  ch,
                  `RX ${targetPort}: ${parsed.weightKg.toFixed(1)} kg (${parsed.stable === true ? 'ST' : parsed.stable === false ? 'US' : 'RAW'}) [${parsed.rawFrame}]`,
                  'rx'
                );
              }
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

app.on('ready', () => {
  Menu.setApplicationMenu(null);
  setupSerialPortHandlers();
  setupScaleIndicatorIpcHandlers();
  createMainWindow();
  createMimicWindow();

  // Pantau jika ada monitor ke-2 dipasang/dilepas secara dinamis
  screen.on('display-added', () => {
    broadcastToAllWindows('displays:changed', screen.getAllDisplays().length);
  });
  screen.on('display-removed', () => {
    broadcastToAllWindows('displays:changed', screen.getAllDisplays().length);
  });
});

app.on('before-quit', async () => {
  for (const ch of SCALE_CHANNELS) {
    scaleConnections[ch].manualDisconnect = true;
    await closeScalePortOnly(scaleConnections[ch]);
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
  if (mimicWindow === null) {
    createMimicWindow();
  }
});
