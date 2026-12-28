// Bridge sinkronisasi Hybrid Cloud Firestore + Wi-Fi LAN untuk:
// 1. Menu "Stok Material" Kepala Produksi
// 2. Aplikasi Android "Anggota Bongkar Semen" (Bongkar Kapal, Bongkar Truk, Langsir Buffer/Kapsul -> Silo BP)
// 3. Pembacaan saldo silo real-time HMI dari koleksi Cloud Firestore `plant_live_status`

import type {
  HmiLivePlantSiloSnapshot,
  MaterialStockTransaction,
  SiteMaterialStockState,
} from './siteMaterialStockStore';
import type {
  ProsesBongkarShipment,
  SemenTankUnloadRecord,
} from './logistikMaterialStore';

export interface MaterialSyncPushResult {
  ok: boolean;
  cloudOk: boolean;
  cloudSkipped: boolean;
  cloudError: string | null;
}

export interface MaterialSyncPullResult {
  ok: boolean;
  transactions: MaterialStockTransaction[];
  lanCount: number;
  cloudCount: number;
  cloudOk: boolean;
  cloudSkipped: boolean;
  cloudError: string | null;
}

export interface MaterialSyncHmiSilosResult {
  ok: boolean;
  snapshots: HmiLivePlantSiloSnapshot[];
  error: string | null;
}

export interface UnloadCommandPublishResult extends MaterialSyncPushResult {
  lanOk: boolean;
}

export interface TankSessionPullResult {
  ok: boolean;
  sessions: Record<string, unknown>[];
  lanCount: number;
  cloudCount: number;
  cloudOk: boolean;
  cloudSkipped: boolean;
  cloudError: string | null;
}

interface ElectronMaterialSyncBridge {
  materialSyncPublishState?: (state: SiteMaterialStockState) => Promise<MaterialSyncPushResult>;
  materialSyncPushTransaction?: (tx: MaterialStockTransaction) => Promise<MaterialSyncPushResult>;
  materialSyncPullTransactions?: (params: { branchSlug: string }) => Promise<MaterialSyncPullResult>;
  materialSyncFetchHmiSilos?: (params: { branchName: string }) => Promise<MaterialSyncHmiSilosResult>;
  onMaterialSyncTransactionReceived?: (
    cb: (tx: MaterialStockTransaction) => void
  ) => () => void;
  materialSyncPublishUnloadCommand?: (
    cmd: Record<string, unknown>
  ) => Promise<UnloadCommandPublishResult>;
  materialSyncPushTankSession?: (
    session: Record<string, unknown>
  ) => Promise<MaterialSyncPushResult>;
  materialSyncPullTankSessions?: (params: {
    branchSlug?: string;
    commandId?: string;
  }) => Promise<TankSessionPullResult>;
  onMaterialSyncTankSessionReceived?: (
    cb: (session: Record<string, unknown>) => void
  ) => () => void;
}

function getBridge(): ElectronMaterialSyncBridge | null {
  if (typeof window === 'undefined') return null;
  const api = (window as unknown as { electronAPI?: ElectronMaterialSyncBridge }).electronAPI;
  return api && typeof api.materialSyncPublishState === 'function' ? api : null;
}

export function isMaterialSyncElectronSupported(): boolean {
  return getBridge() !== null;
}

