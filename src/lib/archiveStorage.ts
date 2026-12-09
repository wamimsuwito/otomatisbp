import { buildMasterExportBundle } from "./masterDataTransfer";

export interface ArchiveMonthInfo {
  yearMonth: string; // YYYY-MM
  year: string;
  month: string;
  batchCount: number;
  fileSizeBytes: number;
  filePath?: string;
}

export interface ArchiveStorageStatus {
  supported: boolean;
  mode: "electron-fs" | "browser-folder" | "indexeddb";
  folderPath: string;
  configuredFolderPath: string;
  isCustomFolder: boolean;
  folderMissing?: boolean;
  defaultFallbackPath?: string;
  totalMonths: number;
  totalBatches: number;
  totalBytes: number;
  months: ArchiveMonthInfo[];
}

export interface ArchivedBatchRecord {
  id: string;
  recipeName: string;
  volume: number;
  timestamp: string | Date;
  targets?: {
    pasir1: number;
    pasir2: number;
    batu1: number;
    batu2: number;
    semen: number;
    air: number;
  };
  actuals?: {
    pasir1: number;
    pasir2: number;
    batu1: number;
    batu2: number;
    semen: number;
    air: number;
  };
  mixingCycles?: number;
  slump?: string;
  siloSemen?: string;
  pelanggan?: string;
  lokasi?: string;
  noKendaraan?: string;
  sopir?: string;
  productionMode?: string;
  startTime?: string;
  endTime?: string;
  operatorName?: string;
  quarryPasir1?: string;
  quarryPasir2?: string;
  quarryBatu1?: string;
  quarryBatu2?: string;
  status?: string;
  plantId?: string;
  plantName?: string;
  plantCompany?: string;
}

const IDB_NAME = "FarikaBPPermanentArchive";
const IDB_VERSION = 1;
const STORE_BATCHES = "batches";
const STORE_AMENDMENTS = "amendments";
const STORE_META = "meta";

function getElectronArchiveApi(): any | null {
  if (typeof window === "undefined") return null;
  const api = (window as any).electronAPI;
  if (api && typeof api.archiveGetConfig === "function") return api;
  return null;
}

function parseLocalDateFromRecord(ts: string | Date | undefined): Date {
  if (ts instanceof Date && !Number.isNaN(ts.getTime())) return ts;
  if (typeof ts === "string" && ts.trim()) {
    const direct = new Date(ts.trim());
    if (!Number.isNaN(direct.getTime())) return direct;
    const m = ts.trim().match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/);
    if (m) {
      const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
      if (!Number.isNaN(d.getTime())) return d;
    }
  }
  return new Date();
}

export function extractYearMonthFromTimestamp(ts: string | Date | undefined): string {
  const d = parseLocalDateFromRecord(ts);
  const yyyy = String(d.getFullYear());
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${yyyy}-${mm}`;
}

export function formatYearMonthLabel(ym: string): string {
  const months = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember"
  ];
  const m = /^(\d{4})-(\d{2})$/.exec(String(ym || ""));
  if (!m) return ym;
  const idx = parseInt(m[2], 10) - 1;
  return `${months[idx] || m[2]} ${m[1]}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

// ---------------- IndexedDB Permanent Browser Fallback ----------------
function openArchiveIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB tidak tersedia"));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_BATCHES)) {
        const store = db.createObjectStore(STORE_BATCHES, { keyPath: "id" });
        store.createIndex("yearMonth", "yearMonth", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_AMENDMENTS)) {
        db.createObjectStore(STORE_AMENDMENTS, { keyPath: "targetId" });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Gagal membuka IndexedDB"));
  });
}

