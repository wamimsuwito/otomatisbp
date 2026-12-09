import type { JobMix } from "../components/admin/JobMixFormula";
import type { DriverArmadaItem } from "../components/admin/DriverArmadaManagement";
import type { CustomerItem } from "../components/admin/CustomerManagement";
import type { UserData } from "../components/admin/UserManagement";
import type { CalibrationPoint } from "../components/admin/SlumpCalibration";

export const MASTER_BUNDLE_FORMAT = "FARIKA_BP_MASTER_DATA_V1" as const;

export interface MasterExportCategories {
  jmf: boolean;
  driverArmada: boolean;
  customers: boolean;
  users: boolean;
  slumpCalibration: boolean;
  companyProfile: boolean;
}

export interface CompanyProfileBundle {
  companyName: string;
  companyTagline: string;
  companyLogo: string;
}

export interface MasterDataPayload {
  jmfList?: JobMix[];
  driverArmadaList?: DriverArmadaItem[];
  customerList?: CustomerItem[];
  users?: UserData[];
  slumpCalibrations?: CalibrationPoint[];
  companyProfile?: CompanyProfileBundle;
}

export interface MasterExportBundle {
  format: typeof MASTER_BUNDLE_FORMAT;
  version: 1;
  exportedAt: string;
  sourcePlantCode: string;
  sourcePlantName: string;
  categories: Partial<MasterExportCategories>;
  data: MasterDataPayload;
}

export type ImportMergeMode = "replace" | "merge";

export interface ImportSummaryCounts {
  jmf: number;
  driverArmada: number;
  customers: number;
  users: number;
  slumpCalibration: number;
  companyProfile: boolean;
}

function safeReadJsonArray<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export function getMasterDataCounts(): ImportSummaryCounts {
  return {
    jmf: safeReadJsonArray<JobMix>("batching_plant_jmf_list").length,
    driverArmada: safeReadJsonArray<DriverArmadaItem>("batching_plant_driver_armada_list").length,
    customers: safeReadJsonArray<CustomerItem>("batching_plant_customer_list").length,
    users: safeReadJsonArray<UserData>("batching_plant_users").length,
    slumpCalibration: safeReadJsonArray<CalibrationPoint>("batching_plant_slump_calibration_data").length,
    companyProfile: Boolean(
      localStorage.getItem("company_name") ||
        localStorage.getItem("company_tagline") ||
        localStorage.getItem("company_logo")
    ),
  };
}

export function normalizeJmfItem(raw: any, idx = 0): JobMix | null {
  if (!raw || typeof raw !== "object") return null;
  const cleanMutu = String(raw.mutuBeton ?? raw.name ?? "")
    .replace(/^\s*beton\s+/i, "")
    .trim()
    .toUpperCase();
  if (!cleanMutu) return null;

  const toNum = (v: any) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  };

  const nowStr = new Date().toISOString().slice(0, 16).replace("T", " ");
  return {
    id: String(raw.id || `jmf-${Date.now()}-${idx}`),
    mutuBeton: cleanMutu,
    pasir1: toNum(raw.pasir1),
    pasir2: toNum(raw.pasir2),
    batu1: toNum(raw.batu1),
    batu2: toNum(raw.batu2),
    semen: toNum(raw.semen),
    air: toNum(raw.air),
    additive: toNum(raw.additive),
    createdAt: String(raw.createdAt || nowStr),
    updatedAt: String(raw.updatedAt || nowStr),
  };
}

export function normalizeDriverArmadaItem(raw: any, idx = 0): DriverArmadaItem | null {
  if (!raw || typeof raw !== "object") return null;
  const noTm = String(raw.noTm ?? "").trim();
  const noPolisi = String(raw.noPolisi ?? "").trim();
  const namaDriver = String(raw.namaDriver ?? "").trim();
  if (!noTm && !noPolisi && !namaDriver) return null;

  const rfidTag = raw.rfidTag ? String(raw.rfidTag).replace(/\s+/g, "").trim().toUpperCase() : undefined;

  const nowStr = new Date().toLocaleString("id-ID");
  return {
    id: String(raw.id || `ARM-${Date.now()}-${idx}`),
    noTm,
    noPolisi,
    namaDriver,
    rfidTag: rfidTag || undefined,
    createdAt: String(raw.createdAt || nowStr),
    updatedAt: String(raw.updatedAt || nowStr),
  };
}

