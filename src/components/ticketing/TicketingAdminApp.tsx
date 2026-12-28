import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Cloud,
  Database,
  DoorClosed,
  DoorOpen,
  Eye,
  FileSpreadsheet,
  FlaskConical,
  Layers,
  Lock,
  LogOut,
  Network,
  Package,
  RefreshCw,
  Save,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Ticket,
  Trash2,
  Truck,
  UserCheck,
  Wifi,
  X,
} from 'lucide-react';
import {
  BpEndpointConfig,
  BukaJalurRow,
  DEFAULT_MUTU_OPTIONS,
  DEFAULT_SLUMP_OPTIONS,
  JadwalGroup,
  JadwalHariIniRow,
  MaterialConversionConfig,
  MaterialDailySheet,
  MaterialUsageRow,
  OperatorDeviationRow,
  ProductionCloseSession,
  RealisasiDailyOverrides,
  RealisasiSheetHeaderConfig,
  StockOpnameRecord,
  StockOpnameState,
  TicketingDispatchRecord,
  TicketingNavTab,
  TicketingPlantConfig,
  buildDefaultBpEndpoints,
  createEmptyBukaJalurRow,
  createEmptyJadwalRow,
  createEmptyMaterialDailySheet,
  createEmptyMaterialUsageRow,
  formatDateIdShort,
  formatLoadingTimestampId,
  formatNumberId,
  getActiveOperationalDate,
  getTodayOperationalDate,
  loadBukaJalurRows,
  loadClosedProductionSessions,
  loadJadwalGroups,
  loadJadwalHariIniRows,
  loadMaterialConversionConfig,
  loadMaterialDailySheetsMap,
  loadRealisasiDailyOverridesMap,
  loadRealisasiHeaderConfig,
  loadStockOpnameState,
  loadTicketingDispatches,
  loadTicketingPlantConfig,
  normalizeHmiMutuBeton,
  saveBukaJalurRows,
  saveClosedProductionSessions,
  saveJadwalGroups,
  saveJadwalHariIniRows,
  saveMaterialConversionConfig,
  saveMaterialDailySheetsMap,
  saveRealisasiDailyOverridesMap,
  saveRealisasiHeaderConfig,
  saveStockOpnameState,
  saveTicketingDispatches,
  saveTicketingPlantConfig,
  shiftIsoDate,
} from '../../lib/ticketingStore';
import {
  ActiveBukaJalurSyncItem,
  HmiActiveRunningBatch,
  HmiCompletedLoadEvent,
  HmiDispatchStatusEvent,
  HmiSyncedDayAggregate,
  buildCustomerLocationSimpleKey,
  buildCustomerMatchKey,
  cancelQueuedDispatchOnHmi,
  fetchAllPlantsDailySummary,
  fetchCompletedLoadsFromPlants,
  pushActiveJalursToHmiPlants,
} from '../../lib/hmiLanSync';
import {
  DeliveryTicketData,
  DeliveryTicketLayoutConfig,
  createSampleDeliveryTicket,
  formatCurrentClockHHmm,
  formatCustomerWithProyek,
  loadDeliveryTicketHistory,
  loadDeliveryTicketLayout,
  loadSeenHmiBatchIds,
  normalizeTicketDateDDMMYYYY,
  saveDeliveryTicketHistory,
  saveDeliveryTicketLayout,
  saveSeenHmiBatchIds,
} from '../../lib/deliveryTicketStore';
import { JadwalDanRealisasiPanel, RealisasiSubTab } from './JadwalDanRealisasiPanel';
import { BhpPanel } from './BhpPanel';
import { JadwalHariIniPanel } from './JadwalHariIniPanel';
import { MaterialStokPanel } from './MaterialStokPanel';
import { RescheduleJadwalModal } from './RescheduleJadwalModal';
import { ScanFotoJadwalModal } from './ScanFotoJadwalModal';
import { TutupJalurPanel } from './TutupJalurPanel';
import { DeliveryTicketPrintModal } from './DeliveryTicketPrintModal';
import { TicketingLoginPage } from './TicketingLoginPage';
import { TicketingAdminUsersPage } from './TicketingAdminUsersPage';
import { LogistikMaterialWorkspace } from './LogistikMaterialWorkspace';
import {
  KepalaProduksiReportPlaceholder,
  KepalaProduksiReportTab,
} from './KepalaProduksiReportPlaceholder';
import { SiteMaterialStockPanel } from './SiteMaterialStockPanel';
import type { TicketingLiveStockSnapshot } from './SiteMaterialYardMap';
import {
  SiteMaterialStockState,
  applyMaterialStockTransaction,
  loadSiteMaterialStockState,
  mergeHmiLiveSiloSnapshots,
  saveSiteMaterialStockState,
} from '../../lib/siteMaterialStockStore';
import {
  fetchHmiLiveSiloSnapshots,
  publishSiteMaterialStateToCloudAndLan,
  pullAndroidBongkarTransactions,
  subscribeIncomingAndroidMaterialTransaction,
} from '../../lib/siteMaterialSyncService';
import { PengajuanRfiPanel } from './PengajuanRfiPanel';
import { SlumpDanSamplePanel } from './SlumpDanSamplePanel';
import { QcAndroidSyncModal } from './QcAndroidSyncModal';
import { DataVaultBackupPanel } from '../shared/DataVaultBackupPanel';
import { consumeAutoRecoveryNotice } from '../../lib/dataVaultService';
import {
  DEFAULT_QC_SYNC_STATUS,
  QcAndroidCastingLocationPayload,
  QcSyncStatus,
  deleteLanQcReport,
  getQcSyncStatus,
  isSameBranchName,
  normalizeBranchDisplayName,
  publishQcCastingLocations,
  pullQcSlumpSampleReports,
  pushWebQcReportToSync,
  subscribeQcLanIncomingReports,
  subscribeQcSyncStatus,
} from '../../lib/qcAndroidSyncService';
import {
  QcRealisasiSamplesMap,
  QcSlumpSampleReport,
  aggregateQcSamplesForLocation,
  loadQcRealisasiSamplesMap,
  loadQcSlumpSampleReports,
  saveQcRealisasiSamplesMap,
  saveQcSlumpSampleReports,
} from '../../lib/qcStore';
import { TicketingUser } from '../../lib/ticketingAuthStore';
import {
  ScannedJadwalItem,
  getEffectiveGeminiApiKey,
  loadGeminiScannerConfig,
  scanSchedulePhotoWithGemini,
} from '../../lib/geminiScheduleScanner';
import {
  BhpAutoRecord,
  BhpDailySheetOverride,
  BhpDailySheetsMap,
  createEmptyBhpDailySheet,
  formatClockHHmmFromIso,
  loadBhpDailySheetsMap,
  saveBhpDailySheetsMap,
  upsertBhpAutoRecordsInMap,
} from '../../lib/bhpStore';
import {
  DEFAULT_TICKETING_TELEGRAM_CONFIG,
  DEFAULT_TICKETING_TELEGRAM_STATUS,
  TicketingTelegramConfig,
  TicketingTelegramIncomingCommand,
  TicketingTelegramStatus,
  broadcastTicketingTelegramAlert,
  buildTicketingTelegramHelpText,
  getTicketingTelegramState,
  parseTicketingTelegramCommand,
  sendTicketingTelegramMessage,
  subscribeTicketingTelegramCommands,
  subscribeTicketingTelegramStatus,
} from '../../lib/ticketingTelegramService';

const MAX_DISPATCH_VOLUME_PER_SEND = 7;
const MAX_ACTIVE_DISPATCHES_ON_HMI = 2;

const NAV_ITEMS: Array<{
  id: TicketingNavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  ready: boolean;
}> = [
  { id: 'jadwal_hari_ini', label: 'Jadwal Hari Ini', icon: CalendarClock, ready: true },
  { id: 'buka_jalur', label: 'Buka Jalur', icon: DoorOpen, ready: true },
  { id: 'realisasi', label: 'Jadwal dan Realisasi', icon: FileSpreadsheet, ready: true },
  { id: 'bhp', label: 'BHP', icon: BookOpen, ready: true },
  { id: 'material_stok', label: 'Pemakaian Material & Stok', icon: Database, ready: true },
  { id: 'tutup_jalur', label: 'Tutup Jalur', icon: DoorClosed, ready: true },
];

const KEPALA_PRODUKSI_REPORT_NAV_ITEMS: Array<{
  id: TicketingNavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  ready: boolean;
}> = [
  { id: 'stok_material', label: 'Stok Material', icon: Layers, ready: true },
  { id: 'laporan_qc', label: 'Laporan QC', icon: FlaskConical, ready: true },
  { id: 'laporan_logistik', label: 'Laporan Logistik', icon: Package, ready: true },
  { id: 'laporan_armada', label: 'Laporan Armada', icon: Truck, ready: true },
  { id: 'laporan_hse_k3', label: 'Laporan HSE K3', icon: ShieldAlert, ready: true },
];

const KEPALA_QC_NAV_ITEMS: Array<{
  id: TicketingNavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  ready: boolean;
}> = [
  { id: 'jadwal_hari_ini', label: 'Jadwal Hari Ini', icon: CalendarClock, ready: true },
  { id: 'realisasi', label: 'Jadwal dan Realisasi', icon: FileSpreadsheet, ready: true },
  { id: 'pengajuan_rfi', label: 'Pengajuan RFI', icon: ClipboardCheck, ready: true },
  { id: 'slump_dan_sample', label: 'Slump dan Sample', icon: FlaskConical, ready: true },
];

const formatTimeShort = (iso: string | null): string => {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '-';
  }
};

const formatDateId = (date: Date): string => {
  return date.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
};

