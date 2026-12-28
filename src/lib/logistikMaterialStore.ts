// Data store lokal untuk modul "Logistik Material & BBM" pada FRP Admin Ticketing
// Alur lengkap:
// 1. Rencana Pemasukan Material (status: Sedang Muat / Dalam Perjalanan)
// 2. Proses Bongkar (rit per rit Dump Truck m³, & detail Semen dari Tangki 1-6 ke BP/Silo, Buffer Silo, atau Kapsul Duduk — satuan kg)
// 3. Pemasukan Hari Ini (satuan otomatis: Pasir/Batu -> m³, Semen -> kg, Obat Beton -> liter)

export type LogistikMaterialType = 'PASIR' | 'BATU' | 'SEMEN' | 'OBAT_BETON';
export type LogistikMaterialUnit = 'm³' | 'kg' | 'liter';
export type RencanaMaterialStatus = 'SEDANG_MUAT' | 'DALAM_PERJALANAN';
export type SemenBongkarTargetType = 'BP' | 'BUFFER_SILO' | 'KAPSUL_DUDUK';
export type ProsesBongkarStatus = 'BERLANGSUNG' | 'SELESAI';
export type SemenTankUnloadStatus = 'MENUNGGU' | 'BERJALAN' | 'JEDA' | 'SELESAI';
export type SemenCommandStatus = 'DRAFT' | 'TERKIRIM' | 'DIPROSES' | 'SELESAI';

export interface SemenUnloadPauseLog {
  id: string;
  pausedAtMillis: number;
  resumedAtMillis: number | null; // null saat masih dalam status JEDA
  reason: string; // wajib diisi saat Pause
}

export interface SemenTankUnloadRecord {
  id: string; // `${commandId}__T${tankNumber}`
  commandId: string;
  branchSlug?: string;
  branchName?: string;
  tankNumber: number; // 1..6 (strict: 1 tangki = 1 tujuan bongkar)
  status: SemenTankUnloadStatus;
  volumeKg: number;
  targetType?: SemenBongkarTargetType;
  targetBp?: string; // contoh: "BP#1"
  targetNomor?: string; // nomor Silo BP / Buffer Silo / Kapsul Duduk
  workerName: string;
  workerDevice?: string;
  startedAtMillis: number | null;
  finishedAtMillis: number | null;
  pauseLogs: SemenUnloadPauseLog[];
  totalPauseMillis: number;
  grossDurationMillis: number;
  effectiveDurationMillis: number;
  notes: string;
  updatedAtMillis: number;
}

export interface RencanaPemasukanMaterial {
  id: string;
  date: string; // YYYY-MM-DD
  material: LogistikMaterialType;
  namaAngkutan: string;
  namaSopir: string;
  namaSupplier: string;
  volumeEstimasi: number;
  satuan: LogistikMaterialUnit;
  status: RencanaMaterialStatus;
  estimasiSampai: string; // dd/mm/yyyy atau teks waktu estimasi opsional
  keterangan: string;
  createdAt: string;
  createdBy: string;
}

export interface PemasukanMaterialHariIni {
  id: string;
  date: string; // YYYY-MM-DD
  material: LogistikMaterialType;
  namaSupplier: string;
  nomorSpb: string;
  namaKendaraan: string;
  namaSopir: string;
  volume: number;
  satuan: LogistikMaterialUnit;
  keterangan: string;
  tankBreakdownKg?: number[]; // Khusus Semen (tongkang/kapal 6 tangki dalam satuan kg)
  createdAt: string;
  createdBy: string;
  sourceRencanaId?: string;
  sourceBongkarId?: string;
}

export interface ProsesBongkarRit {
  id: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  volume: number; // m³ (pasir/batu), kg (semen), liter (obat beton)
  namaKendaraan: string; // No. Dump Truck / alat bongkar
  namaSopir: string; // Nama sopir dump truck / operator bongkar
  keterangan: string;
  // Khusus Semen (detail bongkar dari tangki kapal ke tujuan spesifik)
  dariTangki?: number; // 1..6
  targetType?: SemenBongkarTargetType;
  targetBp?: string; // misal "BP#1", "BP#2", "BP#3"
  targetNomor?: string; // nomor Silo / Buffer Silo / Kapsul Duduk
  createdAt: string;
  createdBy: string;
}

