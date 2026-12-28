// Firebase Firestore Cloud Monitoring Helper (Desktop HMI Electron -> Android Monitoring App)
// Menggunakan acuan identitas dari Menu Admin -> Halaman "Penamaan BP":
// - branchName : kolom "Lokasi / Cabang Plant" (localStorage: plant_name)
// - bpCodeFull : kolom "Kode Unit BP (Badge & Tiket)" (localStorage: batching_plant_code)
// - bpLabel    : 4 karakter terakhir dari bpCodeFull (contoh: "PKU-BP#1" -> "BP#1")

export const DEFAULT_FIREBASE_PROJECT_ID = "farika-batching-plant-3adc0";
export const DEFAULT_FIREBASE_DATABASE_ID = "(default)";
export const DEFAULT_SILO_CAPACITY_KG = 120000;

export const LIVE_MIRRORING_CONFIG_KEY = "live_mirroring_config_v1";
export const LIVE_MIRRORING_CONFIG_EVENT = "live_mirroring_config_updated";

export interface LiveMirroringConfig {
  enabled: boolean; // DEFAULT FALSE (Saklar OFF saat tidak dipakai agar 0 beban ekstra)
  intervalSec: 3 | 5 | 10;
}

export function loadLiveMirroringConfig(): LiveMirroringConfig {
  try {
    const raw = localStorage.getItem(LIVE_MIRRORING_CONFIG_KEY);
    if (!raw) return { enabled: false, intervalSec: 3 };
    const parsed = JSON.parse(raw);
    const enabled = Boolean(parsed?.enabled === true);
    const iv = Number(parsed?.intervalSec);
    const intervalSec: 3 | 5 | 10 = iv === 5 ? 5 : iv === 10 ? 10 : 3;
    return { enabled, intervalSec };
  } catch {
    return { enabled: false, intervalSec: 3 };
  }
}

export function saveLiveMirroringConfig(next: LiveMirroringConfig): LiveMirroringConfig {
  const clean: LiveMirroringConfig = {
    enabled: Boolean(next.enabled),
    intervalSec: next.intervalSec === 5 ? 5 : next.intervalSec === 10 ? 10 : 3,
  };
  try {
    localStorage.setItem(LIVE_MIRRORING_CONFIG_KEY, JSON.stringify(clean));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(LIVE_MIRRORING_CONFIG_EVENT));
    }
  } catch {
    // Ignore storage quota errors
  }
  return clean;
}

import type { LiveMirrorRemoteMeta } from "./remoteCommandProtocol";

export interface LiveMirrorScaleValue {
  actual: number;
  target: number;
}

export interface LiveMirrorPayload {
  v: 1 | 2;
  updatedAt: number;
  isRunning: boolean;
  isPaused: boolean;
  productionState: string;
  operationMode: "SIMULASI" | "PRODUKSI";
  batchingMode: "MANUAL" | "SEMI_AUTO" | "AUTO";
  recipeName: string;
  volume: number;
  slump: string;
  currentCycle: number;
  totalCycles: number;
  mixingCountdown: number;
  pelanggan: string;
  lokasi: string;
  noKendaraan: string;
  sopir: string;
  operatorName?: string;
  activeSiloSemen: string;
  jumlahSilo: number;
  siloWeights: number[];
  siloCapacitiesKg?: number[];
  airPressure: number;
  ampere: number | null;
  mixerDoorPercent: number;
  mixerDoorStateText: string;
  scales: {
    pasir: LiveMirrorScaleValue;
    batu: LiveMirrorScaleValue;
    semen: LiveMirrorScaleValue;
    air: LiveMirrorScaleValue;
  };
  devices: {
    mixer: boolean;
    convBottom: boolean;
    convUpper: boolean;
    compressor: boolean;
    vibrator: boolean;
    screwSemen: boolean;
    valveWater: boolean;
    gatePasirSilo: boolean;
    gateBatuSilo: boolean;
    gatePasirHopper: boolean;
    gateBatuHopper: boolean;
    gateSemenHopper: boolean;
    gateWaterHopper: boolean;
    waitingHopper: boolean;
  };
  remote?: LiveMirrorRemoteMeta;
}

export interface PlantCloudSnapshot {
  branchName: string;
  bpCodeFull: string;
  bpLabel: string;
  bpFullName: string;
  productionDate: string; // YYYY-MM-DD (Asia/Jakarta WIB)
  todayVolumeM3: number;
  currentMixingVolumeM3: number;
  todayBatchCount: number;
  currentConcreteGrade: string;
  activeOperatorName: string;
  status: "ACTIVE" | "IDLE";
  lastUpdatedMillis: number;
  docId: string;
  historyDocId: string;
  dailyReportJson?: string;
  liveMirrorJson?: string;
  remoteControlEnabled?: boolean;
  remoteLockOperator?: string;
}

