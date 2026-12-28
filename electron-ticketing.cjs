// electron-ticketing.cjs
// Dedicated Electron Main Process khusus untuk aplikasi desktop "FRP Admin Ticketing".
// Terpisah 100% dari aplikasi HMI Operator: hanya membuka 1 jendela normal (bukan fullscreen,
// bisa di-minimize/maximize/close) tanpa jendela Mimic layar ke-2 dan tanpa modul serial Arduino.
const { app, BrowserWindow, Menu, screen, ipcMain, safeStorage, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const https = require('https');
const os = require('os');
const crypto = require('crypto');
const { setupDataVaultIpcHandlers } = require('./electron-data-vault.cjs');

if (process.platform === 'win32' && typeof app.setAppUserModelId === 'function') {
  app.setAppUserModelId('com.farikariauperkasa.frpadminticketing');
}

// Cegah membuka 2 aplikasi Admin Ticketing sekaligus saat shortcut diklik ulang
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
}

let mainWindow = null;

function createTicketingWindow() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const workArea = primaryDisplay.workArea;

  // Ukuran jendela desktop normal (tidak langsung fullscreen, tombol Minimize/Maximize/Close aktif)
  const winWidth = Math.min(1366, Math.max(1024, workArea.width - 60));
  const winHeight = Math.min(820, Math.max(640, workArea.height - 60));
  const posX = workArea.x + Math.round((workArea.width - winWidth) / 2);
  const posY = workArea.y + Math.round((workArea.height - winHeight) / 2);

  mainWindow = new BrowserWindow({
    x: posX,
    y: posY,
    width: winWidth,
    height: winHeight,
    minWidth: 1024,
    minHeight: 620,
    fullscreen: false,
    fullscreenable: true,
    frame: true,
    minimizable: true,
    maximizable: true,
    resizable: true,
    movable: true,
    autoHideMenuBar: true,
    title: 'FRP Admin Ticketing - Dispatch & Kontrol Jalur Batching Plant',
    icon: path.join(__dirname, process.platform === 'win32' ? 'build/icon.ico' : 'build/icon.png'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
    backgroundColor: '#070b13',
    show: false,
  });

  const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;
  if (isDev) {
    mainWindow.loadURL('http://localhost:3002/?app=ticketing');
  } else {
    mainWindow.loadFile(path.join(__dirname, 'dist-ticketing-web', 'index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.show();
    mainWindow.focus();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// ============================================================================
// BOT TELEGRAM KHUSUS FRP ADMIN TICKETING (HYBRID INTERNET + LAN OFFLINE-FIRST)
// Terpisah 100% dari Bot Telegram HMI (file config & IPC channel berbeda).
// Jika internet mati, koneksi gagal secara senyap dan LAN tetap 100% normal.
// ============================================================================
const TICKETING_TG_CONFIG_FILENAME = 'frp_ticketing_telegram_bot.json';
const DEFAULT_TICKETING_TG_CONFIG = {
  enabled: false,
  botToken: '',
  botUsername: '',
  botAddress: '',
  whitelist: [],
  autoNotify: true,
  requireExplicitBpWhenMultiBp: false,
};

let ttgConfig = { ...DEFAULT_TICKETING_TG_CONFIG, whitelist: [] };
let ttgPollSessionId = 0;
let ttgPollStartedAtMs = 0;
let ttgServerClockOffsetMs = 0;
let ttgHasServerClock = false;
let ttgInitialBacklogChecked = false;
let ttgPollReq = null;
let ttgPollTimer = null;
let ttgLastUpdateId = 0;
let ttgDiscoveredSenders = [];
let ttgActivityLogs = [];
let ttgBotStatus = {
  state: 'OFF', // 'OFF' | 'CONNECTING' | 'CONNECTED' | 'ERROR'
  botUsername: '',
  botFirstName: '',
  botAddress: '',
  lastError: null,
  lastPollAt: null,
};

function getTicketingTgConfigPath() {
  return path.join(app.getPath('userData'), TICKETING_TG_CONFIG_FILENAME);
}

function normalizeBotAddress(usernameOrAddress) {
  const raw = String(usernameOrAddress || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  const cleanUser = raw.replace(/^@+/, '').replace(/^t\.me\//i, '').trim();
  return cleanUser ? `https://t.me/${cleanUser}` : '';
}

function sanitizeTicketingTgConfig(input) {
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
  const cleanUsername = String(src.botUsername || '').trim();
  const cleanAddress = String(src.botAddress || '').trim() || normalizeBotAddress(cleanUsername);
  return {
    enabled: Boolean(src.enabled),
    botToken: String(src.botToken || '').trim(),
    botUsername: cleanUsername,
    botAddress: cleanAddress,
    whitelist: cleanWhitelist,
    autoNotify: src.autoNotify !== false,
    requireExplicitBpWhenMultiBp: Boolean(src.requireExplicitBpWhenMultiBp),
  };
}

function loadTicketingTgConfigFromDisk() {
  try {
    const filePath = getTicketingTgConfigPath();
    if (!fs.existsSync(filePath)) {
      ttgConfig = { ...DEFAULT_TICKETING_TG_CONFIG, whitelist: [] };
      return ttgConfig;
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
    ttgConfig = sanitizeTicketingTgConfig({ ...raw, botToken });
  } catch (err) {
    console.warn('[TicketingTelegram] Gagal membaca konfigurasi:', err?.message || err);
    ttgConfig = { ...DEFAULT_TICKETING_TG_CONFIG, whitelist: [] };
  }
  return ttgConfig;
}

function saveTicketingTgConfigToDisk(nextCfg) {
  const clean = sanitizeTicketingTgConfig(nextCfg);
  const toWrite = {
    enabled: clean.enabled,
    botUsername: clean.botUsername,
    botAddress: clean.botAddress,
    whitelist: clean.whitelist,
    autoNotify: clean.autoNotify,
    requireExplicitBpWhenMultiBp: clean.requireExplicitBpWhenMultiBp,
  };
  if (clean.botToken) {
    if (safeStorage && safeStorage.isEncryptionAvailable()) {
      toWrite.encryptedBotToken = safeStorage.encryptString(clean.botToken).toString('base64');
    } else {
      toWrite.botToken = clean.botToken;
    }
  }
  const filePath = getTicketingTgConfigPath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(toWrite, null, 2), 'utf8');
  ttgConfig = clean;
  return ttgConfig;
}

function emitToTicketingWindow(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.webContents.send(channel, payload);
    } catch {
      // ignore if window is closing
    }
  }
}

function broadcastTicketingTgStatus() {
  emitToTicketingWindow('ticketing-telegram:status-update', {
    status: { ...ttgBotStatus },
    discoveredSenders: [...ttgDiscoveredSenders],
    activityLogs: [...ttgActivityLogs],
  });
}

function appendTicketingTgLog(direction, chatId, senderName, text, status = 'INFO') {
  const entry = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    direction, // 'IN' | 'OUT' | 'SYSTEM'
    chatId: String(chatId || ''),
    senderName: String(senderName || ''),
    text: String(text || '').slice(0, 500),
    status, // 'OK' | 'REJECTED' | 'ERROR' | 'INFO'
  };
  ttgActivityLogs.unshift(entry);
  if (ttgActivityLogs.length > 100) ttgActivityLogs = ttgActivityLogs.slice(0, 100);
  broadcastTicketingTgStatus();
}

function recordDiscoveredTicketingTgSender(chatId, name, username, lastText) {
  const idStr = String(chatId || '').trim();
  if (!idStr) return;
  const filtered = ttgDiscoveredSenders.filter((s) => s.chatId !== idStr);
  filtered.unshift({
    chatId: idStr,
    name: String(name || 'Pengirim').slice(0, 60),
    username: String(username || '').slice(0, 50),
    lastText: String(lastText || '').slice(0, 120),
    seenAt: new Date().toISOString(),
  });
  ttgDiscoveredSenders = filtered.slice(0, 20);
  emitToTicketingWindow('ticketing-telegram:discovered-sender', ttgDiscoveredSenders);
  broadcastTicketingTgStatus();
}

function sanitizeTelegramTokenForPath(botToken) {
  return String(botToken || '')
    .trim()
    .replace(/[^0-9A-Za-z:_-]/g, '');
}

function ticketingTelegramApiRequest(botToken, method, bodyObj = null, timeoutMs = 35000, onReqCreated = null) {
  return new Promise((resolve, reject) => {
    const cleanToken = sanitizeTelegramTokenForPath(botToken);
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
          ttgServerClockOffsetMs = srvMs - Date.now();
          ttgHasServerClock = true;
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

async function sendTicketingTelegramMessage(chatId, text, tokenOverride = null) {
  const token = String(tokenOverride || ttgConfig.botToken || '').trim();
  const targetId = String(chatId || '').trim();
  if (!token || !targetId || !text) {
    return { ok: false, error: 'Token, Chat ID, atau pesan kosong.' };
  }
  try {
    await ticketingTelegramApiRequest(
      token,
      'sendMessage',
      {
        chat_id: targetId,
        text: String(text).slice(0, 3900),
      },
      15000
    );
    appendTicketingTgLog('OUT', targetId, 'Bot Ticketing', String(text), 'OK');
    return { ok: true, error: null };
  } catch (err) {
    const errMsg = err?.message || String(err);
    appendTicketingTgLog('OUT', targetId, 'Bot Ticketing', `Gagal kirim: ${errMsg}`, 'ERROR');
    return { ok: false, error: errMsg };
  }
}

async function broadcastTicketingTelegramWhitelist(text) {
  if (!ttgConfig.enabled || !ttgConfig.botToken || !ttgConfig.autoNotify) {
    return { ok: false, sentCount: 0, skipped: true };
  }
  const list = Array.isArray(ttgConfig.whitelist) ? ttgConfig.whitelist : [];
  if (list.length === 0) {
    return { ok: false, sentCount: 0, skipped: true };
  }
  let sentCount = 0;
  for (const entry of list) {
    if (!entry || !entry.chatId) continue;
    const res = await sendTicketingTelegramMessage(entry.chatId, text);
    if (res.ok) sentCount += 1;
  }
  return { ok: sentCount > 0, sentCount };
}

function stopTicketingTelegramPolling() {
  ttgPollSessionId += 1;
  if (ttgPollTimer) {
    clearTimeout(ttgPollTimer);
    ttgPollTimer = null;
  }
  if (ttgPollReq) {
    try {
      ttgPollReq.destroy();
    } catch {}
    ttgPollReq = null;
  }
  ttgBotStatus = {
    ...ttgBotStatus,
    state: 'OFF',
    lastError: null,
  };
  broadcastTicketingTgStatus();
}

function scheduleNextTicketingTgPoll(sessionId, delayMs) {
  if (sessionId !== ttgPollSessionId) return;
  if (ttgPollTimer) clearTimeout(ttgPollTimer);
  ttgPollTimer = setTimeout(() => {
    pollTicketingTelegramLoop(sessionId);
  }, delayMs);
}

function inferTelegramMimeType(filePathOrName, fallbackMime = 'image/jpeg') {
  const lower = String(filePathOrName || '').toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return fallbackMime || 'image/jpeg';
}

function downloadTicketingTelegramFile(botToken, fileId, preferredFileName = '', preferredMime = '') {
  return new Promise(async (resolve, reject) => {
    try {
      const cleanToken = String(botToken || '').trim();
      if (!cleanToken || !fileId) {
        reject(new Error('Token atau File ID Telegram kosong.'));
        return;
      }
      const fileInfo = await ticketingTelegramApiRequest(
        cleanToken,
        'getFile',
        { file_id: fileId },
        15000
      );
      const filePath = fileInfo && fileInfo.file_path ? String(fileInfo.file_path) : '';
      const fileSize = Number(fileInfo && fileInfo.file_size) || 0;
      if (!filePath) {
        reject(new Error('Telegram tidak mengembalikan lokasi file (file_path).'));
        return;
      }
      if (fileSize > 18 * 1024 * 1024) {
        reject(new Error('Ukuran foto/dokumen terlalu besar (maksimal 18 MB).'));
        return;
      }

      const encodedPath = filePath
        .split('/')
        .map((seg) => encodeURIComponent(seg))
        .join('/');
      const req = https.get(
        {
          hostname: 'api.telegram.org',
          port: 443,
          path: `/file/bot${sanitizeTelegramTokenForPath(cleanToken)}/${encodedPath}`,
          timeout: 30000,
        },
        (res) => {
          if (res.statusCode && res.statusCode >= 400) {
            reject(new Error(`Gagal mengunduh file dari Telegram (HTTP ${res.statusCode}).`));
            res.resume();
            return;
          }
          const chunks = [];
          let totalBytes = 0;
          res.on('data', (chunk) => {
            totalBytes += chunk.length;
            if (totalBytes > 18 * 1024 * 1024) {
              req.destroy(new Error('Ukuran file melebihi batas maksimal 18 MB.'));
              return;
            }
            chunks.push(chunk);
          });
          res.on('end', () => {
            const buf = Buffer.concat(chunks);
            const finalName = preferredFileName || path.basename(filePath) || 'jadwal_telegram.jpg';
            const mimeType =
              preferredMime && (preferredMime.startsWith('image/') || preferredMime === 'application/pdf')
                ? preferredMime
                : inferTelegramMimeType(finalName || filePath, 'image/jpeg');
            resolve({
              kind: mimeType === 'application/pdf' ? 'pdf' : 'image',
              mimeType,
              base64Data: buf.toString('base64'),
              fileName: finalName,
              sizeKb: Math.max(1, Math.round(buf.length / 1024)),
            });
          });
        }
      );

      req.on('timeout', () => {
        req.destroy(new Error('Unduhan file dari Telegram timeout.'));
      });
      req.on('error', (err) => {
        reject(err);
      });
    } catch (err) {
      reject(err);
    }
  });
}

async function handleIncomingTicketingTgUpdate(update) {
  if (!update || typeof update !== 'object') return;
  const msg = update.message || update.edited_message;
  if (!msg || !msg.chat) return;

  const hasPhoto = Array.isArray(msg.photo) && msg.photo.length > 0;
  const doc = msg.document && typeof msg.document === 'object' ? msg.document : null;
  const docMime = String((doc && doc.mime_type) || '').toLowerCase();
  const docName = String((doc && doc.file_name) || '');
  const hasSupportedDoc = Boolean(
    doc &&
      doc.file_id &&
      (docMime.startsWith('image/') ||
        docMime === 'application/pdf' ||
        /\.(jpg|jpeg|png|webp|pdf)$/i.test(docName))
  );

  const rawText = typeof msg.text === 'string' ? msg.text : typeof msg.caption === 'string' ? msg.caption : '';
  const text = rawText.trim();
  if (!text && !hasPhoto && !hasSupportedDoc) return;

  const lower = text.toLowerCase();
  const isDiscoveryOrHelp =
    !hasPhoto &&
    !hasSupportedDoc &&
    (lower.startsWith('/start') ||
      lower.startsWith('/myid') ||
      lower === 'myid' ||
      lower === 'id' ||
      lower.startsWith('/help') ||
      lower === 'bantuan');

  // Pengaman pesan lama: hanya aktif saat batch pertama setelah bot mulai, menggunakan jam SERVER Telegram
  // (bukan jam lokal Windows agar tidak pernah membuang pesan bila jam/tanggal PC berbeda!).
  // Pesan /start, /myid, bantuan, dan semua pesan real-time setelah poll pertama TIDAK pernah dibuang.
  if (!ttgInitialBacklogChecked && !isDiscoveryOrHelp && ttgHasServerClock && typeof msg.date === 'number') {
    const msgTimeMs = msg.date * 1000;
    const serverStartedMs = ttgPollStartedAtMs + ttgServerClockOffsetMs;
    if (msgTimeMs < serverStartedMs - 60000) {
      appendTicketingTgLog(
        'SYSTEM',
        String(msg.chat.id),
        'System',
        `Melewati pesan lama sebelum bot aktif: "${text.slice(0, 60)}"`,
        'INFO'
      );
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

  const whitelistEntry = (ttgConfig.whitelist || []).find(
    (w) => String(w.chatId).trim() === chatId || String(w.chatId).trim() === fromId
  );

  // Perintah /start atau /myid: selalu dibalas dengan Chat ID agar mudah didaftarkan Admin
  if (!hasPhoto && !hasSupportedDoc && (lower.startsWith('/start') || lower.startsWith('/myid') || lower === 'myid' || lower === 'id')) {
    recordDiscoveredTicketingTgSender(chatId, senderName, username, text);
    appendTicketingTgLog('IN', chatId, senderName, text, 'INFO');
    const regStatus = whitelistEntry
      ? `✅ Status: TERDAFTAR sebagai "${whitelistEntry.name}"`
      : '⚠️ Status: BELUM TERDAFTAR di Whitelist Admin Ticketing';
    const reply =
      `📋 Bot FRP Admin Ticketing Aktif\n` +
      `👤 Nama: ${senderName}${username ? ` (@${username})` : ''}\n` +
      `🆔 Chat ID Anda: ${chatId}\n` +
      `${regStatus}\n\n` +
      `Contoh perintah cepat:\n` +
      `• Kirim FOTO / PDF Jadwal → otomatis dibaca & masuk ke Jadwal Hari Ini\n` +
      `• jadwal no 1 masuk ke buka jalur\n` +
      `• jadwal no 1 buka jalur (atau tambah bp 1 / bp 2 / bp 3)\n` +
      `• jadwal no 1 produksi 3 m3 (atau tambah bp 2 / topup 1)\n` +
      `• jadwal no 2 produksi 4 m3 bp 1 (otomatis antrian jika BP sibuk)\n` +
      `• batal antrian / batal antrian no 2 / batal antrian bp 1\n` +
      `• tutup jalur no 1\n` +
      `• cek jadwal | cek buka jalur | cek status | cek bhp | bantuan`;
    await sendTicketingTelegramMessage(chatId, reply);
    return;
  }

  if (!whitelistEntry) {
    const previewLabel = hasPhoto || hasSupportedDoc ? `[FOTO/DOKUMEN] ${text}`.trim() : text;
    recordDiscoveredTicketingTgSender(chatId, senderName, username, previewLabel);
    appendTicketingTgLog('IN', chatId, senderName, `${previewLabel} [DITOLAK: TIDAK DI WHITELIST]`, 'REJECTED');
    await sendTicketingTelegramMessage(
      chatId,
      `⛔ Akses Ditolak.\nAkun Anda belum terdaftar di Whitelist FRP Admin Ticketing.\n\n` +
        `🆔 Chat ID Anda: ${chatId}\n` +
        `Silakan berikan Chat ID ini ke Admin untuk diizinkan di Halaman Admin → Pengaturan Bot Telegram.`
    );
    return;
  }

  if (!mainWindow || mainWindow.isDestroyed()) {
    await sendTicketingTelegramMessage(
      chatId,
      '⚠️ Jendela FRP Admin Ticketing sedang tidak aktif. Silakan buka aplikasi di komputer Ticketing.'
    );
    return;
  }

  // Jika pengirim mengirim FOTO atau dokumen Gambar/PDF -> unduh file lalu teruskan ke scanner Jadwal Hari Ini
  if (hasPhoto || hasSupportedDoc) {
    const targetFileId = hasPhoto
      ? msg.photo[msg.photo.length - 1].file_id
      : doc.file_id;
    const targetFileName = hasPhoto ? `jadwal_${Date.now()}.jpg` : docName || `jadwal_${Date.now()}.pdf`;
    const targetMime = hasPhoto ? 'image/jpeg' : docMime;

    appendTicketingTgLog(
      'IN',
      chatId,
      whitelistEntry.name || senderName,
      `[FOTO/DOKUMEN JADWAL] ${targetFileName}${text ? ` — "${text}"` : ''}`,
      'OK'
    );
    await sendTicketingTelegramMessage(
      chatId,
      '📥 Foto/dokumen jadwal diterima! Sedang membaca isi jadwal dan memasukkan otomatis ke Jadwal Hari Ini...'
    );

    try {
      const attachment = await downloadTicketingTelegramFile(
        ttgConfig.botToken,
        targetFileId,
        targetFileName,
        targetMime
      );
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('ticketing-telegram:incoming-command', {
          chatId,
          fromId,
          senderName: whitelistEntry.name || senderName,
          username,
          text,
          messageId: msg.message_id || 0,
          receivedAt: new Date().toISOString(),
          attachment,
        });
      }
    } catch (dlErr) {
      const errMsg = dlErr?.message || String(dlErr);
      appendTicketingTgLog('SYSTEM', chatId, 'Bot Ticketing', `Gagal unduh foto jadwal: ${errMsg}`, 'ERROR');
      await sendTicketingTelegramMessage(
        chatId,
        `⚠️ Gagal mengunduh foto/dokumen jadwal dari Telegram: ${errMsg}`
      );
    }
    return;
  }

  appendTicketingTgLog('IN', chatId, whitelistEntry.name || senderName, text, 'OK');
  mainWindow.webContents.send('ticketing-telegram:incoming-command', {
    chatId,
    fromId,
    senderName: whitelistEntry.name || senderName,
    username,
    text,
    messageId: msg.message_id || 0,
    receivedAt: new Date().toISOString(),
  });
}

async function pollTicketingTelegramLoop(sessionId) {
  if (sessionId !== ttgPollSessionId) return;
  if (!ttgConfig.enabled || !ttgConfig.botToken) {
    stopTicketingTelegramPolling();
    return;
  }

  try {
    const updates = await ticketingTelegramApiRequest(
      ttgConfig.botToken,
      'getUpdates',
      {
        offset: ttgLastUpdateId > 0 ? ttgLastUpdateId + 1 : undefined,
        timeout: 25,
        allowed_updates: ['message', 'edited_message'],
      },
      35000,
      (req) => {
        ttgPollReq = req;
      }
    );
    ttgPollReq = null;
    if (sessionId !== ttgPollSessionId) return;

    ttgBotStatus = {
      ...ttgBotStatus,
      state: 'CONNECTED',
      lastError: null,
      lastPollAt: Date.now(),
    };
    broadcastTicketingTgStatus();

    if (Array.isArray(updates) && updates.length > 0) {
      for (const upd of updates) {
        if (typeof upd.update_id === 'number' && upd.update_id >= ttgLastUpdateId) {
          ttgLastUpdateId = upd.update_id;
        }
        try {
          await handleIncomingTicketingTgUpdate(upd);
        } catch (handlerErr) {
          console.error('[TicketingTelegram] Error handle update:', handlerErr);
        }
      }
    }
    ttgInitialBacklogChecked = true;

    scheduleNextTicketingTgPoll(sessionId, 300);
  } catch (err) {
    ttgPollReq = null;
    if (sessionId !== ttgPollSessionId) return;
    const msg = err?.message || String(err);
    const isConflict = err?.statusCode === 409 || msg.includes('Conflict');
    ttgBotStatus = {
      ...ttgBotStatus,
      state: 'ERROR',
      lastError: isConflict
        ? 'Token Bot sedang dipakai di komputer/aplikasi lain (409 Conflict). Gunakan Bot Token khusus untuk FRP Admin Ticketing (berbeda dari Bot HMI)!'
        : `Offline / Koneksi Internet terganggu (${msg}). Operasi LAN lokal tetap berjalan normal.`,
    };
    broadcastTicketingTgStatus();
    scheduleNextTicketingTgPoll(sessionId, isConflict ? 10000 : 6000);
  }
}

async function startTicketingTelegramPolling() {
  stopTicketingTelegramPolling();
  if (!ttgConfig.enabled || !ttgConfig.botToken) {
    return;
  }
  const sessionId = ++ttgPollSessionId;
  ttgPollStartedAtMs = Date.now();
  ttgInitialBacklogChecked = false;
  ttgBotStatus = {
    state: 'CONNECTING',
    botUsername: ttgConfig.botUsername || '',
    botFirstName: '',
    botAddress: ttgConfig.botAddress || normalizeBotAddress(ttgConfig.botUsername),
    lastError: null,
    lastPollAt: null,
  };
  broadcastTicketingTgStatus();

  try {
    const me = await ticketingTelegramApiRequest(ttgConfig.botToken, 'getMe', null, 12000);
    if (sessionId !== ttgPollSessionId) return;
    // Pastikan tidak ada webhook lama yang memblokir mode long-polling getUpdates
    try {
      await ticketingTelegramApiRequest(
        ttgConfig.botToken,
        'deleteWebhook',
        { drop_pending_updates: false },
        10000
      );
    } catch {
      // Abaikan jika deleteWebhook gagal sementara
    }
    if (sessionId !== ttgPollSessionId) return;
    const username = me && me.username ? `@${me.username}` : '';
    const botAddress = normalizeBotAddress(username) || ttgConfig.botAddress || '';
    ttgBotStatus = {
      state: 'CONNECTED',
      botUsername: username,
      botFirstName: (me && me.first_name) || '',
      botAddress,
      lastError: null,
      lastPollAt: Date.now(),
    };
    if ((username && ttgConfig.botUsername !== username) || (botAddress && ttgConfig.botAddress !== botAddress)) {
      saveTicketingTgConfigToDisk({ ...ttgConfig, botUsername: username || ttgConfig.botUsername, botAddress });
    }
    appendTicketingTgLog('SYSTEM', '-', 'System', `Bot Telegram Ticketing terhubung (${username || 'OK'})`, 'OK');
    broadcastTicketingTgStatus();
    pollTicketingTelegramLoop(sessionId);
  } catch (err) {
    if (sessionId !== ttgPollSessionId) return;
    const errMsg = err?.message || String(err);
    ttgBotStatus = {
      ...ttgBotStatus,
      state: 'ERROR',
      lastError: `Belum terhubung ke Telegram (${errMsg}). Aplikasi tetap jalan normal secara offline/LAN dan otomatis coba sambung ulang.`,
    };
    appendTicketingTgLog('SYSTEM', '-', 'System', `Gagal sambung Telegram: ${errMsg}`, 'ERROR');
    broadcastTicketingTgStatus();
    scheduleNextTicketingTgPoll(sessionId, 8000);
  }
}

function setupTicketingTelegramIpcHandlers() {
  loadTicketingTgConfigFromDisk();
  ttgBotStatus = {
    ...ttgBotStatus,
    botUsername: ttgConfig.botUsername || '',
    botAddress: ttgConfig.botAddress || normalizeBotAddress(ttgConfig.botUsername),
  };

  ipcMain.handle('ticketing-telegram:get-config', () => {
    return {
      ok: true,
      config: { ...ttgConfig, whitelist: [...ttgConfig.whitelist] },
      status: { ...ttgBotStatus },
      discoveredSenders: [...ttgDiscoveredSenders],
      activityLogs: [...ttgActivityLogs],
    };
  });

  ipcMain.handle('ticketing-telegram:save-config', async (_event, nextConfig) => {
    try {
      const saved = saveTicketingTgConfigToDisk(nextConfig);
      if (saved.enabled && saved.botToken) {
        await startTicketingTelegramPolling();
      } else {
        stopTicketingTelegramPolling();
      }
      return {
        ok: true,
        config: { ...ttgConfig, whitelist: [...ttgConfig.whitelist] },
        status: { ...ttgBotStatus },
        discoveredSenders: [...ttgDiscoveredSenders],
        activityLogs: [...ttgActivityLogs],
      };
    } catch (err) {
      return {
        ok: false,
        error: err?.message || String(err),
        config: { ...ttgConfig, whitelist: [...ttgConfig.whitelist] },
        status: { ...ttgBotStatus },
      };
    }
  });

  ipcMain.handle('ticketing-telegram:test-connection', async (_event, tokenInput) => {
    const token = String(tokenInput || ttgConfig.botToken || '').trim();
    if (!token) {
      return { ok: false, error: 'Masukkan Bot Token dari @BotFather terlebih dahulu.' };
    }
    try {
      const me = await ticketingTelegramApiRequest(token, 'getMe', null, 12000);
      const botUsername = me && me.username ? `@${me.username}` : '';
      return {
        ok: true,
        botUsername,
        botFirstName: (me && me.first_name) || '',
        botAddress: normalizeBotAddress(botUsername),
        botId: (me && me.id) || null,
        error: null,
      };
    } catch (err) {
      return {
        ok: false,
        botUsername: '',
        botFirstName: '',
        botAddress: '',
        error: err?.message || String(err),
      };
    }
  });

  ipcMain.handle('ticketing-telegram:send-message', async (_event, payload) => {
    const { chatId, text } = payload || {};
    return sendTicketingTelegramMessage(chatId, text);
  });

  ipcMain.handle('ticketing-telegram:broadcast-whitelist', async (_event, payload) => {
    const text = typeof payload === 'string' ? payload : payload && payload.text;
    return broadcastTicketingTelegramWhitelist(text);
  });

  ipcMain.handle('ticketing-telegram:get-status', () => {
    return {
      status: { ...ttgBotStatus },
      discoveredSenders: [...ttgDiscoveredSenders],
      activityLogs: [...ttgActivityLogs],
    };
  });

  ipcMain.handle('ticketing-telegram:clear-logs', () => {
    ttgActivityLogs = [];
    broadcastTicketingTgStatus();
    return { ok: true };
  });

  ipcMain.handle('ticketing-telegram:append-log', (_event, payload) => {
    const { direction, chatId, senderName, text, status } = payload || {};
    appendTicketingTgLog(direction || 'SYSTEM', chatId || '-', senderName || 'Ticketing', text || '', status || 'INFO');
    return { ok: true };
  });

  if (ttgConfig.enabled && ttgConfig.botToken) {
    startTicketingTelegramPolling();
  }
}

// ============================================================================
// HYBRID CLOUD FIRESTORE + WI-FI LAN SYNC UNTUK APLIKASI ANDROID "FRP QC LAPANGAN"
// - Cloud Project ID: farika-batching-plant-3adc0 | Database ID: (default)
// - Firestore Collections: qc_casting_locations (write), qc_slump_sample_reports (read/write)
// - Wi-Fi LAN HTTP Server (default port 3005):
//     GET  /api/qc/locations?date=YYYY-MM-DD  (juga dipakai Ping/Test Koneksi Android)
//     POST /api/qc/slump-sample-reports       (menerima kiriman laporan + foto dari Android)
//     GET  /api/qc/health
// ============================================================================
const QC_DEFAULT_FIREBASE_PROJECT_ID = 'farika-batching-plant-3adc0';
const QC_DEFAULT_FIRESTORE_DATABASE_ID = '(default)';
const QC_DEFAULT_LAN_PORT = 3005;
const QC_GOOGLE_OAUTH_HOST = 'oauth2.googleapis.com';
const QC_GOOGLE_OAUTH_PATH = '/token';
const QC_FIRESTORE_API_HOST = 'firestore.googleapis.com';
const QC_SYNC_CONFIG_FILENAME = 'ticketing-qc-sync-config.json';
const QC_LAN_LOCATIONS_FILENAME = 'ticketing-qc-lan-locations.json';
const QC_LAN_REPORTS_FILENAME = 'ticketing-qc-lan-reports.json';
const QC_DROP_IN_SERVICE_ACCOUNT = 'firebase-service-account.json';

let qcSyncState = {
  cloudEnabled: true,
  projectId: process.env.FIREBASE_PROJECT_ID || QC_DEFAULT_FIREBASE_PROJECT_ID,
  databaseId: process.env.FIREBASE_DATABASE_ID || QC_DEFAULT_FIRESTORE_DATABASE_ID,
  branchName: 'BAUNG - OKI',
  companyName: 'PT FARIKA RIAU PERKASA',
  siteName: 'Site batching plant Baung - OKI',
  source: 'none', // 'userData' | 'env' | 'file' | 'hmi_shared' | 'none'
  credentials: null, // { client_email, private_key, project_id }
  tokenCache: { accessToken: null, expiresAt: 0 },
  lanEnabled: true,
  lanPort: QC_DEFAULT_LAN_PORT,
  lanRunning: false,
  lanError: null,
  lastCloudPushAt: null,
  lastCloudPushOk: null,
  lastCloudPushCount: 0,
  lastCloudPullAt: null,
  lastCloudPullOk: null,
  lastCloudPullCount: 0,
  lastCloudPullOtherBranchCount: 0,
  lastCloudError: null,
  lastLanReportAt: null,
  lastBranchRegisteredAt: null,
  lastBranchRegisteredOk: null,
  lastBranchRegisteredSig: '',
  lastBranchRegisteredMs: 0,
};

function qcNormalizeBranchDisplay(raw) {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

function qcNormalizeBranchCompareKey(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '');
}

function qcBuildBranchSlug(raw) {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return (cleaned || 'DEFAULT').slice(0, 32);
}

function qcIsReportForActiveBranch(report, activeBranchName, localLocationsForDate) {
  const activeKey = qcNormalizeBranchCompareKey(activeBranchName);
  if (!activeKey) return true;
  const reportKey = qcNormalizeBranchCompareKey(report?.branchName);
  if (reportKey) {
    return reportKey === activeKey;
  }
  // Laporan lama tanpa branchName hanya diterima jika locationKey-nya milik lokasi PC ini
  const locKey = String(report?.locationKey || '').trim();
  if (!locKey || !Array.isArray(localLocationsForDate) || localLocationsForDate.length === 0) {
    return false;
  }
  return localLocationsForDate.some((loc) => loc && loc.locationKey === locKey);
}

let qcLanHttpServer = null;
// Map operationalDate ("YYYY-MM-DD") -> Array<QcCastingLocationPayload>
let qcLanLocationsByDate = {};
// Array<QcSlumpSampleReportPayload> diterima via LAN (persisted ke userData)
let qcLanReportsList = [];

function getQcSyncConfigPath() {
  return path.join(app.getPath('userData'), QC_SYNC_CONFIG_FILENAME);
}

function getQcLanLocationsPath() {
  return path.join(app.getPath('userData'), QC_LAN_LOCATIONS_FILENAME);
}

function getQcLanReportsPath() {
  return path.join(app.getPath('userData'), QC_LAN_REPORTS_FILENAME);
}

function qcIsValidProjectId(val) {
  return typeof val === 'string' && /^[a-zA-Z0-9-]{4,80}$/.test(val.trim());
}

function qcIsValidDatabaseId(val) {
  return typeof val === 'string' && /^(\(default\)|[a-zA-Z0-9-]{3,100})$/.test(val.trim());
}

function qcSanitizeFirestoreId(raw, fallback) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_.\-]+/g, '_')
    .slice(0, 110);
  return cleaned || fallback;
}

function qcBase64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function qcEncryptSecret(plainText) {
  try {
    if (safeStorage && typeof safeStorage.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable()) {
      return {
        encrypted: true,
        value: safeStorage.encryptString(plainText).toString('base64'),
      };
    }
  } catch {
    // fallback base64
  }
  return {
    encrypted: false,
    value: Buffer.from(plainText, 'utf8').toString('base64'),
  };
}

function qcDecryptSecret(payload) {
  if (!payload || typeof payload.value !== 'string') return '';
  const buf = Buffer.from(payload.value, 'base64');
  if (payload.encrypted) {
    if (!safeStorage || typeof safeStorage.decryptString !== 'function') {
      throw new Error('safeStorage decrypt tidak tersedia.');
    }
    return safeStorage.decryptString(buf);
  }
  return buf.toString('utf8');
}

function qcParseServiceAccount(rawInput) {
  let obj = rawInput;
  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (!trimmed) throw new Error('JSON Service Account kosong.');
    try {
      obj = JSON.parse(trimmed);
    } catch {
      try {
        obj = JSON.parse(Buffer.from(trimmed, 'base64').toString('utf8'));
      } catch {
        throw new Error('Format JSON Service Account tidak valid.');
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
  const privateKey = (typeof obj.private_key === 'string' ? obj.private_key : '').replace(/\\n/g, '\n').trim();
  const projectId = typeof obj.project_id === 'string' ? obj.project_id.trim() : '';

  if (!clientEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clientEmail)) {
    throw new Error('Field "client_email" tidak valid.');
  }
  if (!privateKey.includes('-----BEGIN') || !privateKey.includes('PRIVATE KEY-----')) {
    throw new Error('Field "private_key" tidak valid.');
  }
  return {
    client_email: clientEmail,
    private_key: privateKey,
    project_id: qcIsValidProjectId(projectId) ? projectId : QC_DEFAULT_FIREBASE_PROJECT_ID,
  };
}

function getLocalLanIpv4List() {
  const ips = [];
  try {
    const ifaces = os.networkInterfaces();
    for (const entries of Object.values(ifaces)) {
      if (!Array.isArray(entries)) continue;
      for (const info of entries) {
        if (info && info.family === 'IPv4' && !info.internal && info.address) {
          ips.push(info.address);
        }
      }
    }
  } catch {
    // ignore
  }
  return ips;
}

function getQcSyncPublicStatus() {
  const ips = getLocalLanIpv4List();
  const port = qcSyncState.lanPort || QC_DEFAULT_LAN_PORT;
  const localUrls = ips.map((ip) => `http://${ip}:${port}`);
  if (localUrls.length === 0) {
    localUrls.push(`http://127.0.0.1:${port}`);
  }
  return {
    supported: true,
    cloudConfigured: Boolean(qcSyncState.credentials && qcSyncState.credentials.private_key),
    cloudEnabled: Boolean(qcSyncState.cloudEnabled),
    source: qcSyncState.source,
    projectId: qcSyncState.projectId,
    databaseId: qcSyncState.databaseId,
    branchName: qcSyncState.branchName,
    branchSlug: qcBuildBranchSlug(qcSyncState.branchName),
    clientEmail: qcSyncState.credentials?.client_email || '',
    lanEnabled: Boolean(qcSyncState.lanEnabled),
    lanPort: port,
    lanRunning: Boolean(qcSyncState.lanRunning),
    lanError: qcSyncState.lanError,
    localUrls,
    lanReportsCount: qcLanReportsList.length,
    lastCloudPushAt: qcSyncState.lastCloudPushAt,
    lastCloudPushOk: qcSyncState.lastCloudPushOk,
    lastCloudPushCount: qcSyncState.lastCloudPushCount,
    lastCloudPullAt: qcSyncState.lastCloudPullAt,
    lastCloudPullOk: qcSyncState.lastCloudPullOk,
    lastCloudPullCount: qcSyncState.lastCloudPullCount,
    lastCloudPullOtherBranchCount: qcSyncState.lastCloudPullOtherBranchCount || 0,
    lastCloudError: qcSyncState.lastCloudError,
    lastLanReportAt: qcSyncState.lastLanReportAt,
    lastBranchRegisteredAt: qcSyncState.lastBranchRegisteredAt,
    lastBranchRegisteredOk: qcSyncState.lastBranchRegisteredOk,
  };
}

function broadcastQcSyncStatus() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('qcSync:status-updated', getQcSyncPublicStatus());
  }
}

function broadcastQcLanReportReceived(report) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('qcSync:report-received', report);
  }
}

function loadQcLanDiskCaches() {
  try {
    const locPath = getQcLanLocationsPath();
    if (fs.existsSync(locPath)) {
      const parsed = JSON.parse(fs.readFileSync(locPath, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        qcLanLocationsByDate = parsed;
      }
    }
  } catch {
    qcLanLocationsByDate = {};
  }

  try {
    const repPath = getQcLanReportsPath();
    if (fs.existsSync(repPath)) {
      const parsed = JSON.parse(fs.readFileSync(repPath, 'utf8'));
      if (Array.isArray(parsed)) {
        qcLanReportsList = parsed;
      }
    }
  } catch {
    qcLanReportsList = [];
  }
}

function saveQcLanLocationsDisk() {
  try {
    fs.writeFileSync(getQcLanLocationsPath(), JSON.stringify(qcLanLocationsByDate, null, 2), 'utf8');
  } catch {
    // ignore
  }
}

function saveQcLanReportsDisk() {
  try {
    fs.writeFileSync(getQcLanReportsPath(), JSON.stringify(qcLanReportsList), 'utf8');
  } catch {
    // ignore
  }
}

function getExternalQcSyncConfigPaths() {
  const list = [];
  if (process.platform === 'win32') {
    if (fs.existsSync('D:\\')) {
      list.push(path.join('D:\\', 'FRP_DATABASE', 'TICKETING', QC_SYNC_CONFIG_FILENAME));
    }
    const programData = process.env.ProgramData || 'C:\\ProgramData';
    list.push(path.join(programData, 'FRP_DataVault', QC_SYNC_CONFIG_FILENAME));
    list.push(path.join('C:\\', 'FRP_DATABASE', 'TICKETING', QC_SYNC_CONFIG_FILENAME));
  } else {
    list.push(path.join(os.homedir(), 'FRP_DATABASE', 'TICKETING', QC_SYNC_CONFIG_FILENAME));
  }
  return Array.from(new Set(list));
}

function loadQcSyncConfigFromDiskOrEnv() {
  qcSyncState.tokenCache = { accessToken: null, expiresAt: 0 };

  // 1. Baca config tersimpan di userData Ticketing ATAU cermin di luar %APPDATA% (Drive D: / ProgramData)
  const configCandidates = [getQcSyncConfigPath(), ...getExternalQcSyncConfigPaths()];
  for (const cfgPath of configCandidates) {
    try {
      if (fs.existsSync(cfgPath)) {
        const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
        if (typeof parsed.cloudEnabled === 'boolean') qcSyncState.cloudEnabled = parsed.cloudEnabled;
        if (qcIsValidProjectId(parsed.projectId)) qcSyncState.projectId = parsed.projectId.trim();
        if (qcIsValidDatabaseId(parsed.databaseId)) qcSyncState.databaseId = parsed.databaseId.trim();
        if (typeof parsed.branchName === 'string' && parsed.branchName.trim()) {
          qcSyncState.branchName = qcNormalizeBranchDisplay(parsed.branchName);
        }
        if (typeof parsed.lanEnabled === 'boolean') qcSyncState.lanEnabled = parsed.lanEnabled;
        if (Number.isInteger(parsed.lanPort) && parsed.lanPort >= 1024 && parsed.lanPort <= 65535) {
          qcSyncState.lanPort = parsed.lanPort;
        }
        if (parsed.clientEmail && parsed.privateKeyPayload) {
          const decryptedKey = qcDecryptSecret(parsed.privateKeyPayload);
          qcSyncState.credentials = qcParseServiceAccount({
            type: 'service_account',
            client_email: parsed.clientEmail,
            private_key: decryptedKey,
            project_id: qcSyncState.projectId,
          });
          qcSyncState.source = 'userData';
          qcSyncState.lastCloudError = null;
          // Jika dipulihkan dari Drive D: / ProgramData setelah %APPDATA% terhapus, salin balik ke userData
          if (cfgPath !== getQcSyncConfigPath()) {
            try {
              fs.mkdirSync(path.dirname(getQcSyncConfigPath()), { recursive: true });
              fs.writeFileSync(getQcSyncConfigPath(), JSON.stringify(parsed, null, 2), 'utf8');
            } catch {
              // ignore
            }
          }
          return;
        }
      }
    } catch (err) {
      console.warn('[QcSync] Gagal baca config:', cfgPath, err?.message || err);
    }
  }

  // 2. Cek environment variable
  try {
    if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON && process.env.FIREBASE_SERVICE_ACCOUNT_JSON.trim()) {
      const creds = qcParseServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
      qcSyncState.credentials = creds;
      if (!process.env.FIREBASE_PROJECT_ID && creds.project_id) qcSyncState.projectId = creds.project_id;
      qcSyncState.source = 'env';
      return;
    }
    if (process.env.FIREBASE_SERVICE_ACCOUNT_PATH && fs.existsSync(process.env.FIREBASE_SERVICE_ACCOUNT_PATH)) {
      const creds = qcParseServiceAccount(fs.readFileSync(process.env.FIREBASE_SERVICE_ACCOUNT_PATH, 'utf8'));
      qcSyncState.credentials = creds;
      if (!process.env.FIREBASE_PROJECT_ID && creds.project_id) qcSyncState.projectId = creds.project_id;
      qcSyncState.source = 'env';
      return;
    }
  } catch (err) {
    console.warn('[QcSync] Gagal baca env:', err?.message || err);
  }

  // 3. Auto-detect drop-in file `firebase-service-account.json` (userData, samping exe, resources, atau folder HMI di PC yang sama)
  const exeDir = path.dirname(app.getPath('exe'));
  const appDataDir = app.getPath('appData');
  const candidateFiles = [
    path.join(app.getPath('userData'), QC_DROP_IN_SERVICE_ACCOUNT),
    ...(process.platform === 'win32'
      ? [
          ...(fs.existsSync('D:\\')
            ? [
                path.join('D:\\', 'FRP_DATABASE', 'TICKETING', QC_DROP_IN_SERVICE_ACCOUNT),
                path.join('D:\\', 'FRP_DATABASE', QC_DROP_IN_SERVICE_ACCOUNT),
              ]
            : []),
          path.join(process.env.ProgramData || 'C:\\ProgramData', 'FRP_DataVault', QC_DROP_IN_SERVICE_ACCOUNT),
          path.join('C:\\', 'FRP_DATABASE', QC_DROP_IN_SERVICE_ACCOUNT),
        ]
      : [path.join(os.homedir(), 'FRP_DATABASE', QC_DROP_IN_SERVICE_ACCOUNT)]),
    path.join(exeDir, QC_DROP_IN_SERVICE_ACCOUNT),
    path.join(process.resourcesPath || exeDir, QC_DROP_IN_SERVICE_ACCOUNT),
    path.join(process.cwd(), QC_DROP_IN_SERVICE_ACCOUNT),
    path.join(appDataDir, 'lisa-batch-plant-hmi', QC_DROP_IN_SERVICE_ACCOUNT),
    path.join(appDataDir, 'Lisa Batch Plant HMI', QC_DROP_IN_SERVICE_ACCOUNT),
  ];

  for (const filePath of candidateFiles) {
    try {
      if (filePath && fs.existsSync(filePath)) {
        const creds = qcParseServiceAccount(fs.readFileSync(filePath, 'utf8'));
        qcSyncState.credentials = creds;
        if (!process.env.FIREBASE_PROJECT_ID && creds.project_id) qcSyncState.projectId = creds.project_id;
        qcSyncState.source = filePath.toLowerCase().includes('lisa') ? 'hmi_shared' : 'file';
        qcSyncState.lastCloudError = null;
        return;
      }
    } catch {
      // lanjut kandidat berikutnya
    }
  }

  // 4. Auto-detect encrypted cloud-sync-config.json milik aplikasi HMI jika terpasang di PC yang sama
  const hmiConfigCandidates = [
    path.join(appDataDir, 'lisa-batch-plant-hmi', 'cloud-sync-config.json'),
    path.join(appDataDir, 'Lisa Batch Plant HMI', 'cloud-sync-config.json'),
  ];
  for (const cfgFile of hmiConfigCandidates) {
    try {
      if (fs.existsSync(cfgFile)) {
        const parsed = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
        if (parsed && parsed.clientEmail && parsed.privateKeyPayload) {
          const decryptedKey = qcDecryptSecret(parsed.privateKeyPayload);
          qcSyncState.credentials = qcParseServiceAccount({
            type: 'service_account',
            client_email: parsed.clientEmail,
            private_key: decryptedKey,
            project_id: parsed.projectId || QC_DEFAULT_FIREBASE_PROJECT_ID,
          });
          if (qcIsValidProjectId(parsed.projectId)) qcSyncState.projectId = parsed.projectId.trim();
          if (qcIsValidDatabaseId(parsed.databaseId)) qcSyncState.databaseId = parsed.databaseId.trim();
          qcSyncState.source = 'hmi_shared';
          qcSyncState.lastCloudError = null;
          return;
        }
      }
    } catch {
      // lanjut
    }
  }
}

function saveQcSyncConfigToDisk() {
  const payload = {
    cloudEnabled: Boolean(qcSyncState.cloudEnabled),
    projectId: qcSyncState.projectId,
    databaseId: qcSyncState.databaseId,
    branchName: qcSyncState.branchName,
    lanEnabled: Boolean(qcSyncState.lanEnabled),
    lanPort: qcSyncState.lanPort,
    clientEmail: qcSyncState.credentials?.client_email || '',
    privateKeyPayload: qcSyncState.credentials?.private_key
      ? qcEncryptSecret(qcSyncState.credentials.private_key)
      : null,
  };
  const serialized = JSON.stringify(payload, null, 2);
  fs.writeFileSync(getQcSyncConfigPath(), serialized, 'utf8');
  // Cerminkan juga ke luar %APPDATA% (Drive D: / ProgramData) agar aman jika %APPDATA% dihapus
  for (const extPath of getExternalQcSyncConfigPaths()) {
    try {
      fs.mkdirSync(path.dirname(extPath), { recursive: true });
      fs.writeFileSync(extPath, serialized, 'utf8');
    } catch {
      // lanjut kandidat lainnya jika read-only
    }
  }
}

function qcHttpsJsonRequest({ hostname, path: reqPath, method = 'GET', headers = {}, body = null, timeoutMs = 15000 }) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname,
        path: reqPath,
        method,
        headers,
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let parsed = null;
          try {
            parsed = text ? JSON.parse(text) : null;
          } catch {
            parsed = text;
          }
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve({ statusCode: res.statusCode, data: parsed });
          } else {
            const msg =
              (parsed && typeof parsed === 'object' && (parsed.error?.message || parsed.error_description || parsed.error)) ||
              `HTTP ${res.statusCode}`;
            reject(new Error(String(msg)));
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('Koneksi ke Google Cloud / Firestore timeout.'));
    });
    req.on('error', (err) => reject(err));
    if (body) req.write(body);
    req.end();
  });
}

