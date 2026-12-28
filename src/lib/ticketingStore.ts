// Data model, persistence, and LAN target configuration for Lisa Admin Ticketing

export type TicketingNavTab =
  | 'jadwal_hari_ini'
  | 'buka_jalur'
  | 'realisasi'
  | 'bhp'
  | 'material_stok'
  | 'tutup_jalur'
  | 'stok_material'
  | 'laporan_qc'
  | 'laporan_logistik'
  | 'laporan_armada'
  | 'laporan_hse_k3'
  | 'pengajuan_rfi'
  | 'slump_dan_sample';

export type JalurRowStatus = 'DRAFT' | 'OPEN' | 'CLOSED';

export interface BpEndpointConfig {
  id: string;        // e.g. "BP1", "BP2", "BP3"
  label: string;     // e.g. "BP 1", "BP 2", "BP 3"
  host: string;      // e.g. "192.168.1.11"
  port: number;      // default 3001
  enabled: boolean;
}

export interface TicketingPlantConfig {
  plantCount: number;
  endpoints: BpEndpointConfig[];
}

export type MediaCorType = 'CP' | 'M';

export interface JadwalGroup {
  id: string;
  name: string;
}

export interface JadwalHariIniRow {
  id: string;
  scheduleDate: string;          // YYYY-MM-DD — tanggal jadwal operasional (untuk arsip riwayat)
  groupId: string;               // ID grup jadwal (misal Jadwal 1 / OKI 1, Jadwal 2 / OKI 2, dll.)
  noUrut: number;
  pelanggan: string;
  lokasi: string;
  mutuBeton: string;
  slump: string;
  volume: string;                // Volume Request (m3) — string untuk ketik angka halus
  realisasiVolume: number;       // Volume Realisasi (m3) — read-only otomatis dari hasil mixing HMI
  picLapangan: string;
  mediaCor: MediaCorType;        // 'CP' = Concrete Pump, 'M' = Manual
  keterangan: string;            // Catatan manual admin & jejak pemindahan tanggal
  sentToBukaJalur: boolean;
  bukaJalurId: string | null;
  sentAt: string | null;
  rescheduledToDate?: string | null;
  rescheduledToRowId?: string | null;
  rescheduledFromDate?: string | null;
  rescheduledFromRowId?: string | null;
  archivedSessionId?: string | null;
  archivedAt?: string | null;
}

export interface BukaJalurRow {
  id: string;
  noUrut: number;
  namaJalur: string;            // Nama grup/jalur (misal "OKI 1", "OKI 2", "Jadwal 1")
  mutuBeton: string;
  slump: string;
  estimasiVolume: string;       // string for smooth numeric typing in input
  namaKontraktor: string;
  lokasiProyek: string;
  terkirimVolume: number;       // read-only real data from target HMI after mixing finishes
  status: JalurRowStatus;
  operationalDate: string;      // YYYY-MM-DD locked when Buka Jalur is clicked (survives midnight rollover)
  openedAt: string | null;      // ISO timestamp
  closedAt: string | null;      // ISO timestamp
  batchTujuan: string;          // e.g. "BP1", "BP2", "BP3"
  kirimVolume: string;          // volume for next dispatch order (m3)
  topupVolume?: string;         // volume topup sudah di truk / 100% JMF (m3, opsional, harus < kirimVolume)
  dispatchCount: number;
  sourceJadwalId?: string;      // internal link back to Jadwal Hari Ini row if transferred
  sourceGroupId?: string;       // internal link back to JadwalGroup for automatic rename sync
  archivedSessionId?: string;   // set when finalized via Tutup Jalur Produksi
  keterangan?: string;          // catatan tambahan / keterangan pindahan dari arsip jadwal
}