export async function publishSiteMaterialStateToCloudAndLan(
  state: SiteMaterialStockState
): Promise<MaterialSyncPushResult> {
  const bridge = getBridge();
  if (!bridge?.materialSyncPublishState) {
    return {
      ok: false,
      cloudOk: false,
      cloudSkipped: true,
      cloudError: null,
    };
  }
  try {
    return await bridge.materialSyncPublishState(state);
  } catch (err) {
    return {
      ok: false,
      cloudOk: false,
      cloudSkipped: false,
      cloudError: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function pushMaterialTransactionToCloud(
  tx: MaterialStockTransaction
): Promise<MaterialSyncPushResult> {
  const bridge = getBridge();
  if (!bridge?.materialSyncPushTransaction) {
    return {
      ok: false,
      cloudOk: false,
      cloudSkipped: true,
      cloudError: null,
    };
  }
  try {
    return await bridge.materialSyncPushTransaction(tx);
  } catch (err) {
    return {
      ok: false,
      cloudOk: false,
      cloudSkipped: false,
      cloudError: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function pullAndroidBongkarTransactions(
  branchSlug: string
): Promise<MaterialSyncPullResult> {
  const bridge = getBridge();
  if (!bridge?.materialSyncPullTransactions) {
    return {
      ok: false,
      transactions: [],
      lanCount: 0,
      cloudCount: 0,
      cloudOk: false,
      cloudSkipped: true,
      cloudError: null,
    };
  }
  try {
    return await bridge.materialSyncPullTransactions({ branchSlug });
  } catch (err) {
    return {
      ok: false,
      transactions: [],
      lanCount: 0,
      cloudCount: 0,
      cloudOk: false,
      cloudSkipped: false,
      cloudError: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function fetchHmiLiveSiloSnapshots(
  branchName: string
): Promise<MaterialSyncHmiSilosResult> {
  const bridge = getBridge();
  if (!bridge?.materialSyncFetchHmiSilos) {
    return { ok: false, snapshots: [], error: null };
  }
  try {
    return await bridge.materialSyncFetchHmiSilos({ branchName });
  } catch (err) {
    return {
      ok: false,
      snapshots: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function subscribeIncomingAndroidMaterialTransaction(
  cb: (tx: MaterialStockTransaction) => void
): () => void {
  const bridge = getBridge();
  if (!bridge?.onMaterialSyncTransactionReceived) return () => {};
  return bridge.onMaterialSyncTransactionReceived(cb);
}

export async function publishCementUnloadCommand(
  shipment: ProsesBongkarShipment,
  sentBy: string
): Promise<UnloadCommandPublishResult> {
  const bridge = getBridge();
  if (!bridge?.materialSyncPublishUnloadCommand) {
    return {
      ok: false,
      lanOk: false,
      cloudOk: false,
      cloudSkipped: true,
      cloudError: null,
    };
  }
  try {
    const tankInit = shipment.tankInitialKg || [0, 0, 0, 0, 0, 0];
    const loadedTankNumbers = tankInit
      .map((kg, idx) => ((Number(kg) || 0) > 0 ? idx + 1 : 0))
      .filter((n) => n >= 1 && n <= 6);
    return await bridge.materialSyncPublishUnloadCommand({
      id: shipment.id,
      branchSlug: shipment.branchSlug,
      branchName: shipment.branchName,
      material: 'SEMEN',
      namaKapalAtauAngkutan: shipment.namaKapalAtauAngkutan,
      namaSupplier: shipment.namaSupplier,
      nomorSpb: shipment.nomorSpb,
      namaKaptenAtauSopir: shipment.namaKaptenAtauSopir,
      date: shipment.date,
      totalVolumeKg: shipment.totalVolume,
      tankInitialKg: tankInit,
      loadedTankNumbers,
      activeTankCount: loadedTankNumbers.length > 0 ? loadedTankNumbers.length : 6,
      commandStatus: shipment.commandStatus || 'TERKIRIM',
      commandSentAt: shipment.commandSentAt || new Date().toISOString(),
      sentBy,
      keterangan: shipment.keterangan,
      tankSessions: shipment.tankSessions || [],
      updatedAtMillis: Date.now(),
    });
  } catch (err) {
    return {
      ok: false,
      lanOk: false,
      cloudOk: false,
      cloudSkipped: false,
      cloudError: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function pushCementTankSession(
  session: SemenTankUnloadRecord
): Promise<MaterialSyncPushResult> {
  const bridge = getBridge();
  if (!bridge?.materialSyncPushTankSession) {
    return {
      ok: false,
      cloudOk: false,
      cloudSkipped: true,
      cloudError: null,
    };
  }
  try {
    return await bridge.materialSyncPushTankSession({
      ...session,
      pauseLogsJson: JSON.stringify(session.pauseLogs || []),
      startedAtMillis: session.startedAtMillis || 0,
      finishedAtMillis: session.finishedAtMillis || 0,
      updatedAtMillis: session.updatedAtMillis || Date.now(),
    });
  } catch (err) {
    return {
      ok: false,
      cloudOk: false,
      cloudSkipped: false,
      cloudError: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function pullCementTankSessions(params?: {
  branchSlug?: string;
  commandId?: string;
}): Promise<TankSessionPullResult> {
  const bridge = getBridge();
  if (!bridge?.materialSyncPullTankSessions) {
    return {
      ok: false,
      sessions: [],
      lanCount: 0,
      cloudCount: 0,
      cloudOk: false,
      cloudSkipped: true,
      cloudError: null,
    };
  }
  try {
    return await bridge.materialSyncPullTankSessions(params || {});
  } catch (err) {
    return {
      ok: false,
      sessions: [],
      lanCount: 0,
      cloudCount: 0,
      cloudOk: false,
      cloudSkipped: false,
      cloudError: err instanceof Error ? err.message : String(err),
    };
  }
}

export function subscribeIncomingCementTankSession(
  cb: (raw: Record<string, unknown>) => void
): () => void {
  const bridge = getBridge();
  if (!bridge?.onMaterialSyncTankSessionReceived) return () => {};
  return bridge.onMaterialSyncTankSessionReceived(cb);
}