async function getQcGoogleOAuthAccessToken() {
  if (!qcSyncState.credentials) {
    throw new Error('Kunci Service Account Firebase belum terpasang di Ticketing.');
  }
  const now = Date.now();
  if (qcSyncState.tokenCache.accessToken && now < qcSyncState.tokenCache.expiresAt - 300000) {
    return qcSyncState.tokenCache.accessToken;
  }

  const iat = Math.floor(now / 1000);
  const exp = iat + 3600;
  const jwtHeader = qcBase64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const jwtClaim = qcBase64UrlEncode(
    JSON.stringify({
      iss: qcSyncState.credentials.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: `https://${QC_GOOGLE_OAUTH_HOST}${QC_GOOGLE_OAUTH_PATH}`,
      iat,
      exp,
    })
  );
  const unsignedJwt = `${jwtHeader}.${jwtClaim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsignedJwt);
  signer.end();
  const signature = qcBase64UrlEncode(signer.sign(qcSyncState.credentials.private_key));
  const assertion = `${unsignedJwt}.${signature}`;
  const formBody = `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${encodeURIComponent(assertion)}`;

  const { data } = await qcHttpsJsonRequest({
    hostname: QC_GOOGLE_OAUTH_HOST,
    path: QC_GOOGLE_OAUTH_PATH,
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Content-Length': Buffer.byteLength(formBody),
    },
    body: formBody,
  });

  if (!data || !data.access_token) {
    throw new Error('Gagal mendapatkan token OAuth2 Google Cloud.');
  }

  const expiresInSec = Number(data.expires_in) || 3600;
  qcSyncState.tokenCache = {
    accessToken: data.access_token,
    expiresAt: now + expiresInSec * 1000,
  };
  return data.access_token;
}

// Konversi nilai JS -> Firestore REST Value
function toFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { doubleValue: 0 };
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => toFirestoreValue(item)) } };
  }
  if (typeof val === 'object') {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      if (v === undefined) continue;
      fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

// Konversi Firestore REST Value -> nilai JS standar
function fromFirestoreValue(fsVal) {
  if (!fsVal || typeof fsVal !== 'object') return null;
  if ('stringValue' in fsVal) return String(fsVal.stringValue);
  if ('booleanValue' in fsVal) return Boolean(fsVal.booleanValue);
  if ('integerValue' in fsVal) return Number(fsVal.integerValue);
  if ('doubleValue' in fsVal) return Number(fsVal.doubleValue);
  if ('nullValue' in fsVal) return null;
  if ('timestampValue' in fsVal) return String(fsVal.timestampValue);
  if ('arrayValue' in fsVal) {
    const arr = fsVal.arrayValue && Array.isArray(fsVal.arrayValue.values) ? fsVal.arrayValue.values : [];
    return arr.map((item) => fromFirestoreValue(item));
  }
  if ('mapValue' in fsVal) {
    const fields = (fsVal.mapValue && fsVal.mapValue.fields) || {};
    const out = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return null;
}

function fromFirestoreDocumentFields(fields) {
  const out = {};
  if (!fields || typeof fields !== 'object') return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

async function qcPatchFirestoreDocument(collectionName, docId, fieldsObject, accessToken) {
  const safeProject = encodeURIComponent(qcSyncState.projectId);
  const safeDb = encodeURIComponent(qcSyncState.databaseId);
  const safeCol = encodeURIComponent(collectionName);
  const safeDoc = encodeURIComponent(docId);
  const reqPath = `/v1/projects/${safeProject}/databases/${safeDb}/documents/${safeCol}/${safeDoc}`;
  const body = JSON.stringify({ fields: fieldsObject });
  return qcHttpsJsonRequest({
    hostname: QC_FIRESTORE_API_HOST,
    path: reqPath,
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(body),
    },
    body,
    timeoutMs: 18000,
  });
}

function normalizeCastingLocationForAndroid(loc, operationalDate, defaultBranchName) {
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(String(loc?.operationalDate || operationalDate || ''))
    ? String(loc?.operationalDate || operationalDate)
    : new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const locationKey = qcSanitizeFirestoreId(loc?.locationKey, `LOC_${Date.now()}`);
  const branchName = String(loc?.branchName || defaultBranchName || qcSyncState.branchName || '').trim();
  const statusCor = loc?.statusCor === 'SELESAI' ? 'SELESAI' : 'BERJALAN';
  const mediaCor = loc?.mediaCor === 'M' ? 'M' : 'CP';
  const volumeRequest = Math.max(0, Math.round((Number(loc?.volumeRequest) || 0) * 100) / 100);
  const volumeRealisasi = Math.max(0, Math.round((Number(loc?.volumeRealisasi) || 0) * 100) / 100);

  return {
    operationalDate: safeDate,
    locationKey,
    bukaJalurId: loc?.bukaJalurId ? String(loc.bukaJalurId) : null,
    branchName,
    proyek: String(loc?.proyek || ''),
    kontraktor: String(loc?.kontraktor || ''),
    lokasiCor: String(loc?.lokasiCor || locationKey),
    mutuBeton: String(loc?.mutuBeton || '-'),
    slumpTarget: String(loc?.slumpTarget || '12 ± 2'),
    volumeRequest,
    volumeRealisasi,
    statusCor,
    isLiveMixing: Boolean(loc?.isLiveMixing),
    batchingPlant: String(loc?.batchingPlant || 'BP 1'),
    mediaCor,
    openedAt: loc?.openedAt ? String(loc.openedAt) : null,
    closedAt: loc?.closedAt ? String(loc.closedAt) : null,
    updatedAtMillis: Number(loc?.updatedAtMillis) > 0 ? Math.floor(Number(loc.updatedAtMillis)) : Date.now(),
  };
}

function buildCurrentBranchPayload(overrides = {}) {
  const normalizedBranch =
    qcNormalizeBranchDisplay(overrides.branchName || qcSyncState.branchName) || 'BAUNG - OKI';
  const branchSlug = qcBuildBranchSlug(normalizedBranch);
  const companyName = String(
    overrides.companyName || qcSyncState.companyName || 'PT FARIKA RIAU PERKASA'
  ).trim();
  const siteName = String(
    overrides.siteName || qcSyncState.siteName || `Site Batching Plant ${normalizedBranch}`
  ).trim();
  const port = qcSyncState.lanPort || QC_DEFAULT_LAN_PORT;
  const ips = getLocalLanIpv4List();
  const lanUrls = ips.map((ip) => `http://${ip}:${port}`);
  return {
    branchSlug,
    branchName: normalizedBranch,
    companyName,
    siteName,
    lanUrls,
    lanPort: port,
    isActive: true,
    updatedAt: new Date().toISOString(),
    lastSeenAtMillis: Date.now(),
  };
}