export interface ProsesBongkarShipment {
  id: string;
  date: string; // YYYY-MM-DD tanggal mulai bongkar
  material: LogistikMaterialType;
  satuan: LogistikMaterialUnit;
  namaKapalAtauAngkutan: string;
  namaSupplier: string;
  nomorSpb: string;
  namaKaptenAtauSopir: string;
  totalVolume: number; // m³ / kg / liter
  tankInitialKg?: number[]; // Khusus Semen: 6 tangki awal (kg)
  status: ProsesBongkarStatus;
  keterangan: string;
  rits: ProsesBongkarRit[];
  createdAt: string;
  createdBy: string;
  sourceRencanaId?: string;
  sentToPemasukanId?: string;
  // Khusus Semen: perintah bongkar & sinkronisasi ke Aplikasi Android "Petugas Bongkar Semen"
  commandStatus?: SemenCommandStatus;
  commandSentAt?: string; // ISO string saat perintah dikirim
  commandSentBy?: string;
  branchSlug?: string;
  branchName?: string;
  tankSessions?: SemenTankUnloadRecord[]; // 6 slot (Tangki 1..6), 1 tangki = 1 tujuan
}

export const LOGISTIK_MATERIAL_OPTIONS: Array<{
  value: LogistikMaterialType;
  label: string;
  unit: LogistikMaterialUnit;
}> = [
  { value: 'PASIR', label: 'Pasir', unit: 'm³' },
  { value: 'BATU', label: 'Batu', unit: 'm³' },
  { value: 'SEMEN', label: 'Semen', unit: 'kg' },
  { value: 'OBAT_BETON', label: 'Obat Beton', unit: 'liter' },
];

export const RENCANA_STATUS_OPTIONS: Array<{
  value: RencanaMaterialStatus;
  label: string;
}> = [
  { value: 'SEDANG_MUAT', label: 'Sedang Muat' },
  { value: 'DALAM_PERJALANAN', label: 'Dalam Perjalanan' },
];

export const SEMEN_TARGET_TYPE_OPTIONS: Array<{
  value: SemenBongkarTargetType;
  label: string;
}> = [
  { value: 'BP', label: 'Batching Plant (BP) / Silo' },
  { value: 'BUFFER_SILO', label: 'Buffer Silo' },
  { value: 'KAPSUL_DUDUK', label: 'Kapsul Duduk' },
];

const STORAGE_KEY_RENCANA = 'lisa_logistik_rencana_pemasukan_v1';
const STORAGE_KEY_PEMASUKAN = 'lisa_logistik_pemasukan_harian_v1';
const STORAGE_KEY_BONGKAR = 'lisa_logistik_proses_bongkar_v1';

export function getLogistikMaterialLabel(material: LogistikMaterialType): string {
  const found = LOGISTIK_MATERIAL_OPTIONS.find((opt) => opt.value === material);
  return found ? found.label : material;
}

export function getLogistikMaterialUnit(material: LogistikMaterialType): LogistikMaterialUnit {
  if (material === 'SEMEN') return 'kg';
  if (material === 'OBAT_BETON') return 'liter';
  return 'm³';
}

export function getRencanaStatusLabel(status: RencanaMaterialStatus): string {
  return status === 'DALAM_PERJALANAN' ? 'Dalam Perjalanan' : 'Sedang Muat';
}

export function formatSemenTargetLabel(rit: Pick<ProsesBongkarRit, 'targetType' | 'targetBp' | 'targetNomor'>): string {
  if (!rit.targetType) return '-';
  if (rit.targetType === 'BP') {
    const bp = (rit.targetBp || '').trim() || 'BP';
    const silo = (rit.targetNomor || '').trim();
    return silo ? `${bp} — Silo ${silo}` : bp;
  }
  if (rit.targetType === 'BUFFER_SILO') {
    const no = (rit.targetNomor || '').trim();
    return no ? `Buffer Silo ${no}` : 'Buffer Silo';
  }
  const no = (rit.targetNomor || '').trim();
  return no ? `Kapsul Duduk ${no}` : 'Kapsul Duduk';
}

