// Shared types, parsers, formatters, and helpers for FRP TV Wall Monitor (100% Read-Only)
import type {
  CloudBranchPlantHistoryDoc,
  CloudLivePlantDoc,
  CloudSyncStatus,
  LiveMirrorPayload,
} from '../../lib/cloudMonitoring';

export const DEFAULT_TV_PROJECT_ID = 'farika-batching-plant-3adc0';
export const DEFAULT_TV_DATABASE_ID = '(default)';
export const DEFAULT_HISTORY_COLLECTION = 'plant_daily_history';
export const DEFAULT_REFRESH_INTERVAL_SEC = 5;
export const DEFAULT_STALE_THRESHOLD_SEC = 120;
export const DEFAULT_AUTO_ROTATE_SEC = 0;
export const LOW_SILO_THRESHOLD_KG = 15000;
export const SILO_BAR_MAX_KG = 55000;

export type TvWallTab = 'tv_wall' | 'live_scada' | 'rekap_harian' | 'pengaturan';
export type TvWallGridCols = 'auto' | '2' | '3' | '4';
export type TvWallStatusFilter = 'all' | 'active' | 'live_mirror' | 'idle' | 'offline';

export interface TvWallCloudStatus extends CloudSyncStatus {
  encryptionAvailable?: boolean;
  historyCollection?: string;
  refreshIntervalSec?: number;
  staleThresholdSec?: number;
  autoRotateSec?: number;
}

export interface TvWallElectronApi {
  isElectron?: () => boolean;
  isTvWallPortable?: () => boolean;
  toggleFullscreen?: () => void;
  enterFullscreen?: () => void;
  exitFullscreen?: () => void;
  isFullscreen?: () => Promise<boolean>;
  onFullscreenChanged?: (cb: (fs: boolean) => void) => () => void;
  cloudSyncGetStatus?: () => Promise<TvWallCloudStatus>;
  cloudSyncSaveConfig?: (payload: {
    projectId?: string;
    databaseId?: string;
    historyCollection?: string;
    refreshIntervalSec?: number;
    staleThresholdSec?: number;
    autoRotateSec?: number;
    serviceAccountJson?: string;
  }) => Promise<{ ok: boolean; error?: string; status?: TvWallCloudStatus }>;
  cloudSyncClearCredentials?: () => Promise<{ ok: boolean; status?: TvWallCloudStatus }>;
  cloudSyncFetchAllLivePlants?: () => Promise<{
    ok: boolean;
    skipped?: boolean;
    items: CloudLivePlantDoc[];
    error?: string;
  }>;
  tvWallFetchDailyHistory?: (payload?: {
    productionDate?: string;
  }) => Promise<{
    ok: boolean;
    skipped?: boolean;
    items: CloudBranchPlantHistoryDoc[];
    collectionId?: string;
    error?: string;
  }>;
  tvWallTestConnection?: () => Promise<{
    ok: boolean;
    latencyMs?: number;
    sampleDocs?: number;
    error?: string;
  }>;
  tvWallSelectJsonFile?: () => Promise<{
    ok: boolean;
    canceled?: boolean;
    fileName?: string;
    error?: string;
    status?: TvWallCloudStatus;
  }>;
  onCloudSyncStatusUpdated?: (cb: (status: TvWallCloudStatus) => void) => () => void;
}

export interface DailyReportGrade {
  grade: string;
  volumeM3: number;
  cementKg: number;
  batchCount: number;
  pasirKg: number;
  batuKg: number;
  airKg: number;
}

export interface DailyReportSilo {
  siloNumber: number;
  label: string;
  stockKg: number;
}

export interface DailyReportParsed {
  startTime: string | null;
  endTime: string | null;
  durationMinutes: number | null;
  grades: DailyReportGrade[];
  silos: DailyReportSilo[];
}

export interface TvWallMonitorConfig {
  projectId: string;
  databaseId: string;
  historyCollection: string;
  refreshIntervalSec: number;
  staleThresholdSec: number;
  autoRotateSec: number;
}

export interface TvWallPlantEnriched extends CloudLivePlantDoc {
  report: DailyReportParsed | null;
  mirror: LiveMirrorPayload | null;
  isStale: boolean;
  isLiveMirrorOn: boolean;
  isOperating: boolean;
  isTodayData: boolean;
  displayVolumeM3: number;
  displayBatchCount: number;
  displayGrade: string;
  displayActiveVolumeM3: number | null;
  silos: DailyReportSilo[];
  totalSiloKg: number;
  badgeType: 'active' | 'idle' | 'offline';
}

const LOCAL_CONFIG_KEY = 'frp_tv_wall_monitor_config_v1';

export function getTvWallApi(): TvWallElectronApi | null {
  if (typeof window === 'undefined') return null;
  const api = (window as unknown as { electronAPI?: TvWallElectronApi }).electronAPI;
  return api || null;
}