async function registerBranchInFirestore(overrides = {}) {
  if (!qcSyncState.cloudEnabled || !qcSyncState.credentials) {
    return { ok: false, skipped: true, error: null };
  }
  const branchObj = buildCurrentBranchPayload(overrides);
  const sig = JSON.stringify({
    branchSlug: branchObj.branchSlug,
    branchName: branchObj.branchName,
    companyName: branchObj.companyName,
    siteName: branchObj.siteName,
    lanUrls: branchObj.lanUrls,
    lanPort: branchObj.lanPort,
  });
  const nowMs = Date.now();
  const isRecentlyRegistered =
    !overrides.force &&
    sig === qcSyncState.lastBranchRegisteredSig &&
    qcSyncState.lastBranchRegisteredOk === true &&
    nowMs - (qcSyncState.lastBranchRegisteredMs || 0) < 5 * 60 * 1000;
  if (isRecentlyRegistered) {
    return { ok: true, skipped: true, error: null };
  }

  try {
    const accessToken = await getQcGoogleOAuthAccessToken();
    const fields = {
      branchSlug: { stringValue: branchObj.branchSlug },
      branchName: { stringValue: branchObj.branchName },
      companyName: { stringValue: branchObj.companyName },
      siteName: { stringValue: branchObj.siteName },
      lanUrls: {
        arrayValue: {
          values: branchObj.lanUrls.map((u) => ({ stringValue: u })),
        },
      },
      lanPort: { integerValue: String(branchObj.lanPort) },
      isActive: { booleanValue: true },
      updatedAt: { stringValue: branchObj.updatedAt },
      lastSeenAtMillis: { integerValue: String(branchObj.lastSeenAtMillis) },
    };
    await qcPatchFirestoreDocument('qc_branches', branchObj.branchSlug, fields, accessToken);
    qcSyncState.lastBranchRegisteredAt = branchObj.updatedAt;
    qcSyncState.lastBranchRegisteredOk = true;
    qcSyncState.lastBranchRegisteredSig = sig;
    qcSyncState.lastBranchRegisteredMs = nowMs;
    broadcastQcSyncStatus();
    return { ok: true, skipped: false, error: null };
  } catch (err) {
    qcSyncState.lastBranchRegisteredAt = new Date().toISOString();
    qcSyncState.lastBranchRegisteredOk = false;
    broadcastQcSyncStatus();
    return { ok: false, skipped: false, error: err?.message || String(err) };
  }
}