export interface CloudSyncStatus {
  supported: boolean;
  configured: boolean;
  enabled: boolean;
  source: "userData" | "env" | "file" | "none";
  projectId: string;
  databaseId: string;
  clientEmail: string;
  lastSyncAt: number | null;
  lastSyncOk: boolean | null;
  lastError: string | null;
  lastDocId: string | null;
  lastSummary: {
    branchName?: string;
    bpLabel?: string;
    productionDate?: string;
    todayVolumeM3?: number;
    currentMixingVolumeM3?: number;
    todayBatchCount?: number;
    activeOperatorName?: string;
    status?: string;
  } | null;
}

export interface CloudSyncActionResult {
  ok: boolean;
  error?: string;
  status?: CloudSyncStatus;
  docId?: string;
  historyDocId?: string;
  skipped?: boolean;
}

export interface BatchLogSummaryInput {
  id?: string;
  recipeName?: string;
  timestamp?: Date | string | number;
  startTime?: string;
  endTime?: string;
  volume?: number;
  status?: string;
  targets?: {
    pasir1?: number;
    pasir2?: number;
    batu1?: number;
    batu2?: number;
    semen?: number;
    air?: number;
  };
  actuals?: {
    pasir1?: number;
    pasir2?: number;
    batu1?: number;
    batu2?: number;
    semen?: number;
    air?: number;
  };
}

/**
 * Format tanggal ke "YYYY-MM-DD" pada zona waktu WIB (Asia/Jakarta).
 * Digunakan agar produksi otomatis reset ke 0 m³ tepat pada pergantian tanggal 00:00 WIB.
 */
export function getWibDateString(input: Date | string | number = new Date()): string {
  const dateObj = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(dateObj.getTime())) {
    return getWibDateString(new Date());
  }
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(dateObj);
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback manual UTC+7 (WIB)
  }
  const wibMs = dateObj.getTime() + 7 * 60 * 60 * 1000;
  const wibDate = new Date(wibMs);
  const y = wibDate.getUTCFullYear();
  const m = String(wibDate.getUTCMonth() + 1).padStart(2, "0");
  const d = String(wibDate.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Normalisasi segmen untuk Document ID Firestore agar unik, konsisten, dan aman di URL.
 * Contoh: "BAUNG", "BNG-BP#1" -> "BAUNG__BNG-BP1"
 */
export function sanitizeDocIdSegment(raw: string, fallback: string): string {
  const cleaned = String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, "");
  return cleaned || fallback;
}

/**
 * Ambil 4 karakter terakhir dari Kode Unit BP untuk tampilan ringkas di Android.
 * Contoh: "PKU-BP#1" -> "BP#1", "bng-bp#2" -> "BP#2"
 */
export function formatShortBpLabel(bpCodeFull: string): string {
  const normalized = String(bpCodeFull || "").trim().toUpperCase();
  if (!normalized) return "BP#1";
  return normalized.length <= 4 ? normalized : normalized.slice(-4);
}

/**
 * Hitung total volume (m³) dan jumlah batch khusus tanggal hari ini (00:00 - 23:59 WIB).
 * Batch dengan status 'gagal' (Emergency Stop) tidak dihitung.
 */
export function computeTodayProductionSummary(logs: BatchLogSummaryInput[]): {
  productionDate: string;
  todayVolumeM3: number;
  todayBatchCount: number;
} {
  const todayWib = getWibDateString(new Date());
  let totalVol = 0;
  let count = 0;

  if (Array.isArray(logs)) {
    for (const item of logs) {
      if (!item) continue;
      if (String(item.status || "").toLowerCase() === "gagal") continue;
      if (!item.timestamp) continue;
      const itemDateWib = getWibDateString(item.timestamp);
      if (itemDateWib !== todayWib) continue;

      const vol = Number(item.volume);
      if (Number.isFinite(vol) && vol > 0) {
        totalVol += vol;
      }
      count += 1;
    }
  }

  return {
    productionDate: todayWib,
    todayVolumeM3: Math.round(totalVol * 100) / 100,
    todayBatchCount: count,
  };
}

/**
 * Bangun payload snapshot lengkap untuk dikirim ke Firestore (`plant_live_status` & `plant_daily_history`).
 */
