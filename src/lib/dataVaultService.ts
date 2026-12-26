// Unified Data Vault client service for BOTH HMI & FRP Admin Ticketing.
// Tahap 1: Auto-mirror all localStorage data outside %APPDATA% (Drive D:\FRP_DATABASE\...)
//          + 60-day rotating daily snapshots + automatic zero-data-loss boot recovery.
// Tahap 2: Compressed + chunked full Cloud Firestore backup & restore (frp_database_vault).

export type DataVaultAppType = 'HMI' | 'TICKETING';

export interface DataVaultStatus {
  supported: boolean;
  appType: DataVaultAppType;
  activeRootDir: string;
  configuredFolderPath: string;
  outsideAppData: boolean;
  autoCloudBackupEnabled: boolean;
  cloudConfigured: boolean;
  cloudEnabled: boolean;
  projectId: string;
  databaseId: string;
  branchName: string;
  branchSlug: string;
  plantCode: string;
  dailySnapshotCount: number;
  latestLocalSavedAt: string | null;
  latestLocalKeyCount: number;
  latestLocalBytes: number;
  lastLocalError: string | null;
  lastCloudBackupAt: string | null;
  lastCloudBackupOk: boolean | null;
  lastCloudBackupDocId: string | null;
  lastCloudBackupBytes: number;
  lastCloudBackupChunks: number;
  lastCloudError: string | null;
}

export interface DataVaultLocalSnapshotItem {
  id: string;
  filePath: string;
  kind: 'LATEST' | 'DAILY' | 'PRE_RESTORE';
  label: string;
  savedAt: string;
  snapshotDate: string;
  branchName: string;
  plantCode: string;
  keyCount: number;
  sizeBytes: number;
  summary: Record<string, number>;
}

export interface DataVaultCloudSnapshotItem {
  vaultId: string;
  snapshotKind: string;
  appType: string;
  branchName: string;
  branchSlug: string;
  plantCode: string;
  machineName: string;
  snapshotDate: string;
  savedAt: string;
  savedAtMillis: number;
  keyCount: number;
  rawBytes: number;
  compressedBytes: number;
  chunkCount: number;
  summary: Record<string, number>;
}

export interface DataVaultBundle {
  format: string;
  version: number;
  appType: DataVaultAppType;
  branchName: string;
  branchSlug?: string;
  plantCode?: string;
  machineName?: string;
  snapshotDate?: string;
  savedAt: string;
  keyCount: number;
  summary?: Record<string, number>;
  data: Record<string, string>;
}

export interface AutoRecoveryNotice {
  filePath: string;
  savedAt: string;
  keyCount: number;
  recoveredAt: string;
}

const TRANSIENT_KEYS = new Set<string>([
  'admin_session',
  'frp_vault_recovery_notice_v1',
]);

const AUTO_RECOVERY_SESSION_KEY = 'frp_vault_auto_recovered_notice';

export const DEFAULT_DATA_VAULT_STATUS = (appType: DataVaultAppType): DataVaultStatus => ({
  supported: false,
  appType,
  activeRootDir: `D:\\FRP_DATABASE\\${appType}`,
  configuredFolderPath: '',
  outsideAppData: true,
  autoCloudBackupEnabled: true,
  cloudConfigured: false,
  cloudEnabled: true,
  projectId: 'farika-batching-plant-3adc0',
  databaseId: '(default)',
  branchName: 'BAUNG - OKI',
  branchSlug: 'BAUNG_OKI',
  plantCode: appType === 'HMI' ? 'BP-01' : 'TICKETING',
  dailySnapshotCount: 0,
  latestLocalSavedAt: null,
  latestLocalKeyCount: 0,
  latestLocalBytes: 0,
  lastLocalError: null,
  lastCloudBackupAt: null,
  lastCloudBackupOk: null,
  lastCloudBackupDocId: null,
  lastCloudBackupBytes: 0,
  lastCloudBackupChunks: 0,
  lastCloudError: null,
});