async function pushCastingLocationsToFirestore(operationalDate, normalizedLocations) {
  if (!qcSyncState.cloudEnabled || !qcSyncState.credentials) {
    return { ok: false, skipped: true, pushedCount: 0, error: null };
  }
  if (!Array.isArray(normalizedLocations) || normalizedLocations.length === 0) {
    qcSyncState.lastCloudPushAt = new Date().toISOString();
    qcSyncState.lastCloudPushOk = true;
    qcSyncState.lastCloudPushCount = 0;
    qcSyncState.lastCloudError = null;
    broadcastQcSyncStatus();
    return { ok: true, skipped: false, pushedCount: 0, error: null };
  }

  try {
    const accessToken = await getQcGoogleOAuthAccessToken();
    const results = await Promise.allSettled(
      normalizedLocations.map((loc) => {
        const normalizedBranch = qcNormalizeBranchDisplay(loc.branchName || qcSyncState.branchName || 'BAUNG - OKI');
        const branchSlug = qcBuildBranchSlug(normalizedBranch);
        // Format ID multi-cabang: <KODE_CABANG>__<YYYY-MM-DD>__<locationKey>
        // Mencegah dokumen cabang berbeda (mis. PALEMBANG vs PEKANBARU) saling timpa di Firestore
        const docId = qcSanitizeFirestoreId(
          `${branchSlug}__${loc.operationalDate}__${loc.locationKey}`,
          `${branchSlug}_LOC_${Date.now()}`
        ).slice(0, 128);
        const fields = {
          operationalDate: { stringValue: loc.operationalDate },
          locationKey: { stringValue: loc.locationKey },
          bukaJalurId: loc.bukaJalurId ? { stringValue: loc.bukaJalurId } : { nullValue: null },
          branchName: { stringValue: normalizedBranch },
          proyek: { stringValue: loc.proyek },
          kontraktor: { stringValue: loc.kontraktor },
          lokasiCor: { stringValue: loc.lokasiCor },
          mutuBeton: { stringValue: loc.mutuBeton },
          slumpTarget: { stringValue: loc.slumpTarget },
          volumeRequest: { doubleValue: loc.volumeRequest },
          volumeRealisasi: { doubleValue: loc.volumeRealisasi },
          statusCor: { stringValue: loc.statusCor },
          isLiveMixing: { booleanValue: loc.isLiveMixing },
          batchingPlant: { stringValue: loc.batchingPlant },
          mediaCor: { stringValue: loc.mediaCor },
          openedAt: loc.openedAt ? { stringValue: loc.openedAt } : { nullValue: null },
          closedAt: loc.closedAt ? { stringValue: loc.closedAt } : { nullValue: null },
          updatedAtMillis: { integerValue: String(loc.updatedAtMillis) },
        };
        return qcPatchFirestoreDocument('qc_casting_locations', docId, fields, accessToken);
      })
    );

    const succeeded = results.filter((r) => r.status === 'fulfilled').length;
    const firstFailed = results.find((r) => r.status === 'rejected');
    qcSyncState.lastCloudPushAt = new Date().toISOString();
    qcSyncState.lastCloudPushCount = succeeded;
    if (firstFailed && succeeded === 0) {
      qcSyncState.lastCloudPushOk = false;
      qcSyncState.lastCloudError = firstFailed.reason?.message || 'Gagal push lokasi cor ke Firestore.';
      broadcastQcSyncStatus();
      return { ok: false, skipped: false, pushedCount: 0, error: qcSyncState.lastCloudError };
    }
    qcSyncState.lastCloudPushOk = true;
    qcSyncState.lastCloudError = null;
    broadcastQcSyncStatus();
    return { ok: true, skipped: false, pushedCount: succeeded, error: null };
  } catch (err) {
    qcSyncState.lastCloudPushAt = new Date().toISOString();
    qcSyncState.lastCloudPushOk = false;
    qcSyncState.lastCloudError = err?.message || String(err);
    broadcastQcSyncStatus();
    return { ok: false, skipped: false, pushedCount: 0, error: qcSyncState.lastCloudError };
  }
}

