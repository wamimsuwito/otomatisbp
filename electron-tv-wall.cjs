// electron-tv-wall.cjs
// Dedicated Electron Main Process khusus aplikasi desktop PORTABLE:
// "FRP TV Wall Monitor" (100% READ-ONLY — PANTAU SAJA)
//
// KEAMANAN:
// - Strictly READ-ONLY: hanya HTTP GET dan POST :runQuery ke Google Firestore REST API.
// - TIDAK ADA PATCH, POST tulis dokumen, maupun DELETE ke Firestore.
// - TIDAK ADA driver serialport, Arduino, PLC, lisensi, atau tombol kendali jarak jauh.
const { app, BrowserWindow, Menu, screen, ipcMain, safeStorage, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const https = require('https');
const crypto = require('crypto');

if (process.platform === 'win32' && typeof app.setAppUserModelId === 'function') {
  app.setAppUserModelId('com.farikariauperkasa.tvwall');
}

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
}

let mainWindow = null;

const DEFAULT_CLOUD_PROJECT_ID = 'farika-batching-plant-3adc0';
const DEFAULT_CLOUD_DATABASE_ID = '(default)';
const DEFAULT_HISTORY_COLLECTION = 'plant_daily_history';
const DEFAULT_REFRESH_INTERVAL_SEC = 5;
const DEFAULT_STALE_THRESHOLD_SEC = 120;
const DEFAULT_AUTO_ROTATE_SEC = 0;

const GOOGLE_OAUTH_TOKEN_HOST = 'oauth2.googleapis.com';
const GOOGLE_OAUTH_TOKEN_PATH = '/token';
const FIRESTORE_API_HOST = 'firestore.googleapis.com';
const CLOUD_SYNC_CONFIG_FILENAME = 'tv-wall-cloud-config.json';
const DROP_IN_SERVICE_ACCOUNT_FILENAME = 'firebase-service-account.json';
const REQUEST_TIMEOUT_MS = 12000;

let fetchLiveInFlight = false;
let fetchHistoryInFlight = false;

let cloudState = {
  enabled: true,
  projectId: process.env.FIREBASE_PROJECT_ID || DEFAULT_CLOUD_PROJECT_ID,
  databaseId: process.env.FIREBASE_DATABASE_ID || DEFAULT_CLOUD_DATABASE_ID,
  historyCollection: DEFAULT_HISTORY_COLLECTION,
  refreshIntervalSec: DEFAULT_REFRESH_INTERVAL_SEC,
  staleThresholdSec: DEFAULT_STALE_THRESHOLD_SEC,
  autoRotateSec: DEFAULT_AUTO_ROTATE_SEC,
  source: 'none', // 'userData' | 'env' | 'file' | 'none'
  credentials: null,
  tokenCache: { accessToken: null, expiresAt: 0 },
  lastSyncAt: null,
  lastSyncOk: null,
  lastError: null,
  lastDocId: null,
  lastSummary: null
};

function isValidFirebaseProjectId(val) {
  return typeof val === 'string' && /^[a-zA-Z0-9-]{4,80}$/.test(val.trim());
}

function isValidFirestoreDatabaseId(val) {
  return typeof val === 'string' && /^(\(default\)|[a-zA-Z0-9-]{3,100})$/.test(val.trim());
}

function isValidCollectionName(val) {
  return typeof val === 'string' && /^[a-zA-Z0-9_-]{3,80}$/.test(val.trim());
}

function clampInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function parseAndValidateServiceAccount(rawInput) {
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
  if (!obj || typeof obj !== 'object' || obj.type !== 'service_account') {
    throw new Error('File bukan Firebase Service Account JSON yang valid.');
  }
  const clientEmail = typeof obj.client_email === 'string' ? obj.client_email.trim() : '';
  const privateKey = typeof obj.private_key === 'string' ? obj.private_key.replace(/\\n/g, '\n').trim() : '';
  const projectId = typeof obj.project_id === 'string' ? obj.project_id.trim() : '';
  if (!clientEmail || !privateKey.includes('PRIVATE KEY')) {
    throw new Error('client_email atau private_key tidak valid.');
  }
  return {
    client_email: clientEmail,
    private_key: privateKey,
    project_id: projectId || DEFAULT_CLOUD_PROJECT_ID
  };
}