export function getTodayLocalIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentLocalTimeHHmm(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export function formatIsoDateId(iso: string): string {
  const val = String(iso || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
    const [y, m, d] = val.split('-');
    return `${d}/${m}/${y}`;
  }
  return val || '-';
}

export function formatEstimasiSampai(raw: string): string {
  const val = String(raw || '').trim();
  if (!val) return '-';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(val)) {
    const [datePart, timePart] = val.split('T');
    const [y, m, d] = datePart.split('-');
    const hhmm = timePart.slice(0, 5);
    return hhmm ? `${d}/${m}/${y} ${hhmm}` : `${d}/${m}/${y}`;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
    const [y, m, d] = val.split('-');
    return `${d}/${m}/${y}`;
  }
  return val;
}

export function formatLogistikNumber(val: number): string {
  const safe = Number.isFinite(val) ? val : 0;
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function generateLogistikId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

export function getTankStatusLabel(status: SemenTankUnloadStatus): string {
  if (status === 'BERJALAN') return 'Sedang Bongkar';
  if (status === 'JEDA') return 'Jeda / Kendala';
  if (status === 'SELESAI') return 'Selesai';
  return 'Menunggu';
}

export function getCommandStatusLabel(status?: SemenCommandStatus): string {
  if (status === 'TERKIRIM') return 'Terkirim ke Petugas';
  if (status === 'DIPROSES') return 'Sedang Dikerjakan';
  if (status === 'SELESAI') return 'Selesai';
  return 'Belum Dikirim';
}

export function createDefaultTankSessions(
  commandId: string,
  tankInitialKg?: number[]
): SemenTankUnloadRecord[] {
  return [1, 2, 3, 4, 5, 6].map((tankNumber) => ({
    id: `${commandId}__T${tankNumber}`,
    commandId,
    tankNumber,
    status: 'MENUNGGU',
    volumeKg: Math.max(0, Number(tankInitialKg?.[tankNumber - 1]) || 0),
    workerName: '',
    startedAtMillis: null,
    finishedAtMillis: null,
    pauseLogs: [],
    totalPauseMillis: 0,
    grossDurationMillis: 0,
    effectiveDurationMillis: 0,
    notes: '',
    updatedAtMillis: 0,
  }));
}

export function ensureSixTankSessions(shipment: ProsesBongkarShipment): SemenTankUnloadRecord[] {
  const defaults = createDefaultTankSessions(shipment.id, shipment.tankInitialKg);
  if (!Array.isArray(shipment.tankSessions) || shipment.tankSessions.length === 0) {
    return defaults;
  }
  const byTank = new Map<number, SemenTankUnloadRecord>();
  for (const s of shipment.tankSessions) {
    if (s && s.tankNumber >= 1 && s.tankNumber <= 6) {
      byTank.set(s.tankNumber, s);
    }
  }
  return defaults.map((def) => {
    const existing = byTank.get(def.tankNumber);
    if (!existing) return def;
    return {
      ...def,
      ...existing,
      id: existing.id || def.id,
      commandId: shipment.id,
      pauseLogs: Array.isArray(existing.pauseLogs) ? existing.pauseLogs : [],
    };
  });
}

/**
 * Mengembalikan hanya tangki yang memiliki muatan (> 0 kg) atau sudah pernah diproses.
 * Jika keenam tangki sama-sama 0 kg dan MENUNGGU (belum diisi rincian awal), kembalikan semua 6 tangki.
 */
export function getLoadedTankSessions(
  sessions: SemenTankUnloadRecord[]
): SemenTankUnloadRecord[] {
  const loaded = sessions.filter((s) => (Number(s.volumeKg) || 0) > 0 || s.status !== 'MENUNGGU');
  return loaded.length > 0 ? loaded : sessions;
}

export function computeTankTiming(
  session: SemenTankUnloadRecord,
  nowMs: number = Date.now()
): {
  totalPauseMillis: number;
  grossDurationMillis: number;
  effectiveDurationMillis: number;
  isCurrentlyPaused: boolean;
  activePauseReason: string;
} {
  const start = session.startedAtMillis && session.startedAtMillis > 0 ? session.startedAtMillis : null;
  if (!start) {
    return {
      totalPauseMillis: 0,
      grossDurationMillis: 0,
      effectiveDurationMillis: 0,
      isCurrentlyPaused: false,
      activePauseReason: '',
    };
  }
  const end =
    session.status === 'SELESAI' && session.finishedAtMillis && session.finishedAtMillis >= start
      ? session.finishedAtMillis
      : Math.max(start, nowMs);

  let totalPause = 0;
  let isCurrentlyPaused = false;
  let activePauseReason = '';
  for (const log of session.pauseLogs || []) {
    const pStart = Number(log.pausedAtMillis) || 0;
    if (pStart <= 0) continue;
    if (log.resumedAtMillis && log.resumedAtMillis >= pStart) {
      totalPause += log.resumedAtMillis - pStart;
    } else if (session.status === 'JEDA') {
      totalPause += Math.max(0, end - pStart);
      isCurrentlyPaused = true;
      activePauseReason = log.reason || '';
    } else {
      totalPause += Math.max(0, end - pStart);
    }
  }

  const gross = Math.max(0, end - start);
  const clampedPause = Math.min(gross, totalPause);
  const effective = Math.max(0, gross - clampedPause);
  return {
    totalPauseMillis: clampedPause,
    grossDurationMillis: gross,
    effectiveDurationMillis: effective,
    isCurrentlyPaused,
    activePauseReason,
  };
}

export function formatTimeHHmmFromMs(ms: number | null | undefined): string {
  if (!ms || ms <= 0) return '-';
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function formatDurationCompact(ms: number): string {
  const safe = Math.max(0, Math.round(ms / 1000));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) return `${hours} jam ${mins} mnt`;
  if (mins > 0) return secs > 0 && mins < 5 ? `${mins} mnt ${secs} dtk` : `${mins} mnt`;
  return `${secs} dtk`;
}

export function formatStopwatchHHMMSS(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(safe / 3600)).padStart(2, '0');
  const m = String(Math.floor((safe % 3600) / 60)).padStart(2, '0');
  const s = String(safe % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export function formatMinutesRounded(ms: number): string {
  const mins = Math.round(Math.max(0, ms) / 60000);
  return `${mins} mnt`;
}

export function sanitizeIncomingTankSession(raw: unknown): SemenTankUnloadRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const commandId = String(r.commandId || '').trim();
  const tankNumber = Math.round(Number(r.tankNumber));
  if (!commandId || tankNumber < 1 || tankNumber > 6) return null;

  const statusRaw = String(r.status || 'MENUNGGU').toUpperCase();
  const status: SemenTankUnloadStatus =
    statusRaw === 'BERJALAN' || statusRaw === 'JEDA' || statusRaw === 'SELESAI'
      ? statusRaw
      : 'MENUNGGU';

  const targetTypeRaw = String(r.targetType || '').toUpperCase();
  const targetType: SemenBongkarTargetType | undefined =
    targetTypeRaw === 'BP' || targetTypeRaw === 'BUFFER_SILO' || targetTypeRaw === 'KAPSUL_DUDUK'
      ? targetTypeRaw
      : undefined;

  let rawLogs: unknown[] = [];
  if (Array.isArray(r.pauseLogs)) {
    rawLogs = r.pauseLogs;
  } else if (typeof r.pauseLogsJson === 'string' && r.pauseLogsJson.trim()) {
    try {
      const parsed = JSON.parse(r.pauseLogsJson);
      if (Array.isArray(parsed)) rawLogs = parsed;
    } catch {
      rawLogs = [];
    }
  }

  const pauseLogs: SemenUnloadPauseLog[] = rawLogs
    .filter((p) => p && typeof p === 'object')
    .map((p, idx) => {
      const po = p as Record<string, unknown>;
      const pausedAtMillis = Math.max(0, Number(po.pausedAtMillis) || 0);
      const resumedRaw = po.resumedAtMillis;
      const resumedAtMillis =
        resumedRaw !== null && resumedRaw !== undefined && Number(resumedRaw) > 0
          ? Number(resumedRaw)
          : null;
      return {
        id: typeof po.id === 'string' && po.id ? po.id : `P-${tankNumber}-${idx + 1}`,
        pausedAtMillis,
        resumedAtMillis,
        reason: String(po.reason || '').trim(),
      };
    })
    .filter((p) => p.pausedAtMillis > 0);

  const startedRaw = Number(r.startedAtMillis);
  const finishedRaw = Number(r.finishedAtMillis);
  const session: SemenTankUnloadRecord = {
    id: typeof r.id === 'string' && r.id ? r.id : `${commandId}__T${tankNumber}`,
    commandId,
    branchSlug: typeof r.branchSlug === 'string' ? r.branchSlug : undefined,
    branchName: typeof r.branchName === 'string' ? r.branchName : undefined,
    tankNumber,
    status,
    volumeKg: Math.max(0, Number(r.volumeKg) || 0),
    targetType,
    targetBp: typeof r.targetBp === 'string' ? r.targetBp.trim() : undefined,
    targetNomor: typeof r.targetNomor === 'string' ? r.targetNomor.trim() : undefined,
    workerName: String(r.workerName || '').trim(),
    workerDevice: typeof r.workerDevice === 'string' ? r.workerDevice : undefined,
    startedAtMillis: Number.isFinite(startedRaw) && startedRaw > 0 ? startedRaw : null,
    finishedAtMillis: Number.isFinite(finishedRaw) && finishedRaw > 0 ? finishedRaw : null,
    pauseLogs,
    totalPauseMillis: Math.max(0, Number(r.totalPauseMillis) || 0),
    grossDurationMillis: Math.max(0, Number(r.grossDurationMillis) || 0),
    effectiveDurationMillis: Math.max(0, Number(r.effectiveDurationMillis) || 0),
    notes: String(r.notes || '').trim(),
    updatedAtMillis: Math.max(0, Number(r.updatedAtMillis) || Date.now()),
  };

  if (session.status === 'SELESAI') {
    const computed = computeTankTiming(session, session.finishedAtMillis || Date.now());
    session.totalPauseMillis = computed.totalPauseMillis;
    session.grossDurationMillis = computed.grossDurationMillis;
    session.effectiveDurationMillis = computed.effectiveDurationMillis;
  }
  return session;
}

export function deriveCommandStatusFromSessions(
  sessions: SemenTankUnloadRecord[],
  fallback?: SemenCommandStatus
): SemenCommandStatus {
  const anyStarted = sessions.some((s) => s.status !== 'MENUNGGU');
  const activeWithData = sessions.filter((s) => s.volumeKg > 0 || s.status !== 'MENUNGGU');
  const allDone =
    activeWithData.length > 0 && activeWithData.every((s) => s.status === 'SELESAI');
  if (allDone) return 'SELESAI';
  if (anyStarted) return 'DIPROSES';
  return fallback || 'DRAFT';
}

export function mergeIncomingTankSessions(
  shipments: ProsesBongkarShipment[],
  incomingList: SemenTankUnloadRecord[]
): { nextShipments: ProsesBongkarShipment[]; updatedCount: number } {
  if (!incomingList.length) return { nextShipments: shipments, updatedCount: 0 };
  let updatedCount = 0;

  const byCommand = new Map<string, SemenTankUnloadRecord[]>();
  for (const inc of incomingList) {
    const arr = byCommand.get(inc.commandId) || [];
    arr.push(inc);
    byCommand.set(inc.commandId, arr);
  }

  const nextShipments = shipments.map((ship) => {
    const updates = byCommand.get(ship.id);
    if (!updates || ship.material !== 'SEMEN') return ship;

    const currentSessions = ensureSixTankSessions(ship);
    let shipChanged = false;
    const mergedSessions = currentSessions.map((cur) => {
      const inc = updates
        .filter((u) => u.tankNumber === cur.tankNumber)
        .sort((a, b) => (b.updatedAtMillis || 0) - (a.updatedAtMillis || 0))[0];
      if (!inc) return cur;
      if ((inc.updatedAtMillis || 0) <= (cur.updatedAtMillis || 0) && cur.updatedAtMillis > 0) {
        return cur;
      }
      shipChanged = true;
      updatedCount += 1;
      return {
        ...cur,
        ...inc,
        volumeKg: inc.volumeKg > 0 ? inc.volumeKg : cur.volumeKg,
      };
    });

    if (!shipChanged) return ship;
    const nextCmdStatus = deriveCommandStatusFromSessions(mergedSessions, ship.commandStatus);
    return {
      ...ship,
      tankSessions: mergedSessions,
      commandStatus: nextCmdStatus,
      status: nextCmdStatus === 'SELESAI' ? 'SELESAI' : ship.status,
    };
  });

  return { nextShipments, updatedCount };
}

function normalizeMaterial(raw: unknown): LogistikMaterialType {
  if (raw === 'BATU' || raw === 'SEMEN' || raw === 'OBAT_BETON') return raw;
  return 'PASIR';
}

export function loadRencanaPemasukan(): RencanaPemasukanMaterial[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_RENCANA);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((r) => r && typeof r.id === 'string' && typeof r.material === 'string')
      .map((r) => {
        const material = normalizeMaterial(r.material);
        const status: RencanaMaterialStatus =
          r.status === 'DALAM_PERJALANAN' ? 'DALAM_PERJALANAN' : 'SEDANG_MUAT';
        return {
          id: r.id,
          date: typeof r.date === 'string' && r.date ? r.date : getTodayLocalIsoDate(),
          material,
          namaAngkutan: String(r.namaAngkutan || ''),
          namaSopir: String(r.namaSopir || ''),
          namaSupplier: String(r.namaSupplier || ''),
          volumeEstimasi: Number(r.volumeEstimasi) || 0,
          satuan: getLogistikMaterialUnit(material),
          status,
          estimasiSampai: String(r.estimasiSampai || ''),
          keterangan: String(r.keterangan || ''),
          createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString(),
          createdBy: String(r.createdBy || ''),
        };
      });
  } catch {
    return [];
  }
}