async function pullSlumpSampleReportsFromFirestore(operationalDate) {
  if (!qcSyncState.cloudEnabled || !qcSyncState.credentials) {
    return { ok: false, skipped: true, reports: [], error: null };
  }
  try {
    const accessToken = await getQcGoogleOAuthAccessToken();
    const safeProject = encodeURIComponent(qcSyncState.projectId);
    const safeDb = encodeURIComponent(qcSyncState.databaseId);
    const reqPath = `/v1/projects/${safeProject}/databases/${safeDb}/documents:runQuery`;

    const queryBody = JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'qc_slump_sample_reports' }],
        ...(operationalDate && /^\d{4}-\d{2}-\d{2}$/.test(operationalDate)
          ? {
              where: {
                fieldFilter: {
                  field: { fieldPath: 'operationalDate' },
                  op: 'EQUAL',
                  value: { stringValue: operationalDate },
                },
              },
            }
          : {}),
        limit: 300,
      },
    });

    const { data } = await qcHttpsJsonRequest({
      hostname: QC_FIRESTORE_API_HOST,
      path: reqPath,
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(queryBody),
      },
      body: queryBody,
      timeoutMs: 20000,
    });

    const reports = [];
    let otherBranchSkippedCount = 0;
    const localLocsForDate = operationalDate ? qcLanLocationsByDate[operationalDate] : [];
    if (Array.isArray(data)) {
      for (const row of data) {
        if (!row || !row.document || !row.document.fields) continue;
        const docObj = fromFirestoreDocumentFields(row.document.fields);
        if (!docObj.id) {
          const nameParts = String(row.document.name || '').split('/');
          docObj.id = nameParts[nameParts.length - 1] || '';
        }
        if (docObj.id && docObj.locationKey) {
          if (qcIsReportForActiveBranch(docObj, qcSyncState.branchName, localLocsForDate)) {
            reports.push(docObj);
          } else {
            otherBranchSkippedCount += 1;
          }
        }
      }
    }

    qcSyncState.lastCloudPullAt = new Date().toISOString();
    qcSyncState.lastCloudPullOk = true;
    qcSyncState.lastCloudPullCount = reports.length;
    qcSyncState.lastCloudPullOtherBranchCount = otherBranchSkippedCount;
    qcSyncState.lastCloudError = null;
    broadcastQcSyncStatus();
    return {
      ok: true,
      skipped: false,
      reports,
      otherBranchSkippedCount,
      error: null,
    };
  } catch (err) {
    qcSyncState.lastCloudPullAt = new Date().toISOString();
    qcSyncState.lastCloudPullOk = false;
    qcSyncState.lastCloudError = err?.message || String(err);
    broadcastQcSyncStatus();
    return { ok: false, skipped: false, reports: [], error: qcSyncState.lastCloudError };
  }
}

async function pushReportToFirestore(report) {
  if (!qcSyncState.cloudEnabled || !qcSyncState.credentials || !report || !report.id) {
    return { ok: false, skipped: true };
  }
  try {
    const accessToken = await getQcGoogleOAuthAccessToken();
    const docId = qcSanitizeFirestoreId(report.id, `QC-SS-${Date.now()}`).slice(0, 128);
    const cleanReport = {
      id: docId,
      operationalDate: String(report.operationalDate || ''),
      locationKey: String(report.locationKey || ''),
      ...(report.bukaJalurId ? { bukaJalurId: String(report.bukaJalurId) } : {}),
      branchName: String(report.branchName || qcSyncState.branchName || ''),
      proyek: String(report.proyek || ''),
      kontraktor: String(report.kontraktor || ''),
      lokasiCor: String(report.lokasiCor || ''),
      mutuBeton: String(report.mutuBeton || ''),
      slumpTarget: String(report.slumpTarget || ''),
      batchingPlant: String(report.batchingPlant || ''),
      namaAnggotaQc: String(report.namaAnggotaQc || ''),
      qcUserUid: String(report.qcUserUid || 'TICKETING_WEB'),
      qcUserEmail: String(report.qcUserEmail || ''),
      waktuPengambilan: String(report.waktuPengambilan || ''),
      noTmAtauSuratJalan: String(report.noTmAtauSuratJalan || ''),
      slumpAktualCm: String(report.slumpAktualCm || ''),
      statusSlump: String(report.statusSlump || 'MASUK_SPEK'),
      suhuBetonC: String(report.suhuBetonC || ''),
      jenisBendaUji: String(report.jenisBendaUji || 'SILINDER_15x30'),
      jumlahSamplePcs: Math.max(1, Math.floor(Number(report.jumlahSamplePcs) || 1)),
      kodeSample: String(report.kodeSample || ''),
      rencanaUmurUji: String(report.rencanaUmurUji || '7, 14, 28 Hari'),
      catatanLapangan: String(report.catatanLapangan || ''),
      fotoSample: Array.isArray(report.fotoSample)
        ? report.fotoSample.slice(0, 8).map((p, idx) => ({
            id: String(p.id || `sample_${idx + 1}`),
            dataUrl: String(p.dataUrl || ''),
            fileName: String(p.fileName || `sample_${idx + 1}.jpg`),
            capturedAt: String(p.capturedAt || new Date().toISOString()),
            caption: String(p.caption || ''),
          }))
        : [],
      fotoSlump: Array.isArray(report.fotoSlump)
        ? report.fotoSlump.slice(0, 8).map((p, idx) => ({
            id: String(p.id || `slump_${idx + 1}`),
            dataUrl: String(p.dataUrl || ''),
            fileName: String(p.fileName || `slump_${idx + 1}.jpg`),
            capturedAt: String(p.capturedAt || new Date().toISOString()),
            caption: String(p.caption || ''),
          }))
        : [],
      source: String(report.source || 'INPUT_QC_WEB'),
      androidDeviceId: String(report.androidDeviceId || ''),
      createdAt: String(report.createdAt || new Date().toISOString()),
      updatedAt: String(report.updatedAt || new Date().toISOString()),
      createdAtMillis: Number(report.createdAtMillis) > 0 ? Math.floor(Number(report.createdAtMillis)) : Date.now(),
    };

    const fields = {};
    for (const [k, v] of Object.entries(cleanReport)) {
      fields[k] = toFirestoreValue(v);
    }
    await qcPatchFirestoreDocument('qc_slump_sample_reports', docId, fields, accessToken);
    return { ok: true, skipped: false };
  } catch (err) {
    return { ok: false, skipped: false, error: err?.message || String(err) };
  }
}

function upsertLanReportInMemoryAndDisk(rawReport) {
  const nowIso = new Date().toISOString();
  const report = {
    id: String(rawReport.id || `QC-SS-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`),
    operationalDate: String(rawReport.operationalDate || new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10)),
    locationKey: String(rawReport.locationKey || ''),
    bukaJalurId: rawReport.bukaJalurId ? String(rawReport.bukaJalurId) : null,
    branchName: String(rawReport.branchName || qcSyncState.branchName || ''),
    proyek: String(rawReport.proyek || ''),
    kontraktor: String(rawReport.kontraktor || ''),
    lokasiCor: String(rawReport.lokasiCor || ''),
    mutuBeton: String(rawReport.mutuBeton || ''),
    slumpTarget: String(rawReport.slumpTarget || ''),
    batchingPlant: String(rawReport.batchingPlant || ''),
    namaAnggotaQc: String(rawReport.namaAnggotaQc || ''),
    qcUserUid: rawReport.qcUserUid ? String(rawReport.qcUserUid) : undefined,
    qcUserEmail: rawReport.qcUserEmail ? String(rawReport.qcUserEmail) : undefined,
    waktuPengambilan: String(rawReport.waktuPengambilan || ''),
    noTmAtauSuratJalan: String(rawReport.noTmAtauSuratJalan || ''),
    slumpAktualCm: String(rawReport.slumpAktualCm || ''),
    statusSlump:
      rawReport.statusSlump === 'BATAS_TOLERANSI' || rawReport.statusSlump === 'TIDAK_SESUAI'
        ? rawReport.statusSlump
        : 'MASUK_SPEK',
    suhuBetonC: String(rawReport.suhuBetonC || ''),
    jenisBendaUji:
      rawReport.jenisBendaUji === 'KUBUS_15x15' || rawReport.jenisBendaUji === 'BALOK_FLEXURAL'
        ? rawReport.jenisBendaUji
        : 'SILINDER_15x30',
    jumlahSamplePcs: Math.max(1, Math.floor(Number(rawReport.jumlahSamplePcs) || 1)),
    kodeSample: String(rawReport.kodeSample || ''),
    rencanaUmurUji: String(rawReport.rencanaUmurUji || '7, 14, 28 Hari'),
    catatanLapangan: String(rawReport.catatanLapangan || ''),
    fotoSample: Array.isArray(rawReport.fotoSample) ? rawReport.fotoSample : [],
    fotoSlump: Array.isArray(rawReport.fotoSlump) ? rawReport.fotoSlump : [],
    source: rawReport.source === 'INPUT_QC_WEB' ? 'INPUT_QC_WEB' : 'ANDROID_QC',
    androidDeviceId: rawReport.androidDeviceId ? String(rawReport.androidDeviceId) : undefined,
    createdAt: String(rawReport.createdAt || nowIso),
    updatedAt: String(rawReport.updatedAt || nowIso),
    createdAtMillis: Number(rawReport.createdAtMillis) > 0 ? Math.floor(Number(rawReport.createdAtMillis)) : Date.now(),
  };

  const idx = qcLanReportsList.findIndex((r) => r.id === report.id);
  if (idx >= 0) {
    qcLanReportsList[idx] = report;
  } else {
    qcLanReportsList.unshift(report);
  }
  // Simpan hingga 500 laporan terbaru di disk LAN cache
  if (qcLanReportsList.length > 500) {
    qcLanReportsList = qcLanReportsList.slice(0, 500);
  }
  saveQcLanReportsDisk();
  return report;
}

// ============================================================================
// HYBRID CLOUD + LAN SYNC: STOK MATERIAL KEPALA PRODUKSI & ANDROID ANGGOTA BONGKAR SEMEN
// ============================================================================
let materialLanStateSnapshot = null;
let materialLanTransactionsList = [];
let cementUnloadCommandsList = [];
let cementUnloadTankSessionsList = [];

function getMaterialLanStatePath() {
  return path.join(app.getPath('userData'), 'site_material_stock_state.json');
}

function getMaterialLanTransactionsPath() {
  return path.join(app.getPath('userData'), 'site_material_transactions.json');
}

function getCementUnloadCommandsPath() {
  return path.join(app.getPath('userData'), 'cement_unload_commands.json');
}

function getCementUnloadTankSessionsPath() {
  return path.join(app.getPath('userData'), 'cement_unload_tank_sessions.json');
}

function loadMaterialLanDiskCaches() {
  try {
    const p = getMaterialLanStatePath();
    if (fs.existsSync(p)) {
      materialLanStateSnapshot = JSON.parse(fs.readFileSync(p, 'utf8'));
    }
  } catch {
    materialLanStateSnapshot = null;
  }
  try {
    const p = getMaterialLanTransactionsPath();
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (Array.isArray(parsed)) materialLanTransactionsList = parsed;
    }
  } catch {
    materialLanTransactionsList = [];
  }
  try {
    const p = getCementUnloadCommandsPath();
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (Array.isArray(parsed)) cementUnloadCommandsList = parsed;
    }
  } catch {
    cementUnloadCommandsList = [];
  }
  try {
    const p = getCementUnloadTankSessionsPath();
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (Array.isArray(parsed)) cementUnloadTankSessionsList = parsed;
    }
  } catch {
    cementUnloadTankSessionsList = [];
  }
}

function saveCementUnloadCommandsDisk() {
  try {
    fs.writeFileSync(
      getCementUnloadCommandsPath(),
      JSON.stringify(cementUnloadCommandsList.slice(0, 120)),
      'utf8'
    );
  } catch {
    // ignore
  }
}

function saveCementUnloadTankSessionsDisk() {
  try {
    fs.writeFileSync(
      getCementUnloadTankSessionsPath(),
      JSON.stringify(cementUnloadTankSessionsList.slice(0, 800)),
      'utf8'
    );
  } catch {
    // ignore
  }
}

function broadcastCementTankSessionReceived(session) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('materialSync:tank-session-received', session);
  }
}