export function normalizeCustomerItem(raw: any, idx = 0): CustomerItem | null {
  if (!raw || typeof raw !== "object") return null;
  const namaPelanggan = String(raw.namaPelanggan ?? "").trim();
  const lokasi = String(raw.lokasi ?? "").trim();
  if (!namaPelanggan) return null;

  const nowStr = new Date().toLocaleString("id-ID");
  return {
    id: String(raw.id || `CUST-${Date.now()}-${idx}`),
    namaPelanggan,
    lokasi,
    createdAt: String(raw.createdAt || nowStr),
    updatedAt: String(raw.updatedAt || nowStr),
  };
}

export function normalizeUserItem(raw: any): UserData | null {
  if (!raw || typeof raw !== "object") return null;
  const nama = String(raw.nama ?? "").trim();
  const nik = String(raw.nik ?? "").trim();
  const password = String(raw.password ?? "");
  const jabatan = String(raw.jabatan ?? "OPERATOR").trim() as UserData["jabatan"];
  if (!nama || !nik) return null;

  const nowStr = new Date().toLocaleString("id-ID");
  return {
    nama,
    nik,
    jabatan,
    password,
    createdAt: String(raw.createdAt || nowStr),
    updatedAt: String(raw.updatedAt || nowStr),
  };
}

export function normalizeCalibrationPoint(raw: any, idx = 0): CalibrationPoint | null {
  if (!raw || typeof raw !== "object") return null;
  const mixDesign = String(raw.mixDesign ?? "").trim().toUpperCase();
  if (!mixDesign) return null;
  return {
    id: String(raw.id || `cal-${Date.now()}-${idx}`),
    timestamp: String(raw.timestamp || new Date().toISOString().slice(0, 16).replace("T", " ")),
    epoch: Number.isFinite(Number(raw.epoch)) ? Number(raw.epoch) : Date.now(),
    operator: String(raw.operator || "admin"),
    mixDesign,
    ampere: Number(raw.ampere) || 0,
    slumpAktual: Number(raw.slumpAktual) || 0,
    estimatedSlump: Number(raw.estimatedSlump) || 0,
    error: Number(raw.error) || 0,
    ignored: Boolean(raw.ignored),
    keterangan: String(raw.keterangan || ""),
  };
}

export function syncJmfToScadaRecipes(jobMixes: JobMix[]) {
  localStorage.setItem("batching_plant_jmf_list", JSON.stringify(jobMixes));
  const mappedRecipes = jobMixes.map((jmf) => {
    const cleanMutu = String(jmf.mutuBeton || "").replace(/^\s*beton\s+/i, "").trim();
    return {
      id: cleanMutu.toLowerCase().replace(/[^a-z0-9]/g, ""),
      name: cleanMutu,
      targets: {
        pasir: jmf.pasir1 + jmf.pasir2,
        batu: jmf.batu1 + jmf.batu2,
        semen: jmf.semen,
        air: jmf.air,
      },
      jobMixDetails: { ...jmf, mutuBeton: cleanMutu },
    };
  });
  localStorage.setItem("batching_plant_recipes_data_scada", JSON.stringify(mappedRecipes));
  window.dispatchEvent(new Event("jmf_database_updated"));
}