export interface TicketingDispatchRecord {
  id: string;
  jalurId: string;
  noUrut: number;
  namaJalur?: string;
  operationalDate: string;
  mutuBeton: string;
  slump: string;
  namaKontraktor: string;
  lokasiProyek: string;
  batchTujuan: string;
  batchLabel: string;
  volume: number;
  topupVolume?: number;
  sentAt: string;
  deliveryState: 'SENT_LAN' | 'QUEUED_LOCAL';
  deliveryNote: string;
  hmiStatus?: 'PENDING_HMI' | 'ACCEPTED' | 'REJECTED' | 'COMPLETED';
  rejectedAt?: string | null;
}

export function normalizeHmiMutuBeton(raw: unknown): string {
  const cleaned = String(raw ?? '')
    .replace(/^\s*beton\s+/i, '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');
  if (!cleaned) return '';
  // Sesuai standar HMI Operator: "K-300" / "K 300" -> "K300", "FC-25" -> "FC25", "FS-45" -> "FS45", "B-0" -> "B0"
  const match = cleaned.match(/^(K|FC|FS|B)\s*-?\s*(\d+(?:\.\d+)?)(.*)$/);
  if (match) {
    const suffix = match[3].trim();
    return suffix ? `${match[1]}${match[2]} ${suffix}` : `${match[1]}${match[2]}`;
  }
  return cleaned.replace(/-/g, '');
}

export const DEFAULT_MUTU_OPTIONS = [
  'B0',
  'K125',
  'K150',
  'K175',
  'K200',
  'K225',
  'K250',
  'K275',
  'K300',
  'K350',
  'K400',
  'K450',
  'K500',
  'FC15',
  'FC20',
  'FC25',
  'FC30',
  'FC35',
  'FS45',
];

export const DEFAULT_SLUMP_OPTIONS = [
  '8 ± 2',
  '10 ± 2',
  '12 ± 2',
  '14 ± 2',
  '16 ± 2',
  '18 ± 2',
];

export interface RealisasiSheetHeaderConfig {
  companyName: string;
  siteName: string;
  logoDataUrl?: string;
}

export interface RealisasiDailyOverrides {
  startLoading?: string;
  finishLoading?: string;
  extraMutuList?: string[];
  bpMutuVolumes?: Record<string, Record<string, string>>;
}

const STORAGE_KEY_JADWAL_GROUPS = 'lisa_ticketing_jadwal_groups_v1';
const STORAGE_KEY_JADWAL = 'lisa_ticketing_jadwal_hari_ini_v1';
const STORAGE_KEY_ROWS = 'lisa_ticketing_buka_jalur_rows_v1';
const STORAGE_KEY_BP_CONFIG = 'lisa_ticketing_bp_config_v1';
const STORAGE_KEY_DISPATCHES = 'lisa_ticketing_dispatches_v1';
const STORAGE_KEY_REALISASI_HEADER = 'lisa_ticketing_realisasi_header_v1';
const STORAGE_KEY_REALISASI_DAILY = 'lisa_ticketing_realisasi_daily_v1';
const STORAGE_KEY_MATERIAL_CONVERSION = 'lisa_ticketing_material_conversion_v1';
const STORAGE_KEY_MATERIAL_SHEETS = 'lisa_ticketing_material_sheets_v1';
const STORAGE_KEY_STOCK_OPNAME = 'lisa_ticketing_stock_opname_v1';
const STORAGE_KEY_CLOSED_SESSIONS = 'lisa_ticketing_closed_sessions_v1';

export interface MaterialConversionConfig {
  pasirKgPerM3: number;
  batuKgPerM3: number;
}

export const DEFAULT_MATERIAL_CONVERSION: MaterialConversionConfig = {
  pasirKgPerM3: 1400,
  batuKgPerM3: 1350,
};

export interface MaterialUsageRow {
  id: string;
  bpId: string;
  mutuBeton: string;
  volume: string;
  jobMixPasir: string;
  jobMixBatu: string;
  jobMixSemen: string;
  jobMixAir: string;
  aktualPasir: string;
  aktualBatu: string;
  aktualSemen: string;
  aktualAir: string;
}

