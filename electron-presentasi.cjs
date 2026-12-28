// electron-presentasi.cjs
// Dedicated Electron Main Process khusus untuk aplikasi desktop PORTABLE:
// "Presentasi Batching Plant FRP" (Tanpa Installer, Tanpa SerialPort/Arduino/Lisensi)
// Bisa langsung dibuka berdampingan dengan HMI .exe pada PC yang sama (sinkron via Port 3001).
const { app, BrowserWindow, Menu, screen, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

if (process.platform === 'win32' && typeof app.setAppUserModelId === 'function') {
  app.setAppUserModelId('com.farikariauperkasa.presentasi');
}

// Izinkan chime & panggilan suara PA perempuan Bahasa Indonesia langsung berbunyi tanpa perlu klik dulu
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
}

let mainWindow = null;

function setupPresentationIpcHandlers() {
  ipcMain.on('enter-fullscreen', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setFullScreen(true);
  });
  ipcMain.on('exit-fullscreen', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setFullScreen(false);
  });
  ipcMain.on('toggle-fullscreen', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    }
  });
  ipcMain.handle('is-fullscreen', () => {
    return Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isFullScreen());
  });
}

function createPresentationWindow() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const workArea = primaryDisplay.workArea;
  const winWidth = Math.min(1600, Math.max(1180, workArea.width - 24));
  const winHeight = Math.min(920, Math.max(680, workArea.height - 24));
  const posX = workArea.x + Math.round((workArea.width - winWidth) / 2);
  const posY = workArea.y + Math.round((workArea.height - winHeight) / 2);

  const iconCandidate = path.join(
    __dirname,
    process.platform === 'win32' ? 'build/icon.ico' : 'build/icon.png'
  );

  mainWindow = new BrowserWindow({
    x: posX,
    y: posY,
    width: winWidth,
    height: winHeight,
    minWidth: 960,
    minHeight: 580,
    fullscreen: false,
    fullscreenable: true,
    frame: true,
    minimizable: true,
    maximizable: true,
    resizable: true,
    autoHideMenuBar: true,
    title: 'Presentasi Batching Plant FRP — PT. Farika Riau Perkasa',
    ...(fs.existsSync(iconCandidate) ? { icon: iconCandidate } : {}),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload-presentasi.cjs'),
      backgroundThrottling: false
    },
    backgroundColor: '#070d19',
    show: false
  });

  // Pintasan keyboard profesional untuk presenter: F11 (layar penuh), Esc (keluar layar penuh)
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') {
      event.preventDefault();
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    } else if (input.key === 'Escape' && mainWindow.isFullScreen()) {
      event.preventDefault();
      mainWindow.setFullScreen(false);
    }
  });

  mainWindow.on('enter-full-screen', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('fullscreen-changed', true);
    }
  });
  mainWindow.on('leave-full-screen', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('fullscreen-changed', false);
    }
  });

  const devUrl = process.env.PRESENTASI_DEV_URL;
  const standaloneHtml = path.join(__dirname, 'dist-presentasi', 'index.html');
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else if (fs.existsSync(standaloneHtml)) {
    mainWindow.loadFile(standaloneHtml);
  } else {
    mainWindow.loadURL('http://localhost:3004/?mode=presentasi');
  }

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.maximize();
    mainWindow.show();
    mainWindow.focus();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  setupPresentationIpcHandlers();
  createPresentationWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createPresentationWindow();
  });
});

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
