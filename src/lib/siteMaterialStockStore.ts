// Master Data Store & Atomic Logistics Engine untuk Menu "Stok Material" Kepala Produksi
// Mengelola:
// 1. Agregat Bersama per 1 Lokasi (Pasir & Batu Split) untuk seluruh BP dalam lokasi tersebut
// 2. Stok Semen Silo per masing-masing BP (BP 1, BP 2, BP 3, ...)
// 3. Stok Semen Buffer Silo (hingga 12 silo, default 120 ton/silo)
// 4. Stok Semen Kapsul Duduk (hingga 30 kapsul, default 35 ton/kapsul)
// 5. Bongkar Semen dari Kapal (default 6 tangki @ 35 ton) & Truk Langsung
// 6. Transfer / Langsir Semen antar penyimpanan (mis. Buffer Silo / Kapsul Duduk -> Silo BP)
// 7. Idempotent ledger siap sinkron dua arah dengan Aplikasi Android "Anggota Bongkar Semen"

import type { BpEndpointConfig } from './ticketingStore';
import { buildBranchSlug, normalizeBranchDisplayName } from './qcAndroidSyncService';

export const MAX_BUFFER_SILOS = 12;
export const DEFAULT_BUFFER_SILO_CAPACITY_TON = 120;
export const MAX_KAPSUL_DUDUK = 30;
export const DEFAULT_KAPSUL_DUDUK_CAPACITY_TON = 35;
export const DEFAULT_BP_SILO_CAPACITY_TON = 120;
export const DEFAULT_VESSEL_TANK_COUNT = 6;
export const DEFAULT_VESSEL_TANK_TON = 35;

export type CementStorageKind = 'BP_SILO' | 'BUFFER_SILO' | 'KAPSUL_DUDUK';

export interface SharedAggregateStockItem {
  currentM3: number;
  capacityM3: number;
  minAlertM3: number;
  updatedAt: string;
  lastNote: string;
}

export interface SharedAggregatesState {
  pasir: SharedAggregateStockItem;
  batuSplit: SharedAggregateStockItem;
}

export interface CementStorageUnit {
  nodeId: string; // ID baku untuk sinkron Android: "BP1_SILO_3" | "BUFFER_SILO_4" | "KAPSUL_12"
  kind: CementStorageKind;
  label: string; // "BP 1 • Silo 3" | "Buffer Silo #4" | "Kapsul Duduk #12"
  shortLabel: string; // "Silo 3" | "BF-04" | "KP-12"
  indexNumber: number; // 1..N
  bpId?: string; // Khusus BP_SILO: "BP1"
  bpLabel?: string; // Khusus BP_SILO: "BP 1"
  capacityTon: number;
  currentTon: number;
  updatedAt: string;
  lastSource: string;
  hmiLiveTon?: number | null;
  hmiLiveUpdatedAt?: string | null;
}

export interface BpSiloGroup {
  bpId: string; // "BP1", "BP2", ...
  bpLabel: string; // "BP 1", "BP 2", ...
  siloCount: number; // 1..8
  silos: CementStorageUnit[];
}

export type VesselTankStatus = 'BELUM_BONGKAR' | 'PROSES' | 'SELESAI';

export interface CementVesselTank {
  tankNumber: number; // 1..N (default 1..6)
  plannedTon: number; // default 35
  unloadedTon: number;
  status: VesselTankStatus;
  targetNodeId: string | null;
  targetLabel: string | null;
  workerName: string;
  truckPlate: string;
  completedAt: string | null;
  transactionId: string | null;
  notes: string;
}

export interface CementVesselArrival {
  id: string;
  vesselName: string; // mis. "Kapal A" / "KM. Bintang Semen"
  voyageCode: string; // opsional nomor trip / DO kapal
  supplierName: string;
  arrivalDate: string; // YYYY-MM-DD
  status: 'AKTIF' | 'SELESAI';
  tanks: CementVesselTank[];
  createdAt: string;
  updatedAt: string;
  notes: string;
}

export type MaterialStockTxType =
  | 'BONGKAR_KAPAL'
  | 'BONGKAR_TRUK'
  | 'TRANSFER_SEMEN'
  | 'MASUK_AGREGAT'
  | 'PAKAI_AGREGAT'
  | 'KOREKSI_STOK';

export type MaterialStockTxChannel =
  | 'KEPALA_PRODUKSI_PC'
  | 'ANDROID_BONGKAR_SEMEN'
  | 'HMI_LIVE_SYNC';

export interface MaterialStockTransaction {
  id: string;
  branchSlug: string;
  branchName: string;
  type: MaterialStockTxType;
  material: 'SEMEN' | 'PASIR' | 'BATU_SPLIT';
  quantity: number; // Ton untuk SEMEN, m3 untuk PASIR / BATU_SPLIT
  unit: 'TON' | 'M3';
  sourceNodeId?: string | null;
  sourceLabel?: string | null;
  targetNodeId?: string | null;
  targetLabel?: string | null;
  vesselId?: string | null;
  vesselName?: string | null;
  tankNumber?: number | null;
  supplierName?: string;
  truckPlate?: string;
  workerName: string;
  sourceChannel: MaterialStockTxChannel;
  notes?: string;
  timestamp: string;
}