export function saveRencanaPemasukan(items: RencanaPemasukanMaterial[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_RENCANA, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export function createRencanaRecord(
  input: Omit<RencanaPemasukanMaterial, 'id' | 'satuan' | 'createdAt'>
): RencanaPemasukanMaterial {
  return {
    ...input,
    id: generateLogistikId('RNC'),
    satuan: getLogistikMaterialUnit(input.material),
    createdAt: new Date().toISOString(),
  };
}

export function loadPemasukanHariIni(): PemasukanMaterialHariIni[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PEMASUKAN);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((r) => r && typeof r.id === 'string' && typeof r.material === 'string')
      .map((r) => {
        const material = normalizeMaterial(r.material);
        let tankBreakdownKg: number[] | undefined;
        if (material === 'SEMEN') {
          if (Array.isArray(r.tankBreakdownKg) && r.tankBreakdownKg.length === 6) {
            tankBreakdownKg = r.tankBreakdownKg.map((v: unknown) => Math.max(0, Number(v) || 0));
          } else if (Array.isArray(r.tankBreakdownTons) && r.tankBreakdownTons.length === 6) {
            // Migrasi otomatis data lama (ton -> kg)
            tankBreakdownKg = r.tankBreakdownTons.map((v: unknown) => Math.max(0, Math.round((Number(v) || 0) * 1000)));
          }
        }
        return {
          id: r.id,
          date: typeof r.date === 'string' && r.date ? r.date : getTodayLocalIsoDate(),
          material,
          namaSupplier: String(r.namaSupplier || ''),
          nomorSpb: String(r.nomorSpb || ''),
          namaKendaraan: String(r.namaKendaraan || ''),
          namaSopir: String(r.namaSopir || ''),
          volume: Number(r.volume) || 0,
          satuan: getLogistikMaterialUnit(material),
          keterangan: String(r.keterangan || ''),
          tankBreakdownKg,
          createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString(),
          createdBy: String(r.createdBy || ''),
          sourceRencanaId: typeof r.sourceRencanaId === 'string' ? r.sourceRencanaId : undefined,
          sourceBongkarId: typeof r.sourceBongkarId === 'string' ? r.sourceBongkarId : undefined,
        };
      });
  } catch {
    return [];
  }
}