export interface OperatorDeviationRow {
  id: string;
  nama: string;
  bpId: string;
  deviasiPct: string;
}

export interface MaterialStockTriplet {
  pasirM3: string;
  batuM3: string;
  semenKg: string;
}

export interface MaterialPemasukanEntry {
  id: string;
  pasirM3: string;
  batuM3: string;
  semenKg: string;
}

export interface MaterialDailySheet {
  date: string;
  usageRows: MaterialUsageRow[];
  operators: OperatorDeviationRow[];
  stokAwalKartu: MaterialStockTriplet;
  stokAwalAktual: MaterialStockTriplet;
  pemasukanRows: MaterialPemasukanEntry[];
  pemakaianKartuOverride?: Partial<MaterialStockTriplet>;
  pemakaianAktualOverride?: Partial<MaterialStockTriplet>;
  stokAkhirAktualOverride?: Partial<MaterialStockTriplet>;
}

export type OpnameApplyTarget = 'KARTU_DAN_AKTUAL' | 'AKTUAL_SAJA' | 'KARTU_SAJA';

export interface OpnameSiloEntry {
  id: string;
  siloNumber: number;
  label: string;
  stockTon: string;
  catatan?: string;
}

export interface OpnameBpSemenConfig {
  bpId: string;
  silos: OpnameSiloEntry[];
}

export interface StockOpnameBpBreakdown {
  bpId: string;
  bpLabel: string;
  totalTon: number;
  totalKg: number;
  silos: Array<{ label: string; ton: number; kg: number }>;
}

export interface StockOpnameRecord {
  id: string;
  date: string;
  appliedAt: string;
  petugas: string;
  pasirM3: number;
  batuM3: number;
  semenTotalTon: number;
  semenTotalKg: number;
  bpSemenBreakdown: StockOpnameBpBreakdown[];
  targetMode: OpnameApplyTarget;
  catatan: string;
}

export interface StockOpnameState {
  pasirM3: string;
  batuM3: string;
  bpSemenList: OpnameBpSemenConfig[];
  petugas: string;
  catatan: string;
  lastSavedAt: string | null;
  history: StockOpnameRecord[];
}

export interface ClosedProductionBpSummary {
  bpId: string;
  bpLabel: string;
  totalVolume: number;
  byMutu: Record<string, number>;
}

export interface ProductionCloseSession {
  id: string;
  operationalDate: string;
  closedAt: string;
  closedBy: string;
  catatan: string;
  totalRows: number;
  totalEstimasi: number;
  totalVolume: number;
  totalDispatches: number;
  mutuTotals: Record<string, number>;
  bpSummaries: ClosedProductionBpSummary[];
  items: BukaJalurRow[];
}

export const DEFAULT_REALISASI_HEADER: RealisasiSheetHeaderConfig = {
  companyName: 'PT FARIKA RIAU PERKASA',
  siteName: 'Site batching plant Baung - OKI',
  logoDataUrl: '',
};

export const DEFAULT_JADWAL_GROUPS: JadwalGroup[] = [
  { id: 'GRP-1', name: 'Jadwal 1' },
  { id: 'GRP-2', name: 'Jadwal 2' },
  { id: 'GRP-3', name: 'Jadwal 3' },
];

