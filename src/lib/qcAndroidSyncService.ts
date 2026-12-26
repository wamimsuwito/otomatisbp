// Client-side service bridge for FRP Admin Ticketing <-> Android "FRP QC Lapangan"
// Connects to Electron main process (electron-ticketing.cjs) for:
// 1. Firebase Firestore Cloud Sync (project: farika-batching-plant-3adc0, db: (default))
//    - Write: qc_casting_locations/{operationalDate}__{locationKey}
//    - Read : qc_slump_sample_reports (where operationalDate == date)
// 2. Local Wi-Fi LAN HTTP Server (default port 3005)
//    - GET  /api/qc/locations?date=YYYY-MM-DD
//    - POST /api/qc/slump-sample-reports

import { QcSlumpSampleReport, sanitizeIncomingQcSlumpSampleReport } from './qcStore';

export const STANDARD_FRP_BRANCH_PRESETS = [
  'BAUNG - OKI',
  'PALEMBANG',
  'PEKANBARU',
  'DUMAI',
  'DURI',
  'JAMBI',
  'MEDAN',
  'PADANG',
  'BATAM',
] as const;

export const normalizeBranchDisplayName = (raw: string | null | undefined): string =>
  String(raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();

export const normalizeBranchCompareKey = (raw: string | null | undefined): string =>
  String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '');

export const buildBranchSlug = (raw: string | null | undefined): string => {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return (cleaned || 'DEFAULT').slice(0, 32);
};

export const isSameBranchName = (
  a: string | null | undefined,
  b: string | null | undefined
): boolean => {
  const keyA = normalizeBranchCompareKey(a);
  const keyB = normalizeBranchCompareKey(b);
  if (!keyA || !keyB) return true;
  return keyA === keyB;
};

export interface QcSyncStatus {
  supported: boolean;
  cloudConfigured: boolean;
  cloudEnabled: boolean;
  source: 'userData' | 'env' | 'file' | 'hmi_shared' | 'none';
  projectId: string;
  databaseId: string;
  branchName: string;
  branchSlug: string;
  clientEmail: string;
  lanEnabled: boolean;
  lanPort: number;
  lanRunning: boolean;
  lanError: string | null;
  localUrls: string[];
  lanReportsCount: number;
  lastCloudPushAt: string | null;
  lastCloudPushOk: boolean | null;
  lastCloudPushCount: number;
  lastCloudPullAt: string | null;
  lastCloudPullOk: boolean | null;
  lastCloudPullCount: number;
  lastCloudPullOtherBranchCount: number;
  lastCloudError: string | null;
  lastLanReportAt: string | null;
  lastBranchRegisteredAt: string | null;
  lastBranchRegisteredOk: boolean | null;
}

export interface QcSyncSaveConfigPayload {
  cloudEnabled?: boolean;
  projectId?: string;
  databaseId?: string;
  branchName?: string;
  companyName?: string;
  siteName?: string;
  serviceAccountJson?: string;
  lanEnabled?: boolean;
  lanPort?: number;
}

export interface QcAndroidCastingLocationPayload {
  operationalDate: string;
  locationKey: string;
  bukaJalurId: string | null;
  branchName: string;
  proyek: string;
  kontraktor: string;
  lokasiCor: string;
  mutuBeton: string;
  slumpTarget: string;
  volumeRequest: number;
  volumeRealisasi: number;
  statusCor: 'BERJALAN' | 'SELESAI';
  isLiveMixing: boolean;
  batchingPlant: string;
  mediaCor: 'CP' | 'M';
  openedAt: string | null;
  closedAt: string | null;
  updatedAtMillis: number;
}

export const DEFAULT_QC_SYNC_STATUS: QcSyncStatus = {
  supported: false,
  cloudConfigured: false,
  cloudEnabled: true,
  source: 'none',
  projectId: 'farika-batching-plant-3adc0',
  databaseId: '(default)',
  branchName: 'BAUNG - OKI',
  branchSlug: 'BAUNG_OKI',
  clientEmail: '',
  lanEnabled: true,
  lanPort: 3005,
  lanRunning: false,
  lanError: null,
  localUrls: ['http://192.168.1.50:3005'],
  lanReportsCount: 0,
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
};

interface ElectronQcSyncBridge {
  qcSyncGetStatus?: () => Promise<QcSyncStatus>;
  qcSyncSaveConfig?: (
    payload: QcSyncSaveConfigPayload
  ) => Promise<{ ok: boolean; error?: string; status: QcSyncStatus }>;
  qcSyncClearCredentials?: () => Promise<{ ok: boolean; error?: string; status: QcSyncStatus }>;
  qcSyncPublishLocations?: (payload: {
    operationalDate: string;
    branchName?: string;
    companyName?: string;
    siteName?: string;
    forceBranchRegister?: boolean;
    locations: QcAndroidCastingLocationPayload[];
  }) => Promise<{
    ok: boolean;
    lanCount: number;
    cloud: { ok: boolean; skipped: boolean; pushedCount: number; error: string | null };
    status: QcSyncStatus;
  }>;
  qcSyncPullReports?: (payload: { operationalDate: string }) => Promise<{
    ok: boolean;
    reports: unknown[];
    lanCount: number;
    cloudCount: number;
    cloudOk: boolean;
    cloudSkipped: boolean;
    cloudError: string | null;
    status: QcSyncStatus;
  }>;
  qcSyncPushWebReport?: (report: QcSlumpSampleReport) => Promise<{
    ok: boolean;
    cloud?: { ok: boolean; skipped: boolean; error?: string };
    status?: QcSyncStatus;
  }>;
  qcSyncDeleteLanReport?: (reportId: string) => Promise<{ ok: boolean }>;
  onQcSyncStatusUpdated?: (cb: (status: QcSyncStatus) => void) => () => void;
  onQcSyncReportReceived?: (cb: (report: unknown) => void) => () => void;
}