export function savePemasukanHariIni(items: PemasukanMaterialHariIni[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_PEMASUKAN, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export function createPemasukanRecord(
  input: Omit<PemasukanMaterialHariIni, 'id' | 'satuan' | 'createdAt'>
): PemasukanMaterialHariIni {
  return {
    ...input,
    id: generateLogistikId('MSK'),
    satuan: getLogistikMaterialUnit(input.material),
    createdAt: new Date().toISOString(),
  };
}

export function loadProsesBongkar(): ProsesBongkarShipment[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_BONGKAR);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((s) => s && typeof s.id === 'string' && typeof s.material === 'string')
      .map((s) => {
        const material = normalizeMaterial(s.material);
        const rits: ProsesBongkarRit[] = Array.isArray(s.rits)
          ? s.rits
              .filter((r: unknown) => r && typeof r === 'object')
              .map((r: Record<string, unknown>) => {
                const targetType: SemenBongkarTargetType | undefined =
                  r.targetType === 'BP' || r.targetType === 'BUFFER_SILO' || r.targetType === 'KAPSUL_DUDUK'
                    ? r.targetType
                    : undefined;
                return {
                  id: typeof r.id === 'string' ? r.id : generateLogistikId('RIT'),
                  date: typeof r.date === 'string' && r.date ? r.date : getTodayLocalIsoDate(),
                  time: typeof r.time === 'string' ? r.time : '',
                  volume: Math.max(0, Number(r.volume) || 0),
                  namaKendaraan: String(r.namaKendaraan || ''),
                  namaSopir: String(r.namaSopir || ''),
                  keterangan: String(r.keterangan || ''),
                  dariTangki:
                    Number(r.dariTangki) >= 1 && Number(r.dariTangki) <= 6
                      ? Math.round(Number(r.dariTangki))
                      : undefined,
                  targetType,
                  targetBp: typeof r.targetBp === 'string' ? r.targetBp : undefined,
                  targetNomor: typeof r.targetNomor === 'string' ? r.targetNomor : undefined,
                  createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString(),
                  createdBy: String(r.createdBy || ''),
                };
              })
          : [];
        const tankInitialKg =
          material === 'SEMEN' && Array.isArray(s.tankInitialKg) && s.tankInitialKg.length === 6
            ? s.tankInitialKg.map((v: unknown) => Math.max(0, Number(v) || 0))
            : undefined;
        const commandStatusRaw = String(s.commandStatus || '').toUpperCase();
        const commandStatus: SemenCommandStatus | undefined =
          commandStatusRaw === 'DRAFT' ||
          commandStatusRaw === 'TERKIRIM' ||
          commandStatusRaw === 'DIPROSES' ||
          commandStatusRaw === 'SELESAI'
            ? commandStatusRaw
            : undefined;
        const rawTankSessions: SemenTankUnloadRecord[] | undefined =
          material === 'SEMEN' && Array.isArray(s.tankSessions)
            ? s.tankSessions
                .map((ts: unknown) => sanitizeIncomingTankSession(ts))
                .filter((ts: SemenTankUnloadRecord | null): ts is SemenTankUnloadRecord => ts !== null)
            : undefined;
        return {
          id: s.id,
          date: typeof s.date === 'string' && s.date ? s.date : getTodayLocalIsoDate(),
          material,
          satuan: getLogistikMaterialUnit(material),
          namaKapalAtauAngkutan: String(s.namaKapalAtauAngkutan || ''),
          namaSupplier: String(s.namaSupplier || ''),
          nomorSpb: String(s.nomorSpb || ''),
          namaKaptenAtauSopir: String(s.namaKaptenAtauSopir || ''),
          totalVolume: Math.max(0, Number(s.totalVolume) || 0),
          tankInitialKg,
          status: s.status === 'SELESAI' ? 'SELESAI' : 'BERLANGSUNG',
          keterangan: String(s.keterangan || ''),
          rits,
          createdAt: typeof s.createdAt === 'string' ? s.createdAt : new Date().toISOString(),
          createdBy: String(s.createdBy || ''),
          sourceRencanaId: typeof s.sourceRencanaId === 'string' ? s.sourceRencanaId : undefined,
          sentToPemasukanId: typeof s.sentToPemasukanId === 'string' ? s.sentToPemasukanId : undefined,
          commandStatus,
          commandSentAt: typeof s.commandSentAt === 'string' ? s.commandSentAt : undefined,
          commandSentBy: typeof s.commandSentBy === 'string' ? s.commandSentBy : undefined,
          branchSlug: typeof s.branchSlug === 'string' ? s.branchSlug : undefined,
          branchName: typeof s.branchName === 'string' ? s.branchName : undefined,
          tankSessions:
            material === 'SEMEN'
              ? rawTankSessions && rawTankSessions.length > 0
                ? rawTankSessions
                : createDefaultTankSessions(s.id, tankInitialKg)
              : undefined,
        };
      });
  } catch {
    return [];
  }
}

export function saveProsesBongkar(items: ProsesBongkarShipment[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_BONGKAR, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export function createProsesBongkarShipment(
  input: Omit<ProsesBongkarShipment, 'id' | 'satuan' | 'rits' | 'createdAt'>
): ProsesBongkarShipment {
  const id = generateLogistikId('BGK');
  return {
    ...input,
    id,
    satuan: getLogistikMaterialUnit(input.material),
    rits: [],
    createdAt: new Date().toISOString(),
    commandStatus: input.material === 'SEMEN' ? input.commandStatus || 'DRAFT' : undefined,
    tankSessions:
      input.material === 'SEMEN'
        ? input.tankSessions || createDefaultTankSessions(id, input.tankInitialKg)
        : undefined,
  };
}