const ID_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function getTodayOperationalDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateIdShort(isoDate: string): string {
  if (!isoDate) return '-';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

export function formatDateIdLong(isoDate: string): string {
  if (!isoDate) return '-';
  const parts = isoDate.split('-').map((n) => parseInt(n, 10));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return isoDate;
  const [y, m, d] = parts;
  const monthName = ID_MONTHS[m - 1] || String(m);
  return `${d} ${monthName} ${y}`;
}

export function formatNumberId(val: number): string {
  if (!Number.isFinite(val)) return '0';
  const rounded = Math.round(val * 100) / 100;
  if (Object.is(rounded, -0) || rounded === 0) return '0';
  return String(rounded).replace('.', ',');
}

export function formatLoadingTimestampId(iso: string | null | undefined): string {
  if (!iso) return '';
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    const d = String(dt.getDate()).padStart(2, '0');
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const y = dt.getFullYear();
    const hh = String(dt.getHours()).padStart(2, '0');
    const mm = String(dt.getMinutes()).padStart(2, '0');
    return `${d}/${m}/${y} jam ${hh}.${mm}`;
  } catch {
    return '';
  }
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const parts = isoDate.split('-').map((n) => parseInt(n, 10));
  const base =
    parts.length === 3 && parts.every((n) => Number.isFinite(n))
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date();
  base.setDate(base.getDate() + deltaDays);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, '0');
  const d = String(base.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildDefaultBpEndpoints(count: number, existing?: BpEndpointConfig[]): BpEndpointConfig[] {
  const safeCount = Math.max(1, Math.min(8, Math.round(count) || 3));
  const list: BpEndpointConfig[] = [];
  for (let i = 1; i <= safeCount; i++) {
    const id = `BP${i}`;
    const prev = existing?.find((e) => e.id === id);
    list.push({
      id,
      label: prev?.label || `BP ${i}`,
      host: prev?.host || `192.168.1.${10 + i}`,
      port: prev?.port || 3001,
      enabled: prev?.enabled ?? true,
    });
  }
  return list;
}

export function loadTicketingPlantConfig(): TicketingPlantConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_BP_CONFIG);
    if (raw) {
      const parsed = JSON.parse(raw);
      const count = Math.max(1, Math.min(8, Number(parsed?.plantCount) || 3));
      const endpoints = buildDefaultBpEndpoints(count, Array.isArray(parsed?.endpoints) ? parsed.endpoints : undefined);
      return { plantCount: count, endpoints };
    }
  } catch {
    // fallback to default
  }
  return {
    plantCount: 3,
    endpoints: buildDefaultBpEndpoints(3),
  };
}

export function saveTicketingPlantConfig(cfg: TicketingPlantConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY_BP_CONFIG, JSON.stringify(cfg));
  } catch {
    // ignore storage errors
  }
}

export function loadBukaJalurRows(): BukaJalurRow[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_ROWS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((r) => ({
          ...r,
          namaJalur: typeof r?.namaJalur === 'string' ? r.namaJalur : '',
          keterangan: typeof r?.keterangan === 'string' ? r.keterangan : '',
        }));
      }
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveBukaJalurRows(rows: BukaJalurRow[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_ROWS, JSON.stringify(rows));
  } catch {
    // ignore
  }
}

export function loadTicketingDispatches(): TicketingDispatchRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_DISPATCHES);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveTicketingDispatches(items: TicketingDispatchRecord[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_DISPATCHES, JSON.stringify(items.slice(0, 200)));
  } catch {
    // ignore
  }
}

export function loadJadwalGroups(): JadwalGroup[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_JADWAL_GROUPS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((g, idx) => ({
          id: typeof g?.id === 'string' && g.id ? g.id : `GRP-${idx + 1}`,
          name: typeof g?.name === 'string' && g.name.trim() ? g.name : `Jadwal ${idx + 1}`,
        }));
      }
    }
  } catch {
    // ignore
  }
  return DEFAULT_JADWAL_GROUPS.map((g) => ({ ...g }));
}

export function saveJadwalGroups(groups: JadwalGroup[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_JADWAL_GROUPS, JSON.stringify(groups));
  } catch {
    // ignore
  }
}

