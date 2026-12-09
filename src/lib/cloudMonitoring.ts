// Firebase Firestore Cloud Monitoring Helper (Desktop HMI Electron -> Android Monitoring App)
// Menggunakan acuan identitas dari Menu Admin -> Halaman "Penamaan BP":
// - branchName : kolom "Lokasi / Cabang Plant" (localStorage: plant_name)
// - bpCodeFull : kolom "Kode Unit BP (Badge & Tiket)" (localStorage: batching_plant_code)
// - bpLabel    : 4 karakter terakhir dari bpCodeFull (contoh: "PKU-BP#1" -> "BP#1")

export const DEFAULT_FIREBASE_PROJECT_ID = "gen-lang-client-0934043564";
export const DEFAULT_FIREBASE_DATABASE_ID = "ai-studio-android-monitori-e2d568e6-908b-4edc-9c62-638d6115f9c2";

export interface PlantCloudSnapshot {
  branchName: string;
  bpCodeFull: string;
  bpLabel: string;
  bpFullName: string;
  productionDate: string; // YYYY-MM-DD (Asia/Jakarta WIB)
  todayVolumeM3: number;
  todayBatchCount: number;
  currentConcreteGrade: string;
  status: "ACTIVE" | "IDLE";
  lastUpdatedMillis: number;
  docId: string;
  historyDocId: string;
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
    todayBatchCount?: number;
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
  timestamp?: Date | string | number;
  volume?: number;
  status?: string;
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
}): PlantCloudSnapshot {
  const rawBranch = (params.branchName ?? localStorage.getItem("plant_name") ?? "PEKANBARU").trim().toUpperCase() || "PEKANBARU";
  const rawBpCode = (params.bpCodeFull ?? localStorage.getItem("batching_plant_code") ?? "PKU-BP#1").trim().toUpperCase() || "PKU-BP#1";
  const rawBpFullName = (params.bpFullName ?? localStorage.getItem("batching_plant_name") ?? "BATCHING PLANT BP-01 PKU").trim().toUpperCase() || "BATCHING PLANT BP-01 PKU";

  const bpLabel = formatShortBpLabel(rawBpCode);
  const { productionDate, todayVolumeM3, todayBatchCount } = computeTodayProductionSummary(params.logs);
  const isActive = Boolean(params.isRunning && !params.isPaused);
  const branchSeg = sanitizeDocIdSegment(rawBranch, "CABANG");
  const codeSeg = sanitizeDocIdSegment(rawBpCode, "BP1");
  const docId = `${branchSeg}__${codeSeg}`;
  const historyDocId = `${productionDate}__${docId}`;

  return {
    branchName: rawBranch,
    bpCodeFull: rawBpCode,
    bpLabel,
    bpFullName: rawBpFullName,
    productionDate,
    todayVolumeM3,
    todayBatchCount,
    currentConcreteGrade: isActive ? String(params.currentConcreteGrade || "").trim() : "",
    status: isActive ? "ACTIVE" : "IDLE",
    lastUpdatedMillis: Date.now(),
    docId,
    historyDocId,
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