function isDpapiAvailable() {
  try {
    return Boolean(safeStorage && typeof safeStorage.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable());
  } catch {
    return false;
  }
}

function encryptSecretString(plainText) {
  try {
    if (isDpapiAvailable()) {
      return {
        encrypted: true,
        value: safeStorage.encryptString(plainText).toString('base64')
      };
    }
  } catch {
    // fallback base64
  }
  return { encrypted: false, value: Buffer.from(plainText, 'utf8').toString('base64') };
}

function decryptSecretString(payload) {
  if (!payload || typeof payload.value !== 'string') return '';
  const buf = Buffer.from(payload.value, 'base64');
  if (payload.encrypted && safeStorage && typeof safeStorage.decryptString === 'function') {
    return safeStorage.decryptString(buf);
  }
  return buf.toString('utf8');
}

function getCloudConfigPath() {
  return path.join(app.getPath('userData'), CLOUD_SYNC_CONFIG_FILENAME);
}

function getCloudPublicStatus() {
  return {
    supported: true,
    configured: Boolean(cloudState.credentials && cloudState.credentials.private_key),
    enabled: Boolean(cloudState.enabled),
    encryptionAvailable: isDpapiAvailable(),
    source: cloudState.source,
    projectId: cloudState.projectId,
    databaseId: cloudState.databaseId,
    historyCollection: cloudState.historyCollection,
    refreshIntervalSec: cloudState.refreshIntervalSec,
    staleThresholdSec: cloudState.staleThresholdSec,
    autoRotateSec: cloudState.autoRotateSec,
    // Sengaja tidak mengirimkan client_email maupun private_key ke tampilan layar
    clientEmail: '',
    lastSyncAt: cloudState.lastSyncAt,
    lastSyncOk: cloudState.lastSyncOk,
    lastError: cloudState.lastError,
    lastDocId: cloudState.lastDocId,
    lastSummary: cloudState.lastSummary
  };
}

function broadcastCloudStatus() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.webContents.send('cloudSync:status-updated', getCloudPublicStatus());
    } catch {
      // ignore
    }
  }
}

function applyMonitorSettingsFromObject(parsed) {
  if (!parsed || typeof parsed !== 'object') return;
  if (isValidCollectionName(parsed.historyCollection)) {
    cloudState.historyCollection = parsed.historyCollection.trim();
  }
  if (parsed.refreshIntervalSec !== undefined) {
    cloudState.refreshIntervalSec = clampInt(parsed.refreshIntervalSec, 3, 120, DEFAULT_REFRESH_INTERVAL_SEC);
  }
  if (parsed.staleThresholdSec !== undefined) {
    cloudState.staleThresholdSec = clampInt(parsed.staleThresholdSec, 30, 3600, DEFAULT_STALE_THRESHOLD_SEC);
  }
  if (parsed.autoRotateSec !== undefined) {
    cloudState.autoRotateSec = clampInt(parsed.autoRotateSec, 0, 300, DEFAULT_AUTO_ROTATE_SEC);
  }
}

function tryLoadConfigFile(cfgPath, sourceLabel) {
  if (!fs.existsSync(cfgPath)) return false;
  try {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    if (isValidFirebaseProjectId(parsed.projectId)) cloudState.projectId = parsed.projectId.trim();
    if (isValidFirestoreDatabaseId(parsed.databaseId)) cloudState.databaseId = parsed.databaseId.trim();
    applyMonitorSettingsFromObject(parsed);
    if (parsed.clientEmail && parsed.privateKeyPayload) {
      const decryptedKey = decryptSecretString(parsed.privateKeyPayload);
      cloudState.credentials = parseAndValidateServiceAccount({
        type: 'service_account',
        client_email: parsed.clientEmail,
        private_key: decryptedKey,
        project_id: cloudState.projectId
      });
      cloudState.source = sourceLabel;
      cloudState.lastError = null;
      return true;
    }
  } catch (err) {
    console.warn(`[TVWall] Gagal baca config (${cfgPath}):`, err?.message || err);
  }
  return false;
}