const parseMaterialNum = (raw: string | undefined): number => {
  if (!raw) return 0;
  const n = parseFloat(raw.trim().replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

const roundMat2 = (n: number): number => Math.round(n * 100) / 100;
const roundMat1 = (n: number): number => Math.round(n * 10) / 10;

const isTripletBlank = (t: { pasirM3: string; batuM3: string; semenKg: string }): boolean =>
  !t.pasirM3.trim() && !t.batuM3.trim() && !t.semenKg.trim();

const computePrevDayClosingStock = (
  sheet: MaterialDailySheet | undefined,
  conversion: MaterialConversionConfig
): {
  kartu: { pasirM3: string; batuM3: string; semenKg: string };
  aktual: { pasirM3: string; batuM3: string; semenKg: string };
} | null => {
  if (!sheet) return null;

  const hasAnyStockData =
    !isTripletBlank(sheet.stokAwalKartu) ||
    !isTripletBlank(sheet.stokAwalAktual) ||
    sheet.pemasukanRows.some((r) => !isTripletBlank(r)) ||
    sheet.usageRows.some(
      (r) =>
        parseMaterialNum(r.jobMixPasir) > 0 ||
        parseMaterialNum(r.jobMixBatu) > 0 ||
        parseMaterialNum(r.jobMixSemen) > 0 ||
        parseMaterialNum(r.aktualPasir) > 0 ||
        parseMaterialNum(r.aktualBatu) > 0 ||
        parseMaterialNum(r.aktualSemen) > 0
    );
  if (!hasAnyStockData) return null;

  let jmPasir = 0;
  let jmBatu = 0;
  let jmSemen = 0;
  let akPasir = 0;
  let akBatu = 0;
  let akSemen = 0;
  for (const r of sheet.usageRows) {
    jmPasir += parseMaterialNum(r.jobMixPasir);
    jmBatu += parseMaterialNum(r.jobMixBatu);
    jmSemen += parseMaterialNum(r.jobMixSemen);
    akPasir += parseMaterialNum(r.aktualPasir);
    akBatu += parseMaterialNum(r.aktualBatu);
    akSemen += parseMaterialNum(r.aktualSemen);
  }

  const pasirDiv = conversion.pasirKgPerM3 > 0 ? conversion.pasirKgPerM3 : 1400;
  const batuDiv = conversion.batuKgPerM3 > 0 ? conversion.batuKgPerM3 : 1350;

  const pemKartuPasir =
    sheet.pemakaianKartuOverride?.pasirM3 !== undefined
      ? parseMaterialNum(sheet.pemakaianKartuOverride.pasirM3)
      : roundMat2((jmPasir > 0 ? jmPasir : akPasir) / pasirDiv);
  const pemKartuBatu =
    sheet.pemakaianKartuOverride?.batuM3 !== undefined
      ? parseMaterialNum(sheet.pemakaianKartuOverride.batuM3)
      : roundMat2((jmBatu > 0 ? jmBatu : akBatu) / batuDiv);
  const pemKartuSemen =
    sheet.pemakaianKartuOverride?.semenKg !== undefined
      ? parseMaterialNum(sheet.pemakaianKartuOverride.semenKg)
      : roundMat1(jmSemen > 0 ? jmSemen : akSemen);

  const pemAktualPasir =
    sheet.pemakaianAktualOverride?.pasirM3 !== undefined
      ? parseMaterialNum(sheet.pemakaianAktualOverride.pasirM3)
      : roundMat2(akPasir / pasirDiv);
  const pemAktualBatu =
    sheet.pemakaianAktualOverride?.batuM3 !== undefined
      ? parseMaterialNum(sheet.pemakaianAktualOverride.batuM3)
      : roundMat2(akBatu / batuDiv);
  const pemAktualSemen =
    sheet.pemakaianAktualOverride?.semenKg !== undefined
      ? parseMaterialNum(sheet.pemakaianAktualOverride.semenKg)
      : roundMat1(akSemen);

  let inPasir = 0;
  let inBatu = 0;
  let inSemen = 0;
  for (const p of sheet.pemasukanRows) {
    inPasir += parseMaterialNum(p.pasirM3);
    inBatu += parseMaterialNum(p.batuM3);
    inSemen += parseMaterialNum(p.semenKg);
  }

  const kPasir = roundMat2(parseMaterialNum(sheet.stokAwalKartu.pasirM3) + inPasir - pemKartuPasir);
  const kBatu = roundMat2(parseMaterialNum(sheet.stokAwalKartu.batuM3) + inBatu - pemKartuBatu);
  const kSemen = roundMat1(parseMaterialNum(sheet.stokAwalKartu.semenKg) + inSemen - pemKartuSemen);

  const aPasir = roundMat2(parseMaterialNum(sheet.stokAwalAktual.pasirM3) + inPasir - pemAktualPasir);
  const aBatu = roundMat2(parseMaterialNum(sheet.stokAwalAktual.batuM3) + inBatu - pemAktualBatu);
  const aSemen = roundMat1(parseMaterialNum(sheet.stokAwalAktual.semenKg) + inSemen - pemAktualSemen);

  return {
    kartu: {
      pasirM3: String(kPasir),
      batuM3: String(kBatu),
      semenKg: String(kSemen),
    },
    aktual: {
      pasirM3: String(aPasir),
      batuM3: String(aBatu),
      semenKg: String(aSemen),
    },
  };
};

interface TicketingWorkspaceProps {
  currentUser: TicketingUser;
  headerConfig: RealisasiSheetHeaderConfig;
  onHeaderConfigChange: (next: RealisasiSheetHeaderConfig) => void;
  onLogout: () => void;
}

const TicketingWorkspace: React.FC<TicketingWorkspaceProps> = ({
  currentUser,
  headerConfig: realisasiHeaderConfig,
  onHeaderConfigChange: setRealisasiHeaderConfig,
  onLogout,
}) => {
  const isKepalaProduksi = currentUser.role === 'kepala_produksi';
  const isKepalaQc = currentUser.role === 'kepala_qc';
  const isReadOnly = isKepalaProduksi || isKepalaQc;
  const navItems = useMemo(
    () =>
      isKepalaQc
        ? KEPALA_QC_NAV_ITEMS
        : isKepalaProduksi
        ? [...NAV_ITEMS, ...KEPALA_PRODUKSI_REPORT_NAV_ITEMS]
        : NAV_ITEMS,
    [isKepalaQc, isKepalaProduksi]
  );
  const [activeTab, setActiveTab] = useState<TicketingNavTab>(() =>
    currentUser.role === 'kepala_qc' ? 'jadwal_hari_ini' : 'buka_jalur'
  );
  const [now, setNow] = useState<Date>(() => new Date());
  const [qcSamplesMap, setQcSamplesMap] = useState<QcRealisasiSamplesMap>(() =>
    loadQcRealisasiSamplesMap()
  );
  const [qcSamplesDirty, setQcSamplesDirty] = useState(false);
  const [qcSamplesLastSavedAt, setQcSamplesLastSavedAt] = useState<string | null>(null);
  const [slumpSampleReports, setSlumpSampleReports] = useState<QcSlumpSampleReport[]>(() =>
    loadQcSlumpSampleReports()
  );
  const slumpSampleReportsRef = useRef<QcSlumpSampleReport[]>(slumpSampleReports);
  slumpSampleReportsRef.current = slumpSampleReports;
  const [qcSyncStatus, setQcSyncStatus] = useState<QcSyncStatus>(DEFAULT_QC_SYNC_STATUS);
  const [isSyncingQcAndroid, setIsSyncingQcAndroid] = useState<boolean>(false);
  const [isHeaderQcSyncModalOpen, setIsHeaderQcSyncModalOpen] = useState<boolean>(false);
  const lastPublishedQcLocationsSigRef = useRef<string>('');

  const [plantConfig, setPlantConfig] = useState<TicketingPlantConfig>(() => loadTicketingPlantConfig());
  const [selectedJadwalDate, setSelectedJadwalDate] = useState<string>(() =>
    getActiveOperationalDate(loadClosedProductionSessions())
  );
  const [jadwalGroups, setJadwalGroups] = useState<JadwalGroup[]>(() => loadJadwalGroups());
  const [activeJadwalGroupId, setActiveJadwalGroupId] = useState<string>(
    () => loadJadwalGroups()[0]?.id || 'GRP-1'
  );
  const [jadwalRows, setJadwalRows] = useState<JadwalHariIniRow[]>(() =>
    loadJadwalHariIniRows(loadJadwalGroups()[0]?.id || 'GRP-1')
  );
  const [rows, setRows] = useState<BukaJalurRow[]>(() => loadBukaJalurRows());
  const [dispatches, setDispatches] = useState<TicketingDispatchRecord[]>(() => loadTicketingDispatches());
  const [realisasiDailyOverridesMap, setRealisasiDailyOverridesMap] = useState<
    Record<string, RealisasiDailyOverrides>
  >(() => loadRealisasiDailyOverridesMap());
  const [materialConversion, setMaterialConversion] = useState<MaterialConversionConfig>(() =>
    loadMaterialConversionConfig()
  );
  const [materialSheetsMap, setMaterialSheetsMap] = useState<Record<string, MaterialDailySheet>>(
    () => loadMaterialDailySheetsMap()
  );
  const [stockOpnameState, setStockOpnameState] = useState<StockOpnameState>(() =>
    loadStockOpnameState(loadTicketingPlantConfig().endpoints.map((e) => e.id))
  );
  const [closedSessions, setClosedSessions] = useState<ProductionCloseSession[]>(() =>
    loadClosedProductionSessions()
  );
  const [inFlightDispatchCount, setInFlightDispatchCount] = useState(0);

  // Toast feedback
  const [toast, setToast] = useState<{ type: 'success' | 'warning' | 'error'; text: string } | null>(null);

  // Modal konfirmasi tutup jalur (per 1 lokasi proyek saja)
  const [confirmCloseRow, setConfirmCloseRow] = useState<BukaJalurRow | null>(null);

  // Modal konfirmasi pembatalan perintah antrian (hanya untuk perintah yang belum dikonfirmasi/PROSES di HMI)
  const [confirmCancelDispatch, setConfirmCancelDispatch] = useState<{
    dispatch: TicketingDispatchRecord;
    offlineError?: string | null;
  } | null>(null);
  const [isCancellingDispatch, setIsCancellingDispatch] = useState(false);

  // Modal Scan Foto Jadwal
  const [isScanFotoOpen, setIsScanFotoOpen] = useState(false);

  // Modal Pindah Tanggal (Reschedule jadwal yang tertunda / sisa volume)
  const [rescheduleTarget, setRescheduleTarget] = useState<{
    row: JadwalHariIniRow;
    realisasiVolume: number;
  } | null>(null);

  // Status tombol Simpan per halaman agar admin yakin perubahan tersimpan
  const [jadwalDirty, setJadwalDirty] = useState(false);
  const [jadwalLastSavedAt, setJadwalLastSavedAt] = useState<string | null>(null);
  const [bukaJalurDirty, setBukaJalurDirty] = useState(false);
  const [bukaJalurLastSavedAt, setBukaJalurLastSavedAt] = useState<string | null>(null);
  const [realisasiDirty, setRealisasiDirty] = useState(false);
  const [realisasiLastSavedAt, setRealisasiLastSavedAt] = useState<string | null>(null);
  const [realisasiSubTab, setRealisasiSubTab] = useState<RealisasiSubTab>('lembar_realisasi');
  const [bhpSheetsMap, setBhpSheetsMap] = useState<BhpDailySheetsMap>(() =>
    loadBhpDailySheetsMap()
  );
  const [bhpDirty, setBhpDirty] = useState(false);
  const [bhpLastSavedAt, setBhpLastSavedAt] = useState<string | null>(null);
  const [materialDirty, setMaterialDirty] = useState(false);
  const [materialLastSavedAt, setMaterialLastSavedAt] = useState<string | null>(null);
  const [opnameDirty, setOpnameDirty] = useState(false);

  // Blangko Delivery Tiket (FM-FRP-42-00) & Antrean Popup Cetak Otomatis dari HMI
  const [blangkoLayout, setBlangkoLayout] = useState<DeliveryTicketLayoutConfig>(() =>
    loadDeliveryTicketLayout()
  );
  const [blangkoLayoutDirty, setBlangkoLayoutDirty] = useState(false);
  const [blangkoLayoutLastSavedAt, setBlangkoLayoutLastSavedAt] = useState<string | null>(null);
  const [deliveryTicketHistory, setDeliveryTicketHistory] = useState<DeliveryTicketData[]>(() =>
    loadDeliveryTicketHistory()
  );
  const [pendingDeliveryTicketQueue, setPendingDeliveryTicketQueue] = useState<DeliveryTicketData[]>([]);
  const [isDeliveryModalDismissed, setIsDeliveryModalDismissed] = useState(false);
  const [activeHmiBatches, setActiveHmiBatches] = useState<HmiActiveRunningBatch[]>([]);

  const seenHmiBatchIdsRef = useRef<Set<string>>(new Set(loadSeenHmiBatchIds()));
  const lastSeqByBpIdRef = useRef<Record<string, number>>({});
  const notifiedRejectedDispatchIdsRef = useRef<Set<string>>(new Set());
  const notifiedAcceptedDispatchIdsRef = useRef<Set<string>>(new Set());
  const ghostDispatchFirstSeenMsRef = useRef<Record<string, number>>({});
  const idleAcceptedFirstSeenMsRef = useRef<Record<string, number>>({});
  const [telegramConfig, setTelegramConfig] = useState<TicketingTelegramConfig>({
    ...DEFAULT_TICKETING_TELEGRAM_CONFIG,
    whitelist: [],
  });
  const [telegramStatus, setTelegramStatus] = useState<TicketingTelegramStatus>(
    DEFAULT_TICKETING_TELEGRAM_STATUS
  );
  const rowsRef = useRef(rows);
  const dispatchesRef = useRef(dispatches);
  const jadwalRowsRef = useRef(jadwalRows);
  const jadwalGroupsRef = useRef(jadwalGroups);
  const ticketHistoryRef = useRef(deliveryTicketHistory);
  const pendingQueueRef = useRef(pendingDeliveryTicketQueue);
  const bhpSheetsMapRef = useRef(bhpSheetsMap);
  const currentUserRef = useRef(currentUser);

  rowsRef.current = rows;
  dispatchesRef.current = dispatches;
  jadwalRowsRef.current = jadwalRows;
  jadwalGroupsRef.current = jadwalGroups;
  ticketHistoryRef.current = deliveryTicketHistory;
  pendingQueueRef.current = pendingDeliveryTicketQueue;
  bhpSheetsMapRef.current = bhpSheetsMap;
  currentUserRef.current = currentUser;

  // Catat otomatis setiap pengiriman selesai langsung ke Buku Harian Produksi (BHP) & simpan permanen
  const recordBhpAutoEntries = (entries: BhpAutoRecord[]) => {
    if (!Array.isArray(entries) || entries.length === 0) return;
    setBhpSheetsMap((prev) => {
      const { nextMap, changed } = upsertBhpAutoRecordsInMap(prev, entries);
      if (changed) {
        saveBhpDailySheetsMap(nextMap);
      }
      return nextMap;
    });
  };

  const playDeliveryTicketAlertBeep = () => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const nowT = ctx.currentTime;
      const tones = [880, 1174.66];
      tones.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, nowT + idx * 0.14);
        gain.gain.setValueAtTime(0.001, nowT + idx * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.14, nowT + idx * 0.14 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, nowT + idx * 0.14 + 0.13);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(nowT + idx * 0.14);
        osc.stop(nowT + idx * 0.14 + 0.14);
      });
      window.setTimeout(() => {
        void ctx.close().catch(() => {});
      }, 450);
    } catch {
      // Ignore audio errors
    }
  };

  // Modal pengaturan jumlah BP & IP LAN
  const [isBpConfigOpen, setIsBpConfigOpen] = useState(false);
  const [isDataVaultModalOpen, setIsDataVaultModalOpen] = useState(false);
  const [draftPlantCount, setDraftPlantCount] = useState<number>(plantConfig.plantCount);
  const [draftEndpoints, setDraftEndpoints] = useState<BpEndpointConfig[]>(plantConfig.endpoints);
  const [bpOnlineMap, setBpOnlineMap] = useState<Record<string, 'online' | 'offline' | 'checking'>>({});
  const [hmiSyncData, setHmiSyncData] = useState<HmiSyncedDayAggregate | null>(null);
  const [isSyncingHmi, setIsSyncingHmi] = useState(false);

  // Tampilkan notifikasi jika aplikasi baru saja memulihkan database secara otomatis dari Brankas Drive D:
  useEffect(() => {
    const notice = consumeAutoRecoveryNotice();
    if (notice) {
      setToast({
        type: 'success',
        text: `Pemulihan otomatis berhasil (${notice.keyCount} blok data) dari Brankas lokal: ${notice.filePath}`,
      });
    }
  }, []);

  // Live clock
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Persist jadwal groups, jadwal rows, buka jalur rows, config, dispatches, realisasi & material stock automatically
  useEffect(() => {
    saveJadwalGroups(jadwalGroups);
  }, [jadwalGroups]);

  useEffect(() => {
    saveJadwalHariIniRows(jadwalRows);
  }, [jadwalRows]);

  useEffect(() => {
    saveBukaJalurRows(rows);
  }, [rows]);

  useEffect(() => {
    saveTicketingPlantConfig(plantConfig);
  }, [plantConfig]);

  useEffect(() => {
    saveTicketingDispatches(dispatches);
  }, [dispatches]);

  useEffect(() => {
    saveRealisasiHeaderConfig(realisasiHeaderConfig);
  }, [realisasiHeaderConfig]);

  useEffect(() => {
    saveRealisasiDailyOverridesMap(realisasiDailyOverridesMap);
  }, [realisasiDailyOverridesMap]);

  useEffect(() => {
    saveMaterialConversionConfig(materialConversion);
  }, [materialConversion]);

  useEffect(() => {
    saveMaterialDailySheetsMap(materialSheetsMap);
  }, [materialSheetsMap]);

  const showToast = (type: 'success' | 'warning' | 'error', text: string) => {
    setToast({ type, text });
  };

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(t);
  }, [toast]);

  const activeBpEndpoints = useMemo(
    () => plantConfig.endpoints.filter((e) => e.enabled),
    [plantConfig.endpoints]
  );

  // =========================================================================
  // STOK MATERIAL LOKASI (KHUSUS KEPALA PRODUKSI) & SYNC ANDROID BONGKAR SEMEN
  // =========================================================================
  const activeSiteBranchName = useMemo(
    () =>
      normalizeBranchDisplayName(
        qcSyncStatus.branchName || realisasiHeaderConfig.siteName || 'BAUNG - OKI'
      ) || 'BAUNG - OKI',
    [qcSyncStatus.branchName, realisasiHeaderConfig.siteName]
  );

  const [siteMaterialState, setSiteMaterialState] = useState<SiteMaterialStockState>(() =>
    loadSiteMaterialStockState(
      normalizeBranchDisplayName(realisasiHeaderConfig.siteName || 'BAUNG - OKI') || 'BAUNG - OKI',
      plantConfig.endpoints.filter((e) => e.enabled)
    )
  );
  const siteMaterialStateRef = useRef<SiteMaterialStockState>(siteMaterialState);
  siteMaterialStateRef.current = siteMaterialState;
  const [isSyncingSiteMaterial, setIsSyncingSiteMaterial] = useState(false);
  const [siteMaterialLastSyncedAt, setSiteMaterialLastSyncedAt] = useState<string | null>(null);

  // Reload state saat cabang aktif berubah
  useEffect(() => {
    const loaded = loadSiteMaterialStockState(activeSiteBranchName, activeBpEndpoints);
    setSiteMaterialState(loaded);
    void publishSiteMaterialStateToCloudAndLan(loaded);
  }, [activeSiteBranchName, activeBpEndpoints]);

  // Persist ke localStorage setiap perubahan
  useEffect(() => {
    saveSiteMaterialStockState(siteMaterialState);
  }, [siteMaterialState]);

  // Subscribe transaksi real-time dari Android "Anggota Bongkar Semen" via Wi-Fi LAN
  useEffect(() => {
    const unsub = subscribeIncomingAndroidMaterialTransaction((incomingTx) => {
      const current = siteMaterialStateRef.current;
      const res = applyMaterialStockTransaction(current, {
        ...incomingTx,
        sourceChannel: 'ANDROID_BONGKAR_SEMEN',
      });
      if (res.ok && !res.duplicate) {
        setSiteMaterialState(res.nextState);
        setSiteMaterialLastSyncedAt(new Date().toISOString());
        void publishSiteMaterialStateToCloudAndLan(res.nextState);
        showToast(
          'success',
          `Update Android Bongkar (${incomingTx.workerName}): ${incomingTx.quantity} ${
            incomingTx.unit === 'TON' ? 'Ton' : 'm³'
          } → ${res.transaction?.targetLabel || incomingTx.targetNodeId || '-'}`
        );
      }
    });
    return unsub;
  }, []);

  const handleSyncSiteMaterialNow = async (silent = false) => {
    setIsSyncingSiteMaterial(true);
    try {
      const current = siteMaterialStateRef.current;
      const pullRes = await pullAndroidBongkarTransactions(current.branchSlug);
      let workingState = current;
      let appliedCount = 0;

      if (pullRes.ok && Array.isArray(pullRes.transactions)) {
        for (const tx of pullRes.transactions) {
          const applied = applyMaterialStockTransaction(workingState, {
            id: tx.id,
            type: tx.type,
            material: tx.material,
            quantity: tx.quantity,
            unit: tx.unit,
            sourceNodeId: tx.sourceNodeId,
            sourceLabel: tx.sourceLabel,
            targetNodeId: tx.targetNodeId,
            targetLabel: tx.targetLabel,
            vesselId: tx.vesselId,
            vesselName: tx.vesselName,
            tankNumber: tx.tankNumber,
            supplierName: tx.supplierName,
            truckPlate: tx.truckPlate,
            workerName: tx.workerName,
            sourceChannel: tx.sourceChannel || 'ANDROID_BONGKAR_SEMEN',
            notes: tx.notes,
            timestamp: tx.timestamp,
          });
          if (applied.ok && !applied.duplicate) {
            workingState = applied.nextState;
            appliedCount += 1;
          }
        }
      }

      if (appliedCount > 0) {
        setSiteMaterialState(workingState);
      }
      const pushRes = await publishSiteMaterialStateToCloudAndLan(workingState);
      setSiteMaterialLastSyncedAt(new Date().toISOString());

      if (!silent) {
        if (appliedCount > 0) {
          showToast(
            'success',
            `Sinkron berhasil: ${appliedCount} transaksi baru dari Android Bongkar Semen diterapkan.`
          );
        } else if (pushRes.cloudOk) {
          showToast(
            'success',
            `Stok Material (${workingState.branchName}) tersinkron dengan Cloud Firestore & Server LAN Android.`
          );
        } else {
          showToast(
            'success',
            `Struktur Stok Material dipublikasikan ke Server LAN lokal (Cloud belum dikonfigurasi).`
          );
        }
      }
    } finally {
      setIsSyncingSiteMaterial(false);
    }
  };

  // Auto-sync saat Kepala Produksi membuka tab Stok Material
  useEffect(() => {
    if (activeTab === 'stok_material') {
      void handleSyncSiteMaterialNow(true);
    }
  }, [activeTab]);

  // Hitung stok material langsung dari halaman Ticketing (Pemakaian Material & Stok)
  // untuk ditampilkan secara read-only pada denah "Stok Material" Kepala Produksi
  const ticketingLiveStock: TicketingLiveStockSnapshot = useMemo(() => {
    const computeSheetClosing = (
      sheet: MaterialDailySheet | undefined
    ): { pasirM3: number; batuM3: number; semenKg: number } | null => {
      if (!sheet) return null;
      const base = computePrevDayClosingStock(sheet, materialConversion);
      const hasOverride =
        sheet.stokAkhirAktualOverride &&
        (sheet.stokAkhirAktualOverride.pasirM3 !== undefined ||
          sheet.stokAkhirAktualOverride.batuM3 !== undefined ||
          sheet.stokAkhirAktualOverride.semenKg !== undefined);
      if (!base && !hasOverride) return null;

      const pickVal = (
        overrideRaw: string | undefined,
        aktualRaw: string | undefined,
        kartuRaw: string | undefined,
        awalAktualRaw: string | undefined
      ): number => {
        if (overrideRaw !== undefined && overrideRaw.trim() !== '') {
          return Math.max(0, roundMat2(parseMaterialNum(overrideRaw)));
        }
        const aVal = parseMaterialNum(aktualRaw);
        const kVal = parseMaterialNum(kartuRaw);
        const hasAwalAktual = Boolean(awalAktualRaw && awalAktualRaw.trim() !== '');
        if (hasAwalAktual || aVal > 0) {
          return Math.max(0, roundMat2(aVal));
        }
        return Math.max(0, roundMat2(kVal));
      };

      const pasirM3 = pickVal(
        sheet.stokAkhirAktualOverride?.pasirM3,
        base?.aktual.pasirM3,
        base?.kartu.pasirM3,
        sheet.stokAwalAktual.pasirM3
      );
      const batuM3 = pickVal(
        sheet.stokAkhirAktualOverride?.batuM3,
        base?.aktual.batuM3,
        base?.kartu.batuM3,
        sheet.stokAwalAktual.batuM3
      );
      const semenKg = pickVal(
        sheet.stokAkhirAktualOverride?.semenKg,
        base?.aktual.semenKg,
        base?.kartu.semenKg,
        sheet.stokAwalAktual.semenKg
      );
      return { pasirM3, batuM3, semenKg };
    };

    const selectedSheet = materialSheetsMap[selectedJadwalDate];
    const fromSelected = computeSheetClosing(selectedSheet);
    if (fromSelected) {
      return {
        pasirM3: fromSelected.pasirM3,
        batuM3: fromSelected.batuM3,
        semenKg: fromSelected.semenKg,
        semenTon: roundMat2(fromSelected.semenKg / 1000),
        sourceDate: selectedJadwalDate,
        hasData: true,
      };
    }

    const sortedDates = Object.keys(materialSheetsMap).sort((a, b) => b.localeCompare(a));
    const orderedCandidates = [
      ...sortedDates.filter((d) => d <= selectedJadwalDate),
      ...sortedDates.filter((d) => d > selectedJadwalDate),
    ];
    for (const d of orderedCandidates) {
      const res = computeSheetClosing(materialSheetsMap[d]);
      if (res) {
        return {
          pasirM3: res.pasirM3,
          batuM3: res.batuM3,
          semenKg: res.semenKg,
          semenTon: roundMat2(res.semenKg / 1000),
          sourceDate: d,
          hasData: true,
        };
      }
    }

    return {
      pasirM3: 0,
      batuM3: 0,
      semenKg: 0,
      semenTon: 0,
      sourceDate: null,
      hasData: false,
    };
  }, [materialSheetsMap, selectedJadwalDate, materialConversion]);

  const handleSyncHmiLiveSilos = async (overwriteCurrent: boolean) => {
    setIsSyncingSiteMaterial(true);
    try {
      const res = await fetchHmiLiveSiloSnapshots(siteMaterialStateRef.current.branchName);
      if (!res.ok) {
        showToast('warning', res.error || 'Belum ada data silo HMI Live dari Cloud Firestore.');
        return;
      }
      if (res.snapshots.length === 0) {
        showToast(
          'warning',
          `Belum ditemukan data live silo HMI untuk cabang ${siteMaterialStateRef.current.branchName} di Cloud.`
        );
        return;
      }
      const merged = mergeHmiLiveSiloSnapshots(
        siteMaterialStateRef.current,
        res.snapshots,
        overwriteCurrent
      );
      setSiteMaterialState(merged.nextState);
      if (overwriteCurrent) {
        void publishSiteMaterialStateToCloudAndLan(merged.nextState);
      }
      showToast(
        'success',
        overwriteCurrent
          ? `${merged.matchedCount} silo BP berhasil disamakan dengan pembacaan HMI Live.`
          : `Pembacaan HMI Live dimuat pada ${merged.matchedCount} silo BP sebagai referensi.`
      );
    } finally {
      setIsSyncingSiteMaterial(false);
    }
  };

  // Sinkronisasi LAN dua arah dengan seluruh PC HMI (BP#1, BP#2, BP#3...)
  // Menarik data produksi nyata: Volume Realisasi, Produksi M³, Job Mix vs Aktual, dan Deviasi Operator yang login
  const syncFromHmiLan = async (
    targetDate: string = selectedJadwalDate,
    silent = true,
    customEndpoints?: BpEndpointConfig[]
  ) => {
    const targets = customEndpoints || activeBpEndpoints;
    if (targets.length === 0) return;

    setIsSyncingHmi(true);
    try {
      const agg = await fetchAllPlantsDailySummary(targets, targetDate);

      // 1. Update status online/offline tiap BP
      const nextStatus: Record<string, 'online' | 'offline' | 'checking'> = {};
      agg.onlineBpIds.forEach((id) => {
        nextStatus[id] = 'online';
      });
      agg.offlineBpIds.forEach((id) => {
        nextStatus[id] = 'offline';
      });
      setBpOnlineMap((prev) => ({ ...prev, ...nextStatus }));
      setHmiSyncData(agg);

      // 1b. Sinkronkan status perintah loading dari HMI (ACCEPTED / REJECTED / COMPLETED)
      if (agg.dispatchStatuses && agg.dispatchStatuses.length > 0) {
        applyHmiDispatchStatuses(agg.dispatchStatuses);
      }

      // 2. Sinkronkan Volume Terkirim / Realisasi nyata ke Buka Jalur (dan otomatis ke Jadwal Hari Ini)
      // Prioritas 1: cocokkan langsung by jalurId (100% akurat meski nama resep HMI berbeda)
      // Prioritas 2: cocokkan pelanggan + lokasi + mutu
      // Prioritas 3: fallback pelanggan + lokasi jika hanya ada 1 baris aktif untuk lokasi tersebut
      const hasByJalurId = Object.keys(agg.byJalurIdTotals || {}).length > 0;
      const hasCustomerTotals = agg.customerLocationTotals.length > 0;
      const hasSimpleTotals = Object.keys(agg.customerLocationSimpleTotals || {}).length > 0;

      if (hasByJalurId || hasCustomerTotals || hasSimpleTotals) {
        const volByKey = new Map<string, number>();
        for (const c of agg.customerLocationTotals) {
          volByKey.set(buildCustomerMatchKey(c.pelanggan, c.lokasi, c.mutuBeton), c.volume);
        }
        setRows((prev) => {
          const simpleKeyCounts = new Map<string, number>();
          for (const r of prev) {
            if (r.operationalDate !== targetDate && r.status !== 'OPEN') continue;
            const sk = buildCustomerLocationSimpleKey(r.namaKontraktor, r.lokasiProyek);
            simpleKeyCounts.set(sk, (simpleKeyCounts.get(sk) || 0) + 1);
          }

          let changed = false;
          const next = prev.map((r) => {
            // Izinkan sinkron pada baris tanggal terpilih ATAU baris yang masih OPEN (antisipasi beda tanggal PC/Laptop)
            if (r.operationalDate !== targetDate && r.status !== 'OPEN') return r;

            const candidateVols: number[] = [];
            const byIdVol = agg.byJalurIdTotals?.[r.id];
            if (byIdVol !== undefined && byIdVol > 0) {
              candidateVols.push(byIdVol);
            }
            const exactKey = buildCustomerMatchKey(r.namaKontraktor, r.lokasiProyek, r.mutuBeton);
            const exactVol = volByKey.get(exactKey);
            if (exactVol !== undefined && exactVol > 0) {
              candidateVols.push(exactVol);
            }
            const simpleKey = buildCustomerLocationSimpleKey(r.namaKontraktor, r.lokasiProyek);
            if ((simpleKeyCounts.get(simpleKey) || 0) === 1) {
              const simpleVol = agg.customerLocationSimpleTotals?.[simpleKey];
              if (simpleVol !== undefined && simpleVol > 0) {
                candidateVols.push(simpleVol);
              }
            }

            const hmiVol = candidateVols.length > 0 ? roundMat2(Math.max(...candidateVols)) : undefined;
            const currentVol = roundMat2(Number(r.terkirimVolume) || 0);

            if (hmiVol !== undefined && Math.abs(hmiVol - currentVol) > 1e-6) {
              // Untuk baris OPEN jangan pernah menurunkan angka Terkirim yang sudah tercatat (antisipasi beda tanggal / jeda arsip / lintas tengah malam)
              if (hmiVol > currentVol || (r.status !== 'OPEN' && r.operationalDate === targetDate)) {
                changed = true;
                return { ...r, terkirimVolume: hmiVol };
              }
            }
            return r;
          });
          if (changed) saveBukaJalurRows(next);
          return changed ? next : prev;
        });
      }

      // 3. Sinkronkan Job Mix, Aktual Pemakaian & Deviasi Operator yang login ke Pemakaian Material & Stok
      if (agg.totalBatches > 0) {
        const targetBpIds = targets.map((b) => b.id);
        setMaterialSheetsMap((prev) => {
          const baseSheet =
            prev[targetDate] || createEmptyMaterialDailySheet(targetDate, targetBpIds);

          // Bangun ulang baris per BP yang online & memiliki batch (BP offline tetap mempertahankan input manual)
          const mergedUsageRows: MaterialUsageRow[] = [];
          for (const bpId of targetBpIds) {
            const hmiRows = agg.usageRowsByBpId[bpId];
            if (hmiRows && hmiRows.length > 0) {
              mergedUsageRows.push(...hmiRows);
              // Pastikan minimal 4 baris per BP agar tampilan tabel Excel tetap seragam
              const padCount = Math.max(0, 4 - hmiRows.length);
              for (let i = 0; i < padCount; i++) {
                mergedUsageRows.push(createEmptyMaterialUsageRow(bpId, `-pad${i}`));
              }
            } else {
              const existingBpRows = baseSheet.usageRows.filter((r) => r.bpId === bpId);
              if (existingBpRows.length > 0) {
                mergedUsageRows.push(...existingBpRows);
              } else {
                for (let i = 0; i < 4; i++) {
                  mergedUsageRows.push(createEmptyMaterialUsageRow(bpId, `-e${i}`));
                }
              }
            }
          }

          // Bangun daftar deviasi operator yang login & bertugas dari seluruh BP
          let mergedOperators: OperatorDeviationRow[] = baseSheet.operators;
          if (agg.consolidatedOperators.length > 0) {
            mergedOperators = agg.consolidatedOperators.map((op) => {
              const pctStr =
                op.deviasiNonAirPct !== null
                  ? `${op.deviasiNonAirPct > 0 ? '+' : ''}${formatNumberId(op.deviasiNonAirPct)}%`
                  : '0%';
              return {
                id: `OP-HMI-${op.operatorName.replace(/\s+/g, '_')}`,
                nama: op.operatorName,
                bpId: op.bpIds.length === 1 ? op.bpIds[0] : '',
                deviasiPct: pctStr,
              };
            });
          }

          const updatedSheet: MaterialDailySheet = {
            ...baseSheet,
            usageRows: mergedUsageRows,
            operators: mergedOperators,
          };
          const nextMap = { ...prev, [targetDate]: updatedSheet };
          saveMaterialDailySheetsMap(nextMap);
          return nextMap;
        });
      }

      if (!silent) {
        if (agg.onlineBpIds.length === 0) {
          showToast(
            'warning',
            `Belum ada PC HMI yang merespons di LAN (${targets.length} BP dicek). Pastikan aplikasi HMI berjalan dan alamat IP pada tombol "${plantConfig.plantCount} BP LAN" sudah benar.`
          );
        } else if (agg.totalBatches === 0) {
          showToast(
            'success',
            `Terhubung ke ${agg.onlineBpIds.length}/${targets.length} PC HMI. Belum ada data selesai mixing untuk tanggal ${formatDateIdShort(targetDate)}.`
          );
        } else {
          showToast(
            'success',
            `Sinkron LAN berhasil dari ${agg.onlineBpIds.length}/${targets.length} BP: ${agg.totalBatches} batch (${formatNumberId(agg.totalVolume)} m³), ${agg.consolidatedOperators.length} operator tercatat otomatis.`
          );
        }
      }
    } finally {
      setIsSyncingHmi(false);
    }
  };

  // Sinkron otomatis saat tanggal / konfigurasi BP berubah, plus polling berkala setiap 15 detik
  useEffect(() => {
    void syncFromHmiLan(selectedJadwalDate, true);
    const interval = window.setInterval(() => {
      void syncFromHmiLan(selectedJadwalDate, true);
    }, 15000);
    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedJadwalDate, plantConfig.endpoints]);

  // Sinkronkan status perintah dari HMI (ACCEPTED / REJECTED / COMPLETED)
  // Jika operator HMI menolak perintah, otomatis dibatalkan di Ticketing & kuota Sisa Request kembali utuh
  const applyHmiDispatchStatuses = (statuses: HmiDispatchStatusEvent[]) => {
    if (!Array.isArray(statuses) || statuses.length === 0) return;
    const statusById = new Map<string, HmiDispatchStatusEvent>();
    for (const st of statuses) {
      if (st && st.dispatchId) {
        statusById.set(st.dispatchId, st);
      }
    }
    if (statusById.size === 0) return;

    const newlyRejectedToasts: string[] = [];
    const telegramNotifications: string[] = [];
    setDispatches((prev) => {
      let changed = false;
      const next = prev.map((d) => {
        const st = statusById.get(d.id);
        if (!st) return d;
        if (d.hmiStatus === st.status) return d;
        // Jangan pernah mengembalikan perintah yang sudah selesai/dibatalkan ke status aktif (PENDING_HMI / ACCEPTED)
        if (
          (d.hmiStatus === 'COMPLETED' || d.hmiStatus === 'REJECTED') &&
          (st.status === 'PENDING_HMI' || st.status === 'ACCEPTED')
        ) {
          return d;
        }
        changed = true;

        if (st.status === 'REJECTED') {
          const isStoppedAtHmi = /stop/i.test(st.reason || '');
          if (!notifiedRejectedDispatchIdsRef.current.has(d.id)) {
            notifiedRejectedDispatchIdsRef.current.add(d.id);
            newlyRejectedToasts.push(
              isStoppedAtHmi
                ? `Perintah loading ${formatNumberId(d.volume)} m³ (${d.lokasiProyek}) DIBATALKAN karena operator ${st.bpLabel} menekan tombol STOP — status & kuota Sisa Request dikembalikan.`
                : `Perintah loading ${formatNumberId(d.volume)} m³ (${d.lokasiProyek}) DITOLAK operator ${st.bpLabel} — otomatis dibatalkan & kuota Sisa Request dikembalikan.`
            );
            telegramNotifications.push(
              isStoppedAtHmi
                ? `🛑 [${st.bpLabel}] PERINTAH DIBATALKAN (TOMBOL STOP HMI)\n• Lokasi: ${d.lokasiProyek} (${d.namaKontraktor})\n• Mutu: ${d.mutuBeton} • Volume: ${formatNumberId(d.volume)} m³\n• Status dilepas & kuota Sisa Request kembali utuh.`
                : `⛔ [${st.bpLabel}] PERINTAH DITOLAK OPERATOR HMI\n• Lokasi: ${d.lokasiProyek} (${d.namaKontraktor})\n• Mutu: ${d.mutuBeton} • Volume: ${formatNumberId(d.volume)} m³\n• Status dilepas & kuota Sisa Request kembali utuh.`
            );
          }
          return {
            ...d,
            hmiStatus: 'REJECTED' as const,
            rejectedAt: st.updatedAt || new Date().toISOString(),
            deliveryNote: isStoppedAtHmi
              ? `DIBATALKAN — Operator ${st.bpLabel} menekan tombol STOP`
              : `DIBATALKAN — ${st.reason || `Ditolak operator ${st.bpLabel}`}`,
          };
        }

        if (st.status === 'COMPLETED') {
          return {
            ...d,
            hmiStatus: 'COMPLETED' as const,
            deliveryNote: `Selesai mixing di ${st.bpLabel}`,
          };
        }

        if (st.status === 'ACCEPTED') {
          if (!notifiedAcceptedDispatchIdsRef.current.has(d.id)) {
            notifiedAcceptedDispatchIdsRef.current.add(d.id);
            telegramNotifications.push(
              `⚙️ [${st.bpLabel}] PROSES PRODUKSI DIMULAI\n• Lokasi: ${d.lokasiProyek} (${d.namaKontraktor})\n• Mutu: ${d.mutuBeton} • Volume: ${formatNumberId(d.volume)} m³\n• Status Ticketing: PROSES`
            );
          }
          return {
            ...d,
            hmiStatus: 'ACCEPTED' as const,
            deliveryNote: `Sedang diproses di ${st.bpLabel}`,
          };
        }

        return { ...d, hmiStatus: st.status };
      });

      if (changed) saveTicketingDispatches(next);
      return changed ? next : prev;
    });

    if (newlyRejectedToasts.length > 0) {
      showToast('warning', newlyRejectedToasts[0]);
    }
    for (const msg of telegramNotifications) {
      void broadcastTicketingTelegramAlert(msg);
    }
  };

  // Rekonsiliasi perintah menggantung (ghost PROSES / PENDING) terhadap HMI yang sedang ONLINE:
  // - Jika HMI sudah menyelesaikan batch (ada di todayLoads/liveLoads) -> tandai COMPLETED
  // - Jika HMI ONLINE (mis. setelah restart/reload) tidak lagi menyimpan dispatchId tersebut >= 5 dtk -> lepas otomatis
  // - Jika dispatch berstatus ACCEPTED namun HMI ONLINE terkonfirmasi STANDBY (isRunning=false & tanpa batch aktif) >= 10 dtk -> lepas otomatis
  // Tidak pernah menyentuh BP yang sedang OFFLINE agar aman untuk operasi offline-first.
  const reconcileStaleDispatchesWithOnlineHmi = (params: {
    onlineBpIds: string[];
    runningBpIds: string[];
    dispatchStatuses: HmiDispatchStatusEvent[];
    activeRunningBatches: HmiActiveRunningBatch[];
    completedDispatchIdsFromToday: Set<string>;
  }) => {
    const {
      onlineBpIds,
      runningBpIds,
      dispatchStatuses,
      activeRunningBatches,
      completedDispatchIdsFromToday,
    } = params;
    if (onlineBpIds.length === 0) return;

    const onlineBpSet = new Set(onlineBpIds);
    const runningBpSet = new Set(runningBpIds);
    const statusById = new Map<string, HmiDispatchStatusEvent>();
    for (const st of dispatchStatuses) {
      if (st && st.dispatchId) statusById.set(st.dispatchId, st);
    }
    const activeBatchDispatchIds = new Set(
      activeRunningBatches.map((b) => b.dispatchId).filter(Boolean)
    );
    const activeBatchBpIds = new Set(activeRunningBatches.map((b) => b.bpId).filter(Boolean));

    const nowMs = Date.now();
    const completedIds = new Set<string>();
    const autoReleasedById = new Map<string, { note: string; toast: string; jalurId: string }>();
    const snapshot = dispatchesRef.current;

    for (const d of snapshot) {
      if (
        d.deliveryState !== 'SENT_LAN' ||
        d.hmiStatus === 'COMPLETED' ||
        d.hmiStatus === 'REJECTED'
      ) {
        delete ghostDispatchFirstSeenMsRef.current[d.id];
        delete idleAcceptedFirstSeenMsRef.current[d.id];
        continue;
      }

      // Hanya rekonsiliasi perintah untuk mesin BP yang saat ini benar-benar ONLINE
      if (!onlineBpSet.has(d.batchTujuan)) {
        continue;
      }

      // 1) Sudah tercatat di riwayat batch selesai HMI hari ini -> langsung tandai COMPLETED
      if (completedDispatchIdsFromToday.has(d.id)) {
        delete ghostDispatchFirstSeenMsRef.current[d.id];
        delete idleAcceptedFirstSeenMsRef.current[d.id];
        completedIds.add(d.id);
        continue;
      }

      // 2) Benar-benar sedang berjalan di HMI -> reset seluruh timer grace
      if (activeBatchDispatchIds.has(d.id)) {
        delete ghostDispatchFirstSeenMsRef.current[d.id];
        delete idleAcceptedFirstSeenMsRef.current[d.id];
        continue;
      }

      const sentAtMs = Date.parse(d.sentAt || '') || 0;
      const ageMs = sentAtMs > 0 ? nowMs - sentAtMs : 60_000;
      const hmiSt = statusById.get(d.id);

      // 3) Perintah tidak ada lagi di memori HMI yang ONLINE (mis. HMI baru restart/reload)
      if (!hmiSt) {
        delete idleAcceptedFirstSeenMsRef.current[d.id];
        if (ageMs >= 10_000) {
          const firstSeen = ghostDispatchFirstSeenMsRef.current[d.id] || nowMs;
          ghostDispatchFirstSeenMsRef.current[d.id] = firstSeen;
          if (nowMs - firstSeen >= 5_000) {
            delete ghostDispatchFirstSeenMsRef.current[d.id];
            autoReleasedById.set(d.id, {
              jalurId: d.jalurId,
              note: `Dilepas otomatis — perintah tidak ada lagi di HMI ${d.batchLabel} (Standby / Restart)`,
              toast: `Status perintah ${formatNumberId(d.volume)} m³ (${d.lokasiProyek}) di ${d.batchLabel} dilepas otomatis karena HMI dalam kondisi Standby / baru dimulai ulang.`,
            });
          }
        }
        continue;
      }

      delete ghostDispatchFirstSeenMsRef.current[d.id];

      // 4) Berstatus ACCEPTED di Ticketing/HMI, namun HMI ONLINE terkonfirmasi STANDBY (tidak sedang mixing)
      const isMarkedAccepted = d.hmiStatus === 'ACCEPTED' || hmiSt.status === 'ACCEPTED';
      const isBpStandby =
        !runningBpSet.has(d.batchTujuan) && !activeBatchBpIds.has(d.batchTujuan);
      if (isMarkedAccepted && isBpStandby && ageMs >= 15_000) {
        const firstSeen = idleAcceptedFirstSeenMsRef.current[d.id] || nowMs;
        idleAcceptedFirstSeenMsRef.current[d.id] = firstSeen;
        if (nowMs - firstSeen >= 10_000) {
          delete idleAcceptedFirstSeenMsRef.current[d.id];
          autoReleasedById.set(d.id, {
            jalurId: d.jalurId,
            note: `Dilepas otomatis — HMI ${d.batchLabel} dalam kondisi Standby tanpa proses berjalan`,
            toast: `Status PROSES menggantung (${formatNumberId(d.volume)} m³ • ${d.lokasiProyek}) dilepas otomatis karena ${d.batchLabel} dalam kondisi Standby.`,
          });
        }
        continue;
      }

      delete idleAcceptedFirstSeenMsRef.current[d.id];
    }

    if (completedIds.size === 0 && autoReleasedById.size === 0) return;

    const nowIso = new Date(nowMs).toISOString();
    setDispatches((prev) => {
      let changed = false;
      const next = prev.map((d) => {
        if (completedIds.has(d.id) && d.hmiStatus !== 'COMPLETED') {
          changed = true;
          return {
            ...d,
            hmiStatus: 'COMPLETED' as const,
            deliveryNote: `Selesai mixing di ${d.batchLabel}`,
          };
        }
        const rel = autoReleasedById.get(d.id);
        if (rel && d.hmiStatus !== 'COMPLETED' && d.hmiStatus !== 'REJECTED') {
          changed = true;
          return {
            ...d,
            hmiStatus: 'REJECTED' as const,
            rejectedAt: nowIso,
            deliveryNote: rel.note,
          };
        }
        return d;
      });
      if (changed) saveTicketingDispatches(next);
      return changed ? next : prev;
    });

    if (autoReleasedById.size > 0) {
      const decrementCountByJalurId = new Map<string, number>();
      let firstToast = '';
      for (const rel of autoReleasedById.values()) {
        if (!firstToast) firstToast = rel.toast;
        decrementCountByJalurId.set(
          rel.jalurId,
          (decrementCountByJalurId.get(rel.jalurId) || 0) + 1
        );
      }
      setRows((prev) => {
        let changed = false;
        const next = prev.map((r) => {
          const dec = decrementCountByJalurId.get(r.id);
          if (!dec) return r;
          changed = true;
          return {
            ...r,
            dispatchCount: Math.max(0, (r.dispatchCount || 0) - dec),
          };
        });
        if (changed) saveBukaJalurRows(next);
        return changed ? next : prev;
      });
      if (firstToast) showToast('warning', firstToast);
    }
  };

  const normMatchText = (v: string | undefined): string =>
    String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');

  const doesActiveHmiBatchMatchRow = (batch: HmiActiveRunningBatch, row: BukaJalurRow): boolean => {
    if (batch.jalurId && batch.jalurId === row.id) return true;
    const bPel = normMatchText(batch.pelanggan);
    const bLok = normMatchText(batch.lokasi);
    const rPel = normMatchText(row.namaKontraktor);
    const rLok = normMatchText(row.lokasiProyek);
    if (!bPel || !bLok || !rPel || !rLok) return false;
    if (bPel !== rPel || bLok !== rLok) return false;
    if (row.status !== 'OPEN') return false;
    const bMutu = normalizeHmiMutuBeton(batch.mutuBeton);
    const rMutu = normalizeHmiMutuBeton(row.mutuBeton);
    return !bMutu || !rMutu || bMutu === rMutu;
  };

  const isActiveBatchTrackedInDispatches = (batch: HmiActiveRunningBatch): boolean => {
    if (!batch.dispatchId) return false;
    return dispatches.some(
      (d) =>
        d.id === batch.dispatchId &&
        d.deliveryState === 'SENT_LAN' &&
        d.hmiStatus !== 'COMPLETED' &&
        d.hmiStatus !== 'REJECTED'
    );
  };

  // Hitung kuota volume kumulatif per baris Buka Jalur agar total perintah tidak pernah melebihi Volume Request
  // (termasuk loading mandiri HMI yang sedang berjalan saat ini!)
  const getRowQuotaMetrics = (row: BukaJalurRow) => {
    const volumeRequest = parseFloat(String(row.estimasiVolume).replace(',', '.')) || 0;
    const terkirim = roundMat2(Number(row.terkirimVolume) || 0);
    const activeInFlightDispatches = dispatches.filter(
      (d) =>
        d.jalurId === row.id &&
        d.deliveryState === 'SENT_LAN' &&
        d.hmiStatus !== 'REJECTED' &&
        d.hmiStatus !== 'COMPLETED'
    );
    const activeTicketingPendingVol = roundMat2(
      activeInFlightDispatches.reduce((sum, d) => sum + (Number(d.volume) || 0), 0)
    );
    const activeHmiIndependentVol = roundMat2(
      activeHmiBatches
        .filter(
          (b) => doesActiveHmiBatchMatchRow(b, row) && !isActiveBatchTrackedInDispatches(b)
        )
        .reduce((sum, b) => sum + (Number(b.volume) || 0), 0)
    );

    // Hindari penghitungan ganda maupun "Antre" hantu dari perintah lama yang sudah selesai/berhenti parsial:
    // - terkirim mencakup semua batch selesai aktual (baik perintah Ticketing maupun loading mandiri HMI)
    // - activeTicketingPendingVol mencakup perintah Ticketing yang benar-benar masih PENDING_HMI / ACCEPTED
    // - activeHmiIndependentVol mencakup loading mandiri HMI yang SEDANG berjalan untuk lokasi ini
    const pendingAtHmiVolume = roundMat2(activeTicketingPendingVol + activeHmiIndependentVol);
    const committedVolume = roundMat2(terkirim + pendingAtHmiVolume);
    const sisaRequest = roundMat2(Math.max(0, volumeRequest - terkirim));
    const sisaBisaDikirim = roundMat2(Math.max(0, volumeRequest - committedVolume));
    return {
      volumeRequest,
      terkirim,
      committedVolume,
      pendingAtHmiVolume,
      activeHmiIndependentVol,
      sisaRequest,
      sisaBisaDikirim,
    };
  };

  // Hitung status proses & jumlah antrian aktif untuk 1 baris Buka Jalur (Pending / Proses + Antrian)
  // Otomatis menampilkan PROSES apabila HMI sedang melakukan loading lokasi ini (termasuk loading mandiri HMI!)
  const getRowDispatchQueueMetrics = (row: BukaJalurRow) => {
    const active = dispatches.filter(
      (d) =>
        d.jalurId === row.id &&
        d.deliveryState === 'SENT_LAN' &&
        d.hmiStatus !== 'COMPLETED' &&
        d.hmiStatus !== 'REJECTED'
    );
    const matchedRunningBatches = activeHmiBatches.filter((b) =>
      doesActiveHmiBatchMatchRow(b, row)
    );
    const runningDispatchIds = new Set(
      matchedRunningBatches.map((b) => b.dispatchId).filter(Boolean)
    );
    const independentRunningBatches = matchedRunningBatches.filter(
      (b) => !isActiveBatchTrackedInDispatches(b)
    );

    const dispatchProsesCount = active.filter(
      (d) => d.hmiStatus === 'ACCEPTED' || runningDispatchIds.has(d.id)
    ).length;
    const cancellablePendingDispatches = active.filter(
      (d) => d.hmiStatus !== 'ACCEPTED' && !runningDispatchIds.has(d.id)
    );
    const pendingCount = cancellablePendingDispatches.length;
    const prosesCount = dispatchProsesCount + independentRunningBatches.length;
    const totalActiveCount = prosesCount + pendingCount;
    const statusLabel: 'PROSES' | 'PENDING' | '-' =
      prosesCount > 0 ? 'PROSES' : pendingCount > 0 ? 'PENDING' : '-';
    // Jika ada yang sedang PROSES -> semua PENDING menjadi Antrian (0 atau 1).
    // Jika belum ada PROSES tapi ada PENDING -> perintah pertama adalah status PENDING, sisanya di Antrian.
    const antrianDisplayCount =
      prosesCount > 0 ? pendingCount : Math.max(0, pendingCount - 1);

    return {
      prosesCount,
      pendingCount,
      totalActiveCount,
      statusLabel,
      antrianDisplayCount,
      independentRunningBatches,
      cancellablePendingDispatches,
    };
  };

  // Hitung total perintah aktif pada 1 mesin Batching Plant tujuan (maksimal 2: 1 Proses + 1 Antrian)
  // Termasuk loading mandiri yang sedang berjalan di mesin BP tersebut
  const getBpDispatchQueueMetrics = (bpId: string) => {
    const active = dispatches.filter(
      (d) =>
        d.batchTujuan === bpId &&
        d.deliveryState === 'SENT_LAN' &&
        d.hmiStatus !== 'COMPLETED' &&
        d.hmiStatus !== 'REJECTED'
    );
    const runningOnBp = activeHmiBatches.filter((b) => b.bpId === bpId);
    const runningDispatchIds = new Set(runningOnBp.map((b) => b.dispatchId).filter(Boolean));
    const independentRunningOnBp = runningOnBp.filter(
      (b) => !isActiveBatchTrackedInDispatches(b)
    );

    const dispatchProsesCount = active.filter(
      (d) => d.hmiStatus === 'ACCEPTED' || runningDispatchIds.has(d.id)
    ).length;
    const pendingCount = active.filter(
      (d) => d.hmiStatus !== 'ACCEPTED' && !runningDispatchIds.has(d.id)
    ).length;
    const prosesCount = dispatchProsesCount + independentRunningOnBp.length;
    const totalActiveCount = prosesCount + pendingCount;
    const antrianDisplayCount =
      prosesCount > 0 ? pendingCount : Math.max(0, pendingCount - 1);
    return {
      prosesCount,
      pendingCount,
      totalActiveCount,
      antrianDisplayCount,
    };
  };

  // Ringkasan global proses produksi aktif & antrian di seluruh mesin HMI (untuk interlock Tutup Jalur)
  const globalActiveOrderMetrics = useMemo(() => {
    const activeDispatches = dispatches.filter(
      (d) =>
        d.deliveryState === 'SENT_LAN' &&
        d.hmiStatus !== 'COMPLETED' &&
        d.hmiStatus !== 'REJECTED'
    );
    const runningDispatchIds = new Set(
      activeHmiBatches.map((b) => b.dispatchId).filter(Boolean)
    );
    const independentRunning = activeHmiBatches.filter(
      (b) =>
        !b.dispatchId ||
        !activeDispatches.some((d) => d.id === b.dispatchId)
    );
    const prosesDispatchCount = activeDispatches.filter(
      (d) => d.hmiStatus === 'ACCEPTED' || runningDispatchIds.has(d.id)
    ).length;
    const queuedDispatchCount = activeDispatches.filter(
      (d) => d.hmiStatus !== 'ACCEPTED' && !runningDispatchIds.has(d.id)
    ).length;
    const totalActiveProsesCount = prosesDispatchCount + independentRunning.length;
    const totalActiveQueuedCount = queuedDispatchCount;
    return {
      totalActiveProsesCount,
      totalActiveQueuedCount,
      totalActiveCount: totalActiveProsesCount + totalActiveQueuedCount,
    };
  }, [dispatches, activeHmiBatches]);

  // Sinkronkan daftar "Buka Jalur" aktif (status === OPEN) beserta Sisa Request terkini ke seluruh PC HMI
  // agar operator di modal Konfigurasi Batch HMI hanya memilih Pelanggan & Lokasi dari Buka Jalur aktif
  useEffect(() => {
    if (isReadOnly || activeBpEndpoints.length === 0) return;
    const timer = window.setTimeout(() => {
      const openPayload: ActiveBukaJalurSyncItem[] = rows
        .filter((r) => r.status === 'OPEN')
        .map((r) => {
          const q = getRowQuotaMetrics(r);
          return {
            id: r.id,
            noUrut: r.noUrut,
            namaJalur: r.namaJalur || '',
            mutuBeton: normalizeHmiMutuBeton(r.mutuBeton),
            slump: r.slump || '',
            estimasiVolume: q.volumeRequest,
            volumeRequest: q.volumeRequest,
            terkirimVolume: q.terkirim,
            pendingAtHmiVolume: q.pendingAtHmiVolume,
            sisaRequest: q.sisaRequest,
            sisaBisaDikirim: q.sisaBisaDikirim,
            namaKontraktor: r.namaKontraktor || '',
            lokasiProyek: r.lokasiProyek || '',
            operationalDate: r.operationalDate,
            status: 'OPEN',
          };
        });
      void pushActiveJalursToHmiPlants(activeBpEndpoints, openPayload, 2000);
    }, 250);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReadOnly, rows, dispatches, activeHmiBatches, activeBpEndpoints, hmiSyncData?.syncedAt]);

  // Polling cepat (2,5 detik) untuk mendeteksi:
  // 1) Setiap siklus mixing selesai dari seluruh PC HMI -> langsung update Terkirim & popup Surat Jalan
  // 2) Status perintah loading (DITERIMA / DITOLAK operator HMI) -> otomatis batalkan & kembalikan Sisa Request
  useEffect(() => {
    let isCancelled = false;
    let isBusy = false;

    const normText = (v: string | undefined): string =>
      String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');

    const pollCompletedLoads = async () => {
      if (isCancelled || isBusy || activeBpEndpoints.length === 0) return;
      isBusy = true;
      try {
        const todayIso = getTodayOperationalDate();
        const {
          liveLoads,
          todayLoads,
          latestSeqByBpId,
          dispatchStatuses,
          activeRunningBatches,
          onlineBpIds,
          runningBpIds,
        } = await fetchCompletedLoadsFromPlants(
          activeBpEndpoints,
          lastSeqByBpIdRef.current,
          todayIso,
          1800
        );
        if (isCancelled) return;

        // Perbarui status batch yang sedang berjalan di seluruh PC HMI secara real-time
        // (agar loading mandiri HMI langsung berstatus PROSES & mengunci sisa kuota di Ticketing)
        setActiveHmiBatches(activeRunningBatches);

        // Perbarui kursor nomor urut (seq) milik HMI per BP (100% kebal beda jam PC vs Laptop)
        lastSeqByBpIdRef.current = { ...lastSeqByBpIdRef.current, ...latestSeqByBpId };

        if (onlineBpIds.length > 0) {
          setBpOnlineMap((prev) => {
            let changed = false;
            const next = { ...prev };
            for (const id of onlineBpIds) {
              if (next[id] !== 'online') {
                next[id] = 'online';
                changed = true;
              }
            }
            return changed ? next : prev;
          });
        }

        // Proses status penolakan/penerimaan/selesai operator HMI secara real-time (2,5 detik)
        if (dispatchStatuses.length > 0) {
          applyHmiDispatchStatuses(dispatchStatuses);
        }

        // Rekonsiliasi status menggantung (PROSES / PENDING hantu) terhadap seluruh HMI yang sedang ONLINE
        if (onlineBpIds.length > 0) {
          const completedDispatchIdsFromToday = new Set<string>();
          for (const item of [...todayLoads, ...liveLoads]) {
            if (item && item.ticketingDispatchId) {
              completedDispatchIdsFromToday.add(item.ticketingDispatchId);
            }
          }
          reconcileStaleDispatchesWithOnlineHmi({
            onlineBpIds,
            runningBpIds,
            dispatchStatuses,
            activeRunningBatches,
            completedDispatchIdsFromToday,
          });
        }

        // Reconcile real-time Volume Terkirim untuk seluruh Buka Jalur aktif/hari ini dari gabungan todayLoads + liveLoads
        // (mencakup baik perintah dari Ticketing maupun loading mandiri HMI yang memilih Buka Jalur aktif!)
        const combinedLoadsByKey = new Map<string, HmiCompletedLoadEvent>();
        for (const item of [...todayLoads, ...liveLoads]) {
          if (!item || !item.id || !(item.volume > 0)) continue;
          const uKey = `${item.bpId}::${item.id}`;
          if (!combinedLoadsByKey.has(uKey)) {
            combinedLoadsByKey.set(uKey, item);
          }
        }
        const reconciledVolByRowId = new Map<string, number>();
        if (combinedLoadsByKey.size > 0 && !isCancelled) {
          const snapshotBukaRows = rowsRef.current;
          const activeLocCounts = new Map<string, number>();
          for (const r of snapshotBukaRows) {
            if (r.status !== 'OPEN' && r.operationalDate !== todayIso) continue;
            const lk = `${normText(r.namaKontraktor)}||${normText(r.lokasiProyek)}`;
            if (lk !== '||') activeLocCounts.set(lk, (activeLocCounts.get(lk) || 0) + 1);
          }

          for (const load of combinedLoadsByKey.values()) {
            const lPel = normText(load.pelanggan);
            const lLok = normText(load.lokasi);
            const lMutu = normalizeHmiMutuBeton(load.mutuBeton);
            const lDate = load.operationalDate || todayIso;

            let targetRow: BukaJalurRow | undefined;
            if (load.ticketingJalurId) {
              targetRow = snapshotBukaRows.find((r) => r.id === load.ticketingJalurId);
            }
            if (!targetRow && lPel && lLok) {
              targetRow =
                snapshotBukaRows.find(
                  (r) =>
                    (r.status === 'OPEN' || r.operationalDate === lDate) &&
                    normText(r.namaKontraktor) === lPel &&
                    normText(r.lokasiProyek) === lLok &&
                    normalizeHmiMutuBeton(r.mutuBeton) === lMutu
                ) ||
                ((activeLocCounts.get(`${lPel}||${lLok}`) || 0) === 1
                  ? snapshotBukaRows.find(
                      (r) =>
                        (r.status === 'OPEN' || r.operationalDate === lDate) &&
                        normText(r.namaKontraktor) === lPel &&
                        normText(r.lokasiProyek) === lLok
                    )
                  : undefined);
            }

            if (targetRow) {
              reconciledVolByRowId.set(
                targetRow.id,
                roundMat2((reconciledVolByRowId.get(targetRow.id) || 0) + (Number(load.volume) || 0))
              );
            }
          }

          if (reconciledVolByRowId.size > 0) {
            setRows((prev) => {
              let changed = false;
              const next = prev.map((r) => {
                const recVol = reconciledVolByRowId.get(r.id);
                const curVol = roundMat2(Number(r.terkirimVolume) || 0);
                if (recVol !== undefined && recVol > curVol + 1e-6) {
                  changed = true;
                  return { ...r, terkirimVolume: recVol };
                }
                return r;
              });
              if (changed) saveBukaJalurRows(next);
              return changed ? next : prev;
            });
          }

          // Pastikan setiap loading selesai hari ini dari HMI langsung tercatat otomatis ke BHP
          // (meskipun Ticketing baru dibuka di tengah hari atau surat jalan belum/tidak dicetak)
          const currentBhpMapSnap = bhpSheetsMapRef.current;
          const currentJadwalSnap = jadwalRowsRef.current;
          const currentGroupsSnap = jadwalGroupsRef.current;
          const missingTodayBhpEntries: BhpAutoRecord[] = [];

          for (const [uKey, load] of combinedLoadsByKey.entries()) {
            const loadDate = load.operationalDate || todayIso;
            const existingAutos = currentBhpMapSnap[loadDate]?.autoRecords || [];
            if (existingAutos.some((a) => a.sourceKey === uKey)) continue;

            const lPel = normText(load.pelanggan);
            const lLok = normText(load.lokasi);
            const lMutu = normalizeHmiMutuBeton(load.mutuBeton);
            const hasExpId = Boolean(load.ticketingJalurId);
            const hasExpLoc = Boolean(lPel && lLok);

            const mBukaById = hasExpId
              ? snapshotBukaRows.find((r) => r.id === load.ticketingJalurId)
              : undefined;
            const isLocConflict = Boolean(
              mBukaById &&
                lLok &&
                normText(mBukaById.lokasiProyek) &&
                normText(mBukaById.lokasiProyek) !== lLok
            );
            const mBukaByLoc = hasExpLoc
              ? snapshotBukaRows.find(
                  (r) =>
                    (r.status === 'OPEN' || r.operationalDate === loadDate) &&
                    normText(r.namaKontraktor) === lPel &&
                    normText(r.lokasiProyek) === lLok &&
                    normalizeHmiMutuBeton(r.mutuBeton) === lMutu
                ) ||
                snapshotBukaRows.find(
                  (r) =>
                    normText(r.namaKontraktor) === lPel && normText(r.lokasiProyek) === lLok
                )
              : undefined;
            const mBuka = (isLocConflict ? mBukaByLoc : mBukaById) || mBukaByLoc;
            const mJadwal =
              (mBuka?.sourceJadwalId
                ? currentJadwalSnap.find((j) => j.id === mBuka.sourceJadwalId)
                : undefined) ||
              (hasExpLoc
                ? currentJadwalSnap.find(
                    (j) =>
                      j.scheduleDate === loadDate &&
                      normText(j.pelanggan) === lPel &&
                      normText(j.lokasi) === lLok
                  )
                : undefined);
            const mGroup = mJadwal
              ? currentGroupsSnap.find((g) => g.id === mJadwal.groupId)
              : mBuka?.sourceGroupId
              ? currentGroupsSnap.find((g) => g.id === mBuka.sourceGroupId)
              : undefined;

            const proyekPref =
              hasExpId || hasExpLoc
                ? (
                    (isLocConflict ? mBuka?.namaJalur : load.ticketingNamaJalur) ||
                    mBuka?.namaJalur ||
                    mGroup?.name ||
                    ''
                  ).trim()
                : (load.ticketingNamaJalur || '').trim();
            const fPel =
              load.pelanggan.trim() ||
              (hasExpId && !isLocConflict ? (mBuka?.namaKontraktor || '').trim() : '');
            const fLok =
              load.lokasi.trim() ||
              (hasExpId && !isLocConflict ? (mBuka?.lokasiProyek || '').trim() : '');

            missingTodayBhpEntries.push({
              sourceKey: uKey,
              batchId: load.id,
              bpId: load.bpId,
              bpLabel: load.bpLabel || load.bpId,
              operationalDate: loadDate,
              createdAtMs: load.completedAtMs || new Date(load.timestamp || 0).getTime() || Date.now(),
              timestamp: load.timestamp || new Date().toISOString(),
              namaProyek: formatCustomerWithProyek(proyekPref, fPel),
              proyek: proyekPref,
              pelanggan: fPel,
              lokasi: fLok,
              mutuBeton: lMutu || load.mutuBeton || '',
              mediaCor: mJadwal?.mediaCor === 'CP' ? 'CP' : 'M',
              slump: String(load.slump || mBuka?.slump || mJadwal?.slump || '')
                .replace(/\s*cm$/i, '')
                .trim(),
              volume: String(roundMat2(Number(load.volume) || 0)),
              noPolisi: load.noKendaraan || '',
              sopir: load.sopir || '',
              jamKirim: formatClockHHmmFromIso(load.timestamp),
              operatorName: load.operatorName || 'Operator',
              productionMode: load.productionMode || 'AUTO',
              ticketStatus: 'HMI_ONLY',
              dispatchId: load.ticketingDispatchId || undefined,
              jalurId: mBuka?.id || load.ticketingJalurId || undefined,
            });
          }

          if (missingTodayBhpEntries.length > 0) {
            recordBhpAutoEntries(missingTodayBhpEntries);
          }
        }

        if (liveLoads.length === 0) return;

        const freshEvents: HmiCompletedLoadEvent[] = [];
        for (const ev of liveLoads) {
          const uniqueBatchKey = `${ev.bpId}::${ev.id}`;
          if (seenHmiBatchIdsRef.current.has(uniqueBatchKey)) continue;
          seenHmiBatchIdsRef.current.add(uniqueBatchKey);
          freshEvents.push(ev);
        }

        if (freshEvents.length === 0) return;

        saveSeenHmiBatchIds(Array.from(seenHmiBatchIdsRef.current));

        const currentBukaRows = rowsRef.current;
        const currentJadwalRows = jadwalRowsRef.current;
        const currentGroups = jadwalGroupsRef.current;
        const currentHistory = ticketHistoryRef.current;
        const currentQueue = pendingQueueRef.current;
        const adminName =
          currentUserRef.current.fullName || currentUserRef.current.username || 'Admin Ticketing';

        const createdTickets: DeliveryTicketData[] = [];
        const createdBhpRecords: BhpAutoRecord[] = [];
        const volumeAddByRowId = new Map<string, number>();
        const completedDispatchIds = new Set<string>();

        for (const ev of freshEvents) {
          if (ev.ticketingDispatchId) {
            completedDispatchIds.add(ev.ticketingDispatchId);
          }

          const evOpDate = ev.operationalDate || todayIso;
          const evPel = normText(ev.pelanggan);
          const evLok = normText(ev.lokasi);
          const evMutu = normalizeHmiMutuBeton(ev.mutuBeton);
          const hasExplicitJalurId = Boolean(ev.ticketingJalurId);
          const hasExplicitPelAndLok = Boolean(evPel && evLok);

          // PENTING: Hanya cocokkan ke Buka Jalur / Jadwal jika batch berasal dari perintah Ticketing
          // ATAU operator benar-benar memilih Nama Pelanggan & Lokasi dari Buka Jalur aktif.
          // Jika operator membiarkan Pelanggan/Lokasi kosong, JANGAN pernah mengarang/mengisi otomatis dari baris acak!
          // Dan jika HMI mengirim lokasi eksplisit (evLok), pastikan matchedBuka konsisten dengan lokasi yang benar-benar diproduksi HMI!
          const matchedBukaById = hasExplicitJalurId
            ? currentBukaRows.find((r) => r.id === ev.ticketingJalurId)
            : undefined;
          const isMatchedByIdLocationConflict = Boolean(
            matchedBukaById &&
              evLok &&
              normText(matchedBukaById.lokasiProyek) &&
              normText(matchedBukaById.lokasiProyek) !== evLok
          );

          const matchedBukaByExactLoc = hasExplicitPelAndLok
            ? currentBukaRows.find(
                (r) =>
                  r.operationalDate === evOpDate &&
                  normText(r.namaKontraktor) === evPel &&
                  normText(r.lokasiProyek) === evLok &&
                  normalizeHmiMutuBeton(r.mutuBeton) === evMutu
              ) ||
              currentBukaRows.find(
                (r) =>
                  r.operationalDate === evOpDate &&
                  normText(r.namaKontraktor) === evPel &&
                  normText(r.lokasiProyek) === evLok
              ) ||
              currentBukaRows.find(
                (r) =>
                  r.status === 'OPEN' &&
                  normText(r.namaKontraktor) === evPel &&
                  normText(r.lokasiProyek) === evLok
              ) ||
              currentBukaRows.find(
                (r) =>
                  normText(r.namaKontraktor) === evPel && normText(r.lokasiProyek) === evLok
              )
            : undefined;

          const matchedBuka =
            (isMatchedByIdLocationConflict ? matchedBukaByExactLoc : matchedBukaById) ||
            matchedBukaByExactLoc;

          if (matchedBuka && ev.volume > 0) {
            volumeAddByRowId.set(
              matchedBuka.id,
              roundMat2((volumeAddByRowId.get(matchedBuka.id) || 0) + ev.volume)
            );
          }

          const matchedJadwal =
            (matchedBuka?.sourceJadwalId
              ? currentJadwalRows.find((j) => j.id === matchedBuka.sourceJadwalId)
              : undefined) ||
            (hasExplicitPelAndLok
              ? currentJadwalRows.find(
                  (j) =>
                    j.operationalDate === evOpDate &&
                    normText(j.pelanggan) === evPel &&
                    normText(j.lokasi) === evLok &&
                    normalizeHmiMutuBeton(j.mutuBeton) === evMutu
                ) ||
                currentJadwalRows.find(
                  (j) =>
                    j.operationalDate === evOpDate &&
                    normText(j.pelanggan) === evPel &&
                    normText(j.lokasi) === evLok
                )
              : undefined);

          const matchedGroup = matchedJadwal
            ? currentGroups.find((g) => g.id === matchedJadwal.groupId)
            : matchedBuka?.sourceGroupId
            ? currentGroups.find((g) => g.id === matchedBuka.sourceGroupId)
            : undefined;

          const proyekName =
            hasExplicitJalurId || hasExplicitPelAndLok
              ? (
                  (isMatchedByIdLocationConflict ? matchedBuka?.namaJalur : ev.ticketingNamaJalur) ||
                  matchedBuka?.namaJalur ||
                  matchedGroup?.name ||
                  ''
                ).trim()
              : (ev.ticketingNamaJalur || '').trim();

          // Sumber kebenaran utama Pelanggan & Lokasi pada Surat Jalan SELALU mengikuti data nyata hasil timbang HMI!
          const finalPelanggan =
            ev.pelanggan.trim() ||
            (hasExplicitJalurId && !isMatchedByIdLocationConflict
              ? (matchedBuka?.namaKontraktor || '').trim()
              : '');

          const finalAlamatProyek =
            ev.lokasi.trim() ||
            (hasExplicitJalurId && !isMatchedByIdLocationConflict
              ? (matchedBuka?.lokasiProyek || '').trim()
              : '');

          const mediaCor = matchedJadwal?.mediaCor === 'CP' ? 'CP' : 'M';
          const slumpValue = (ev.slump || matchedBuka?.slump || matchedJadwal?.slump || '12±2')
            .replace(/\s*cm$/i, '')
            .trim();

          const truckVol = roundMat2(Number(ev.volume) || 0);
          const normFinalPel = normText(finalPelanggan);
          const normFinalLok = normText(finalAlamatProyek);

          let nextCumVol = truckVol;
          let nextRitase = 1;

          // Hitung No. Ritase berurutan & Volume Kumulatif per lokasi hanya jika Pelanggan & Lokasi terisi
          if (normFinalPel && normFinalLok) {
            const sameLocationLocalTickets = [
              ...currentHistory.filter((t) => t.status !== 'SKIPPED'),
              ...currentQueue,
              ...createdTickets,
            ].filter(
              (t) =>
                t.operationalDate === evOpDate &&
                normText(t.pelanggan) === normFinalPel &&
                normText(t.alamatProyek) === normFinalLok
            );

            const localPriorCount = sameLocationLocalTickets.length;
            const localMaxRitase = sameLocationLocalTickets.reduce(
              (max, t) => Math.max(max, Number(t.noRitase) || 0),
              0
            );
            const localPriorVol = sameLocationLocalTickets.reduce(
              (sum, t) => sum + parseMaterialNum(t.volume),
              0
            );

            // Sinkronkan juga terhadap daftar batch hari ini dari HMI (antisipasi jika Ticketing baru dibuka di tengah hari)
            const hmiPriorSameLoc = todayLoads.filter(
              (h) =>
                h.id !== ev.id &&
                (h.operationalDate || todayIso) === evOpDate &&
                normText(h.pelanggan) === normFinalPel &&
                normText(h.lokasi) === normFinalLok &&
                h.completedAtMs <= ev.completedAtMs
            );
            const hmiPriorCount = hmiPriorSameLoc.length;
            const hmiPriorVol = hmiPriorSameLoc.reduce((sum, h) => sum + (Number(h.volume) || 0), 0);

            const prevCumVol = roundMat2(Math.max(localPriorVol, hmiPriorVol));
            nextCumVol = roundMat2(prevCumVol + truckVol);
            nextRitase = Math.max(localMaxRitase, localPriorCount, hmiPriorCount) + 1;
          }

          const ticket: DeliveryTicketData = {
            id: `DLV-${Date.now().toString(36).toUpperCase()}-${Math.random()
              .toString(36)
              .slice(2, 6)
              .toUpperCase()}`,
            sourceBatchId: `${ev.bpId}::${ev.id}`,
            jalurId: matchedBuka?.id || ev.ticketingJalurId || undefined,
            bpId: ev.bpId,
            bpLabel: ev.bpLabel,
            operationalDate: evOpDate,
            tanggalProduksi: normalizeTicketDateDDMMYYYY(evOpDate),
            proyek: proyekName,
            pelanggan: finalPelanggan,
            alamatProyek: finalAlamatProyek,
            noPolisi: ev.noKendaraan || '',
            supir: ev.sopir || '',
            klasMutu: ev.mutuBeton || matchedBuka?.mutuBeton || '-',
            slump: slumpValue,
            volume: String(truckVol),
            noRitase: nextRitase,
            remarksKumulatif: String(nextCumVol),
            mediaCor,
            jamKirim: formatCurrentClockHHmm(new Date()),
            namaPengirim: adminName,
            note: '',
            status: 'PENDING',
            createdAt: new Date().toISOString(),
            printedAt: null,
          };

          createdTickets.push(ticket);
          createdBhpRecords.push({
            sourceKey: `${ev.bpId}::${ev.id}`,
            batchId: ev.id,
            bpId: ev.bpId,
            bpLabel: ev.bpLabel || ev.bpId,
            operationalDate: evOpDate,
            createdAtMs: ev.completedAtMs || new Date(ev.timestamp || 0).getTime() || Date.now(),
            timestamp: ev.timestamp || ticket.createdAt,
            namaProyek: formatCustomerWithProyek(proyekName, finalPelanggan),
            proyek: proyekName,
            pelanggan: finalPelanggan,
            lokasi: finalAlamatProyek,
            mutuBeton: evMutu || ev.mutuBeton || matchedBuka?.mutuBeton || '',
            mediaCor,
            slump: slumpValue,
            volume: String(truckVol),
            noPolisi: ev.noKendaraan || '',
            sopir: ev.sopir || '',
            jamKirim: ticket.jamKirim || formatClockHHmmFromIso(ev.timestamp),
            operatorName: ev.operatorName || 'Operator',
            productionMode: ev.productionMode || 'AUTO',
            ticketId: ticket.id,
            ticketStatus: 'PENDING',
            printedAt: null,
            dispatchId: ev.ticketingDispatchId || undefined,
            jalurId: matchedBuka?.id || ev.ticketingJalurId || undefined,
          });
        }

        // Fallback inkremental hanya jika ada baris yang cocok di freshEvents namun belum tercakup oleh reconciledVolByRowId
        if (volumeAddByRowId.size > 0 && !isCancelled) {
          setRows((prev) => {
            let changed = false;
            const next = prev.map((r) => {
              if (reconciledVolByRowId.has(r.id)) return r;
              const addVol = volumeAddByRowId.get(r.id);
              if (addVol && addVol > 0) {
                changed = true;
                return { ...r, terkirimVolume: roundMat2((Number(r.terkirimVolume) || 0) + addVol) };
              }
              return r;
            });
            if (changed) saveBukaJalurRows(next);
            return changed ? next : prev;
          });
        }

        if (completedDispatchIds.size > 0 && !isCancelled) {
          setDispatches((prev) => {
            let changed = false;
            const next = prev.map((d) => {
              if (completedDispatchIds.has(d.id) && d.hmiStatus !== 'COMPLETED') {
                changed = true;
                return { ...d, hmiStatus: 'COMPLETED' as const };
              }
              return d;
            });
            if (changed) saveTicketingDispatches(next);
            return changed ? next : prev;
          });
        }

        if (createdBhpRecords.length > 0 && !isCancelled) {
          // Langsung tulis & simpan ke Buku Harian Produksi (BHP) seketika loading selesai
          recordBhpAutoEntries(createdBhpRecords);
          for (const rec of createdBhpRecords) {
            void broadcastTicketingTelegramAlert(
              `✅ [${rec.bpLabel}] PRODUKSI SELESAI (TERCATAT DI BHP)\n` +
                `• Pelanggan / Lokasi: ${rec.pelanggan || '-'} — ${rec.lokasi || '-'}\n` +
                `• Mutu: ${rec.mutuBeton || '-'} • Volume: ${formatNumberId(parseMaterialNum(rec.volume))} m³\n` +
                `• Jam Kirim: ${rec.jamKirim || '-'}${rec.noPolisi ? ` • TM: ${rec.noPolisi}` : ''}`
            );
          }
        }

        if (createdTickets.length > 0 && !isCancelled) {
          // Letakkan batch yang BARU selesai di HMI pada posisi terdepan (index 0)
          // agar popup pratinjau cetak Surat Jalan langsung menampilkan lokasi yang baru saja dicetak di HMI
          const newestFirst = [...createdTickets].reverse();
          setPendingDeliveryTicketQueue((prev) => [...newestFirst, ...prev]);
          setIsDeliveryModalDismissed(false);
          playDeliveryTicketAlertBeep();
          void syncFromHmiLan(freshEvents[0].operationalDate || selectedJadwalDate, true);
        }
      } finally {
        isBusy = false;
      }
    };

    void pollCompletedLoads();
    const interval = window.setInterval(() => {
      void pollCompletedLoads();
    }, 2500);
    return () => {
      isCancelled = true;
      window.clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBpEndpoints, selectedJadwalDate]);

  // =====================================================================
  // HANDLER BLANGKO TICKETING & POPUP CETAK DELIVERY TIKET (SURAT JALAN)
  // =====================================================================
  const handleChangeBlangkoLayout = (next: DeliveryTicketLayoutConfig) => {
    setBlangkoLayout(next);
    setBlangkoLayoutDirty(true);
  };

  const handleSaveBlangkoLayout = () => {
    saveDeliveryTicketLayout(blangkoLayout);
    setBlangkoLayoutDirty(false);
    setBlangkoLayoutLastSavedAt(new Date().toISOString());
    showToast('success', 'Tata letak Blangko Ticketing berhasil disimpan.');
  };

  const handleMarkDeliveryTicketPrinted = (printedTicket: DeliveryTicketData) => {
    if (isReadOnly) {
      setPendingDeliveryTicketQueue((prev) => prev.filter((item) => item.id !== printedTicket.id));
      return;
    }
    const finalized: DeliveryTicketData = {
      ...printedTicket,
      status: 'PRINTED',
      printedAt: printedTicket.printedAt || new Date().toISOString(),
    };
    setPendingDeliveryTicketQueue((prev) => prev.filter((item) => item.id !== printedTicket.id));
    // Sinkronkan detail Surat Jalan tercetak (No Polisi, Sopir, Media Cor, Jam Kirim, Catatan) ke catatan BHP permanen
    recordBhpAutoEntries([
      {
        sourceKey: finalized.sourceBatchId || finalized.id,
        batchId:
          finalized.sourceBatchId && finalized.sourceBatchId.includes('::')
            ? finalized.sourceBatchId.split('::').slice(1).join('::')
            : finalized.id,
        bpId: finalized.bpId || '',
        bpLabel: finalized.bpLabel || finalized.bpId || '-',
        operationalDate: finalized.operationalDate || getTodayOperationalDate(),
        createdAtMs: new Date(finalized.createdAt || finalized.printedAt || 0).getTime() || Date.now(),
        timestamp: finalized.createdAt || finalized.printedAt || new Date().toISOString(),
        namaProyek: formatCustomerWithProyek(finalized.proyek, finalized.pelanggan),
        proyek: finalized.proyek || '',
        pelanggan: finalized.pelanggan || '',
        lokasi: finalized.alamatProyek || '',
        mutuBeton: normalizeHmiMutuBeton(finalized.klasMutu) || finalized.klasMutu || '',
        mediaCor: finalized.mediaCor || 'M',
        slump: String(finalized.slump || '').replace(/\s*cm$/i, '').trim(),
        volume: String(finalized.volume || ''),
        noPolisi: finalized.noPolisi || '',
        sopir: finalized.supir || '',
        jamKirim: finalized.jamKirim || formatClockHHmmFromIso(finalized.printedAt || finalized.createdAt),
        operatorName: '',
        productionMode: '',
        ticketId: finalized.id,
        ticketStatus: 'PRINTED',
        printedAt: finalized.printedAt,
        jalurId: finalized.jalurId,
        note: finalized.note || '',
      },
    ]);
    setDeliveryTicketHistory((prev) => {
      const next = [finalized, ...prev.filter((item) => item.id !== finalized.id)];
      saveDeliveryTicketHistory(next);

      // Pastikan Volume Terkirim pada Buka Jalur ikut tersinkron dengan seluruh Surat Jalan tercetak (tanpa hitung ganda)
      const normT = (v: string | undefined) =>
        String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
      const tPel = normT(finalized.pelanggan);
      const tLok = normT(finalized.alamatProyek);
      const tMutu = normalizeHmiMutuBeton(finalized.klasMutu);

      if (finalized.jalurId || (tPel && tLok)) {
        setRows((prevRows) => {
          const targetRow =
            (finalized.jalurId ? prevRows.find((r) => r.id === finalized.jalurId) : undefined) ||
            (tPel && tLok
              ? prevRows.find(
                  (r) =>
                    (r.status === 'OPEN' || r.operationalDate === finalized.operationalDate) &&
                    normT(r.namaKontraktor) === tPel &&
                    normT(r.lokasiProyek) === tLok &&
                    normalizeHmiMutuBeton(r.mutuBeton) === tMutu
                ) ||
                prevRows.find(
                  (r) =>
                    (r.status === 'OPEN' || r.operationalDate === finalized.operationalDate) &&
                    normT(r.namaKontraktor) === tPel &&
                    normT(r.lokasiProyek) === tLok
                )
              : undefined);
          if (!targetRow) return prevRows;

          const seenSrc = new Set<string>();
          let printedTotal = 0;
          for (const tk of next) {
            if (tk.status === 'SKIPPED') continue;
            const matchById = Boolean(tk.jalurId && tk.jalurId === targetRow.id);
            const matchByLoc =
              !tk.jalurId &&
              (targetRow.status === 'OPEN' || tk.operationalDate === targetRow.operationalDate) &&
              normT(tk.pelanggan) === normT(targetRow.namaKontraktor) &&
              normT(tk.alamatProyek) === normT(targetRow.lokasiProyek) &&
              normalizeHmiMutuBeton(tk.klasMutu) === normalizeHmiMutuBeton(targetRow.mutuBeton);
            if (!matchById && !matchByLoc) continue;
            const srcKey = tk.sourceBatchId || tk.id;
            if (seenSrc.has(srcKey)) continue;
            seenSrc.add(srcKey);
            printedTotal = roundMat2(printedTotal + parseMaterialNum(tk.volume));
          }

          const curVol = roundMat2(Number(targetRow.terkirimVolume) || 0);
          if (printedTotal > curVol + 1e-6) {
            const updatedRows = prevRows.map((r) =>
              r.id === targetRow.id ? { ...r, terkirimVolume: printedTotal } : r
            );
            saveBukaJalurRows(updatedRows);
            return updatedRows;
          }
          return prevRows;
        });
      }

      return next;
    });
  };

  const handleSkipDeliveryTicket = (ticketId: string) => {
    setPendingDeliveryTicketQueue((prev) => prev.filter((item) => item.id !== ticketId));
    showToast('warning', 'Antrean surat jalan dilewati.');
  };

  const handleOpenManualDeliveryTicket = () => {
    if (isReadOnly) return;
    const todayIso = selectedJadwalDate || getTodayOperationalDate();
    const activeOpen = rows.find((r) => r.status === 'OPEN' && r.operationalDate === todayIso) || rows[0];
    const matchedJadwal = activeOpen?.sourceJadwalId
      ? jadwalRows.find((j) => j.id === activeOpen.sourceJadwalId)
      : undefined;
    const baseSample = createSampleDeliveryTicket(currentUser.fullName || currentUser.username);
    const pelanggan = activeOpen?.namaKontraktor || baseSample.pelanggan;
    const alamatProyek = activeOpen?.lokasiProyek || baseSample.alamatProyek;
    const proyek = activeOpen?.namaJalur || activeJadwalGroup?.name || baseSample.proyek;
    const normPel = pelanggan.trim().toLowerCase().replace(/\s+/g, ' ');
    const normLok = alamatProyek.trim().toLowerCase().replace(/\s+/g, ' ');
    const priorSameLoc = deliveryTicketHistory.filter(
      (t) =>
        t.status !== 'SKIPPED' &&
        t.operationalDate === todayIso &&
        t.pelanggan.trim().toLowerCase().replace(/\s+/g, ' ') === normPel &&
        t.alamatProyek.trim().toLowerCase().replace(/\s+/g, ' ') === normLok
    );
    const nextRitase =
      priorSameLoc.reduce((max, t) => Math.max(max, Number(t.noRitase) || 0), priorSameLoc.length) + 1;
    const prevVol = priorSameLoc.reduce((sum, t) => sum + parseMaterialNum(t.volume), 0);
    const defaultVol = 7;

    const manualTicket: DeliveryTicketData = {
      ...baseSample,
      id: `DLV-MAN-${Date.now().toString(36).toUpperCase()}`,
      sourceBatchId: `MANUAL-${Date.now()}`,
      bpId: activeOpen?.batchTargetId || activeBpEndpoints[0]?.id || 'BP-1',
      bpLabel: activeBpEndpoints.find((b) => b.id === activeOpen?.batchTargetId)?.label || 'Manual',
      operationalDate: todayIso,
      tanggalProduksi: normalizeTicketDateDDMMYYYY(todayIso),
      proyek,
      pelanggan,
      alamatProyek,
      noPolisi: '',
      supir: '',
      klasMutu: activeOpen?.mutuBeton || baseSample.klasMutu,
      slump: (activeOpen?.slump || baseSample.slump).replace(/\s*cm$/i, '').trim(),
      volume: String(defaultVol),
      noRitase: nextRitase,
      remarksKumulatif: String(roundMat2(prevVol + defaultVol)),
      mediaCor: matchedJadwal?.mediaCor === 'CP' ? 'CP' : 'M',
      jamKirim: formatCurrentClockHHmm(new Date()),
      namaPengirim: currentUser.fullName || currentUser.username || 'Admin Ticketing',
      note: '',
      status: 'PENDING',
      createdAt: new Date().toISOString(),
      printedAt: null,
    };

    setPendingDeliveryTicketQueue((prev) => [manualTicket, ...prev]);
    setIsDeliveryModalDismissed(false);
  };

  const handleReprintDeliveryTicket = (ticket: DeliveryTicketData) => {
    const reprintEntry: DeliveryTicketData = {
      ...ticket,
      id: `DLV-RPR-${Date.now().toString(36).toUpperCase()}`,
      jamKirim: ticket.jamKirim || formatCurrentClockHHmm(new Date()),
      namaPengirim: ticket.namaPengirim || currentUser.fullName || currentUser.username,
      status: 'PENDING',
    };
    setPendingDeliveryTicketQueue((prev) => [reprintEntry, ...prev]);
    setIsDeliveryModalDismissed(false);
  };

  const closedSessionByDate = useMemo(() => {
    const map: Record<string, ProductionCloseSession> = {};
    for (const ses of closedSessions) {
      if (ses.operationalDate && !map[ses.operationalDate]) {
        map[ses.operationalDate] = ses;
      }
    }
    return map;
  }, [closedSessions]);

  const activeOperationalDate = useMemo(
    () => getActiveOperationalDate(closedSessions),
    [closedSessions]
  );

  const closedSessionForSelectedDate = closedSessionByDate[selectedJadwalDate];

  // Pisahkan baris aktif (Buka Jalur, tidak termasuk yang sudah diarsipkan via Tutup Jalur Produksi)
  // dan baris yang sudah ditutup (otomatis pindah ke Tutup Jalur)
  const activeBukaJalurRows = useMemo(
    () => rows.filter((r) => r.status !== 'CLOSED' && !r.archivedSessionId),
    [rows]
  );

  const pendingClosedRows = useMemo(
    () => rows.filter((r) => r.status === 'CLOSED' && !r.archivedSessionId),
    [rows]
  );

  const draftBukaRowsCount = useMemo(
    () => activeBukaJalurRows.filter((r) => r.status === 'DRAFT').length,
    [activeBukaJalurRows]
  );

  const unarchivedJadwalCountOnDate = useMemo(
    () =>
      jadwalRows.filter(
        (j) => (j.scheduleDate || activeOperationalDate) === selectedJadwalDate && !j.archivedSessionId
      ).length,
    [jadwalRows, selectedJadwalDate, activeOperationalDate]
  );

  // Ringkasan angka atas (berdasarkan baris aktif + selesai sesi berjalan)
  const summary = useMemo(() => {
    let openCount = 0;
    let draftCount = 0;
    let closedCount = 0;
    let totalEstimasi = 0;
    let totalTerkirim = 0;

    for (const r of rows) {
      if (r.archivedSessionId) continue;
      if (r.status === 'OPEN') openCount += 1;
      else if (r.status === 'DRAFT') draftCount += 1;
      else closedCount += 1;

      const est = parseFloat(r.estimasiVolume);
      if (Number.isFinite(est) && est > 0) totalEstimasi += est;
      totalTerkirim += Number(r.terkirimVolume) || 0;
    }

    return {
      openCount,
      draftCount,
      closedCount,
      totalEstimasi: Math.round(totalEstimasi * 10) / 10,
      totalTerkirim: Math.round(totalTerkirim * 10) / 10,
    };
  }, [rows]);

  // Pemetaan Volume Realisasi aktual dari HMI (melalui Buka Jalur) -> otomatis tampil di kolom Volume Realisasi Jadwal Hari Ini
  const realisasiByBukaJalurId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const r of rows) {
      map[r.id] = Number(r.terkirimVolume) || 0;
    }
    return map;
  }, [rows]);

  // Hitung jadwal di Arsip / tanggal sebelumnya yang belum terealisasi (belum dipindahkan)
  const unrealizedArchiveSummary = useMemo(() => {
    let count = 0;
    let latestDate: string | null = null;
    for (const j of jadwalRows) {
      const jDate = j.scheduleDate || activeOperationalDate;
      const isArchiveOrPast =
        Boolean(closedSessionByDate[jDate]) ||
        Boolean(j.archivedSessionId) ||
        jDate < activeOperationalDate;
      if (!isArchiveOrPast || j.rescheduledToDate) continue;
      const req = parseFloat(j.volume) || 0;
      const real =
        j.bukaJalurId && typeof realisasiByBukaJalurId[j.bukaJalurId] === 'number'
          ? realisasiByBukaJalurId[j.bukaJalurId]
          : Number(j.realisasiVolume) || 0;
      if (req - real > 0.001) {
        count += 1;
        if (!latestDate || jDate > latestDate) latestDate = jDate;
      }
    }
    return { count, latestDate };
  }, [jadwalRows, closedSessionByDate, activeOperationalDate, realisasiByBukaJalurId]);

  const activeJadwalGroup = useMemo(
    () => jadwalGroups.find((g) => g.id === activeJadwalGroupId) || jadwalGroups[0],
    [jadwalGroups, activeJadwalGroupId]
  );

  // =====================================================================
  // HANDLER MENU JADWAL HARI INI (GRUP & BARIS)
  // =====================================================================
  const handleAddJadwalGroup = () => {
    const nextIdx = jadwalGroups.length + 1;
    const newGroup: JadwalGroup = {
      id: `GRP-${Date.now().toString(36).toUpperCase()}`,
      name: `Jadwal ${nextIdx}`,
    };
    setJadwalGroups((prev) => [...prev, newGroup]);
    setActiveJadwalGroupId(newGroup.id);
    setJadwalDirty(true);
    showToast('success', `Grup "${newGroup.name}" ditambahkan. Klik ikon pensil untuk mengganti nama grup.`);
  };

  const handleRenameJadwalGroup = (groupId: string, newName: string, silent = false) => {
    const clean = newName.trim();
    if (!clean) return;
    setJadwalGroups((prev) => {
      const next = prev.map((g) => (g.id === groupId ? { ...g, name: clean } : g));
      saveJadwalGroups(next);
      return next;
    });
    // Sinkronkan juga Nama Jalur pada baris Buka Jalur yang berasal dari grup ini
    setRows((prev) => {
      let changed = false;
      const next = prev.map((r) => {
        if (r.sourceGroupId === groupId && r.status !== 'CLOSED' && r.namaJalur !== clean) {
          changed = true;
          return { ...r, namaJalur: clean };
        }
        return r;
      });
      if (changed) saveBukaJalurRows(next);
      return changed ? next : prev;
    });
    if (!silent) {
      setJadwalDirty(false);
      setJadwalLastSavedAt(new Date().toISOString());
      showToast('success', `Nama grup tersimpan sebagai "${clean}".`);
    }
  };

  const handleDeleteJadwalGroup = (groupId: string) => {
    if (jadwalGroups.length <= 1) {
      showToast('warning', 'Minimal harus ada 1 grup jadwal.');
      return;
    }
    const targetGroup = jadwalGroups.find((g) => g.id === groupId);
    const hasRows = jadwalRows.some((r) => r.groupId === groupId);
    if (hasRows) {
      showToast(
        'warning',
        `Grup "${targetGroup?.name || ''}" masih memiliki data jadwal. Hapus isi barisnya terlebih dahulu sebelum menghapus grup.`
      );
      return;
    }
    const remaining = jadwalGroups.filter((g) => g.id !== groupId);
    setJadwalGroups(remaining);
    if (activeJadwalGroupId === groupId && remaining[0]) {
      setActiveJadwalGroupId(remaining[0].id);
    }
    setJadwalDirty(true);
    showToast('success', `Grup "${targetGroup?.name || ''}" dihapus.`);
  };

  const handleAddJadwalRow = () => {
    const grpId = activeJadwalGroup?.id || 'GRP-1';
    const groupRows = jadwalRows.filter(
      (r) => r.groupId === grpId && r.scheduleDate === selectedJadwalDate
    );
    const nextNo =
      groupRows.length > 0 ? Math.max(...groupRows.map((r) => Number(r.noUrut) || 0)) + 1 : 1;
    const newRow = createEmptyJadwalRow(nextNo, grpId, selectedJadwalDate);
    setJadwalRows((prev) => [...prev, newRow]);
    setJadwalDirty(true);
    showToast(
      'success',
      `Jadwal No. ${nextNo} ditambahkan ke ${activeJadwalGroup?.name || 'Jadwal 1'} (${formatDateIdShort(selectedJadwalDate)}).`
    );
  };

  const updateJadwalField = <K extends keyof JadwalHariIniRow>(
    id: string,
    field: K,
    value: JadwalHariIniRow[K]
  ) => {
    setJadwalRows((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
    setJadwalDirty(true);
  };

  const handleDeleteJadwalRow = (id: string) => {
    const target = jadwalRows.find((r) => r.id === id);
    setJadwalRows((prev) => {
      const remaining = prev.filter((r) => r.id !== id);
      // Jika baris yang dihapus adalah hasil pindahan dari tanggal lama, buka kembali status di baris asal
      if (target?.rescheduledFromRowId) {
        return remaining.map((r) =>
          r.id === target.rescheduledFromRowId
            ? { ...r, rescheduledToDate: null, rescheduledToRowId: null }
            : r
        );
      }
      return remaining;
    });
    setJadwalDirty(true);
  };

  // Eksekusi pemindahan jadwal (penuh atau sisa volume) ke tanggal baru + catatan otomatis di kedua tanggal
  const handleConfirmRescheduleJadwal = (params: {
    sourceRow: JadwalHariIniRow;
    targetDate: string;
    targetGroupId: string;
    movedVolume: string;
    reason: string;
    isPartial: boolean;
  }) => {
    const { sourceRow, targetDate, targetGroupId, movedVolume, reason, isPartial } = params;
    const targetGroupName =
      jadwalGroups.find((g) => g.id === targetGroupId)?.name || 'Jadwal 1';

    const existingOnTarget = jadwalRows.filter(
      (r) => r.scheduleDate === targetDate && r.groupId === targetGroupId
    );
    const nextTargetNo =
      existingOnTarget.length > 0
        ? Math.max(...existingOnTarget.map((r) => Number(r.noUrut) || 0)) + 1
        : 1;

    const baseNew = createEmptyJadwalRow(nextTargetNo, targetGroupId, targetDate);
    const reasonSuffix = reason ? ` (${reason})` : '';
    const oldNote = isPartial
      ? `Sisa ${movedVolume} m³ dipindahkan ke tanggal ${formatDateIdShort(targetDate)}${reasonSuffix}`
      : `Dipindahkan ke tanggal ${formatDateIdShort(targetDate)}${reasonSuffix}`;
    const newNote = `Pindahan jadwal request tanggal ${formatDateIdShort(sourceRow.scheduleDate)}${reasonSuffix}`;

    const mergedOldKeterangan = sourceRow.keterangan?.trim()
      ? `${sourceRow.keterangan.trim()} | ${oldNote}`
      : oldNote;

    const movedRow: JadwalHariIniRow = {
      ...baseNew,
      pelanggan: sourceRow.pelanggan,
      lokasi: sourceRow.lokasi,
      mutuBeton: normalizeHmiMutuBeton(sourceRow.mutuBeton),
      slump: sourceRow.slump,
      volume: movedVolume,
      realisasiVolume: 0,
      picLapangan: sourceRow.picLapangan,
      mediaCor: sourceRow.mediaCor,
      keterangan: newNote,
      rescheduledFromDate: sourceRow.scheduleDate,
      rescheduledFromRowId: sourceRow.id,
    };

    const nowIso = new Date().toISOString();
    setJadwalRows((prev) => {
      const updated = prev.map((r) =>
        r.id === sourceRow.id
          ? {
              ...r,
              keterangan: mergedOldKeterangan,
              rescheduledToDate: targetDate,
              rescheduledToRowId: movedRow.id,
            }
          : r
      );
      const finalRows = [...updated, movedRow];
      saveJadwalHariIniRows(finalRows);
      return finalRows;
    });

    setRescheduleTarget(null);
    setJadwalDirty(false);
    setJadwalLastSavedAt(nowIso);
    showToast(
      'success',
      `Jadwal "${sourceRow.pelanggan || sourceRow.lokasi}" (${movedVolume} m³) berhasil dipindahkan ke ${formatDateIdShort(targetDate)} (${targetGroupName}). Arsip tanggal ${formatDateIdShort(sourceRow.scheduleDate)} otomatis diberi keterangan.`
    );
  };

  const handleSaveJadwal = () => {
    const normalized = jadwalRows.map((r) => ({
      ...r,
      mutuBeton: normalizeHmiMutuBeton(r.mutuBeton),
    }));
    setJadwalRows(normalized);
    saveJadwalGroups(jadwalGroups);
    saveJadwalHariIniRows(normalized);
    setJadwalDirty(false);
    setJadwalLastSavedAt(new Date().toISOString());
    showToast(
      'success',
      `Perubahan Jadwal (${jadwalGroups.length} grup, ${normalized.length} baris arsip) berhasil disimpan.`
    );
  };

  // Impor hasil pembacaan foto/PDF ke tanggal & grup Jadwal Hari Ini yang sedang aktif
  const handleImportScannedJadwalRows = (items: ScannedJadwalItem[]) => {
    if (items.length === 0) return;
    const grpId = activeJadwalGroup?.id || 'GRP-1';
    setJadwalRows((prev) => {
      const groupRows = prev.filter(
        (r) => r.groupId === grpId && r.scheduleDate === selectedJadwalDate
      );
      let nextNo =
        groupRows.length > 0 ? Math.max(...groupRows.map((r) => Number(r.noUrut) || 0)) + 1 : 1;
      const appended: JadwalHariIniRow[] = items.map((item) => {
        const base = createEmptyJadwalRow(nextNo, grpId, selectedJadwalDate);
        nextNo += 1;
        return {
          ...base,
          pelanggan: item.pelanggan,
          lokasi: item.lokasi,
          mutuBeton: normalizeHmiMutuBeton(item.mutuBeton),
          slump: item.slump,
          volume: item.volume,
          picLapangan: item.picLapangan,
          mediaCor: item.mediaCor,
        };
      });
      return [...prev, ...appended];
    });
    setJadwalDirty(true);
    showToast(
      'success',
      `${items.length} baris jadwal hasil Scan Foto/PDF berhasil masuk ke "${activeJadwalGroup?.name || 'Jadwal 1'}" (${formatDateIdShort(selectedJadwalDate)}). Periksa kembali lalu klik "Simpan" atau "Kirim".`
    );
  };

  // Kirim dari Jadwal Hari Ini -> otomatis masuk ke menu "Buka Jalur"
  // Jika berasal dari jadwal ARSIP (setelah Tutup Jalur) atau tanggal sebelumnya yang belum terealisasi:
  // 1) Tetap bisa dikirim ke Buka Jalur untuk sisa volume yang belum terealisasi
  // 2) Keterangan otomatis diisi "Pindahan jadwal request tanggal DD-MM-YYYY"
  // 3) Otomatis mengisi Jadwal Hari Ini pada tanggal operasional aktif (hari ini / sesi terbuka berikutnya)
  const handleSendJadwalToBukaJalur = (jadwal: JadwalHariIniRow) => {
    const sourceDate = jadwal.scheduleDate || activeOperationalDate;
    const isFromArchivedOrPast =
      Boolean(closedSessionByDate[sourceDate]) ||
      Boolean(jadwal.archivedSessionId) ||
      sourceDate < activeOperationalDate;

    const reqVol = parseFloat(String(jadwal.volume).replace(',', '.')) || 0;
    const realVol =
      jadwal.bukaJalurId && typeof realisasiByBukaJalurId[jadwal.bukaJalurId] === 'number'
        ? realisasiByBukaJalurId[jadwal.bukaJalurId]
        : Number(jadwal.realisasiVolume) || 0;
    const remainingVol = roundMat2(Math.max(0, reqVol - realVol));
    const normalizedMutu = normalizeHmiMutuBeton(jadwal.mutuBeton);

    if (!jadwal.pelanggan.trim()) {
      showToast('error', `Jadwal No. ${jadwal.noUrut}: Nama Pelanggan wajib diisi sebelum dikirim ke Buka Jalur.`);
      return;
    }
    if (!jadwal.lokasi.trim()) {
      showToast('error', `Jadwal No. ${jadwal.noUrut}: Lokasi wajib diisi sebelum dikirim ke Buka Jalur.`);
      return;
    }
    if (!normalizedMutu) {
      showToast('error', `Jadwal No. ${jadwal.noUrut}: Mutu Beton wajib diisi.`);
      return;
    }

    const unarchivedBukaRows = rows.filter((r) => !r.archivedSessionId);
    const nextBukaNo =
      unarchivedBukaRows.length > 0
        ? Math.max(...unarchivedBukaRows.map((r) => Number(r.noUrut) || 0)) + 1
        : 1;
    const defaultBp = activeBpEndpoints[0]?.id || 'BP1';
    const targetGroup =
      jadwalGroups.find((g) => g.id === jadwal.groupId) || jadwalGroups[0];
    const targetGroupId = targetGroup?.id || 'GRP-1';
    const namaJalurLabel = targetGroup?.name || activeJadwalGroup?.name || 'Jadwal 1';
    const sentIso = new Date().toISOString();

    if (isFromArchivedOrPast) {
      if (jadwal.rescheduledToDate) {
        showToast(
          'warning',
          `Jadwal No. ${jadwal.noUrut} sudah dipindahkan ke tanggal ${formatDateIdShort(jadwal.rescheduledToDate)}.`
        );
        return;
      }
      if (!Number.isFinite(remainingVol) || remainingVol <= 0) {
        showToast(
          'warning',
          `Jadwal No. ${jadwal.noUrut} sudah terealisasi penuh (tidak ada sisa volume untuk dikirim).`
        );
        return;
      }

      const targetDate = activeOperationalDate;
      const sourceDateShort = formatDateIdShort(sourceDate);
      const isPartial = realVol > 0;
      const carryoverNote = isPartial
        ? `Pindahan jadwal request tanggal ${sourceDateShort} (sisa ${formatNumberId(remainingVol)} m³ dari ${formatNumberId(reqVol)} m³)`
        : `Pindahan jadwal request tanggal ${sourceDateShort}`;

      const archiveOutNote = isPartial
        ? `Sisa ${formatNumberId(remainingVol)} m³ dipindahkan ke Buka Jalur & jadwal tanggal ${formatDateIdShort(targetDate)}`
        : `Dipindahkan ke Buka Jalur & jadwal tanggal ${formatDateIdShort(targetDate)}`;
      const mergedArchiveKeterangan = jadwal.keterangan?.trim()
        ? `${jadwal.keterangan.trim()} | ${archiveOutNote}`
        : archiveOutNote;

      const existingTargetJadwal = jadwalRows.filter(
        (r) => r.scheduleDate === targetDate && r.groupId === targetGroupId
      );
      const nextTargetJadwalNo =
        existingTargetJadwal.length > 0
          ? Math.max(...existingTargetJadwal.map((r) => Number(r.noUrut) || 0)) + 1
          : 1;

      const baseNewJadwal = createEmptyJadwalRow(nextTargetJadwalNo, targetGroupId, targetDate);
      const baseBukaRow = createEmptyBukaJalurRow(nextBukaNo, defaultBp, namaJalurLabel);

      const transferredRow: BukaJalurRow = {
        ...baseBukaRow,
        operationalDate: targetDate,
        namaJalur: namaJalurLabel,
        mutuBeton: normalizedMutu,
        slump: jadwal.slump.trim(),
        estimasiVolume: String(remainingVol),
        namaKontraktor: jadwal.pelanggan.trim(),
        lokasiProyek: jadwal.lokasi.trim(),
        keterangan: carryoverNote,
        sourceJadwalId: baseNewJadwal.id,
        sourceGroupId: targetGroupId,
      };

      const newTodayJadwalRow: JadwalHariIniRow = {
        ...baseNewJadwal,
        pelanggan: jadwal.pelanggan.trim(),
        lokasi: jadwal.lokasi.trim(),
        mutuBeton: normalizedMutu,
        slump: jadwal.slump.trim(),
        volume: String(remainingVol),
        realisasiVolume: 0,
        picLapangan: jadwal.picLapangan,
        mediaCor: jadwal.mediaCor,
        keterangan: carryoverNote,
        sentToBukaJalur: true,
        bukaJalurId: transferredRow.id,
        sentAt: sentIso,
        rescheduledFromDate: sourceDate,
        rescheduledFromRowId: jadwal.id,
      };

      setRows((prev) => {
        const next = [...prev, transferredRow];
        saveBukaJalurRows(next);
        return next;
      });
      setBukaJalurDirty(false);
      setBukaJalurLastSavedAt(sentIso);

      setJadwalRows((prev) => {
        const updated = prev.map((j) =>
          j.id === jadwal.id
            ? {
                ...j,
                keterangan: mergedArchiveKeterangan,
                rescheduledToDate: targetDate,
                rescheduledToRowId: newTodayJadwalRow.id,
              }
            : j
        );
        const finalRows = [...updated, newTodayJadwalRow];
        saveJadwalHariIniRows(finalRows);
        return finalRows;
      });
      setJadwalDirty(false);
      setJadwalLastSavedAt(sentIso);

      showToast(
        'success',
        `Pindahan jadwal dari ${sourceDateShort} (${jadwal.pelanggan} • ${normalizedMutu} • ${formatNumberId(remainingVol)} m³) berhasil masuk ke Buka Jalur (No. ${nextBukaNo}) & otomatis mengisi Jadwal tanggal ${formatDateIdShort(targetDate)} dengan keterangan "${carryoverNote}".`
      );
      return;
    }

    if (jadwal.sentToBukaJalur) {
      showToast('warning', `Jadwal No. ${jadwal.noUrut} sudah pernah dikirim ke menu Buka Jalur.`);
      return;
    }
    if (!Number.isFinite(reqVol) || reqVol <= 0) {
      showToast('error', `Jadwal No. ${jadwal.noUrut}: Volume harus lebih besar dari 0 m³.`);
      return;
    }

    const baseRow = createEmptyBukaJalurRow(nextBukaNo, defaultBp, namaJalurLabel);
    const transferredRow: BukaJalurRow = {
      ...baseRow,
      operationalDate: activeOperationalDate,
      namaJalur: namaJalurLabel,
      mutuBeton: normalizedMutu,
      slump: jadwal.slump.trim(),
      estimasiVolume: jadwal.volume,
      namaKontraktor: jadwal.pelanggan.trim(),
      lokasiProyek: jadwal.lokasi.trim(),
      keterangan: jadwal.keterangan?.trim() || '',
      sourceJadwalId: jadwal.id,
      sourceGroupId: targetGroupId,
    };

    setRows((prev) => {
      const next = [...prev, transferredRow];
      saveBukaJalurRows(next);
      return next;
    });
    setBukaJalurDirty(false);
    setBukaJalurLastSavedAt(sentIso);

    setJadwalRows((prev) => {
      const next = prev.map((j) =>
        j.id === jadwal.id
          ? {
              ...j,
              mutuBeton: normalizedMutu,
              sentToBukaJalur: true,
              bukaJalurId: transferredRow.id,
              sentAt: sentIso,
            }
          : j
      );
      saveJadwalHariIniRows(next);
      return next;
    });
    setJadwalDirty(false);
    setJadwalLastSavedAt(sentIso);

    showToast(
      'success',
      `Jadwal #${jadwal.noUrut} [${namaJalurLabel}] (${jadwal.pelanggan} • ${normalizedMutu} • ${jadwal.volume} m³) otomatis masuk ke menu Buka Jalur (No. ${nextBukaNo}).`
    );
  };

  // =====================================================================
  // HANDLER MENU BUKA JALUR (Hanya menerima kiriman dari Jadwal Hari Ini untuk eksekusi HMI)
  // =====================================================================
  const updateRowField = <K extends keyof BukaJalurRow>(id: string, field: K, value: BukaJalurRow[K]) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
    setBukaJalurDirty(true);
  };

  const handleSaveBukaJalur = () => {
    const normalized = rows.map((r) => ({
      ...r,
      mutuBeton: normalizeHmiMutuBeton(r.mutuBeton),
    }));
    setRows(normalized);
    saveBukaJalurRows(normalized);
    setBukaJalurDirty(false);
    setBukaJalurLastSavedAt(new Date().toISOString());
    showToast('success', `Perubahan Buka Jalur (${normalized.length} baris) berhasil disimpan.`);
  };

  const handleDeleteDraftRow = (id: string) => {
    const target = rows.find((r) => r.id === id);
    setRows((prev) => prev.filter((r) => r.id !== id));
    setBukaJalurDirty(true);
    // Jika baris draft berasal dari Jadwal Hari Ini, reset status agar bisa dikirim ulang jika perlu
    if (target?.sourceJadwalId) {
      setJadwalRows((prev) =>
        prev.map((j) =>
          j.id === target.sourceJadwalId
            ? { ...j, sentToBukaJalur: false, bukaJalurId: null, sentAt: null }
            : j
        )
      );
    }
  };

  // =====================================================================
  // HANDLER MENU JADWAL DAN REALISASI (LEMBAR KERJA EXCEL)
  // =====================================================================
  const handleUpdateRealisasiHeaderConfig = (next: RealisasiSheetHeaderConfig) => {
    setRealisasiHeaderConfig(next);
    setRealisasiDirty(true);
  };

  const handleUpdateRealisasiDailyOverride = (date: string, next: RealisasiDailyOverrides) => {
    setRealisasiDailyOverridesMap((prev) => ({ ...prev, [date]: next }));
    setRealisasiDirty(true);
  };

  const handleUpdateRealisasiKeterangan = (jadwalId: string, keterangan: string) => {
    updateJadwalField(jadwalId, 'keterangan', keterangan);
    setRealisasiDirty(true);
  };

  const handleSaveRealisasi = () => {
    saveRealisasiHeaderConfig(realisasiHeaderConfig);
    saveRealisasiDailyOverridesMap(realisasiDailyOverridesMap);
    saveJadwalHariIniRows(jadwalRows);
    setRealisasiDirty(false);
    setJadwalDirty(false);
    const nowIso = new Date().toISOString();
    setRealisasiLastSavedAt(nowIso);
    showToast(
      'success',
      `Lembar kerja Jadwal dan Realisasi (${formatDateIdShort(selectedJadwalDate)}) berhasil disimpan.`
    );
  };

  // =====================================================================
  // HANDLER MENU PEMAKAIAN MATERIAL & STOK
  // =====================================================================
  const handleSaveConversionConfig = (next: MaterialConversionConfig) => {
    setMaterialConversion(next);
    saveMaterialConversionConfig(next);
    const nowIso = new Date().toISOString();
    setMaterialLastSavedAt(nowIso);
    showToast(
      'success',
      `Nilai konversi tersimpan: Pasir = ${formatNumberId(next.pasirKgPerM3)} kg/m³ • Batu = ${formatNumberId(next.batuKgPerM3)} kg/m³.`
    );
  };

  const handleUpdateMaterialSheet = (date: string, nextSheet: MaterialDailySheet) => {
    setMaterialSheetsMap((prev) => ({ ...prev, [date]: nextSheet }));
    setMaterialDirty(true);
  };

  const handleSaveMaterialStok = () => {
    saveMaterialConversionConfig(materialConversion);
    saveMaterialDailySheetsMap(materialSheetsMap);
    saveStockOpnameState(stockOpnameState);
    setMaterialDirty(false);
    setOpnameDirty(false);
    setMaterialLastSavedAt(new Date().toISOString());
    showToast(
      'success',
      `Lembar kerja Pemakaian Material & Stok (${formatDateIdShort(selectedJadwalDate)}) berhasil disimpan.`
    );
  };

  const handleChangeStockOpnameState = (next: StockOpnameState) => {
    setStockOpnameState(next);
    setOpnameDirty(true);
  };

  const handleSaveStockOpname = () => {
    if (!opnameDirty && stockOpnameState.lastSavedAt) {
      showToast('success', 'Data Re-set Stock / Opname sudah tersimpan (tidak ada perubahan baru).');
      return;
    }
    const nowIso = new Date().toISOString();
    const savedState: StockOpnameState = {
      ...stockOpnameState,
      lastSavedAt: nowIso,
    };
    setStockOpnameState(savedState);
    saveStockOpnameState(savedState);
    setOpnameDirty(false);
    showToast('success', 'Data Re-set Stock / Opname (Pasir, Batu & Semen per Silo BP) berhasil disimpan.');
  };

  const handleUpdateBhpDailySheet = (date: string, nextSheet: BhpDailySheetOverride) => {
    setBhpSheetsMap((prev) => {
      const nextMap = { ...prev, [date]: nextSheet };
      saveBhpDailySheetsMap(nextMap);
      return nextMap;
    });
    setBhpDirty(true);
  };

  const handleSaveBhp = () => {
    saveBhpDailySheetsMap(bhpSheetsMap);
    setBhpDirty(false);
    setBhpLastSavedAt(new Date().toISOString());
    showToast('success', `Buku Harian Produksi (BHP) tanggal ${formatDateIdShort(selectedJadwalDate)} berhasil disimpan.`);
  };

  const handleApplyStockOpnameToSheet = (
    record: StockOpnameRecord,
    nextOpnameState: StockOpnameState,
    options?: { unchanged?: boolean }
  ) => {
    setStockOpnameState(nextOpnameState);
    saveStockOpnameState(nextOpnameState);
    setOpnameDirty(false);

    const bpIds = activeBpEndpoints.map((e) => e.id);
    const triplet = {
      pasirM3: String(record.pasirM3),
      batuM3: String(record.batuM3),
      semenKg: String(record.semenTotalKg),
    };

    setMaterialSheetsMap((prev) => {
      const existing = prev[record.date] || createEmptyMaterialDailySheet(record.date, bpIds);
      const updatedSheet: MaterialDailySheet = {
        ...existing,
        stokAwalKartu:
          record.targetMode === 'KARTU_DAN_AKTUAL' || record.targetMode === 'KARTU_SAJA'
            ? { ...triplet }
            : existing.stokAwalKartu,
        stokAwalAktual:
          record.targetMode === 'KARTU_DAN_AKTUAL' || record.targetMode === 'AKTUAL_SAJA'
            ? { ...triplet }
            : existing.stokAwalAktual,
      };
      const nextMap = { ...prev, [record.date]: updatedSheet };
      saveMaterialDailySheetsMap(nextMap);
      return nextMap;
    });

    setMaterialDirty(false);
    setMaterialLastSavedAt(record.appliedAt);

    if (options?.unchanged) {
      showToast(
        'success',
        `Data opname (${formatDateIdShort(record.date)}) sudah tersimpan tanpa perubahan — tidak ada riwayat duplikat yang ditambahkan.`
      );
      return;
    }

    showToast(
      'success',
      `Re-set Stock / Opname diterapkan ke Stok Awal (${formatDateIdShort(record.date)}): Pasir ${formatNumberId(record.pasirM3)} m³, Batu ${formatNumberId(record.batuM3)} m³, Semen ${formatNumberId(record.semenTotalTon)} Ton (${formatNumberId(record.semenTotalKg)} kg).`
    );
  };

  const handleUpdateQcSampleField = (
    rowKey: string,
    field: 'jumlahSamplePcs' | 'pembuatSample',
    value: string
  ) => {
    setQcSamplesMap((prev) => {
      const dayMap = prev[selectedJadwalDate] || {};
      const existing = dayMap[rowKey] || { jumlahSamplePcs: '', pembuatSample: '' };
      return {
        ...prev,
        [selectedJadwalDate]: {
          ...dayMap,
          [rowKey]: {
            ...existing,
            [field]: value,
            updatedAt: new Date().toISOString(),
          },
        },
      };
    });
    setQcSamplesDirty(true);
  };

  const handleSaveQcSamples = () => {
    saveQcRealisasiSamplesMap(qcSamplesMap);
    setQcSamplesDirty(false);
    setQcSamplesLastSavedAt(new Date().toISOString());
    showToast(
      'success',
      `Data Sample QC (${formatDateIdShort(selectedJadwalDate)}) berhasil disimpan.`
    );
  };

  // Sinkron otomatis agregat laporan Slump & Sample ke tabel Jadwal dan Realisasi Kepala QC
  const syncLocationsToQcSamplesMap = (
    nextReports: QcSlumpSampleReport[],
    touchedPairs: Array<{ operationalDate: string; locationKey: string }>
  ) => {
    if (touchedPairs.length === 0) return;
    setQcSamplesMap((prev) => {
      const next: QcRealisasiSamplesMap = { ...prev };
      const nowIso = new Date().toISOString();
      for (const pair of touchedPairs) {
        const agg = aggregateQcSamplesForLocation(
          nextReports,
          pair.operationalDate,
          pair.locationKey
        );
        const prevDay = next[pair.operationalDate] ? { ...next[pair.operationalDate] } : {};
        prevDay[pair.locationKey] = {
          jumlahSamplePcs: agg.totalPcs > 0 ? String(agg.totalPcs) : '',
          pembuatSample: agg.pembuatNames.join(', '),
          updatedAt: nowIso,
        };
        next[pair.operationalDate] = prevDay;
      }
      saveQcRealisasiSamplesMap(next);
      return next;
    });
    setQcSamplesDirty(false);
    setQcSamplesLastSavedAt(new Date().toISOString());
  };

  const handleAddSlumpSampleReport = (report: QcSlumpSampleReport) => {
    const activeBranchName =
      normalizeBranchDisplayName(
        report.branchName || qcSyncStatus.branchName || realisasiHeaderConfig.siteName
      ) || 'BAUNG - OKI';
    const enrichedReport: QcSlumpSampleReport = {
      ...report,
      branchName: activeBranchName,
      createdAtMillis: report.createdAtMillis || Date.now(),
    };
    const nextReports = [enrichedReport, ...slumpSampleReports];
    const saved = saveQcSlumpSampleReports(nextReports);
    if (!saved) {
      showToast(
        'error',
        'Penyimpanan lokal penuh untuk foto tambahan. Hapus laporan lama atau gunakan foto berukuran lebih kecil.'
      );
      return;
    }
    setSlumpSampleReports(nextReports);
    syncLocationsToQcSamplesMap(nextReports, [
      { operationalDate: enrichedReport.operationalDate, locationKey: enrichedReport.locationKey },
    ]);
    void pushWebQcReportToSync(enrichedReport);
    showToast(
      'success',
      `Laporan QC ${enrichedReport.namaAnggotaQc} (${enrichedReport.jumlahSamplePcs} pcs, Slump ${enrichedReport.slumpAktualCm} cm) tersimpan & otomatis disinkronkan.`
    );
  };

  const handleDeleteSlumpSampleReport = (reportId: string) => {
    const target = slumpSampleReports.find((r) => r.id === reportId);
    if (!target) return;
    const nextReports = slumpSampleReports.filter((r) => r.id !== reportId);
    setSlumpSampleReports(nextReports);
    saveQcSlumpSampleReports(nextReports);
    void deleteLanQcReport(reportId);
    syncLocationsToQcSamplesMap(nextReports, [
      { operationalDate: target.operationalDate, locationKey: target.locationKey },
    ]);
    showToast(
      'warning',
      `Laporan Slump & Sample dari ${target.namaAnggotaQc} (${target.lokasiCor}) dihapus.`
    );
  };

  const handleImportSlumpSampleReports = (imported: QcSlumpSampleReport[]) => {
    const existingIds = new Set(slumpSampleReports.map((r) => r.id));
    const newlyAdded = imported.filter((r) => !existingIds.has(r.id));
    if (newlyAdded.length === 0) {
      showToast('warning', 'Semua laporan pada file JSON sudah pernah diimpor sebelumnya.');
      return;
    }
    const nextReports = [...newlyAdded, ...slumpSampleReports];
    const saved = saveQcSlumpSampleReports(nextReports);
    if (!saved) {
      showToast('error', 'Penyimpanan lokal penuh saat mengimpor foto laporan Android QC.');
      return;
    }
    setSlumpSampleReports(nextReports);
    const uniquePairs = new Map<string, { operationalDate: string; locationKey: string }>();
    for (const r of newlyAdded) {
      uniquePairs.set(`${r.operationalDate}::${r.locationKey}`, {
        operationalDate: r.operationalDate,
        locationKey: r.locationKey,
      });
    }
    syncLocationsToQcSamplesMap(nextReports, Array.from(uniquePairs.values()));
    showToast(
      'success',
      `${newlyAdded.length} laporan Android QC berhasil diimpor & disinkronkan otomatis.`
    );
  };

  // =========================================================================
  // SINKRONISASI HYBRID CLOUD FIRESTORE + SERVER WI-FI LAN <-> ANDROID QC
  // =========================================================================
  const mergeIncomingQcReports = (
    incoming: QcSlumpSampleReport[],
    notifyNewFromLan = false
  ): number => {
    if (!Array.isArray(incoming) || incoming.length === 0) return 0;
    const current = slumpSampleReportsRef.current;
    const byId = new Map<string, QcSlumpSampleReport>();
    for (const r of current) {
      byId.set(r.id, r);
    }

    const addedReports: QcSlumpSampleReport[] = [];
    const updatedPairs = new Map<string, { operationalDate: string; locationKey: string }>();
    let changedCount = 0;

    const activeBranchName =
      normalizeBranchDisplayName(qcSyncStatus.branchName || realisasiHeaderConfig.siteName) ||
      'BAUNG - OKI';

    for (const rep of incoming) {
      if (!rep || !rep.id) continue;
      // Isolasi multi-cabang: abaikan laporan Cloud dari cabang lain (mis. PEKANBARU saat PC ini PALEMBANG)
      if (rep.branchName && !isSameBranchName(rep.branchName, activeBranchName)) {
        continue;
      }
      const existing = byId.get(rep.id);
      if (!existing) {
        byId.set(rep.id, rep);
        addedReports.push(rep);
        changedCount += 1;
        updatedPairs.set(`${rep.operationalDate}::${rep.locationKey}`, {
          operationalDate: rep.operationalDate,
          locationKey: rep.locationKey,
        });
      } else {
        const incomingUpdated = rep.updatedAt || rep.createdAt || '';
        const existingUpdated = existing.updatedAt || existing.createdAt || '';
        const incomingHasMorePhotos =
          rep.fotoSample.length + rep.fotoSlump.length >
          existing.fotoSample.length + existing.fotoSlump.length;
        if (incomingUpdated > existingUpdated || incomingHasMorePhotos) {
          byId.set(rep.id, rep);
          changedCount += 1;
          updatedPairs.set(`${rep.operationalDate}::${rep.locationKey}`, {
            operationalDate: rep.operationalDate,
            locationKey: rep.locationKey,
          });
        }
      }
    }

    if (changedCount === 0) return 0;

    const merged = Array.from(byId.values()).sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
    slumpSampleReportsRef.current = merged;
    setSlumpSampleReports(merged);
    saveQcSlumpSampleReports(merged);
    syncLocationsToQcSamplesMap(merged, Array.from(updatedPairs.values()));

    if (notifyNewFromLan && addedReports.length > 0) {
      const first = addedReports[0];
      showToast(
        'success',
        addedReports.length === 1
          ? `Laporan Android QC masuk (LAN): ${first.namaAnggotaQc} • ${first.lokasiCor} (${first.jumlahSamplePcs} pcs, Slump ${first.slumpAktualCm} cm)`
          : `${addedReports.length} laporan baru dari Aplikasi Android QC diterima & disinkronkan otomatis.`
      );
    }
    return addedReports.length;
  };

  const mergeIncomingQcReportsRef = useRef(mergeIncomingQcReports);
  mergeIncomingQcReportsRef.current = mergeIncomingQcReports;

  // Tanggal kalender hari ini (reaktif mengikuti jam PC agar saat ganti hari tidak nyangkut di tanggal lama)
  const todayCalendarDate = useMemo(() => {
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, [now]);

  // Helper membangun daftar lokasi cor berjalan & selesai untuk tanggal tertentu (Cloud + LAN)
  const buildAndroidCastingLocationsForDate = useMemo(() => {
    const branchName =
      normalizeBranchDisplayName(qcSyncStatus.branchName || realisasiHeaderConfig.siteName) ||
      'BAUNG - OKI';
    const activeJalurIds = new Set(activeHmiBatches.map((b) => b.jalurId).filter(Boolean));
    const groupNameById: Record<string, string> = {};
    for (const g of jadwalGroups) {
      groupNameById[g.id] = g.name;
    }
    const jadwalById: Record<string, JadwalHariIniRow> = {};
    for (const j of jadwalRows) {
      jadwalById[j.id] = j;
    }

    const parseFlexDec = (raw: string | undefined): number => {
      if (!raw) return 0;
      const n = parseFloat(String(raw).trim().replace(',', '.'));
      return Number.isFinite(n) && n > 0 ? n : 0;
    };

    return (targetDate: string): QcAndroidCastingLocationPayload[] => {
      const byKey = new Map<string, QcAndroidCastingLocationPayload>();

      const relevantBukaJalur = rows.filter((b) => {
        if (b.status !== 'OPEN' && b.status !== 'CLOSED') return false;
        if (b.operationalDate === targetDate) return true;
        // Semua jalur yang masih TERBUKA (OPEN) selalu tampil di tanggal hari ini agar Android QC langsung melihat pengecoran aktif
        if (targetDate === todayCalendarDate && b.status === 'OPEN') return true;
        return false;
      });

      for (const b of relevantBukaJalur) {
        const linkedJadwal = b.sourceJadwalId ? jadwalById[b.sourceJadwalId] : undefined;
        const locationKey = linkedJadwal ? linkedJadwal.id : `BJ-${b.id}`;
        const realVol =
          typeof realisasiByBukaJalurId[b.id] === 'number'
            ? realisasiByBukaJalurId[b.id]
            : Number(b.terkirimVolume) || 0;
        const reqVol = parseFlexDec(b.estimasiVolume);
        const proyekName =
          (linkedJadwal && groupNameById[linkedJadwal.groupId]) || b.namaJalur || 'Jadwal 1';
        const rawSlump = (b.slump || linkedJadwal?.slump || '').trim();
        const slumpTarget = rawSlump && rawSlump !== '-' ? rawSlump : '12 ± 2';
        const rawPlant = b.batchTujuan ? b.batchTujuan.replace(/^BP(\d+)/i, 'BP $1') : '';
        const batchingPlant = rawPlant && rawPlant !== '-' ? rawPlant : 'BP 1';

        byKey.set(locationKey, {
          operationalDate: targetDate,
          locationKey,
          bukaJalurId: b.id,
          branchName,
          proyek: proyekName,
          kontraktor: b.namaKontraktor || linkedJadwal?.pelanggan || '-',
          lokasiCor: b.lokasiProyek || linkedJadwal?.lokasi || locationKey,
          mutuBeton: normalizeHmiMutuBeton(b.mutuBeton || linkedJadwal?.mutuBeton),
          slumpTarget,
          volumeRequest: Math.round(reqVol * 100) / 100,
          volumeRealisasi: Math.round(realVol * 100) / 100,
          statusCor: b.status === 'CLOSED' ? 'SELESAI' : 'BERJALAN',
          isLiveMixing: b.status === 'OPEN' && activeJalurIds.has(b.id),
          batchingPlant,
          mediaCor: linkedJadwal?.mediaCor === 'M' ? 'M' : 'CP',
          openedAt: b.openedAt || null,
          closedAt: b.closedAt || null,
          updatedAtMillis: Date.now(),
        });
      }

      const jadwalOnDate = jadwalRows.filter(
        (j) => (j.scheduleDate || todayCalendarDate) === targetDate
      );
      for (const j of jadwalOnDate) {
        if (byKey.has(j.id)) continue;
        const realVol =
          j.bukaJalurId && typeof realisasiByBukaJalurId[j.bukaJalurId] === 'number'
            ? realisasiByBukaJalurId[j.bukaJalurId]
            : Number(j.realisasiVolume) || 0;
        if (realVol > 0 || j.archivedSessionId) {
          const rawSlump = (j.slump || '').trim();
          byKey.set(j.id, {
            operationalDate: targetDate,
            locationKey: j.id,
            bukaJalurId: j.bukaJalurId || null,
            branchName,
            proyek: groupNameById[j.groupId] || 'Jadwal 1',
            kontraktor: j.pelanggan || '-',
            lokasiCor: j.lokasi || j.id,
            mutuBeton: normalizeHmiMutuBeton(j.mutuBeton),
            slumpTarget: rawSlump && rawSlump !== '-' ? rawSlump : '12 ± 2',
            volumeRequest: Math.round(parseFlexDec(j.volume) * 100) / 100,
            volumeRealisasi: Math.round(realVol * 100) / 100,
            statusCor: j.archivedSessionId ? 'SELESAI' : 'BERJALAN',
            isLiveMixing: false,
            batchingPlant: 'BP 1',
            mediaCor: j.mediaCor === 'M' ? 'M' : 'CP',
            openedAt: j.sentAt || null,
            closedAt: j.archivedAt || null,
            updatedAtMillis: Date.now(),
          });
        }
      }

      return Array.from(byKey.values());
    };
  }, [
    rows,
    jadwalRows,
    jadwalGroups,
    realisasiByBukaJalurId,
    activeHmiBatches,
    todayCalendarDate,
    qcSyncStatus.branchName,
    realisasiHeaderConfig.siteName,
  ]);

  const androidCastingLocationsForToday = useMemo(
    () => buildAndroidCastingLocationsForDate(todayCalendarDate),
    [buildAndroidCastingLocationsForDate, todayCalendarDate]
  );

  const androidCastingLocationsForSelectedDate = useMemo(
    () =>
      selectedJadwalDate === todayCalendarDate
        ? androidCastingLocationsForToday
        : buildAndroidCastingLocationsForDate(selectedJadwalDate),
    [
      buildAndroidCastingLocationsForDate,
      selectedJadwalDate,
      todayCalendarDate,
      androidCastingLocationsForToday,
    ]
  );

  // 1. Muat status Cloud + LAN Android QC dan dengarkan perubahan status real-time
  useEffect(() => {
    let active = true;
    void getQcSyncStatus().then((status) => {
      if (active) setQcSyncStatus(status);
    });
    const unsubStatus = subscribeQcSyncStatus((status) => {
      if (active) setQcSyncStatus(status);
    });
    const unsubLanReport = subscribeQcLanIncomingReports((report) => {
      mergeIncomingQcReportsRef.current([report], true);
    });
    return () => {
      active = false;
      unsubStatus();
      unsubLanReport();
    };
  }, []);

  // 2. Auto-publish daftar lokasi cor berjalan/selesai ke Cloud Firestore + LAN setiap ada perubahan.
  // Selalu mempublikasikan tanggal kalender HARI INI (todayCalendarDate) agar jalur OPEN tidak nyangkut di tanggal lama,
  // serta ikut mempublikasikan selectedJadwalDate jika sedang melihat tanggal lain.
  useEffect(() => {
    if (!qcSyncStatus.supported) return;
    const branchName =
      normalizeBranchDisplayName(qcSyncStatus.branchName || realisasiHeaderConfig.siteName) ||
      'BAUNG - OKI';
    const companyName = (realisasiHeaderConfig.companyName || 'PT FARIKA RIAU PERKASA').trim();
    const siteName = (realisasiHeaderConfig.siteName || `Site Batching Plant ${branchName}`).trim();

    const sig = JSON.stringify({
      todayDate: todayCalendarDate,
      selectedDate: selectedJadwalDate,
      branchName,
      companyName,
      siteName,
      cloudReady: qcSyncStatus.cloudEnabled && qcSyncStatus.cloudConfigured,
      lanEnabled: qcSyncStatus.lanEnabled,
      todayLocations: androidCastingLocationsForToday.map(({ updatedAtMillis: _ts, ...rest }) => rest),
      selectedLocations:
        selectedJadwalDate === todayCalendarDate
          ? []
          : androidCastingLocationsForSelectedDate.map(({ updatedAtMillis: _ts, ...rest }) => rest),
    });
    if (sig === lastPublishedQcLocationsSigRef.current) return;

    const timer = window.setTimeout(() => {
      lastPublishedQcLocationsSigRef.current = sig;
      const nowMs = Date.now();
      const tasks: Promise<unknown>[] = [
        publishQcCastingLocations({
          operationalDate: todayCalendarDate,
          branchName,
          companyName,
          siteName,
          locations: androidCastingLocationsForToday.map((loc) => ({
            ...loc,
            updatedAtMillis: nowMs,
          })),
        }),
      ];
      if (selectedJadwalDate !== todayCalendarDate && androidCastingLocationsForSelectedDate.length > 0) {
        tasks.push(
          publishQcCastingLocations({
            operationalDate: selectedJadwalDate,
            branchName,
            companyName,
            siteName,
            locations: androidCastingLocationsForSelectedDate.map((loc) => ({
              ...loc,
              updatedAtMillis: nowMs,
            })),
          })
        );
      }
      void Promise.all(tasks);
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [
    todayCalendarDate,
    selectedJadwalDate,
    androidCastingLocationsForToday,
    androidCastingLocationsForSelectedDate,
    qcSyncStatus.supported,
    qcSyncStatus.branchName,
    qcSyncStatus.cloudEnabled,
    qcSyncStatus.cloudConfigured,
    qcSyncStatus.lanEnabled,
    realisasiHeaderConfig.companyName,
    realisasiHeaderConfig.siteName,
  ]);

  // 3. Tarik laporan Slump & Sample dari Cloud Firestore + LAN untuk tanggal hari ini & tanggal terpilih tiap 15 detik
  useEffect(() => {
    if (!qcSyncStatus.supported) return;
    let active = true;

    const runPull = async () => {
      const datesToPull =
        selectedJadwalDate === todayCalendarDate
          ? [todayCalendarDate]
          : [todayCalendarDate, selectedJadwalDate];
      const results = await Promise.all(datesToPull.map((d) => pullQcSlumpSampleReports(d)));
      if (!active) return;
      const allReports = results.flatMap((r) => r.reports);
      if (allReports.length > 0) {
        mergeIncomingQcReportsRef.current(allReports, false);
      }
    };

    void runPull();
    const interval = window.setInterval(() => {
      void runPull();
    }, 15000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [
    todayCalendarDate,
    selectedJadwalDate,
    qcSyncStatus.supported,
    qcSyncStatus.cloudEnabled,
    qcSyncStatus.cloudConfigured,
    qcSyncStatus.lanRunning,
  ]);

  const handleManualSyncQcAndroid = async () => {
    if (isSyncingQcAndroid) return;
    if (!qcSyncStatus.supported) {
      showToast(
        'warning',
        'Sinkronisasi Cloud Firestore & Server LAN hanya berjalan penuh pada aplikasi Desktop Electron (.exe).'
      );
      return;
    }

    setIsSyncingQcAndroid(true);
    try {
      const branchName =
        normalizeBranchDisplayName(qcSyncStatus.branchName || realisasiHeaderConfig.siteName) ||
        'BAUNG - OKI';
      const companyName = (realisasiHeaderConfig.companyName || 'PT FARIKA RIAU PERKASA').trim();
      const siteName = (realisasiHeaderConfig.siteName || `Site Batching Plant ${branchName}`).trim();
      const nowMs = Date.now();

      const pushTodayPromise = publishQcCastingLocations({
        operationalDate: todayCalendarDate,
        branchName,
        companyName,
        siteName,
        forceBranchRegister: true,
        locations: androidCastingLocationsForToday.map((loc) => ({
          ...loc,
          updatedAtMillis: nowMs,
        })),
      });

      const pushSelectedPromise =
        selectedJadwalDate !== todayCalendarDate && androidCastingLocationsForSelectedDate.length > 0
          ? publishQcCastingLocations({
              operationalDate: selectedJadwalDate,
              branchName,
              companyName,
              siteName,
              locations: androidCastingLocationsForSelectedDate.map((loc) => ({
                ...loc,
                updatedAtMillis: nowMs,
              })),
            })
          : Promise.resolve(null);

      const pullDates =
        selectedJadwalDate === todayCalendarDate
          ? [todayCalendarDate]
          : [todayCalendarDate, selectedJadwalDate];

      const [pushTodayRes, , ...pullResults] = await Promise.all([
        pushTodayPromise,
        pushSelectedPromise,
        ...pullDates.map((d) => pullQcSlumpSampleReports(d)),
      ]);

      const combinedReports = pullResults.flatMap((r) => r.reports);
      const totalLanCount = pullResults.reduce((sum, r) => sum + r.lanCount, 0);
      const firstPullCloudError = pullResults.find((r) => r.cloudError)?.cloudError || null;
      const addedCount = mergeIncomingQcReportsRef.current(combinedReports, false);
      const refreshedStatus = await getQcSyncStatus();
      setQcSyncStatus(refreshedStatus);

      if (pushTodayRes.cloudError || firstPullCloudError) {
        showToast(
          'warning',
          `Sinkron LAN OK (${androidCastingLocationsForToday.length} lokasi hari ini, ${totalLanCount} laporan). Cloud: ${pushTodayRes.cloudError || firstPullCloudError}`
        );
      } else if (!refreshedStatus.cloudConfigured) {
        showToast(
          'success',
          `Sinkron LAN selesai: ${androidCastingLocationsForToday.length} lokasi cor (${todayCalendarDate}) siap di :${refreshedStatus.lanPort}, ${totalLanCount} laporan LAN (${addedCount} baru).`
        );
      } else {
        showToast(
          'success',
          `Sinkron Cloud & LAN selesai: ${androidCastingLocationsForToday.length} lokasi cor (${todayCalendarDate}) & cabang ${branchName} terkirim, ${combinedReports.length} laporan ditemukan (${addedCount} baru).`
        );
      }
    } finally {
      setIsSyncingQcAndroid(false);
    }
  };

  // Shortcut keyboard Ctrl+S untuk langsung simpan halaman aktif
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (isKepalaQc && activeTab === 'realisasi') {
          e.preventDefault();
          handleSaveQcSamples();
          return;
        }
        if (isReadOnly) return;
        if (activeTab === 'jadwal_hari_ini') {
          e.preventDefault();
          handleSaveJadwal();
        } else if (activeTab === 'buka_jalur') {
          e.preventDefault();
          handleSaveBukaJalur();
        } else if (activeTab === 'realisasi') {
          e.preventDefault();
          handleSaveRealisasi();
        } else if (activeTab === 'material_stok') {
          e.preventDefault();
          handleSaveMaterialStok();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isKepalaQc,
    isReadOnly,
    activeTab,
    qcSamplesMap,
    jadwalRows,
    rows,
    realisasiHeaderConfig,
    realisasiDailyOverridesMap,
    materialConversion,
    materialSheetsMap,
    selectedJadwalDate,
  ]);

  // Kirim jadwal buka jalur ke komputer HMI tujuan (LAN best-effort, tetap tersimpan lokal agar siap disambungkan)
  const syncJalurToLanHmi = async (
    targetEndpoints: BpEndpointConfig[],
    endpointPath: string,
    payload: unknown
  ): Promise<{ reached: string[]; failed: string[]; rejectedError?: string }> => {
    const reached: string[] = [];
    const failed: string[] = [];
    let rejectedError: string | undefined;

    await Promise.all(
      targetEndpoints.map(async (bp) => {
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 2200);
        try {
          const res = await fetch(`http://${bp.host}:${bp.port}${endpointPath}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: controller.signal,
          });
          if (res.ok) {
            reached.push(bp.label);
          } else {
            failed.push(bp.label);
            if (res.status === 400) {
              try {
                const errJson = (await res.json()) as { error?: string };
                if (errJson?.error) rejectedError = errJson.error;
              } catch {
                // ignore parse error
              }
            }
          }
        } catch {
          failed.push(bp.label);
        } finally {
          window.clearTimeout(timeoutId);
        }
      })
    );

    return { reached, failed, rejectedError };
  };

  // Aksi tombol "Buka Jalur" pada 1 baris lokasi
  const handleOpenJalurRow = async (row: BukaJalurRow) => {
    const estVol = parseFloat(row.estimasiVolume);
    const normalizedMutu = normalizeHmiMutuBeton(row.mutuBeton);
    if (!normalizedMutu) {
      showToast('error', `No. ${row.noUrut}: Mutu Beton wajib diisi sebelum Buka Jalur.`);
      return;
    }
    if (!Number.isFinite(estVol) || estVol <= 0) {
      showToast('error', `No. ${row.noUrut}: Volume Request harus lebih besar dari 0 m³.`);
      return;
    }
    if (!row.namaKontraktor.trim()) {
      showToast('error', `No. ${row.noUrut}: Nama Kontraktor wajib diisi.`);
      return;
    }
    if (!row.lokasiProyek.trim()) {
      showToast('error', `No. ${row.noUrut}: Lokasi Proyek wajib diisi.`);
      return;
    }

    const openedIso = new Date().toISOString();
    const opDate = getTodayOperationalDate();
    const updatedRow: BukaJalurRow = {
      ...row,
      mutuBeton: normalizedMutu,
      status: 'OPEN',
      operationalDate: opDate,
      openedAt: openedIso,
      closedAt: null,
    };

    setRows((prev) => prev.map((r) => (r.id === row.id ? updatedRow : r)));
    setBukaJalurDirty(false);
    setBukaJalurLastSavedAt(openedIso);

    const lanResult = await syncJalurToLanHmi(activeBpEndpoints, '/api/ticketing/jalur/open', {
      jalur: updatedRow,
      sentAt: openedIso,
    });

    if (lanResult.reached.length > 0) {
      showToast(
        'success',
        `Jalur No. ${row.noUrut} (${row.namaKontraktor} - ${row.lokasiProyek}) DIBUKA & terkirim ke ${lanResult.reached.join(', ')}.`
      );
    } else {
      showToast(
        'warning',
        `Jalur No. ${row.noUrut} (${row.lokasiProyek}) resmi DIBUKA (tersimpan lokal — menunggu sinkronisasi LAN ke HMI).`
      );
    }
  };

  // Aksi tombol "Kirim" -> kirim perintah loading ke komputer HMI tujuan (BP 1 / BP 2 / BP 3)
  // Dilengkapi kunci pengaman kumulatif agar total pengiriman tidak pernah melampaui Volume Request
  const handleSendOrderToBp = async (row: BukaJalurRow) => {
    if (row.status !== 'OPEN') {
      showToast('error', `Klik "Buka Jalur" terlebih dahulu untuk No. ${row.noUrut} sebelum mengirim perintah loading.`);
      return;
    }
    const vol = roundMat2(parseFloat(String(row.kirimVolume).replace(',', '.')));
    if (!Number.isFinite(vol) || vol <= 0) {
      showToast('error', `No. ${row.noUrut}: Isi kolom Volume pengiriman (> 0 m³) sebelum klik Kirim.`);
      return;
    }

    const topupRaw = String(row.topupVolume ?? '').trim();
    const parsedTopup = topupRaw === '' ? 0 : roundMat2(parseFloat(topupRaw.replace(',', '.')));
    if (
      topupRaw !== '' &&
      (!Number.isFinite(parsedTopup) || parsedTopup < 0 || parsedTopup >= vol)
    ) {
      showToast(
        'error',
        `No. ${row.noUrut}: Nilai Topup (${topupRaw} m³) harus >= 0 dan lebih kecil dari Volume pengiriman (${formatNumberId(vol)} m³).`
      );
      return;
    }
    const topupVol = Number.isFinite(parsedTopup) && parsedTopup > 0 ? parsedTopup : 0;
    const effectiveMixVol = roundMat2(Math.max(0.1, vol - topupVol));

    if (vol > MAX_DISPATCH_VOLUME_PER_SEND + 1e-6) {
      showToast(
        'error',
        `Volume pengiriman ${formatNumberId(vol)} m³ melebihi batas maksimal ${MAX_DISPATCH_VOLUME_PER_SEND} m³ per kirim (sesuai kapasitas Twin Shaft Mixer). Silakan kirim maksimal 7 m³ per pengiriman.`
      );
      return;
    }

    const quota = getRowQuotaMetrics(row);
    if (quota.volumeRequest <= 0) {
      showToast('error', `No. ${row.noUrut}: Volume Request harus diisi (> 0 m³) sebelum mengirim perintah loading.`);
      return;
    }

    if (quota.sisaBisaDikirim <= 0) {
      showToast(
        'error',
        `No. ${row.noUrut} (${row.lokasiProyek}): Volume Request ${formatNumberId(quota.volumeRequest)} m³ sudah terpenuhi/sedang antre penuh di HMI (Terkirim: ${formatNumberId(quota.terkirim)} m³${quota.pendingAtHmiVolume > 0 ? `, Antre HMI: ${formatNumberId(quota.pendingAtHmiVolume)} m³` : ''}). Sisa yang bisa dikirim: 0 m³.`
      );
      return;
    }

    if (vol > quota.sisaBisaDikirim + 1e-6) {
      showToast(
        'error',
        `Perintah ${formatNumberId(vol)} m³ melebihi Sisa Request! Volume Request ${formatNumberId(quota.volumeRequest)} m³, sudah dikirim/antre ${formatNumberId(quota.committedVolume)} m³. Sisa yang masih bisa dikirim hanya ${formatNumberId(quota.sisaBisaDikirim)} m³.`
      );
      return;
    }

    const targetBp =
      plantConfig.endpoints.find((b) => b.id === row.batchTujuan) || activeBpEndpoints[0];
    if (!targetBp) {
      showToast('error', 'Batch Tujuan belum dipilih.');
      return;
    }

    // Pengaman maksimal 2 perintah aktif (1 sedang PROSES + 1 ANTRIAN)
    const rowQueue = getRowDispatchQueueMetrics(row);
    const bpQueue = getBpDispatchQueueMetrics(targetBp.id);
    if (rowQueue.totalActiveCount >= MAX_ACTIVE_DISPATCHES_ON_HMI) {
      showToast(
        'error',
        `Tidak dapat mengirim perintah lagi untuk No. ${row.noUrut} (${row.lokasiProyek}): sudah ada ${rowQueue.totalActiveCount} perintah aktif (${rowQueue.statusLabel} & Antrian : ${rowQueue.antrianDisplayCount}). Tunggu proses di HMI selesai atau dibatalkan.`
      );
      return;
    }
    if (bpQueue.totalActiveCount >= MAX_ACTIVE_DISPATCHES_ON_HMI) {
      showToast(
        'error',
        `${targetBp.label} sedang penuh (maksimal 2 perintah aktif: ${bpQueue.prosesCount > 0 ? 'Proses' : 'Pending'} & Antrian : ${bpQueue.antrianDisplayCount}). Tunggu salah satu proses di ${targetBp.label} selesai atau dibatalkan.`
      );
      return;
    }

    const sentIso = new Date().toISOString();
    const dispatchId = `DSP-${Date.now()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
    const normalizedMutu = normalizeHmiMutuBeton(row.mutuBeton);

    setInFlightDispatchCount((c) => c + 1);
    let lanResult: { reached: string[]; failed: string[]; rejectedError?: string } = {
      reached: [],
      failed: [],
    };
    try {
      lanResult = await syncJalurToLanHmi([targetBp], '/api/ticketing/dispatch', {
        dispatchId,
        jalurId: row.id,
        noUrut: row.noUrut,
        namaJalur: row.namaJalur,
        operationalDate: row.operationalDate,
        mutuBeton: normalizedMutu,
        slump: row.slump,
        estimasiVolume: quota.volumeRequest,
        namaKontraktor: row.namaKontraktor,
        lokasiProyek: row.lokasiProyek,
        batchTujuan: targetBp.id,
        volume: vol,
        topupVolume: topupVol,
        sentAt: sentIso,
        sentBy: currentUser.fullName || currentUser.username || 'Admin Ticketing',
      });
    } finally {
      setInFlightDispatchCount((c) => Math.max(0, c - 1));
    }

    if (lanResult.rejectedError) {
      showToast('error', lanResult.rejectedError);
      return;
    }

    const isSentLan = lanResult.reached.length > 0;
    const newRecord: TicketingDispatchRecord = {
      id: dispatchId,
      jalurId: row.id,
      noUrut: row.noUrut,
      namaJalur: row.namaJalur,
      operationalDate: row.operationalDate,
      mutuBeton: normalizedMutu,
      slump: row.slump,
      namaKontraktor: row.namaKontraktor,
      lokasiProyek: row.lokasiProyek,
      batchTujuan: targetBp.id,
      batchLabel: targetBp.label,
      volume: vol,
      topupVolume: topupVol > 0 ? topupVol : undefined,
      sentAt: sentIso,
      deliveryState: isSentLan ? 'SENT_LAN' : 'QUEUED_LOCAL',
      hmiStatus: isSentLan ? 'PENDING_HMI' : undefined,
      deliveryNote: isSentLan
        ? `Terkirim ke ${targetBp.label} (${targetBp.host}:${targetBp.port})`
        : `Tercatat antrean untuk ${targetBp.label} (HMI LAN belum terhubung)`,
    };

    setDispatches((prev) => [newRecord, ...prev]);
    setRows((prev) =>
      prev.map((r) =>
        r.id === row.id
          ? {
              ...r,
              dispatchCount: isSentLan ? (r.dispatchCount || 0) + 1 : r.dispatchCount || 0,
              kirimVolume: '',
              topupVolume: '',
            }
          : r
      )
    );

    const sisaSetelahKirim = roundMat2(Math.max(0, quota.sisaBisaDikirim - vol));
    const topupSuffix =
      topupVol > 0
        ? ` (Topup ${formatNumberId(topupVol)} m³ JMF → Mixing nyata ${formatNumberId(effectiveMixVol)} m³)`
        : '';
    if (isSentLan) {
      showToast(
        'success',
        `Perintah loading ${formatNumberId(vol)} m³${topupSuffix} (${row.mutuBeton}) untuk ${row.lokasiProyek} berhasil dikirim ke ${targetBp.label}. Sisa yang masih bisa dikirim: ${formatNumberId(sisaSetelahKirim)} m³.`
      );
    } else {
      showToast(
        'warning',
        `Gagal menjangkau ${targetBp.label} (${targetBp.host}:${targetBp.port} belum merespons LAN). Perintah tidak masuk antrean HMI.`
      );
    }
  };

  // Pembatalan perintah yang masih berada di tahap ANTRIAN / PENDING (belum dikonfirmasi operator HMI)
  const handleExecuteCancelQueuedDispatch = async (forceLocal = false) => {
    if (!confirmCancelDispatch || isCancellingDispatch) return;
    const targetDispatch = confirmCancelDispatch.dispatch;
    const targetBp =
      plantConfig.endpoints.find((b) => b.id === targetDispatch.batchTujuan) || activeBpEndpoints[0];

    setIsCancellingDispatch(true);
    try {
      if (!forceLocal) {
        if (!targetBp) {
          setConfirmCancelDispatch({
            dispatch: targetDispatch,
            offlineError: 'Endpoint PC HMI tujuan tidak ditemukan.',
          });
          return;
        }
        const cancelRes = await cancelQueuedDispatchOnHmi(targetBp, {
          dispatchId: targetDispatch.id,
          jalurId: targetDispatch.jalurId,
          volume: targetDispatch.volume,
          cancelledBy: currentUser.fullName || currentUser.username || 'Admin Ticketing',
          reason: `Dibatalkan ${currentUser.fullName || currentUser.username || 'Admin Ticketing'} saat masih antrian`,
        });

        if (cancelRes.alreadyProcessing) {
          setDispatches((prev) => {
            const next = prev.map((d) =>
              d.id === targetDispatch.id
                ? {
                    ...d,
                    hmiStatus: 'ACCEPTED' as const,
                    deliveryNote: `Sudah dikonfirmasi operator ${targetBp.label} (PROSES)`,
                  }
                : d
            );
            saveTicketingDispatches(next);
            return next;
          });
          setConfirmCancelDispatch(null);
          showToast(
            'error',
            cancelRes.error ||
              'Perintah sudah dikonfirmasi operator dan sedang diproses (PROSES) di HMI, tidak dapat dibatalkan.'
          );
          return;
        }

        if (cancelRes.alreadyCompleted) {
          setDispatches((prev) => {
            const next = prev.map((d) =>
              d.id === targetDispatch.id ? { ...d, hmiStatus: 'COMPLETED' as const } : d
            );
            saveTicketingDispatches(next);
            return next;
          });
          setConfirmCancelDispatch(null);
          showToast('warning', cancelRes.error || 'Perintah sudah selesai diproduksi di HMI.');
          return;
        }

        if (!cancelRes.ok) {
          setConfirmCancelDispatch({
            dispatch: targetDispatch,
            offlineError:
              cancelRes.error ||
              `PC HMI ${targetBp.label} belum merespons di LAN. Pastikan jaringan terhubung agar perintah terhapus di layar HMI.`,
          });
          showToast(
            'warning',
            cancelRes.error || `Gagal menghubungi ${targetBp.label} untuk membatalkan antrian.`
          );
          return;
        }
      }

      const cancelledIso = new Date().toISOString();
      notifiedRejectedDispatchIdsRef.current.add(targetDispatch.id);

      setDispatches((prev) => {
        const next = prev.map((d) =>
          d.id === targetDispatch.id
            ? {
                ...d,
                hmiStatus: 'REJECTED' as const,
                rejectedAt: cancelledIso,
                deliveryNote: forceLocal
                  ? `Dibatalkan lokal oleh Admin Ticketing (HMI offline)`
                  : `Dibatalkan Admin Ticketing saat masih antrian`,
              }
            : d
        );
        saveTicketingDispatches(next);
        return next;
      });

      setRows((prev) => {
        const next = prev.map((r) =>
          r.id === targetDispatch.jalurId
            ? { ...r, dispatchCount: Math.max(0, (r.dispatchCount || 0) - 1) }
            : r
        );
        saveBukaJalurRows(next);
        return next;
      });

      setConfirmCancelDispatch(null);
      showToast(
        'success',
        `Perintah antrian ${formatNumberId(targetDispatch.volume)} m³ (${targetDispatch.lokasiProyek}) berhasil dibatalkan. Kuota Sisa Request & slot antrian HMI dikembalikan.`
      );
    } finally {
      setIsCancellingDispatch(false);
    }
  };

  // Konfirmasi & eksekusi "Tutup Jalur" KHUSUS 1 lokasi proyek saja
  const handleConfirmCloseJalurRow = async () => {
    if (!confirmCloseRow) return;
    const targetRow = confirmCloseRow;
    const rowQueueNow = getRowDispatchQueueMetrics(targetRow);
    if (inFlightDispatchCount > 0 || rowQueueNow.totalActiveCount > 0) {
      showToast(
        'error',
        `Tidak dapat menutup jalur "${targetRow.lokasiProyek}" karena masih ada proses produksi (${rowQueueNow.statusLabel}) atau antrian aktif (Antrian : ${rowQueueNow.antrianDisplayCount}). Selesaikan proses atau batalkan antrian terlebih dahulu.`
      );
      setConfirmCloseRow(null);
      return;
    }

    const closedIso = new Date().toISOString();

    setRows((prev) =>
      prev.map((r) =>
        r.id === targetRow.id
          ? {
              ...r,
              status: 'CLOSED',
              closedAt: closedIso,
            }
          : r
      )
    );
    setConfirmCloseRow(null);

    await syncJalurToLanHmi(activeBpEndpoints, '/api/ticketing/jalur/close', {
      jalurId: targetRow.id,
      noUrut: targetRow.noUrut,
      lokasiProyek: targetRow.lokasiProyek,
      namaKontraktor: targetRow.namaKontraktor,
      operationalDate: targetRow.operationalDate,
      closedAt: closedIso,
    });

    showToast(
      'success',
      `Jalur khusus lokasi "${targetRow.lokasiProyek}" (${targetRow.namaKontraktor}) telah DITUTUP dan langsung dipindahkan ke menu Tutup Jalur.`
    );
  };

  // Eksekusi tombol besar "Tutup Jalur Produksi" di menu Tutup Jalur (dengan pengaman interlock produksi & antrian aktif)
  // Setelah seluruh produksi ditutup total, otomatis mengisi lembar kerja "Pemakaian Material & Stok"
  // KECUALI kolom Pemasukan Material (tetap diisi manual oleh admin / siap integrasi aplikasi Logistik).
  const handleConfirmCloseProduction = async (session: ProductionCloseSession) => {
    const hasOpenRows = rows.some((r) => r.status === 'OPEN' && !r.archivedSessionId);
    const hasRunningHmi =
      (hmiSyncData?.runningBpIds?.length || 0) > 0 || activeHmiBatches.length > 0;
    const hasActiveProcessOrQueue = globalActiveOrderMetrics.totalActiveCount > 0;
    if (inFlightDispatchCount > 0 || hasOpenRows || hasRunningHmi || hasActiveProcessOrQueue) {
      showToast(
        'error',
        'Tidak dapat menutup jalur produksi karena masih ada proses produksi berjalan, perintah dalam antrian, atau jalur yang masih terbuka.'
      );
      return;
    }

    const targetDate = session.operationalDate;
    const itemIdSet = new Set(session.items.map((i) => i.id));
    const latestRealisasiByRowId: Record<string, number> = {};
    for (const r of rows) {
      latestRealisasiByRowId[r.id] = Number(r.terkirimVolume) || 0;
    }

    // 1. Tutup & arsipkan seluruh baris Buka Jalur & Tutup Jalur untuk hari tersebut (termasuk DRAFT yang belum dibuka)
    setRows((prev) => {
      const next = prev.map((r) => {
        if (itemIdSet.has(r.id)) {
          return { ...r, archivedSessionId: session.id };
        }
        if (!r.archivedSessionId && r.status === 'DRAFT' && r.operationalDate <= targetDate) {
          return { ...r, archivedSessionId: session.id };
        }
        return r;
      });
      saveBukaJalurRows(next);
      return next;
    });

    // 2. Tutup & arsipkan seluruh Jadwal Hari Ini pada tanggal tersebut (bekukan realisasiVolume aktual HMI)
    setJadwalRows((prev) => {
      const next = prev.map((j) => {
        const jDate = j.scheduleDate || targetDate;
        if (jDate !== targetDate || j.archivedSessionId) return j;
        const frozenRealisasi =
          j.bukaJalurId && typeof latestRealisasiByRowId[j.bukaJalurId] === 'number'
            ? latestRealisasiByRowId[j.bukaJalurId]
            : Number(j.realisasiVolume) || 0;
        return {
          ...j,
          realisasiVolume: frozenRealisasi,
          archivedSessionId: session.id,
          archivedAt: session.closedAt,
        };
      });
      saveJadwalHariIniRows(next);
      return next;
    });

    // 3. Tutup & arsipkan lembar Jadwal & Realisasi (bekukan Finish Loading jika belum terisi)
    setRealisasiDailyOverridesMap((prev) => {
      const existing = prev[targetDate] || {};
      const nextMap = {
        ...prev,
        [targetDate]: {
          ...existing,
          finishLoading: existing.finishLoading?.trim()
            ? existing.finishLoading
            : formatLoadingTimestampId(session.closedAt),
        },
      };
      saveRealisasiDailyOverridesMap(nextMap);
      return nextMap;
    });
    saveRealisasiHeaderConfig(realisasiHeaderConfig);

    // 4. Tutup & arsipkan lembar Buku Harian Produksi (BHP)
    setBhpSheetsMap((prev) => {
      const existing = prev[targetDate] || createEmptyBhpDailySheet(targetDate);
      const archivedBhp: BhpDailySheetOverride = {
        ...existing,
        updatedAt: session.closedAt,
        archivedSessionId: session.id,
        archivedAt: session.closedAt,
      };
      const nextMap = { ...prev, [targetDate]: archivedBhp };
      saveBhpDailySheetsMap(nextMap);
      return nextMap;
    });

    // 5. Simpan sesi penutupan ke Riwayat Tutup Jalur Produksi
    const nextClosedSessions = [session, ...closedSessions].slice(0, 100);
    setClosedSessions(nextClosedSessions);
    saveClosedProductionSessions(nextClosedSessions);

    await syncJalurToLanHmi(activeBpEndpoints, '/api/ticketing/jalur/close', {
      type: 'PRODUCTION_CLOSE',
      sessionId: session.id,
      operationalDate: session.operationalDate,
      totalVolume: session.totalVolume,
      closedAt: session.closedAt,
    });

    // Tarik rekap final terbaru dari seluruh PC HMI LAN untuk tanggal operasional sesi ini
    let finalHmiAgg: HmiSyncedDayAggregate | null = null;
    if (activeBpEndpoints.length > 0) {
      try {
        const pulled = await fetchAllPlantsDailySummary(activeBpEndpoints, session.operationalDate);
        if (pulled.onlineBpIds.length > 0 || pulled.totalBatches > 0) {
          finalHmiAgg = pulled;
          setHmiSyncData(pulled);
        }
      } catch {
        // LAN offline — gunakan cache HMI terakhir jika tanggal cocok atau fallback ke rangkuman sesi
      }
    }
    if (!finalHmiAgg && hmiSyncData && hmiSyncData.operationalDate === session.operationalDate) {
      finalHmiAgg = hmiSyncData;
    }

    // Isi otomatis kolom-kolom "Pemakaian Material & Stok" (Job Mix, Aktual, Deviasi, Operator, Stok Awal jika kosong,
    // Pemakaian & Stok Akhir) — TANPA mengubah kolom "Pemasukan Material" (manual admin / aplikasi Logistik).
    const targetBpIds = activeBpEndpoints.map((b) => b.id);

    setMaterialSheetsMap((prev) => {
      const baseSheet = prev[targetDate] || createEmptyMaterialDailySheet(targetDate, targetBpIds);
      const mergedUsageRows: MaterialUsageRow[] = [];

      for (const bpId of targetBpIds) {
        const hmiRows = finalHmiAgg?.usageRowsByBpId[bpId];
        if (hmiRows && hmiRows.length > 0) {
          mergedUsageRows.push(...hmiRows);
          const padCount = Math.max(0, 4 - hmiRows.length);
          for (let i = 0; i < padCount; i++) {
            mergedUsageRows.push(createEmptyMaterialUsageRow(bpId, `-pad${i}`));
          }
          continue;
        }

        // Fallback jika PC HMI offline: bangun baris per Mutu dari rangkuman sesi Tutup Jalur Produksi
        const bpSummary = session.bpSummaries.find((s) => s.bpId === bpId);
        const existingBpRows = baseSheet.usageRows.filter((r) => r.bpId === bpId);
        const bpMutuEntries = bpSummary
          ? Object.entries(bpSummary.byMutu).filter(([, vol]) => Number(vol) > 0)
          : [];
        if (bpMutuEntries.length > 0) {
          const generatedRows: MaterialUsageRow[] = bpMutuEntries.map(([mutuBeton, volume], idx) => {
            const normMutu = normalizeHmiMutuBeton(mutuBeton);
            const matchedExisting = existingBpRows.find(
              (er) => normalizeHmiMutuBeton(er.mutuBeton) === normMutu
            );
            return {
              id: matchedExisting?.id || `MU-CLS-${bpId}-${idx}-${Date.now().toString(36)}`,
              bpId,
              mutuBeton,
              volume: String(roundMat2(Number(volume))),
              jobMixPasir: matchedExisting?.jobMixPasir || '',
              jobMixBatu: matchedExisting?.jobMixBatu || '',
              jobMixSemen: matchedExisting?.jobMixSemen || '',
              jobMixAir: matchedExisting?.jobMixAir || '',
              aktualPasir: matchedExisting?.aktualPasir || '',
              aktualBatu: matchedExisting?.aktualBatu || '',
              aktualSemen: matchedExisting?.aktualSemen || '',
              aktualAir: matchedExisting?.aktualAir || '',
            };
          });
          mergedUsageRows.push(...generatedRows);
          const padCount = Math.max(0, 4 - generatedRows.length);
          for (let i = 0; i < padCount; i++) {
            mergedUsageRows.push(createEmptyMaterialUsageRow(bpId, `-pad${i}`));
          }
        } else if (existingBpRows.length > 0) {
          mergedUsageRows.push(...existingBpRows);
        } else {
          for (let i = 0; i < 4; i++) {
            mergedUsageRows.push(createEmptyMaterialUsageRow(bpId, `-e${i}`));
          }
        }
      }

      // Isi deviasi operator yang login & bertugas dari HMI
      let mergedOperators: OperatorDeviationRow[] = baseSheet.operators;
      if (finalHmiAgg && finalHmiAgg.consolidatedOperators.length > 0) {
        mergedOperators = finalHmiAgg.consolidatedOperators.map((op) => {
          const pctStr =
            op.deviasiNonAirPct !== null
              ? `${op.deviasiNonAirPct > 0 ? '+' : ''}${formatNumberId(op.deviasiNonAirPct)}%`
              : '0%';
          return {
            id: `OP-HMI-${op.operatorName.replace(/\s+/g, '_')}`,
            nama: op.operatorName,
            bpId: op.bpIds.length === 1 ? op.bpIds[0] : '',
            deviasiPct: pctStr,
          };
        });
      }

      // Isi Stok Awal otomatis hanya jika masih kosong (ambil dari Stok Akhir kemarin atau Opname terakhir)
      let nextStokAwalKartu = baseSheet.stokAwalKartu;
      let nextStokAwalAktual = baseSheet.stokAwalAktual;
      if (isTripletBlank(nextStokAwalKartu) || isTripletBlank(nextStokAwalAktual)) {
        const prevDate = shiftIsoDate(targetDate, -1);
        const prevClosing = computePrevDayClosingStock(prev[prevDate], materialConversion);
        if (prevClosing) {
          if (isTripletBlank(nextStokAwalKartu)) nextStokAwalKartu = prevClosing.kartu;
          if (isTripletBlank(nextStokAwalAktual)) nextStokAwalAktual = prevClosing.aktual;
        } else {
          const opPasir = parseMaterialNum(stockOpnameState.pasirM3);
          const opBatu = parseMaterialNum(stockOpnameState.batuM3);
          const opSemenTon = stockOpnameState.bpSemenList.reduce(
            (sum, bp) =>
              sum + bp.silos.reduce((sSum, silo) => sSum + parseMaterialNum(silo.stockTon), 0),
            0
          );
          const opSemenKg = roundMat1(opSemenTon * 1000);
          if (opPasir > 0 || opBatu > 0 || opSemenKg > 0) {
            const opTriplet = {
              pasirM3: String(roundMat2(opPasir)),
              batuM3: String(roundMat2(opBatu)),
              semenKg: String(opSemenKg),
            };
            if (isTripletBlank(nextStokAwalKartu)) nextStokAwalKartu = { ...opTriplet };
            if (isTripletBlank(nextStokAwalAktual)) nextStokAwalAktual = { ...opTriplet };
          }
        }
      }

      const updatedSheet: MaterialDailySheet = {
        ...baseSheet,
        usageRows: mergedUsageRows,
        operators: mergedOperators,
        stokAwalKartu: nextStokAwalKartu,
        stokAwalAktual: nextStokAwalAktual,
        // PENTING: pemasukanRows TIDAK disentuh — tetap diisi manual oleh admin (siap integrasi aplikasi Logistik)
        pemasukanRows: baseSheet.pemasukanRows,
        // Reset override pemakaian agar Pemakaian & Stok Akhir langsung terhitung otomatis dari hasil produksi final
        pemakaianKartuOverride: undefined,
        pemakaianAktualOverride: undefined,
      };

      const nextMap = { ...prev, [targetDate]: updatedSheet };
      saveMaterialDailySheetsMap(nextMap);
      return nextMap;
    });

    setJadwalDirty(false);
    setBukaJalurDirty(false);
    setRealisasiDirty(false);
    setBhpDirty(false);
    setMaterialDirty(false);
    setJadwalLastSavedAt(session.closedAt);
    setBukaJalurLastSavedAt(session.closedAt);
    setRealisasiLastSavedAt(session.closedAt);
    setBhpLastSavedAt(session.closedAt);
    setMaterialLastSavedAt(session.closedAt);

    // 6. Tutup halaman hari yang selesai pada seluruh menu & buka lembar bersih untuk sesi operasional berikutnya
    const nextOpenDate = getActiveOperationalDate(nextClosedSessions);
    setSelectedJadwalDate(nextOpenDate);

    showToast(
      'success',
      `Tutup Jalur Produksi tanggal ${formatDateIdShort(targetDate)} selesai (${session.totalRows} jalur • Total Cor ${formatNumberId(session.totalVolume)} m³). Seluruh menu otomatis ditutup & menjadi Arsip. Jadwal yang belum terealisasi tetap bisa dikirim dari Arsip ke Buka Jalur.`
    );
  };

  // Modal Pengaturan BP
  const openBpConfigModal = () => {
    setDraftPlantCount(plantConfig.plantCount);
    setDraftEndpoints(plantConfig.endpoints);
    setIsBpConfigOpen(true);
  };

  const handleDraftPlantCountChange = (count: number) => {
    const safe = Math.max(1, Math.min(8, count));
    setDraftPlantCount(safe);
    setDraftEndpoints((prev) => buildDefaultBpEndpoints(safe, prev));
  };

  const handleSaveBpConfig = () => {
    const nextCfg: TicketingPlantConfig = {
      plantCount: draftPlantCount,
      endpoints: draftEndpoints,
    };
    setPlantConfig(nextCfg);
    setIsBpConfigOpen(false);
    showToast('success', `Konfigurasi ${draftPlantCount} Batching Plant (BP 1 – BP ${draftPlantCount}) berhasil disimpan.`);
    void syncFromHmiLan(selectedJadwalDate, true, draftEndpoints.filter((e) => e.enabled));
  };

  // =====================================================================
  // INTEGRASI PERINTAH BOT TELEGRAM (HYBRID INTERNET + LAN MULTI-BP)
  // Menggunakan logika validasi, batas 2 perintah/BP, dan sinkronisasi LAN
  // yang identik 100% dengan tombol-tombol operasional Ticketing.
  // =====================================================================
  useEffect(() => {
    let mounted = true;
    void getTicketingTelegramState().then((res) => {
      if (!mounted) return;
      setTelegramConfig(res.config);
      setTelegramStatus(res.status);
    });
    const unsubStatus = subscribeTicketingTelegramStatus((bundle) => {
      if (!mounted) return;
      if (bundle?.status) setTelegramStatus(bundle.status);
    });
    return () => {
      mounted = false;
      unsubStatus();
    };
  }, []);

  const findBukaRowForTelegram = (rowNo: number): BukaJalurRow | undefined => {
    const activeBukaRows = rows.filter((r) => !r.archivedSessionId && r.status !== 'CLOSED');
    // 1. Cocokkan langsung No. Urut pada halaman Buka Jalur
    const byBukaNo = activeBukaRows.find((r) => Number(r.noUrut) === rowNo);
    if (byBukaNo) return byBukaNo;

    // 2. Fallback: cocokkan No. Urut pada Jadwal Hari Ini yang sudah masuk ke Buka Jalur
    const matchingJadwal =
      jadwalRows.find(
        (j) =>
          (j.scheduleDate || activeOperationalDate) === activeOperationalDate &&
          !j.archivedSessionId &&
          j.groupId === activeJadwalGroupId &&
          Number(j.noUrut) === rowNo &&
          j.bukaJalurId
      ) ||
      jadwalRows.find(
        (j) =>
          (j.scheduleDate || activeOperationalDate) === activeOperationalDate &&
          !j.archivedSessionId &&
          Number(j.noUrut) === rowNo &&
          j.bukaJalurId
      );
    if (matchingJadwal?.bukaJalurId) {
      return activeBukaRows.find((r) => r.id === matchingJadwal.bukaJalurId);
    }
    return undefined;
  };

  const resolveBpEndpointForTelegram = (
    requestedBpId: string | undefined,
    fallbackBpId?: string
  ): { bp?: BpEndpointConfig; error?: string } => {
    const bpListStr = activeBpEndpoints.map((b) => b.label).join(', ') || 'BP 1';
    if (requestedBpId) {
      const found = activeBpEndpoints.find(
        (b) => b.id.toUpperCase() === requestedBpId.toUpperCase()
      );
      if (!found) {
        return {
          error: `⚠️ ${requestedBpId} tidak aktif atau tidak terdaftar.\nBP aktif saat ini: ${bpListStr}.`,
        };
      }
      return { bp: found };
    }

    if (telegramConfig.requireExplicitBpWhenMultiBp && activeBpEndpoints.length > 1) {
      return {
        error:
          `⚠️ Saat ini ada ${activeBpEndpoints.length} BP aktif (${bpListStr}).\n` +
          `Sebutkan tujuan BP pada perintah Anda, contoh:\n` +
          `• jadwal no 1 produksi 3 m3 bp 1\n` +
          `• jadwal no 1 produksi 3 m3 bp 2`,
      };
    }

    const fallback =
      (fallbackBpId && activeBpEndpoints.find((b) => b.id === fallbackBpId)) ||
      activeBpEndpoints[0];
    if (!fallback) {
      return { error: '⚠️ Belum ada Batching Plant (BP) aktif pada pengaturan LAN Ticketing.' };
    }
    return { bp: fallback };
  };

  const handleIncomingTelegramCommand = async (cmd: TicketingTelegramIncomingCommand) => {
    const reply = async (text: string) => {
      await sendTicketingTelegramMessage(cmd.chatId, text);
    };

    // 0. FOTO / PDF JADWAL DARI TELEGRAM -> SCAN OTOMATIS & LANGSUNG MASUK KE JADWAL HARI INI
    if (cmd.attachment) {
      const scannerCfg = loadGeminiScannerConfig();
      const { apiKey } = getEffectiveGeminiApiKey(scannerCfg);
      if (!apiKey) {
        await reply(
          `⚠️ Kunci akses pemindai jadwal belum diisi di aplikasi Ticketing.\n` +
            `Silakan isi terlebih dahulu di menu Jadwal Hari Ini → tombol "Scan Foto Jadwal" → Pengaturan.`
        );
        return;
      }

      try {
        const scannedItems = await scanSchedulePhotoWithGemini({
          base64Data: cmd.attachment.base64Data,
          mimeType: cmd.attachment.mimeType,
          apiKey,
          model: scannerCfg.model,
          extraInstruction: cmd.text || undefined,
        });

        if (!Array.isArray(scannedItems) || scannedItems.length === 0) {
          await reply(
            `⚠️ Tidak ditemukan baris jadwal yang terbaca dari foto/dokumen "${cmd.attachment.fileName}".\n` +
              `Pastikan foto jelas, tidak terpotong, dan tulisan terbaca lalu kirim ulang.`
          );
          return;
        }

        const targetDate = activeOperationalDate;
        const targetGroup = activeJadwalGroup || jadwalGroups[0];
        const grpId = targetGroup?.id || 'GRP-1';
        const grpName = targetGroup?.name || 'Jadwal 1';
        const savedIso = new Date().toISOString();

        const currentAll = jadwalRowsRef.current;
        const existingGroupRows = currentAll.filter(
          (r) =>
            r.groupId === grpId &&
            (r.scheduleDate || targetDate) === targetDate &&
            !r.archivedSessionId
        );
        const isBlankPlaceholder = (r: JadwalHariIniRow) =>
          !r.sentToBukaJalur &&
          !r.pelanggan.trim() &&
          !r.lokasi.trim() &&
          !r.mutuBeton.trim() &&
          !(parseFloat(String(r.volume || '').replace(',', '.')) > 0);

        const nonBlankRows = existingGroupRows.filter((r) => !isBlankPlaceholder(r));
        const dropBlankIds =
          nonBlankRows.length === 0
            ? new Set(existingGroupRows.map((r) => r.id))
            : new Set<string>();

        let nextNo =
          nonBlankRows.length > 0
            ? Math.max(...nonBlankRows.map((r) => Number(r.noUrut) || 0)) + 1
            : 1;

        const appendedRows: JadwalHariIniRow[] = scannedItems.map((item) => {
          const base = createEmptyJadwalRow(nextNo, grpId, targetDate);
          nextNo += 1;
          return {
            ...base,
            pelanggan: item.pelanggan,
            lokasi: item.lokasi,
            mutuBeton: normalizeHmiMutuBeton(item.mutuBeton),
            slump: item.slump,
            volume: item.volume,
            picLapangan: item.picLapangan,
            mediaCor: item.mediaCor,
            keterangan: item.catatan ? `[Telegram ${cmd.senderName}] ${item.catatan}` : '',
          };
        });

        setJadwalRows((prev) => {
          const baseList =
            dropBlankIds.size > 0 ? prev.filter((r) => !dropBlankIds.has(r.id)) : prev;
          const next = [...baseList, ...appendedRows];
          saveJadwalHariIniRows(next);
          return next;
        });
        setJadwalDirty(false);
        setJadwalLastSavedAt(savedIso);

        showToast(
          'success',
          `[Telegram ${cmd.senderName}] ${appendedRows.length} baris jadwal dari foto/PDF otomatis masuk ke "${grpName}" (${formatDateIdShort(targetDate)}).`
        );

        const summaryLines = appendedRows.slice(0, 20).map((r) => {
          const volText = r.volume ? `${r.volume} m³` : '-';
          const slumpText = r.slump ? ` • Slump ${r.slump}` : '';
          return (
            `${r.noUrut}. ${r.pelanggan || '-'} — ${r.lokasi || '-'}\n` +
            `   Mutu: ${r.mutuBeton || '-'} • Vol: ${volText}${slumpText} • ${r.mediaCor}`
          );
        });
        const firstNo = appendedRows[0]?.noUrut || 1;
        await reply(
          `✅ ${appendedRows.length} BARIS JADWAL OTOMATIS MASUK KE JADWAL HARI INI\n` +
            `📅 Tanggal: ${formatDateIdShort(targetDate)} (${grpName})\n\n` +
            summaryLines.join('\n') +
            (appendedRows.length > 20
              ? `\n... dan ${appendedRows.length - 20} baris lainnya.`
              : '') +
            `\n\nLangkah berikutnya:\n• jadwal no ${firstNo} masuk ke buka jalur`
        );
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        showToast('error', `[Telegram] Gagal memindai foto jadwal: ${errMsg}`);
        await reply(`⚠️ Gagal membaca foto/dokumen jadwal:\n${errMsg}`);
      }
      return;
    }

    const parsed = parseTicketingTelegramCommand(cmd.text);
    const activeBpLabels = activeBpEndpoints.map((b) => b.label);

    if (parsed.type === 'HELP') {
      await reply(buildTicketingTelegramHelpText(activeBpLabels));
      return;
    }

    if (parsed.type === 'UNKNOWN') {
      await reply(
        `❓ Perintah tidak dikenali: "${cmd.text}"\n` +
          (parsed.hint ? `${parsed.hint}\n\n` : '\n') +
          `Ketik "bantuan" untuk melihat daftar lengkap perintah.`
      );
      return;
    }

    // 1. CEK JADWAL HARI INI
    if (parsed.type === 'CHECK_JADWAL') {
      const todayList = jadwalRows
        .filter(
          (j) =>
            (j.scheduleDate || activeOperationalDate) === activeOperationalDate &&
            !j.archivedSessionId &&
            (j.pelanggan.trim() || j.lokasi.trim() || j.mutuBeton.trim())
        )
        .sort((a, b) => a.noUrut - b.noUrut);

      if (todayList.length === 0) {
        await reply(`📅 Jadwal Hari Ini (${formatDateIdShort(activeOperationalDate)}) masih kosong.`);
        return;
      }

      const lines = todayList.slice(0, 20).map((j) => {
        const statusMark = j.sentToBukaJalur ? '✅ Buka Jalur' : '⏳ Belum masuk';
        return `${j.noUrut}. ${j.pelanggan || '-'} — ${j.lokasi || '-'}\n   Mutu: ${j.mutuBeton || '-'} • Vol: ${j.volume || '0'} m³ • ${statusMark}`;
      });
      await reply(
        `📅 JADWAL HARI INI (${formatDateIdShort(activeOperationalDate)})\n` +
          lines.join('\n') +
          (todayList.length > 20 ? `\n... dan ${todayList.length - 20} baris lainnya.` : '')
      );
      return;
    }

    // 2. CEK BUKA JALUR
    if (parsed.type === 'CHECK_BUKA_JALUR') {
      const activeList = rows
        .filter((r) => !r.archivedSessionId && r.status !== 'CLOSED')
        .sort((a, b) => a.noUrut - b.noUrut);

      if (activeList.length === 0) {
        await reply(
          `🚪 Menu Buka Jalur saat ini kosong.\nGunakan: jadwal no 1 masuk ke buka jalur`
        );
        return;
      }

      const lines = activeList.slice(0, 15).map((r) => {
        const q = getRowQuotaMetrics(r);
        const rq = getRowDispatchQueueMetrics(r);
        const bpLbl =
          plantConfig.endpoints.find((b) => b.id === r.batchTujuan)?.label || r.batchTujuan || 'BP 1';
        const stBadge = r.status === 'OPEN' ? '🟢 AKTIF' : '🟡 DRAFT';
        return (
          `${r.noUrut}. [${bpLbl}] ${stBadge} — ${r.namaKontraktor || '-'} (${r.lokasiProyek || '-'})\n` +
          `   Mutu: ${r.mutuBeton || '-'} • Kirim: ${formatNumberId(q.terkirim)}/${formatNumberId(q.volumeRequest)} m³ (Sisa: ${formatNumberId(q.sisaBisaDikirim)} m³)\n` +
          `   Status: ${rq.statusLabel} | Antrian : ${rq.antrianDisplayCount}`
        );
      });
      await reply(`🚪 DAFTAR BUKA JALUR (${activeList.length} baris)\n` + lines.join('\n'));
      return;
    }

    // 3. CEK STATUS / ANTRIAN PER BP
    if (parsed.type === 'CHECK_STATUS') {
      const bpLines = activeBpEndpoints.map((bp) => {
        const bpQ = getBpDispatchQueueMetrics(bp.id);
        const onlineTag = bpOnlineMap[bp.id] === 'online' ? '🟢 ONLINE' : '⚪ STANDBY/OFFLINE';
        const activeOnBp = dispatches.filter(
          (d) =>
            d.batchTujuan === bp.id &&
            d.deliveryState === 'SENT_LAN' &&
            d.hmiStatus !== 'COMPLETED' &&
            d.hmiStatus !== 'REJECTED'
        );
        const runningIndependent = activeHmiBatches.filter(
          (b) => b.bpId === bp.id && !isActiveBatchTrackedInDispatches(b)
        );
        const detailLines: string[] = [];
        for (const d of activeOnBp) {
          const tag = d.hmiStatus === 'ACCEPTED' ? '⚙️ PROSES' : '⏳ ANTRIAN/PENDING';
          detailLines.push(
            `   • ${tag}: No.${d.noUrut} ${d.lokasiProyek} (${d.mutuBeton} • ${formatNumberId(d.volume)} m³)`
          );
        }
        for (const b of runningIndependent) {
          detailLines.push(
            `   • ⚙️ PROSES (HMI Mandiri): ${b.lokasi || b.pelanggan || '-'} (${b.mutuBeton} • ${formatNumberId(b.volume)} m³)`
          );
        }
        return (
          `🏭 ${bp.label} (${bp.host}:${bp.port}) — ${onlineTag}\n` +
          `   Proses: ${bpQ.prosesCount} | Antrian : ${bpQ.antrianDisplayCount}` +
          (detailLines.length > 0 ? `\n${detailLines.join('\n')}` : '\n   • Kosong / Siap menerima perintah')
        );
      });

      await reply(
        `📡 STATUS BATCHING PLANT & ANTRIAN\n` +
          `Tanggal Operasional: ${formatDateIdShort(activeOperationalDate)}\n\n` +
          bpLines.join('\n\n')
      );
      return;
    }

    // 4. CEK BHP HARI INI
    if (parsed.type === 'CHECK_BHP') {
      const targetDate = activeOperationalDate;
      const sheet = bhpSheetsMap[targetDate];
      const autos = sheet?.autoRecords || [];
      if (autos.length === 0) {
        await reply(`📘 BHP (${formatDateIdShort(targetDate)}) belum ada realisasi pengiriman hari ini.`);
        return;
      }
      let totalVol = 0;
      const byProjectMutu = new Map<string, { vol: number; rit: number }>();
      for (const rec of autos) {
        const v = parseMaterialNum(rec.volume);
        totalVol = roundMat2(totalVol + v);
        const key = `${rec.pelanggan || rec.namaProyek || '-'} (${rec.mutuBeton || '-'})`;
        const prev = byProjectMutu.get(key) || { vol: 0, rit: 0 };
        byProjectMutu.set(key, { vol: roundMat2(prev.vol + v), rit: prev.rit + 1 });
      }
      const recapLines = Array.from(byProjectMutu.entries())
        .slice(0, 12)
        .map(([k, v]) => `• ${k}: ${formatNumberId(v.vol)} m³ (${v.rit} rit)`);

      await reply(
        `📘 REKAP BUKU HARIAN PRODUKSI (BHP)\n` +
          `Tanggal: ${formatDateIdShort(targetDate)}\n` +
          `Total Ritasi: ${autos.length} rit\n` +
          `Total Volume: ${formatNumberId(totalVol)} m³\n\n` +
          `Rincian:\n${recapLines.join('\n')}`
      );
      return;
    }

    // 5. JADWAL NO X MASUK KE BUKA JALUR
    if (parsed.type === 'MOVE_JADWAL_TO_BUKA_JALUR') {
      const targetJadwal =
        jadwalRows.find(
          (j) =>
            (j.scheduleDate || activeOperationalDate) === activeOperationalDate &&
            !j.archivedSessionId &&
            j.groupId === activeJadwalGroupId &&
            Number(j.noUrut) === parsed.jadwalNo
        ) ||
        jadwalRows.find(
          (j) =>
            (j.scheduleDate || activeOperationalDate) === activeOperationalDate &&
            !j.archivedSessionId &&
            Number(j.noUrut) === parsed.jadwalNo
        );

      if (!targetJadwal) {
        await reply(
          `⚠️ Jadwal Hari Ini No. ${parsed.jadwalNo} tidak ditemukan pada tanggal ${formatDateIdShort(activeOperationalDate)}.\nKetik "cek jadwal" untuk melihat daftar nomor jadwal.`
        );
        return;
      }

      if (targetJadwal.sentToBukaJalur) {
        const existingBuka = rows.find((r) => r.id === targetJadwal.bukaJalurId);
        await reply(
          `ℹ️ Jadwal No. ${parsed.jadwalNo} (${targetJadwal.pelanggan} — ${targetJadwal.lokasi}) sudah masuk di Buka Jalur` +
            (existingBuka ? ` (No. ${existingBuka.noUrut}, Status: ${existingBuka.status}).` : '.') +
            `\nLanjutkan dengan: jadwal no ${existingBuka?.noUrut || parsed.jadwalNo} buka jalur`
        );
        return;
      }

      const normalizedMutu = normalizeHmiMutuBeton(targetJadwal.mutuBeton);
      const reqVol = parseFloat(String(targetJadwal.volume).replace(',', '.'));
      if (!normalizedMutu || !targetJadwal.pelanggan.trim() || !targetJadwal.lokasi.trim() || !Number.isFinite(reqVol) || reqVol <= 0) {
        await reply(
          `⚠️ Jadwal No. ${parsed.jadwalNo} belum lengkap (wajib ada Pelanggan, Lokasi, Mutu Beton, dan Volume > 0 m³).`
        );
        return;
      }

      const bpRes: { bp?: BpEndpointConfig; error?: string } = parsed.targetBpId
        ? resolveBpEndpointForTelegram(parsed.targetBpId)
        : { bp: activeBpEndpoints[0] };
      if (bpRes.error || !bpRes.bp) {
        await reply(bpRes.error || '⚠️ BP tujuan tidak ditemukan.');
        return;
      }

      const unarchivedBukaRows = rows.filter((r) => !r.archivedSessionId);
      const nextBukaNo =
        unarchivedBukaRows.length > 0
          ? Math.max(...unarchivedBukaRows.map((r) => Number(r.noUrut) || 0)) + 1
          : 1;
      const targetGroup =
        jadwalGroups.find((g) => g.id === targetJadwal.groupId) || jadwalGroups[0];
      const targetGroupId = targetGroup?.id || 'GRP-1';
      const namaJalurLabel = targetGroup?.name || 'Jadwal 1';
      const sentIso = new Date().toISOString();

      const baseRow = createEmptyBukaJalurRow(nextBukaNo, bpRes.bp.id, namaJalurLabel);
      const transferredRow: BukaJalurRow = {
        ...baseRow,
        operationalDate: activeOperationalDate,
        namaJalur: namaJalurLabel,
        mutuBeton: normalizedMutu,
        slump: targetJadwal.slump.trim(),
        estimasiVolume: targetJadwal.volume,
        namaKontraktor: targetJadwal.pelanggan.trim(),
        lokasiProyek: targetJadwal.lokasi.trim(),
        keterangan: targetJadwal.keterangan?.trim() || '',
        sourceJadwalId: targetJadwal.id,
        sourceGroupId: targetGroupId,
      };

      setRows((prev) => {
        const next = [...prev, transferredRow];
        saveBukaJalurRows(next);
        return next;
      });
      setBukaJalurDirty(false);
      setBukaJalurLastSavedAt(sentIso);

      setJadwalRows((prev) => {
        const next = prev.map((j) =>
          j.id === targetJadwal.id
            ? {
                ...j,
                mutuBeton: normalizedMutu,
                sentToBukaJalur: true,
                bukaJalurId: transferredRow.id,
                sentAt: sentIso,
              }
            : j
        );
        saveJadwalHariIniRows(next);
        return next;
      });
      setJadwalDirty(false);
      setJadwalLastSavedAt(sentIso);

      showToast(
        'success',
        `[Telegram ${cmd.senderName}] Jadwal #${targetJadwal.noUrut} (${targetJadwal.pelanggan}) masuk ke Buka Jalur No. ${nextBukaNo} [${bpRes.bp.label}].`
      );
      await reply(
        `✅ JADWAL MASUK KE BUKA JALUR\n` +
          `• No. Buka Jalur: ${nextBukaNo} (dari Jadwal No. ${targetJadwal.noUrut})\n` +
          `• Pelanggan: ${targetJadwal.pelanggan}\n` +
          `• Lokasi: ${targetJadwal.lokasi}\n` +
          `• Mutu / Slump: ${normalizedMutu} / ${targetJadwal.slump || '-'}\n` +
          `• Volume Request: ${formatNumberId(reqVol)} m³\n` +
          `• Batch Tujuan: ${bpRes.bp.label}\n\n` +
          `Langkah berikutnya:\n• jadwal no ${nextBukaNo} buka jalur`
      );
      return;
    }

    // 6. AKTIFKAN BUKA JALUR (SINKRON KE HMI)
    if (parsed.type === 'OPEN_BUKA_JALUR') {
      const targetRow = findBukaRowForTelegram(parsed.rowNo);
      if (!targetRow) {
        await reply(
          `⚠️ Baris Buka Jalur No. ${parsed.rowNo} tidak ditemukan.\n` +
            `Jika masih di Jadwal Hari Ini, kirim dulu:\n• jadwal no ${parsed.rowNo} masuk ke buka jalur`
        );
        return;
      }

      let nextBpId = targetRow.batchTujuan || activeBpEndpoints[0]?.id || 'BP1';
      let nextBpLabel =
        activeBpEndpoints.find((b) => b.id === nextBpId)?.label || nextBpId;
      if (parsed.targetBpId) {
        const bpRes = resolveBpEndpointForTelegram(parsed.targetBpId);
        if (bpRes.error || !bpRes.bp) {
          await reply(bpRes.error || '⚠️ BP tujuan tidak ditemukan.');
          return;
        }
        nextBpId = bpRes.bp.id;
        nextBpLabel = bpRes.bp.label;
      }

      const estVol = parseFloat(String(targetRow.estimasiVolume).replace(',', '.'));
      const normalizedMutu = normalizeHmiMutuBeton(targetRow.mutuBeton);
      if (!normalizedMutu || !Number.isFinite(estVol) || estVol <= 0 || !targetRow.namaKontraktor.trim() || !targetRow.lokasiProyek.trim()) {
        await reply(
          `⚠️ Baris No. ${targetRow.noUrut} belum lengkap (Mutu, Volume > 0, Kontraktor, dan Lokasi wajib terisi).`
        );
        return;
      }

      const openedIso = new Date().toISOString();
      const opDate = getTodayOperationalDate();
      const updatedRow: BukaJalurRow = {
        ...targetRow,
        batchTujuan: nextBpId,
        mutuBeton: normalizedMutu,
        status: 'OPEN',
        operationalDate: opDate,
        openedAt: targetRow.openedAt || openedIso,
        closedAt: null,
      };

      setRows((prev) => {
        const next = prev.map((r) => (r.id === targetRow.id ? updatedRow : r));
        saveBukaJalurRows(next);
        return next;
      });
      setBukaJalurDirty(false);
      setBukaJalurLastSavedAt(openedIso);

      const lanResult = await syncJalurToLanHmi(activeBpEndpoints, '/api/ticketing/jalur/open', {
        jalur: updatedRow,
        sentAt: openedIso,
      });

      const lanNote =
        lanResult.reached.length > 0
          ? `Tersinkron LAN ke: ${lanResult.reached.join(', ')}`
          : 'Tersimpan lokal (menunggu PC HMI online di LAN)';

      showToast(
        'success',
        `[Telegram ${cmd.senderName}] Jalur No. ${targetRow.noUrut} (${targetRow.lokasiProyek}) AKTIF (${nextBpLabel}).`
      );
      await reply(
        `🟢 BUKA JALUR AKTIF\n` +
          `• No. Urut: ${targetRow.noUrut}\n` +
          `• Pelanggan: ${targetRow.namaKontraktor}\n` +
          `• Lokasi: ${targetRow.lokasiProyek}\n` +
          `• Mutu: ${normalizedMutu} • Request: ${formatNumberId(estVol)} m³\n` +
          `• Batch Tujuan: ${nextBpLabel}\n` +
          `• Sinkron HMI: ${lanNote}\n\n` +
          `Siap produksi! Contoh:\n• jadwal no ${targetRow.noUrut} produksi 3 m3`
      );
      return;
    }

    // 7. GANTI / SET BP TUJUAN BARIS BUKA JALUR
    if (parsed.type === 'SET_ROW_BP') {
      const targetRow = findBukaRowForTelegram(parsed.rowNo);
      if (!targetRow) {
        await reply(`⚠️ Baris Buka Jalur No. ${parsed.rowNo} tidak ditemukan.`);
        return;
      }
      const bpRes = resolveBpEndpointForTelegram(parsed.targetBpId);
      if (bpRes.error || !bpRes.bp) {
        await reply(bpRes.error || '⚠️ BP tujuan tidak ditemukan.');
        return;
      }

      setRows((prev) => {
        const next = prev.map((r) =>
          r.id === targetRow.id ? { ...r, batchTujuan: bpRes.bp!.id } : r
        );
        saveBukaJalurRows(next);
        return next;
      });
      showToast(
        'success',
        `[Telegram ${cmd.senderName}] Batch Tujuan No. ${targetRow.noUrut} diubah ke ${bpRes.bp.label}.`
      );
      await reply(
        `✅ BATCH TUJUAN DIPERBARUI\n` +
          `• Baris No. ${targetRow.noUrut}: ${targetRow.namaKontraktor} — ${targetRow.lokasiProyek}\n` +
          `• Batch Tujuan sekarang: ${bpRes.bp.label}`
      );
      return;
    }

    // 8. KIRIM PERINTAH PRODUKSI / LOADING (OTOMATIS MASUK ANTRIAN JIKA BP SEDANG PROSES)
    if (parsed.type === 'DISPATCH_PRODUCTION') {
      const targetRow = findBukaRowForTelegram(parsed.rowNo);
      if (!targetRow) {
        await reply(
          `⚠️ Baris Buka Jalur No. ${parsed.rowNo} tidak ditemukan.\nKetik "cek buka jalur" untuk melihat daftar jalur.`
        );
        return;
      }

      if (targetRow.status !== 'OPEN') {
        await reply(
          `⚠️ Baris No. ${targetRow.noUrut} (${targetRow.lokasiProyek}) belum berstatus BUKA JALUR AKTIF.\n` +
            `Aktifkan dulu dengan:\n• jadwal no ${targetRow.noUrut} buka jalur`
        );
        return;
      }

      const vol = roundMat2(parsed.volume);
      if (!Number.isFinite(vol) || vol <= 0) {
        await reply(`⚠️ Volume produksi harus lebih besar dari 0 m³.`);
        return;
      }
      if (vol > MAX_DISPATCH_VOLUME_PER_SEND + 1e-6) {
        await reply(
          `⚠️ Volume ${formatNumberId(vol)} m³ melebihi batas maksimal ${MAX_DISPATCH_VOLUME_PER_SEND} m³ per kirim (kapasitas mixer). Kirim maksimal 7 m³ per perintah.`
        );
        return;
      }

      const topupVol =
        parsed.topupVolume !== undefined && Number.isFinite(parsed.topupVolume)
          ? roundMat2(parsed.topupVolume)
          : 0;
      if (topupVol < 0 || topupVol >= vol) {
        await reply(
          `⚠️ Nilai Topup (${formatNumberId(topupVol)} m³) harus >= 0 dan lebih kecil dari Volume (${formatNumberId(vol)} m³).`
        );
        return;
      }
      const effectiveMixVol = roundMat2(Math.max(0.1, vol - topupVol));

      const bpRes = resolveBpEndpointForTelegram(parsed.targetBpId, targetRow.batchTujuan);
      if (bpRes.error || !bpRes.bp) {
        await reply(bpRes.error || '⚠️ Batch Tujuan tidak valid.');
        return;
      }
      const targetBp = bpRes.bp;

      const quota = getRowQuotaMetrics(targetRow);
      if (quota.volumeRequest <= 0) {
        await reply(`⚠️ No. ${targetRow.noUrut}: Volume Request belum diisi (> 0 m³).`);
        return;
      }
      if (quota.sisaBisaDikirim <= 0) {
        await reply(
          `⚠️ No. ${targetRow.noUrut} (${targetRow.lokasiProyek}): Kuota Volume Request ${formatNumberId(quota.volumeRequest)} m³ sudah penuh/terkirim/antre di HMI (Sisa: 0 m³).`
        );
        return;
      }
      if (vol > quota.sisaBisaDikirim + 1e-6) {
        await reply(
          `⚠️ Volume ${formatNumberId(vol)} m³ melebihi Sisa Request!\n` +
            `• Request: ${formatNumberId(quota.volumeRequest)} m³\n` +
            `• Terkirim/Antre: ${formatNumberId(quota.committedVolume)} m³\n` +
            `• Sisa bisa dikirim: ${formatNumberId(quota.sisaBisaDikirim)} m³`
        );
        return;
      }

      const rowQueue = getRowDispatchQueueMetrics(targetRow);
      const bpQueue = getBpDispatchQueueMetrics(targetBp.id);
      if (rowQueue.totalActiveCount >= MAX_ACTIVE_DISPATCHES_ON_HMI) {
        await reply(
          `⛔ Tidak bisa kirim perintah lagi untuk No. ${targetRow.noUrut} (${targetRow.lokasiProyek}):\n` +
            `Sudah mencapai batas maksimal 2 perintah aktif (${rowQueue.statusLabel} & Antrian : ${rowQueue.antrianDisplayCount}). Tunggu selesai atau batalkan antrian dulu.`
        );
        return;
      }
      if (bpQueue.totalActiveCount >= MAX_ACTIVE_DISPATCHES_ON_HMI) {
        const otherAvailable = activeBpEndpoints
          .filter((b) => b.id !== targetBp.id && getBpDispatchQueueMetrics(b.id).totalActiveCount < MAX_ACTIVE_DISPATCHES_ON_HMI)
          .map((b) => b.label);
        await reply(
          `⛔ ${targetBp.label} sedang PENUH (maksimal 2 perintah aktif: ${bpQueue.prosesCount > 0 ? 'PROSES' : 'PENDING'} & Antrian : ${bpQueue.antrianDisplayCount}).\n` +
            `Tunggu proses di ${targetBp.label} selesai atau batalkan antrian` +
            (otherAvailable.length > 0 ? `, atau kirim ke BP lain yang tersedia: ${otherAvailable.join(', ')}.` : '.')
        );
        return;
      }

      const willEnterQueue = bpQueue.totalActiveCount >= 1;
      const sentIso = new Date().toISOString();
      const dispatchId = `DSP-${Date.now()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
      const normalizedMutu = normalizeHmiMutuBeton(targetRow.mutuBeton);

      setInFlightDispatchCount((c) => c + 1);
      let lanResult: { reached: string[]; failed: string[]; rejectedError?: string } = {
        reached: [],
        failed: [],
      };
      try {
        lanResult = await syncJalurToLanHmi([targetBp], '/api/ticketing/dispatch', {
          dispatchId,
          jalurId: targetRow.id,
          noUrut: targetRow.noUrut,
          namaJalur: targetRow.namaJalur,
          operationalDate: targetRow.operationalDate,
          mutuBeton: normalizedMutu,
          slump: targetRow.slump,
          estimasiVolume: quota.volumeRequest,
          namaKontraktor: targetRow.namaKontraktor,
          lokasiProyek: targetRow.lokasiProyek,
          batchTujuan: targetBp.id,
          volume: vol,
          topupVolume: topupVol,
          sentAt: sentIso,
          sentBy: `Telegram: ${cmd.senderName}`,
        });
      } finally {
        setInFlightDispatchCount((c) => Math.max(0, c - 1));
      }

      if (lanResult.rejectedError) {
        showToast('error', lanResult.rejectedError);
        await reply(`⛔ Ditolak oleh HMI ${targetBp.label}:\n${lanResult.rejectedError}`);
        return;
      }

      const isSentLan = lanResult.reached.length > 0;
      const newRecord: TicketingDispatchRecord = {
        id: dispatchId,
        jalurId: targetRow.id,
        noUrut: targetRow.noUrut,
        namaJalur: targetRow.namaJalur,
        operationalDate: targetRow.operationalDate,
        mutuBeton: normalizedMutu,
        slump: targetRow.slump,
        namaKontraktor: targetRow.namaKontraktor,
        lokasiProyek: targetRow.lokasiProyek,
        batchTujuan: targetBp.id,
        batchLabel: targetBp.label,
        volume: vol,
        topupVolume: topupVol > 0 ? topupVol : undefined,
        sentAt: sentIso,
        deliveryState: isSentLan ? 'SENT_LAN' : 'QUEUED_LOCAL',
        hmiStatus: isSentLan ? 'PENDING_HMI' : undefined,
        deliveryNote: isSentLan
          ? `Terkirim via Telegram (${cmd.senderName}) ke ${targetBp.label}`
          : `Gagal menjangkau ${targetBp.label} di LAN`,
      };

      setDispatches((prev) => {
        const next = [newRecord, ...prev];
        saveTicketingDispatches(next);
        return next;
      });
      setRows((prev) => {
        const next = prev.map((r) =>
          r.id === targetRow.id
            ? {
                ...r,
                batchTujuan: targetBp.id,
                dispatchCount: isSentLan ? (r.dispatchCount || 0) + 1 : r.dispatchCount || 0,
              }
            : r
        );
        saveBukaJalurRows(next);
        return next;
      });

      const sisaSetelahKirim = roundMat2(Math.max(0, quota.sisaBisaDikirim - vol));
      const topupLine =
        topupVol > 0
          ? `\n• Topup: ${formatNumberId(topupVol)} m³ (Mixing nyata: ${formatNumberId(effectiveMixVol)} m³)`
          : '';

      if (!isSentLan) {
        showToast(
          'warning',
          `[Telegram] Gagal menjangkau ${targetBp.label} (${targetBp.host}:${targetBp.port}) di jaringan LAN.`
        );
        await reply(
          `⚠️ GAGAL TERHUBUNG KE HMI ${targetBp.label}\n` +
            `PC HMI ${targetBp.label} (${targetBp.host}:${targetBp.port}) tidak merespons di LAN lokal. Perintah belum masuk antrian HMI.`
        );
        return;
      }

      if (willEnterQueue) {
        showToast(
          'success',
          `[Telegram ${cmd.senderName}] Perintah No. ${targetRow.noUrut} (${formatNumberId(vol)} m³) masuk ANTRIAN : 1 di ${targetBp.label}.`
        );
        await reply(
          `⏳ MASUK ANTRIAN (${targetBp.label} • Antrian : 1)\n` +
            `Karena ${targetBp.label} sedang menjalankan produksi lain, perintah ini otomatis dimasukkan ke ANTRIAN:\n` +
            `• Baris No. ${targetRow.noUrut}: ${targetRow.namaKontraktor} — ${targetRow.lokasiProyek}\n` +
            `• Mutu: ${normalizedMutu} • Volume: ${formatNumberId(vol)} m³${topupLine}\n` +
            `• Sisa Request: ${formatNumberId(sisaSetelahKirim)} m³\n\n` +
            `Untuk membatalkan antrian ini, kirim:\n• batal antrian ${targetBp.id.toLowerCase()}`
        );
      } else {
        showToast(
          'success',
          `[Telegram ${cmd.senderName}] Perintah No. ${targetRow.noUrut} (${formatNumberId(vol)} m³) terkirim ke ${targetBp.label}.`
        );
        await reply(
          `✅ PERINTAH PRODUKSI TERKIRIM KE ${targetBp.label}\n` +
            `• Baris No. ${targetRow.noUrut}: ${targetRow.namaKontraktor} — ${targetRow.lokasiProyek}\n` +
            `• Mutu: ${normalizedMutu} • Volume: ${formatNumberId(vol)} m³${topupLine}\n` +
            `• Status: PENDING (menunggu konfirmasi operator ${targetBp.label})\n` +
            `• Sisa Request: ${formatNumberId(sisaSetelahKirim)} m³`
        );
      }
      return;
    }

    // 9. BATALKAN ANTRIAN
    if (parsed.type === 'CANCEL_QUEUE') {
      const runningDispatchIds = new Set(
        activeHmiBatches.map((b) => b.dispatchId).filter(Boolean)
      );
      const allCancellable = dispatches.filter(
        (d) =>
          d.deliveryState === 'SENT_LAN' &&
          d.hmiStatus !== 'COMPLETED' &&
          d.hmiStatus !== 'REJECTED' &&
          d.hmiStatus !== 'ACCEPTED' &&
          !runningDispatchIds.has(d.id)
      );

      let candidates = allCancellable;
      if (parsed.targetBpId) {
        candidates = candidates.filter(
          (d) => d.batchTujuan.toUpperCase() === parsed.targetBpId!.toUpperCase()
        );
      }
      if (parsed.rowNo !== undefined) {
        const mappedRow = findBukaRowForTelegram(parsed.rowNo);
        candidates = candidates.filter(
          (d) => Number(d.noUrut) === parsed.rowNo || (mappedRow && d.jalurId === mappedRow.id)
        );
      }

      if (candidates.length === 0) {
        const hasProcessing = dispatches.some(
          (d) =>
            d.deliveryState === 'SENT_LAN' &&
            (d.hmiStatus === 'ACCEPTED' || runningDispatchIds.has(d.id)) &&
            (!parsed.targetBpId || d.batchTujuan.toUpperCase() === parsed.targetBpId.toUpperCase()) &&
            (parsed.rowNo === undefined || Number(d.noUrut) === parsed.rowNo)
        );
        await reply(
          hasProcessing
            ? `⛔ Perintah tersebut sudah dikonfirmasi operator dan berstatus PROSES di HMI, sehingga tidak dapat dibatalkan lewat antrian.`
            : `ℹ️ Tidak ada perintah antrian/pending yang dapat dibatalkan.`
        );
        return;
      }

      if (candidates.length > 1) {
        const listText = candidates
          .map(
            (d) =>
              `• [${d.batchLabel}] No. ${d.noUrut} — ${d.lokasiProyek} (${d.mutuBeton}, ${formatNumberId(d.volume)} m³)`
          )
          .join('\n');
        await reply(
          `⚠️ Ditemukan ${candidates.length} perintah antrian di beberapa jalur/BP:\n${listText}\n\n` +
            `Sebutkan lebih spesifik, contoh:\n• batal antrian bp 1\n• batal antrian no ${candidates[0].noUrut}`
        );
        return;
      }

      const targetDispatch = candidates[0];
      const targetBp =
        plantConfig.endpoints.find((b) => b.id === targetDispatch.batchTujuan) ||
        activeBpEndpoints[0];
      if (!targetBp) {
        await reply(`⚠️ Endpoint HMI untuk ${targetDispatch.batchLabel} tidak ditemukan.`);
        return;
      }

      const cancelRes = await cancelQueuedDispatchOnHmi(targetBp, {
        dispatchId: targetDispatch.id,
        jalurId: targetDispatch.jalurId,
        volume: targetDispatch.volume,
        cancelledBy: `Telegram: ${cmd.senderName}`,
        reason: `Dibatalkan via Telegram (${cmd.senderName}) saat masih antrian`,
      });

      if (cancelRes.alreadyProcessing) {
        setDispatches((prev) => {
          const next = prev.map((d) =>
            d.id === targetDispatch.id
              ? {
                  ...d,
                  hmiStatus: 'ACCEPTED' as const,
                  deliveryNote: `Sudah dikonfirmasi operator ${targetBp.label} (PROSES)`,
                }
              : d
          );
          saveTicketingDispatches(next);
          return next;
        });
        await reply(
          `⛔ Gagal membatalkan: perintah ${formatNumberId(targetDispatch.volume)} m³ (${targetDispatch.lokasiProyek}) di ${targetBp.label} sudah dikonfirmasi operator (PROSES).`
        );
        return;
      }

      if (cancelRes.alreadyCompleted) {
        setDispatches((prev) => {
          const next = prev.map((d) =>
            d.id === targetDispatch.id ? { ...d, hmiStatus: 'COMPLETED' as const } : d
          );
          saveTicketingDispatches(next);
          return next;
        });
        await reply(
          `ℹ️ Perintah ${formatNumberId(targetDispatch.volume)} m³ (${targetDispatch.lokasiProyek}) di ${targetBp.label} sudah selesai diproduksi.`
        );
        return;
      }

      if (!cancelRes.ok) {
        await reply(
          `⚠️ Gagal membatalkan antrian di ${targetBp.label}: ${cancelRes.error || 'HMI tidak merespons di LAN.'}`
        );
        return;
      }

      const cancelledIso = new Date().toISOString();
      notifiedRejectedDispatchIdsRef.current.add(targetDispatch.id);
      setDispatches((prev) => {
        const next = prev.map((d) =>
          d.id === targetDispatch.id
            ? {
                ...d,
                hmiStatus: 'REJECTED' as const,
                rejectedAt: cancelledIso,
                deliveryNote: `Dibatalkan via Telegram (${cmd.senderName}) saat masih antrian`,
              }
            : d
        );
        saveTicketingDispatches(next);
        return next;
      });
      setRows((prev) => {
        const next = prev.map((r) =>
          r.id === targetDispatch.jalurId
            ? { ...r, dispatchCount: Math.max(0, (r.dispatchCount || 0) - 1) }
            : r
        );
        saveBukaJalurRows(next);
        return next;
      });

      showToast(
        'success',
        `[Telegram ${cmd.senderName}] Antrian ${formatNumberId(targetDispatch.volume)} m³ (${targetDispatch.lokasiProyek}) di ${targetBp.label} dibatalkan.`
      );
      await reply(
        `✅ ANTRIAN BERHASIL DIBATALKAN\n` +
          `• Plant: ${targetBp.label}\n` +
          `• Baris No. ${targetDispatch.noUrut}: ${targetDispatch.lokasiProyek}\n` +
          `• Volume dibatalkan: ${formatNumberId(targetDispatch.volume)} m³\n` +
          `• Kuota Sisa Request & slot antrian ${targetBp.label} telah dikembalikan.`
      );
      return;
    }

    // 10. TUTUP JALUR PER BARIS
    if (parsed.type === 'CLOSE_BUKA_JALUR_ROW') {
      const targetRow = findBukaRowForTelegram(parsed.rowNo);
      if (!targetRow) {
        await reply(`⚠️ Baris Buka Jalur No. ${parsed.rowNo} tidak ditemukan atau sudah ditutup.`);
        return;
      }
      const rowQueueNow = getRowDispatchQueueMetrics(targetRow);
      if (inFlightDispatchCount > 0 || rowQueueNow.totalActiveCount > 0) {
        await reply(
          `⛔ Tidak dapat menutup jalur No. ${targetRow.noUrut} (${targetRow.lokasiProyek}):\n` +
            `Masih ada proses (${rowQueueNow.statusLabel}) atau antrian aktif (Antrian : ${rowQueueNow.antrianDisplayCount}). Selesaikan atau batalkan antrian terlebih dahulu.`
        );
        return;
      }

      const closedIso = new Date().toISOString();
      setRows((prev) => {
        const next = prev.map((r) =>
          r.id === targetRow.id ? { ...r, status: 'CLOSED' as const, closedAt: closedIso } : r
        );
        saveBukaJalurRows(next);
        return next;
      });
      await syncJalurToLanHmi(activeBpEndpoints, '/api/ticketing/jalur/close', {
        jalurId: targetRow.id,
        noUrut: targetRow.noUrut,
        lokasiProyek: targetRow.lokasiProyek,
        namaKontraktor: targetRow.namaKontraktor,
        operationalDate: targetRow.operationalDate,
        closedAt: closedIso,
      });

      showToast(
        'success',
        `[Telegram ${cmd.senderName}] Jalur No. ${targetRow.noUrut} (${targetRow.lokasiProyek}) ditutup.`
      );
      await reply(
        `🔒 JALUR DITUTUP\n` +
          `• No. ${targetRow.noUrut}: ${targetRow.namaKontraktor} — ${targetRow.lokasiProyek}\n` +
          `• Total Terkirim: ${formatNumberId(Number(targetRow.terkirimVolume) || 0)} m³\n` +
          `• Dipindahkan ke menu Tutup Jalur.`
      );
    }
  };

  const telegramCommandHandlerRef = useRef(handleIncomingTelegramCommand);
  telegramCommandHandlerRef.current = handleIncomingTelegramCommand;

  useEffect(() => {
    if (isReadOnly) return;
    const unsub = subscribeTicketingTelegramCommands((cmd) => {
      void Promise.resolve(telegramCommandHandlerRef.current(cmd)).catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        void sendTicketingTelegramMessage(
          cmd.chatId,
          `⚠️ Terjadi kesalahan saat memproses perintah di FRP Admin Ticketing: ${msg}`
        );
      });
    });
    return () => {
      unsub();
    };
  }, [isReadOnly]);

  const activeNavMeta = navItems.find((n) => n.id === activeTab) || navItems[0];

  return (
    <div className="min-h-screen h-screen w-screen bg-[#070b13] text-slate-100 flex flex-col overflow-hidden select-none">
      {/* =====================================================================
          TOP HEADER BAR & 5 MENU UTAMA
      ===================================================================== */}
      <header className="bg-[#0b1222] border-b border-slate-800/90 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0 shadow-lg">
        {/* Brand & Company Identity (Top-Left: Logo + Nama Perusahaan + Lokasi tepat di bawah Nama Perusahaan) */}
        <div className="flex items-center gap-3 min-w-0">
          {realisasiHeaderConfig.logoDataUrl ? (
            <div className="w-10 h-10 rounded-lg bg-white p-1 border border-slate-600/80 flex items-center justify-center shrink-0 shadow-md overflow-hidden">
              <img
                src={realisasiHeaderConfig.logoDataUrl}
                alt="Logo Perusahaan"
                className="max-w-full max-h-full object-contain"
              />
            </div>
          ) : (
            <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-cyan-500/20 to-emerald-500/20 border border-cyan-400/40 flex items-center justify-center shrink-0 shadow-inner">
              <Truck className="w-5 h-5 text-cyan-300" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-sm md:text-base font-black tracking-wide text-white uppercase leading-none truncate">
                {realisasiHeaderConfig.companyName || 'PT FARIKA RIAU PERKASA'}
              </h1>
              {isKepalaQc ? (
                <span className="text-[10px] font-mono font-black px-1.5 py-0.5 rounded bg-teal-500/20 text-teal-200 border border-teal-400/50 uppercase shrink-0 inline-flex items-center gap-1">
                  <FlaskConical className="w-3 h-3" />
                  KEPALA QC • QUALITY CONTROL
                </span>
              ) : isKepalaProduksi ? (
                <span className="text-[10px] font-mono font-black px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-200 border border-violet-400/50 uppercase shrink-0 inline-flex items-center gap-1">
                  <Eye className="w-3 h-3" />
                  KEPALA PRODUKSI • READ ONLY
                </span>
              ) : (
                <span className="text-[10px] font-mono font-black px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-400/40 uppercase shrink-0">
                  FRP ADMIN TICKETING
                </span>
              )}
            </div>
            <p className="text-[11.5px] text-slate-300 mt-1 leading-none truncate">
              {realisasiHeaderConfig.siteName || 'Site Batching Plant'}
            </p>
          </div>
        </div>

        {/* HEADER MENUS (SESUAI JABATAN: ADMIN TICKETING, KEPALA PRODUKSI, ATAU KEPALA QC) */}
        <nav
          className="flex items-center gap-1.5 flex-wrap"
          aria-label={
            isKepalaQc
              ? 'Menu Utama Kepala QC'
              : isKepalaProduksi
              ? 'Menu Utama Kepala Produksi'
              : 'Menu Utama Admin Ticketing'
          }
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const isKepalaProduksiReportTab =
              item.id === 'laporan_qc' ||
              item.id === 'laporan_logistik' ||
              item.id === 'laporan_armada' ||
              item.id === 'laporan_hse_k3';
            const isRfiTab = item.id === 'pengajuan_rfi' || item.id === 'slump_dan_sample';
            const todaySlumpSampleCount =
              item.id === 'slump_dan_sample'
                ? slumpSampleReports.filter((r) => r.operationalDate === selectedJadwalDate).length
                : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`px-3 py-2 rounded-md text-xs font-bold tracking-wide transition-all flex items-center gap-1.5 cursor-pointer border ${
                  isActive
                    ? isKepalaProduksiReportTab
                      ? 'bg-violet-500/25 text-violet-100 border-violet-400 shadow-[0_0_14px_rgba(167,139,250,0.25)]'
                      : isRfiTab
                      ? 'bg-teal-500/25 text-teal-100 border-teal-400 shadow-[0_0_14px_rgba(20,184,166,0.25)]'
                      : 'bg-cyan-500/20 text-cyan-200 border-cyan-400 shadow-[0_0_14px_rgba(34,211,238,0.2)]'
                    : isKepalaProduksiReportTab
                    ? 'bg-violet-950/35 text-violet-200 border-violet-500/40 hover:border-violet-400 hover:text-white'
                    : isRfiTab
                    ? 'bg-teal-950/35 text-teal-200 border-teal-500/40 hover:border-teal-400 hover:text-white'
                    : item.ready
                    ? 'bg-slate-900/80 text-slate-200 border-slate-700/80 hover:border-cyan-500/50 hover:text-white'
                    : 'bg-slate-900/50 text-slate-400 border-slate-800 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 ${
                    isActive
                      ? isKepalaProduksiReportTab
                        ? 'text-violet-300'
                        : isRfiTab
                        ? 'text-teal-300'
                        : 'text-cyan-300'
                      : isKepalaProduksiReportTab
                      ? 'text-violet-300/80'
                      : isRfiTab
                      ? 'text-teal-300/80'
                      : 'text-slate-400'
                  }`}
                />
                <span>{item.label}</span>
                {item.id === 'jadwal_hari_ini' && jadwalRows.length > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-mono font-black bg-cyan-500/20 text-cyan-200 border border-cyan-400/40">
                    {jadwalRows.length}
                  </span>
                )}
                {item.id === 'buka_jalur' && summary.openCount > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-mono font-black bg-emerald-500/25 text-emerald-300 border border-emerald-400/40">
                    {summary.openCount}
                  </span>
                )}
                {item.id === 'tutup_jalur' && pendingClosedRows.length > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-mono font-black bg-rose-500/25 text-rose-200 border border-rose-400/40">
                    {pendingClosedRows.length}
                  </span>
                )}
                {item.id === 'slump_dan_sample' && todaySlumpSampleCount > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-mono font-black bg-teal-500/25 text-teal-200 border border-teal-400/40">
                    {todaySlumpSampleCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right Status: Antrean Surat Jalan, Sinkron HMI LAN, BP Config & Live Clock */}
        <div className="flex items-center gap-2">
          {!isKepalaQc && pendingDeliveryTicketQueue.length > 0 && (
            <button
              type="button"
              onClick={() => setIsDeliveryModalDismissed(false)}
              className="px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 border border-emerald-300/70 text-xs font-black text-white flex items-center gap-1.5 cursor-pointer animate-pulse shadow-md shadow-emerald-950/70"
              title="Buka popup Surat Jalan yang siap dicetak dari HMI"
            >
              <Ticket className="w-3.5 h-3.5" />
              <span>Cetak Tiket ({pendingDeliveryTicketQueue.length})</span>
            </button>
          )}
          <button
            type="button"
            disabled={isSyncingHmi}
            onClick={() => void syncFromHmiLan(selectedJadwalDate, false)}
            className="px-2.5 py-1.5 rounded-md bg-slate-900 border border-slate-700 hover:border-emerald-400/60 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60"
            title="Sinkronkan realisasi produksi, pemakaian material & deviasi operator dari seluruh PC HMI lewat LAN"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-emerald-400 ${isSyncingHmi ? 'animate-spin' : ''}`}
            />
            <span>Sinkron HMI</span>
            {hmiSyncData && (
              <span
                className={`text-[10px] font-mono font-black px-1.5 py-0.2 rounded border ${
                  hmiSyncData.onlineBpIds.length > 0
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                    : 'bg-slate-800 text-slate-400 border-slate-700'
                }`}
              >
                {hmiSyncData.onlineBpIds.length}/{activeBpEndpoints.length}
              </span>
            )}
          </button>

          {!isReadOnly && (
            <button
              type="button"
              onClick={openBpConfigModal}
              className="px-2.5 py-1.5 rounded-md bg-slate-900 border border-slate-700 hover:border-cyan-400/60 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer transition-colors"
              title="Atur jumlah Batching Plant (BP 1, BP 2, BP 3...) dan alamat IP LAN HMI"
            >
              <Settings className="w-3.5 h-3.5 text-cyan-400" />
              <span>{plantConfig.plantCount} BP LAN</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsHeaderQcSyncModalOpen(true)}
            className={`px-2.5 py-1.5 rounded-md border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
              qcSyncStatus.cloudEnabled && qcSyncStatus.cloudConfigured
                ? 'bg-emerald-950/60 border-emerald-500/50 hover:border-emerald-400 text-emerald-200'
                : qcSyncStatus.lanRunning
                ? 'bg-sky-950/60 border-sky-500/45 hover:border-sky-400 text-sky-200'
                : 'bg-slate-900 border-slate-700 hover:border-amber-400/60 text-slate-200'
            }`}
            title="Status & pengaturan sinkronisasi Cloud Firestore + Server Wi-Fi LAN untuk Aplikasi Android FRP QC Lapangan"
          >
            {qcSyncStatus.cloudEnabled && qcSyncStatus.cloudConfigured ? (
              <Cloud className="w-3.5 h-3.5 text-emerald-400" />
            ) : qcSyncStatus.lanRunning ? (
              <Wifi className="w-3.5 h-3.5 text-sky-400" />
            ) : (
              <Smartphone className="w-3.5 h-3.5 text-amber-300" />
            )}
            <span>
              {qcSyncStatus.cloudEnabled && qcSyncStatus.cloudConfigured
                ? 'QC Cloud'
                : qcSyncStatus.lanRunning
                ? `QC LAN :${qcSyncStatus.lanPort}`
                : 'QC Android'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setIsDataVaultModalOpen(true)}
            className="px-2.5 py-1.5 rounded-md bg-emerald-950/50 border border-emerald-500/45 hover:border-emerald-400 text-xs font-semibold text-emerald-200 flex items-center gap-1.5 cursor-pointer transition-colors"
            title="Brankas Data Terpadu — Auto-Backup di luar %APPDATA% (Drive D:) & Cloud Firestore"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Brankas Data</span>
          </button>

          {telegramConfig.enabled && (
            <div
              className={`px-2.5 py-1.5 rounded-md border text-[11px] font-mono font-bold flex items-center gap-1.5 ${
                telegramStatus.state === 'CONNECTED'
                  ? 'bg-sky-950/70 border-sky-400/50 text-sky-200'
                  : 'bg-amber-950/60 border-amber-500/50 text-amber-200'
              }`}
              title={
                telegramStatus.state === 'CONNECTED'
                  ? `Bot Telegram Aktif (${telegramStatus.botUsername || telegramConfig.botAddress || 'OK'}). Pengaturan ada di Halaman Admin.`
                  : `${telegramStatus.lastError || 'Menunggu koneksi internet'}. Pengaturan ada di Halaman Admin.`
              }
            >
              <Send
                className={`w-3 h-3 ${
                  telegramStatus.state === 'CONNECTED' ? 'text-sky-400' : 'text-amber-400'
                }`}
              />
              <span className="hidden lg:inline">
                {telegramStatus.state === 'CONNECTED' ? 'TG ON' : 'TG OFFLINE'}
              </span>
            </div>
          )}

          <div className="hidden xl:flex flex-col items-end bg-slate-950/80 border border-slate-800 rounded-md px-2.5 py-1 font-mono">
            <span className="text-[11px] font-black text-cyan-300 leading-tight">
              {now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })} WIB
            </span>
            <span className="text-[10px] text-slate-400 leading-tight">
              {formatDateId(now)}
            </span>
          </div>

          <div className="flex items-center gap-1.5 bg-slate-950/90 border border-slate-800 rounded-md pl-2.5 pr-1.5 py-1">
            <UserCheck
              className={`w-3.5 h-3.5 shrink-0 ${
                isKepalaQc
                  ? 'text-teal-400'
                  : isKepalaProduksi
                  ? 'text-violet-400'
                  : 'text-cyan-400'
              }`}
            />
            <div className="hidden md:flex flex-col leading-tight pr-1">
              <span className="text-[11px] font-black text-white max-w-[110px] truncate">
                {currentUser.fullName}
              </span>
              <span
                className={`text-[9.5px] font-mono ${
                  isKepalaQc
                    ? 'text-teal-300'
                    : isKepalaProduksi
                    ? 'text-violet-300'
                    : 'text-cyan-300'
                }`}
              >
                {isKepalaQc ? 'Kepala QC' : isKepalaProduksi ? 'Kepala Produksi' : 'Admin Ticketing'}
              </span>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="px-2 py-1 rounded bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/40 text-rose-200 text-[10.5px] font-black uppercase inline-flex items-center gap-1 cursor-pointer transition-colors"
              title="Keluar dan kembali ke halaman login"
            >
              <LogOut className="w-3 h-3" />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      </header>

      {/* TOAST NOTIFICATION */}
      {toast && (
        <div className="px-4 pt-2.5 shrink-0">
          <div
            role="status"
            className={`rounded-md px-3.5 py-2 text-xs font-semibold flex items-center justify-between gap-2 border ${
              toast.type === 'success'
                ? 'bg-emerald-950/80 border-emerald-500/60 text-emerald-200'
                : toast.type === 'warning'
                ? 'bg-amber-950/80 border-amber-500/60 text-amber-200'
                : 'bg-red-950/85 border-red-500/70 text-red-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {toast.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              )}
              <span>{toast.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-slate-300 hover:text-white cursor-pointer"
              aria-label="Tutup notifikasi"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* =====================================================================
          MAIN WORKSPACE
      ===================================================================== */}
      <main className="flex-1 min-h-0 flex flex-col p-4 gap-3 overflow-hidden">
        {/* SHARED DATALISTS FOR FAST INPUT (JADWAL HARI INI & BUKA JALUR) */}
        <datalist id="ticketing-mutu-list">
          {DEFAULT_MUTU_OPTIONS.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
        <datalist id="ticketing-slump-list">
          {DEFAULT_SLUMP_OPTIONS.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        <datalist id="ticketing-jalur-list">
          {jadwalGroups.map((g) => (
            <option key={g.id} value={g.name} />
          ))}
        </datalist>

        {activeTab === 'jadwal_hari_ini' ? (
          <JadwalHariIniPanel
            selectedDate={selectedJadwalDate}
            onSelectDate={setSelectedJadwalDate}
            activeOperationalDate={activeOperationalDate}
            closedSessionByDate={closedSessionByDate}
            unrealizedArchiveSummary={unrealizedArchiveSummary}
            groups={jadwalGroups}
            activeGroupId={activeJadwalGroup?.id || 'GRP-1'}
            onSelectGroup={setActiveJadwalGroupId}
            onAddGroup={handleAddJadwalGroup}
            onRenameGroup={handleRenameJadwalGroup}
            onDeleteGroup={handleDeleteJadwalGroup}
            allRows={jadwalRows}
            realisasiByBukaJalurId={realisasiByBukaJalurId}
            onAddRow={handleAddJadwalRow}
            onOpenAiScan={() => setIsScanFotoOpen(true)}
            onSave={handleSaveJadwal}
            hasUnsavedChanges={jadwalDirty}
            lastSavedAt={jadwalLastSavedAt}
            onUpdateField={updateJadwalField}
            onDeleteRow={handleDeleteJadwalRow}
            onSendToBukaJalur={handleSendJadwalToBukaJalur}
            onRequestReschedule={(row, realVol) =>
              setRescheduleTarget({ row, realisasiVolume: realVol })
            }
            onGoToBukaJalur={isKepalaQc ? undefined : () => setActiveTab('buka_jalur')}
            readOnly={isReadOnly}
          />
        ) : activeTab === 'buka_jalur' ? (
          <>
            {/* ACTION BAR & RINGKASAN MENU BUKA JALUR */}
            <div className="bg-[#0b1222] border border-slate-800 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                {isReadOnly ? (
                  <span className="px-3.5 py-2 rounded-md text-xs font-black tracking-wide uppercase inline-flex items-center gap-2 bg-violet-950/70 text-violet-200 border border-violet-500/50">
                    <Eye className="w-4 h-4 text-violet-300" />
                    <span>Mode Baca (Read-Only) • Kepala Produksi</span>
                  </span>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleSaveBukaJalur}
                      className={`px-4 py-2 rounded-md text-xs font-black tracking-wide uppercase flex items-center gap-2 cursor-pointer transition-all border ${
                        bukaJalurDirty
                          ? 'bg-amber-600 hover:bg-amber-500 text-white border-amber-400 shadow-md shadow-amber-950/60'
                          : 'bg-cyan-700 hover:bg-cyan-600 text-white border-cyan-500/60 shadow-sm'
                      }`}
                      title="Simpan seluruh perubahan Buka Jalur (Ctrl+S)"
                    >
                      <Save className="w-4 h-4" />
                      <span>{bukaJalurDirty ? 'Simpan Perubahan' : 'Simpan'}</span>
                      {bukaJalurDirty && (
                        <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                      )}
                    </button>
                    {bukaJalurLastSavedAt && (
                      <span className="text-[11px] font-mono text-emerald-300/90 flex items-center gap-1 bg-emerald-950/50 border border-emerald-500/30 rounded px-2 py-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>Tersimpan {formatTimeShort(bukaJalurLastSavedAt)}</span>
                      </span>
                    )}
                  </>
                )}
              </div>

              {/* Quick KPI Chips & LAN Status */}
              <div className="flex items-center gap-2 flex-wrap font-mono text-xs">
                <div className="bg-slate-950 border border-slate-800 rounded-md px-2.5 py-1.5 flex items-center gap-1.5">
                  <span className="text-slate-400 text-[10px]">JALUR AKTIF:</span>
                  <span className="font-black text-emerald-300">{summary.openCount}</span>
                </div>
                <div className="bg-slate-950 border border-slate-800 rounded-md px-2.5 py-1.5 flex items-center gap-1.5">
                  <span className="text-slate-400 text-[10px]">ESTIMASI:</span>
                  <span className="font-black text-amber-300">{summary.totalEstimasi} m³</span>
                </div>
                <div className="bg-slate-950 border border-slate-800 rounded-md px-2.5 py-1.5 flex items-center gap-1.5">
                  <span className="text-slate-400 text-[10px]">TERKIRIM:</span>
                  <span className="font-black text-cyan-300">{summary.totalTerkirim} m³</span>
                </div>
                {pendingClosedRows.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('tutup_jalur')}
                    className="bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 rounded-md px-2.5 py-1.5 flex items-center gap-1.5 cursor-pointer transition-colors"
                    title="Lihat jalur yang sudah ditutup di menu Tutup Jalur"
                  >
                    <span className="text-rose-200 text-[10px] font-bold">TUTUP JALUR:</span>
                    <span className="font-black text-rose-300">{pendingClosedRows.length}</span>
                  </button>
                )}
                <div className="hidden 2xl:flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-md px-2.5 py-1.5">
                  <Network className="w-3.5 h-3.5 text-slate-400" />
                  {activeBpEndpoints.map((bp) => {
                    const st = bpOnlineMap[bp.id] || 'offline';
                    return (
                      <span
                        key={bp.id}
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                          st === 'online'
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                            : 'bg-slate-900 text-slate-500 border-slate-800'
                        }`}
                        title={`${bp.label}: http://${bp.host}:${bp.port}`}
                      >
                        {bp.label}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* TABEL REQUEST PENGECORAN — MENU BUKA JALUR */}
            <div className="flex-1 min-h-0 bg-[#0b1222] border border-slate-800 rounded-lg flex flex-col overflow-hidden">
              <div className="flex-1 overflow-auto">
                <table className="w-full border-collapse text-left min-w-[1320px]">
                  <thead className="sticky top-0 z-10 bg-[#0f1a30] border-b border-slate-700/90 text-[10.5px] font-black uppercase tracking-wide text-slate-300">
                    <tr>
                      <th className="px-2 py-2.5 text-center w-[54px] whitespace-normal leading-tight">
                        No Urut
                      </th>
                      <th className="px-2 py-2.5 w-[108px] whitespace-normal leading-tight">
                        Proyek
                      </th>
                      <th className="px-2 py-2.5 w-[96px] whitespace-normal leading-tight">
                        Mutu Beton
                      </th>
                      <th className="px-2 py-2.5 w-[82px] whitespace-normal leading-tight">
                        Slump
                      </th>
                      <th className="px-2 py-2.5 min-w-[145px] whitespace-normal leading-tight">
                        Nama Kontraktor
                      </th>
                      <th className="px-2 py-2.5 min-w-[165px] whitespace-normal leading-tight">
                        Lokasi Proyek
                      </th>
                      <th className="px-2 py-2.5 text-center w-[86px] whitespace-normal leading-tight">
                        Volume Request (M³)
                      </th>
                      <th className="px-2 py-2.5 text-center w-[86px] whitespace-normal leading-tight">
                        Terkirim (M³)
                      </th>
                      <th className="px-2 py-2.5 text-center w-[92px] whitespace-normal leading-tight">
                        Sisa Request (M³)
                      </th>
                      <th className="px-2 py-2.5 text-center w-[98px] whitespace-normal leading-tight">
                        Buka Jalur
                      </th>
                      <th className="px-2 py-2.5 text-center w-[92px] whitespace-normal leading-tight">
                        Batch Tujuan
                      </th>
                      <th className="px-2 py-2.5 text-center w-[86px] whitespace-normal leading-tight">
                        Volume (M³)
                      </th>
                      <th
                        className="px-2 py-2.5 text-center w-[82px] whitespace-normal leading-tight text-amber-300"
                        title="Volume topup (sudah ada di mobil / dihitung 100% JMF, tidak ikut di-mixing fisik)"
                      >
                        Topup (M³)
                      </th>
                      <th className="px-2 py-2.5 text-center w-[84px] whitespace-normal leading-tight">
                        Kirim
                      </th>
                      <th className="px-2 py-2.5 text-center w-[102px] whitespace-normal leading-tight">
                        Status
                      </th>
                      <th className="px-2 py-2.5 text-center w-[104px] whitespace-normal leading-tight">
                        Tutup Jalur
                      </th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-800/80 text-xs">
                    {activeBukaJalurRows.length === 0 ? (
                      <tr>
                        <td colSpan={16} className="px-6 py-16 text-center">
                          <div className="flex flex-col items-center gap-3 text-slate-400">
                            <div className="w-12 h-12 rounded-full bg-slate-900 border border-slate-700 flex items-center justify-center">
                              <DoorOpen className="w-6 h-6 text-emerald-400" />
                            </div>
                            <div className="text-sm font-bold text-slate-200">
                              {pendingClosedRows.length > 0
                                ? `Semua jalur selesai (${pendingClosedRows.length} item sudah masuk ke menu Tutup Jalur)`
                                : 'Belum ada request pengecoran yang dibuka'}
                            </div>
                            <p className="text-xs text-slate-400 max-w-md">
                              Buka jalur hanya dapat dikirim dari menu{' '}
                              <span className="text-cyan-300 font-bold">Jadwal Hari Ini</span> (termasuk jadwal belum terealisasi dari Arsip). Setelah masuk di sini, admin tinggal mengirim perintah loading ke HMI untuk eksekusi.
                            </p>
                            {unrealizedArchiveSummary.count > 0 && unrealizedArchiveSummary.latestDate && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedJadwalDate(unrealizedArchiveSummary.latestDate!);
                                  setActiveTab('jadwal_hari_ini');
                                }}
                                className="mt-1 px-3.5 py-1.5 rounded-md bg-amber-600/90 hover:bg-amber-500 text-white text-xs font-black uppercase cursor-pointer transition-colors"
                              >
                                Lihat {unrealizedArchiveSummary.count} Jadwal Belum Terealisasi di Arsip ({formatDateIdShort(unrealizedArchiveSummary.latestDate)})
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ) : (
                      activeBukaJalurRows.map((row) => {
                        const isDraft = row.status === 'DRAFT';
                        const isOpen = row.status === 'OPEN';
                        const isClosed = row.status === 'CLOSED';
                        const quota = getRowQuotaMetrics(row);
                        const rowQueue = getRowDispatchQueueMetrics(row);
                        const bpQueue = getBpDispatchQueueMetrics(
                          row.batchTujuan || activeBpEndpoints[0]?.id || 'BP1'
                        );
                        const isQueueFull =
                          isOpen &&
                          (rowQueue.totalActiveCount >= MAX_ACTIVE_DISPATCHES_ON_HMI ||
                            bpQueue.totalActiveCount >= MAX_ACTIVE_DISPATCHES_ON_HMI);
                        const kirimNum = parseFloat(String(row.kirimVolume).replace(',', '.')) || 0;
                        const topupRaw = String(row.topupVolume ?? '').trim();
                        const topupParsed = topupRaw === '' ? 0 : parseFloat(topupRaw.replace(',', '.'));
                        const isTopupInvalid =
                          isOpen &&
                          topupRaw !== '' &&
                          (!Number.isFinite(topupParsed) ||
                            topupParsed < 0 ||
                            (kirimNum > 0 && topupParsed >= kirimNum));
                        const validTopupNum =
                          !isTopupInvalid && Number.isFinite(topupParsed) && topupParsed > 0
                            ? roundMat2(topupParsed)
                            : 0;
                        const effectiveMixNum =
                          kirimNum > 0 && !isTopupInvalid && validTopupNum > 0
                            ? roundMat2(Math.max(0.1, kirimNum - validTopupNum))
                            : 0;
                        const isOverMaxPerSend =
                          isOpen && kirimNum > MAX_DISPATCH_VOLUME_PER_SEND + 1e-6;
                        const isOverSisaKirim =
                          isOpen &&
                          quota.volumeRequest > 0 &&
                          kirimNum > quota.sisaBisaDikirim + 1e-6;
                        const isInvalidKirim = isOverMaxPerSend || isOverSisaKirim || isTopupInvalid;
                        const maxAllowedKirimInput =
                          quota.sisaBisaDikirim > 0
                            ? Math.min(MAX_DISPATCH_VOLUME_PER_SEND, quota.sisaBisaDikirim)
                            : MAX_DISPATCH_VOLUME_PER_SEND;

                        return (
                          <tr
                            key={row.id}
                            className={`transition-colors ${
                              isClosed
                                ? 'bg-slate-950/60 opacity-65'
                                : isOpen
                                ? 'bg-emerald-950/15 hover:bg-emerald-950/25'
                                : 'bg-[#0b1222] hover:bg-slate-900/70'
                            }`}
                          >
                            {/* 1. No Urut */}
                            <td className="px-1.5 py-2.5 text-center">
                              <input
                                type="number"
                                min={1}
                                value={row.noUrut}
                                disabled={isClosed || isReadOnly}
                                onChange={(e) => updateRowField(row.id, 'noUrut', Math.max(1, parseInt(e.target.value, 10) || 1))}
                                className="w-11 bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-1 py-1.5 text-center font-mono font-bold text-white disabled:opacity-60 outline-none"
                              />
                            </td>

                            {/* 2. Proyek (misal OKI 1, OKI 2, Jadwal 1) */}
                            <td className="px-1.5 py-2.5">
                              <input
                                type="text"
                                list="ticketing-jalur-list"
                                value={row.namaJalur || ''}
                                disabled={isClosed || isReadOnly}
                                placeholder="OKI 1"
                                onChange={(e) => updateRowField(row.id, 'namaJalur', e.target.value)}
                                className="w-full bg-slate-950 border border-cyan-500/40 focus:border-cyan-400 rounded px-2 py-1.5 font-bold text-cyan-200 disabled:opacity-60 outline-none"
                              />
                            </td>

                            {/* 3. Mutu Beton */}
                            <td className="px-1.5 py-2.5">
                              <input
                                type="text"
                                list="ticketing-mutu-list"
                                value={row.mutuBeton}
                                disabled={isClosed || isReadOnly}
                                placeholder="K250"
                                onChange={(e) => updateRowField(row.id, 'mutuBeton', e.target.value.toUpperCase())}
                                onBlur={(e) =>
                                  updateRowField(row.id, 'mutuBeton', normalizeHmiMutuBeton(e.target.value))
                                }
                                className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-2 py-1.5 font-mono font-bold text-amber-300 disabled:opacity-60 outline-none"
                              />
                            </td>

                            {/* 4. Slump */}
                            <td className="px-1.5 py-2.5">
                              <input
                                type="text"
                                list="ticketing-slump-list"
                                value={row.slump}
                                disabled={isClosed || isReadOnly}
                                placeholder="12 ± 2"
                                onChange={(e) => updateRowField(row.id, 'slump', e.target.value)}
                                className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-1.5 py-1.5 font-mono text-slate-100 disabled:opacity-60 outline-none"
                              />
                            </td>

                            {/* 5. Nama Kontraktor */}
                            <td className="px-1.5 py-2.5">
                              <input
                                type="text"
                                value={row.namaKontraktor}
                                disabled={isClosed || isReadOnly}
                                placeholder="Ketik nama kontraktor..."
                                onChange={(e) => updateRowField(row.id, 'namaKontraktor', e.target.value)}
                                className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-2 py-1.5 text-white disabled:opacity-60 outline-none"
                              />
                            </td>

                            {/* 6. Lokasi Proyek */}
                            <td className="px-1.5 py-2.5">
                              <input
                                type="text"
                                value={row.lokasiProyek}
                                disabled={isClosed || isReadOnly}
                                placeholder="Ketik lokasi proyek..."
                                onChange={(e) => updateRowField(row.id, 'lokasiProyek', e.target.value)}
                                className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-2 py-1.5 text-white disabled:opacity-60 outline-none"
                              />
                              {row.keterangan && row.keterangan.trim() !== '' && (
                                <div
                                  className="mt-1 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-200 text-[10px] font-semibold leading-tight"
                                  title={row.keterangan}
                                >
                                  {row.keterangan}
                                </div>
                              )}
                            </td>

                            {/* 7. Volume Request (M³) — tepat sebelum Terkirim */}
                            <td className="px-1.5 py-2.5">
                              <input
                                type="number"
                                min={0}
                                step="0.5"
                                value={row.estimasiVolume}
                                disabled={isClosed || isReadOnly}
                                placeholder="0"
                                onChange={(e) => updateRowField(row.id, 'estimasiVolume', e.target.value)}
                                className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-1.5 py-1.5 font-mono font-bold text-white text-right disabled:opacity-60 outline-none"
                              />
                            </td>

                            {/* 8. Terkirim (M³) — bersih tanpa tulisan 0% / 1x kirim */}
                            <td className="px-1.5 py-2.5 text-center">
                              <div
                                className="bg-slate-950/90 border border-slate-800 rounded px-2 py-1.5 flex items-center justify-center"
                                title="Diisi otomatis dari data nyata hasil mixing HMI tujuan setelah mixing selesai"
                              >
                                <span className="font-mono font-black text-cyan-300 text-xs">
                                  {formatNumberId(quota.terkirim)}
                                </span>
                              </div>
                            </td>

                            {/* 9. Sisa Request (M³) */}
                            <td className="px-1.5 py-2.5 text-center">
                              <div
                                className={`border rounded px-1.5 py-1 flex flex-col items-center justify-center ${
                                  quota.sisaRequest <= 0 && quota.volumeRequest > 0
                                    ? 'bg-emerald-950/40 border-emerald-500/40'
                                    : quota.pendingAtHmiVolume > 0
                                    ? 'bg-amber-950/25 border-amber-500/40'
                                    : 'bg-slate-950/90 border-slate-800'
                                }`}
                                title={`Request: ${formatNumberId(quota.volumeRequest)} m³ | Terkirim HMI: ${formatNumberId(quota.terkirim)} m³ | Antre di HMI: ${formatNumberId(quota.pendingAtHmiVolume)} m³ | Sisa bisa dikirim: ${formatNumberId(quota.sisaBisaDikirim)} m³`}
                              >
                                <span
                                  className={`font-mono font-black text-xs ${
                                    quota.sisaRequest <= 0 && quota.volumeRequest > 0
                                      ? 'text-emerald-300'
                                      : 'text-amber-300'
                                  }`}
                                >
                                  {formatNumberId(quota.sisaRequest)}
                                </span>
                                {quota.pendingAtHmiVolume > 0 && (
                                  <span className="text-[9px] font-mono text-amber-200/90 leading-tight whitespace-normal text-center">
                                    {quota.activeHmiIndependentVol > 0
                                      ? `Proses ${formatNumberId(quota.pendingAtHmiVolume)}`
                                      : `Antre ${formatNumberId(quota.pendingAtHmiVolume)}`}
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* 10. Tombol Buka Jalur (per baris) */}
                            <td className="px-1.5 py-2.5 text-center">
                              {isDraft ? (
                                isReadOnly ? (
                                  <div className="inline-flex flex-col items-center px-1.5 py-1 rounded bg-slate-900 border border-slate-700 text-slate-400 w-full">
                                    <span className="text-[10px] font-black uppercase leading-tight">DRAFT</span>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenJalurRow(row)}
                                    className="w-full px-2 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-black uppercase tracking-wide cursor-pointer transition-colors shadow-sm"
                                  >
                                    Buka Jalur
                                  </button>
                                )
                              ) : isOpen ? (
                                <div className="inline-flex flex-col items-center px-1.5 py-1 rounded bg-emerald-500/15 border border-emerald-400/50 text-emerald-300 w-full">
                                  <span className="text-[10px] font-black uppercase leading-tight flex items-center gap-1">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                    TERBUKA
                                  </span>
                                  <span className="text-[9px] font-mono text-emerald-200/80 leading-tight mt-0.5">
                                    {formatTimeShort(row.openedAt)}
                                  </span>
                                </div>
                              ) : (
                                <div className="inline-flex flex-col items-center px-1.5 py-1 rounded bg-slate-900 border border-slate-700 text-slate-400 w-full">
                                  <span className="text-[10px] font-black uppercase leading-tight">SELESAI</span>
                                  <span className="text-[9px] font-mono leading-tight mt-0.5">
                                    {formatTimeShort(row.closedAt)}
                                  </span>
                                </div>
                              )}
                            </td>

                            {/* 11. Batch Tujuan (BP 1, BP 2, BP 3...) */}
                            <td className="px-1.5 py-2.5">
                              <select
                                value={row.batchTujuan}
                                disabled={!isOpen || isReadOnly}
                                onChange={(e) => updateRowField(row.id, 'batchTujuan', e.target.value)}
                                className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-1.5 py-1.5 font-mono font-bold text-cyan-200 disabled:opacity-45 disabled:cursor-not-allowed outline-none"
                              >
                                {activeBpEndpoints.map((bp) => (
                                  <option key={bp.id} value={bp.id}>
                                    {bp.label}
                                  </option>
                                ))}
                              </select>
                            </td>

                            {/* 12. Volume Kirim (maks. 7 m³ per kirim sesuai kapasitas Twin Shaft Mixer) */}
                            <td className="px-1.5 py-2.5">
                              <input
                                type="number"
                                min={0.5}
                                max={maxAllowedKirimInput}
                                step="0.5"
                                value={row.kirimVolume}
                                disabled={!isOpen || isReadOnly}
                                placeholder="maks 7"
                                onChange={(e) => updateRowField(row.id, 'kirimVolume', e.target.value)}
                                className={`w-full bg-slate-950 border rounded px-1.5 py-1.5 font-mono font-bold text-right disabled:opacity-45 disabled:cursor-not-allowed outline-none ${
                                  isOverMaxPerSend || isOverSisaKirim
                                    ? 'border-rose-500 text-rose-300 bg-rose-950/30 focus:border-rose-400'
                                    : 'border-slate-700 text-white focus:border-cyan-400'
                                }`}
                              />
                              {isOverMaxPerSend ? (
                                <div className="mt-1 text-[9.5px] font-bold text-rose-400 leading-tight text-right whitespace-normal">
                                  Maks. {MAX_DISPATCH_VOLUME_PER_SEND} m³/kirim
                                </div>
                              ) : isOverSisaKirim ? (
                                <div className="mt-1 text-[9.5px] font-bold text-rose-400 leading-tight text-right whitespace-normal">
                                  Sisa: {formatNumberId(quota.sisaBisaDikirim)} m³
                                </div>
                              ) : null}
                            </td>

                            {/* 12b. Topup (M³) — logika identik dengan kolom Topup operator HMI */}
                            <td className="px-1.5 py-2.5">
                              <input
                                type="number"
                                min={0}
                                step="0.5"
                                value={row.topupVolume ?? ''}
                                disabled={!isOpen || isReadOnly}
                                placeholder="0"
                                title="Volume topup (sudah ada di mobil / dihitung 100% JMF, tidak ikut di-mixing fisik, harus < Volume kirim)"
                                onChange={(e) => updateRowField(row.id, 'topupVolume', e.target.value)}
                                className={`w-full bg-slate-950 border rounded px-1.5 py-1.5 font-mono font-bold text-right disabled:opacity-45 disabled:cursor-not-allowed outline-none ${
                                  isTopupInvalid
                                    ? 'border-rose-500 text-rose-300 bg-rose-950/30 focus:border-rose-400'
                                    : validTopupNum > 0
                                    ? 'border-amber-500/70 text-amber-300 bg-amber-950/20 focus:border-amber-400'
                                    : 'border-slate-700 text-amber-200 focus:border-amber-400'
                                }`}
                              />
                              {isTopupInvalid ? (
                                <div className="mt-1 text-[9.5px] font-bold text-rose-400 leading-tight text-right whitespace-normal">
                                  Harus &lt; Vol
                                </div>
                              ) : validTopupNum > 0 && effectiveMixNum > 0 ? (
                                <div
                                  className="mt-1 text-[9.5px] font-mono font-bold text-amber-300/90 leading-tight text-right whitespace-normal"
                                  title={`HMI mixing nyata ${formatNumberId(effectiveMixNum)} m³ + Topup ${formatNumberId(validTopupNum)} m³ (100% JMF) = ${formatNumberId(kirimNum)} m³ di DB & Tiket`}
                                >
                                  Mix: {formatNumberId(effectiveMixNum)}
                                </div>
                              ) : null}
                            </td>

                            {/* 13. Tombol Kirim — tetap bisa diklik saat melebihi batas/antrian penuh agar langsung memunculkan notifikasi ke admin */}
                            <td className="px-1.5 py-2.5 text-center">
                              <button
                                type="button"
                                disabled={!isOpen || isReadOnly || !(kirimNum > 0) || quota.volumeRequest <= 0}
                                title={
                                  isReadOnly
                                    ? 'Mode baca (Kepala Produksi) — tidak dapat mengirim perintah ke HMI'
                                    : isQueueFull
                                    ? 'Antrian penuh (maksimal 2 perintah aktif: Proses + 1 Antrian)'
                                    : isTopupInvalid
                                    ? 'Nilai Topup harus >= 0 dan lebih kecil dari Volume kirim'
                                    : isOverMaxPerSend
                                    ? `Maksimal ${MAX_DISPATCH_VOLUME_PER_SEND} m³ per kirim (kapasitas Twin Shaft Mixer)`
                                    : isOverSisaKirim
                                    ? `Melebihi Sisa Request! Sisa yang bisa dikirim: ${formatNumberId(quota.sisaBisaDikirim)} m³`
                                    : 'Kirim perintah loading ke PC HMI tujuan (maks. 7 m³/kirim)'
                                }
                                onClick={() => handleSendOrderToBp(row)}
                                className={`w-full px-2 py-1.5 rounded disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-[10.5px] font-black uppercase tracking-wide inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                                  isInvalidKirim || isQueueFull
                                    ? 'bg-rose-600 hover:bg-rose-500'
                                    : 'bg-cyan-600 hover:bg-cyan-500'
                                }`}
                              >
                                <Send className="w-3 h-3" />
                                <span>Kirim</span>
                              </button>
                            </td>

                            {/* 14. Status Konfirmasi HMI (PENDING / PROSES) + garis pemisah + Antrian : 0 / 1 */}
                            <td className="px-1.5 py-2.5 text-center">
                                <div
                                  className={`rounded border px-1.5 py-1 flex flex-col items-center justify-center ${
                                    rowQueue.statusLabel === 'PROSES'
                                      ? 'bg-emerald-950/45 border-emerald-500/50'
                                      : rowQueue.statusLabel === 'PENDING'
                                      ? 'bg-amber-950/45 border-amber-500/50'
                                      : 'bg-slate-950/80 border-slate-800'
                                  }`}
                                  title={
                                    rowQueue.independentRunningBatches.length > 0
                                      ? `Status HMI: PROSES (Loading Mandiri HMI • ${rowQueue.independentRunningBatches
                                          .map((b) => `${b.bpLabel} ${formatNumberId(b.volume)} m³`)
                                          .join(', ')}) | Antrian: ${rowQueue.antrianDisplayCount}`
                                      : `Status HMI: ${rowQueue.statusLabel} | Antrian: ${rowQueue.antrianDisplayCount} (Maks. 2 perintah aktif)`
                                  }
                                >
                                  <span
                                    className={`text-[10.5px] font-black uppercase tracking-wide leading-tight flex items-center gap-1 ${
                                      rowQueue.statusLabel === 'PROSES'
                                        ? 'text-emerald-300'
                                        : rowQueue.statusLabel === 'PENDING'
                                        ? 'text-amber-300'
                                        : 'text-slate-500'
                                    }`}
                                  >
                                    {rowQueue.statusLabel !== '-' && (
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full animate-pulse ${
                                          rowQueue.statusLabel === 'PROSES'
                                            ? 'bg-emerald-400'
                                            : 'bg-amber-400'
                                        }`}
                                      />
                                    )}
                                    <span>{rowQueue.statusLabel}</span>
                                  </span>
                                  {rowQueue.independentRunningBatches.length > 0 && (
                                    <span className="text-[8.5px] font-mono font-bold text-cyan-300/95 leading-tight mt-0.5 whitespace-nowrap">
                                      HMI {formatNumberId(rowQueue.independentRunningBatches.reduce((s, b) => s + b.volume, 0))} m³
                                    </span>
                                  )}
                                  <div className="w-full border-t border-slate-700/80 my-1" />
                                  <span
                                    className={`text-[10px] font-mono font-bold leading-tight whitespace-nowrap ${
                                      rowQueue.antrianDisplayCount > 0
                                        ? 'text-cyan-300'
                                        : 'text-slate-400'
                                    }`}
                                  >
                                    Antrian : {rowQueue.antrianDisplayCount}
                                  </span>
                                  {!isReadOnly && rowQueue.cancellablePendingDispatches.length > 0 && (
                                    <div className="mt-1.5 w-full flex flex-col gap-1">
                                      {rowQueue.cancellablePendingDispatches.map((pendingDsp) => (
                                        <button
                                          key={pendingDsp.id}
                                          type="button"
                                          onClick={() =>
                                            setConfirmCancelDispatch({
                                              dispatch: pendingDsp,
                                              offlineError: null,
                                            })
                                          }
                                          title={`Batalkan perintah antrian ${formatNumberId(pendingDsp.volume)} m³ ke ${pendingDsp.batchLabel} (belum dikonfirmasi operator HMI)`}
                                          className="w-full px-1.5 py-0.5 rounded bg-rose-950/80 hover:bg-rose-700 border border-rose-500/60 text-rose-200 hover:text-white text-[9.5px] font-black uppercase tracking-tight inline-flex items-center justify-center gap-0.5 cursor-pointer transition-colors"
                                        >
                                          <X className="w-2.5 h-2.5 shrink-0" />
                                          <span className="truncate">
                                            Batal {formatNumberId(pendingDsp.volume)} m³
                                          </span>
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </div>
                            </td>

                            {/* 15. Tombol Tutup Jalur (khusus 1 lokasi ini saja + dikunci selama masih ada proses atau antrian aktif) */}
                            <td className="px-1.5 py-2.5 text-center">
                              {isReadOnly ? (
                                <span
                                  className={`inline-flex items-center gap-1 text-[10px] font-mono font-bold uppercase px-2 py-1 rounded border ${
                                    isOpen
                                      ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                                      : isDraft
                                      ? 'bg-slate-900 border-slate-700 text-slate-400'
                                      : 'bg-slate-900 border-slate-700 text-slate-500'
                                  }`}
                                >
                                  <Eye className="w-3 h-3" />
                                  {isOpen ? 'AKTIF' : isDraft ? 'DRAFT' : 'DITUTUP'}
                                </span>
                              ) : isOpen ? (
                                (() => {
                                  const isRowLockedByProcessOrQueue =
                                    rowQueue.totalActiveCount > 0 || inFlightDispatchCount > 0;
                                  return (
                                    <div className="flex flex-col items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={isRowLockedByProcessOrQueue}
                                        onClick={() => {
                                          if (isRowLockedByProcessOrQueue) {
                                            showToast(
                                              'error',
                                              `Tidak dapat menutup jalur "${row.lokasiProyek}" saat masih ada proses produksi atau antrian aktif di HMI.`
                                            );
                                            return;
                                          }
                                          setConfirmCloseRow(row);
                                        }}
                                        title={
                                          isRowLockedByProcessOrQueue
                                            ? `Tidak bisa tutup jalur: masih ada proses produksi (${rowQueue.statusLabel}) atau antrian aktif (Antrian : ${rowQueue.antrianDisplayCount}) di HMI.`
                                            : `Tutup jalur khusus lokasi ${row.lokasiProyek}`
                                        }
                                        className={`w-full px-2 py-1.5 rounded text-[10.5px] font-black uppercase tracking-wide inline-flex items-center justify-center gap-1 transition-colors ${
                                          isRowLockedByProcessOrQueue
                                            ? 'bg-slate-800/90 border border-amber-500/40 text-amber-300/80 cursor-not-allowed opacity-75'
                                            : 'bg-rose-700 hover:bg-rose-600 text-white cursor-pointer'
                                        }`}
                                      >
                                        <Lock className="w-3 h-3" />
                                        <span>Tutup Jalur</span>
                                      </button>
                                      {isRowLockedByProcessOrQueue && (
                                        <span className="text-[9px] font-bold text-amber-300/90 leading-tight">
                                          {rowQueue.prosesCount > 0 && rowQueue.pendingCount > 0
                                            ? 'Proses & Antrian'
                                            : rowQueue.prosesCount > 0
                                            ? 'Sedang Proses'
                                            : 'Ada Antrian'}
                                        </span>
                                      )}
                                    </div>
                                  );
                                })()
                              ) : isDraft ? (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteDraftRow(row.id)}
                                  className="px-2 py-1.5 rounded bg-slate-900 hover:bg-rose-950 border border-slate-700 hover:border-rose-500/60 text-slate-400 hover:text-rose-300 text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                                  title="Hapus baris draft"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Hapus</span>
                                </button>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-slate-500 uppercase">
                                  <Lock className="w-3 h-3" />
                                  DITUTUP
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* BOTTOM MINI LOG: RIWAYAT PERINTAH LOADING TERAKHIR */}
              <div className="bg-[#080e1a] border-t border-slate-800 px-4 py-2 shrink-0 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Clock className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span className="text-[11px] font-bold text-slate-300 shrink-0">
                    Log Kirim Terakhir:
                  </span>
                  {dispatches.length === 0 ? (
                    <span className="text-[11px] text-slate-500 truncate">
                      Belum ada perintah loading yang dikirim ke HMI.
                    </span>
                  ) : (
                    <span className="text-[11px] font-mono text-cyan-200 truncate">
                      [{formatTimeShort(dispatches[0].sentAt)}] {dispatches[0].batchLabel} ←{' '}
                      <strong>{dispatches[0].volume} m³</strong>
                      {dispatches[0].topupVolume && dispatches[0].topupVolume > 0 ? (
                        <span className="text-amber-300">
                          {' '}
                          (Topup {dispatches[0].topupVolume} m³)
                        </span>
                      ) : null}{' '}
                      {dispatches[0].mutuBeton} ({dispatches[0].namaKontraktor} • {dispatches[0].lokasiProyek}) —{' '}
                      <span className={dispatches[0].deliveryState === 'SENT_LAN' ? 'text-emerald-300' : 'text-amber-300'}>
                        {dispatches[0].deliveryNote}
                      </span>
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-mono text-slate-500 shrink-0">
                  Total Perintah: {dispatches.length}
                </span>
              </div>
            </div>
          </>
        ) : activeTab === 'realisasi' ? (
          <JadwalDanRealisasiPanel
            activeSubTab={realisasiSubTab}
            onChangeSubTab={setRealisasiSubTab}
            selectedDate={selectedJadwalDate}
            onSelectDate={setSelectedJadwalDate}
            activeOperationalDate={activeOperationalDate}
            closedSessionByDate={closedSessionByDate}
            groups={jadwalGroups}
            jadwalRows={jadwalRows}
            bukaJalurRows={rows}
            dispatches={dispatches}
            plantEndpoints={activeBpEndpoints}
            realisasiByBukaJalurId={realisasiByBukaJalurId}
            hmiSyncData={hmiSyncData}
            headerConfig={realisasiHeaderConfig}
            onUpdateHeaderConfig={handleUpdateRealisasiHeaderConfig}
            dailyOverride={realisasiDailyOverridesMap[selectedJadwalDate] || {}}
            onUpdateDailyOverride={handleUpdateRealisasiDailyOverride}
            onUpdateJadwalKeterangan={handleUpdateRealisasiKeterangan}
            onSave={handleSaveRealisasi}
            hasUnsavedChanges={realisasiDirty}
            lastSavedAt={realisasiLastSavedAt}
            blangkoLayout={blangkoLayout}
            onChangeBlangkoLayout={handleChangeBlangkoLayout}
            onSaveBlangkoLayout={handleSaveBlangkoLayout}
            hasUnsavedBlangkoLayout={blangkoLayoutDirty}
            blangkoLayoutLastSavedAt={blangkoLayoutLastSavedAt}
            deliveryTicketHistory={deliveryTicketHistory}
            currentAdminName={currentUser.fullName}
            onOpenManualDeliveryTicket={handleOpenManualDeliveryTicket}
            onReprintDeliveryTicket={handleReprintDeliveryTicket}
            onNotify={showToast}
            readOnly={isReadOnly}
            qcSampleMode={isKepalaQc}
            qcSamplesForDate={qcSamplesMap[selectedJadwalDate] || {}}
            onUpdateQcSample={handleUpdateQcSampleField}
            onSaveQcSamples={handleSaveQcSamples}
            hasUnsavedQcSamples={qcSamplesDirty}
            qcSamplesLastSavedAt={qcSamplesLastSavedAt}
          />
        ) : activeTab === 'bhp' ? (
          <BhpPanel
            selectedDate={selectedJadwalDate}
            onSelectDate={setSelectedJadwalDate}
            activeOperationalDate={activeOperationalDate}
            closedSessionByDate={closedSessionByDate}
            allBhpDates={Object.keys(bhpSheetsMap)}
            todayAutoRecordCount={
              (bhpSheetsMap[getTodayOperationalDate()]?.autoRecords || []).length
            }
            plantEndpoints={activeBpEndpoints}
            headerConfig={realisasiHeaderConfig}
            deliveryTicketHistory={deliveryTicketHistory}
            pendingDeliveryTicketQueue={pendingDeliveryTicketQueue}
            bukaJalurRows={rows}
            jadwalRows={jadwalRows}
            jadwalGroups={jadwalGroups}
            dailySheet={bhpSheetsMap[selectedJadwalDate]}
            onUpdateDailySheet={handleUpdateBhpDailySheet}
            onSave={handleSaveBhp}
            hasUnsavedChanges={bhpDirty}
            lastSavedAt={bhpLastSavedAt}
            onReprintDeliveryTicket={handleReprintDeliveryTicket}
            onNotify={showToast}
            readOnly={isReadOnly}
          />
        ) : activeTab === 'material_stok' ? (
          <MaterialStokPanel
            selectedDate={selectedJadwalDate}
            onSelectDate={setSelectedJadwalDate}
            activeOperationalDate={activeOperationalDate}
            closedSessionByDate={closedSessionByDate}
            plantEndpoints={activeBpEndpoints}
            headerConfig={realisasiHeaderConfig}
            conversionConfig={materialConversion}
            onSaveConversionConfig={handleSaveConversionConfig}
            sheetsMap={materialSheetsMap}
            onUpdateSheet={handleUpdateMaterialSheet}
            opnameState={stockOpnameState}
            onChangeOpnameState={handleChangeStockOpnameState}
            onSaveOpname={handleSaveStockOpname}
            onApplyOpnameToSheet={handleApplyStockOpnameToSheet}
            hasUnsavedOpname={opnameDirty}
            hmiSyncData={hmiSyncData}
            isSyncingHmi={isSyncingHmi}
            onSyncFromHmi={() => void syncFromHmiLan(selectedJadwalDate, false)}
            onSave={handleSaveMaterialStok}
            hasUnsavedChanges={materialDirty}
            lastSavedAt={materialLastSavedAt}
            readOnly={isReadOnly}
          />
        ) : activeTab === 'tutup_jalur' ? (
          <TutupJalurPanel
            selectedDate={selectedJadwalDate}
            closedRows={pendingClosedRows}
            openRowsCount={summary.openCount}
            isDispatchingToHmi={inFlightDispatchCount > 0}
            dispatches={dispatches}
            activeHmiBatches={activeHmiBatches}
            activeProsesCount={globalActiveOrderMetrics.totalActiveProsesCount}
            activeQueuedCount={globalActiveOrderMetrics.totalActiveQueuedCount}
            plantEndpoints={activeBpEndpoints}
            hmiSyncData={hmiSyncData}
            headerConfig={realisasiHeaderConfig}
            closedSessions={closedSessions}
            closedSessionForSelectedDate={closedSessionForSelectedDate}
            draftBukaRowsCount={draftBukaRowsCount}
            unarchivedJadwalCountOnDate={unarchivedJadwalCountOnDate}
            onConfirmCloseProduction={(session) => void handleConfirmCloseProduction(session)}
            onGoToBukaJalur={() => setActiveTab('buka_jalur')}
            readOnly={isReadOnly}
          />
        ) : activeTab === 'pengajuan_rfi' ? (
          <PengajuanRfiPanel
            headerConfig={realisasiHeaderConfig}
            currentUserFullName={currentUser.fullName}
            onNotify={showToast}
          />
        ) : activeTab === 'slump_dan_sample' ? (
          <SlumpDanSamplePanel
            selectedDate={selectedJadwalDate}
            onSelectDate={setSelectedJadwalDate}
            groups={jadwalGroups}
            jadwalRows={jadwalRows}
            bukaJalurRows={rows}
            realisasiByBukaJalurId={realisasiByBukaJalurId}
            activeHmiBatches={activeHmiBatches}
            headerConfig={realisasiHeaderConfig}
            currentUserFullName={currentUser.fullName}
            reports={slumpSampleReports}
            qcSyncStatus={qcSyncStatus}
            isSyncingAndroid={isSyncingQcAndroid}
            onQcSyncStatusChange={(next) => {
              lastPublishedQcLocationsSigRef.current = '';
              setQcSyncStatus(next);
            }}
            onManualSyncAndroid={() => void handleManualSyncQcAndroid()}
            onAddReport={handleAddSlumpSampleReport}
            onDeleteReport={handleDeleteSlumpSampleReport}
            onImportReports={handleImportSlumpSampleReports}
            onNotify={showToast}
          />
        ) : activeTab === 'stok_material' ? (
          <SiteMaterialStockPanel
            state={siteMaterialState}
            ticketingStock={ticketingLiveStock}
            qcSyncStatus={qcSyncStatus}
            isSyncingCloud={isSyncingSiteMaterial}
            lastSyncedAt={siteMaterialLastSyncedAt}
            onSyncNow={() => void handleSyncSiteMaterialNow(false)}
            onSyncHmiLiveSilos={(overwrite) => void handleSyncHmiLiveSilos(overwrite)}
          />
        ) : (
          <KepalaProduksiReportPlaceholder
            tab={activeTab as KepalaProduksiReportTab}
            selectedDate={selectedJadwalDate}
            headerConfig={realisasiHeaderConfig}
            userFullName={currentUser.fullName}
          />
        )}
      </main>

      {/* =====================================================================
          MODAL SCAN FOTO ATAU PDF
      ===================================================================== */}
      <ScanFotoJadwalModal
        isOpen={isScanFotoOpen}
        onClose={() => setIsScanFotoOpen(false)}
        onImportRows={handleImportScannedJadwalRows}
        targetGroupName={`${activeJadwalGroup?.name || 'Jadwal 1'} (${formatDateIdShort(selectedJadwalDate)})`}
      />

      {/* =====================================================================
          MODAL PINDAHKAN JADWAL KE TANGGAL LAIN
      ===================================================================== */}
      <RescheduleJadwalModal
        row={rescheduleTarget?.row || null}
        realisasiVolume={rescheduleTarget?.realisasiVolume || 0}
        groups={jadwalGroups}
        onClose={() => setRescheduleTarget(null)}
        onConfirm={handleConfirmRescheduleJadwal}
      />

      {/* =====================================================================
          MODAL KONFIRMASI TUTUP JALUR (KHUSUS 1 LOKASI PROYEK)
      ===================================================================== */}
      {confirmCloseRow && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#0d1629] border-2 border-rose-500/70 rounded-xl shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 bg-rose-950/60 border-b border-rose-500/40 flex items-center gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0" />
              <h3 className="text-sm font-black uppercase tracking-wide text-white">
                Konfirmasi Tutup Jalur Lokasi
              </h3>
            </div>
            <div className="p-5 space-y-3 text-xs text-slate-200">
              <p className="leading-relaxed">
                Apakah Anda yakin ingin menutup jalur pengecoran <strong className="text-rose-300">khusus untuk 1 lokasi proyek ini saja</strong>? Lokasi proyek lain yang sedang berjalan tidak akan terpengaruh.
              </p>
              <div className="bg-slate-950/90 border border-slate-800 rounded-lg p-3 space-y-1.5 font-mono text-[11px]">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">No Urut / Mutu:</span>
                  <span className="font-bold text-amber-300">
                    #{confirmCloseRow.noUrut} • {confirmCloseRow.mutuBeton} ({confirmCloseRow.slump})
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Kontraktor:</span>
                  <span className="font-bold text-white text-right">{confirmCloseRow.namaKontraktor}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Lokasi Proyek:</span>
                  <span className="font-bold text-cyan-300 text-right">{confirmCloseRow.lokasiProyek}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Estimasi / Terkirim:</span>
                  <span className="font-bold text-emerald-300">
                    {confirmCloseRow.terkirimVolume.toFixed(1)} / {confirmCloseRow.estimasiVolume || 0} m³
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Tanggal Jalur:</span>
                  <span className="font-bold text-slate-200">{confirmCloseRow.operationalDate}</span>
                </div>
              </div>
              <p className="text-[11px] text-amber-300/90">
                Setelah ditutup, tombol Kirim pada lokasi ini akan dikunci dan seluruh realisasi jalur ini dianggap selesai untuk hari operasional tersebut.
              </p>
            </div>
            <div className="px-5 py-3 bg-slate-950/70 border-t border-slate-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmCloseRow(null)}
                className="px-4 py-2 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmCloseJalurRow}
                className="px-4 py-2 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-xs font-black uppercase tracking-wide cursor-pointer"
              >
                Ya, Tutup Jalur Lokasi Ini
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL KONFIRMASI BATALKAN PERINTAH ANTRIAN (BELUM PROSES DI HMI)
      ===================================================================== */}
      {confirmCancelDispatch && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            if (!isCancellingDispatch) setConfirmCancelDispatch(null);
          }}
        >
          <div
            className="w-full max-w-md bg-[#0d1629] border-2 border-amber-500/70 rounded-xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-amber-950/60 border-b border-amber-500/40 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0" />
                <h3 className="text-sm font-black uppercase tracking-wide text-white">
                  Batalkan Perintah Antrian HMI
                </h3>
              </div>
              <button
                type="button"
                disabled={isCancellingDispatch}
                onClick={() => setConfirmCancelDispatch(null)}
                className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs text-slate-200">
              <p className="leading-relaxed">
                Perintah ini masih dalam tahap <strong className="text-amber-300">ANTRIAN / PENDING</strong> (belum dikonfirmasi operator HMI). Jika dibatalkan, notifikasi perintah pada komputer HMI akan langsung dihapus dan kuota <strong className="text-emerald-300">Sisa Request</strong> kembali utuh.
              </p>
              <div className="bg-slate-950/90 border border-slate-800 rounded-lg p-3 space-y-1.5 font-mono text-[11px]">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Batch Tujuan:</span>
                  <span className="font-bold text-cyan-300">{confirmCancelDispatch.dispatch.batchLabel}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Mutu / Volume:</span>
                  <span className="font-bold text-amber-300">
                    {confirmCancelDispatch.dispatch.mutuBeton} • {formatNumberId(confirmCancelDispatch.dispatch.volume)} m³
                    {confirmCancelDispatch.dispatch.topupVolume && confirmCancelDispatch.dispatch.topupVolume > 0
                      ? ` (Topup ${formatNumberId(confirmCancelDispatch.dispatch.topupVolume)} m³)`
                      : ''}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Kontraktor:</span>
                  <span className="font-bold text-white text-right">
                    {confirmCancelDispatch.dispatch.namaKontraktor || '-'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Lokasi Proyek:</span>
                  <span className="font-bold text-cyan-200 text-right">
                    {confirmCancelDispatch.dispatch.lokasiProyek || '-'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Waktu Kirim:</span>
                  <span className="font-bold text-slate-300">
                    {formatTimeShort(confirmCancelDispatch.dispatch.sentAt)}
                  </span>
                </div>
              </div>
              {confirmCancelDispatch.offlineError && (
                <div className="p-3 rounded-lg bg-rose-950/60 border border-rose-500/50 text-rose-200 text-[11px] leading-relaxed">
                  <strong>Koneksi LAN HMI Terputus:</strong> {confirmCancelDispatch.offlineError}
                  <div className="mt-1 text-rose-300/90">
                    Anda dapat mencoba ulang setelah HMI terhubung, atau klik <strong>Batalkan Paksa Lokal</strong> untuk melepaskan antrian di Ticketing.
                  </div>
                </div>
              )}
            </div>
            <div className="px-5 py-3 bg-slate-950/70 border-t border-slate-800 flex items-center justify-end gap-2 flex-wrap">
              <button
                type="button"
                disabled={isCancellingDispatch}
                onClick={() => setConfirmCancelDispatch(null)}
                className="px-3.5 py-2 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Kembali
              </button>
              {confirmCancelDispatch.offlineError && (
                <button
                  type="button"
                  disabled={isCancellingDispatch}
                  onClick={() => void handleExecuteCancelQueuedDispatch(true)}
                  className="px-3.5 py-2 rounded-md bg-amber-700 hover:bg-amber-600 text-white text-xs font-black uppercase tracking-wide cursor-pointer disabled:opacity-50"
                >
                  Batalkan Paksa Lokal
                </button>
              )}
              <button
                type="button"
                disabled={isCancellingDispatch}
                onClick={() => void handleExecuteCancelQueuedDispatch(false)}
                className="px-4 py-2 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-xs font-black uppercase tracking-wide cursor-pointer disabled:opacity-50"
              >
                {isCancellingDispatch ? 'Membatalkan...' : 'Ya, Batalkan Antrian'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL PENGATURAN JUMLAH BP & ALAMAT IP LAN HMI
      ===================================================================== */}
      {isBpConfigOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#0d1629] border border-cyan-500/40 rounded-xl shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Network className="w-4 h-4 text-cyan-400" />
                <h3 className="text-sm font-black uppercase tracking-wide text-white">
                  Pengaturan Jumlah BP & Alamat LAN HMI
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsBpConfigOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="flex items-center justify-between bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2.5">
                <div>
                  <div className="font-bold text-slate-200">Jumlah Batching Plant (BP)</div>
                  <div className="text-[11px] text-slate-400">
                    Menentukan pilihan pada kolom Batch Tujuan (BP 1, BP 2, BP 3...)
                  </div>
                </div>
                <select
                  value={draftPlantCount}
                  onChange={(e) => handleDraftPlantCountChange(parseInt(e.target.value, 10))}
                  className="bg-slate-900 border border-cyan-500/50 rounded px-3 py-1.5 font-mono font-black text-cyan-300 outline-none"
                >
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {n} BP
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                {draftEndpoints.map((bp, idx) => (
                  <div
                    key={bp.id}
                    className="grid grid-cols-[75px_1fr_80px] items-center gap-2 bg-slate-950/80 border border-slate-800 rounded-md px-3 py-2"
                  >
                    <span className="font-mono font-black text-cyan-300">{bp.label}</span>
                    <input
                      type="text"
                      value={bp.host}
                      placeholder="192.168.1.11"
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraftEndpoints((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, host: val } : item))
                        );
                      }}
                      className="bg-slate-900 border border-slate-700 focus:border-cyan-400 rounded px-2.5 py-1 font-mono text-white outline-none"
                    />
                    <input
                      type="number"
                      value={bp.port}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10) || 3001;
                        setDraftEndpoints((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, port: val } : item))
                        );
                      }}
                      className="bg-slate-900 border border-slate-700 focus:border-cyan-400 rounded px-2 py-1 font-mono text-white text-center outline-none"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-950/80 border-t border-slate-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsBpConfigOpen(false)}
                className="px-4 py-2 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveBpConfig}
                className="px-4 py-2 rounded-md bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-black uppercase tracking-wide cursor-pointer"
              >
                Simpan Pengaturan BP
              </button>
            </div>
          </div>
        </div>
      )}

      {/* POPUP OTOMATIS CETAK SURAT JALAN / DELIVERY TIKET SAAT MIXING HMI SELESAI */}
      {!isKepalaQc && !isDeliveryModalDismissed && pendingDeliveryTicketQueue.length > 0 && (
        <DeliveryTicketPrintModal
          queue={pendingDeliveryTicketQueue}
          layout={blangkoLayout}
          currentAdminName={currentUser.fullName}
          onMarkPrinted={handleMarkDeliveryTicketPrinted}
          onSkipTicket={handleSkipDeliveryTicket}
          onCloseAll={() => setIsDeliveryModalDismissed(true)}
          onOpenBlangkoCalibrator={() => {
            setIsDeliveryModalDismissed(true);
            setActiveTab('realisasi');
            setRealisasiSubTab('blangko_ticketing');
          }}
          onNotify={showToast}
          readOnly={isReadOnly}
        />
      )}
      {/* MODAL SINKRONISASI CLOUD FIRESTORE + WI-FI LAN ANDROID QC (HEADER SHORTCUT) */}
      <QcAndroidSyncModal
        isOpen={isHeaderQcSyncModalOpen}
        selectedDate={todayCalendarDate}
        companyName={realisasiHeaderConfig.companyName}
        siteName={realisasiHeaderConfig.siteName}
        syncStatus={qcSyncStatus}
        isSyncing={isSyncingQcAndroid}
        onClose={() => setIsHeaderQcSyncModalOpen(false)}
        onStatusUpdated={(next) => {
          lastPublishedQcLocationsSigRef.current = '';
          setQcSyncStatus(next);
        }}
        onManualSyncNow={() => void handleManualSyncQcAndroid()}
        onNotify={showToast}
      />

      {isDataVaultModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setIsDataVaultModalOpen(false)}
        >
          <div
            className="w-full max-w-5xl max-h-[90vh] bg-[#070b13] border border-emerald-500/40 rounded-xl shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-[#0b1222] border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
                <div>
                  <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-white">
                    Brankas Data Terpadu — FRP Admin Ticketing
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Database aman dari penghapusan %APPDATA% via auto-mirror Drive D: &amp; backup penuh Cloud Firestore
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsDataVaultModalOpen(false)}
                className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 cursor-pointer"
                title="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              <DataVaultBackupPanel
                appType="TICKETING"
                branchName={qcSyncStatus.branchName || realisasiHeaderConfig.siteName}
                plantCode="TICKETING"
                compact
                onNotify={(type, text) => showToast(type === 'info' ? 'success' : type, text)}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const TicketingAdminApp: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<TicketingUser | null>(null);
  const [companyProfile, setCompanyProfile] = useState<RealisasiSheetHeaderConfig>(() =>
    loadRealisasiHeaderConfig()
  );

  // Jika aplikasi sedang berada di Halaman Login, Halaman Admin, Kepala Produksi, atau Kepala QC,
  // balas pesan Telegram secara informatif agar pengirim tahu status komputer Ticketing.
  useEffect(() => {
    if (currentUser && currentUser.role === 'admin_ticketing') return;
    const unsub = subscribeTicketingTelegramCommands((cmd) => {
      const parsed = parseTicketingTelegramCommand(cmd.text);
      if (parsed.type === 'HELP') {
        void sendTicketingTelegramMessage(cmd.chatId, buildTicketingTelegramHelpText());
        return;
      }
      const screenLabel =
        currentUser?.role === 'admin'
          ? 'Halaman Admin'
          : currentUser?.role === 'kepala_produksi'
          ? 'Halaman Kepala Produksi (Mode Baca / Read-Only)'
          : currentUser?.role === 'kepala_qc'
          ? 'Halaman Kepala QC'
          : currentUser?.role === 'logistik_material_bbm'
          ? 'Halaman Logistik Material & BBM'
          : 'Halaman Login';
      void sendTicketingTelegramMessage(
        cmd.chatId,
        `ℹ️ Aplikasi FRP Admin Ticketing saat ini sedang berada di ${screenLabel}.\n` +
          `Silakan login menggunakan akun Admin Ticketing di komputer Ticketing agar perintah jalur & produksi dapat diproses.`
      );
    });
    return () => {
      unsub();
    };
  }, [currentUser]);

  const handleSaveCompanyProfile = (next: RealisasiSheetHeaderConfig) => {
    setCompanyProfile(next);
    saveRealisasiHeaderConfig(next);
  };

  if (!currentUser) {
    return (
      <TicketingLoginPage
        companyProfile={companyProfile}
        onLoginSuccess={setCurrentUser}
      />
    );
  }

  if (currentUser.role === 'admin') {
    return (
      <TicketingAdminUsersPage
        currentUser={currentUser}
        companyProfile={companyProfile}
        onSaveCompanyProfile={handleSaveCompanyProfile}
        onLogout={() => setCurrentUser(null)}
      />
    );
  }

  if (currentUser.role === 'logistik_material_bbm') {
    return (
      <LogistikMaterialWorkspace
        currentUser={currentUser}
        companyProfile={companyProfile}
        onLogout={() => setCurrentUser(null)}
      />
    );
  }

  return (
    <TicketingWorkspace
      currentUser={currentUser}
      headerConfig={companyProfile}
      onHeaderConfigChange={handleSaveCompanyProfile}
      onLogout={() => setCurrentUser(null)}
    />
  );
};