export function loadLocalMonitorConfig(): TvWallMonitorConfig {
  const defaults: TvWallMonitorConfig = {
    projectId: DEFAULT_TV_PROJECT_ID,
    databaseId: DEFAULT_TV_DATABASE_ID,
    historyCollection: DEFAULT_HISTORY_COLLECTION,
    refreshIntervalSec: DEFAULT_REFRESH_INTERVAL_SEC,
    staleThresholdSec: DEFAULT_STALE_THRESHOLD_SEC,
    autoRotateSec: DEFAULT_AUTO_ROTATE_SEC,
  };
  try {
    const raw = localStorage.getItem(LOCAL_CONFIG_KEY);
    if (!raw) return defaults;
    const p = JSON.parse(raw);
    return {
      projectId: typeof p?.projectId === 'string' && p.projectId.trim() ? p.projectId.trim() : defaults.projectId,
      databaseId: typeof p?.databaseId === 'string' && p.databaseId.trim() ? p.databaseId.trim() : defaults.databaseId,
      historyCollection:
        typeof p?.historyCollection === 'string' && p.historyCollection.trim()
          ? p.historyCollection.trim()
          : defaults.historyCollection,
      refreshIntervalSec: Number(p?.refreshIntervalSec) > 0 ? Number(p.refreshIntervalSec) : defaults.refreshIntervalSec,
      staleThresholdSec: Number(p?.staleThresholdSec) >= 30 ? Number(p.staleThresholdSec) : defaults.staleThresholdSec,
      autoRotateSec: Number(p?.autoRotateSec) >= 0 ? Number(p.autoRotateSec) : defaults.autoRotateSec,
    };
  } catch {
    return defaults;
  }
}