function loadCloudConfigFromDiskOrEnv() {
  cloudState.tokenCache = { accessToken: null, expiresAt: 0 };

  // 1. Konfigurasi tersimpan milik TV Wall sendiri
  if (tryLoadConfigFile(getCloudConfigPath(), 'userData')) return;

  // 2. Fallback otomatis: baca kredensial terenkripsi dari HMI / Command Center / Ticketing di PC yang sama
  const appDataDir = app.getPath('appData');
  const sharedCandidateConfigs = [
    path.join(appDataDir, 'lisa-batch-plant-hmi', 'cloud-sync-config.json'),
    path.join(appDataDir, 'Lisa Batch Plant HMI', 'cloud-sync-config.json'),
    path.join(appDataDir, 'frp-command-center', 'command-center-cloud-config.json'),
    path.join(appDataDir, 'FRP Command Center', 'command-center-cloud-config.json'),
    path.join(appDataDir, 'frp-admin-ticketing', 'frp_qc_android_sync_config.json'),
    path.join(appDataDir, 'FRP Admin Ticketing', 'frp_qc_android_sync_config.json')
  ];
  for (const cand of sharedCandidateConfigs) {
    if (tryLoadConfigFile(cand, 'userData')) return;
  }

  // 3. Environment variable
  try {
    if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON && process.env.FIREBASE_SERVICE_ACCOUNT_JSON.trim()) {
      const creds = parseAndValidateServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
      cloudState.credentials = creds;
      if (!process.env.FIREBASE_PROJECT_ID && creds.project_id) cloudState.projectId = creds.project_id;
      cloudState.source = 'env';
      return;
    }
    if (process.env.FIREBASE_SERVICE_ACCOUNT_PATH && fs.existsSync(process.env.FIREBASE_SERVICE_ACCOUNT_PATH)) {
      const raw = fs.readFileSync(process.env.FIREBASE_SERVICE_ACCOUNT_PATH, 'utf8');
      const creds = parseAndValidateServiceAccount(raw);
      cloudState.credentials = creds;
      if (!process.env.FIREBASE_PROJECT_ID && creds.project_id) cloudState.projectId = creds.project_id;
      cloudState.source = 'env';
      return;
    }
  } catch {
    // ignore
  }

  // 4. Drop-in file firebase-service-account.json di sebelah file .exe portable, folder app, atau userData
  const candidateFiles = [];
  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    candidateFiles.push(path.join(process.env.PORTABLE_EXECUTABLE_DIR, DROP_IN_SERVICE_ACCOUNT_FILENAME));
  }
  if (app.isPackaged) {
    candidateFiles.push(path.join(path.dirname(process.execPath), DROP_IN_SERVICE_ACCOUNT_FILENAME));
  }
  candidateFiles.push(
    path.join(app.getPath('userData'), DROP_IN_SERVICE_ACCOUNT_FILENAME),
    path.join(appDataDir, 'lisa-batch-plant-hmi', DROP_IN_SERVICE_ACCOUNT_FILENAME)
  );
  for (const fPath of candidateFiles) {
    try {
      if (fs.existsSync(fPath)) {
        const creds = parseAndValidateServiceAccount(fs.readFileSync(fPath, 'utf8'));
        cloudState.credentials = creds;
        if (creds.project_id && isValidFirebaseProjectId(creds.project_id)) cloudState.projectId = creds.project_id;
        cloudState.source = 'file';
        return;
      }
    } catch {
      // ignore
    }
  }

  cloudState.credentials = null;
  cloudState.source = 'none';
}