export function buildPlantCloudSnapshot(params: {
  branchName?: string;
  bpCodeFull?: string;
  bpFullName?: string;
  logs: BatchLogSummaryInput[];
  isRunning: boolean;
  isPaused?: boolean;
  currentConcreteGrade?: string;
  currentMixingVolumeM3?: number;
  activeOperatorName?: string;
  siloWeights?: number[];
  siloCapacitiesKg?: number[];
  jumlahSilo?: number;
  liveMirrorPayload?: LiveMirrorPayload;
}): PlantCloudSnapshot {
  const rawBranch = (params.branchName ?? localStorage.getItem("plant_name") ?? "PEKANBARU").trim().toUpperCase() || "PEKANBARU";
  const rawBpCode = (params.bpCodeFull ?? localStorage.getItem("batching_plant_code") ?? "PKU-BP#1").trim().toUpperCase() || "PKU-BP#1";
  const rawBpFullName = (params.bpFullName ?? localStorage.getItem("batching_plant_name") ?? "BATCHING PLANT BP-01 PKU").trim().toUpperCase() || "BATCHING PLANT BP-01 PKU";

  let resolvedOperatorName = typeof params.activeOperatorName === "string" ? params.activeOperatorName.trim() : "";
  if (!resolvedOperatorName && params.activeOperatorName === undefined) {
    try {
      const savedUser = localStorage.getItem("batching_plant_active_user");
      if (savedUser) {
        const parsed = JSON.parse(savedUser);
        if (parsed?.nama && String(parsed?.jabatan || "").toUpperCase() === "OPERATOR") {
          resolvedOperatorName = String(parsed.nama).trim();
        }
      }
    } catch {
      // ignore
    }
  }
  if (!resolvedOperatorName && params.liveMirrorPayload?.operatorName) {
    resolvedOperatorName = String(params.liveMirrorPayload.operatorName).trim();
  }

  const bpLabel = formatShortBpLabel(rawBpCode);
  const { productionDate, todayVolumeM3, todayBatchCount } = computeTodayProductionSummary(params.logs);
  const isActive = Boolean(params.isRunning && !params.isPaused);
  const rawMixingVol = Number(params.currentMixingVolumeM3);
  const currentMixingVolumeM3 =
    isActive && Number.isFinite(rawMixingVol) && rawMixingVol > 0
      ? Math.round(rawMixingVol * 100) / 100
      : 0;
  const branchSeg = sanitizeDocIdSegment(rawBranch, "CABANG");
  const codeSeg = sanitizeDocIdSegment(rawBpCode, "BP1");
  const docId = `${branchSeg}__${codeSeg}`;
  const historyDocId = `${productionDate}__${docId}`;

  // Bangun ringkasan harian per mutu & stok silo untuk konsolidasi Laporan Harian Multi-Plant
  let dailyReportJson: string | undefined;
  try {
    let siloWeights = params.siloWeights;
    if (!Array.isArray(siloWeights)) {
      const savedW = localStorage.getItem("silo_weights");
      siloWeights = savedW ? JSON.parse(savedW) : [];
    }
    const siloCount = Math.max(
      1,
      Math.min(8, Number(params.jumlahSilo ?? localStorage.getItem("jumlah_silo") ?? 4) || 4)
    );
    const gradeMap = new Map<string, { grade: string; volumeM3: number; cementKg: number; batchCount: number; pasirKg: number; batuKg: number; airKg: number }>();
    let minStart: number | null = null;
    let maxEnd: number | null = null;

    const parseClock = (raw?: string) => {
      if (!raw) return null;
      const m = String(raw).match(/(\d{1,2})[:.](\d{2})/);
      if (!m) return null;
      const h = parseInt(m[1], 10);
      const min = parseInt(m[2], 10);
      return h >= 0 && h <= 23 && min >= 0 && min <= 59 ? h * 60 + min : null;
    };

    for (const item of params.logs || []) {
      if (!item || String(item.status || "").toLowerCase() === "gagal" || !item.timestamp) continue;
      if (getWibDateString(item.timestamp) !== productionDate) continue;
      const grade = String(item.recipeName || "LAINNYA").trim().toUpperCase();
      const vol = Math.max(0, Number(item.volume) || 0);
      const cement = Number(item.actuals?.semen) || Number(item.targets?.semen) || 0;
      const pasir = (Number(item.actuals?.pasir1) || Number(item.targets?.pasir1) || 0) + (Number(item.actuals?.pasir2) || Number(item.targets?.pasir2) || 0);
      const batu = (Number(item.actuals?.batu1) || Number(item.targets?.batu1) || 0) + (Number(item.actuals?.batu2) || Number(item.targets?.batu2) || 0);
      const air = Number(item.actuals?.air) || Number(item.targets?.air) || 0;
      const cur = gradeMap.get(grade) || { grade, volumeM3: 0, cementKg: 0, batchCount: 0, pasirKg: 0, batuKg: 0, airKg: 0 };
      cur.volumeM3 = Math.round((cur.volumeM3 + vol) * 100) / 100;
      cur.cementKg = Math.round((cur.cementKg + cement) * 10) / 10;
      cur.batchCount += 1;
      cur.pasirKg = Math.round((cur.pasirKg + pasir) * 10) / 10;
      cur.batuKg = Math.round((cur.batuKg + batu) * 10) / 10;
      cur.airKg = Math.round((cur.airKg + air) * 10) / 10;
      gradeMap.set(grade, cur);

      const d = item.timestamp instanceof Date ? item.timestamp : new Date(item.timestamp);
      const fallbackMins = !Number.isNaN(d.getTime())
        ? ((new Date(d.getTime() + 7 * 3600000).getUTCHours()) * 60 + new Date(d.getTime() + 7 * 3600000).getUTCMinutes())
        : null;
      const sM = parseClock(item.startTime) ?? fallbackMins;
      const eM = parseClock(item.endTime) ?? fallbackMins;
      if (sM !== null && (minStart === null || sM < minStart)) minStart = sM;
      if (eM !== null && (maxEnd === null || eM > maxEnd)) maxEnd = eM;
    }

    const fmtClock = (mins: number) => `${String(Math.floor(mins / 60)).padStart(2, "0")}.${String(mins % 60).padStart(2, "0")}`;
    const silos = Array.from({ length: siloCount }, (_, idx) => {
      const cap = Math.max(
        1000,
        Math.round(Number(params.siloCapacitiesKg?.[idx]) || DEFAULT_SILO_CAPACITY_KG)
      );
      return {
        siloNumber: idx + 1,
        label: `silo ${idx + 1}`,
        stockKg: Math.max(0, Math.round(Number(siloWeights?.[idx]) || 0)),
        capacityKg: cap,
      };
    });
    dailyReportJson = JSON.stringify({
      startTime: minStart !== null ? fmtClock(minStart) : null,
      endTime: maxEnd !== null ? fmtClock(maxEnd) : null,
      durationMinutes: minStart !== null && maxEnd !== null ? Math.max(0, maxEnd - minStart) : null,
      grades: Array.from(gradeMap.values()),
      silos,
    });
  } catch {
    dailyReportJson = undefined;
  }

  let liveMirrorJson: string | undefined;
  if (params.liveMirrorPayload) {
    try {
      liveMirrorJson = JSON.stringify(params.liveMirrorPayload);
    } catch {
      liveMirrorJson = undefined;
    }
  }

  const remoteControlEnabled = Boolean(params.liveMirrorPayload?.remote?.remoteControlEnabled);
  const remoteLockOperator = String(params.liveMirrorPayload?.remote?.activeLock?.operatorName || "").trim().slice(0, 60);

  return {
    branchName: rawBranch,
    bpCodeFull: rawBpCode,
    bpLabel,
    bpFullName: rawBpFullName,
    productionDate,
    todayVolumeM3,
    currentMixingVolumeM3,
    todayBatchCount,
    currentConcreteGrade: isActive ? String(params.currentConcreteGrade || "").trim() : "",
    activeOperatorName: resolvedOperatorName.slice(0, 60),
    status: isActive ? "ACTIVE" : "IDLE",
    lastUpdatedMillis: Date.now(),
    docId,
    historyDocId,
    dailyReportJson,
    ...(liveMirrorJson ? { liveMirrorJson } : {}),
    remoteControlEnabled,
    ...(remoteLockOperator ? { remoteLockOperator } : {}),
  };
}

