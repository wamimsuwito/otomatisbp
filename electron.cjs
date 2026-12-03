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

localWss.on('connection', (ws) => {
  localClients.push(ws);

  localClients.forEach((c) => {
    if (c !== ws && c.readyState === WebSocket.OPEN) {
      c.send(JSON.stringify({ type: 'REQUEST_STATE' }));
    }
  });

  ws.on('message', (message) => {
    try {
      const raw = message.toString();
      const data = JSON.parse(raw);

      // Deteksi input hardware / tombol panel via bridge WebSocket lokal
      if (data.type === 'HARDWARE_INPUT' || data.btn !== undefined || data.estop !== undefined) {
        handleHardwareInputSignal(data, 'arduino-usb');
      }

      // Relay ke klien WebSocket lainnya (Tablet / browser preview)
      localClients.forEach((c) => {
        if (c !== ws && c.readyState === WebSocket.OPEN) {
          c.send(JSON.stringify(data));
        }
      });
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

// Sinkronisasi state dari Layar 1 ke Main Process & diteruskan ke Layar 2
ipcMain.on('hmi:sync-state', (_event, statePayload) => {
  if (statePayload && typeof statePayload === 'object') {
    latestPlantState = { ...latestPlantState, ...statePayload };
    sendToWindow(mimicWindow, 'hmi:state-updated', latestPlantState);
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

app.on('ready', () => {
  Menu.setApplicationMenu(null);
  setupSerialPortHandlers();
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