export function saveLocalMonitorConfig(cfg: TvWallMonitorConfig): void {
  try {
    localStorage.setItem(LOCAL_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
}

export function getWibTodayDate(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(d);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (y && m && day) return `${y}-${m}-${day}`;
  } catch {
    // fallback manual WIB (UTC+7)
  }
  const wib = new Date(nowMs + 7 * 3600000);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const day = String(wib.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatWibHeaderClock(nowMs: number): string {
  const d = new Date(nowMs);
  try {
    const datePart = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
      .format(d)
      .replace(/\./g, '');
    const timePart = formatWibTime(nowMs);
    return `${datePart} · ${timePart} WIB`;
  } catch {
    return `${getWibTodayDate(nowMs)} · ${formatWibTime(nowMs)} WIB`;
  }
}

export function formatWibTime(ms: number | null | undefined): string {
  if (!ms || ms <= 0) return '--:--:--';
  const d = new Date(ms);
  try {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    })
      .format(d)
      .replace(/\./g, ':');
  } catch {
    const wib = new Date(ms + 7 * 3600000);
    return [
      String(wib.getUTCHours()).padStart(2, '0'),
      String(wib.getUTCMinutes()).padStart(2, '0'),
      String(wib.getUTCSeconds()).padStart(2, '0'),
    ].join(':');
  }
}

export function formatRelativeAge(updatedMs: number | null | undefined, nowMs: number): string {
  if (!updatedMs || updatedMs <= 0) return 'Belum pernah';
  const diffSec = Math.max(0, Math.floor((nowMs - updatedMs) / 1000));
  if (diffSec < 5) return 'Baru saja';
  if (diffSec < 60) return `${diffSec} dtk lalu`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam lalu`;
  const diffDay = Math.floor(diffHour / 24);
  return `${diffDay} hari lalu`;
}

export function formatNumberId(val: number, decimals = 0): string {
  const safe = Number.isFinite(val) ? val : 0;
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
}

export function formatDurationMinutes(mins: number | null | undefined): string {
  if (mins === null || mins === undefined || !Number.isFinite(mins) || mins < 0) return '';
  const total = Math.round(mins);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h > 0 && m > 0) return `${h} jam ${m} mnt`;
  if (h > 0) return `${h} jam`;
  return `${m} mnt`;
}

export function parseDailyReportJson(raw?: string): DailyReportParsed | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const p = JSON.parse(raw);
    if (!p || typeof p !== 'object') return null;
    const grades: DailyReportGrade[] = Array.isArray(p.grades)
      ? p.grades
          .filter((g: unknown) => g && typeof g === 'object')
          .map((g: Record<string, unknown>) => ({
            grade: String(g.grade || 'LAINNYA').trim().toUpperCase(),
            volumeM3: Number(g.volumeM3) || 0,
            cementKg: Number(g.cementKg) || 0,
            batchCount: Number(g.batchCount) || 0,
            pasirKg: Number(g.pasirKg) || 0,
            batuKg: Number(g.batuKg) || 0,
            airKg: Number(g.airKg) || 0,
          }))
      : [];
    const silos: DailyReportSilo[] = Array.isArray(p.silos)
      ? p.silos
          .filter((s: unknown) => s && typeof s === 'object')
          .map((s: Record<string, unknown>, idx: number) => {
            const siloNumber = Number(s.siloNumber) || idx + 1;
            return {
              siloNumber,
              label: String(s.label || `Silo ${siloNumber}`).trim(),
              stockKg: Math.max(0, Math.round(Number(s.stockKg) || 0)),
            };
          })
      : [];
    return {
      startTime: typeof p.startTime === 'string' && p.startTime.trim() ? p.startTime.trim() : null,
      endTime: typeof p.endTime === 'string' && p.endTime.trim() ? p.endTime.trim() : null,
      durationMinutes:
        p.durationMinutes !== null && p.durationMinutes !== undefined && Number.isFinite(Number(p.durationMinutes))
          ? Math.max(0, Number(p.durationMinutes))
          : null,
      grades,
      silos,
    };
  } catch {
    return null;
  }
}

export function parseLiveMirrorJson(raw?: string): LiveMirrorPayload | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const p = JSON.parse(raw);
    if (!p || typeof p !== 'object') return null;
    if (typeof p.productionState !== 'string' && !p.scales) return null;
    return p as LiveMirrorPayload;
  } catch {
    return null;
  }
}

export function getDisplayUnitCode(doc: { bpCodeFull: string; branchName: string; bpLabel: string }): string {
  const code = String(doc.bpCodeFull || '').trim().toUpperCase();
  if (code) return code;
  return `${doc.branchName}-${doc.bpLabel}`.toUpperCase();
}

export function enrichLivePlant(
  doc: CloudLivePlantDoc,
  nowMs: number,
  todayWib: string,
  staleThresholdSec: number
): TvWallPlantEnriched {
  const report = parseDailyReportJson(doc.dailyReportJson);
  const mirror = parseLiveMirrorJson(doc.liveMirrorJson);
  const staleMs = Math.max(30, staleThresholdSec) * 1000;
  const ageMs = doc.lastUpdatedMillis > 0 ? Math.max(0, nowMs - doc.lastUpdatedMillis) : Number.POSITIVE_INFINITY;
  const isStale = ageMs > staleMs;
  const isTodayData = doc.productionDate === todayWib;

  const mirrorUpdatedAt = mirror?.updatedAt && mirror.updatedAt > 0 ? mirror.updatedAt : doc.lastUpdatedMillis;
  const isLiveMirrorOn = Boolean(mirror && !isStale && Math.max(0, nowMs - mirrorUpdatedAt) <= staleMs);

  const isOperating = Boolean(
    !isStale && (doc.status === 'ACTIVE' || (isLiveMirrorOn && mirror?.isRunning && !mirror?.isPaused))
  );

  let badgeType: 'active' | 'idle' | 'offline' = 'idle';
  if (isStale) {
    badgeType = 'offline';
  } else if (isOperating) {
    badgeType = 'active';
  } else {
    badgeType = 'idle';
  }

  // Ambil stok silo dari liveMirror jika aktif, fallback dari dailyReportJson
  let silos: DailyReportSilo[] = [];
  if (mirror && Array.isArray(mirror.siloWeights) && mirror.siloWeights.length > 0) {
    const count = Math.max(1, Math.min(8, Number(mirror.jumlahSilo) || mirror.siloWeights.length));
    silos = Array.from({ length: count }, (_, idx) => ({
      siloNumber: idx + 1,
      label: `Silo ${idx + 1}`,
      stockKg: Math.max(0, Math.round(Number(mirror.siloWeights[idx]) || 0)),
    }));
  } else if (report && report.silos.length > 0) {
    silos = report.silos.map((s) => ({
      ...s,
      label: s.label.replace(/^silo\s+/i, 'Silo '),
    }));
  }

  const totalSiloKg = silos.reduce((sum, s) => sum + s.stockKg, 0);

  const displayVolumeM3 = isTodayData ? doc.todayVolumeM3 : 0;
  const displayBatchCount = isTodayData ? doc.todayBatchCount : 0;

  // Mutu aktif: gunakan currentConcreteGrade, atau mutu live mirror, atau mutu terakhir hari ini
  const latestTodayGrade =
    isTodayData && report && report.grades.length > 0 ? report.grades[report.grades.length - 1].grade : '';
  const displayGrade =
    (isLiveMirrorOn && mirror?.recipeName ? mirror.recipeName.trim().toUpperCase() : '') ||
    (isTodayData && doc.currentConcreteGrade ? doc.currentConcreteGrade.trim().toUpperCase() : '') ||
    latestTodayGrade ||
    '-';

  const displayActiveVolumeM3 =
    isOperating && Number(doc.currentMixingVolumeM3) > 0
      ? Number(doc.currentMixingVolumeM3)
      : isLiveMirrorOn && mirror?.isRunning && Number(mirror.volume) > 0
      ? Number(mirror.volume)
      : null;

  return {
    ...doc,
    report,
    mirror,
    isStale,
    isLiveMirrorOn,
    isOperating,
    isTodayData,
    displayVolumeM3,
    displayBatchCount,
    displayGrade,
    displayActiveVolumeM3,
    silos,
    totalSiloKg,
    badgeType,
  };
}

export function exportRecapToCsv(
  fileName: string,
  headers: string[],
  rows: Array<Array<string | number>>
): void {
  const escape = (v: string | number) => {
    const str = String(v ?? '');
    if (/[",\n\r;]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\r\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