function upsertCementUnloadCommand(rawCmd) {
  const branchName = qcNormalizeBranchDisplay(rawCmd.branchName || qcSyncState.branchName || 'BAUNG - OKI');
  const branchSlug = String(rawCmd.branchSlug || qcBuildBranchSlug(branchName)).trim().toUpperCase();
  const id = String(rawCmd.id || '').trim();
  if (!id) return null;
  const tankInitialKg =
    Array.isArray(rawCmd.tankInitialKg) && rawCmd.tankInitialKg.length === 6
      ? rawCmd.tankInitialKg.map((v) => Math.max(0, Number(v) || 0))
      : [0, 0, 0, 0, 0, 0];
  const loadedTankNumbers =
    Array.isArray(rawCmd.loadedTankNumbers) && rawCmd.loadedTankNumbers.length > 0
      ? rawCmd.loadedTankNumbers.map((n) => Math.round(Number(n))).filter((n) => n >= 1 && n <= 6)
      : tankInitialKg.map((v, i) => (v > 0 ? i + 1 : 0)).filter((n) => n >= 1 && n <= 6);
  const cmd = {
    id,
    branchSlug,
    branchName,
    material: 'SEMEN',
    namaKapalAtauAngkutan: String(rawCmd.namaKapalAtauAngkutan || ''),
    namaSupplier: String(rawCmd.namaSupplier || ''),
    nomorSpb: String(rawCmd.nomorSpb || ''),
    namaKaptenAtauSopir: String(rawCmd.namaKaptenAtauSopir || ''),
    date: String(rawCmd.date || ''),
    totalVolumeKg: Math.max(0, Number(rawCmd.totalVolumeKg ?? rawCmd.totalVolume) || 0),
    tankInitialKgJson: JSON.stringify(tankInitialKg),
    tankInitialKg,
    loadedTankNumbersJson: JSON.stringify(loadedTankNumbers),
    loadedTankNumbers,
    activeTankCount: loadedTankNumbers.length > 0 ? loadedTankNumbers.length : 6,
    commandStatus: String(rawCmd.commandStatus || 'TERKIRIM').toUpperCase(),
    commandSentAt: String(rawCmd.commandSentAt || new Date().toISOString()),
    sentBy: String(rawCmd.sentBy || rawCmd.commandSentBy || ''),
    keterangan: String(rawCmd.keterangan || ''),
    tankSessionsJson:
      typeof rawCmd.tankSessionsJson === 'string'
        ? rawCmd.tankSessionsJson
        : JSON.stringify(Array.isArray(rawCmd.tankSessions) ? rawCmd.tankSessions : []),
    updatedAtMillis: Math.max(0, Number(rawCmd.updatedAtMillis) || Date.now()),
  };
  const idx = cementUnloadCommandsList.findIndex((c) => c.id === cmd.id);
  if (idx >= 0) {
    cementUnloadCommandsList[idx] = cmd;
  } else {
    cementUnloadCommandsList.unshift(cmd);
  }
  if (cementUnloadCommandsList.length > 120) {
    cementUnloadCommandsList = cementUnloadCommandsList.slice(0, 120);
  }
  saveCementUnloadCommandsDisk();
  return cmd;
}

function upsertCementUnloadTankSession(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const commandId = String(raw.commandId || '').trim();
  const tankNumber = Math.round(Number(raw.tankNumber));
  if (!commandId || tankNumber < 1 || tankNumber > 6) return null;
  const branchName = qcNormalizeBranchDisplay(raw.branchName || qcSyncState.branchName || 'BAUNG - OKI');
  const branchSlug = String(raw.branchSlug || qcBuildBranchSlug(branchName)).trim().toUpperCase();
  const statusRaw = String(raw.status || 'MENUNGGU').toUpperCase();
  const status =
    statusRaw === 'BERJALAN' || statusRaw === 'JEDA' || statusRaw === 'SELESAI'
      ? statusRaw
      : 'MENUNGGU';
  let pauseLogs = [];
  if (Array.isArray(raw.pauseLogs)) {
    pauseLogs = raw.pauseLogs;
  } else if (typeof raw.pauseLogsJson === 'string' && raw.pauseLogsJson.trim()) {
    try {
      const parsed = JSON.parse(raw.pauseLogsJson);
      if (Array.isArray(parsed)) pauseLogs = parsed;
    } catch {
      pauseLogs = [];
    }
  }
  const session = {
    id: `${commandId}__T${tankNumber}`, // strict 1 tangki = 1 tujuan
    commandId,
    branchSlug,
    branchName,
    tankNumber,
    status,
    volumeKg: Math.max(0, Number(raw.volumeKg) || 0),
    targetType: String(raw.targetType || '').toUpperCase(),
    targetBp: String(raw.targetBp || '').trim(),
    targetNomor: String(raw.targetNomor || '').trim(),
    workerName: String(raw.workerName || '').trim(),
    workerDevice: String(raw.workerDevice || '').trim(),
    startedAtMillis: Math.max(0, Number(raw.startedAtMillis) || 0),
    finishedAtMillis: Math.max(0, Number(raw.finishedAtMillis) || 0),
    pauseLogsJson: JSON.stringify(pauseLogs),
    totalPauseMillis: Math.max(0, Number(raw.totalPauseMillis) || 0),
    grossDurationMillis: Math.max(0, Number(raw.grossDurationMillis) || 0),
    effectiveDurationMillis: Math.max(0, Number(raw.effectiveDurationMillis) || 0),
    notes: String(raw.notes || '').trim(),
    updatedAtMillis: Math.max(0, Number(raw.updatedAtMillis) || Date.now()),
  };
  const idx = cementUnloadTankSessionsList.findIndex(
    (s) => s.commandId === session.commandId && Number(s.tankNumber) === session.tankNumber
  );
  if (idx >= 0) {
    const existing = cementUnloadTankSessionsList[idx];
    if ((session.updatedAtMillis || 0) >= (existing.updatedAtMillis || 0)) {
      cementUnloadTankSessionsList[idx] = session;
    } else {
      return existing;
    }
  } else {
    cementUnloadTankSessionsList.unshift(session);
  }
  if (cementUnloadTankSessionsList.length > 800) {
    cementUnloadTankSessionsList = cementUnloadTankSessionsList.slice(0, 800);
  }
  saveCementUnloadTankSessionsDisk();
  return session;
}

async function pushCementUnloadCommandToFirestore(cmd) {
  if (!qcSyncState.cloudEnabled || !qcSyncState.credentials || !cmd || !cmd.id) {
    return { ok: false, cloudOk: false, cloudSkipped: true, cloudError: null };
  }
  try {
    const accessToken = await getQcGoogleOAuthAccessToken();
    const branchSlug = qcSanitizeFirestoreId(
      cmd.branchSlug || qcBuildBranchSlug(cmd.branchName || qcSyncState.branchName),
      'DEFAULT'
    );
    const docId = qcSanitizeFirestoreId(`${branchSlug}__${cmd.id}`, `${branchSlug}_${Date.now()}`).slice(0, 128);
    const payload = {
      id: cmd.id,
      branchSlug,
      branchName: cmd.branchName || qcSyncState.branchName || '',
      material: 'SEMEN',
      namaKapalAtauAngkutan: cmd.namaKapalAtauAngkutan || '',
      namaSupplier: cmd.namaSupplier || '',
      nomorSpb: cmd.nomorSpb || '',
      namaKaptenAtauSopir: cmd.namaKaptenAtauSopir || '',
      date: cmd.date || '',
      totalVolumeKg: Number(cmd.totalVolumeKg) || 0,
      tankInitialKgJson: cmd.tankInitialKgJson || '[]',
      loadedTankNumbersJson: cmd.loadedTankNumbersJson || '[]',
      activeTankCount: Number(cmd.activeTankCount) || 6,
      commandStatus: cmd.commandStatus || 'TERKIRIM',
      commandSentAt: cmd.commandSentAt || new Date().toISOString(),
      sentBy: cmd.sentBy || '',
      keterangan: cmd.keterangan || '',
      tankSessionsJson: cmd.tankSessionsJson || '[]',
      updatedAtMillis: Number(cmd.updatedAtMillis) || Date.now(),
    };
    const fields = {};
    for (const [k, v] of Object.entries(payload)) {
      fields[k] = toFirestoreValue(v);
    }
    await qcPatchFirestoreDocument('cement_unload_commands', docId, fields, accessToken);
    return { ok: true, cloudOk: true, cloudSkipped: false, cloudError: null };
  } catch (err) {
    return { ok: false, cloudOk: false, cloudSkipped: false, cloudError: err?.message || String(err) };
  }
}

async function pushCementTankSessionToFirestore(session) {
  if (!qcSyncState.cloudEnabled || !qcSyncState.credentials || !session || !session.commandId) {
    return { ok: false, cloudOk: false, cloudSkipped: true, cloudError: null };
  }
  try {
    const accessToken = await getQcGoogleOAuthAccessToken();
    const branchSlug = qcSanitizeFirestoreId(
      session.branchSlug || qcBuildBranchSlug(session.branchName || qcSyncState.branchName),
      'DEFAULT'
    );
    const docId = qcSanitizeFirestoreId(
      `${branchSlug}__${session.commandId}__T${session.tankNumber}`,
      `${branchSlug}_${Date.now()}`
    ).slice(0, 128);
    const fields = {};
    for (const [k, v] of Object.entries({ ...session, branchSlug, syncedAtMillis: Date.now() })) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    await qcPatchFirestoreDocument('cement_unload_tank_sessions', docId, fields, accessToken);
    return { ok: true, cloudOk: true, cloudSkipped: false, cloudError: null };
  } catch (err) {
    return { ok: false, cloudOk: false, cloudSkipped: false, cloudError: err?.message || String(err) };
  }
}

async function pullCementTankSessionsFromFirestore(branchSlug, commandId) {
  if (!qcSyncState.cloudEnabled || !qcSyncState.credentials) {
    return { ok: false, skipped: true, sessions: [], error: null };
  }
  try {
    const accessToken = await getQcGoogleOAuthAccessToken();
    const safeProject = encodeURIComponent(qcSyncState.projectId);
    const safeDb = encodeURIComponent(qcSyncState.databaseId);
    const reqPath = `/v1/projects/${safeProject}/databases/${safeDb}/documents:runQuery`;
    const cleanSlug = String(branchSlug || qcBuildBranchSlug(qcSyncState.branchName)).trim().toUpperCase();

    const filter = commandId
      ? {
          compositeFilter: {
            op: 'AND',
            filters: [
              {
                fieldFilter: {
                  field: { fieldPath: 'branchSlug' },
                  op: 'EQUAL',
                  value: { stringValue: cleanSlug },
                },
              },
              {
                fieldFilter: {
                  field: { fieldPath: 'commandId' },
                  op: 'EQUAL',
                  value: { stringValue: String(commandId).trim() },
                },
              },
            ],
          },
        }
      : {
          fieldFilter: {
            field: { fieldPath: 'branchSlug' },
            op: 'EQUAL',
            value: { stringValue: cleanSlug },
          },
        };

    const queryBody = JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'cement_unload_tank_sessions' }],
        where: filter,
        limit: 300,
      },
    });

    const { data } = await qcHttpsJsonRequest({
      hostname: QC_FIRESTORE_API_HOST,
      path: reqPath,
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(queryBody),
      },
      body: queryBody,
      timeoutMs: 15000,
    });

    const list = [];
    if (Array.isArray(data)) {
      for (const row of data) {
        if (!row || !row.document || !row.document.fields) continue;
        const docObj = fromFirestoreDocumentFields(row.document.fields);
        if (docObj && docObj.commandId && Number(docObj.tankNumber) >= 1) {
          list.push(docObj);
        }
      }
    }
    return { ok: true, skipped: false, sessions: list, error: null };
  } catch (err) {
    return { ok: false, skipped: false, sessions: [], error: err?.message || String(err) };
  }
}

function saveMaterialLanStateDisk() {
  try {
    if (materialLanStateSnapshot) {
      fs.writeFileSync(getMaterialLanStatePath(), JSON.stringify(materialLanStateSnapshot), 'utf8');
    }
  } catch {
    // ignore
  }
}

function saveMaterialLanTransactionsDisk() {
  try {
    fs.writeFileSync(
      getMaterialLanTransactionsPath(),
      JSON.stringify(materialLanTransactionsList.slice(0, 500)),
      'utf8'
    );
  } catch {
    // ignore
  }
}

function broadcastMaterialTransactionReceived(tx) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('materialSync:transaction-received', tx);
  }
}

function upsertMaterialLanTransaction(rawTx) {
  const nowIso = new Date().toISOString();
  const branchName = qcNormalizeBranchDisplay(rawTx.branchName || qcSyncState.branchName || 'BAUNG - OKI');
  const branchSlug = String(rawTx.branchSlug || qcBuildBranchSlug(branchName)).trim().toUpperCase();
  const tx = {
    id: String(rawTx.id || `AND-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`),
    branchSlug,
    branchName,
    type: String(rawTx.type || 'BONGKAR_TRUK').toUpperCase(),
    material: String(rawTx.material || 'SEMEN').toUpperCase(),
    quantity: Number(rawTx.quantity) || 0,
    unit: String(rawTx.unit || (String(rawTx.material || 'SEMEN').toUpperCase() === 'SEMEN' ? 'TON' : 'M3')).toUpperCase(),
    sourceNodeId: rawTx.sourceNodeId ? String(rawTx.sourceNodeId).trim().toUpperCase() : null,
    sourceLabel: rawTx.sourceLabel ? String(rawTx.sourceLabel) : null,
    targetNodeId: rawTx.targetNodeId ? String(rawTx.targetNodeId).trim().toUpperCase() : null,
    targetLabel: rawTx.targetLabel ? String(rawTx.targetLabel) : null,
    vesselId: rawTx.vesselId ? String(rawTx.vesselId) : null,
    vesselName: rawTx.vesselName ? String(rawTx.vesselName) : null,
    tankNumber: rawTx.tankNumber !== undefined && rawTx.tankNumber !== null ? Number(rawTx.tankNumber) : null,
    supplierName: String(rawTx.supplierName || ''),
    truckPlate: String(rawTx.truckPlate || '').toUpperCase(),
    workerName: String(rawTx.workerName || 'Anggota Bongkar').trim(),
    sourceChannel:
      rawTx.sourceChannel === 'KEPALA_PRODUKSI_PC' || rawTx.sourceChannel === 'HMI_LIVE_SYNC'
        ? rawTx.sourceChannel
        : 'ANDROID_BONGKAR_SEMEN',
    notes: String(rawTx.notes || ''),
    timestamp: String(rawTx.timestamp || nowIso),
  };

  const idx = materialLanTransactionsList.findIndex((item) => item.id === tx.id);
  if (idx >= 0) {
    materialLanTransactionsList[idx] = tx;
  } else {
    materialLanTransactionsList.unshift(tx);
  }
  if (materialLanTransactionsList.length > 500) {
    materialLanTransactionsList = materialLanTransactionsList.slice(0, 500);
  }
  saveMaterialLanTransactionsDisk();
  return tx;
}