export interface SiteMaterialStockState {
  version: number;
  branchName: string;
  branchSlug: string;
  sharedAggregates: SharedAggregatesState;
  bpGroups: BpSiloGroup[];
  bufferSiloCount: number; // 0..12
  bufferSilos: CementStorageUnit[];
  kapsulDudukCount: number; // 0..30
  kapsulDudukList: CementStorageUnit[];
  vessels: CementVesselArrival[];
  transactions: MaterialStockTransaction[];
  updatedAt: string;
}

export interface HmiLivePlantSiloSnapshot {
  bpId?: string;
  bpLabel?: string;
  plantCode?: string;
  branchName?: string;
  silos: Array<{
    siloNumber: number;
    stockKg: number;
  }>;
  updatedAt?: string;
}

export const round2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

export function makeBpSiloNodeId(bpId: string, siloNumber: number): string {
  const cleanBp = String(bpId || 'BP1')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '');
  return `${cleanBp}_SILO_${Math.max(1, Math.floor(siloNumber))}`;
}

export function makeBufferSiloNodeId(indexNumber: number): string {
  return `BUFFER_SILO_${Math.max(1, Math.min(MAX_BUFFER_SILOS, Math.floor(indexNumber)))}`;
}

export function makeKapsulNodeId(indexNumber: number): string {
  return `KAPSUL_${Math.max(1, Math.min(MAX_KAPSUL_DUDUK, Math.floor(indexNumber)))}`;
}

export function createMaterialTxId(prefix = 'MTX'): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${prefix}-${Date.now()}-${rand}`;
}

function createBpSiloUnit(
  bpId: string,
  bpLabel: string,
  siloNumber: number,
  capacityTon = DEFAULT_BP_SILO_CAPACITY_TON,
  nowIso = new Date().toISOString()
): CementStorageUnit {
  return {
    nodeId: makeBpSiloNodeId(bpId, siloNumber),
    kind: 'BP_SILO',
    label: `${bpLabel} • Silo ${siloNumber}`,
    shortLabel: `Silo ${siloNumber}`,
    indexNumber: siloNumber,
    bpId,
    bpLabel,
    capacityTon,
    currentTon: 0,
    updatedAt: nowIso,
    lastSource: 'Inisialisasi',
    hmiLiveTon: null,
    hmiLiveUpdatedAt: null,
  };
}

function createBufferSiloUnit(
  indexNumber: number,
  capacityTon = DEFAULT_BUFFER_SILO_CAPACITY_TON,
  nowIso = new Date().toISOString()
): CementStorageUnit {
  const pad = String(indexNumber).padStart(2, '0');
  return {
    nodeId: makeBufferSiloNodeId(indexNumber),
    kind: 'BUFFER_SILO',
    label: `Buffer Silo #${indexNumber}`,
    shortLabel: `BF-${pad}`,
    indexNumber,
    capacityTon,
    currentTon: 0,
    updatedAt: nowIso,
    lastSource: 'Inisialisasi',
  };
}

function createKapsulUnit(
  indexNumber: number,
  capacityTon = DEFAULT_KAPSUL_DUDUK_CAPACITY_TON,
  nowIso = new Date().toISOString()
): CementStorageUnit {
  const pad = String(indexNumber).padStart(2, '0');
  return {
    nodeId: makeKapsulNodeId(indexNumber),
    kind: 'KAPSUL_DUDUK',
    label: `Kapsul Duduk #${indexNumber}`,
    shortLabel: `KP-${pad}`,
    indexNumber,
    capacityTon,
    currentTon: 0,
    updatedAt: nowIso,
    lastSource: 'Inisialisasi',
  };
}

export function createDefaultSiteMaterialStockState(params: {
  branchName: string;
  bpEndpoints?: BpEndpointConfig[];
  defaultBufferCount?: number;
  defaultKapsulCount?: number;
}): SiteMaterialStockState {
  const nowIso = new Date().toISOString();
  const normalizedBranch = normalizeBranchDisplayName(params.branchName) || 'BAUNG - OKI';
  const branchSlug = buildBranchSlug(normalizedBranch);

  const endpoints =
    params.bpEndpoints && params.bpEndpoints.length > 0
      ? params.bpEndpoints
      : [
          { id: 'BP1', label: 'Batching Plant 1', host: '', port: 3001, enabled: true },
          { id: 'BP2', label: 'Batching Plant 2', host: '', port: 3001, enabled: true },
          { id: 'BP3', label: 'Batching Plant 3', host: '', port: 3001, enabled: true },
        ];

  const bpGroups: BpSiloGroup[] = endpoints.map((ep) => {
    const bpId = String(ep.id || 'BP1').trim().toUpperCase();
    const bpLabel = String(ep.label || bpId).trim();
    const siloCount = 4;
    return {
      bpId,
      bpLabel,
      siloCount,
      silos: Array.from({ length: siloCount }, (_, idx) =>
        createBpSiloUnit(bpId, bpLabel, idx + 1, DEFAULT_BP_SILO_CAPACITY_TON, nowIso)
      ),
    };
  });

  const bufferSiloCount = Math.max(0, Math.min(MAX_BUFFER_SILOS, params.defaultBufferCount ?? 12));
  const kapsulDudukCount = Math.max(0, Math.min(MAX_KAPSUL_DUDUK, params.defaultKapsulCount ?? 30));

  return {
    version: 1,
    branchName: normalizedBranch,
    branchSlug,
    sharedAggregates: {
      pasir: {
        currentM3: 0,
        capacityM3: 2500,
        minAlertM3: 250,
        updatedAt: nowIso,
        lastNote: 'Stok bersama seluruh BP di lokasi ini',
      },
      batuSplit: {
        currentM3: 0,
        capacityM3: 2500,
        minAlertM3: 250,
        updatedAt: nowIso,
        lastNote: 'Stok bersama seluruh BP di lokasi ini',
      },
    },
    bpGroups,
    bufferSiloCount,
    bufferSilos: Array.from({ length: bufferSiloCount }, (_, idx) =>
      createBufferSiloUnit(idx + 1, DEFAULT_BUFFER_SILO_CAPACITY_TON, nowIso)
    ),
    kapsulDudukCount,
    kapsulDudukList: Array.from({ length: kapsulDudukCount }, (_, idx) =>
      createKapsulUnit(idx + 1, DEFAULT_KAPSUL_DUDUK_CAPACITY_TON, nowIso)
    ),
    vessels: [],
    transactions: [],
    updatedAt: nowIso,
  };
}