function getBridge(): ElectronQcSyncBridge | null {
  if (typeof window === 'undefined') return null;
  const api = (window as unknown as { electronAPI?: ElectronQcSyncBridge }).electronAPI;
  return api && typeof api.qcSyncGetStatus === 'function' ? api : null;
}

export function isQcElectronSyncSupported(): boolean {
  return getBridge() !== null;
}

export async function getQcSyncStatus(): Promise<QcSyncStatus> {
  const bridge = getBridge();
  if (!bridge?.qcSyncGetStatus) return { ...DEFAULT_QC_SYNC_STATUS };
  try {
    return await bridge.qcSyncGetStatus();
  } catch {
    return { ...DEFAULT_QC_SYNC_STATUS };
  }
}

export async function saveQcSyncConfig(
  payload: QcSyncSaveConfigPayload
): Promise<{ ok: boolean; error?: string; status: QcSyncStatus }> {
  const bridge = getBridge();
  if (!bridge?.qcSyncSaveConfig) {
    return {
      ok: false,
      error: 'Pengaturan Cloud & Server LAN hanya aktif saat dijalankan di aplikasi desktop Electron FRP Admin Ticketing.',
      status: { ...DEFAULT_QC_SYNC_STATUS },
    };
  }
  return bridge.qcSyncSaveConfig(payload);
}

export async function clearQcSyncCredentials(): Promise<{
  ok: boolean;
  error?: string;
  status: QcSyncStatus;
}> {
  const bridge = getBridge();
  if (!bridge?.qcSyncClearCredentials) {
    return { ok: false, status: { ...DEFAULT_QC_SYNC_STATUS } };
  }
  return bridge.qcSyncClearCredentials();
}

export async function publishQcCastingLocations(payload: {
  operationalDate: string;
  branchName?: string;
  companyName?: string;
  siteName?: string;
  forceBranchRegister?: boolean;
  locations: QcAndroidCastingLocationPayload[];
}): Promise<{
  ok: boolean;
  lanCount: number;
  cloudOk: boolean;
  cloudSkipped: boolean;
  cloudError: string | null;
  status: QcSyncStatus;
}> {
  const bridge = getBridge();
  if (!bridge?.qcSyncPublishLocations) {
    return {
      ok: false,
      lanCount: 0,
      cloudOk: false,
      cloudSkipped: true,
      cloudError: null,
      status: { ...DEFAULT_QC_SYNC_STATUS },
    };
  }
  const res = await bridge.qcSyncPublishLocations(payload);
  return {
    ok: res.ok,
    lanCount: res.lanCount,
    cloudOk: Boolean(res.cloud?.ok),
    cloudSkipped: Boolean(res.cloud?.skipped),
    cloudError: res.cloud?.error || null,
    status: res.status,
  };
}

export async function pullQcSlumpSampleReports(operationalDate: string): Promise<{
  ok: boolean;
  reports: QcSlumpSampleReport[];
  lanCount: number;
  cloudCount: number;
  cloudOk: boolean;
  cloudSkipped: boolean;
  cloudError: string | null;
  status: QcSyncStatus;
}> {
  const bridge = getBridge();
  if (!bridge?.qcSyncPullReports) {
    return {
      ok: false,
      reports: [],
      lanCount: 0,
      cloudCount: 0,
      cloudOk: false,
      cloudSkipped: true,
      cloudError: null,
      status: { ...DEFAULT_QC_SYNC_STATUS },
    };
  }
  const res = await bridge.qcSyncPullReports({ operationalDate });
  const cleanReports = (res.reports || [])
    .map((item) => sanitizeIncomingQcSlumpSampleReport(item))
    .filter((r): r is QcSlumpSampleReport => r !== null);
  return {
    ok: res.ok,
    reports: cleanReports,
    lanCount: res.lanCount,
    cloudCount: res.cloudCount,
    cloudOk: res.cloudOk,
    cloudSkipped: res.cloudSkipped,
    cloudError: res.cloudError,
    status: res.status,
  };
}

export async function pushWebQcReportToSync(report: QcSlumpSampleReport): Promise<void> {
  const bridge = getBridge();
  if (!bridge?.qcSyncPushWebReport) return;
  try {
    await bridge.qcSyncPushWebReport(report);
  } catch {
    // ignore offline errors
  }
}

export async function deleteLanQcReport(reportId: string): Promise<void> {
  const bridge = getBridge();
  if (!bridge?.qcSyncDeleteLanReport) return;
  try {
    await bridge.qcSyncDeleteLanReport(reportId);
  } catch {
    // ignore
  }
}

export function subscribeQcSyncStatus(cb: (status: QcSyncStatus) => void): () => void {
  const bridge = getBridge();
  if (!bridge?.onQcSyncStatusUpdated) return () => {};
  return bridge.onQcSyncStatusUpdated(cb);
}

export function subscribeQcLanIncomingReports(
  cb: (report: QcSlumpSampleReport) => void
): () => void {
  const bridge = getBridge();
  if (!bridge?.onQcSyncReportReceived) return () => {};
  return bridge.onQcSyncReportReceived((raw) => {
    const clean = sanitizeIncomingQcSlumpSampleReport(raw);
    if (clean) cb(clean);
  });
}