function getElectronCloudApi(): any {
  if (typeof window === "undefined") return null;
  const api = (window as any).electronAPI;
  if (!api || typeof api.cloudSyncGetStatus !== "function") return null;
  return api;
}

export async function getCloudSyncStatus(): Promise<CloudSyncStatus> {
  const api = getElectronCloudApi();
  if (!api) {
    return {
      supported: false,
      configured: false,
      enabled: false,
      source: "none",
      projectId: DEFAULT_FIREBASE_PROJECT_ID,
      databaseId: DEFAULT_FIREBASE_DATABASE_ID,
      clientEmail: "",
      lastSyncAt: null,
      lastSyncOk: null,
      lastError: "Berjalan di mode browser (jalankan di aplikasi Desktop Electron untuk sinkronisasi Firestore otomatis).",
      lastDocId: null,
      lastSummary: null,
    };
  }
  return api.cloudSyncGetStatus();
}

export async function saveCloudSyncConfig(payload: {
  serviceAccountJson?: string;
  projectId?: string;
  databaseId?: string;
  enabled?: boolean;
}): Promise<CloudSyncActionResult> {
  const api = getElectronCloudApi();
  if (!api) {
    return { ok: false, error: "Fitur simpan kunci hanya tersedia pada aplikasi Desktop Electron." };
  }
  return api.cloudSyncSaveConfig(payload);
}

