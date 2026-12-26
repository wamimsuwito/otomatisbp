// ============================================================================
// FRP UNIFIED DATA VAULT ENGINE (TAHAP 1 + TAHAP 2)
// Melindungi 100% database aplikasi HMI & Admin Ticketing dari:
//   - Penghapusan folder %APPDATA% / instal ulang Windows (Drive C:)
//   - Kerusakan file saat mati listrik (atomic write + snapshot harian 60 hari)
//   - Kerusakan PC / ganti laptop (Full Compressed + Chunked Cloud Firestore Backup)
//
// Zero external dependencies (pure Node.js: fs, path, os, crypto, zlib, https).
// Dipakai bersama oleh electron.cjs (HMI) dan electron-ticketing.cjs (Ticketing).
// ============================================================================

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const zlib = require('zlib');
const https = require('https');

const VAULT_COLLECTION = 'frp_database_vault';
const GOOGLE_OAUTH_HOST = 'oauth2.googleapis.com';
const GOOGLE_OAUTH_PATH = '/token';
const FIRESTORE_API_HOST = 'firestore.googleapis.com';
const MAX_DAILY_LOCAL_SNAPSHOTS = 60;
const CLOUD_CHUNK_CHAR_SIZE = 550000; // Aman di bawah batas 1 MiB dokumen Firestore
const AUTO_CLOUD_BACKUP_INTERVAL_MS = 15 * 60 * 1000; // 15 menit

function normalizeBranchDisplay(raw) {
  return String(raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

function buildSlug(raw, fallback = 'DEFAULT', maxLen = 32) {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return (cleaned || fallback).slice(0, maxLen);
}

function getTodayIsoWib() {
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function ensureDirWritable(dirPath) {
  try {
    fs.mkdirSync(dirPath, { recursive: true });
    fs.accessSync(dirPath, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function atomicWriteJson(filePath, dataObj) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  const content = JSON.stringify(dataObj, null, 2);
  fs.writeFileSync(tmpPath, content, 'utf8');
  fs.renameSync(tmpPath, filePath);
  return Buffer.byteLength(content, 'utf8');
}

function safeReadJson(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function computeSha256(strOrBuf) {
  return crypto.createHash('sha256').update(strOrBuf).digest('hex');
}

function isPathInsideDir(targetPath, parentDir) {
  if (!targetPath || !parentDir) return false;
  const normTarget = path.resolve(targetPath).toLowerCase();
  const normParent = path.resolve(parentDir).toLowerCase();
  return normTarget === normParent || normTarget.startsWith(normParent + path.sep);
}

/**
 * Tentukan lokasi default Brankas Lokal DI LUAR %APPDATA%:
 * - Windows: D:\FRP_DATABASE\<APP> -> E:\FRP_DATABASE\<APP> -> C:\FRP_DATABASE\<APP>
 * - Non-Windows: <homedir>/FRP_DATABASE/<APP>
 */
function resolveDefaultPersistentVaultDir(appSubDir, appDataPath) {
  if (process.platform === 'win32') {
    const driveCandidates = ['D:\\', 'E:\\', 'F:\\'];
    for (const driveRoot of driveCandidates) {
      try {
        if (fs.existsSync(driveRoot)) {
          const candidate = path.join(driveRoot, 'FRP_DATABASE', appSubDir);
          if (ensureDirWritable(candidate)) {
            return candidate;
          }
        }
      } catch {
        // coba drive berikutnya
      }
    }
    const cFallback = path.join('C:\\', 'FRP_DATABASE', appSubDir);
    if (ensureDirWritable(cFallback)) {
      return cFallback;
    }
  }

  const homeFallback = path.join(os.homedir(), 'FRP_DATABASE', appSubDir);
  if (ensureDirWritable(homeFallback)) {
    return homeFallback;
  }

  // Fallback terakhir jika semua path di luar userData read-only
  const lastResort = path.join(appDataPath || os.tmpdir(), 'FRP_DATABASE', appSubDir);
  ensureDirWritable(lastResort);
  return lastResort;
}

/**
 * Daftar lokasi pointer konfigurasi vault di luar %APPDATA% agar jika %APPDATA% dihapus,
 * aplikasi tetap tahu folder custom pilihan pengguna.
 */
function getVaultPointerPaths(appSlug, userDataPath) {
  const filename = `frp-vault-pointer-${appSlug}.json`;
  const list = [];
  if (process.platform === 'win32') {
    const programData = process.env.ProgramData || 'C:\\ProgramData';
    list.push(path.join(programData, 'FRP_DataVault', filename));
    if (fs.existsSync('D:\\')) {
      list.push(path.join('D:\\', 'FRP_DATABASE', filename));
    }
    list.push(path.join('C:\\', 'FRP_DATABASE', filename));
  } else {
    list.push(path.join(os.homedir(), 'FRP_DATABASE', filename));
  }
  if (userDataPath) {
    list.push(path.join(userDataPath, filename));
  }
  return Array.from(new Set(list));
}

function getPersistentDropInServiceAccountPaths(vaultRootDir) {
  const candidates = [];
  if (vaultRootDir) {
    candidates.push(path.join(vaultRootDir, 'firebase-service-account.json'));
    candidates.push(path.join(path.dirname(vaultRootDir), 'firebase-service-account.json'));
  }
  if (process.platform === 'win32') {
    if (fs.existsSync('D:\\')) {
      candidates.push(path.join('D:\\', 'FRP_DATABASE', 'firebase-service-account.json'));
    }
    const programData = process.env.ProgramData || 'C:\\ProgramData';
    candidates.push(path.join(programData, 'FRP_DataVault', 'firebase-service-account.json'));
    candidates.push(path.join('C:\\', 'FRP_DATABASE', 'firebase-service-account.json'));
  } else {
    candidates.push(path.join(os.homedir(), 'FRP_DATABASE', 'firebase-service-account.json'));
  }
  return Array.from(new Set(candidates));
}

// ============================================================================
// FIRESTORE REST HELPERS (OAuth2 RS256 Service Account, Zero Dependencies)
// ============================================================================
function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function httpsJsonRequest({ hostname, path: reqPath, method = 'GET', headers = {}, body = null, timeoutMs = 25000 }) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      { hostname, port: 443, path: reqPath, method, headers, timeout: timeoutMs },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const rawText = Buffer.concat(chunks).toString('utf8');
          let parsed = null;
          try {
            parsed = rawText ? JSON.parse(rawText) : null;
          } catch {
            parsed = { raw: rawText };
          }
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve({ statusCode: res.statusCode, data: parsed });
          } else {
            const errMsg =
              (parsed && parsed.error && (parsed.error.message || parsed.error_description)) ||
              (parsed && parsed.error_description) ||
              `HTTP ${res.statusCode}: ${rawText.slice(0, 260)}`;
            const err = new Error(errMsg);
            err.statusCode = res.statusCode;
            reject(err);
          }
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('Koneksi Firestore timeout.')));
    req.on('error', (err) => reject(err));
    if (body) req.write(body);
    req.end();
  });
}