export function buildMasterExportBundle(categories: MasterExportCategories): MasterExportBundle {
  const data: MasterDataPayload = {};

  if (categories.jmf) {
    data.jmfList = safeReadJsonArray<JobMix>("batching_plant_jmf_list");
  }
  if (categories.driverArmada) {
    data.driverArmadaList = safeReadJsonArray<DriverArmadaItem>("batching_plant_driver_armada_list");
  }
  if (categories.customers) {
    data.customerList = safeReadJsonArray<CustomerItem>("batching_plant_customer_list");
  }
  if (categories.users) {
    data.users = safeReadJsonArray<UserData>("batching_plant_users");
  }
  if (categories.slumpCalibration) {
    data.slumpCalibrations = safeReadJsonArray<CalibrationPoint>("batching_plant_slump_calibration_data");
  }
  if (categories.companyProfile) {
    data.companyProfile = {
      companyName: localStorage.getItem("company_name") || localStorage.getItem("plant_company") || "PT FARIKA RIAU PERKASA",
      companyTagline: localStorage.getItem("company_tagline") || "ONE STOP CONCRETE SOLUTION",
      companyLogo: localStorage.getItem("company_logo") || "",
    };
  }

  return {
    format: MASTER_BUNDLE_FORMAT,
    version: 1,
    exportedAt: new Date().toISOString(),
    sourcePlantCode: localStorage.getItem("batching_plant_code") || "BP#1",
    sourcePlantName: localStorage.getItem("batching_plant_name") || localStorage.getItem("plant_name") || "BATCHING PLANT",
    categories,
    data,
  };
}

export function downloadMasterJsonFile(filename: string, payload: unknown) {
  const jsonStr = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonStr], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function parseMasterImportJson(rawText: string): {
  bundle: MasterExportBundle | null;
  error?: string;
} {
  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== "object") {
      return { bundle: null, error: "File JSON tidak valid." };
    }

    // Standard full bundle format
    if (parsed.data && typeof parsed.data === "object") {
      const d = parsed.data;
      const data: MasterDataPayload = {};
      if (Array.isArray(d.jmfList)) {
        data.jmfList = d.jmfList.map((item: any, idx: number) => normalizeJmfItem(item, idx)).filter(Boolean) as JobMix[];
      }
      if (Array.isArray(d.driverArmadaList)) {
        data.driverArmadaList = d.driverArmadaList
          .map((item: any, idx: number) => normalizeDriverArmadaItem(item, idx))
          .filter(Boolean) as DriverArmadaItem[];
      }
      if (Array.isArray(d.customerList)) {
        data.customerList = d.customerList
          .map((item: any, idx: number) => normalizeCustomerItem(item, idx))
          .filter(Boolean) as CustomerItem[];
      }
      if (Array.isArray(d.users)) {
        data.users = d.users.map((item: any) => normalizeUserItem(item)).filter(Boolean) as UserData[];
      }
      if (Array.isArray(d.slumpCalibrations)) {
        data.slumpCalibrations = d.slumpCalibrations
          .map((item: any, idx: number) => normalizeCalibrationPoint(item, idx))
          .filter(Boolean) as CalibrationPoint[];
      }
      if (d.companyProfile && typeof d.companyProfile === "object") {
        data.companyProfile = {
          companyName: String(d.companyProfile.companyName || ""),
          companyTagline: String(d.companyProfile.companyTagline || ""),
          companyLogo: String(d.companyProfile.companyLogo || ""),
        };
      }

      const hasAnyData =
        data.jmfList !== undefined ||
        data.driverArmadaList !== undefined ||
        data.customerList !== undefined ||
        data.users !== undefined ||
        data.slumpCalibrations !== undefined ||
        data.companyProfile !== undefined;

      if (!hasAnyData) {
        return { bundle: null, error: "File tidak berisi kategori data master yang dikenali." };
      }

      return {
        bundle: {
          format: MASTER_BUNDLE_FORMAT,
          version: 1,
          exportedAt: String(parsed.exportedAt || new Date().toISOString()),
          sourcePlantCode: String(parsed.sourcePlantCode || "-"),
          sourcePlantName: String(parsed.sourcePlantName || "Komputer BP Lain"),
          categories: {
            jmf: data.jmfList !== undefined,
            driverArmada: data.driverArmadaList !== undefined,
            customers: data.customerList !== undefined,
            users: data.users !== undefined,
            slumpCalibration: data.slumpCalibrations !== undefined,
            companyProfile: data.companyProfile !== undefined,
          },
          data,
        },
      };
    }

    // Fallback: Raw single-array JSON compatibility
    if (Array.isArray(parsed) && parsed.length > 0) {
      const sample = parsed[0];
      if (sample && typeof sample === "object") {
        if ("mutuBeton" in sample) {
          const jmfList = parsed.map((item, idx) => normalizeJmfItem(item, idx)).filter(Boolean) as JobMix[];
          return {
            bundle: {
              format: MASTER_BUNDLE_FORMAT,
              version: 1,
              exportedAt: new Date().toISOString(),
              sourcePlantCode: "-",
              sourcePlantName: "Import JMF",
              categories: { jmf: true },
              data: { jmfList },
            },
          };
        }
        if ("noTm" in sample || "namaDriver" in sample) {
          const driverArmadaList = parsed
            .map((item, idx) => normalizeDriverArmadaItem(item, idx))
            .filter(Boolean) as DriverArmadaItem[];
          return {
            bundle: {
              format: MASTER_BUNDLE_FORMAT,
              version: 1,
              exportedAt: new Date().toISOString(),
              sourcePlantCode: "-",
              sourcePlantName: "Import Driver & Armada",
              categories: { driverArmada: true },
              data: { driverArmadaList },
            },
          };
        }
        if ("namaPelanggan" in sample) {
          const customerList = parsed
            .map((item, idx) => normalizeCustomerItem(item, idx))
            .filter(Boolean) as CustomerItem[];
          return {
            bundle: {
              format: MASTER_BUNDLE_FORMAT,
              version: 1,
              exportedAt: new Date().toISOString(),
              sourcePlantCode: "-",
              sourcePlantName: "Import Pelanggan",
              categories: { customers: true },
              data: { customerList },
            },
          };
        }
      }
    }

    return { bundle: null, error: "Format file tidak sesuai. Gunakan file .json hasil Export dari aplikasi ini." };
  } catch {
    return { bundle: null, error: "Gagal membaca file JSON. Pastikan file tidak rusak." };
  }
}