async function pushSiteMaterialStateToFirestore(stateObj) {
  if (!qcSyncState.cloudEnabled || !qcSyncState.credentials || !stateObj) {
    return { ok: false, cloudOk: false, cloudSkipped: true, cloudError: null };
  }
  try {
    const accessToken = await getQcGoogleOAuthAccessToken();
    const branchSlug = qcSanitizeFirestoreId(
      stateObj.branchSlug || qcBuildBranchSlug(stateObj.branchName || qcSyncState.branchName),
      'DEFAULT'
    );
    const payload = {
      branchSlug,
      branchName: String(stateObj.branchName || qcSyncState.branchName || ''),
      bufferSiloCount: Number(stateObj.bufferSiloCount) || 0,
      kapsulDudukCount: Number(stateObj.kapsulDudukCount) || 0,
      updatedAt: String(stateObj.updatedAt || new Date().toISOString()),
      updatedAtMillis: Date.now(),
      stateJson: JSON.stringify(stateObj),
    };
    const fields = {};
    for (const [k, v] of Object.entries(payload)) {
      fields[k] = toFirestoreValue(v);
    }
    await qcPatchFirestoreDocument('site_material_stock_state', branchSlug, fields, accessToken);
    return { ok: true, cloudOk: true, cloudSkipped: false, cloudError: null };
  } catch (err) {
    return { ok: false, cloudOk: false, cloudSkipped: false, cloudError: err?.message || String(err) };
  }
}

async function pushMaterialTransactionToFirestore(tx) {
  if (!qcSyncState.cloudEnabled || !qcSyncState.credentials || !tx || !tx.id) {
    return { ok: false, cloudOk: false, cloudSkipped: true, cloudError: null };
  }
  try {
    const accessToken = await getQcGoogleOAuthAccessToken();
    const branchSlug = qcSanitizeFirestoreId(
      tx.branchSlug || qcBuildBranchSlug(tx.branchName || qcSyncState.branchName),
      'DEFAULT'
    );
    const docId = qcSanitizeFirestoreId(`${branchSlug}__${tx.id}`, `${branchSlug}_${Date.now()}`).slice(0, 128);
    const fields = {};
    for (const [k, v] of Object.entries({ ...tx, branchSlug, syncedAtMillis: Date.now() })) {
      if (v !== undefined) {
        fields[k] = toFirestoreValue(v);
      }
    }
    await qcPatchFirestoreDocument('cement_unloading_transactions', docId, fields, accessToken);
    return { ok: true, cloudOk: true, cloudSkipped: false, cloudError: null };
  } catch (err) {
    return { ok: false, cloudOk: false, cloudSkipped: false, cloudError: err?.message || String(err) };
  }
}

async function pullMaterialTransactionsFromFirestore(branchSlug) {
  if (!qcSyncState.cloudEnabled || !qcSyncState.credentials) {
    return { ok: false, skipped: true, transactions: [], error: null };
  }
  try {
    const accessToken = await getQcGoogleOAuthAccessToken();
    const safeProject = encodeURIComponent(qcSyncState.projectId);
    const safeDb = encodeURIComponent(qcSyncState.databaseId);
    const reqPath = `/v1/projects/${safeProject}/databases/${safeDb}/documents:runQuery`;
    const cleanSlug = String(branchSlug || qcBuildBranchSlug(qcSyncState.branchName)).trim().toUpperCase();

    const queryBody = JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'cement_unloading_transactions' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'branchSlug' },
            op: 'EQUAL',
            value: { stringValue: cleanSlug },
          },
        },
        limit: 300,
      },
    });

    const { data } = await qcHttpsJsonRequest({
      hostname: QC_FIRESTORE_API_HOST,
      path: reqPath,
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(queryBody),
      },
      body: queryBody,
      timeoutMs: 15000,
    });

    const list = [];
    if (Array.isArray(data)) {
      for (const row of data) {
        if (!row || !row.document || !row.document.fields) continue;
        const docObj = fromFirestoreDocumentFields(row.document.fields);
        if (docObj && docObj.id) {
          list.push(docObj);
        }
      }
    }
    return { ok: true, skipped: false, transactions: list, error: null };
  } catch (err) {
    return { ok: false, skipped: false, transactions: [], error: err?.message || String(err) };
  }
}

async function fetchHmiLiveSilosFromFirestore(branchName) {
  if (!qcSyncState.cloudEnabled || !qcSyncState.credentials) {
    return { ok: false, snapshots: [], error: 'Cloud Firestore belum aktif / Service Account belum terpasang.' };
  }
  try {
    const accessToken = await getQcGoogleOAuthAccessToken();
    const safeProject = encodeURIComponent(qcSyncState.projectId);
    const safeDb = encodeURIComponent(qcSyncState.databaseId);
    const reqPath = `/v1/projects/${safeProject}/databases/${safeDb}/documents/plant_live_status?pageSize=100`;
    const { data } = await qcHttpsJsonRequest({
      hostname: QC_FIRESTORE_API_HOST,
      path: reqPath,
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
      timeoutMs: 15000,
    });

    const targetBranchKey = qcNormalizeBranchCompareKey(branchName || qcSyncState.branchName);
    const snapshots = [];
    const docs = Array.isArray(data?.documents) ? data.documents : [];
    for (const doc of docs) {
      if (!doc?.fields) continue;
      const obj = fromFirestoreDocumentFields(doc.fields);
      const docBranchKey = qcNormalizeBranchCompareKey(obj.branchName || obj.siteName || '');
      if (targetBranchKey && docBranchKey && targetBranchKey !== docBranchKey) continue;
      const silosRaw = Array.isArray(obj.silos)
        ? obj.silos
        : Array.isArray(obj.siloWeights)
        ? obj.siloWeights.map((kg, idx) => ({ siloNumber: idx + 1, stockKg: Number(kg) || 0 }))
        : [];
      if (silosRaw.length > 0) {
        snapshots.push({
          bpId: String(obj.bpLabel || obj.bpCodeFull || obj.plantCode || ''),
          bpLabel: String(obj.bpLabel || obj.plantName || ''),
          plantCode: String(obj.plantCode || obj.bpCodeFull || ''),
          branchName: String(obj.branchName || ''),
          silos: silosRaw.map((s, idx) => ({
            siloNumber: Number(s?.siloNumber) || idx + 1,
            stockKg: Math.max(0, Number(s?.stockKg ?? s) || 0),
          })),
          updatedAt: String(obj.updatedAt || new Date().toISOString()),
        });
      }
    }
    return { ok: true, snapshots, error: null };
  } catch (err) {
    return { ok: false, snapshots: [], error: err?.message || String(err) };
  }
}

function stopQcLanServer() {
  if (qcLanHttpServer) {
    try {
      qcLanHttpServer.close();
    } catch {
      // ignore
    }
    qcLanHttpServer = null;
  }
  qcSyncState.lanRunning = false;
}

function startQcLanServer() {
  stopQcLanServer();
  if (!qcSyncState.lanEnabled) {
    qcSyncState.lanError = null;
    broadcastQcSyncStatus();
    return;
  }

  const port = qcSyncState.lanPort || QC_DEFAULT_LAN_PORT;
  const server = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    let urlObj;
    try {
      urlObj = new URL(req.url || '/', `http://127.0.0.1:${port}`);
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'URL tidak valid.' }));
      return;
    }

    const pathname = urlObj.pathname.replace(/\/+$/, '');

    // 1. Health check
    if (req.method === 'GET' && pathname === '/api/qc/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, service: 'FRP Admin Ticketing QC Sync', ...getQcSyncPublicStatus() }));
      return;
    }

    // 1b. GET /api/qc/branches (daftar cabang aktif dari PC Ticketing ini untuk LAN discovery)
    if (req.method === 'GET' && pathname === '/api/qc/branches') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          ok: true,
          branches: [buildCurrentBranchPayload()],
        })
      );
      return;
    }

    // 2. GET /api/qc/locations?date=YYYY-MM-DD (juga dipakai Ping/Test Koneksi Android)
    if (req.method === 'GET' && pathname === '/api/qc/locations') {
      const todayWib = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const reqDate = urlObj.searchParams.get('date') || todayWib;
      const reqBranchParam = urlObj.searchParams.get('branch') || urlObj.searchParams.get('branchName') || '';
      const rawLocations = Array.isArray(qcLanLocationsByDate[reqDate]) ? qcLanLocationsByDate[reqDate] : [];
      const reqBranchKey = qcNormalizeBranchCompareKey(reqBranchParam);
      const locations = reqBranchKey
        ? rawLocations.filter(
            (loc) => qcNormalizeBranchCompareKey(loc.branchName || qcSyncState.branchName) === reqBranchKey
          )
        : rawLocations;
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          ok: true,
          date: reqDate,
          branchName: qcSyncState.branchName,
          branchSlug: qcBuildBranchSlug(qcSyncState.branchName),
          updatedAtMillis: Date.now(),
          locations,
        })
      );
      return;
    }

    // 3. GET /api/qc/slump-sample-reports?date=YYYY-MM-DD
    if (req.method === 'GET' && pathname === '/api/qc/slump-sample-reports') {
      const reqDate = urlObj.searchParams.get('date');
      const list = reqDate
        ? qcLanReportsList.filter((r) => r.operationalDate === reqDate)
        : qcLanReportsList;
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, reports: list }));
      return;
    }

    // 4. POST /api/qc/slump-sample-reports (menerima laporan + foto dari Android FRP QC Lapangan)
    if (req.method === 'POST' && pathname === '/api/qc/slump-sample-reports') {
      const MAX_BODY_BYTES = 20 * 1024 * 1024; // 20 MB
      const chunks = [];
      let totalBytes = 0;
      let aborted = false;

      req.on('data', (chunk) => {
        totalBytes += chunk.length;
        if (totalBytes > MAX_BODY_BYTES) {
          aborted = true;
          res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: false, error: 'Ukuran payload foto terlalu besar (maks 20 MB).' }));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });

      req.on('end', () => {
        if (aborted) return;
        try {
          const rawText = Buffer.concat(chunks).toString('utf8');
          const body = JSON.parse(rawText);
          if (!body || typeof body !== 'object') {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: false, error: 'Body JSON tidak valid.' }));
            return;
          }
          if (!body.locationKey || !String(body.locationKey).trim()) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: false, error: 'Field locationKey wajib diisi.' }));
            return;
          }
          if (!body.namaAnggotaQc || !String(body.namaAnggotaQc).trim()) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: false, error: 'Field namaAnggotaQc wajib diisi.' }));
            return;
          }
          if (!Array.isArray(body.fotoSample) || body.fotoSample.length < 1) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: false, error: 'Wajib melampirkan minimal 1 foto pembuatan sample.' }));
            return;
          }
          if (!Array.isArray(body.fotoSlump) || body.fotoSlump.length < 1) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: false, error: 'Wajib melampirkan minimal 1 foto hasil slump test.' }));
            return;
          }

          const savedReport = upsertLanReportInMemoryAndDisk(body);
          qcSyncState.lastLanReportAt = new Date().toISOString();
          broadcastQcLanReportReceived(savedReport);
          broadcastQcSyncStatus();

          // Best-effort mirror ke Firestore jika Ticketing memiliki Service Account online (tidak memblokir respon LAN)
          if (qcSyncState.cloudEnabled && qcSyncState.credentials) {
            void pushReportToFirestore(savedReport);
          }

          res.writeHead(201, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: true, id: savedReport.id }));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: false, error: `Gagal memproses JSON: ${err?.message || err}` }));
        }
      });
      return;
    }

    // 5. GET /api/material/state (Struktur fasilitas, BP Silo, Buffer Silo, Kapsul Duduk & Kapal aktif untuk Android Anggota Bongkar Semen)
    if (req.method === 'GET' && pathname === '/api/material/state') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          ok: true,
          branchName: qcSyncState.branchName,
          branchSlug: qcBuildBranchSlug(qcSyncState.branchName),
          state: materialLanStateSnapshot,
          updatedAtMillis: Date.now(),
        })
      );
      return;
    }

    // 6. GET /api/material/transactions
    if (req.method === 'GET' && pathname === '/api/material/transactions') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, transactions: materialLanTransactionsList }));
      return;
    }

    // 7. POST /api/material/transactions (Menerima input Bongkar Kapal, Bongkar Truk, atau Transfer Langsir dari Android Anggota Bongkar Semen)
    if (req.method === 'POST' && pathname === '/api/material/transactions') {
      const chunks = [];
      let totalBytes = 0;
      let aborted = false;
      req.on('data', (chunk) => {
        totalBytes += chunk.length;
        if (totalBytes > 2 * 1024 * 1024) {
          aborted = true;
          res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: false, error: 'Payload terlalu besar.' }));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        if (aborted) return;
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (!body || typeof body !== 'object') {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: false, error: 'Body JSON tidak valid.' }));
            return;
          }
          if (!(Number(body.quantity) > 0)) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: false, error: 'Field quantity harus lebih dari 0.' }));
            return;
          }
          const savedTx = upsertMaterialLanTransaction({
            ...body,
            sourceChannel: 'ANDROID_BONGKAR_SEMEN',
          });
          broadcastMaterialTransactionReceived(savedTx);
          if (qcSyncState.cloudEnabled && qcSyncState.credentials) {
            void pushMaterialTransactionToFirestore(savedTx);
          }
          res.writeHead(201, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: true, id: savedTx.id, transaction: savedTx }));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: false, error: `JSON tidak valid: ${err?.message || err}` }));
        }
      });
      return;
    }

    // 8. GET /api/material/unload-commands (Daftar Perintah Bongkar Semen dari Logistik untuk Android Petugas Bongkar Semen)
    if (req.method === 'GET' && pathname === '/api/material/unload-commands') {
      const reqSlug = String(parsedUrl.searchParams.get('branchSlug') || '').trim().toUpperCase();
      const commands = reqSlug
        ? cementUnloadCommandsList.filter((c) => String(c.branchSlug || '').toUpperCase() === reqSlug)
        : cementUnloadCommandsList;
      const tankSessions = reqSlug
        ? cementUnloadTankSessionsList.filter((s) => String(s.branchSlug || '').toUpperCase() === reqSlug)
        : cementUnloadTankSessionsList;
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          ok: true,
          branchName: qcSyncState.branchName,
          branchSlug: qcBuildBranchSlug(qcSyncState.branchName),
          commands,
          tankSessions,
          updatedAtMillis: Date.now(),
        })
      );
      return;
    }

    // 9. POST /api/material/unload-tank-sessions (Menerima Mulai / Pause / Lanjut / Selesai per tangki dari Android Petugas Bongkar Semen)
    if (req.method === 'POST' && pathname === '/api/material/unload-tank-sessions') {
      const chunks = [];
      let totalBytes = 0;
      let aborted = false;
      req.on('data', (chunk) => {
        totalBytes += chunk.length;
        if (totalBytes > 2 * 1024 * 1024) {
          aborted = true;
          res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: false, error: 'Payload terlalu besar.' }));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        if (aborted) return;
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          const items = Array.isArray(body?.sessions) ? body.sessions : body ? [body] : [];
          if (!items.length) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: false, error: 'Data sesi tangki kosong.' }));
            return;
          }
          const savedList = [];
          for (const rawItem of items) {
            const saved = upsertCementUnloadTankSession(rawItem);
            if (!saved) continue;
            savedList.push(saved);
            broadcastCementTankSessionReceived(saved);
            if (qcSyncState.cloudEnabled && qcSyncState.credentials) {
              void pushCementTankSessionToFirestore(saved);
            }
          }
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: true, count: savedList.length, sessions: savedList }));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: false, error: `JSON tidak valid: ${err?.message || err}` }));
        }
      });
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: 'Endpoint LAN tidak ditemukan.' }));
  });

  server.on('error', (err) => {
    qcSyncState.lanRunning = false;
    qcSyncState.lanError =
      err && err.code === 'EADDRINUSE'
        ? `Port ${port} sudah dipakai aplikasi lain. Ubah port di Pengaturan Sync Android QC.`
        : err?.message || String(err);
    broadcastQcSyncStatus();
  });

  server.listen(port, '0.0.0.0', () => {
    qcSyncState.lanRunning = true;
    qcSyncState.lanError = null;
    qcLanHttpServer = server;
    broadcastQcSyncStatus();
  });
}