interface ElectronVaultBridge {
  vaultGetStatus?: () => Promise<DataVaultStatus>;
  vaultSetAutoCloud?: (enabled: boolean) => Promise<{ ok: boolean; status: DataVaultStatus }>;
  vaultSelectFolder?: () => Promise<{
    ok: boolean;
    canceled?: boolean;
    folderPath?: string;
    error?: string;
    status: DataVaultStatus;
  }>;
  vaultOpenFolder?: () => Promise<{ ok: boolean; error?: string | null }>;
  vaultReadLatestLocal?: () => Promise<{
    ok: boolean;
    found: boolean;
    filePath: string;
    bundle: DataVaultBundle | null;
    status: DataVaultStatus;
  }>;
  vaultSaveSnapshot?: (payload: {
    branchName?: string;
    plantCode?: string;
    summary?: Record<string, number>;
    data: Record<string, string>;
    uploadToCloud?: boolean;
  }) => Promise<{
    ok: boolean;
    skipped?: boolean;
    error?: string;
    status: DataVaultStatus;
  }>;
  vaultListLocalSnapshots?: () => Promise<{
    ok: boolean;
    snapshots: DataVaultLocalSnapshotItem[];
    status: DataVaultStatus;
  }>;
  vaultRestoreLocalSnapshot?: (snapshotId: string) => Promise<{
    ok: boolean;
    bundle?: DataVaultBundle;
    error?: string;
    status?: DataVaultStatus;
  }>;
  vaultExportFile?: (payload: {
    branchName?: string;
    plantCode?: string;
    summary?: Record<string, number>;
    data: Record<string, string>;
  }) => Promise<{
    ok: boolean;
    canceled?: boolean;
    filePath?: string;
    sizeBytes?: number;
    error?: string;
  }>;
  vaultImportFile?: () => Promise<{
    ok: boolean;
    canceled?: boolean;
    filePath?: string;
    bundle?: DataVaultBundle;
    error?: string;
    status?: DataVaultStatus;
  }>;
  vaultBackupCloudNow?: (payload: {
    branchName?: string;
    plantCode?: string;
    summary?: Record<string, number>;
    data: Record<string, string>;
  }) => Promise<{
    ok: boolean;
    cloud?: {
      ok: boolean;
      docId?: string;
      rawBytes?: number;
      compressedBytes?: number;
      chunkCount?: number;
      error?: string;
    };
    error?: string | null;
    status: DataVaultStatus;
  }>;
  vaultListCloudSnapshots?: (payload?: { branchFilter?: string }) => Promise<{
    ok: boolean;
    snapshots: DataVaultCloudSnapshotItem[];
    error?: string | null;
    status: DataVaultStatus;
  }>;
  vaultRestoreCloudSnapshot?: (vaultId: string) => Promise<{
    ok: boolean;
    bundle?: DataVaultBundle;
    error?: string | null;
    status?: DataVaultStatus;
  }>;
  onVaultStatusUpdated?: (cb: (status: DataVaultStatus) => void) => () => void;
}

function getVaultBridge(): ElectronVaultBridge | null {
  if (typeof window === 'undefined') return null;
  const api = (window as unknown as { electronAPI?: ElectronVaultBridge }).electronAPI;
  return api && typeof api.vaultGetStatus === 'function' ? api : null;
}

export function isDataVaultElectronSupported(): boolean {
  return getVaultBridge() !== null;
}

function safeJsonArrayLength(key: string): number {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return 0;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch {
    return 0;
  }
}

function safeJsonObjectKeyCount(key: string): number {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return 0;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? Object.keys(parsed).length
      : 0;
  } catch {
    return 0;
  }
}

export function detectAppIdentityFromStorage(appType: DataVaultAppType): {
  branchName: string;
  plantCode: string;
} {
  if (appType === 'HMI') {
    const branchName = (
      localStorage.getItem('plant_name') ||
      localStorage.getItem('batching_plant_name') ||
      'BAUNG - OKI'
    ).trim();
    const plantCode = (
      localStorage.getItem('batching_plant_code') ||
      localStorage.getItem('plant_id') ||
      'BP-01'
    ).trim();
    return { branchName, plantCode };
  }

  let branchName = 'BAUNG - OKI';
  try {
    const rawHeader =
      localStorage.getItem('lisa_ticketing_realisasi_header_v1') ||
      localStorage.getItem('frp_ticketing_realisasi_header_v1');
    if (rawHeader) {
      const parsed = JSON.parse(rawHeader);
      if (parsed && typeof parsed.siteName === 'string' && parsed.siteName.trim()) {
        branchName = parsed.siteName.trim();
      }
    }
  } catch {
    // fallback default
  }
  return { branchName, plantCode: 'TICKETING' };
}