export function mergeJmfLists(existing: JobMix[], incoming: JobMix[], mode: ImportMergeMode): JobMix[] {
  if (mode === "replace") return incoming;
  const byMutu = new Map<string, JobMix>();
  for (const item of existing) {
    byMutu.set(item.mutuBeton.trim().toUpperCase(), item);
  }
  for (const item of incoming) {
    const key = item.mutuBeton.trim().toUpperCase();
    const prev = byMutu.get(key);
    byMutu.set(key, prev ? { ...item, id: prev.id } : item);
  }
  return Array.from(byMutu.values());
}

export function mergeDriverArmadaLists(
  existing: DriverArmadaItem[],
  incoming: DriverArmadaItem[],
  mode: ImportMergeMode
): DriverArmadaItem[] {
  if (mode === "replace") return incoming;
  const byKey = new Map<string, DriverArmadaItem>();
  const makeKey = (it: DriverArmadaItem) =>
    it.noTm.trim()
      ? `TM::${it.noTm.trim().toLowerCase()}`
      : `DRV::${it.noPolisi.trim().toLowerCase()}::${it.namaDriver.trim().toLowerCase()}`;

  for (const item of existing) {
    byKey.set(makeKey(item), item);
  }
  for (const item of incoming) {
    const k = makeKey(item);
    const prev = byKey.get(k);
    byKey.set(
      k,
      prev
        ? {
            ...item,
            id: prev.id,
            rfidTag: item.rfidTag || prev.rfidTag,
          }
        : item
    );
  }
  return Array.from(byKey.values());
}

export function mergeCustomerLists(
  existing: CustomerItem[],
  incoming: CustomerItem[],
  mode: ImportMergeMode
): CustomerItem[] {
  if (mode === "replace") return incoming;
  const byKey = new Map<string, CustomerItem>();
  const makeKey = (c: CustomerItem) =>
    `${c.namaPelanggan.trim().toLowerCase()}||${c.lokasi.trim().toLowerCase()}`;

  for (const item of existing) {
    byKey.set(makeKey(item), item);
  }
  for (const item of incoming) {
    const k = makeKey(item);
    const prev = byKey.get(k);
    byKey.set(k, prev ? { ...item, id: prev.id } : item);
  }
  return Array.from(byKey.values());
}