function setupTicketingQcSyncIpcHandlers() {
  loadQcLanDiskCaches();
  loadQcSyncConfigFromDiskOrEnv();
  startQcLanServer();
  void registerBranchInFirestore({ force: true });

  ipcMain.handle('qcSync:get-status', () => getQcSyncPublicStatus());

  ipcMain.handle('qcSync:save-config', (_event, payload = {}) => {
    try {
      if (typeof payload.cloudEnabled === 'boolean') qcSyncState.cloudEnabled = payload.cloudEnabled;
      if (typeof payload.projectId === 'string' && payload.projectId.trim()) {
        if (!qcIsValidProjectId(payload.projectId)) {
          return { ok: false, error: 'Format Firebase Project ID tidak valid.', status: getQcSyncPublicStatus() };
        }
        qcSyncState.projectId = payload.projectId.trim();
      }
      if (typeof payload.databaseId === 'string' && payload.databaseId.trim()) {
        if (!qcIsValidDatabaseId(payload.databaseId)) {
          return { ok: false, error: 'Format Firestore Database ID tidak valid.', status: getQcSyncPublicStatus() };
        }
        qcSyncState.databaseId = payload.databaseId.trim();
      }
      if (typeof payload.branchName === 'string' && payload.branchName.trim()) {
        qcSyncState.branchName = qcNormalizeBranchDisplay(payload.branchName);
      }
      if (typeof payload.companyName === 'string' && payload.companyName.trim()) {
        qcSyncState.companyName = payload.companyName.trim();
      }
      if (typeof payload.siteName === 'string' && payload.siteName.trim()) {
        qcSyncState.siteName = payload.siteName.trim();
      }
      if (typeof payload.serviceAccountJson === 'string' && payload.serviceAccountJson.trim()) {
        const parsedCreds = qcParseServiceAccount(payload.serviceAccountJson);
        qcSyncState.credentials = parsedCreds;
        if (!payload.projectId && parsedCreds.project_id) {
          qcSyncState.projectId = parsedCreds.project_id;
        }
        qcSyncState.source = 'userData';
        qcSyncState.tokenCache = { accessToken: null, expiresAt: 0 };
        qcSyncState.lastCloudError = null;
      }

      const prevLanEnabled = qcSyncState.lanEnabled;
      const prevLanPort = qcSyncState.lanPort;
      if (typeof payload.lanEnabled === 'boolean') qcSyncState.lanEnabled = payload.lanEnabled;
      if (payload.lanPort !== undefined) {
        const p = parseInt(String(payload.lanPort), 10);
        if (!Number.isInteger(p) || p < 1024 || p > 65535) {
          return { ok: false, error: 'Port LAN harus angka antara 1024 sampai 65535.', status: getQcSyncPublicStatus() };
        }
        qcSyncState.lanPort = p;
      }

      saveQcSyncConfigToDisk();
      if (prevLanEnabled !== qcSyncState.lanEnabled || prevLanPort !== qcSyncState.lanPort || !qcSyncState.lanRunning) {
        startQcLanServer();
      }
      void registerBranchInFirestore({ force: true });
      broadcastQcSyncStatus();
      return { ok: true, status: getQcSyncPublicStatus() };
    } catch (err) {
      return { ok: false, error: err?.message || String(err), status: getQcSyncPublicStatus() };
    }
  });

  ipcMain.handle('qcSync:clear-credentials', () => {
    try {
      qcSyncState.credentials = null;
      qcSyncState.source = 'none';
      qcSyncState.tokenCache = { accessToken: null, expiresAt: 0 };
      qcSyncState.lastCloudError = null;
      saveQcSyncConfigToDisk();
      broadcastQcSyncStatus();
      return { ok: true, status: getQcSyncPublicStatus() };
    } catch (err) {
      return { ok: false, error: err?.message || String(err), status: getQcSyncPublicStatus() };
    }
  });

  ipcMain.handle('qcSync:publish-locations', async (_event, payload = {}) => {
    const operationalDate = String(payload.operationalDate || '');
    const branchName = String(payload.branchName || qcSyncState.branchName || '').trim();
    if (typeof payload.companyName === 'string' && payload.companyName.trim()) {
      qcSyncState.companyName = payload.companyName.trim();
    }
    if (typeof payload.siteName === 'string' && payload.siteName.trim()) {
      qcSyncState.siteName = payload.siteName.trim();
    }
    const rawList = Array.isArray(payload.locations) ? payload.locations : [];
    const normalized = rawList.map((loc) =>
      normalizeCastingLocationForAndroid(loc, operationalDate, branchName)
    );

    if (operationalDate) {
      qcLanLocationsByDate[operationalDate] = normalized;
      saveQcLanLocationsDisk();
    }

    const [cloudRes] = await Promise.all([
      pushCastingLocationsToFirestore(operationalDate, normalized),
      registerBranchInFirestore({
        branchName,
        companyName: qcSyncState.companyName,
        siteName: qcSyncState.siteName,
        force: Boolean(payload.forceBranchRegister),
      }),
    ]);
    return {
      ok: true,
      lanCount: normalized.length,
      cloud: cloudRes,
      status: getQcSyncPublicStatus(),
    };
  });

  ipcMain.handle('qcSync:pull-reports', async (_event, payload = {}) => {
    const operationalDate = String(payload.operationalDate || '');
    const localLocsForDate = operationalDate ? qcLanLocationsByDate[operationalDate] : [];
    const lanReports = (operationalDate
      ? qcLanReportsList.filter((r) => r.operationalDate === operationalDate)
      : [...qcLanReportsList]
    ).filter((r) => qcIsReportForActiveBranch(r, qcSyncState.branchName, localLocsForDate));
    const cloudRes = await pullSlumpSampleReportsFromFirestore(operationalDate);

    // Gabungkan LAN + Cloud tanpa duplikat by id (yang lebih baru menang)
    const byId = new Map();
    for (const r of lanReports) {
      if (r && r.id) byId.set(r.id, r);
    }
    for (const r of cloudRes.reports || []) {
      if (!r || !r.id) continue;
      const existing = byId.get(r.id);
      if (!existing || String(r.updatedAt || '') >= String(existing.updatedAt || '')) {
        byId.set(r.id, r);
      }
    }

    return {
      ok: true,
      reports: Array.from(byId.values()),
      lanCount: lanReports.length,
      cloudCount: (cloudRes.reports || []).length,
      cloudOk: cloudRes.ok,
      cloudSkipped: cloudRes.skipped,
      cloudError: cloudRes.error,
      status: getQcSyncPublicStatus(),
    };
  });

  ipcMain.handle('qcSync:push-web-report', async (_event, report) => {
    if (!report || typeof report !== 'object') return { ok: false, error: 'Data laporan kosong.' };
    const saved = upsertLanReportInMemoryAndDisk(report);
    const cloudRes = await pushReportToFirestore(saved);
    return { ok: true, report: saved, cloud: cloudRes, status: getQcSyncPublicStatus() };
  });

  ipcMain.handle('qcSync:delete-lan-report', (_event, reportId) => {
    if (!reportId) return { ok: false };
    qcLanReportsList = qcLanReportsList.filter((r) => r.id !== reportId);
    saveQcLanReportsDisk();
    broadcastQcSyncStatus();
    return { ok: true };
  });

  // IPC Handlers: Stok Material Kepala Produksi & Sync Android Anggota Bongkar Semen
  loadMaterialLanDiskCaches();

  ipcMain.handle('materialSync:publish-state', async (_event, stateObj) => {
    if (!stateObj || typeof stateObj !== 'object') {
      return { ok: false, cloudOk: false, cloudSkipped: true, cloudError: 'State kosong.' };
    }
    materialLanStateSnapshot = stateObj;
    saveMaterialLanStateDisk();
    return pushSiteMaterialStateToFirestore(stateObj);
  });

  ipcMain.handle('materialSync:push-transaction', async (_event, tx) => {
    if (!tx || typeof tx !== 'object') {
      return { ok: false, cloudOk: false, cloudSkipped: true, cloudError: 'Transaksi kosong.' };
    }
    const saved = upsertMaterialLanTransaction(tx);
    return pushMaterialTransactionToFirestore(saved);
  });

  ipcMain.handle('materialSync:pull-transactions', async (_event, payload = {}) => {
    const branchSlug = String(payload.branchSlug || qcBuildBranchSlug(qcSyncState.branchName))
      .trim()
      .toUpperCase();
    const lanList = materialLanTransactionsList.filter(
      (t) => !branchSlug || String(t.branchSlug || '').toUpperCase() === branchSlug
    );
    const cloudRes = await pullMaterialTransactionsFromFirestore(branchSlug);

    const byId = new Map();
    for (const item of lanList) {
      if (item && item.id) byId.set(item.id, item);
    }
    for (const item of cloudRes.transactions || []) {
      if (item && item.id && !byId.has(item.id)) {
        byId.set(item.id, item);
      }
    }
    const merged = Array.from(byId.values()).sort((a, b) =>
      String(a.timestamp || '').localeCompare(String(b.timestamp || ''))
    );
    return {
      ok: true,
      transactions: merged,
      lanCount: lanList.length,
      cloudCount: (cloudRes.transactions || []).length,
      cloudOk: cloudRes.ok,
      cloudSkipped: cloudRes.skipped,
      cloudError: cloudRes.error,
    };
  });

  ipcMain.handle('materialSync:fetch-hmi-silos', async (_event, payload = {}) => {
    return fetchHmiLiveSilosFromFirestore(payload.branchName || qcSyncState.branchName);
  });

  ipcMain.handle('materialSync:publish-unload-command', async (_event, cmdObj) => {
    if (!cmdObj || typeof cmdObj !== 'object') {
      return { ok: false, cloudOk: false, cloudSkipped: true, cloudError: 'Perintah bongkar kosong.' };
    }
    const saved = upsertCementUnloadCommand(cmdObj);
    if (!saved) {
      return { ok: false, cloudOk: false, cloudSkipped: true, cloudError: 'ID perintah bongkar tidak valid.' };
    }
    const res = await pushCementUnloadCommandToFirestore(saved);
    return {
      ok: true,
      command: saved,
      lanOk: Boolean(qcSyncState.lanRunning),
      ...res,
    };
  });

  ipcMain.handle('materialSync:push-tank-session', async (_event, sessionObj) => {
    if (!sessionObj || typeof sessionObj !== 'object') {
      return { ok: false, cloudOk: false, cloudSkipped: true, cloudError: 'Data sesi tangki kosong.' };
    }
    const saved = upsertCementUnloadTankSession(sessionObj);
    if (!saved) {
      return { ok: false, cloudOk: false, cloudSkipped: true, cloudError: 'Data sesi tangki tidak valid.' };
    }
    const res = await pushCementTankSessionToFirestore(saved);
    return { ok: true, session: saved, ...res };
  });

  ipcMain.handle('materialSync:pull-tank-sessions', async (_event, payload = {}) => {
    const branchSlug = String(payload.branchSlug || qcBuildBranchSlug(qcSyncState.branchName))
      .trim()
      .toUpperCase();
    const commandId = payload.commandId ? String(payload.commandId).trim() : '';
    const lanList = cementUnloadTankSessionsList.filter((s) => {
      if (branchSlug && String(s.branchSlug || '').toUpperCase() !== branchSlug) return false;
      if (commandId && String(s.commandId || '') !== commandId) return false;
      return true;
    });
    const cloudRes = await pullCementTankSessionsFromFirestore(branchSlug, commandId);

    const byKey = new Map();
    for (const item of [...lanList, ...(cloudRes.sessions || [])]) {
      if (!item || !item.commandId || !item.tankNumber) continue;
      const key = `${item.commandId}__T${item.tankNumber}`;
      const prev = byKey.get(key);
      if (!prev || (Number(item.updatedAtMillis) || 0) >= (Number(prev.updatedAtMillis) || 0)) {
        byKey.set(key, item);
      }
    }
    const merged = Array.from(byKey.values());
    return {
      ok: true,
      sessions: merged,
      lanCount: lanList.length,
      cloudCount: (cloudRes.sessions || []).length,
      cloudOk: cloudRes.ok,
      cloudSkipped: cloudRes.skipped,
      cloudError: cloudRes.error,
    };
  });
}

app.on('second-instance', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});

app.on('ready', () => {
  Menu.setApplicationMenu(null);
  setupTicketingTelegramIpcHandlers();
  setupTicketingQcSyncIpcHandlers();
  setupDataVaultIpcHandlers({
    app,
    ipcMain,
    dialog,
    shell,
    appType: 'TICKETING',
    getMainWindow: () => mainWindow,
    getCloudContext: () => ({
      enabled: qcSyncState.cloudEnabled,
      projectId: qcSyncState.projectId,
      databaseId: qcSyncState.databaseId,
      credentials: qcSyncState.credentials,
      branchName: qcSyncState.branchName,
      plantCode: 'TICKETING',
    }),
  });
  createTicketingWindow();
});

app.on('before-quit', () => {
  stopTicketingTelegramPolling();
  stopQcLanServer();
});

app.on('window-all-closed', () => {
  stopTicketingTelegramPolling();
  stopQcLanServer();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (mainWindow === null) {
    createTicketingWindow();
  }
});

// Cetak langsung Surat Jalan ke Default Printer (Blangko Setengah A4 / Continuous Form 210mm x 139.7mm, Monokrom Dot Matrix)
ipcMain.handle('print:silent-ticket', async (_event, htmlContent, options = {}) => {
  if (typeof htmlContent !== 'string' || !htmlContent.trim()) {
    return { ok: false, error: 'Konten surat jalan kosong.' };
  }

  const widthMm = Number(options?.widthMm) > 50 ? Number(options.widthMm) : 210;
  const heightMm = Number(options?.heightMm) > 50 ? Number(options.heightMm) : 139.7;
  const silent = options?.silent !== false;

  const widthPx = Math.round((widthMm / 25.4) * 96);
  const heightPx = Math.round((heightMm / 25.4) * 96);

  let printWin = null;
  try {
    printWin = new BrowserWindow({
      show: false,
      width: widthPx,
      height: heightPx,
      backgroundColor: '#ffffff',
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
      },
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
          silent,
          printBackground: false,
          color: false,
          margins: { marginType: 'none' },
          ...(useCustomPageSize
            ? {
                pageSize: {
                  width: Math.round(widthMm * 1000),
                  height: Math.round(heightMm * 1000),
                },
              }
            : {}),
        };
        printWin.webContents.print(printOptions, (success, failureReason) => {
          resolve({
            ok: Boolean(success),
            error: success ? null : failureReason || 'Gagal mengirim perintah cetak ke default printer.',
          });
        });
      });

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