export function collectDatasetSummary(appType: DataVaultAppType): Record<string, number> {
  if (appType === 'HMI') {
    return {
      JMF: safeJsonArrayLength('batching_plant_jmf_list'),
      'Riwayat Mix': safeJsonArrayLength('hmi_batch_logs'),
      Pengguna: safeJsonArrayLength('batching_plant_users'),
      Pelanggan: safeJsonArrayLength('batching_plant_customer_list'),
      Armada: safeJsonArrayLength('batching_plant_driver_armada_list'),
      'Kalibrasi Slump': safeJsonArrayLength('batching_plant_slump_calibration_data'),
    };
  }
  return {
    Pengguna: safeJsonArrayLength('lisa_ticketing_users_v1'),
    Jadwal: safeJsonArrayLength('lisa_ticketing_jadwal_hari_ini_v1'),
    'Buka Jalur': safeJsonArrayLength('lisa_ticketing_buka_jalur_rows_v1'),
    Dispatches: safeJsonArrayLength('lisa_ticketing_dispatches_v1'),
    'Arsip Tutup': safeJsonArrayLength('lisa_ticketing_closed_sessions_v1'),
    'Material/Stok': safeJsonObjectKeyCount('lisa_ticketing_material_sheets_v1'),
    'BHP Harian': safeJsonObjectKeyCount('frp_ticketing_bhp_daily_sheets_v1'),
    'Surat Jalan': safeJsonArrayLength('frp_ticketing_delivery_tickets_v1'),
    'RFI QC': safeJsonArrayLength('lisa_qc_rfi_records_v1'),
    'Slump & Sample': safeJsonArrayLength('lisa_qc_slump_sample_reports_v1'),
  };
}

export function collectFullLocalStoragePayload(
  appType: DataVaultAppType,
  overrides?: { branchName?: string; plantCode?: string }
): {
  branchName: string;
  plantCode: string;
  summary: Record<string, number>;
  data: Record<string, string>;
} {
  const data: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || TRANSIENT_KEYS.has(key)) continue;
      const val = localStorage.getItem(key);
      if (val !== null) {
        data[key] = val;
      }
    }
  } catch {
    // ignore storage access issues
  }
  const identity = detectAppIdentityFromStorage(appType);
  return {
    branchName: (overrides?.branchName || identity.branchName || 'BAUNG - OKI').trim(),
    plantCode: (overrides?.plantCode || identity.plantCode || (appType === 'HMI' ? 'BP-01' : 'TICKETING')).trim(),
    summary: collectDatasetSummary(appType),
    data,
  };
}

export function hasMeaningfulLocalData(appType: DataVaultAppType): boolean {
  try {
    if (appType === 'HMI') {
      return (
        safeJsonArrayLength('batching_plant_jmf_list') > 0 ||
        safeJsonArrayLength('hmi_batch_logs') > 0 ||
        safeJsonArrayLength('batching_plant_users') > 0 ||
        safeJsonArrayLength('batching_plant_customer_list') > 0 ||
        safeJsonArrayLength('batching_plant_driver_armada_list') > 0 ||
        localStorage.getItem('plant_registered') === 'true'
      );
    }
    return (
      safeJsonArrayLength('lisa_ticketing_users_v1') > 0 ||
      safeJsonArrayLength('lisa_ticketing_jadwal_hari_ini_v1') > 0 ||
      safeJsonArrayLength('lisa_ticketing_buka_jalur_rows_v1') > 0 ||
      safeJsonArrayLength('lisa_ticketing_dispatches_v1') > 0 ||
      safeJsonArrayLength('lisa_ticketing_closed_sessions_v1') > 0 ||
      safeJsonObjectKeyCount('lisa_ticketing_material_sheets_v1') > 0 ||
      safeJsonObjectKeyCount('frp_ticketing_bhp_daily_sheets_v1') > 0 ||
      safeJsonArrayLength('frp_ticketing_delivery_tickets_v1') > 0 ||
      safeJsonArrayLength('lisa_qc_rfi_records_v1') > 0 ||
      safeJsonArrayLength('lisa_qc_slump_sample_reports_v1') > 0 ||
      Boolean(localStorage.getItem('lisa_ticketing_realisasi_header_v1'))
    );
  } catch {
    return false;
  }
}