function fromFirestoreValue(fsVal) {
  if (!fsVal || typeof fsVal !== 'object') return null;
  if ('stringValue' in fsVal) return String(fsVal.stringValue);
  if ('integerValue' in fsVal) return Number(fsVal.integerValue);
  if ('doubleValue' in fsVal) return Number(fsVal.doubleValue);
  if ('booleanValue' in fsVal) return Boolean(fsVal.booleanValue);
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

function fromFirestoreFields(fields) {
  const out = {};
  if (!fields || typeof fields !== 'object') return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

// ============================================================================
// MAIN REGISTRATION FUNCTION (DIPANGGIL OLEH electron.cjs & electron-ticketing.cjs)
// ============================================================================
function setupDataVaultIpcHandlers(options) {
  const {
    app,
    ipcMain,
    dialog,
    shell,
    appType, // 'HMI' | 'TICKETING'
    getMainWindow,
    getCloudContext, // () => { enabled, projectId, databaseId, credentials, branchName, plantCode }
    broadcastFn, // optional: (channel, payload) => void
  } = options;

  const normalizedAppType = String(appType || 'HMI').toUpperCase() === 'TICKETING' ? 'TICKETING' : 'HMI';
  const appSlug = normalizedAppType.toLowerCase();
  const userDataPath = app.getPath('userData');
  const defaultVaultDir = resolveDefaultPersistentVaultDir(normalizedAppType, userDataPath);

  const vaultState = {
    appType: normalizedAppType,
    configuredFolderPath: '',
    activeRootDir: defaultVaultDir,
    outsideAppData: !isPathInsideDir(defaultVaultDir, userDataPath),
    autoCloudBackupEnabled: true,
    lastLocalSaveAt: null,
    lastLocalSaveBytes: 0,
    lastLocalKeyCount: 0,
    lastLocalChecksum: '',
    lastLocalError: null,
    lastCloudBackupAt: null,
    lastCloudBackupMs: 0,
    lastCloudBackupOk: null,
    lastCloudBackupDocId: null,
    lastCloudBackupBytes: 0,
    lastCloudBackupChunks: 0,
    lastCloudChecksum: '',
    lastCloudError: null,
    tokenCache: { accessToken: null, expiresAt: 0, clientEmail: '' },
  };

  function emitStatusUpdate() {
    const snapshot = getVaultPublicStatus();
    if (typeof broadcastFn === 'function') {
      broadcastFn('vault:status-updated', snapshot);
      return;
    }
    const win = typeof getMainWindow === 'function' ? getMainWindow() : null;
    if (win && !win.isDestroyed()) {
      win.webContents.send('vault:status-updated', snapshot);
    }
  }

  function loadVaultPointerConfig() {
    const pointerPaths = getVaultPointerPaths(appSlug, userDataPath);
    for (const ptrPath of pointerPaths) {
      const parsed = safeReadJson(ptrPath);
      if (parsed && typeof parsed === 'object') {
        if (typeof parsed.folderPath === 'string' && parsed.folderPath.trim()) {
          vaultState.configuredFolderPath = parsed.folderPath.trim();
        }
        if (typeof parsed.autoCloudBackupEnabled === 'boolean') {
          vaultState.autoCloudBackupEnabled = parsed.autoCloudBackupEnabled;
        }
        break;
      }
    }
    resolveActiveVaultRoot();
  }

  function saveVaultPointerConfig() {
    const payload = {
      appType: normalizedAppType,
      folderPath: vaultState.configuredFolderPath,
      autoCloudBackupEnabled: vaultState.autoCloudBackupEnabled,
      updatedAt: new Date().toISOString(),
    };
    const pointerPaths = getVaultPointerPaths(appSlug, userDataPath);
    for (const ptrPath of pointerPaths) {
      try {
        atomicWriteJson(ptrPath, payload);
      } catch {
        // beberapa lokasi (mis. ProgramData tanpa admin) mungkin read-only — lanjutkan ke lokasi lainnya
      }
    }
  }

  function resolveActiveVaultRoot() {
    if (vaultState.configuredFolderPath) {
      if (ensureDirWritable(vaultState.configuredFolderPath)) {
        vaultState.activeRootDir = vaultState.configuredFolderPath;
        vaultState.outsideAppData = !isPathInsideDir(vaultState.activeRootDir, userDataPath);
        return vaultState.activeRootDir;
      }
    }
    const fallback = resolveDefaultPersistentVaultDir(normalizedAppType, userDataPath);
    vaultState.activeRootDir = fallback;
    vaultState.outsideAppData = !isPathInsideDir(fallback, userDataPath);
    return fallback;
  }

  function getLatestStateFilePath() {
    return path.join(resolveActiveVaultRoot(), 'latest-state.json');
  }

  function getDailySnapshotsDir() {
    const dir = path.join(resolveActiveVaultRoot(), 'daily-snapshots');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  function getPreRestoreDir() {
    const dir = path.join(resolveActiveVaultRoot(), 'pre-restore-backups');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  function pruneOldDailySnapshots() {
    try {
      const dir = getDailySnapshotsDir();
      const files = fs
        .readdirSync(dir)
        .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
        .sort(); // lama -> baru
      if (files.length > MAX_DAILY_LOCAL_SNAPSHOTS) {
        const toRemove = files.slice(0, files.length - MAX_DAILY_LOCAL_SNAPSHOTS);
        for (const f of toRemove) {
          try {
            fs.unlinkSync(path.join(dir, f));
          } catch {
            // abaikan
          }
        }
      }
    } catch {
      // abaikan
    }
  }

  function listLocalSnapshotFiles() {
    const rootDir = resolveActiveVaultRoot();
    const items = [];

    const latestPath = path.join(rootDir, 'latest-state.json');
    if (fs.existsSync(latestPath)) {
      try {
        const stat = fs.statSync(latestPath);
        const parsed = safeReadJson(latestPath);
        if (parsed && parsed.data && typeof parsed.data === 'object') {
          items.push({
            id: 'latest-state.json',
            filePath: latestPath,
            kind: 'LATEST',
            label: 'Snapshot Terbaru (Otomatis)',
            savedAt: parsed.savedAt || stat.mtime.toISOString(),
            snapshotDate: parsed.snapshotDate || getTodayIsoWib(),
            branchName: parsed.branchName || '',
            plantCode: parsed.plantCode || '',
            keyCount: Object.keys(parsed.data).length,
            sizeBytes: stat.size,
            summary: parsed.summary || {},
          });
        }
      } catch {
        // abaikan
      }
    }

    const dailyDir = path.join(rootDir, 'daily-snapshots');
    if (fs.existsSync(dailyDir)) {
      const files = fs
        .readdirSync(dailyDir)
        .filter((f) => f.endsWith('.json'))
        .sort()
        .reverse();
      for (const file of files) {
        const full = path.join(dailyDir, file);
        try {
          const stat = fs.statSync(full);
          const parsed = safeReadJson(full);
          if (parsed && parsed.data && typeof parsed.data === 'object') {
            items.push({
              id: `daily-snapshots/${file}`,
              filePath: full,
              kind: 'DAILY',
              label: `Arsip Harian ${file.replace(/\.json$/, '')}`,
              savedAt: parsed.savedAt || stat.mtime.toISOString(),
              snapshotDate: parsed.snapshotDate || file.replace(/\.json$/, ''),
              branchName: parsed.branchName || '',
              plantCode: parsed.plantCode || '',
              keyCount: Object.keys(parsed.data).length,
              sizeBytes: stat.size,
              summary: parsed.summary || {},
            });
          }
        } catch {
          // abaikan
        }
      }
    }

    const preRestoreDir = path.join(rootDir, 'pre-restore-backups');
    if (fs.existsSync(preRestoreDir)) {
      const files = fs
        .readdirSync(preRestoreDir)
        .filter((f) => f.endsWith('.json'))
        .sort()
        .reverse()
        .slice(0, 10);
      for (const file of files) {
        const full = path.join(preRestoreDir, file);
        try {
          const stat = fs.statSync(full);
          const parsed = safeReadJson(full);
          if (parsed && parsed.data && typeof parsed.data === 'object') {
            items.push({
              id: `pre-restore-backups/${file}`,
              filePath: full,
              kind: 'PRE_RESTORE',
              label: `Cadangan Sebelum Restore (${file.replace(/^before-restore-/, '').replace(/\.json$/, '')})`,
              savedAt: parsed.savedAt || stat.mtime.toISOString(),
              snapshotDate: parsed.snapshotDate || '',
              branchName: parsed.branchName || '',
              plantCode: parsed.plantCode || '',
              keyCount: Object.keys(parsed.data).length,
              sizeBytes: stat.size,
              summary: parsed.summary || {},
            });
          }
        } catch {
          // abaikan
        }
      }
    }

    return items;
  }

  function resolveEffectiveCloudContext() {
    const ctx = typeof getCloudContext === 'function' ? getCloudContext() || {} : {};
    let credentials = ctx.credentials || null;
    let projectId = String(ctx.projectId || 'farika-batching-plant-3adc0').trim();
    const databaseId = String(ctx.databaseId || '(default)').trim();
    const enabled = ctx.enabled !== false;

    // Jika belum ada kredensial di %APPDATA% (misal %APPDATA% baru saja dihapus!),
    // coba cek file firebase-service-account.json di luar %APPDATA% (Drive D:\FRP_DATABASE\)
    if (!credentials) {
      const dropIns = getPersistentDropInServiceAccountPaths(vaultState.activeRootDir);
      for (const filePath of dropIns) {
        try {
          if (!fs.existsSync(filePath)) continue;
          const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
          if (
            parsed &&
            typeof parsed.client_email === 'string' &&
            typeof parsed.private_key === 'string' &&
            parsed.private_key.includes('BEGIN')
          ) {
            credentials = {
              client_email: parsed.client_email.trim(),
              private_key: parsed.private_key.replace(/\\n/g, '\n'),
              project_id: parsed.project_id ? String(parsed.project_id).trim() : projectId,
            };
            if (credentials.project_id) projectId = credentials.project_id;
            break;
          }
        } catch {
          // lanjutkan
        }
      }
    }

    return {
      enabled,
      configured: Boolean(credentials && credentials.private_key && credentials.client_email),
      credentials,
      projectId,
      databaseId,
      branchName: normalizeBranchDisplay(ctx.branchName || 'BAUNG - OKI') || 'BAUNG - OKI',
      plantCode: String(ctx.plantCode || (normalizedAppType === 'HMI' ? 'BP-01' : 'TICKETING')).trim(),
    };
  }

  async function getVaultOAuthAccessToken(cloudCtx) {
    if (!cloudCtx.credentials) {
      throw new Error('Kunci Firebase Service Account belum terpasang.');
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      vaultState.tokenCache.accessToken &&
      vaultState.tokenCache.clientEmail === cloudCtx.credentials.client_email &&
      vaultState.tokenCache.expiresAt > nowSec + 60
    ) {
      return vaultState.tokenCache.accessToken;
    }

    const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const claimSet = base64UrlEncode(
      JSON.stringify({
        iss: cloudCtx.credentials.client_email,
        scope: 'https://www.googleapis.com/auth/datastore',
        aud: `https://${GOOGLE_OAUTH_HOST}${GOOGLE_OAUTH_PATH}`,
        iat: nowSec,
        exp: nowSec + 3600,
      })
    );
    const unsigned = `${header}.${claimSet}`;
    const signer = crypto.createSign('RSA-SHA256');
    signer.update(unsigned);
    signer.end();
    const signature = base64UrlEncode(signer.sign(cloudCtx.credentials.private_key));
    const assertion = `${unsigned}.${signature}`;

    const formBody = `grant_type=${encodeURIComponent(
      'urn:ietf:params:oauth:grant-type:jwt-bearer'
    )}&assertion=${encodeURIComponent(assertion)}`;

    const { data } = await httpsJsonRequest({
      hostname: GOOGLE_OAUTH_HOST,
      path: GOOGLE_OAUTH_PATH,
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(formBody),
      },
      body: formBody,
      timeoutMs: 20000,
    });

    if (!data || !data.access_token) {
      throw new Error('Gagal memperoleh token akses Google OAuth2 untuk Cloud Vault.');
    }
    vaultState.tokenCache = {
      accessToken: data.access_token,
      expiresAt: nowSec + (Number(data.expires_in) || 3500),
      clientEmail: cloudCtx.credentials.client_email,
    };
    return data.access_token;
  }

  async function patchFirestoreDoc(cloudCtx, accessToken, docId, fields) {
    const safeProject = encodeURIComponent(cloudCtx.projectId);
    const safeDb = encodeURIComponent(cloudCtx.databaseId);
    const safeCol = encodeURIComponent(VAULT_COLLECTION);
    const safeDoc = encodeURIComponent(docId);
    const reqPath = `/v1/projects/${safeProject}/databases/${safeDb}/documents/${safeCol}/${safeDoc}`;
    const body = JSON.stringify({ fields });
    return httpsJsonRequest({
      hostname: FIRESTORE_API_HOST,
      path: reqPath,
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
      },
      body,
      timeoutMs: 30000,
    });
  }

  async function getFirestoreDoc(cloudCtx, accessToken, docId) {
    const safeProject = encodeURIComponent(cloudCtx.projectId);
    const safeDb = encodeURIComponent(cloudCtx.databaseId);
    const safeCol = encodeURIComponent(VAULT_COLLECTION);
    const safeDoc = encodeURIComponent(docId);
    const reqPath = `/v1/projects/${safeProject}/databases/${safeDb}/documents/${safeCol}/${safeDoc}`;
    const { data } = await httpsJsonRequest({
      hostname: FIRESTORE_API_HOST,
      path: reqPath,
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
      timeoutMs: 25000,
    });
    return data;
  }

  function buildCloudVaultDocIds(branchName, plantCode, snapshotDate) {
    const branchSlug = buildSlug(branchName, 'DEFAULT', 28);
    const plantSlug = buildSlug(plantCode, normalizedAppType === 'HMI' ? 'BP01' : 'MAIN', 20);
    const basePrefix =
      normalizedAppType === 'TICKETING'
        ? `TICKETING__${branchSlug}`
        : `HMI__${branchSlug}__${plantSlug}`;
    return {
      branchSlug,
      plantSlug,
      latestDocId: `${basePrefix}__LATEST`,
      dailyDocId: `${basePrefix}__${snapshotDate}`,
    };
  }

  function buildSnapshotBundle(payload) {
    const cloudCtx = resolveEffectiveCloudContext();
    const branchName = normalizeBranchDisplay(payload?.branchName || cloudCtx.branchName) || 'BAUNG - OKI';
    const plantCode = String(payload?.plantCode || cloudCtx.plantCode || '').trim();
    const dataMap = payload && payload.data && typeof payload.data === 'object' ? payload.data : {};
    const snapshotDate = getTodayIsoWib();
    const savedAt = new Date().toISOString();
    const keyCount = Object.keys(dataMap).length;
    const rawJson = JSON.stringify(dataMap);
    const checksum = computeSha256(rawJson);

    return {
      format: 'FRP_DATA_VAULT_V1',
      version: 1,
      appType: normalizedAppType,
      branchName,
      branchSlug: buildSlug(branchName, 'DEFAULT', 28),
      plantCode,
      machineName: os.hostname(),
      snapshotDate,
      savedAt,
      savedAtMillis: Date.now(),
      keyCount,
      checksum,
      summary: payload?.summary && typeof payload.summary === 'object' ? payload.summary : {},
      data: dataMap,
    };
  }

  function saveSnapshotToLocalVault(bundle) {
    try {
      const latestPath = getLatestStateFilePath();
      const bytes = atomicWriteJson(latestPath, bundle);

      const dailyPath = path.join(getDailySnapshotsDir(), `${bundle.snapshotDate}.json`);
      atomicWriteJson(dailyPath, bundle);
      pruneOldDailySnapshots();

      vaultState.lastLocalSaveAt = bundle.savedAt;
      vaultState.lastLocalSaveBytes = bytes;
      vaultState.lastLocalKeyCount = bundle.keyCount;
      vaultState.lastLocalChecksum = bundle.checksum;
      vaultState.lastLocalError = null;
      emitStatusUpdate();
      return { ok: true, filePath: latestPath, sizeBytes: bytes };
    } catch (err) {
      vaultState.lastLocalError = err?.message || String(err);
      emitStatusUpdate();
      return { ok: false, error: vaultState.lastLocalError };
    }
  }

  async function uploadBundleToCloudVault(bundle) {
    const cloudCtx = resolveEffectiveCloudContext();
    if (!cloudCtx.enabled || !cloudCtx.configured) {
      return {
        ok: false,
        skipped: true,
        error: !cloudCtx.configured
          ? 'Kunci Firebase Service Account belum terpasang.'
          : 'Cloud Sync sedang dinonaktifkan.',
      };
    }

    try {
      const accessToken = await getVaultOAuthAccessToken(cloudCtx);
      const rawJsonStr = JSON.stringify(bundle);
      const rawBytes = Buffer.byteLength(rawJsonStr, 'utf8');
      const gzippedBuf = zlib.gzipSync(Buffer.from(rawJsonStr, 'utf8'), { level: 6 });
      const gzipBase64 = gzippedBuf.toString('base64');
      const sha256 = computeSha256(gzippedBuf);

      const chunks = [];
      for (let offset = 0; offset < gzipBase64.length; offset += CLOUD_CHUNK_CHAR_SIZE) {
        chunks.push(gzipBase64.slice(offset, offset + CLOUD_CHUNK_CHAR_SIZE));
      }
      if (chunks.length === 0) chunks.push('');

      const { branchSlug, plantSlug, latestDocId, dailyDocId } = buildCloudVaultDocIds(
        bundle.branchName,
        bundle.plantCode,
        bundle.snapshotDate
      );

      // Tulis ke LATEST dan snapshot harian hari ini (anti-hapus riwayat harian)
      const targetDocIds = [latestDocId, dailyDocId];
      for (const manifestDocId of targetDocIds) {
        for (let i = 0; i < chunks.length; i++) {
          const chunkDocId = `${manifestDocId}__chunk_${i}`;
          await patchFirestoreDoc(cloudCtx, accessToken, chunkDocId, {
            docKind: { stringValue: 'CHUNK' },
            parentVaultId: { stringValue: manifestDocId },
            appType: { stringValue: normalizedAppType },
            branchSlug: { stringValue: branchSlug },
            chunkIndex: { integerValue: String(i) },
            totalChunks: { integerValue: String(chunks.length) },
            gzipBase64Part: { stringValue: chunks[i] },
            updatedAtMillis: { integerValue: String(bundle.savedAtMillis) },
          });
        }

        await patchFirestoreDoc(cloudCtx, accessToken, manifestDocId, {
          docKind: { stringValue: 'MANIFEST' },
          vaultId: { stringValue: manifestDocId },
          snapshotKind: { stringValue: manifestDocId === latestDocId ? 'LATEST' : 'DAILY' },
          appType: { stringValue: normalizedAppType },
          branchName: { stringValue: bundle.branchName },
          branchSlug: { stringValue: branchSlug },
          plantCode: { stringValue: bundle.plantCode || '' },
          plantSlug: { stringValue: plantSlug },
          machineName: { stringValue: bundle.machineName },
          snapshotDate: { stringValue: bundle.snapshotDate },
          savedAt: { stringValue: bundle.savedAt },
          savedAtMillis: { integerValue: String(bundle.savedAtMillis) },
          keyCount: { integerValue: String(bundle.keyCount) },
          rawBytes: { integerValue: String(rawBytes) },
          compressedBytes: { integerValue: String(gzippedBuf.length) },
          chunkCount: { integerValue: String(chunks.length) },
          sha256: { stringValue: sha256 },
          summaryJson: { stringValue: JSON.stringify(bundle.summary || {}) },
          isDeleted: { booleanValue: false },
        });
      }

      vaultState.lastCloudBackupAt = bundle.savedAt;
      vaultState.lastCloudBackupMs = Date.now();
      vaultState.lastCloudBackupOk = true;
      vaultState.lastCloudBackupDocId = latestDocId;
      vaultState.lastCloudBackupBytes = gzippedBuf.length;
      vaultState.lastCloudBackupChunks = chunks.length;
      vaultState.lastCloudChecksum = bundle.checksum;
      vaultState.lastCloudError = null;
      emitStatusUpdate();

      return {
        ok: true,
        skipped: false,
        docId: latestDocId,
        dailyDocId,
        rawBytes,
        compressedBytes: gzippedBuf.length,
        chunkCount: chunks.length,
      };
    } catch (err) {
      vaultState.lastCloudBackupOk = false;
      vaultState.lastCloudError = err?.message || String(err);
      emitStatusUpdate();
      return { ok: false, skipped: false, error: vaultState.lastCloudError };
    }
  }

  async function listCloudSnapshots(branchOverride) {
    const cloudCtx = resolveEffectiveCloudContext();
    if (!cloudCtx.configured) {
      return { ok: false, snapshots: [], error: 'Kunci Firebase Service Account belum terpasang.' };
    }
    try {
      const accessToken = await getVaultOAuthAccessToken(cloudCtx);
      const safeProject = encodeURIComponent(cloudCtx.projectId);
      const safeDb = encodeURIComponent(cloudCtx.databaseId);
      const reqPath = `/v1/projects/${safeProject}/databases/${safeDb}/documents:runQuery`;
      const targetBranchSlug = buildSlug(branchOverride || cloudCtx.branchName, 'DEFAULT', 28);

      const queryBody = JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: VAULT_COLLECTION }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'appType' },
              op: 'EQUAL',
              value: { stringValue: normalizedAppType },
            },
          },
          limit: 300,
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
        timeoutMs: 25000,
      });

      const snapshots = [];
      if (Array.isArray(data)) {
        for (const row of data) {
          if (!row || !row.document || !row.document.fields) continue;
          const doc = fromFirestoreFields(row.document.fields);
          if (doc.docKind !== 'MANIFEST') continue;
          if (doc.isDeleted === true) continue;
          // Jika filter cabang diisi, utamakan cabang aktif (tapi jika branchOverride === '__ALL__', tampilkan semua cabang)
          if (branchOverride !== '__ALL__' && targetBranchSlug && doc.branchSlug !== targetBranchSlug) {
            continue;
          }
          let summary = {};
          try {
            summary = doc.summaryJson ? JSON.parse(doc.summaryJson) : {};
          } catch {
            summary = {};
          }
          snapshots.push({
            vaultId: String(doc.vaultId || ''),
            snapshotKind: String(doc.snapshotKind || 'DAILY'),
            appType: String(doc.appType || normalizedAppType),
            branchName: String(doc.branchName || ''),
            branchSlug: String(doc.branchSlug || ''),
            plantCode: String(doc.plantCode || ''),
            machineName: String(doc.machineName || ''),
            snapshotDate: String(doc.snapshotDate || ''),
            savedAt: String(doc.savedAt || ''),
            savedAtMillis: Number(doc.savedAtMillis) || 0,
            keyCount: Number(doc.keyCount) || 0,
            rawBytes: Number(doc.rawBytes) || 0,
            compressedBytes: Number(doc.compressedBytes) || 0,
            chunkCount: Number(doc.chunkCount) || 1,
            summary,
          });
        }
      }

      snapshots.sort((a, b) => {
        if (a.snapshotKind === 'LATEST' && b.snapshotKind !== 'LATEST') return -1;
        if (b.snapshotKind === 'LATEST' && a.snapshotKind !== 'LATEST') return 1;
        return (b.savedAtMillis || 0) - (a.savedAtMillis || 0);
      });

      return { ok: true, snapshots, error: null };
    } catch (err) {
      return { ok: false, snapshots: [], error: err?.message || String(err) };
    }
  }

  async function downloadAndVerifyCloudSnapshot(vaultId) {
    const cloudCtx = resolveEffectiveCloudContext();
    if (!cloudCtx.configured) {
      return { ok: false, error: 'Kunci Firebase Service Account belum terpasang.' };
    }
    try {
      const accessToken = await getVaultOAuthAccessToken(cloudCtx);
      const manifestRaw = await getFirestoreDoc(cloudCtx, accessToken, vaultId);
      if (!manifestRaw || !manifestRaw.fields) {
        return { ok: false, error: `Snapshot Cloud "${vaultId}" tidak ditemukan.` };
      }
      const manifest = fromFirestoreFields(manifestRaw.fields);
      const chunkCount = Math.max(1, Number(manifest.chunkCount) || 1);

      const parts = [];
      for (let i = 0; i < chunkCount; i++) {
        const chunkRaw = await getFirestoreDoc(cloudCtx, accessToken, `${vaultId}__chunk_${i}`);
        if (!chunkRaw || !chunkRaw.fields) {
          return { ok: false, error: `Bagian backup Cloud ke-${i + 1} tidak lengkap.` };
        }
        const chunkObj = fromFirestoreFields(chunkRaw.fields);
        parts.push(String(chunkObj.gzipBase64Part || ''));
      }

      const gzipBuf = Buffer.from(parts.join(''), 'base64');
      const actualSha = computeSha256(gzipBuf);
      if (manifest.sha256 && actualSha !== manifest.sha256) {
        return {
          ok: false,
          error: 'Verifikasi integritas SHA-256 backup Cloud gagal (data mungkin terpotong).',
        };
      }

      const jsonStr = zlib.gunzipSync(gzipBuf).toString('utf8');
      const bundle = JSON.parse(jsonStr);
      if (!bundle || !bundle.data || typeof bundle.data !== 'object') {
        return { ok: false, error: 'Struktur backup Cloud tidak valid.' };
      }

      // Simpan cadangan kondisi sebelum restore ke pre-restore-backups agar bisa di-undo
      try {
        const currentLatest = safeReadJson(getLatestStateFilePath());
        if (currentLatest && currentLatest.data && Object.keys(currentLatest.data).length > 0) {
          const tsTag = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
          atomicWriteJson(path.join(getPreRestoreDir(), `before-restore-${tsTag}.json`), currentLatest);
        }
      } catch {
        // abaikan
      }

      // Cerminkan langsung ke Brankas Lokal (Drive D:) agar boot berikutnya konsisten
      saveSnapshotToLocalVault(bundle);

      return {
        ok: true,
        bundle,
        error: null,
      };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  }

  function getVaultPublicStatus() {
    const cloudCtx = resolveEffectiveCloudContext();
    const localItems = listLocalSnapshotFiles();
    const dailyCount = localItems.filter((i) => i.kind === 'DAILY').length;
    const latestItem = localItems.find((i) => i.kind === 'LATEST') || null;
    return {
      supported: true,
      appType: normalizedAppType,
      activeRootDir: vaultState.activeRootDir,
      configuredFolderPath: vaultState.configuredFolderPath,
      outsideAppData: vaultState.outsideAppData,
      autoCloudBackupEnabled: vaultState.autoCloudBackupEnabled,
      cloudConfigured: cloudCtx.configured,
      cloudEnabled: cloudCtx.enabled,
      projectId: cloudCtx.projectId,
      databaseId: cloudCtx.databaseId,
      branchName: cloudCtx.branchName,
      branchSlug: buildSlug(cloudCtx.branchName, 'DEFAULT', 28),
      plantCode: cloudCtx.plantCode,
      dailySnapshotCount: dailyCount,
      latestLocalSavedAt: vaultState.lastLocalSaveAt || latestItem?.savedAt || null,
      latestLocalKeyCount: vaultState.lastLocalKeyCount || latestItem?.keyCount || 0,
      latestLocalBytes: vaultState.lastLocalSaveBytes || latestItem?.sizeBytes || 0,
      lastLocalError: vaultState.lastLocalError,
      lastCloudBackupAt: vaultState.lastCloudBackupAt,
      lastCloudBackupOk: vaultState.lastCloudBackupOk,
      lastCloudBackupDocId: vaultState.lastCloudBackupDocId,
      lastCloudBackupBytes: vaultState.lastCloudBackupBytes,
      lastCloudBackupChunks: vaultState.lastCloudBackupChunks,
      lastCloudError: vaultState.lastCloudError,
    };
  }

  // Muat pointer folder saat startup
  loadVaultPointerConfig();
  const existingLatest = safeReadJson(getLatestStateFilePath());
  if (existingLatest && existingLatest.data) {
    vaultState.lastLocalSaveAt = existingLatest.savedAt || null;
    vaultState.lastLocalKeyCount = Object.keys(existingLatest.data).length;
    vaultState.lastLocalChecksum = existingLatest.checksum || '';
  }

  // ============================================================================
  // IPC HANDLERS (UNIFIED UNTUK HMI & TICKETING)
  // ============================================================================
  ipcMain.handle('vault:get-status', () => getVaultPublicStatus());

  ipcMain.handle('vault:set-auto-cloud', (_event, enabled) => {
    vaultState.autoCloudBackupEnabled = Boolean(enabled);
    saveVaultPointerConfig();
    emitStatusUpdate();
    return { ok: true, status: getVaultPublicStatus() };
  });

  ipcMain.handle('vault:select-folder', async () => {
    const win = typeof getMainWindow === 'function' ? getMainWindow() : null;
    const res = await dialog.showOpenDialog(win || undefined, {
      title: `Pilih Folder Brankas Data ${normalizedAppType} (Disarankan Drive D: / E:)`,
      defaultPath: vaultState.activeRootDir,
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || !res.filePaths || res.filePaths.length === 0) {
      return { ok: false, canceled: true, status: getVaultPublicStatus() };
    }
    const chosen = res.filePaths[0];
    if (!ensureDirWritable(chosen)) {
      return {
        ok: false,
        canceled: false,
        error: 'Folder yang dipilih tidak dapat ditulisi. Pilih folder lain di Drive D: atau E:.',
        status: getVaultPublicStatus(),
      };
    }

    // Salin snapshot terakhir ke folder baru agar langsung aman
    const prevLatest = safeReadJson(getLatestStateFilePath());
    vaultState.configuredFolderPath = chosen;
    resolveActiveVaultRoot();
    saveVaultPointerConfig();
    if (prevLatest && prevLatest.data) {
      saveSnapshotToLocalVault(prevLatest);
    }
    emitStatusUpdate();
    return { ok: true, canceled: false, folderPath: vaultState.activeRootDir, status: getVaultPublicStatus() };
  });

  ipcMain.handle('vault:open-folder', async () => {
    try {
      const dir = resolveActiveVaultRoot();
      fs.mkdirSync(dir, { recursive: true });
      const errMsg = await shell.openPath(dir);
      return { ok: !errMsg, error: errMsg || null };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('vault:read-latest-local', () => {
    const latestPath = getLatestStateFilePath();
    const parsed = safeReadJson(latestPath);
    if (parsed && parsed.data && typeof parsed.data === 'object' && Object.keys(parsed.data).length > 0) {
      return {
        ok: true,
        found: true,
        filePath: latestPath,
        bundle: parsed,
        status: getVaultPublicStatus(),
      };
    }
    return { ok: true, found: false, filePath: latestPath, bundle: null, status: getVaultPublicStatus() };
  });

  ipcMain.handle('vault:save-snapshot', async (_event, payload = {}) => {
    const bundle = buildSnapshotBundle(payload);
    if (bundle.keyCount === 0) {
      return { ok: false, skipped: true, error: 'Snapshot kosong, tidak menimpa Brankas.', status: getVaultPublicStatus() };
    }

    const localRes = saveSnapshotToLocalVault(bundle);
    let cloudRes = null;

    const shouldAutoCloud =
      Boolean(payload.uploadToCloud) ||
      (vaultState.autoCloudBackupEnabled &&
        bundle.checksum !== vaultState.lastCloudChecksum &&
        Date.now() - (vaultState.lastCloudBackupMs || 0) >= AUTO_CLOUD_BACKUP_INTERVAL_MS);

    if (shouldAutoCloud) {
      cloudRes = await uploadBundleToCloudVault(bundle);
    }

    return {
      ok: localRes.ok,
      local: localRes,
      cloud: cloudRes,
      status: getVaultPublicStatus(),
    };
  });

  ipcMain.handle('vault:list-local-snapshots', () => {
    return { ok: true, snapshots: listLocalSnapshotFiles(), status: getVaultPublicStatus() };
  });

  ipcMain.handle('vault:restore-local-snapshot', (_event, snapshotId) => {
    const items = listLocalSnapshotFiles();
    const target = items.find((i) => i.id === snapshotId || i.filePath === snapshotId);
    if (!target) {
      return { ok: false, error: 'File snapshot lokal tidak ditemukan.' };
    }
    const parsed = safeReadJson(target.filePath);
    if (!parsed || !parsed.data || typeof parsed.data !== 'object') {
      return { ok: false, error: 'Isi file snapshot lokal tidak valid.' };
    }

    // Simpan cadangan sebelum restore
    try {
      const currentLatest = safeReadJson(getLatestStateFilePath());
      if (currentLatest && currentLatest.data && Object.keys(currentLatest.data).length > 0) {
        const tsTag = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        atomicWriteJson(path.join(getPreRestoreDir(), `before-restore-${tsTag}.json`), currentLatest);
      }
    } catch {
      // abaikan
    }

    return { ok: true, bundle: parsed, status: getVaultPublicStatus() };
  });

  ipcMain.handle('vault:export-file', async (_event, payload = {}) => {
    const win = typeof getMainWindow === 'function' ? getMainWindow() : null;
    const bundle = buildSnapshotBundle(payload);
    const defaultName = `FRP_BACKUP_${normalizedAppType}_${bundle.branchSlug}_${bundle.snapshotDate}.json`;
    const res = await dialog.showSaveDialog(win || undefined, {
      title: `Simpan File Backup ${normalizedAppType} (Flashdisk / Google Drive)`,
      defaultPath: path.join(vaultState.activeRootDir, defaultName),
      filters: [{ name: 'FRP Database Backup (.json)', extensions: ['json'] }],
    });
    if (res.canceled || !res.filePath) {
      return { ok: false, canceled: true };
    }
    try {
      const bytes = atomicWriteJson(res.filePath, bundle);
      return { ok: true, canceled: false, filePath: res.filePath, sizeBytes: bytes };
    } catch (err) {
      return { ok: false, canceled: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('vault:import-file', async () => {
    const win = typeof getMainWindow === 'function' ? getMainWindow() : null;
    const res = await dialog.showOpenDialog(win || undefined, {
      title: `Pilih File Backup Database ${normalizedAppType} (.json)`,
      defaultPath: vaultState.activeRootDir,
      properties: ['openFile'],
      filters: [{ name: 'FRP Database Backup (.json)', extensions: ['json'] }],
    });
    if (res.canceled || !res.filePaths || res.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }
    const parsed = safeReadJson(res.filePaths[0]);
    if (!parsed || !parsed.data || typeof parsed.data !== 'object') {
      return {
        ok: false,
        canceled: false,
        error: 'File tidak valid atau bukan format Backup Brankas FRP.',
      };
    }
    if (parsed.appType && parsed.appType !== normalizedAppType) {
      return {
        ok: false,
        canceled: false,
        error: `File backup ini milik aplikasi ${parsed.appType}, bukan ${normalizedAppType}.`,
      };
    }

    // Cadangkan data saat ini sebelum menimpa
    try {
      const currentLatest = safeReadJson(getLatestStateFilePath());
      if (currentLatest && currentLatest.data && Object.keys(currentLatest.data).length > 0) {
        const tsTag = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        atomicWriteJson(path.join(getPreRestoreDir(), `before-restore-${tsTag}.json`), currentLatest);
      }
    } catch {
      // abaikan
    }
    saveSnapshotToLocalVault(parsed);
    return { ok: true, canceled: false, filePath: res.filePaths[0], bundle: parsed, status: getVaultPublicStatus() };
  });

  ipcMain.handle('vault:backup-cloud-now', async (_event, payload = {}) => {
    const bundle = buildSnapshotBundle(payload);
    if (bundle.keyCount === 0) {
      return { ok: false, error: 'Tidak ada data untuk dibackup ke Cloud.', status: getVaultPublicStatus() };
    }
    saveSnapshotToLocalVault(bundle);
    const cloudRes = await uploadBundleToCloudVault(bundle);
    return {
      ok: cloudRes.ok,
      cloud: cloudRes,
      error: cloudRes.error || null,
      status: getVaultPublicStatus(),
    };
  });

  ipcMain.handle('vault:list-cloud-snapshots', async (_event, payload = {}) => {
    const res = await listCloudSnapshots(payload?.branchFilter);
    return { ...res, status: getVaultPublicStatus() };
  });

  ipcMain.handle('vault:restore-cloud-snapshot', async (_event, vaultId) => {
    if (!vaultId) return { ok: false, error: 'ID snapshot Cloud kosong.' };
    const res = await downloadAndVerifyCloudSnapshot(String(vaultId));
    return { ...res, status: getVaultPublicStatus() };
  });

  return {
    getVaultPublicStatus,
    getActiveRootDir: () => resolveActiveVaultRoot(),
    getPersistentDropInServiceAccountPaths: () =>
      getPersistentDropInServiceAccountPaths(vaultState.activeRootDir),
  };
}

module.exports = {
  setupDataVaultIpcHandlers,
  getPersistentDropInServiceAccountPaths,
  resolveDefaultPersistentVaultDir,
};