export function loadJadwalHariIniRows(fallbackGroupId = 'GRP-1'): JadwalHariIniRow[] {
  const today = getTodayOperationalDate();
  try {
    const raw = localStorage.getItem(STORAGE_KEY_JADWAL);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((r) => ({
          ...r,
          scheduleDate:
            typeof r?.scheduleDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.scheduleDate)
              ? r.scheduleDate
              : today,
          groupId: typeof r?.groupId === 'string' && r.groupId ? r.groupId : fallbackGroupId,
          realisasiVolume: Number(r?.realisasiVolume) || 0,
          keterangan: typeof r?.keterangan === 'string' ? r.keterangan : '',
          rescheduledToDate: typeof r?.rescheduledToDate === 'string' ? r.rescheduledToDate : null,
          rescheduledToRowId: typeof r?.rescheduledToRowId === 'string' ? r.rescheduledToRowId : null,
          rescheduledFromDate: typeof r?.rescheduledFromDate === 'string' ? r.rescheduledFromDate : null,
          rescheduledFromRowId: typeof r?.rescheduledFromRowId === 'string' ? r.rescheduledFromRowId : null,
          archivedSessionId: typeof r?.archivedSessionId === 'string' ? r.archivedSessionId : null,
          archivedAt: typeof r?.archivedAt === 'string' ? r.archivedAt : null,
        }));
      }
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveJadwalHariIniRows(rows: JadwalHariIniRow[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_JADWAL, JSON.stringify(rows));
  } catch {
    // ignore
  }
}

export function createEmptyJadwalRow(
  nextNoUrut: number,
  groupId = 'GRP-1',
  scheduleDate = getTodayOperationalDate()
): JadwalHariIniRow {
  return {
    id: `JDW-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    scheduleDate,
    groupId,
    noUrut: nextNoUrut,
    pelanggan: '',
    lokasi: '',
    mutuBeton: 'K250',
    slump: '12 ± 2',
    volume: '',
    realisasiVolume: 0,
    picLapangan: '',
    mediaCor: 'CP',
    keterangan: '',
    sentToBukaJalur: false,
    bukaJalurId: null,
    sentAt: null,
    rescheduledToDate: null,
    rescheduledToRowId: null,
    rescheduledFromDate: null,
    rescheduledFromRowId: null,
    archivedSessionId: null,
    archivedAt: null,
  };
}

export function createEmptyBukaJalurRow(
  nextNoUrut: number,
  defaultBpId: string,
  defaultNamaJalur = ''
): BukaJalurRow {
  return {
    id: `JLR-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    noUrut: nextNoUrut,
    namaJalur: defaultNamaJalur,
    mutuBeton: 'K250',
    slump: '12 ± 2',
    estimasiVolume: '',
    namaKontraktor: '',
    lokasiProyek: '',
    terkirimVolume: 0,
    status: 'DRAFT',
    operationalDate: getTodayOperationalDate(),
    openedAt: null,
    closedAt: null,
    batchTujuan: defaultBpId || 'BP1',
    kirimVolume: '',
    topupVolume: '',
    dispatchCount: 0,
  };
}

export function loadRealisasiHeaderConfig(): RealisasiSheetHeaderConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_REALISASI_HEADER);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        companyName:
          typeof parsed?.companyName === 'string' && parsed.companyName.trim()
            ? parsed.companyName
            : DEFAULT_REALISASI_HEADER.companyName,
        siteName:
          typeof parsed?.siteName === 'string' && parsed.siteName.trim()
            ? parsed.siteName
            : DEFAULT_REALISASI_HEADER.siteName,
        logoDataUrl:
          typeof parsed?.logoDataUrl === 'string' ? parsed.logoDataUrl : '',
      };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_REALISASI_HEADER };
}

export function saveRealisasiHeaderConfig(cfg: RealisasiSheetHeaderConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY_REALISASI_HEADER, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export function loadRealisasiDailyOverridesMap(): Record<string, RealisasiDailyOverrides> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_REALISASI_DAILY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, RealisasiDailyOverrides>;
      }
    }
  } catch {
    // ignore
  }
  return {};
}