export function mergeUserLists(existing: UserData[], incoming: UserData[], mode: ImportMergeMode): UserData[] {
  if (mode === "replace") return incoming;
  const byNik = new Map<string, UserData>();
  for (const item of existing) {
    byNik.set(item.nik.trim().toLowerCase(), item);
  }
  for (const item of incoming) {
    byNik.set(item.nik.trim().toLowerCase(), item);
  }
  return Array.from(byNik.values());
}

export function applyMasterBundleImport(
  bundle: MasterExportBundle,
  selected: MasterExportCategories,
  mode: ImportMergeMode
): ImportSummaryCounts {
  const result: ImportSummaryCounts = {
    jmf: 0,
    driverArmada: 0,
    customers: 0,
    users: 0,
    slumpCalibration: 0,
    companyProfile: false,
  };

  if (selected.jmf && Array.isArray(bundle.data.jmfList)) {
    const existing = safeReadJsonArray<JobMix>("batching_plant_jmf_list");
    const next = mergeJmfLists(existing, bundle.data.jmfList, mode);
    syncJmfToScadaRecipes(next);
    result.jmf = bundle.data.jmfList.length;
  }

  if (selected.driverArmada && Array.isArray(bundle.data.driverArmadaList)) {
    const existing = safeReadJsonArray<DriverArmadaItem>("batching_plant_driver_armada_list");
    const next = mergeDriverArmadaLists(existing, bundle.data.driverArmadaList, mode);
    localStorage.setItem("batching_plant_driver_armada_list", JSON.stringify(next));
    window.dispatchEvent(new Event("driver_armada_updated"));
    result.driverArmada = bundle.data.driverArmadaList.length;
  }

  if (selected.customers && Array.isArray(bundle.data.customerList)) {
    const existing = safeReadJsonArray<CustomerItem>("batching_plant_customer_list");
    const next = mergeCustomerLists(existing, bundle.data.customerList, mode);
    localStorage.setItem("batching_plant_customer_list", JSON.stringify(next));
    window.dispatchEvent(new Event("customer_list_updated"));
    result.customers = bundle.data.customerList.length;
  }

  if (selected.users && Array.isArray(bundle.data.users)) {
    const existing = safeReadJsonArray<UserData>("batching_plant_users");
    const next = mergeUserLists(existing, bundle.data.users, mode);
    localStorage.setItem("batching_plant_users", JSON.stringify(next));
    window.dispatchEvent(new Event("user_database_updated"));
    result.users = bundle.data.users.length;
  }

  if (selected.slumpCalibration && Array.isArray(bundle.data.slumpCalibrations)) {
    let next = bundle.data.slumpCalibrations;
    if (mode === "merge") {
      const existing = safeReadJsonArray<CalibrationPoint>("batching_plant_slump_calibration_data");
      const byId = new Map<string, CalibrationPoint>();
      for (const p of existing) byId.set(p.id, p);
      for (const p of bundle.data.slumpCalibrations) byId.set(p.id, p);
      next = Array.from(byId.values());
    }
    localStorage.setItem("batching_plant_slump_calibration_data", JSON.stringify(next));
    result.slumpCalibration = bundle.data.slumpCalibrations.length;
  }

  if (selected.companyProfile && bundle.data.companyProfile) {
    const { companyName, companyTagline, companyLogo } = bundle.data.companyProfile;
    if (companyName) {
      localStorage.setItem("company_name", companyName);
      localStorage.setItem("plant_company", companyName);
    }
    if (companyTagline) {
      localStorage.setItem("company_tagline", companyTagline);
    }
    if (companyLogo) {
      localStorage.setItem("company_logo", companyLogo);
    }
    window.dispatchEvent(new Event("company_settings_updated"));
    result.companyProfile = true;
  }

  return result;
}