function persistCloudConfigToDisk() {
  const payload = {
    enabled: true,
    projectId: cloudState.projectId,
    databaseId: cloudState.databaseId,
    historyCollection: cloudState.historyCollection,
    refreshIntervalSec: cloudState.refreshIntervalSec,
    staleThresholdSec: cloudState.staleThresholdSec,
    autoRotateSec: cloudState.autoRotateSec,
    clientEmail: cloudState.credentials?.client_email || '',
    privateKeyPayload: cloudState.credentials?.private_key
      ? encryptSecretString(cloudState.credentials.private_key)
      : null,
    updatedAt: Date.now()
  };
  fs.writeFileSync(getCloudConfigPath(), JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 });
}

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function httpsJsonRequest({ hostname, path: reqPath, method, headers, body, timeoutMs = REQUEST_TIMEOUT_MS }) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      { hostname, port: 443, path: reqPath, method, headers: headers || {}, timeout: timeoutMs },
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
            const errDetail = parsed?.error?.message || parsed?.error_description || parsed?.error || `HTTP ${res.statusCode}`;
            reject(new Error(`HTTP ${res.statusCode}: ${errDetail}`));
          }
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('Koneksi ke Google Firebase timeout (12 detik).')));
    req.on('error', (err) => reject(new Error(`Gagal terhubung ke Cloud: ${err?.message || String(err)}`)));
    if (body) req.write(body);
    req.end();
  });
}