export function saveRealisasiDailyOverridesMap(
  map: Record<string, RealisasiDailyOverrides>
): void {
  try {
    localStorage.setItem(STORAGE_KEY_REALISASI_DAILY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function loadMaterialConversionConfig(): MaterialConversionConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_MATERIAL_CONVERSION);
    if (raw) {
      const parsed = JSON.parse(raw);
      const pasir = Number(parsed?.pasirKgPerM3);
      const batu = Number(parsed?.batuKgPerM3);
      return {
        pasirKgPerM3: Number.isFinite(pasir) && pasir > 0 ? pasir : DEFAULT_MATERIAL_CONVERSION.pasirKgPerM3,
        batuKgPerM3: Number.isFinite(batu) && batu > 0 ? batu : DEFAULT_MATERIAL_CONVERSION.batuKgPerM3,
      };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_MATERIAL_CONVERSION };
}

export function saveMaterialConversionConfig(cfg: MaterialConversionConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY_MATERIAL_CONVERSION, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export function createEmptyMaterialUsageRow(bpId: string, suffix = ''): MaterialUsageRow {
  return {
    id: `MTR-${bpId}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6).toUpperCase()}${suffix}`,
    bpId,
    mutuBeton: '',
    volume: '',
    jobMixPasir: '',
    jobMixBatu: '',
    jobMixSemen: '',
    jobMixAir: '',
    aktualPasir: '',
    aktualBatu: '',
    aktualSemen: '',
    aktualAir: '',
  };
}

export function createEmptyMaterialDailySheet(
  date: string,
  bpIds: string[] = ['BP1', 'BP2', 'BP3']
): MaterialDailySheet {
  const safeBps = bpIds.length > 0 ? bpIds : ['BP1', 'BP2', 'BP3'];
  const usageRows: MaterialUsageRow[] = [];
  safeBps.forEach((bpId) => {
    for (let i = 0; i < 4; i++) {
      usageRows.push(createEmptyMaterialUsageRow(bpId, `-${i}`));
    }
  });
  return {
    date,
    usageRows,
    operators: [
      { id: `OP-${Date.now().toString(36)}-1`, nama: '', bpId: safeBps[0] || '', deviasiPct: '' },
      { id: `OP-${Date.now().toString(36)}-2`, nama: '', bpId: safeBps[1] || '', deviasiPct: '' },
      { id: `OP-${Date.now().toString(36)}-3`, nama: '', bpId: safeBps[2] || '', deviasiPct: '' },
    ],
    stokAwalKartu: { pasirM3: '', batuM3: '', semenKg: '' },
    stokAwalAktual: { pasirM3: '', batuM3: '', semenKg: '' },
    pemasukanRows: [
      { id: `IN-${Date.now().toString(36)}-1`, pasirM3: '', batuM3: '', semenKg: '' },
      { id: `IN-${Date.now().toString(36)}-2`, pasirM3: '', batuM3: '', semenKg: '' },
      { id: `IN-${Date.now().toString(36)}-3`, pasirM3: '', batuM3: '', semenKg: '' },
    ],
  };
}

export function loadMaterialDailySheetsMap(): Record<string, MaterialDailySheet> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_MATERIAL_SHEETS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, MaterialDailySheet>;
      }
    }
  } catch {
    // ignore
  }
  return {};
}

