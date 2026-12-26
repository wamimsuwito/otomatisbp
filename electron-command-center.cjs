// electron-command-center.cjs
// Dedicated Electron Main Process khusus untuk aplikasi desktop "FRP Command Center"
// (Pusat Kendali 1 Operator Jarak Jauh Multi-Cabang Batching Plant PT Farika Riau Perkasa).
// Terpisah 100% dari aplikasi HMI Cabang (tanpa driver serialport/Arduino/timbangan lokal).
const { app, BrowserWindow, Menu, screen, ipcMain, safeStorage, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const https = require('https');
const crypto = require('crypto');
const { setupDataVaultIpcHandlers } = require('./electron-data-vault.cjs');

if (process.platform === 'win32' && typeof app.setAppUserModelId === 'function') {
  app.setAppUserModelId('com.farikariauperkasa.frpcommandcenter');
}

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
}

let mainWindow = null;

const DEFAULT_CLOUD_PROJECT_ID = 'farika-batching-plant-3adc0';
const DEFAULT_CLOUD_DATABASE_ID = '(default)';
const GOOGLE_OAUTH_TOKEN_HOST = 'oauth2.googleapis.com';
const GOOGLE_OAUTH_TOKEN_PATH = '/token';
const FIRESTORE_API_HOST = 'firestore.googleapis.com';
const CLOUD_SYNC_CONFIG_FILENAME = 'command-center-cloud-config.json';
const DROP_IN_SERVICE_ACCOUNT_FILENAME = 'firebase-service-account.json';