export function applyRestoredBundleToLocalStorage(bundle: DataVaultBundle): number {
  if (!bundle || !bundle.data || typeof bundle.data !== 'object') return 0;
  const entries = Object.entries(bundle.data);
  if (entries.length === 0) return 0;

  // Bersihkan key lama non-transient agar tidak tercampur data sisa
  const keysToRemove: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && !TRANSIENT_KEYS.has(k)) {
      keysToRemove.push(k);
    }
  }
  for (const k of keysToRemove) {
    try {
      localStorage.removeItem(k);
    } catch {
      // ignore
    }
  }

  let restored = 0;
  for (const [k, v] of entries) {
    if (!k || TRANSIENT_KEYS.has(k) || typeof v !== 'string') continue;
    try {
      localStorage.setItem(k, v);
      restored += 1;
    } catch {
      // jika localStorage mendekati kuota, lewati key foto terlalu besar agar data inti tetap masuk
    }
  }
  return restored;
}

export function consumeAutoRecoveryNotice(): AutoRecoveryNotice | null {
  try {
    const raw = sessionStorage.getItem(AUTO_RECOVERY_SESSION_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(AUTO_RECOVERY_SESSION_KEY);
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.filePath === 'string') {
      return parsed as AutoRecoveryNotice;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Dipanggil di src/main.tsx SEBELUM React dirender:
 * Jika folder %APPDATA% baru saja terhapus (localStorage kosong), otomatis pulihkan seluruh
 * database dari Brankas Lokal (mis. D:\FRP_DATABASE\HMI atau D:\FRP_DATABASE\TICKETING)!
 */
export async function bootstrapDataVaultBeforeRender(appType: DataVaultAppType): Promise<boolean> {
  const bridge = getVaultBridge();
  if (!bridge?.vaultReadLatestLocal) return false;
  if (hasMeaningfulLocalData(appType)) return false;

  try {
    const result = await Promise.race([
      bridge.vaultReadLatestLocal(),
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 2500)),
    ]);
    if (result && result.ok && result.found && result.bundle && result.bundle.data) {
      const count = applyRestoredBundleToLocalStorage(result.bundle);
      if (count > 0) {
        try {
          sessionStorage.setItem(
            AUTO_RECOVERY_SESSION_KEY,
            JSON.stringify({
              filePath: result.filePath,
              savedAt: result.bundle.savedAt || new Date().toISOString(),
              keyCount: count,
              recoveredAt: new Date().toISOString(),
            } satisfies AutoRecoveryNotice)
          );
        } catch {
          // ignore
        }
        return true;
      }
    }
  } catch {
    // jangan pernah memblokir boot aplikasi jika vault tidak bisa dibaca
  }
  return false;
}

function computeFastLocalStorageFingerprint(data: Record<string, string>): string {
  const keys = Object.keys(data).sort();
  let hash = 2166136261;
  for (const k of keys) {
    const v = data[k] || '';
    const sample = `${k}:${v.length}:${v.slice(0, 48)}:${v.slice(-48)}|`;
    for (let i = 0; i < sample.length; i++) {
      hash ^= sample.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
  }
  return `${keys.length}:${(hash >>> 0).toString(16)}`;
}

let autoMirrorStarted = false;

/**
 * Jalankan cermin otomatis (auto-mirror) di latar belakang:
 * - Memeriksa perubahan localStorage setiap 6 detik -> menulis atomik ke Drive D:\FRP_DATABASE\<APP>
 * - Setiap 15 menit otomatis mencadangkan terkompresi ke Cloud Firestore (frp_database_vault)
 * - Juga langsung menyimpan saat aplikasi ditutup (beforeunload / pagehide)
 */
export function startDataVaultAutoMirror(appType: DataVaultAppType): () => void {
  if (autoMirrorStarted || typeof window === 'undefined') return () => {};
  const bridge = getVaultBridge();
  if (!bridge?.vaultSaveSnapshot) return () => {};

  autoMirrorStarted = true;
  let lastFingerprint = '';
  let inFlight = false;

  const syncIfDirty = async (force = false) => {
    if (inFlight && !force) return;
    if (!hasMeaningfulLocalData(appType)) return;
    const payload = collectFullLocalStoragePayload(appType);
    if (Object.keys(payload.data).length === 0) return;

    const fp = computeFastLocalStorageFingerprint(payload.data);
    if (!force && fp === lastFingerprint) return;

    inFlight = true;
    try {
      const res = await bridge.vaultSaveSnapshot!(payload);
      if (res && res.ok) {
        lastFingerprint = fp;
      }
    } catch {
      // ignore background error
    } finally {
      inFlight = false;
    }
  };

  // Sinkron awal 3 detik setelah boot selesai
  const initialTimer = window.setTimeout(() => {
    void syncIfDirty(true);
  }, 3000);

  const intervalId = window.setInterval(() => {
    void syncIfDirty(false);
  }, 6000);

  const handleVisibilityOrUnload = () => {
    if (document.visibilityState === 'hidden') {
      void syncIfDirty(false);
    }
  };

  const handleBeforeUnload = () => {
    if (!hasMeaningfulLocalData(appType)) return;
    const payload = collectFullLocalStoragePayload(appType);
    if (Object.keys(payload.data).length > 0) {
      void bridge.vaultSaveSnapshot?.(payload);
    }
  };

  document.addEventListener('visibilitychange', handleVisibilityOrUnload);
  window.addEventListener('beforeunload', handleBeforeUnload);

  return () => {
    autoMirrorStarted = false;
    window.clearTimeout(initialTimer);
    window.clearInterval(intervalId);
    document.removeEventListener('visibilitychange', handleVisibilityOrUnload);
    window.removeEventListener('beforeunload', handleBeforeUnload);
  };
}

// ============================================================================
// WRAPPERS UNTUK UI PANEL BRANKAS DATA
// ============================================================================
export async function getDataVaultStatus(appType: DataVaultAppType): Promise<DataVaultStatus> {
  const bridge = getVaultBridge();
  if (!bridge?.vaultGetStatus) return DEFAULT_DATA_VAULT_STATUS(appType);
  try {
    return await bridge.vaultGetStatus();
  } catch {
    return DEFAULT_DATA_VAULT_STATUS(appType);
  }
}

export function subscribeDataVaultStatus(cb: (status: DataVaultStatus) => void): () => void {
  const bridge = getVaultBridge();
  if (!bridge?.onVaultStatusUpdated) return () => {};
  return bridge.onVaultStatusUpdated(cb);
}

export async function setAutoCloudVaultBackup(
  appType: DataVaultAppType,
  enabled: boolean
): Promise<{ ok: boolean; status: DataVaultStatus }> {
  const bridge = getVaultBridge();
  if (!bridge?.vaultSetAutoCloud) {
    return { ok: false, status: DEFAULT_DATA_VAULT_STATUS(appType) };
  }
  return bridge.vaultSetAutoCloud(enabled);
}

export async function selectDataVaultFolder(appType: DataVaultAppType) {
  const bridge = getVaultBridge();
  if (!bridge?.vaultSelectFolder) {
    return {
      ok: false,
      canceled: false,
      error: 'Pemilihan folder Drive D: hanya tersedia di aplikasi Desktop Electron (.exe).',
      status: DEFAULT_DATA_VAULT_STATUS(appType),
    };
  }
  return bridge.vaultSelectFolder();
}

export async function openDataVaultFolder() {
  const bridge = getVaultBridge();
  if (!bridge?.vaultOpenFolder) {
    return { ok: false, error: 'Hanya tersedia di aplikasi Desktop Electron (.exe).' };
  }
  return bridge.vaultOpenFolder();
}

export async function saveLocalVaultSnapshotNow(
  appType: DataVaultAppType,
  overrides?: { branchName?: string; plantCode?: string }
) {
  const bridge = getVaultBridge();
  if (!bridge?.vaultSaveSnapshot) {
    return {
      ok: false,
      error: 'Penyimpanan Brankas Drive D: hanya aktif pada aplikasi Desktop Electron (.exe).',
      status: DEFAULT_DATA_VAULT_STATUS(appType),
    };
  }
  const payload = collectFullLocalStoragePayload(appType, overrides);
  return bridge.vaultSaveSnapshot({ ...payload, uploadToCloud: false });
}

export async function listLocalVaultSnapshots(appType: DataVaultAppType) {
  const bridge = getVaultBridge();
  if (!bridge?.vaultListLocalSnapshots) {
    return { ok: true, snapshots: [] as DataVaultLocalSnapshotItem[], status: DEFAULT_DATA_VAULT_STATUS(appType) };
  }
  return bridge.vaultListLocalSnapshots();
}

export async function restoreFromLocalVaultSnapshot(snapshotId: string) {
  const bridge = getVaultBridge();
  if (!bridge?.vaultRestoreLocalSnapshot) {
    return { ok: false, error: 'Hanya tersedia di aplikasi Desktop Electron (.exe).' };
  }
  return bridge.vaultRestoreLocalSnapshot(snapshotId);
}

export async function exportVaultBackupToFile(
  appType: DataVaultAppType,
  overrides?: { branchName?: string; plantCode?: string }
): Promise<{ ok: boolean; canceled?: boolean; filePath?: string; sizeBytes?: number; error?: string }> {
  const payload = collectFullLocalStoragePayload(appType, overrides);
  const bridge = getVaultBridge();
  if (bridge?.vaultExportFile) {
    return bridge.vaultExportFile(payload);
  }
  // Browser preview fallback: unduh file JSON langsung
  try {
    const today = new Date().toISOString().slice(0, 10);
    const bundle: DataVaultBundle = {
      format: 'FRP_DATA_VAULT_V1',
      version: 1,
      appType,
      branchName: payload.branchName,
      plantCode: payload.plantCode,
      snapshotDate: today,
      savedAt: new Date().toISOString(),
      keyCount: Object.keys(payload.data).length,
      summary: payload.summary,
      data: payload.data,
    };
    const json = JSON.stringify(bundle, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `FRP_BACKUP_${appType}_${today}.json`;
    a.click();
    URL.revokeObjectURL(url);
    return { ok: true, filePath: a.download, sizeBytes: blob.size };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function importVaultBackupFromNativeDialog() {
  const bridge = getVaultBridge();
  if (!bridge?.vaultImportFile) {
    return { ok: false, canceled: false, error: 'Gunakan tombol pilih file di browser.' };
  }
  return bridge.vaultImportFile();
}

export async function backupVaultToCloudNow(
  appType: DataVaultAppType,
  overrides?: { branchName?: string; plantCode?: string }
) {
  const bridge = getVaultBridge();
  if (!bridge?.vaultBackupCloudNow) {
    return {
      ok: false,
      error: 'Backup Cloud Firestore hanya aktif pada aplikasi Desktop Electron (.exe).',
      status: DEFAULT_DATA_VAULT_STATUS(appType),
    };
  }
  const payload = collectFullLocalStoragePayload(appType, overrides);
  return bridge.vaultBackupCloudNow(payload);
}

export async function listCloudVaultSnapshots(
  appType: DataVaultAppType,
  branchFilter?: string
) {
  const bridge = getVaultBridge();
  if (!bridge?.vaultListCloudSnapshots) {
    return {
      ok: false,
      snapshots: [] as DataVaultCloudSnapshotItem[],
      error: 'Hanya tersedia di aplikasi Desktop Electron (.exe).',
      status: DEFAULT_DATA_VAULT_STATUS(appType),
    };
  }
  return bridge.vaultListCloudSnapshots({ branchFilter });
}

export async function restoreFromCloudVaultSnapshot(vaultId: string) {
  const bridge = getVaultBridge();
  if (!bridge?.vaultRestoreCloudSnapshot) {
    return { ok: false, error: 'Hanya tersedia di aplikasi Desktop Electron (.exe).' };
  }
  return bridge.vaultRestoreCloudSnapshot(vaultId);
}

export function formatBytesReadable(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