async function idbGetMeta(key: string): Promise<any> {
  try {
    const db = await openArchiveIdb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_META, "readonly");
      const req = tx.objectStore(STORE_META).get(key);
      req.onsuccess = () => resolve(req.result?.value ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function idbSetMeta(key: string, value: any): Promise<void> {
  try {
    const db = await openArchiveIdb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_META, "readwrite");
      tx.objectStore(STORE_META).put({ key, value });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {}
}

async function idbAppendBatches(records: ArchivedBatchRecord[]): Promise<void> {
  if (!Array.isArray(records) || records.length === 0) return;
  try {
    const db = await openArchiveIdb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_BATCHES, "readwrite");
      const store = tx.objectStore(STORE_BATCHES);
      for (const rec of records) {
        if (!rec || !rec.id) continue;
        const ym = extractYearMonthFromTimestamp(rec.timestamp);
        const normalizedTs = rec.timestamp instanceof Date ? rec.timestamp.toISOString() : String(rec.timestamp);
        const getReq = store.get(rec.id);
        getReq.onsuccess = () => {
          // Strict append-only: jika ID sudah ada, JANGAN timpa!
          if (!getReq.result) {
            store.add({
              ...rec,
              timestamp: normalizedTs,
              yearMonth: ym,
              _archivedAt: new Date().toISOString()
            });
          }
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {}
}

async function idbAppendAmendment(targetId: string, pelanggan?: string, lokasi?: string): Promise<void> {
  if (!targetId) return;
  try {
    const db = await openArchiveIdb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_AMENDMENTS, "readwrite");
      tx.objectStore(STORE_AMENDMENTS).put({
        targetId: String(targetId),
        ...(pelanggan !== undefined ? { pelanggan } : {}),
        ...(lokasi !== undefined ? { lokasi } : {}),
        updatedAt: new Date().toISOString()
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {}
}

async function idbReadAllBatches(): Promise<any[]> {
  try {
    const db = await openArchiveIdb();
    return await new Promise((resolve) => {
      const tx = db.transaction([STORE_BATCHES, STORE_AMENDMENTS], "readonly");
      const batchesReq = tx.objectStore(STORE_BATCHES).getAll();
      const amendReq = tx.objectStore(STORE_AMENDMENTS).getAll();
      let batches: any[] = [];
      let amends: any[] = [];
      batchesReq.onsuccess = () => {
        batches = Array.isArray(batchesReq.result) ? batchesReq.result : [];
      };
      amendReq.onsuccess = () => {
        amends = Array.isArray(amendReq.result) ? amendReq.result : [];
      };
      tx.oncomplete = () => {
        const amendMap = new Map(amends.map((a) => [String(a.targetId), a]));
        const merged = batches.map((b) => {
          const am = amendMap.get(String(b.id));
          if (!am) return b;
          return {
            ...b,
            ...(am.pelanggan !== undefined ? { pelanggan: am.pelanggan } : {}),
            ...(am.lokasi !== undefined ? { lokasi: am.lokasi } : {})
          };
        });
        resolve(merged);
      };
      tx.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

async function idbSummarizeMonths(): Promise<{ months: ArchiveMonthInfo[]; totalBatches: number; totalBytes: number }> {
  const all = await idbReadAllBatches();
  const map = new Map<string, { count: number; bytes: number }>();
  for (const item of all) {
    const ym = item.yearMonth || extractYearMonthFromTimestamp(item.timestamp);
    const prev = map.get(ym) || { count: 0, bytes: 0 };
    prev.count += 1;
    prev.bytes += JSON.stringify(item).length + 1;
    map.set(ym, prev);
  }
  const months: ArchiveMonthInfo[] = Array.from(map.entries())
    .map(([ym, info]) => ({
      yearMonth: ym,
      year: ym.slice(0, 4),
      month: ym.slice(5, 7),
      batchCount: info.count,
      fileSizeBytes: info.bytes
    }))
    .sort((a, b) => b.yearMonth.localeCompare(a.yearMonth));

  const totalBatches = months.reduce((s, m) => s + m.batchCount, 0);
  const totalBytes = months.reduce((s, m) => s + m.fileSizeBytes, 0);
  return { months, totalBatches, totalBytes };
}

// Optional Web File System Access API folder writer (Chrome/Edge preview mode)
async function writeMonthsToBrowserDirHandle(dirHandle: any, records: ArchivedBatchRecord[]): Promise<void> {
  if (!dirHandle || !Array.isArray(records) || records.length === 0) return;
  try {
    const perm = await dirHandle.queryPermission({ mode: "readwrite" });
    if (perm !== "granted") return;

    const arsipRoot = await dirHandle.getDirectoryHandle("Arsip_Produksi", { create: true });
    const grouped = new Map<string, ArchivedBatchRecord[]>();
    for (const r of records) {
      if (!r || !r.id) continue;
      const ym = extractYearMonthFromTimestamp(r.timestamp);
      if (!grouped.has(ym)) grouped.set(ym, []);
      grouped.get(ym)!.push(r);
    }

    for (const [ym, items] of grouped.entries()) {
      const year = ym.slice(0, 4);
      const yearDir = await arsipRoot.getDirectoryHandle(year, { create: true });
      const fileHandle = await yearDir.getFileHandle(`${ym}.jsonl`, { create: true });
      const file = await fileHandle.getFile();
      const existingText = await file.text();
      const existingIds = new Set<string>();
      for (const line of existingText.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const obj = JSON.parse(trimmed);
          if (obj && obj._recordType !== "amendment" && obj.id) existingIds.add(String(obj.id));
        } catch {}
      }

      const toAppend: string[] = [];
      for (const item of items) {
        if (existingIds.has(String(item.id))) continue;
        existingIds.add(String(item.id));
        toAppend.push(
          JSON.stringify({
            ...item,
            timestamp: item.timestamp instanceof Date ? item.timestamp.toISOString() : item.timestamp,
            _archivedAt: new Date().toISOString()
          })
        );
      }

      if (toAppend.length > 0) {
        const writable = await fileHandle.createWritable({ keepExistingData: true });
        await writable.seek(file.size);
        const prefix = file.size > 0 && !existingText.endsWith("\n") ? "\n" : "";
        await writable.write(prefix + toAppend.join("\n") + "\n");
        await writable.close();
      }
    }
  } catch (err) {
    console.warn("[ArchiveStorage] Gagal menulis ke folder browser:", err);
  }
}

function getLocalSavedBatchesForBackfill(): ArchivedBatchRecord[] {
  try {
    const raw = localStorage.getItem("hmi_batch_logs");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function getArchiveStatus(): Promise<ArchiveStorageStatus> {
  const api = getElectronArchiveApi();
  if (api) {
    return api.archiveGetConfig();
  }
  const summary = await idbSummarizeMonths();
  const browserHandle = await idbGetMeta("browser_dir_handle");
  const folderName = (await idbGetMeta("browser_dir_name")) || "";
  return {
    supported: true,
    mode: browserHandle ? "browser-folder" : "indexeddb",
    folderPath: folderName ? `[Folder Browser] ${folderName}` : "IndexedDB Permanen Browser (Lokal)",
    configuredFolderPath: folderName,
    isCustomFolder: Boolean(browserHandle),
    folderMissing: false,
    totalMonths: summary.months.length,
    totalBatches: summary.totalBatches,
    totalBytes: summary.totalBytes,
    months: summary.months
  };
}

export async function pickArchiveFolder(
  activeLogs?: ArchivedBatchRecord[]
): Promise<{ ok: boolean; canceled?: boolean; error?: string; status: ArchiveStorageStatus }> {
  const api = getElectronArchiveApi();
  if (api) {
    const res = await api.archiveSelectFolder();
    if (res?.ok) {
      const backfill = (activeLogs && activeLogs.length > 0) ? activeLogs : getLocalSavedBatchesForBackfill();
      if (backfill.length > 0) {
        await archiveCompletedBatches(backfill);
      }
      await syncMasterSnapshotToArchive();
      const freshStatus = await api.archiveGetConfig();
      window.dispatchEvent(new Event("archive_storage_updated"));
      return { ok: true, canceled: false, status: freshStatus };
    }
    return res;
  }

  // Browser mode: try Chrome/Edge File System Access API
  const showDirPicker = (window as any).showDirectoryPicker;
  if (typeof showDirPicker === "function") {
    try {
      const dirHandle = await showDirPicker({
        id: "farika_bp_archive",
        mode: "readwrite"
      });
      await idbSetMeta("browser_dir_handle", dirHandle);
      await idbSetMeta("browser_dir_name", dirHandle.name || "Folder_Pilihan");
      const allIdb = await idbReadAllBatches();
      const localLogs = (activeLogs && activeLogs.length > 0) ? activeLogs : getLocalSavedBatchesForBackfill();
      const combined = [...allIdb, ...localLogs];
      await idbAppendBatches(combined);
      await writeMonthsToBrowserDirHandle(dirHandle, combined);
      window.dispatchEvent(new Event("archive_storage_updated"));
      return { ok: true, canceled: false, status: await getArchiveStatus() };
    } catch (err: any) {
      if (err?.name === "AbortError") {
        return { ok: false, canceled: true, status: await getArchiveStatus() };
      }
      return {
        ok: false,
        canceled: false,
        error: err?.message || "Gagal memilih folder di browser.",
        status: await getArchiveStatus()
      };
    }
  }

  return {
    ok: false,
    canceled: false,
    error: "Pemilihan folder disk langsung tersedia penuh di aplikasi Desktop Windows (Electron). Saat ini data tetap tersimpan permanen di IndexedDB Browser.",
    status: await getArchiveStatus()
  };
}

export async function openArchiveFolderInExplorer(): Promise<{ ok: boolean; error?: string }> {
  const api = getElectronArchiveApi();
  if (api && typeof api.archiveOpenFolder === "function") {
    return api.archiveOpenFolder();
  }
  return {
    ok: false,
    error: "Membuka folder langsung di Windows Explorer hanya tersedia di aplikasi Desktop (Electron)."
  };
}

export async function archiveCompletedBatches(batches: ArchivedBatchRecord[]): Promise<void> {
  if (!Array.isArray(batches) || batches.length === 0) return;
  const serialized = batches
    .filter((b) => b && b.id && (!b.status || b.status === "sukses"))
    .map((b) => ({
      ...b,
      timestamp: b.timestamp instanceof Date ? b.timestamp.toISOString() : String(b.timestamp)
    }));

  if (serialized.length === 0) return;

  const api = getElectronArchiveApi();
  if (api) {
    await api.archiveAppendBatches(serialized);
  }

  await idbAppendBatches(serialized);

  if (!api) {
    const dirHandle = await idbGetMeta("browser_dir_handle");
    if (dirHandle) {
      await writeMonthsToBrowserDirHandle(dirHandle, serialized);
    }
  }

  window.dispatchEvent(new Event("archive_storage_updated"));
}

export async function archiveBatchCustomerAmendment(
  targetId: string,
  timestamp: string | Date,
  pelanggan: string,
  lokasi: string
): Promise<void> {
  if (!targetId) return;
  const tsStr = timestamp instanceof Date ? timestamp.toISOString() : String(timestamp);
  const api = getElectronArchiveApi();
  if (api && typeof api.archiveAppendAmendment === "function") {
    await api.archiveAppendAmendment({ targetId, timestamp: tsStr, pelanggan, lokasi });
  }
  await idbAppendAmendment(targetId, pelanggan, lokasi);
}

export async function listArchivedMonths(): Promise<ArchiveMonthInfo[]> {
  const api = getElectronArchiveApi();
  if (api) {
    const res = await api.archiveListMonths();
    return Array.isArray(res?.months) ? res.months : [];
  }
  const summary = await idbSummarizeMonths();
  return summary.months;
}

export async function loadArchivedMonthLogs(yearMonth: string): Promise<ArchivedBatchRecord[]> {
  const api = getElectronArchiveApi();
  if (api) {
    const res = await api.archiveReadMonth(yearMonth);
    return Array.isArray(res?.records) ? res.records : [];
  }
  const all = await idbReadAllBatches();
  return all
    .filter((b) => (b.yearMonth || extractYearMonthFromTimestamp(b.timestamp)) === yearMonth)
    .sort((a, b) => parseLocalDateFromRecord(b.timestamp).getTime() - parseLocalDateFromRecord(a.timestamp).getTime());
}

export async function syncMasterSnapshotToArchive(): Promise<void> {
  const api = getElectronArchiveApi();
  if (!api || typeof api.archiveSaveMasterSnapshot !== "function") return;
  try {
    const bundle = buildMasterExportBundle({
      jmf: true,
      driverArmada: true,
      customers: true,
      users: true,
      slumpCalibration: true,
      companyProfile: true
    });
    await api.archiveSaveMasterSnapshot(bundle);
  } catch {}
}

export function exportBatchLogsToCsv(logs: ArchivedBatchRecord[], filenamePrefix = "Laporan_Produksi_BP"): void {
  const headers = [
    "ID Batch",
    "Waktu",
    "Mode",
    "Mutu Beton",
    "Volume (m3)",
    "Siklus",
    "Slump",
    "Silo Semen",
    "Pelanggan",
    "Lokasi",
    "No Kendaraan",
    "Sopir",
    "Operator",
    "Target Pasir 1 (kg)",
    "Aktual Pasir 1 (kg)",
    "Target Pasir 2 (kg)",
    "Aktual Pasir 2 (kg)",
    "Target Batu 1 (kg)",
    "Aktual Batu 1 (kg)",
    "Target Batu 2 (kg)",
    "Aktual Batu 2 (kg)",
    "Target Semen (kg)",
    "Aktual Semen (kg)",
    "Target Air (kg)",
    "Aktual Air (kg)"
  ];

  const escapeCsv = (val: any) => {
    const s = String(val ?? "");
    if (s.includes(",") || s.includes('"') || s.includes("\n")) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const rnd = (val: any) => Math.round(Number(val) || 0);

  const rows = logs.map((l) => {
    const tsText =
      l.timestamp instanceof Date
        ? l.timestamp.toLocaleString("id-ID")
        : (() => {
            const parsed = new Date(String(l.timestamp));
            return !Number.isNaN(parsed.getTime()) && String(l.timestamp).includes("T")
              ? parsed.toLocaleString("id-ID")
              : String(l.timestamp || "");
          })();

    return [
      l.id,
      tsText,
      l.productionMode || "AUTO",
      l.recipeName,
      (Number(l.volume) || 0).toFixed(2),
      l.mixingCycles || 1,
      l.slump || "",
      l.siloSemen || "",
      l.pelanggan || "",
      l.lokasi || "",
      l.noKendaraan || "",
      l.sopir || "",
      l.operatorName || "",
      rnd(l.targets?.pasir1),
      rnd(l.actuals?.pasir1),
      rnd(l.targets?.pasir2),
      rnd(l.actuals?.pasir2),
      rnd(l.targets?.batu1),
      rnd(l.actuals?.batu1),
      rnd(l.targets?.batu2),
      rnd(l.actuals?.batu2),
      rnd(l.targets?.semen),
      rnd(l.actuals?.semen),
      rnd(l.targets?.air),
      rnd(l.actuals?.air)
    ]
      .map(escapeCsv)
      .join(",");
  });

  const csvContent = "\uFEFF" + [headers.map(escapeCsv).join(","), ...rows].join("\r\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${filenamePrefix}_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