function storageKeyForBranch(branchName: string): string {
  const slug = buildBranchSlug(branchName || 'DEFAULT');
  return `frp_site_material_stock_v1__${slug}`;
}

export function loadSiteMaterialStockState(
  branchName: string,
  bpEndpoints?: BpEndpointConfig[]
): SiteMaterialStockState {
  const fallback = createDefaultSiteMaterialStockState({ branchName, bpEndpoints });
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(storageKeyForBranch(branchName));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return sanitizeSiteMaterialStockState(parsed, branchName, bpEndpoints);
  } catch {
    return fallback;
  }
}

export function saveSiteMaterialStockState(state: SiteMaterialStockState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKeyForBranch(state.branchName), JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

export function sanitizeSiteMaterialStockState(
  raw: unknown,
  branchName: string,
  bpEndpoints?: BpEndpointConfig[]
): SiteMaterialStockState {
  const base = createDefaultSiteMaterialStockState({ branchName, bpEndpoints });
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  const nowIso = new Date().toISOString();

  const rawAgg = (obj.sharedAggregates || {}) as Record<string, unknown>;
  const sanitizeAgg = (
    item: unknown,
    def: SharedAggregateStockItem
  ): SharedAggregateStockItem => {
    if (!item || typeof item !== 'object') return def;
    const rec = item as Record<string, unknown>;
    return {
      currentM3: Math.max(0, round2(Number(rec.currentM3) || 0)),
      capacityM3: Math.max(10, round2(Number(rec.capacityM3) || def.capacityM3)),
      minAlertM3: Math.max(0, round2(Number(rec.minAlertM3) || def.minAlertM3)),
      updatedAt: typeof rec.updatedAt === 'string' && rec.updatedAt ? rec.updatedAt : nowIso,
      lastNote: typeof rec.lastNote === 'string' ? rec.lastNote : def.lastNote,
    };
  };

  const sanitizeUnit = (u: unknown, fallbackUnit: CementStorageUnit): CementStorageUnit => {
    if (!u || typeof u !== 'object') return fallbackUnit;
    const rec = u as Record<string, unknown>;
    return {
      ...fallbackUnit,
      capacityTon: Math.max(1, round2(Number(rec.capacityTon) || fallbackUnit.capacityTon)),
      currentTon: Math.max(0, round2(Number(rec.currentTon) || 0)),
      updatedAt: typeof rec.updatedAt === 'string' && rec.updatedAt ? rec.updatedAt : nowIso,
      lastSource: typeof rec.lastSource === 'string' ? rec.lastSource : fallbackUnit.lastSource,
      hmiLiveTon:
        rec.hmiLiveTon === null || rec.hmiLiveTon === undefined
          ? null
          : Math.max(0, round2(Number(rec.hmiLiveTon) || 0)),
      hmiLiveUpdatedAt:
        typeof rec.hmiLiveUpdatedAt === 'string' ? rec.hmiLiveUpdatedAt : null,
    };
  };

  // BP groups
  let bpGroups: BpSiloGroup[] = base.bpGroups;
  if (Array.isArray(obj.bpGroups) && obj.bpGroups.length > 0) {
    bpGroups = obj.bpGroups
      .filter((g): g is Record<string, unknown> => Boolean(g && typeof g === 'object'))
      .map((g, gIdx) => {
        const bpId = String(g.bpId || `BP${gIdx + 1}`).trim().toUpperCase();
        const bpLabel = String(g.bpLabel || `BP ${gIdx + 1}`).trim();
        const rawSilos = Array.isArray(g.silos) ? g.silos : [];
        const siloCount = Math.max(1, Math.min(8, Number(g.siloCount) || rawSilos.length || 4));
        const silos = Array.from({ length: siloCount }, (_, idx) => {
          const def = createBpSiloUnit(bpId, bpLabel, idx + 1, DEFAULT_BP_SILO_CAPACITY_TON, nowIso);
          return sanitizeUnit(rawSilos[idx], def);
        });
        return { bpId, bpLabel, siloCount, silos };
      });
  }

  // Ensure all configured bpEndpoints exist
  if (bpEndpoints && bpEndpoints.length > 0) {
    const existingIds = new Set(bpGroups.map((g) => g.bpId.toUpperCase()));
    for (const ep of bpEndpoints) {
      const epId = String(ep.id || '').trim().toUpperCase();
      if (epId && !existingIds.has(epId)) {
        const epLabel = String(ep.label || epId).trim();
        bpGroups.push({
          bpId: epId,
          bpLabel: epLabel,
          siloCount: 4,
          silos: Array.from({ length: 4 }, (_, idx) =>
            createBpSiloUnit(epId, epLabel, idx + 1, DEFAULT_BP_SILO_CAPACITY_TON, nowIso)
          ),
        });
        existingIds.add(epId);
      }
    }
  }

  // Buffer silos (selalu tampilkan penuh 12 silo @ 120 Ton, pertahankan saldo existing jika ada)
  const rawBufferList = Array.isArray(obj.bufferSilos) ? obj.bufferSilos : [];
  const bufferSiloCount = MAX_BUFFER_SILOS;
  const bufferSilos = Array.from({ length: bufferSiloCount }, (_, idx) => {
    const def = createBufferSiloUnit(idx + 1, DEFAULT_BUFFER_SILO_CAPACITY_TON, nowIso);
    return sanitizeUnit(rawBufferList[idx], def);
  });

  // Kapsul duduk (selalu tampilkan penuh 30 tangki @ 35 Ton, pertahankan saldo existing jika ada)
  const rawKapsulList = Array.isArray(obj.kapsulDudukList) ? obj.kapsulDudukList : [];
  const kapsulDudukCount = MAX_KAPSUL_DUDUK;
  const kapsulDudukList = Array.from({ length: kapsulDudukCount }, (_, idx) => {
    const def = createKapsulUnit(idx + 1, DEFAULT_KAPSUL_DUDUK_CAPACITY_TON, nowIso);
    return sanitizeUnit(rawKapsulList[idx], def);
  });

  const vessels: CementVesselArrival[] = Array.isArray(obj.vessels)
    ? (obj.vessels as CementVesselArrival[]).filter((v) => v && typeof v.id === 'string')
    : [];

  const transactions: MaterialStockTransaction[] = Array.isArray(obj.transactions)
    ? (obj.transactions as MaterialStockTransaction[])
        .filter((t) => t && typeof t.id === 'string')
        .slice(0, 400)
    : [];

  return {
    version: 1,
    branchName: base.branchName,
    branchSlug: base.branchSlug,
    sharedAggregates: {
      pasir: sanitizeAgg(rawAgg.pasir, base.sharedAggregates.pasir),
      batuSplit: sanitizeAgg(rawAgg.batuSplit, base.sharedAggregates.batuSplit),
    },
    bpGroups,
    bufferSiloCount,
    bufferSilos,
    kapsulDudukCount,
    kapsulDudukList,
    vessels,
    transactions,
    updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt ? obj.updatedAt : nowIso,
  };
}

export function listAllCementNodes(state: SiteMaterialStockState): CementStorageUnit[] {
  const bpSilos = state.bpGroups.flatMap((g) => g.silos);
  return [...bpSilos, ...state.bufferSilos, ...state.kapsulDudukList];
}

export function findCementNodeById(
  state: SiteMaterialStockState,
  nodeId: string | null | undefined
): CementStorageUnit | null {
  if (!nodeId) return null;
  const target = String(nodeId).trim().toUpperCase();
  return listAllCementNodes(state).find((u) => u.nodeId.toUpperCase() === target) || null;
}

function updateCementNodeInState(
  state: SiteMaterialStockState,
  nodeId: string,
  updater: (unit: CementStorageUnit) => CementStorageUnit
): { nextState: SiteMaterialStockState; found: CementStorageUnit | null } {
  const target = String(nodeId || '').trim().toUpperCase();
  let found: CementStorageUnit | null = null;

  const bpGroups = state.bpGroups.map((group) => ({
    ...group,
    silos: group.silos.map((s) => {
      if (s.nodeId.toUpperCase() === target) {
        const updated = updater(s);
        found = updated;
        return updated;
      }
      return s;
    }),
  }));

  const bufferSilos = state.bufferSilos.map((s) => {
    if (s.nodeId.toUpperCase() === target) {
      const updated = updater(s);
      found = updated;
      return updated;
    }
    return s;
  });

  const kapsulDudukList = state.kapsulDudukList.map((k) => {
    if (k.nodeId.toUpperCase() === target) {
      const updated = updater(k);
      found = updated;
      return updated;
    }
    return k;
  });

  return {
    nextState: {
      ...state,
      bpGroups,
      bufferSilos,
      kapsulDudukList,
    },
    found,
  };
}

/**
 * Resize konfigurasi fasilitas lokasi (jumlah BP & silo, Buffer Silo 0..12, Kapsul Duduk 0..30)
 * sambil mempertahankan saldo tangki yang sudah ada.
 */
export function updateFacilityConfig(
  state: SiteMaterialStockState,
  config: {
    bpGroupsConfig?: Array<{
      bpId: string;
      bpLabel: string;
      siloCount: number;
      defaultCapacityTon?: number;
    }>;
    bufferSiloCount?: number;
    bufferSiloCapacityTon?: number;
    kapsulDudukCount?: number;
    kapsulDudukCapacityTon?: number;
    pasirCapacityM3?: number;
    pasirMinAlertM3?: number;
    batuCapacityM3?: number;
    batuMinAlertM3?: number;
  }
): SiteMaterialStockState {
  const nowIso = new Date().toISOString();
  let bpGroups = state.bpGroups;

  if (config.bpGroupsConfig && config.bpGroupsConfig.length > 0) {
    bpGroups = config.bpGroupsConfig.map((cfg) => {
      const bpId = String(cfg.bpId || 'BP1').trim().toUpperCase();
      const bpLabel = String(cfg.bpLabel || bpId).trim();
      const siloCount = Math.max(1, Math.min(8, Math.floor(cfg.siloCount || 4)));
      const cap = Math.max(10, round2(cfg.defaultCapacityTon || DEFAULT_BP_SILO_CAPACITY_TON));
      const existingGroup = state.bpGroups.find((g) => g.bpId.toUpperCase() === bpId);
      const silos = Array.from({ length: siloCount }, (_, idx) => {
        const existingSilo = existingGroup?.silos[idx];
        if (existingSilo) {
          return {
            ...existingSilo,
            bpId,
            bpLabel,
            nodeId: makeBpSiloNodeId(bpId, idx + 1),
            label: `${bpLabel} • Silo ${idx + 1}`,
            capacityTon: cap,
          };
        }
        return createBpSiloUnit(bpId, bpLabel, idx + 1, cap, nowIso);
      });
      return { bpId, bpLabel, siloCount, silos };
    });
  }

  const nextBufCount =
    config.bufferSiloCount !== undefined
      ? Math.max(0, Math.min(MAX_BUFFER_SILOS, Math.floor(config.bufferSiloCount)))
      : state.bufferSiloCount;
  const bufCap = Math.max(
    10,
    round2(config.bufferSiloCapacityTon || state.bufferSilos[0]?.capacityTon || DEFAULT_BUFFER_SILO_CAPACITY_TON)
  );
  const bufferSilos = Array.from({ length: nextBufCount }, (_, idx) => {
    const existing = state.bufferSilos[idx];
    if (existing) {
      return { ...existing, capacityTon: bufCap };
    }
    return createBufferSiloUnit(idx + 1, bufCap, nowIso);
  });

  const nextKapCount =
    config.kapsulDudukCount !== undefined
      ? Math.max(0, Math.min(MAX_KAPSUL_DUDUK, Math.floor(config.kapsulDudukCount)))
      : state.kapsulDudukCount;
  const kapCap = Math.max(
    5,
    round2(config.kapsulDudukCapacityTon || state.kapsulDudukList[0]?.capacityTon || DEFAULT_KAPSUL_DUDUK_CAPACITY_TON)
  );
  const kapsulDudukList = Array.from({ length: nextKapCount }, (_, idx) => {
    const existing = state.kapsulDudukList[idx];
    if (existing) {
      return { ...existing, capacityTon: kapCap };
    }
    return createKapsulUnit(idx + 1, kapCap, nowIso);
  });

  return {
    ...state,
    sharedAggregates: {
      pasir: {
        ...state.sharedAggregates.pasir,
        capacityM3:
          config.pasirCapacityM3 !== undefined
            ? Math.max(10, round2(config.pasirCapacityM3))
            : state.sharedAggregates.pasir.capacityM3,
        minAlertM3:
          config.pasirMinAlertM3 !== undefined
            ? Math.max(0, round2(config.pasirMinAlertM3))
            : state.sharedAggregates.pasir.minAlertM3,
      },
      batuSplit: {
        ...state.sharedAggregates.batuSplit,
        capacityM3:
          config.batuCapacityM3 !== undefined
            ? Math.max(10, round2(config.batuCapacityM3))
            : state.sharedAggregates.batuSplit.capacityM3,
        minAlertM3:
          config.batuMinAlertM3 !== undefined
            ? Math.max(0, round2(config.batuMinAlertM3))
            : state.sharedAggregates.batuSplit.minAlertM3,
      },
    },
    bpGroups,
    bufferSiloCount: nextBufCount,
    bufferSilos,
    kapsulDudukCount: nextKapCount,
    kapsulDudukList,
    updatedAt: nowIso,
  };
}

export function createVesselArrival(
  state: SiteMaterialStockState,
  params: {
    vesselName: string;
    voyageCode?: string;
    supplierName?: string;
    arrivalDate: string;
    tankCount?: number;
    defaultTankTon?: number;
    notes?: string;
  }
): { nextState: SiteMaterialStockState; vessel: CementVesselArrival } {
  const nowIso = new Date().toISOString();
  const count = Math.max(1, Math.min(12, Math.floor(params.tankCount ?? DEFAULT_VESSEL_TANK_COUNT)));
  const ton = Math.max(1, round2(params.defaultTankTon ?? DEFAULT_VESSEL_TANK_TON));

  const vessel: CementVesselArrival = {
    id: `VSL-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    vesselName: params.vesselName.trim() || 'Kapal Semen',
    voyageCode: (params.voyageCode || '').trim(),
    supplierName: (params.supplierName || 'Supplier Semen Curah').trim(),
    arrivalDate: params.arrivalDate || nowIso.slice(0, 10),
    status: 'AKTIF',
    tanks: Array.from({ length: count }, (_, idx) => ({
      tankNumber: idx + 1,
      plannedTon: ton,
      unloadedTon: 0,
      status: 'BELUM_BONGKAR',
      targetNodeId: null,
      targetLabel: null,
      workerName: '',
      truckPlate: '',
      completedAt: null,
      transactionId: null,
      notes: '',
    })),
    createdAt: nowIso,
    updatedAt: nowIso,
    notes: (params.notes || '').trim(),
  };

  return {
    vessel,
    nextState: {
      ...state,
      vessels: [vessel, ...state.vessels].slice(0, 60),
      updatedAt: nowIso,
    },
  };
}

/**
 * Terapkan satu transaksi (baik dari PC Kepala Produksi maupun masuk dari Android "Anggota Bongkar Semen")
 * secara atomik & idempoten (jika ID transaksi sudah ada di ledger, diabaikan tanpa double-count).
 */
export function applyMaterialStockTransaction(
  state: SiteMaterialStockState,
  txInput: Omit<MaterialStockTransaction, 'id' | 'branchSlug' | 'branchName' | 'timestamp'> & {
    id?: string;
    timestamp?: string;
  }
): {
  ok: boolean;
  duplicate?: boolean;
  error?: string;
  nextState: SiteMaterialStockState;
  transaction?: MaterialStockTransaction;
} {
  const nowIso = txInput.timestamp || new Date().toISOString();
  const txId = (txInput.id || createMaterialTxId(txInput.type.slice(0, 4))).trim();

  if (state.transactions.some((t) => t.id === txId)) {
    return { ok: true, duplicate: true, nextState: state };
  }

  const qty = round2(txInput.quantity);
  if (txInput.type !== 'KOREKSI_STOK' && !(qty > 0)) {
    return { ok: false, error: 'Jumlah tonase / volume harus lebih dari 0.', nextState: state };
  }

  let nextState = state;
  let resolvedSourceLabel = txInput.sourceLabel || null;
  let resolvedTargetLabel = txInput.targetLabel || null;

  if (txInput.type === 'BONGKAR_KAPAL' || txInput.type === 'BONGKAR_TRUK') {
    if (!txInput.targetNodeId) {
      return { ok: false, error: 'Tujuan penyimpanan semen wajib dipilih.', nextState: state };
    }
    const targetRes = updateCementNodeInState(nextState, txInput.targetNodeId, (u) => ({
      ...u,
      currentTon: round2(u.currentTon + qty),
      updatedAt: nowIso,
      lastSource:
        txInput.type === 'BONGKAR_KAPAL'
          ? `Bongkar ${txInput.vesselName || 'Kapal'} T${txInput.tankNumber || '-'} (+${qty} T)`
          : `Bongkar Truk ${txInput.truckPlate || ''} (+${qty} T)`.trim(),
    }));
    if (!targetRes.found) {
      return {
        ok: false,
        error: `Tangki tujuan (${txInput.targetNodeId}) tidak ditemukan di lokasi ${state.branchName}.`,
        nextState: state,
      };
    }
    nextState = targetRes.nextState;
    resolvedTargetLabel = targetRes.found.label;

    // Jika bongkar kapal, perbarui status tangki kapal tersebut secara otomatis
    if (txInput.type === 'BONGKAR_KAPAL' && (txInput.vesselId || txInput.vesselName) && txInput.tankNumber) {
      const updatedVessels = nextState.vessels.map((v) => {
        const matchById = txInput.vesselId && v.id === txInput.vesselId;
        const matchByName =
          !txInput.vesselId &&
          txInput.vesselName &&
          v.vesselName.trim().toLowerCase() === txInput.vesselName.trim().toLowerCase() &&
          v.status === 'AKTIF';
        if (!matchById && !matchByName) return v;

        const nextTanks = v.tanks.map((tank) => {
          if (tank.tankNumber !== txInput.tankNumber) return tank;
          return {
            ...tank,
            unloadedTon: round2(tank.unloadedTon + qty),
            status: 'SELESAI' as VesselTankStatus,
            targetNodeId: txInput.targetNodeId || null,
            targetLabel: resolvedTargetLabel,
            workerName: txInput.workerName || tank.workerName,
            truckPlate: txInput.truckPlate || tank.truckPlate,
            completedAt: nowIso,
            transactionId: txId,
            notes: txInput.notes || tank.notes,
          };
        });
        const allDone = nextTanks.every((t) => t.status === 'SELESAI');
        return {
          ...v,
          tanks: nextTanks,
          status: allDone ? ('SELESAI' as const) : ('AKTIF' as const),
          updatedAt: nowIso,
        };
      });
      nextState = { ...nextState, vessels: updatedVessels };
    }
  } else if (txInput.type === 'TRANSFER_SEMEN') {
    if (!txInput.sourceNodeId || !txInput.targetNodeId) {
      return { ok: false, error: 'Asal dan tujuan transfer semen wajib dipilih.', nextState: state };
    }
    if (txInput.sourceNodeId.toUpperCase() === txInput.targetNodeId.toUpperCase()) {
      return { ok: false, error: 'Asal dan tujuan transfer tidak boleh sama.', nextState: state };
    }
    const sourceNode = findCementNodeById(nextState, txInput.sourceNodeId);
    const targetNode = findCementNodeById(nextState, txInput.targetNodeId);
    if (!sourceNode) {
      return { ok: false, error: `Penyimpanan asal (${txInput.sourceNodeId}) tidak ditemukan.`, nextState: state };
    }
    if (!targetNode) {
      return { ok: false, error: `Penyimpanan tujuan (${txInput.targetNodeId}) tidak ditemukan.`, nextState: state };
    }
    if (txInput.sourceChannel === 'KEPALA_PRODUKSI_PC' && sourceNode.currentTon + 0.001 < qty) {
      return {
        ok: false,
        error: `Stok ${sourceNode.label} (${sourceNode.currentTon.toFixed(1)} T) tidak cukup untuk transfer ${qty} T.`,
        nextState: state,
      };
    }

    const srcRes = updateCementNodeInState(nextState, txInput.sourceNodeId, (u) => ({
      ...u,
      currentTon: Math.max(0, round2(u.currentTon - qty)),
      updatedAt: nowIso,
      lastSource: `Langsir ke ${targetNode.label} (-${qty} T)`,
    }));
    nextState = srcRes.nextState;
    resolvedSourceLabel = sourceNode.label;

    const dstRes = updateCementNodeInState(nextState, txInput.targetNodeId, (u) => ({
      ...u,
      currentTon: round2(u.currentTon + qty),
      updatedAt: nowIso,
      lastSource: `Langsir dari ${sourceNode.label} (+${qty} T)`,
    }));
    nextState = dstRes.nextState;
    resolvedTargetLabel = targetNode.label;
  } else if (txInput.type === 'MASUK_AGREGAT' || txInput.type === 'PAKAI_AGREGAT') {
    const key = txInput.material === 'BATU_SPLIT' ? 'batuSplit' : 'pasir';
    const label = txInput.material === 'BATU_SPLIT' ? 'Batu Split (Bersama)' : 'Pasir (Bersama)';
    const delta = txInput.type === 'MASUK_AGREGAT' ? qty : -qty;
    const prevAgg = nextState.sharedAggregates[key];
    nextState = {
      ...nextState,
      sharedAggregates: {
        ...nextState.sharedAggregates,
        [key]: {
          ...prevAgg,
          currentM3: Math.max(0, round2(prevAgg.currentM3 + delta)),
          updatedAt: nowIso,
          lastNote:
            txInput.notes?.trim() ||
            (txInput.type === 'MASUK_AGREGAT'
              ? `Masuk +${qty} m³ (${txInput.supplierName || txInput.workerName})`
              : `Pemakaian -${qty} m³`),
        },
      },
    };
    resolvedTargetLabel = label;
  } else if (txInput.type === 'KOREKSI_STOK') {
    const newVal = Math.max(0, round2(qty));
    if (txInput.material === 'PASIR' || txInput.material === 'BATU_SPLIT') {
      const key = txInput.material === 'BATU_SPLIT' ? 'batuSplit' : 'pasir';
      const label = txInput.material === 'BATU_SPLIT' ? 'Batu Split (Bersama)' : 'Pasir (Bersama)';
      nextState = {
        ...nextState,
        sharedAggregates: {
          ...nextState.sharedAggregates,
          [key]: {
            ...nextState.sharedAggregates[key],
            currentM3: newVal,
            updatedAt: nowIso,
            lastNote: txInput.notes?.trim() || `Koreksi Opname (${txInput.workerName})`,
          },
        },
      };
      resolvedTargetLabel = label;
    } else if (txInput.targetNodeId) {
      const res = updateCementNodeInState(nextState, txInput.targetNodeId, (u) => ({
        ...u,
        currentTon: newVal,
        updatedAt: nowIso,
        lastSource: txInput.notes?.trim() || `Koreksi Opname (${txInput.workerName})`,
      }));
      if (!res.found) {
        return { ok: false, error: 'Tangki koreksi tidak ditemukan.', nextState: state };
      }
      nextState = res.nextState;
      resolvedTargetLabel = res.found.label;
    }
  }

  const transaction: MaterialStockTransaction = {
    id: txId,
    branchSlug: state.branchSlug,
    branchName: state.branchName,
    type: txInput.type,
    material: txInput.material,
    quantity: qty,
    unit: txInput.material === 'SEMEN' ? 'TON' : 'M3',
    sourceNodeId: txInput.sourceNodeId || null,
    sourceLabel: resolvedSourceLabel,
    targetNodeId: txInput.targetNodeId || null,
    targetLabel: resolvedTargetLabel,
    vesselId: txInput.vesselId || null,
    vesselName: txInput.vesselName || null,
    tankNumber: txInput.tankNumber ?? null,
    supplierName: txInput.supplierName || '',
    truckPlate: txInput.truckPlate || '',
    workerName: txInput.workerName?.trim() || 'Petugas',
    sourceChannel: txInput.sourceChannel,
    notes: txInput.notes?.trim() || '',
    timestamp: nowIso,
  };

  return {
    ok: true,
    transaction,
    nextState: {
      ...nextState,
      transactions: [transaction, ...nextState.transactions].slice(0, 400),
      updatedAt: nowIso,
    },
  };
}

/**
 * Terapkan data silo real-time dari HMI (via Firestore plant_live_status) ke silo BP terkait.
 * Dapat memilih mode: hanya menampilkan referensi HMI Live (`overwriteCurrent = false`),
 * atau menyamakan saldo BP silo langsung dengan sensor/HMI (`overwriteCurrent = true`).
 */
export function mergeHmiLiveSiloSnapshots(
  state: SiteMaterialStockState,
  snapshots: HmiLivePlantSiloSnapshot[],
  overwriteCurrent = false
): { nextState: SiteMaterialStockState; matchedCount: number } {
  if (!snapshots || snapshots.length === 0) return { nextState: state, matchedCount: 0 };
  const nowIso = new Date().toISOString();
  let matchedCount = 0;

  const extractBpNum = (s: string | undefined): number | null => {
    const m = String(s || '').match(/(\d+)/);
    return m ? parseInt(m[1], 10) : null;
  };

  const bpGroups = state.bpGroups.map((group) => {
    const groupNum = extractBpNum(group.bpId) ?? extractBpNum(group.bpLabel);
    const snap = snapshots.find((sn) => {
      const snNum = extractBpNum(sn.bpId) ?? extractBpNum(sn.bpLabel) ?? extractBpNum(sn.plantCode);
      return groupNum !== null && snNum !== null && groupNum === snNum;
    });
    if (!snap || !Array.isArray(snap.silos)) return group;

    const silos = group.silos.map((silo) => {
      const liveItem = snap.silos.find((ls) => ls.siloNumber === silo.indexNumber);
      if (!liveItem) return silo;
      const liveTon = Math.max(0, round2((Number(liveItem.stockKg) || 0) / 1000));
      matchedCount += 1;
      return {
        ...silo,
        hmiLiveTon: liveTon,
        hmiLiveUpdatedAt: snap.updatedAt || nowIso,
        ...(overwriteCurrent
          ? {
              currentTon: liveTon,
              updatedAt: nowIso,
              lastSource: `Sinkron Silo HMI Live (${liveTon.toFixed(1)} T)`,
            }
          : {}),
      };
    });

    return { ...group, silos };
  });

  return {
    matchedCount,
    nextState: {
      ...state,
      bpGroups,
      updatedAt: matchedCount > 0 && overwriteCurrent ? nowIso : state.updatedAt,
    },
  };
}

export interface SiteMaterialSummaryMetrics {
  bpTotalTon: number;
  bpTotalCapacityTon: number;
  bufferTotalTon: number;
  bufferTotalCapacityTon: number;
  kapsulTotalTon: number;
  kapsulTotalCapacityTon: number;
  grandTotalCementTon: number;
  grandTotalCementCapacityTon: number;
  activeVesselsCount: number;
  pendingVesselTanksCount: number;
  lowBpSilosCount: number;
}

export function computeSiteMaterialSummary(
  state: SiteMaterialStockState
): SiteMaterialSummaryMetrics {
  const bpSilos = state.bpGroups.flatMap((g) => g.silos);
  const bpTotalTon = round2(bpSilos.reduce((s, u) => s + u.currentTon, 0));
  const bpTotalCapacityTon = round2(bpSilos.reduce((s, u) => s + u.capacityTon, 0));
  const lowBpSilosCount = bpSilos.filter(
    (u) => u.capacityTon > 0 && u.currentTon / u.capacityTon < 0.2
  ).length;

  const bufferTotalTon = round2(state.bufferSilos.reduce((s, u) => s + u.currentTon, 0));
  const bufferTotalCapacityTon = round2(state.bufferSilos.reduce((s, u) => s + u.capacityTon, 0));

  const kapsulTotalTon = round2(state.kapsulDudukList.reduce((s, u) => s + u.currentTon, 0));
  const kapsulTotalCapacityTon = round2(
    state.kapsulDudukList.reduce((s, u) => s + u.capacityTon, 0)
  );

  const activeVessels = state.vessels.filter((v) => v.status === 'AKTIF');
  const pendingVesselTanksCount = activeVessels.reduce(
    (sum, v) => sum + v.tanks.filter((t) => t.status !== 'SELESAI').length,
    0
  );

  return {
    bpTotalTon,
    bpTotalCapacityTon,
    bufferTotalTon,
    bufferTotalCapacityTon,
    kapsulTotalTon,
    kapsulTotalCapacityTon,
    grandTotalCementTon: round2(bpTotalTon + bufferTotalTon + kapsulTotalTon),
    grandTotalCementCapacityTon: round2(
      bpTotalCapacityTon + bufferTotalCapacityTon + kapsulTotalCapacityTon
    ),
    activeVesselsCount: activeVessels.length,
    pendingVesselTanksCount,
    lowBpSilosCount,
  };
}