export async function clearCloudSyncCredentials(): Promise<CloudSyncActionResult> {
  const api = getElectronCloudApi();
  if (!api) {
    return { ok: false, error: "Fitur hanya tersedia pada aplikasi Desktop Electron." };
  }
  return api.cloudSyncClearCredentials();
}

export async function pushPlantCloudSnapshot(snapshot: PlantCloudSnapshot): Promise<CloudSyncActionResult> {
  const api = getElectronCloudApi();
  if (!api) {
    return { ok: false, skipped: true, error: "Non-Electron runtime" };
  }
  return api.cloudSyncPushSnapshot(snapshot);
}

export interface CloudBranchPlantHistoryDoc {
  docId: string;
  branchName: string;
  bpCodeFull: string;
  bpLabel: string;
  productionDate: string;
  totalVolumeM3: number;
  totalBatchCount: number;
  lastUpdatedMillis: number;
  dailyReportJson?: string;
}

export async function fetchBranchDailyReportsFromCloud(
  branchName: string,
  productionDate: string
): Promise<{ ok: boolean; items: CloudBranchPlantHistoryDoc[]; error?: string }> {
  const api = getElectronCloudApi();
  if (!api || typeof api.cloudSyncFetchBranchDailyReports !== "function") {
    return {
      ok: false,
      items: [],
      error: "Fitur tarik data multi-plant Cloud tersedia di aplikasi Desktop Electron.",
    };
  }
  return api.cloudSyncFetchBranchDailyReports(branchName, productionDate);
}

export interface CloudLivePlantDoc {
  docId: string;
  branchName: string;
  bpCodeFull: string;
  bpLabel: string;
  bpFullName: string;
  productionDate: string;
  todayVolumeM3: number;
  currentMixingVolumeM3?: number;
  todayBatchCount: number;
  currentConcreteGrade: string;
  activeOperatorName?: string;
  operatorName?: string;
  status: "ACTIVE" | "IDLE";
  lastUpdatedMillis: number;
  dailyReportJson?: string;
  liveMirrorJson?: string;
  remoteControlEnabled?: boolean;
  remoteLockOperator?: string;
}

export async function fetchAllLivePlantsFromCloud(): Promise<{
  ok: boolean;
  items: CloudLivePlantDoc[];
  error?: string;
}> {
  const api = getElectronCloudApi();
  if (!api || typeof api.cloudSyncFetchAllLivePlants !== "function") {
    return {
      ok: false,
      items: [],
      error: "Live Mirroring multi-cabang via Cloud Firestore tersedia di aplikasi Desktop Electron.",
    };
  }
  return api.cloudSyncFetchAllLivePlants();
}

export interface HmiCompletedCementUnloadItem {
  docId: string;
  id: string;
  commandId: string;
  branchSlug: string;
  branchName: string;
  tankNumber: number;
  status: string;
  volumeKg: number;
  targetType: string;
  targetBp: string;
  targetNomor: string;
  workerName: string;
  startedAtMillis: number;
  finishedAtMillis: number;
  updatedAtMillis: number;
  hmiAppliedAtMillis: number;
}

export async function fetchCompletedCementUnloadsFromCloud(params: {
  branchName: string;
  bpLabel: string;
  bpCodeFull: string;
}): Promise<{ ok: boolean; items: HmiCompletedCementUnloadItem[]; error?: string }> {
  const api = getElectronCloudApi();
  if (!api || typeof api.cloudSyncFetchCompletedCementUnloads !== "function") {
    return { ok: false, items: [], error: "Non-Electron runtime" };
  }
  return api.cloudSyncFetchCompletedCementUnloads(params);
}

export async function markCementUnloadAppliedOnCloud(params: {
  docId: string;
  appliedByBp: string;
  appliedByOperator: string;
  appliedAtMillis: number;
}): Promise<{ ok: boolean; error?: string }> {
  const api = getElectronCloudApi();
  if (!api || typeof api.cloudSyncMarkCementUnloadApplied !== "function") {
    return { ok: false, error: "Non-Electron runtime" };
  }
  return api.cloudSyncMarkCementUnloadApplied(params);
}