async function getGoogleOAuthAccessToken() {
  if (!cloudState.credentials) {
    throw new Error('Kunci Service Account Firebase belum terpasang. Buka tab Pengaturan untuk mengimpor.');
  }
  const now = Date.now();
  // Cache token ~50 menit (expiry 60 menit - margin 10 menit)
  if (cloudState.tokenCache.accessToken && now < cloudState.tokenCache.expiresAt - 600000) {
    return cloudState.tokenCache.accessToken;
  }
  const iat = Math.floor(now / 1000);
  const exp = iat + 3600;
  const jwtHeader = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const jwtClaim = base64UrlEncode(
    JSON.stringify({
      iss: cloudState.credentials.client_email,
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
  const signature = base64UrlEncode(signer.sign(cloudState.credentials.private_key));
  const formBody = `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${encodeURIComponent(`${unsignedJwt}.${signature}`)}`;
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
  if (!data || !data.access_token) throw new Error('Gagal mendapatkan token Google OAuth2.');
  cloudState.tokenCache = {
    accessToken: data.access_token,
    expiresAt: now + (Number(data.expires_in) || 3600) * 1000
  };
  return data.access_token;
}

function mapLivePlantDoc(doc) {
  if (!doc || !doc.fields) return null;
  const f = doc.fields;
  const parts = String(doc.name || '').split('/');
  const docId = parts[parts.length - 1] || '';
  const branchName = String(f.branchName?.stringValue || 'CABANG').trim().toUpperCase();
  const bpCodeFull = String(f.bpCodeFull?.stringValue || docId).trim().toUpperCase();
  const bpLabel = String(f.bpLabel?.stringValue || bpCodeFull.slice(-4)).trim().toUpperCase();
  const bpFullName = String(f.bpFullName?.stringValue || bpCodeFull).trim().toUpperCase();
  return {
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
    liveMirrorJson: f.liveMirrorJson?.stringValue || undefined
  };
}

function mapDailyHistoryDoc(doc) {
  if (!doc || !doc.fields) return null;
  const f = doc.fields;
  const parts = String(doc.name || '').split('/');
  const docId = parts[parts.length - 1] || '';
  const branchName = String(f.branchName?.stringValue || 'CABANG').trim().toUpperCase();
  const bpCodeFull = String(f.bpCodeFull?.stringValue || docId).trim().toUpperCase();
  const bpLabel = String(f.bpLabel?.stringValue || bpCodeFull.slice(-4)).trim().toUpperCase();
  return {
    docId,
    branchName,
    bpCodeFull,
    bpLabel,
    productionDate: String(f.productionDate?.stringValue || '').trim(),
    totalVolumeM3: Number(f.totalVolumeM3?.doubleValue ?? f.totalVolumeM3?.integerValue ?? 0) || 0,
    totalBatchCount: Number(f.totalBatchCount?.integerValue ?? f.totalBatchCount?.doubleValue ?? 0) || 0,
    lastUpdatedMillis: Number(f.lastUpdatedMillis?.integerValue ?? 0) || 0,
    dailyReportJson: f.dailyReportJson?.stringValue || undefined
  };
}

function setupTvWallIpcHandlers() {
  loadCloudConfigFromDiskOrEnv();

  ipcMain.handle('cloudSync:get-status', () => getCloudPublicStatus());

  ipcMain.handle('cloudSync:save-config', (_event, payload) => {
    try {
      const body = payload && typeof payload === 'object' ? payload : {};
      if (typeof body.projectId === 'string' && body.projectId.trim()) {
        if (!isValidFirebaseProjectId(body.projectId.trim())) {
          return { ok: false, error: 'ID Proyek Server tidak valid.' };
        }
        cloudState.projectId = body.projectId.trim();
      }
      if (typeof body.databaseId === 'string' && body.databaseId.trim()) {
        if (!isValidFirestoreDatabaseId(body.databaseId.trim())) {
          return { ok: false, error: 'ID Basis Data tidak valid.' };
        }
        cloudState.databaseId = body.databaseId.trim();
      }
      if (typeof body.historyCollection === 'string' && body.historyCollection.trim()) {
        if (!isValidCollectionName(body.historyCollection.trim())) {
          return { ok: false, error: 'Nama tabel/koleksi arsip histori tidak valid.' };
        }
        cloudState.historyCollection = body.historyCollection.trim();
      }
      if (body.refreshIntervalSec !== undefined) {
        cloudState.refreshIntervalSec = clampInt(body.refreshIntervalSec, 3, 120, DEFAULT_REFRESH_INTERVAL_SEC);
      }
      if (body.staleThresholdSec !== undefined) {
        cloudState.staleThresholdSec = clampInt(body.staleThresholdSec, 30, 3600, DEFAULT_STALE_THRESHOLD_SEC);
      }
      if (body.autoRotateSec !== undefined) {
        cloudState.autoRotateSec = clampInt(body.autoRotateSec, 0, 300, DEFAULT_AUTO_ROTATE_SEC);
      }
      if (typeof body.serviceAccountJson === 'string' && body.serviceAccountJson.trim()) {
        const creds = parseAndValidateServiceAccount(body.serviceAccountJson);
        cloudState.credentials = creds;
        if (!body.projectId && creds.project_id) cloudState.projectId = creds.project_id;
        cloudState.source = 'userData';
        cloudState.tokenCache = { accessToken: null, expiresAt: 0 };
        cloudState.lastError = null;
      }
      persistCloudConfigToDisk();
      broadcastCloudStatus();
      return { ok: true, status: getCloudPublicStatus() };
    } catch (err) {
      return { ok: false, error: err?.message || String(err), status: getCloudPublicStatus() };
    }
  });

  ipcMain.handle('cloudSync:clear-credentials', () => {
    cloudState.credentials = null;
    cloudState.source = 'none';
    cloudState.tokenCache = { accessToken: null, expiresAt: 0 };
    cloudState.lastSyncOk = null;
    cloudState.lastError = null;
    persistCloudConfigToDisk();
    broadcastCloudStatus();
    return { ok: true, status: getCloudPublicStatus() };
  });

  // Native Electron dialog untuk memilih file Service Account .json langsung dan menyimpannya terenkripsi
  ipcMain.handle('tvWall:select-json-file', async () => {
    try {
      const result = await dialog.showOpenDialog(mainWindow || undefined, {
        title: 'Pilih File Kunci Akses Server (.json)',
        properties: ['openFile'],
        filters: [{ name: 'JSON Key File', extensions: ['json'] }]
      });
      if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
        return { ok: false, canceled: true };
      }
      const raw = fs.readFileSync(result.filePaths[0], 'utf8');
      const creds = parseAndValidateServiceAccount(raw);
      cloudState.credentials = creds;
      if (creds.project_id && isValidFirebaseProjectId(creds.project_id)) {
        cloudState.projectId = creds.project_id;
      }
      cloudState.source = 'userData';
      cloudState.tokenCache = { accessToken: null, expiresAt: 0 };
      cloudState.lastError = null;
      persistCloudConfigToDisk();
      broadcastCloudStatus();
      return { ok: true, fileName: path.basename(result.filePaths[0]), status: getCloudPublicStatus() };
    } catch (err) {
      return { ok: false, error: err?.message || String(err), status: getCloudPublicStatus() };
    }
  });

  // STRICTLY READ-ONLY Uji Koneksi (HTTP GET pageSize=1)
  ipcMain.handle('tvWall:test-connection', async () => {
    if (!cloudState.credentials) {
      return { ok: false, error: 'Kunci akses server (.json) belum terpasang.' };
    }
    try {
      const t0 = Date.now();
      const accessToken = await getGoogleOAuthAccessToken();
      const safeProject = encodeURIComponent(cloudState.projectId);
      const safeDatabase = encodeURIComponent(cloudState.databaseId);
      const reqPath = `/v1/projects/${safeProject}/databases/${safeDatabase}/documents/plant_live_status?pageSize=1`;
      const { data } = await httpsJsonRequest({
        hostname: FIRESTORE_API_HOST,
        path: reqPath,
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      const latencyMs = Date.now() - t0;
      const found = Array.isArray(data?.documents) ? data.documents.length : 0;
      cloudState.lastSyncOk = true;
      cloudState.lastError = null;
      broadcastCloudStatus();
      return { ok: true, latencyMs, sampleDocs: found };
    } catch (err) {
      const errMsg = err?.message || String(err);
      cloudState.lastSyncOk = false;
      cloudState.lastError = errMsg;
      if (/401|403|invalid_grant/i.test(errMsg)) {
        cloudState.tokenCache = { accessToken: null, expiresAt: 0 };
      }
      broadcastCloudStatus();
      return { ok: false, error: errMsg };
    }
  });

  // STRICTLY READ-ONLY HTTP GET ke koleksi plant_live_status dengan proteksi inFlight guard
  ipcMain.handle('cloudSync:fetch-all-live-plants', async () => {
    if (!cloudState.credentials) {
      return { ok: false, items: [], error: 'Kunci akses server (.json) belum terpasang.' };
    }
    if (fetchLiveInFlight) {
      return { ok: false, skipped: true, items: [], error: 'Permintaan sebelumnya masih berjalan.' };
    }
    fetchLiveInFlight = true;
    try {
      const accessToken = await getGoogleOAuthAccessToken();
      const safeProject = encodeURIComponent(cloudState.projectId);
      const safeDatabase = encodeURIComponent(cloudState.databaseId);
      const reqPath = `/v1/projects/${safeProject}/databases/${safeDatabase}/documents/plant_live_status?pageSize=120`;
      const { data } = await httpsJsonRequest({
        hostname: FIRESTORE_API_HOST,
        path: reqPath,
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` }
      });

      const docs = Array.isArray(data?.documents) ? data.documents : [];
      const items = docs.map(mapLivePlantDoc).filter(Boolean);
      items.sort((a, b) => {
        const cmpBranch = a.branchName.localeCompare(b.branchName, 'id', { numeric: true });
        if (cmpBranch !== 0) return cmpBranch;
        return a.bpCodeFull.localeCompare(b.bpCodeFull, 'id', { numeric: true });
      });

      cloudState.lastSyncAt = Date.now();
      cloudState.lastSyncOk = true;
      cloudState.lastError = null;
      broadcastCloudStatus();
      return { ok: true, items };
    } catch (err) {
      const errMsg = err?.message || String(err);
      cloudState.lastSyncOk = false;
      cloudState.lastError = errMsg;
      if (/401|403|invalid_grant/i.test(errMsg)) {
        cloudState.tokenCache = { accessToken: null, expiresAt: 0 };
      }
      broadcastCloudStatus();
      return { ok: false, items: [], error: errMsg };
    } finally {
      fetchLiveInFlight = false;
    }
  });

  // STRICTLY READ-ONLY POST :runQuery (atau GET daftar tanggal) ke koleksi arsip histori (default: plant_daily_history)
  ipcMain.handle('tvWall:fetch-daily-history', async (_event, payload) => {
    if (!cloudState.credentials) {
      return { ok: false, items: [], error: 'Kunci akses server (.json) belum terpasang.' };
    }
    if (fetchHistoryInFlight) {
      return { ok: false, skipped: true, items: [], error: 'Pengambilan arsip sebelumnya masih berjalan.' };
    }
    fetchHistoryInFlight = true;
    try {
      const targetDate = String(payload?.productionDate || '').trim();
      const collectionId = isValidCollectionName(cloudState.historyCollection)
        ? cloudState.historyCollection
        : DEFAULT_HISTORY_COLLECTION;
      const accessToken = await getGoogleOAuthAccessToken();
      const safeProject = encodeURIComponent(cloudState.projectId);
      const safeDatabase = encodeURIComponent(cloudState.databaseId);

      let items = [];
      if (/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
        const reqPath = `/v1/projects/${safeProject}/databases/${safeDatabase}/documents:runQuery`;
        const queryBody = JSON.stringify({
          structuredQuery: {
            from: [{ collectionId }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'productionDate' },
                op: 'EQUAL',
                value: { stringValue: targetDate }
              }
            },
            limit: 200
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
        items = rows.map((row) => mapDailyHistoryDoc(row?.document)).filter(Boolean);
      } else {
        const reqPath = `/v1/projects/${safeProject}/databases/${safeDatabase}/documents/${encodeURIComponent(collectionId)}?pageSize=200`;
        const { data } = await httpsJsonRequest({
          hostname: FIRESTORE_API_HOST,
          path: reqPath,
          method: 'GET',
          headers: { Authorization: `Bearer ${accessToken}` }
        });
        const docs = Array.isArray(data?.documents) ? data.documents : [];
        items = docs.map(mapDailyHistoryDoc).filter(Boolean);
      }

      items.sort((a, b) => {
        const cmpDate = b.productionDate.localeCompare(a.productionDate);
        if (cmpDate !== 0) return cmpDate;
        const cmpBranch = a.branchName.localeCompare(b.branchName, 'id', { numeric: true });
        if (cmpBranch !== 0) return cmpBranch;
        return a.bpCodeFull.localeCompare(b.bpCodeFull, 'id', { numeric: true });
      });

      return { ok: true, items, collectionId };
    } catch (err) {
      const errMsg = err?.message || String(err);
      if (/401|403|invalid_grant/i.test(errMsg)) {
        cloudState.tokenCache = { accessToken: null, expiresAt: 0 };
      }
      return { ok: false, items: [], error: errMsg };
    } finally {
      fetchHistoryInFlight = false;
    }
  });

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

function createTvWallWindow() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const workArea = primaryDisplay.workArea;
  const winWidth = Math.min(1680, Math.max(1180, workArea.width - 20));
  const winHeight = Math.min(960, Math.max(680, workArea.height - 20));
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
    minHeight: 600,
    fullscreen: false,
    fullscreenable: true,
    frame: true,
    minimizable: true,
    maximizable: true,
    resizable: true,
    autoHideMenuBar: true,
    title: 'FRP TV Wall Monitor — Mode Pantau Read-Only',
    ...(fs.existsSync(iconCandidate) ? { icon: iconCandidate } : {}),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload-tv-wall.cjs'),
      backgroundThrottling: false
    },
    backgroundColor: '#060d17',
    show: false
  });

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

  const devUrl = process.env.TV_WALL_DEV_URL;
  const standaloneHtml = path.join(__dirname, 'dist-tv-wall', 'index.html');
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else if (fs.existsSync(standaloneHtml)) {
    mainWindow.loadFile(standaloneHtml);
  } else {
    mainWindow.loadURL('http://localhost:3005/?mode=tv-wall');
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
  setupTvWallIpcHandlers();
  createTvWallWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createTvWallWindow();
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