let cloudState = {
  enabled: true,
  projectId: process.env.FIREBASE_PROJECT_ID || DEFAULT_CLOUD_PROJECT_ID,
  databaseId: process.env.FIREBASE_DATABASE_ID || DEFAULT_CLOUD_DATABASE_ID,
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

function sanitizeFirestoreDocSegment(raw, fallback) {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '')
    .slice(0, 64);
  return cleaned || fallback;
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

function encryptSecretString(plainText) {
  try {
    if (safeStorage && typeof safeStorage.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable()) {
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
    source: cloudState.source,
    projectId: cloudState.projectId,
    databaseId: cloudState.databaseId,
    clientEmail: cloudState.credentials?.client_email || '',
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

function tryLoadConfigFile(cfgPath, sourceLabel) {
  if (!fs.existsSync(cfgPath)) return false;
  try {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    if (typeof parsed.enabled === 'boolean') cloudState.enabled = parsed.enabled;
    if (isValidFirebaseProjectId(parsed.projectId)) cloudState.projectId = parsed.projectId.trim();
    if (isValidFirestoreDatabaseId(parsed.databaseId)) cloudState.databaseId = parsed.databaseId.trim();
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
    console.warn(`[CommandCenter] Gagal baca config (${cfgPath}):`, err?.message || err);
  }
  return false;
}

function loadCloudConfigFromDiskOrEnv() {
  cloudState.tokenCache = { accessToken: null, expiresAt: 0 };

  // 1. Konfigurasi milik Command Center sendiri
  if (tryLoadConfigFile(getCloudConfigPath(), 'userData')) return;

  // 2. Fallback otomatis: baca konfigurasi terenkripsi dari HMI / Ticketing di PC yang sama (agar tidak perlu pasang ulang kunci)
  const appDataDir = app.getPath('appData');
  const sharedCandidateConfigs = [
    path.join(appDataDir, 'lisa-batch-plant-hmi', 'cloud-sync-config.json'),
    path.join(appDataDir, 'Lisa Batch Plant HMI', 'cloud-sync-config.json'),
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

  // 4. Drop-in file firebase-service-account.json di userData atau folder aplikasi
  const candidateFiles = [
    path.join(app.getPath('userData'), DROP_IN_SERVICE_ACCOUNT_FILENAME),
    path.join(appDataDir, 'lisa-batch-plant-hmi', DROP_IN_SERVICE_ACCOUNT_FILENAME)
  ];
  if (app.isPackaged) {
    candidateFiles.push(path.join(path.dirname(process.execPath), DROP_IN_SERVICE_ACCOUNT_FILENAME));
  }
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
    enabled: Boolean(cloudState.enabled),
    projectId: cloudState.projectId,
    databaseId: cloudState.databaseId,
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

function httpsJsonRequest({ hostname, path: reqPath, method, headers, body, timeoutMs = 12000 }) {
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
    req.on('timeout', () => req.destroy(new Error('Koneksi ke Google Firebase timeout.')));
    req.on('error', (err) => reject(new Error(`Gagal terhubung ke Cloud: ${err?.message || String(err)}`)));
    if (body) req.write(body);
    req.end();
  });
}

async function getGoogleOAuthAccessToken() {
  if (!cloudState.credentials) throw new Error('Kunci Service Account Firebase belum terpasang.');
  const now = Date.now();
  if (cloudState.tokenCache.accessToken && now < cloudState.tokenCache.expiresAt - 300000) {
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

async function patchFirestoreDocument(collectionName, documentId, fieldsObject, accessToken) {
  const safeProject = encodeURIComponent(cloudState.projectId);
  const safeDatabase = encodeURIComponent(cloudState.databaseId);
  const reqPath = `/v1/projects/${safeProject}/databases/${safeDatabase}/documents/${encodeURIComponent(collectionName)}/${encodeURIComponent(documentId)}`;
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

function setupCommandCenterIpcHandlers() {
  loadCloudConfigFromDiskOrEnv();

  ipcMain.handle('cloudSync:get-status', () => getCloudPublicStatus());

  ipcMain.handle('cloudSync:save-config', (_event, payload) => {
    try {
      const body = payload && typeof payload === 'object' ? payload : {};
      if (typeof body.enabled === 'boolean') cloudState.enabled = body.enabled;
      if (typeof body.projectId === 'string' && body.projectId.trim()) {
        if (!isValidFirebaseProjectId(body.projectId.trim())) {
          return { ok: false, error: 'Project ID Firebase tidak valid.' };
        }
        cloudState.projectId = body.projectId.trim();
      }
      if (typeof body.databaseId === 'string' && body.databaseId.trim()) {
        if (!isValidFirestoreDatabaseId(body.databaseId.trim())) {
          return { ok: false, error: 'Database ID Firestore tidak valid.' };
        }
        cloudState.databaseId = body.databaseId.trim();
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

  ipcMain.handle('cloudSync:fetch-all-live-plants', async () => {
    if (!cloudState.credentials) {
      return { ok: false, items: [], error: 'Kunci Service Account Firebase belum terpasang.' };
    }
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
      const items = [];
      for (const doc of docs) {
        if (!doc || !doc.fields) continue;
        const f = doc.fields;
        const parts = String(doc.name || '').split('/');
        const docId = parts[parts.length - 1] || '';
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

      cloudState.lastSyncAt = Date.now();
      cloudState.lastSyncOk = true;
      cloudState.lastError = null;
      return { ok: true, items };
    } catch (err) {
      const errMsg = err?.message || String(err);
      cloudState.lastSyncOk = false;
      cloudState.lastError = errMsg;
      if (/401|403|invalid_grant/i.test(errMsg)) {
        cloudState.tokenCache = { accessToken: null, expiresAt: 0 };
      }
      return { ok: false, items: [], error: errMsg };
    }
  });

  ipcMain.handle('cloudRemote:send-command', async (_event, cmd) => {
    if (!cloudState.credentials) {
      return { ok: false, error: 'Kunci Service Account Firebase belum terpasang.' };
    }
    try {
      const commandId = sanitizeFirestoreDocSegment(cmd?.commandId || `CMD_${Date.now()}`, `CMD_${Date.now()}`);
      const targetDocId = String(cmd?.targetDocId || '').trim();
      if (!targetDocId) return { ok: false, error: 'Target unit BP tidak valid.' };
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

  ipcMain.handle('cloudRemote:list-commands', async (_event, params) => {
    if (!cloudState.credentials) {
      return { ok: false, items: [], error: 'Kunci Service Account Firebase belum terpasang.' };
    }
    try {
      const targetDocId = String(params?.targetDocId || '').trim();
      const limit = Math.max(10, Math.min(120, Number(params?.limit) || 60));
      const accessToken = await getGoogleOAuthAccessToken();
      const safeProject = encodeURIComponent(cloudState.projectId);
      const safeDatabase = encodeURIComponent(cloudState.databaseId);

      const items = [];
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
    if (!cloudState.credentials) {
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
    if (!cloudState.credentials) {
      return { ok: false, items: [], error: 'Kunci Service Account Firebase belum terpasang.' };
    }
    try {
      const accessToken = await getGoogleOAuthAccessToken();
      const safeProject = encodeURIComponent(cloudState.projectId);
      const safeDatabase = encodeURIComponent(cloudState.databaseId);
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
      if (/404|NOT_FOUND/i.test(msg)) return { ok: true, items: [] };
      return { ok: false, items: [], error: msg };
    }
  });

  ipcMain.on('enter-fullscreen', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setFullScreen(true);
  });
  ipcMain.on('exit-fullscreen', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setFullScreen(false);
  });
  ipcMain.on('open-devtools', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.openDevTools({ mode: 'detach' });
  });
}

function createCommandCenterWindow() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const workArea = primaryDisplay.workArea;
  const winWidth = Math.min(1600, Math.max(1180, workArea.width - 40));
  const winHeight = Math.min(960, Math.max(700, workArea.height - 40));
  const posX = workArea.x + Math.round((workArea.width - winWidth) / 2);
  const posY = workArea.y + Math.round((workArea.height - winHeight) / 2);

  mainWindow = new BrowserWindow({
    x: posX,
    y: posY,
    width: winWidth,
    height: winHeight,
    minWidth: 1080,
    minHeight: 660,
    fullscreen: false,
    fullscreenable: true,
    frame: true,
    minimizable: true,
    maximizable: true,
    resizable: true,
    autoHideMenuBar: true,
    title: 'FRP Command Center — Pusat Kendali Multi-Cabang Batching Plant',
    icon: path.join(__dirname, process.platform === 'win32' ? 'build/icon.ico' : 'build/icon.png'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs')
    },
    backgroundColor: '#050914',
    show: false
  });

  const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;
  if (isDev) {
    mainWindow.loadURL('http://localhost:3003/?app=command-center');
  } else {
    mainWindow.loadFile(path.join(__dirname, 'dist-command-center-web', 'index.html'));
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

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  setupCommandCenterIpcHandlers();
  setupDataVaultIpcHandlers({
    app,
    ipcMain,
    dialog,
    shell,
    appType: 'COMMAND_CENTER',
    getCloudCredentials: () => ({
      credentials: cloudState.credentials,
      projectId: cloudState.projectId,
      databaseId: cloudState.databaseId
    }),
    getAccessToken: () => getGoogleOAuthAccessToken(),
    httpsJsonRequest,
    broadcastFn: (channel, payload) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(channel, payload);
      }
    }
  });
  createCommandCenterWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createCommandCenterWindow();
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