export function saveMaterialDailySheetsMap(map: Record<string, MaterialDailySheet>): void {
  try {
    localStorage.setItem(STORAGE_KEY_MATERIAL_SHEETS, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function createDefaultOpnameSilos(bpId: string, count = 3): OpnameSiloEntry[] {
  const safeCount = Math.max(1, Math.min(6, count));
  return Array.from({ length: safeCount }, (_, idx) => {
    const num = idx + 1;
    return {
      id: `SILO-${bpId}-${num}`,
      siloNumber: num,
      label: `Silo ${num}`,
      stockTon: '',
      catatan: '',
    };
  });
}

export function ensureOpnameBpSemenList(
  existing: OpnameBpSemenConfig[],
  bpIds: string[]
): OpnameBpSemenConfig[] {
  const safeBps = bpIds.length > 0 ? bpIds : ['BP1', 'BP2', 'BP3'];
  const byId = new Map<string, OpnameBpSemenConfig>();
  existing.forEach((item) => {
    if (item && item.bpId) {
      byId.set(item.bpId, {
        bpId: item.bpId,
        silos:
          Array.isArray(item.silos) && item.silos.length > 0
            ? item.silos.map((s, idx) => ({
                id: s.id || `SILO-${item.bpId}-${idx + 1}`,
                siloNumber: Number(s.siloNumber) || idx + 1,
                label: s.label || `Silo ${idx + 1}`,
                stockTon: s.stockTon !== undefined && s.stockTon !== null ? String(s.stockTon) : '',
                catatan: s.catatan || '',
              }))
            : createDefaultOpnameSilos(item.bpId, 3),
      });
    }
  });

  const merged: OpnameBpSemenConfig[] = safeBps.map((bpId) => {
    const found = byId.get(bpId);
    if (found) return found;
    return {
      bpId,
      silos: createDefaultOpnameSilos(bpId, 3),
    };
  });

  // Pertahankan BP tambahan lama jika ada agar data historis tidak hilang
  existing.forEach((item) => {
    if (item?.bpId && !safeBps.includes(item.bpId)) {
      const found = byId.get(item.bpId);
      if (found) merged.push(found);
    }
  });

  return merged;
}

export function loadStockOpnameState(
  bpIds: string[] = ['BP1', 'BP2', 'BP3']
): StockOpnameState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_STOCK_OPNAME);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          pasirM3: typeof parsed.pasirM3 === 'string' ? parsed.pasirM3 : '',
          batuM3: typeof parsed.batuM3 === 'string' ? parsed.batuM3 : '',
          bpSemenList: ensureOpnameBpSemenList(
            Array.isArray(parsed.bpSemenList) ? parsed.bpSemenList : [],
            bpIds
          ),
          petugas: typeof parsed.petugas === 'string' ? parsed.petugas : '',
          catatan: typeof parsed.catatan === 'string' ? parsed.catatan : '',
          lastSavedAt: typeof parsed.lastSavedAt === 'string' ? parsed.lastSavedAt : null,
          history: Array.isArray(parsed.history) ? (parsed.history as StockOpnameRecord[]) : [],
        };
      }
    }
  } catch {
    // ignore
  }
  return {
    pasirM3: '',
    batuM3: '',
    bpSemenList: ensureOpnameBpSemenList([], bpIds),
    petugas: '',
    catatan: '',
    lastSavedAt: null,
    history: [],
  };
}

export function saveStockOpnameState(state: StockOpnameState): void {
  try {
    localStorage.setItem(STORAGE_KEY_STOCK_OPNAME, JSON.stringify(state));
  } catch {
    // ignore
  }
}

export function loadClosedProductionSessions(): ProductionCloseSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CLOSED_SESSIONS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed as ProductionCloseSession[];
      }
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveClosedProductionSessions(sessions: ProductionCloseSession[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_CLOSED_SESSIONS, JSON.stringify(sessions));
  } catch {
    // ignore
  }
}

export function findClosedSessionForDate(
  sessions: ProductionCloseSession[],
  isoDate: string
): ProductionCloseSession | undefined {
  if (!isoDate) return undefined;
  return sessions.find((s) => s.operationalDate === isoDate);
}

/**
 * Mengembalikan tanggal operasional aktif:
 * - Default adalah hari kalender ini (`getTodayOperationalDate()`).
 * - Jika tanggal hari ini sudah ditutup lewat menu "Tutup Jalur Produksi",
 *   otomatis bergeser ke tanggal terbuka berikutnya agar semua halaman sesi lama tetap tertutup/arsip.
 */
export function getActiveOperationalDate(sessions: ProductionCloseSession[]): string {
  const closedSet = new Set(sessions.map((s) => s.operationalDate));
  let candidate = getTodayOperationalDate();
  let guard = 0;
  while (closedSet.has(candidate) && guard < 30) {
    candidate = shiftIsoDate(candidate, 1);
    guard += 1;
  }
  return candidate;
}



