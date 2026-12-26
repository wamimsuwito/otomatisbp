import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  History,
  ListChecks,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  BpEndpointConfig,
  BukaJalurRow,
  JadwalGroup,
  JadwalHariIniRow,
  MediaCorType,
  ProductionCloseSession,
  RealisasiSheetHeaderConfig,
  formatDateIdShort,
  formatNumberId,
  getTodayOperationalDate,
  normalizeHmiMutuBeton,
  shiftIsoDate,
} from '../../lib/ticketingStore';
import {
  DeliveryTicketData,
  formatCustomerWithProyek,
} from '../../lib/deliveryTicketStore';
import {
  HmiCompletedLoadEvent,
  fetchCompletedLoadsFromPlants,
} from '../../lib/hmiLanSync';
import {
  BhpAutoRecord,
  BhpDailySheetOverride,
  BhpRowEditableFields,
  createEmptyBhpDailySheet,
  createEmptyBhpManualRow,
  formatClockHHmmFromIso,
  formatIsoDateLongId,
} from '../../lib/bhpStore';

interface BhpPanelProps {
  selectedDate: string;
  onSelectDate: (isoDate: string) => void;
  activeOperationalDate?: string;
  closedSessionByDate?: Record<string, ProductionCloseSession>;
  allBhpDates?: string[];
  todayAutoRecordCount?: number;
  plantEndpoints: BpEndpointConfig[];
  headerConfig: RealisasiSheetHeaderConfig;
  deliveryTicketHistory: DeliveryTicketData[];
  pendingDeliveryTicketQueue: DeliveryTicketData[];
  bukaJalurRows: BukaJalurRow[];
  jadwalRows: JadwalHariIniRow[];
  jadwalGroups: JadwalGroup[];
  dailySheet: BhpDailySheetOverride | undefined;
  onUpdateDailySheet: (date: string, next: BhpDailySheetOverride) => void;
  onSave: () => void;
  hasUnsavedChanges: boolean;
  lastSavedAt: string | null;
  onReprintDeliveryTicket?: (ticket: DeliveryTicketData) => void;
  onNotify: (type: 'success' | 'warning' | 'error', text: string) => void;
  readOnly?: boolean;
}

interface ComputedBhpRow {
  rowKey: string;
  isManual: boolean;
  isEdited: boolean;
  sourceLabel: string;
  createdAtMs: number;
  urut: number;
  ritasi: number;
  ritaseOverride: string;
  namaProyek: string;
  lokasi: string;
  mutuBeton: string;
  mediaCor: MediaCorType | '';
  slump: string;
  volumeStr: string;
  volumeNum: number;
  remarksM3: number;
  totalM3: number;
  noPolisi: string;
  sopir: string;
  jamKirim: string;
  batchId: string;
  bpLabel: string;
  operatorName: string;
  productionMode: string;
  ticketStatus: 'PRINTED' | 'PENDING' | 'HMI_ONLY' | 'MANUAL';
  linkedTicket?: DeliveryTicketData;
  note: string;
}

const MIN_VISIBLE_EXCEL_ROWS = 15;

const normKey = (v: string | undefined): string =>
  String(v || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

const parseVolNum = (raw: string | number | undefined): number => {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (!raw) return 0;
  const n = parseFloat(String(raw).trim().replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

const round2 = (n: number): number => Math.round(n * 100) / 100;

const escapeHtml = (s: string): string =>
  String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const formatVolCell = (n: number): string => {
  if (!Number.isFinite(n) || n <= 0) return '';
  return formatNumberId(round2(n));
};

export const BhpPanel: React.FC<BhpPanelProps> = ({
  selectedDate,
  onSelectDate,
  activeOperationalDate,
  closedSessionByDate = {},
  allBhpDates = [],
  todayAutoRecordCount = 0,
  plantEndpoints,
  headerConfig,
  deliveryTicketHistory,
  pendingDeliveryTicketQueue,
  bukaJalurRows,
  jadwalRows,
  jadwalGroups,
  dailySheet,
  onUpdateDailySheet,
  onSave,
  hasUnsavedChanges,
  lastSavedAt,
  onReprintDeliveryTicket,
  onNotify,
  readOnly = false,
}) => {
  const [hmiTodayLoads, setHmiTodayLoads] = useState<HmiCompletedLoadEvent[]>([]);
  const [isLoadingHmi, setIsLoadingHmi] = useState(false);
  const [viewMode, setViewMode] = useState<'excel' | 'detail'>('excel');
  const [detailSearch, setDetailSearch] = useState('');
  const [selectedDetailRowKey, setSelectedDetailRowKey] = useState<string | null>(null);

  const todayDate = getTodayOperationalDate();
  const effectiveActiveDate = activeOperationalDate || todayDate;
  const closedSessionForDate = closedSessionByDate[selectedDate];
  const isArchivedClosedDay = Boolean(closedSessionForDate || dailySheet?.archivedSessionId);

  const archivedDates = useMemo(() => {
    const set = new Set<string>(allBhpDates);
    for (const t of deliveryTicketHistory) {
      if (t.operationalDate) set.add(t.operationalDate);
    }
    for (const t of pendingDeliveryTicketQueue) {
      if (t.operationalDate) set.add(t.operationalDate);
    }
    for (const d of Object.keys(closedSessionByDate)) {
      set.add(d);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [allBhpDates, deliveryTicketHistory, pendingDeliveryTicketQueue, closedSessionByDate]);

  const effectiveSheet: BhpDailySheetOverride = useMemo(
    () => dailySheet || createEmptyBhpDailySheet(selectedDate),
    [dailySheet, selectedDate]
  );

  // Tarik daftar batch selesai langsung dari seluruh PC HMI untuk tanggal terpilih
  // sehingga data yang selesai sebelum Ticketing dibuka (atau surat jalan dilewati) tetap tercatat di BHP
  const fetchHmiLoadsForDate = async (silent = true) => {
    const activeEps = plantEndpoints.filter((e) => e.enabled && e.host.trim());
    if (activeEps.length === 0) {
      setHmiTodayLoads([]);
      return;
    }
    setIsLoadingHmi(true);
    try {
      const { todayLoads, onlineBpIds } = await fetchCompletedLoadsFromPlants(
        activeEps,
        {},
        selectedDate,
        2200
      );
      setHmiTodayLoads(todayLoads);
      if (!silent) {
        if (onlineBpIds.length === 0) {
          onNotify(
            'warning',
            'Belum ada PC HMI yang merespons di LAN. Menampilkan data dari catatan BHP & arsip Delivery Tiket.'
          );
        } else {
          onNotify(
            'success',
            `Sinkron BHP selesai dari ${onlineBpIds.length} PC HMI (${todayLoads.length} ritasi ditemukan pada ${formatIsoDateLongId(
              selectedDate
            )}).`
          );
        }
      }
    } finally {
      setIsLoadingHmi(false);
    }
  };

  useEffect(() => {
    void fetchHmiLoadsForDate(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    selectedDate,
    plantEndpoints,
    deliveryTicketHistory.length,
    pendingDeliveryTicketQueue.length,
    dailySheet?.autoRecords?.length,
  ]);

  // Auto-refresh ringan tiap 4 detik saat halaman BHP terbuka pada hari aktif (agar loading baru langsung tampil live)
  useEffect(() => {
    if (isArchivedClosedDay) return;
    const timer = window.setInterval(() => {
      void fetchHmiLoadsForDate(true);
    }, 4000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate, isArchivedClosedDay, plantEndpoints]);

  // Gabungkan data otomatis (catatan permanen BHP autoRecords + Delivery Tiket + fallback HMI todayLoads) + baris manual + edit inline admin
  const computedRows = useMemo<ComputedBhpRow[]>(() => {
    const hiddenSet = new Set(effectiveSheet.hiddenSourceKeys || []);
    const editsMap = effectiveSheet.editsBySourceKey || {};

    interface RawEntry {
      rowKey: string;
      isManual: boolean;
      sourceLabel: string;
      createdAtMs: number;
      namaProyek: string;
      lokasi: string;
      mutuBeton: string;
      mediaCor: MediaCorType | '';
      slump: string;
      volumeStr: string;
      noPolisi: string;
      sopir: string;
      jamKirim: string;
      ritaseOverride: string;
      batchId: string;
      bpLabel: string;
      operatorName: string;
      productionMode: string;
      ticketStatus: 'PRINTED' | 'PENDING' | 'HMI_ONLY' | 'MANUAL';
      linkedTicket?: DeliveryTicketData;
      note: string;
    }

    const entries: RawEntry[] = [];
    const seenBatchKeys = new Set<string>();
    const autoRecordByKey = new Map<string, BhpAutoRecord>();
    for (const ar of effectiveSheet.autoRecords || []) {
      if (ar && ar.sourceKey) autoRecordByKey.set(ar.sourceKey, ar);
    }
    const hmiLoadByKey = new Map<string, HmiCompletedLoadEvent>();
    for (const ev of hmiTodayLoads) {
      if (ev && ev.id) hmiLoadByKey.set(`${ev.bpId}::${ev.id}`, ev);
    }

    // 1. Prioritas utama: Delivery Tiket (sudah memuat koreksi No Polisi, Supir, Media Cor, Proyek-Customer saat cetak)
    const ticketByKey = new Map<string, DeliveryTicketData>();

    // Masukkan antrean PENDING dulu, lalu timpa dengan PRINTED bila sudah dicetak agar hasil edit cetak menang
    for (const t of pendingDeliveryTicketQueue) {
      if (t.operationalDate !== selectedDate || t.status === 'SKIPPED') continue;
      const k = t.sourceBatchId || t.id;
      ticketByKey.set(k, t);
    }
    for (const t of deliveryTicketHistory) {
      if (t.operationalDate !== selectedDate || t.status === 'SKIPPED') continue;
      const k = t.sourceBatchId || t.id;
      const prev = ticketByKey.get(k);
      if (!prev || t.status === 'PRINTED') {
        ticketByKey.set(k, t);
      }
    }

    for (const t of ticketByKey.values()) {
      const sourceKey = t.sourceBatchId || t.id;
      seenBatchKeys.add(sourceKey);
      if (hiddenSet.has(sourceKey)) continue;

      const matchedAuto = autoRecordByKey.get(sourceKey);
      const matchedHmi = hmiLoadByKey.get(sourceKey);
      const rawBatchId =
        matchedAuto?.batchId ||
        matchedHmi?.id ||
        (t.sourceBatchId && t.sourceBatchId.includes('::')
          ? t.sourceBatchId.split('::').slice(1).join('::')
          : t.id);

      const createdMs =
        matchedAuto?.createdAtMs ||
        matchedHmi?.completedAtMs ||
        new Date(t.createdAt || t.printedAt || 0).getTime() ||
        0;
      const namaProyekFormatted = formatCustomerWithProyek(t.proyek, t.pelanggan);
      entries.push({
        rowKey: sourceKey,
        isManual: false,
        sourceLabel:
          t.status === 'PRINTED'
            ? `Tiket Dicetak (${t.bpLabel || t.bpId})`
            : `Selesai Loading (${t.bpLabel || t.bpId})`,
        createdAtMs: createdMs,
        namaProyek: namaProyekFormatted,
        lokasi: t.alamatProyek || '',
        mutuBeton: normalizeHmiMutuBeton(t.klasMutu) || t.klasMutu || '',
        mediaCor: t.mediaCor || 'M',
        slump: String(t.slump || '').replace(/\s*cm$/i, '').trim(),
        volumeStr: String(t.volume || ''),
        noPolisi: t.noPolisi || matchedAuto?.noPolisi || matchedHmi?.noKendaraan || '',
        sopir: t.supir || matchedAuto?.sopir || matchedHmi?.sopir || '',
        jamKirim: t.jamKirim || formatClockHHmmFromIso(t.printedAt || t.createdAt),
        ritaseOverride: '',
        batchId: rawBatchId,
        bpLabel: t.bpLabel || t.bpId || matchedAuto?.bpLabel || '-',
        operatorName: matchedAuto?.operatorName || matchedHmi?.operatorName || '-',
        productionMode: matchedAuto?.productionMode || matchedHmi?.productionMode || 'AUTO',
        ticketStatus: t.status === 'PRINTED' ? 'PRINTED' : 'PENDING',
        linkedTicket: t,
        note: t.note || matchedAuto?.note || '',
      });
    }

    // 2. Catatan permanen otomatis BHP (langsung ditulis begitu loading selesai, aman meski surat jalan dilewati atau app direload)
    for (const ar of effectiveSheet.autoRecords || []) {
      if (!ar || !ar.sourceKey) continue;
      if (ar.operationalDate && ar.operationalDate !== selectedDate) continue;
      if (seenBatchKeys.has(ar.sourceKey) || hiddenSet.has(ar.sourceKey)) continue;
      seenBatchKeys.add(ar.sourceKey);

      entries.push({
        rowKey: ar.sourceKey,
        isManual: false,
        sourceLabel:
          ar.ticketStatus === 'PRINTED'
            ? `Tiket (${ar.bpLabel || ar.bpId})`
            : `Otomatis HMI (${ar.bpLabel || ar.bpId})`,
        createdAtMs: ar.createdAtMs || new Date(ar.timestamp || 0).getTime() || 0,
        namaProyek: ar.namaProyek || formatCustomerWithProyek(ar.proyek, ar.pelanggan),
        lokasi: ar.lokasi || '',
        mutuBeton: normalizeHmiMutuBeton(ar.mutuBeton) || ar.mutuBeton || '',
        mediaCor: ar.mediaCor || 'M',
        slump: String(ar.slump || '').replace(/\s*cm$/i, '').trim(),
        volumeStr: ar.volume || '',
        noPolisi: ar.noPolisi || '',
        sopir: ar.sopir || '',
        jamKirim: ar.jamKirim || formatClockHHmmFromIso(ar.timestamp),
        ritaseOverride: '',
        batchId: ar.batchId || ar.sourceKey,
        bpLabel: ar.bpLabel || ar.bpId || '-',
        operatorName: ar.operatorName || '-',
        productionMode: ar.productionMode || 'AUTO',
        ticketStatus: ar.ticketStatus || 'HMI_ONLY',
        note: ar.note || '',
      });
    }

    // 3. Fallback langsung dari arsip batch HMI hari tersebut (untuk batch yang belum sempat tersimpan di autoRecords/Tiket)
    for (const ev of hmiTodayLoads) {
      const batchKey = `${ev.bpId}::${ev.id}`;
      if (seenBatchKeys.has(batchKey)) continue;
      if (ev.operationalDate && ev.operationalDate !== selectedDate) continue;
      if (hiddenSet.has(batchKey)) continue;
      seenBatchKeys.add(batchKey);

      const evPel = normKey(ev.pelanggan);
      const evLok = normKey(ev.lokasi);
      const hasExplicitJalurId = Boolean(ev.ticketingJalurId);
      const hasExplicitPelAndLok = Boolean(evPel && evLok);

      const matchedBuka =
        (hasExplicitJalurId
          ? bukaJalurRows.find((r) => r.id === ev.ticketingJalurId)
          : undefined) ||
        (hasExplicitPelAndLok
          ? bukaJalurRows.find(
              (r) =>
                r.operationalDate === selectedDate &&
                normKey(r.namaKontraktor) === evPel &&
                normKey(r.lokasiProyek) === evLok
            ) ||
            bukaJalurRows.find(
              (r) => normKey(r.namaKontraktor) === evPel && normKey(r.lokasiProyek) === evLok
            )
          : undefined);

      const matchedJadwal =
        (matchedBuka?.sourceJadwalId
          ? jadwalRows.find((j) => j.id === matchedBuka.sourceJadwalId)
          : undefined) ||
        (hasExplicitPelAndLok
          ? jadwalRows.find(
              (j) =>
                j.scheduleDate === selectedDate &&
                normKey(j.pelanggan) === evPel &&
                normKey(j.lokasi) === evLok
            )
          : undefined);

      const matchedGroup = matchedJadwal
        ? jadwalGroups.find((g) => g.id === matchedJadwal.groupId)
        : matchedBuka?.sourceGroupId
        ? jadwalGroups.find((g) => g.id === matchedBuka.sourceGroupId)
        : undefined;

      const proyekPrefix =
        hasExplicitJalurId || hasExplicitPelAndLok
          ? (ev.ticketingNamaJalur || matchedBuka?.namaJalur || matchedGroup?.name || '').trim()
          : (ev.ticketingNamaJalur || '').trim();
      const finalPel = hasExplicitJalurId
        ? (ev.pelanggan || matchedBuka?.namaKontraktor || '').trim()
        : ev.pelanggan.trim();
      const finalLok = hasExplicitJalurId
        ? (ev.lokasi || matchedBuka?.lokasiProyek || '').trim()
        : ev.lokasi.trim();

      entries.push({
        rowKey: batchKey,
        isManual: false,
        sourceLabel: `HMI ${ev.bpLabel || ev.bpId}`,
        createdAtMs: ev.completedAtMs || new Date(ev.timestamp || 0).getTime() || 0,
        namaProyek: formatCustomerWithProyek(proyekPrefix, finalPel),
        lokasi: finalLok,
        mutuBeton: normalizeHmiMutuBeton(ev.mutuBeton) || ev.mutuBeton || '',
        mediaCor: matchedJadwal?.mediaCor === 'CP' ? 'CP' : 'M',
        slump: String(ev.slump || matchedBuka?.slump || matchedJadwal?.slump || '')
          .replace(/\s*cm$/i, '')
          .trim(),
        volumeStr: ev.volume > 0 ? String(round2(ev.volume)) : '',
        noPolisi: ev.noKendaraan || '',
        sopir: ev.sopir || '',
        jamKirim: formatClockHHmmFromIso(ev.timestamp),
        ritaseOverride: '',
        batchId: ev.id,
        bpLabel: ev.bpLabel || ev.bpId || '-',
        operatorName: ev.operatorName || 'Operator',
        productionMode: ev.productionMode || 'AUTO',
        ticketStatus: 'HMI_ONLY',
        note: '',
      });
    }

    // 4. Baris tambahan manual admin
    for (const m of effectiveSheet.manualRows || []) {
      entries.push({
        rowKey: m.id,
        isManual: true,
        sourceLabel: 'Input Manual',
        createdAtMs: m.createdAtMs || 0,
        namaProyek: m.namaProyek || '',
        lokasi: m.lokasi || '',
        mutuBeton: m.mutuBeton || '',
        mediaCor: m.mediaCor || '',
        slump: m.slump || '',
        volumeStr: m.volume || '',
        noPolisi: m.noPolisi || '',
        sopir: m.sopir || '',
        jamKirim: m.jamKirim || '',
        ritaseOverride: m.ritaseOverride || '',
        batchId: m.id,
        bpLabel: 'Manual',
        operatorName: '-',
        productionMode: 'MANUAL',
        ticketStatus: 'MANUAL',
        note: '',
      });
    }

    // Urutkan kronologis (tertua -> terbaru) agar Nomor Urut & Ritasi mengalir dari atas ke bawah seperti buku harian
    entries.sort((a, b) => {
      if (a.createdAtMs !== b.createdAtMs) return a.createdAtMs - b.createdAtMs;
      return a.jamKirim.localeCompare(b.jamKirim);
    });

    // Terapkan edit inline & hitung otomatis URUT, RITASI, REMARKS (M³), dan TOTAL (M³)
    const ritaseCountByLoc = new Map<string, number>();
    const cumVolByLoc = new Map<string, number>();
    let runningGrandTotal = 0;

    return entries.map((entry, idx) => {
      const edit = entry.isManual ? undefined : editsMap[entry.rowKey];
      const namaProyek = edit?.namaProyek !== undefined ? edit.namaProyek : entry.namaProyek;
      const lokasi = edit?.lokasi !== undefined ? edit.lokasi : entry.lokasi;
      const mutuBeton = edit?.mutuBeton !== undefined ? edit.mutuBeton : entry.mutuBeton;
      const mediaCor = edit?.mediaCor !== undefined ? edit.mediaCor : entry.mediaCor;
      const slump = edit?.slump !== undefined ? edit.slump : entry.slump;
      const volumeStr = edit?.volume !== undefined ? edit.volume : entry.volumeStr;
      const noPolisi = edit?.noPolisi !== undefined ? edit.noPolisi : entry.noPolisi;
      const sopir = edit?.sopir !== undefined ? edit.sopir : entry.sopir;
      const jamKirim = edit?.jamKirim !== undefined ? edit.jamKirim : entry.jamKirim;
      const ritaseOverride =
        edit?.ritaseOverride !== undefined ? edit.ritaseOverride : entry.ritaseOverride;

      const volNum = round2(Math.max(0, parseVolNum(volumeStr)));
      runningGrandTotal = round2(runningGrandTotal + volNum);

      const locKey = `${normKey(namaProyek)}||${normKey(lokasi)}`;
      let autoRitasi = 1;
      let remarksM3 = volNum;

      if (locKey !== '||') {
        autoRitasi = (ritaseCountByLoc.get(locKey) || 0) + 1;
        ritaseCountByLoc.set(locKey, autoRitasi);
        const nextCum = round2((cumVolByLoc.get(locKey) || 0) + volNum);
        cumVolByLoc.set(locKey, nextCum);
        remarksM3 = nextCum;
      }

      const parsedRitOverride = parseInt(String(ritaseOverride || '').trim(), 10);
      const finalRitasi =
        Number.isFinite(parsedRitOverride) && parsedRitOverride > 0
          ? parsedRitOverride
          : autoRitasi;

      return {
        rowKey: entry.rowKey,
        isManual: entry.isManual,
        isEdited: Boolean(edit && Object.keys(edit).length > 0),
        sourceLabel: entry.sourceLabel,
        createdAtMs: entry.createdAtMs,
        urut: idx + 1,
        ritasi: finalRitasi,
        ritaseOverride: ritaseOverride || '',
        namaProyek,
        lokasi,
        mutuBeton,
        mediaCor,
        slump,
        volumeStr,
        volumeNum: volNum,
        remarksM3,
        totalM3: runningGrandTotal,
        noPolisi,
        sopir,
        jamKirim,
        batchId: entry.batchId,
        bpLabel: entry.bpLabel,
        operatorName: entry.operatorName,
        productionMode: entry.productionMode,
        ticketStatus: entry.ticketStatus,
        linkedTicket: entry.linkedTicket,
        note: entry.note,
      };
    });
  }, [
    effectiveSheet,
    deliveryTicketHistory,
    pendingDeliveryTicketQueue,
    hmiTodayLoads,
    selectedDate,
    bukaJalurRows,
    jadwalRows,
    jadwalGroups,
  ]);

  const filteredDetailRows = useMemo(() => {
    const q = detailSearch.trim().toLowerCase();
    if (!q) return computedRows;
    return computedRows.filter(
      (r) =>
        r.namaProyek.toLowerCase().includes(q) ||
        r.lokasi.toLowerCase().includes(q) ||
        r.mutuBeton.toLowerCase().includes(q) ||
        r.noPolisi.toLowerCase().includes(q) ||
        r.sopir.toLowerCase().includes(q) ||
        r.bpLabel.toLowerCase().includes(q) ||
        r.batchId.toLowerCase().includes(q) ||
        r.operatorName.toLowerCase().includes(q)
    );
  }, [computedRows, detailSearch]);

  const selectedDetailIndex = useMemo(() => {
    if (!selectedDetailRowKey) return -1;
    return computedRows.findIndex((r) => r.rowKey === selectedDetailRowKey);
  }, [computedRows, selectedDetailRowKey]);

  const selectedDetailRow =
    selectedDetailIndex >= 0 ? computedRows[selectedDetailIndex] : null;

  // Ringkasan bawah kiri ("keterangan;") & kanan ("total pengecoran;") — persis seperti format Excel
  const { keteranganSummaries, totalPengecoranByMutu, grandTotalVolume } = useMemo(() => {
    const ketMap = new Map<
      string,
      { namaProyek: string; lokasi: string; mutuBeton: string; totalVol: number }
    >();
    const mutuMap = new Map<string, number>();
    let grand = 0;

    for (const r of computedRows) {
      if (r.volumeNum <= 0 && !r.namaProyek.trim() && !r.lokasi.trim() && !r.mutuBeton.trim()) {
        continue;
      }
      grand = round2(grand + r.volumeNum);

      const cleanMutu = normalizeHmiMutuBeton(r.mutuBeton) || r.mutuBeton.trim().toUpperCase() || '-';
      const ketKey = `${normKey(r.namaProyek)}||${normKey(r.lokasi)}||${cleanMutu}`;
      const existingKet = ketMap.get(ketKey);
      if (existingKet) {
        existingKet.totalVol = round2(existingKet.totalVol + r.volumeNum);
      } else {
        ketMap.set(ketKey, {
          namaProyek: r.namaProyek.trim(),
          lokasi: r.lokasi.trim(),
          mutuBeton: cleanMutu,
          totalVol: r.volumeNum,
        });
      }

      if (cleanMutu && cleanMutu !== '-') {
        mutuMap.set(cleanMutu, round2((mutuMap.get(cleanMutu) || 0) + r.volumeNum));
      } else if (r.volumeNum > 0) {
        mutuMap.set('LAINNYA', round2((mutuMap.get('LAINNYA') || 0) + r.volumeNum));
      }
    }

    const keteranganList = Array.from(ketMap.values());
    const mutuList = Array.from(mutuMap.entries()).map(([mutu, vol]) => ({
      mutu,
      vol,
    }));

    return {
      keteranganSummaries: keteranganList,
      totalPengecoranByMutu: mutuList,
      grandTotalVolume: grand,
    };
  }, [computedRows]);

  const updateRowCell = (
    row: ComputedBhpRow,
    field: keyof BhpRowEditableFields,
    value: string
  ) => {
    if (row.isManual) {
      const nextManual = (effectiveSheet.manualRows || []).map((m) =>
        m.id === row.rowKey
          ? {
              ...m,
              [field]: value,
            }
          : m
      );
      onUpdateDailySheet(selectedDate, {
        ...effectiveSheet,
        manualRows: nextManual,
        updatedAt: new Date().toISOString(),
      });
    } else {
      const prevEdit = effectiveSheet.editsBySourceKey?.[row.rowKey] || {};
      onUpdateDailySheet(selectedDate, {
        ...effectiveSheet,
        editsBySourceKey: {
          ...(effectiveSheet.editsBySourceKey || {}),
          [row.rowKey]: {
            ...prevEdit,
            [field]: value,
          },
        },
        updatedAt: new Date().toISOString(),
      });
    }
  };

  const handleAddManualRow = () => {
    const newRow = createEmptyBhpManualRow();
    onUpdateDailySheet(selectedDate, {
      ...effectiveSheet,
      manualRows: [...(effectiveSheet.manualRows || []), newRow],
      updatedAt: new Date().toISOString(),
    });
  };

  const handleDeleteOrResetRow = (row: ComputedBhpRow) => {
    if (row.isManual) {
      onUpdateDailySheet(selectedDate, {
        ...effectiveSheet,
        manualRows: (effectiveSheet.manualRows || []).filter((m) => m.id !== row.rowKey),
        updatedAt: new Date().toISOString(),
      });
    } else if (row.isEdited) {
      const nextEdits = { ...(effectiveSheet.editsBySourceKey || {}) };
      delete nextEdits[row.rowKey];
      onUpdateDailySheet(selectedDate, {
        ...effectiveSheet,
        editsBySourceKey: nextEdits,
        updatedAt: new Date().toISOString(),
      });
      onNotify('success', `Baris Urut #${row.urut} dikembalikan ke data asli HMI/Tiket.`);
    }
  };

  const formatKeteranganLine = (item: {
    namaProyek: string;
    lokasi: string;
    mutuBeton: string;
    totalVol: number;
  }): string => {
    const leftParts = [item.namaProyek, item.lokasi].filter(Boolean).join(' - ') || '(Tanpa Lokasi)';
    const mutuPart = item.mutuBeton && item.mutuBeton !== '-' ? ` ${item.mutuBeton}` : '';
    return `${leftParts}${mutuPart} : ${formatNumberId(item.totalVol)} m3`;
  };

  // Generator HTML identik Excel & Cetak A4 Landscape
  const buildPrintableHtml = (forExcel: boolean): string => {
    const companyName = headerConfig.companyName || 'PT FARIKA RIAU PERKASA';
    const siteName = headerConfig.siteName || 'Site batching plant Baung - OKI';
    const tanggalText = formatIsoDateLongId(selectedDate);
    const padCount = Math.max(0, MIN_VISIBLE_EXCEL_ROWS - computedRows.length);

    const dataRowsHtml = computedRows
      .map(
        (r) => `
      <tr>
        <td style="text-align:center;">${r.urut}</td>
        <td style="text-align:center;">${r.ritasi}</td>
        <td>${escapeHtml(r.namaProyek)}</td>
        <td>${escapeHtml(r.lokasi)}</td>
        <td style="text-align:center;font-weight:bold;">${escapeHtml(r.mutuBeton)}</td>
        <td style="text-align:center;">${escapeHtml(r.mediaCor)}</td>
        <td style="text-align:center;">${escapeHtml(r.slump)}</td>
        <td style="text-align:right;">${escapeHtml(formatVolCell(r.volumeNum))}</td>
        <td style="text-align:right;">${escapeHtml(formatVolCell(r.remarksM3))}</td>
        <td style="text-align:right;font-weight:bold;">${escapeHtml(formatVolCell(r.totalM3))}</td>
        <td style="text-align:center;">${escapeHtml(r.noPolisi)}</td>
        <td>${escapeHtml(r.sopir)}</td>
        <td style="text-align:center;">${escapeHtml(r.jamKirim)}</td>
      </tr>`
      )
      .join('');

    const emptyRowsHtml = Array.from({ length: padCount })
      .map(
        () => `
      <tr>
        <td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td><td></td>
        <td></td><td></td><td></td><td></td><td></td><td></td>
      </tr>`
      )
      .join('');

    const maxSummaryLines = Math.max(
      keteranganSummaries.length,
      totalPengecoranByMutu.length + (grandTotalVolume > 0 ? 1 : 0),
      2
    );

    const summaryRowsHtml = Array.from({ length: maxSummaryLines })
      .map((_, i) => {
        const leftItem = keteranganSummaries[i];
        const leftText = leftItem ? `${i + 1}. ${formatKeteranganLine(leftItem)}` : '';
        let rightText = '';
        let rightStyle = '';
        if (i < totalPengecoranByMutu.length) {
          const m = totalPengecoranByMutu[i];
          rightText = `${m.mutu} : ${formatNumberId(m.vol)} m3`;
        } else if (i === totalPengecoranByMutu.length && grandTotalVolume > 0) {
          rightText = `Total : ${formatNumberId(grandTotalVolume)} m3`;
          rightStyle = 'font-weight:bold;';
        }
        return `
          <tr>
            <td colspan="7" style="border:none;padding:2px 4px;font-size:11px;">${escapeHtml(leftText)}</td>
            <td colspan="6" style="border:none;padding:2px 4px;font-size:11px;${rightStyle}">${escapeHtml(rightText)}</td>
          </tr>`;
      })
      .join('');

    return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
<head>
  <meta charset="utf-8" />
  <title>Buku Harian Produksi - ${escapeHtml(selectedDate)}</title>
  <style>
    @page { size: A4 landscape; margin: 10mm; }
    body { font-family: Calibri, Arial, sans-serif; color: #000; background: #fff; margin: ${
      forExcel ? '0' : '12px'
    }; }
    table.bhp-grid { width: 100%; border-collapse: collapse; table-layout: fixed; }
    table.bhp-grid th, table.bhp-grid td {
      border: 1px solid #000;
      padding: 4px 5px;
      font-size: 11px;
      vertical-align: middle;
      word-wrap: break-word;
    }
    table.bhp-grid th {
      font-weight: bold;
      text-align: center;
      background: #ffffff;
    }
    table.bhp-meta { width: 100%; border-collapse: collapse; margin-bottom: 6px; }
    table.bhp-meta td { border: none; padding: 1px 2px; }
    table.bhp-summary { width: 100%; border-collapse: collapse; margin-top: 12px; }
  </style>
</head>
<body>
  <table class="bhp-meta">
    <tr><td colspan="13" style="font-weight:bold;font-size:13px;">${escapeHtml(companyName)}</td></tr>
    <tr><td colspan="13" style="font-style:italic;font-size:12px;">${escapeHtml(siteName)}</td></tr>
    <tr><td colspan="13" style="height:8px;"></td></tr>
    <tr><td colspan="13" style="text-align:center;font-weight:bold;font-size:14px;">BUKU HARIAN PRODUKSI</td></tr>
    <tr><td colspan="13" style="height:6px;"></td></tr>
    <tr><td colspan="13" style="font-size:12px;">Tanggal : <strong>${escapeHtml(tanggalText)}</strong></td></tr>
  </table>

  <table class="bhp-grid">
    <thead>
      <tr>
        <th colspan="2" style="width:8%;">NOMOR</th>
        <th rowspan="2" style="width:17%;">NAMA PROYEK</th>
        <th rowspan="2" style="width:12%;">LOKASI</th>
        <th rowspan="2" style="width:7%;">MUTU<br/>BETON</th>
        <th rowspan="2" style="width:6%;">CP / M</th>
        <th rowspan="2" style="width:7%;">SLUMP<br/>(CM)</th>
        <th rowspan="2" style="width:6.5%;">VOL (M³)</th>
        <th rowspan="2" style="width:7.5%;">REMARKS<br/>(M³)</th>
        <th rowspan="2" style="width:7%;">TOTAL<br/>(M³)</th>
        <th rowspan="2" style="width:8.5%;">NO POLISI</th>
        <th rowspan="2" style="width:8%;">SOPIR</th>
        <th rowspan="2" style="width:5.5%;">JAM<br/>KIRIM</th>
      </tr>
      <tr>
        <th style="width:4%;">URUT</th>
        <th style="width:4%;">RITASI</th>
      </tr>
    </thead>
    <tbody>
      ${dataRowsHtml}
      ${emptyRowsHtml}
    </tbody>
  </table>

  <table class="bhp-summary">
    <tr>
      <td colspan="7" style="border:none;padding:3px 4px;font-size:11.5px;font-weight:bold;">keterangan;</td>
      <td colspan="6" style="border:none;padding:3px 4px;font-size:11.5px;font-weight:bold;">total pengecoran;</td>
    </tr>
    ${summaryRowsHtml}
  </table>
</body>
</html>`;
  };

  const handleExportExcel = () => {
    const html = buildPrintableHtml(true);
    const blob = new Blob(['\ufeff', html], {
      type: 'application/vnd.ms-excel;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BHP_Buku_Harian_Produksi_${selectedDate}.xls`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('success', `File Excel BHP (${selectedDate}) berhasil diunduh.`);
  };

  const handlePrintSheet = () => {
    const html = buildPrintableHtml(false);
    const printWin = window.open('', '_blank', 'width=1160,height=780');
    if (!printWin) {
      window.print();
      return;
    }
    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
    printWin.focus();
    window.setTimeout(() => {
      printWin.print();
    }, 250);
  };

  const emptyPadCount = Math.max(0, MIN_VISIBLE_EXCEL_ROWS - computedRows.length);
  const companyNameDisplay = headerConfig.companyName || 'PT FARIKA RIAU PERKASA';
  const siteNameDisplay = headerConfig.siteName || 'Site batching plant Baung - OKI';

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
      {/* TOOLBAR ATAS BHP */}
      <div className="bg-[#0b1222] border border-slate-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center">
              <BookOpen className="w-4 h-4 text-emerald-300" />
            </div>
            <div>
              <h2 className="text-sm font-black uppercase tracking-wider text-white leading-tight">
                BUKU HARIAN PRODUKSI (BHP)
              </h2>
              <p className="text-[11px] text-slate-400">
                Terisi otomatis dari hasil mixing HMI &amp; Delivery Tiket • Bisa diedit langsung seperti Excel
              </p>
            </div>
          </div>

          {/* NAVIGATOR TANGGAL */}
          <div className="flex items-center gap-1 bg-slate-950 border border-slate-700 rounded-lg px-1.5 py-1">
            <button
              type="button"
              onClick={() => onSelectDate(shiftIsoDate(selectedDate, -1))}
              className="p-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
              title="Hari sebelumnya"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="relative flex items-center gap-1.5 px-1">
              <Calendar className="w-3.5 h-3.5 text-cyan-400" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) onSelectDate(e.target.value);
                }}
                className="bg-transparent text-xs font-mono font-bold text-white outline-none cursor-pointer"
              />
            </div>
            <button
              type="button"
              onClick={() => onSelectDate(shiftIsoDate(selectedDate, 1))}
              className="p-1 rounded hover:bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
              title="Hari berikutnya"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onSelectDate(effectiveActiveDate)}
              className="ml-1 px-2 py-0.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-[10.5px] font-bold cursor-pointer"
            >
              {effectiveActiveDate !== todayDate ? 'Sesi Aktif' : 'Hari Ini'}
            </button>
          </div>

          {archivedDates.length > 0 && (
            <div className="inline-flex items-center gap-1.5 bg-slate-950 border border-slate-700/80 rounded-lg px-2 py-1">
              <History className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <select
                value={archivedDates.includes(selectedDate) ? selectedDate : ''}
                onChange={(e) => {
                  if (e.target.value) onSelectDate(e.target.value);
                }}
                className="bg-transparent text-[11px] font-mono text-slate-200 outline-none cursor-pointer"
                title="Buka arsip BHP tanggal lain"
              >
                <option value="" className="bg-slate-950 text-slate-400">
                  Arsip ({archivedDates.length} tgl)
                </option>
                {archivedDates.map((d) => (
                  <option key={d} value={d} className="bg-slate-950 text-slate-100">
                    {formatDateIdShort(d)}
                    {closedSessionByDate[d] ? ' [ARSIP DITUTUP]' : d === todayDate ? ' (Hari Ini)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* RINGKASAN CEPAT & SWITCH TAMPILAN EXCEL / DETAIL PENGIRIMAN */}
          <div className="flex items-center gap-2 text-[11px] font-mono flex-wrap">
            <div className="inline-flex items-center bg-slate-950 border border-slate-700 rounded-lg p-0.5 font-sans">
              <button
                type="button"
                onClick={() => setViewMode('excel')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  viewMode === 'excel'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Lembar Excel</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('detail')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  viewMode === 'detail'
                    ? 'bg-cyan-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <ListChecks className="w-3.5 h-3.5" />
                <span>Detail Pengiriman ({computedRows.length})</span>
              </button>
            </div>
            <span className="px-2.5 py-1 rounded bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 font-black">
              Total: {formatNumberId(grandTotalVolume)} m³
            </span>
          </div>
        </div>

        {/* TOMBOL AKSI */}
        <div className="flex items-center gap-2 flex-wrap">
          {!isArchivedClosedDay && (
            <button
              type="button"
              onClick={() => void fetchHmiLoadsForDate(false)}
              disabled={isLoadingHmi}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-cyan-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              title="Tarik ulang semua ritasi selesai dari PC HMI untuk tanggal ini"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingHmi ? 'animate-spin' : ''}`} />
              <span>Tarik Data HMI</span>
            </button>
          )}

          {!isArchivedClosedDay && !readOnly && (
            <>
              <button
                type="button"
                onClick={handleAddManualRow}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-emerald-400" />
                <span>Tambah Baris</span>
              </button>

              <button
                type="button"
                onClick={onSave}
                className={`px-3 py-1.5 rounded-lg text-xs font-black inline-flex items-center gap-1.5 cursor-pointer border transition-colors ${
                  hasUnsavedChanges
                    ? 'bg-amber-600 hover:bg-amber-500 border-amber-400 text-white shadow-sm'
                    : 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-slate-200'
                }`}
                title={
                  lastSavedAt
                    ? `Terakhir disimpan ${new Date(lastSavedAt).toLocaleTimeString('id-ID')}`
                    : 'Simpan perubahan BHP'
                }
              >
                <Save className="w-3.5 h-3.5" />
                <span>{hasUnsavedChanges ? 'Simpan*' : 'Simpan'}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleExportExcel}
            className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 border border-emerald-500/60 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Excel (.xls)</span>
          </button>

          <button
            type="button"
            onClick={handlePrintSheet}
            className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 border border-cyan-400/60 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak</span>
          </button>
        </div>
      </div>

      {selectedDate !== todayDate && computedRows.length === 0 && todayAutoRecordCount > 0 && (
        <div className="bg-cyan-950/50 border border-cyan-500/50 rounded-lg px-4 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
          <span className="text-cyan-100">
            Tercatat <strong className="text-white">{todayAutoRecordCount} pengiriman selesai</strong> pada hari ini ({formatDateIdShort(todayDate)}).
          </span>
          <button
            type="button"
            onClick={() => onSelectDate(todayDate)}
            className="px-3 py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-black cursor-pointer"
          >
            Buka BHP Hari Ini ({formatDateIdShort(todayDate)})
          </button>
        </div>
      )}

      {isArchivedClosedDay && (
        <div className="bg-amber-950/40 border border-amber-500/50 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
          <div className="flex items-center gap-2 text-amber-200">
            <Lock className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              <strong>ARSIP BHP DITUTUP ({formatDateIdShort(selectedDate)}):</strong> Buku Harian Produksi tanggal ini sudah ditutup melalui Tutup Jalur Produksi dan dikunci sebagai Arsip (tetap bisa baca detail, Export Excel &amp; Cetak).
            </span>
          </div>
          <button
            type="button"
            onClick={() => onSelectDate(effectiveActiveDate)}
            className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
          >
            Buka Sesi Aktif ({formatDateIdShort(effectiveActiveDate)})
          </button>
        </div>
      )}

      {viewMode === 'detail' ? (
        /* =====================================================================
            TAMPILAN DETAIL SEMUA PENGIRIMAN HARI INI (LANGSUNG BISA DIBACA ADMIN)
        ===================================================================== */
        <div className="flex-1 min-h-0 flex flex-col bg-[#0b1222] border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 bg-[#0e172c] border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div>
              <h3 className="text-xs md:text-sm font-black uppercase tracking-wider text-white">
                DETAIL SEMUA PENGIRIMAN — {formatIsoDateLongId(selectedDate).toUpperCase()}
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Setiap loading selesai dari HMI langsung tercatat otomatis di sini. Klik baris mana saja untuk membaca rincian lengkap.
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={detailSearch}
                  onChange={(e) => setDetailSearch(e.target.value)}
                  placeholder="Cari proyek, lokasi, mutu, sopir, nopol..."
                  className="bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white outline-none w-64 placeholder:text-slate-500"
                />
              </div>
              <span className="px-2.5 py-1 rounded bg-slate-950 border border-slate-700 text-[11px] font-mono font-bold text-cyan-300">
                {filteredDetailRows.length} / {computedRows.length} Pengiriman
              </span>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-auto">
            {filteredDetailRows.length === 0 ? (
              <div className="py-16 text-center px-6">
                <Truck className="w-10 h-10 text-slate-600 mx-auto mb-2.5" />
                <div className="text-sm font-bold text-slate-300">
                  {computedRows.length === 0
                    ? `Belum ada pengiriman selesai pada tanggal ${formatIsoDateLongId(selectedDate)}`
                    : 'Tidak ada pengiriman yang cocok dengan pencarian'}
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Begitu HMI menyelesaikan proses loading, rincian pengiriman langsung muncul otomatis di halaman ini.
                </p>
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-xs min-w-[1120px]">
                <thead className="sticky top-0 z-10 bg-[#0f1a30] border-b border-slate-700 text-[10.5px] font-black uppercase tracking-wide text-slate-300">
                  <tr>
                    <th className="px-2.5 py-2.5 text-center w-12">Urut</th>
                    <th className="px-2.5 py-2.5 text-center w-14">Ritasi</th>
                    <th className="px-2.5 py-2.5 text-center w-16">Jam</th>
                    <th className="px-2.5 py-2.5 w-28">Sumber / BP</th>
                    <th className="px-2.5 py-2.5 min-w-[180px]">Nama Proyek / Pelanggan</th>
                    <th className="px-2.5 py-2.5 min-w-[160px]">Lokasi</th>
                    <th className="px-2.5 py-2.5 text-center w-20">Mutu</th>
                    <th className="px-2.5 py-2.5 text-center w-16">CP/M</th>
                    <th className="px-2.5 py-2.5 text-center w-20">Slump</th>
                    <th className="px-2.5 py-2.5 text-right w-20">Vol (m³)</th>
                    <th className="px-2.5 py-2.5 text-right w-24">Remarks (m³)</th>
                    <th className="px-2.5 py-2.5 text-right w-24">Total (m³)</th>
                    <th className="px-2.5 py-2.5 w-28">No Polisi / Sopir</th>
                    <th className="px-2.5 py-2.5 text-center w-28">Status</th>
                    <th className="px-2.5 py-2.5 text-center w-24">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredDetailRows.map((row) => (
                    <tr
                      key={row.rowKey}
                      onClick={() => setSelectedDetailRowKey(row.rowKey)}
                      className="hover:bg-slate-800/60 cursor-pointer transition-colors"
                    >
                      <td className="px-2.5 py-2.5 text-center font-mono font-black text-cyan-300">
                        #{row.urut}
                      </td>
                      <td className="px-2.5 py-2.5 text-center font-mono font-bold text-slate-200">
                        Rit {row.ritasi}
                      </td>
                      <td className="px-2.5 py-2.5 text-center font-mono text-slate-200">
                        {row.jamKirim || '-'}
                      </td>
                      <td className="px-2.5 py-2.5">
                        <div className="font-mono font-bold text-emerald-300 text-[11px]">{row.bpLabel}</div>
                        <div className="text-[10px] text-slate-400 truncate max-w-[115px]" title={row.operatorName}>
                          Op: {row.operatorName || '-'}
                        </div>
                      </td>
                      <td className="px-2.5 py-2.5 font-semibold text-white">
                        {row.namaProyek || <span className="text-slate-500 italic">(Kosong)</span>}
                      </td>
                      <td className="px-2.5 py-2.5 text-slate-200">
                        {row.lokasi || <span className="text-slate-500 italic">(Kosong)</span>}
                      </td>
                      <td className="px-2.5 py-2.5 text-center font-mono font-black text-amber-300">
                        {row.mutuBeton || '-'}
                      </td>
                      <td className="px-2.5 py-2.5 text-center font-mono text-slate-200">
                        {row.mediaCor || '-'}
                      </td>
                      <td className="px-2.5 py-2.5 text-center font-mono text-slate-300">
                        {row.slump || '-'}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono font-black text-emerald-300">
                        {formatVolCell(row.volumeNum) || '0'}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono text-cyan-200">
                        {formatVolCell(row.remarksM3) || '0'}
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-mono font-bold text-white">
                        {formatVolCell(row.totalM3) || '0'}
                      </td>
                      <td className="px-2.5 py-2.5">
                        <div className="font-mono font-bold text-slate-100 text-[11px]">
                          {row.noPolisi || '-'}
                        </div>
                        <div className="text-[10.5px] text-slate-400 truncate max-w-[110px]">
                          {row.sopir || '-'}
                        </div>
                      </td>
                      <td className="px-2.5 py-2.5 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-black uppercase border ${
                            row.ticketStatus === 'PRINTED'
                              ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300'
                              : row.ticketStatus === 'PENDING'
                              ? 'bg-amber-950/60 border-amber-500/50 text-amber-300'
                              : row.ticketStatus === 'MANUAL'
                              ? 'bg-indigo-950/60 border-indigo-500/50 text-indigo-300'
                              : 'bg-cyan-950/60 border-cyan-500/50 text-cyan-300'
                          }`}
                        >
                          {row.ticketStatus === 'PRINTED'
                            ? 'Tercetak'
                            : row.ticketStatus === 'PENDING'
                            ? 'Belum Cetak'
                            : row.ticketStatus === 'MANUAL'
                            ? 'Manual'
                            : 'Auto HMI'}
                        </span>
                      </td>
                      <td
                        className="px-2.5 py-2.5 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedDetailRowKey(row.rowKey)}
                            className="px-2 py-1 rounded bg-cyan-600/25 hover:bg-cyan-600/40 border border-cyan-500/40 text-cyan-200 text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            title="Baca detail lengkap pengiriman ini"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Detail</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Ringkasan bawah di mode Detail */}
          <div className="px-4 py-2.5 bg-[#080e1a] border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              {totalPengecoranByMutu.map((m) => (
                <span
                  key={m.mutu}
                  className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono text-[11px] text-slate-200"
                >
                  <strong className="text-amber-300">{m.mutu}</strong>: {formatNumberId(m.vol)} m³
                </span>
              ))}
            </div>
            <div className="font-mono font-black text-emerald-300">
              TOTAL PENGECORAN HARI INI: {formatNumberId(grandTotalVolume)} m³ ({computedRows.length} Ritasi)
            </div>
          </div>
        </div>
      ) : (
      /* LEMBAR KERJA EXCEL PUTIH BUKU HARIAN PRODUKSI */
      <div className="flex-1 min-h-0 overflow-auto bg-slate-900/70 border border-slate-800 rounded-xl p-3 md:p-5">
        <div
          className="mx-auto bg-white text-black shadow-2xl border border-slate-300 rounded-xs p-5 md:p-7 min-w-[1080px] max-w-[1440px]"
          style={{ fontFamily: 'Calibri, Arial, sans-serif' }}
        >
          <div className="w-full">
          {/* HEADER PERUSAHAAN KIRI ATAS */}
          <div className="mb-3 leading-snug">
            <div className="text-[14px] font-bold tracking-wide text-black">
              {companyNameDisplay}
            </div>
            <div className="text-[13px] italic text-black">{siteNameDisplay}</div>
          </div>

          {/* JUDUL TENGAH */}
          <div className="text-center text-[15px] font-bold tracking-wide uppercase text-black my-2">
            BUKU HARIAN PRODUKSI
          </div>

          {/* TANGGAL */}
          <div className="text-[12.5px] text-black mb-1.5 flex items-center justify-between">
            <div>
              <span>Tanggal ; </span>
              <span className="font-bold">{formatIsoDateLongId(selectedDate)}</span>
            </div>
            <div className="text-[11px] text-slate-500 font-sans">
              {readOnly
                ? 'Mode Baca (Kepala Produksi) • Klik nomor urut / ikon mata untuk lihat detail & cetak surat jalan'
                : 'Klik langsung pada sel untuk mengedit • Kolom Remarks & Total terhitung otomatis'}
            </div>
          </div>

          {/* TABEL UTAMA BERGAYA EXCEL */}
          <table className="w-full border-collapse border border-black text-[12px] table-fixed">
            <thead>
              <tr className="bg-white text-black">
                <th
                  colSpan={2}
                  className="border border-black py-1 px-1 text-center font-bold text-[11px] w-[8.5%]"
                >
                  NOMOR
                </th>
                <th
                  rowSpan={2}
                  className="border border-black py-1.5 px-1.5 text-center font-bold text-[11.5px] w-[17%]"
                >
                  NAMA PROYEK
                </th>
                <th
                  rowSpan={2}
                  className="border border-black py-1.5 px-1.5 text-center font-bold text-[11.5px] w-[12%]"
                >
                  LOKASI
                </th>
                <th
                  rowSpan={2}
                  className="border border-black py-1.5 px-1 text-center font-bold text-[11px] leading-tight w-[7%]"
                >
                  MUTU
                  <br />
                  BETON
                </th>
                <th
                  rowSpan={2}
                  className="border border-black py-1.5 px-1 text-center font-bold text-[11px] w-[5.5%]"
                >
                  CP / M
                </th>
                <th
                  rowSpan={2}
                  className="border border-black py-1.5 px-1 text-center font-bold text-[11px] leading-tight w-[6.5%]"
                >
                  SLUMP
                  <br />
                  (CM)
                </th>
                <th
                  rowSpan={2}
                  className="border border-black py-1.5 px-1 text-center font-bold text-[11px] w-[6.5%]"
                >
                  VOL (M³)
                </th>
                <th
                  rowSpan={2}
                  className="border border-black py-1.5 px-1 text-center font-bold text-[11px] leading-tight w-[7%]"
                >
                  REMARKS
                  <br />
                  (M³)
                </th>
                <th
                  rowSpan={2}
                  className="border border-black py-1.5 px-1 text-center font-bold text-[11px] leading-tight w-[6.5%]"
                >
                  TOTAL
                  <br />
                  (M³)
                </th>
                <th
                  rowSpan={2}
                  className="border border-black py-1.5 px-1 text-center font-bold text-[11px] w-[8.5%]"
                >
                  NO POLISI
                </th>
                <th
                  rowSpan={2}
                  className="border border-black py-1.5 px-1 text-center font-bold text-[11px] w-[8%]"
                >
                  SOPIR
                </th>
                <th
                  rowSpan={2}
                  className="border border-black py-1.5 px-1 text-center font-bold text-[11px] leading-tight w-[5.5%]"
                >
                  JAM
                  <br />
                  KIRIM
                </th>
                <th
                  rowSpan={2}
                  className="border border-black py-1 px-0.5 text-center font-bold text-[10px] w-[2.5%] bg-slate-100 text-slate-600"
                  title="Aksi baris (tidak ikut tercetak)"
                >
                  #
                </th>
              </tr>
              <tr className="bg-white text-black">
                <th className="border border-black py-1 px-1 text-center font-bold text-[10.5px] w-[4%]">
                  URUT
                </th>
                <th className="border border-black py-1 px-1 text-center font-bold text-[10.5px] w-[4.5%]">
                  RITASI
                </th>
              </tr>
            </thead>

            <tbody>
              {computedRows.map((row) => (
                <tr
                  key={row.rowKey}
                  className="h-[26px] hover:bg-blue-50/50 transition-colors"
                >
                  {/* URUT — klik untuk membaca detail lengkap pengiriman ini */}
                  <td
                    className="border border-black px-1 text-center font-semibold bg-slate-50/60 cursor-pointer hover:bg-cyan-100 hover:text-cyan-900 transition-colors"
                    title={`Klik untuk buka detail pengiriman #${row.urut} (${row.sourceLabel})`}
                    onClick={() => setSelectedDetailRowKey(row.rowKey)}
                  >
                    {row.urut}
                  </td>

                  {/* RITASI */}
                  <td className="border border-black p-0">
                    <input
                      type="text"
                      disabled={isArchivedClosedDay || readOnly}
                      value={row.ritaseOverride || String(row.ritasi)}
                      onChange={(e) => {
                        const clean = e.target.value.replace(/[^0-9]/g, '');
                        updateRowCell(row, 'ritaseOverride', clean);
                      }}
                      className="w-full h-[25px] px-1 text-center bg-transparent focus:bg-yellow-50 outline-none text-[12px] font-medium text-black disabled:cursor-default"
                    />
                  </td>

                  {/* NAMA PROYEK */}
                  <td className="border border-black p-0">
                    <input
                      type="text"
                      disabled={isArchivedClosedDay || readOnly}
                      value={row.namaProyek}
                      onChange={(e) => updateRowCell(row, 'namaProyek', e.target.value)}
                      className="w-full h-[25px] px-1.5 bg-transparent focus:bg-yellow-50 outline-none text-[12px] text-black disabled:cursor-default"
                    />
                  </td>

                  {/* LOKASI */}
                  <td className="border border-black p-0">
                    <input
                      type="text"
                      disabled={isArchivedClosedDay || readOnly}
                      value={row.lokasi}
                      onChange={(e) => updateRowCell(row, 'lokasi', e.target.value)}
                      className="w-full h-[25px] px-1.5 bg-transparent focus:bg-yellow-50 outline-none text-[12px] text-black disabled:cursor-default"
                    />
                  </td>

                  {/* MUTU BETON */}
                  <td className="border border-black p-0">
                    <input
                      type="text"
                      disabled={isArchivedClosedDay || readOnly}
                      value={row.mutuBeton}
                      onChange={(e) =>
                        updateRowCell(row, 'mutuBeton', e.target.value.toUpperCase())
                      }
                      className="w-full h-[25px] px-1 text-center font-bold bg-transparent focus:bg-yellow-50 outline-none text-[12px] text-black disabled:cursor-default"
                    />
                  </td>

                  {/* CP / M */}
                  <td className="border border-black p-0">
                    <select
                      disabled={isArchivedClosedDay || readOnly}
                      value={row.mediaCor}
                      onChange={(e) =>
                        updateRowCell(row, 'mediaCor', e.target.value as MediaCorType | '')
                      }
                      className="w-full h-[25px] px-0.5 text-center bg-transparent focus:bg-yellow-50 outline-none text-[12px] text-black cursor-pointer disabled:cursor-default"
                    >
                      <option value=""></option>
                      <option value="CP">CP</option>
                      <option value="M">M</option>
                    </select>
                  </td>

                  {/* SLUMP (CM) */}
                  <td className="border border-black p-0">
                    <input
                      type="text"
                      disabled={isArchivedClosedDay || readOnly}
                      value={row.slump}
                      onChange={(e) => updateRowCell(row, 'slump', e.target.value)}
                      className="w-full h-[25px] px-1 text-center bg-transparent focus:bg-yellow-50 outline-none text-[12px] text-black disabled:cursor-default"
                    />
                  </td>

                  {/* VOL (M³) */}
                  <td className="border border-black p-0">
                    <input
                      type="text"
                      disabled={isArchivedClosedDay || readOnly}
                      value={row.volumeStr}
                      onChange={(e) => {
                        const clean = e.target.value
                          .replace(/[^0-9.,]/g, '')
                          .replace(',', '.');
                        updateRowCell(row, 'volume', clean);
                      }}
                      className="w-full h-[25px] px-1.5 text-right bg-transparent focus:bg-yellow-50 outline-none text-[12px] font-semibold text-black disabled:cursor-default"
                    />
                  </td>

                  {/* REMARKS (M³) — Kumulatif per proyek/lokasi */}
                  <td
                    className="border border-black px-1.5 text-right bg-slate-50/50 text-black"
                    title="Kumulatif volume untuk proyek & lokasi yang sama"
                  >
                    {formatVolCell(row.remarksM3)}
                  </td>

                  {/* TOTAL (M³) — Kumulatif total produksi harian */}
                  <td
                    className="border border-black px-1.5 text-right font-bold bg-slate-50/75 text-black"
                    title="Total kumulatif produksi harian sampai baris ini"
                  >
                    {formatVolCell(row.totalM3)}
                  </td>

                  {/* NO POLISI */}
                  <td className="border border-black p-0">
                    <input
                      type="text"
                      disabled={isArchivedClosedDay || readOnly}
                      value={row.noPolisi}
                      onChange={(e) =>
                        updateRowCell(row, 'noPolisi', e.target.value.toUpperCase())
                      }
                      className="w-full h-[25px] px-1 text-center bg-transparent focus:bg-yellow-50 outline-none text-[11.5px] font-mono text-black disabled:cursor-default"
                    />
                  </td>

                  {/* SOPIR */}
                  <td className="border border-black p-0">
                    <input
                      type="text"
                      disabled={isArchivedClosedDay || readOnly}
                      value={row.sopir}
                      onChange={(e) => updateRowCell(row, 'sopir', e.target.value)}
                      className="w-full h-[25px] px-1.5 bg-transparent focus:bg-yellow-50 outline-none text-[12px] text-black disabled:cursor-default"
                    />
                  </td>

                  {/* JAM KIRIM */}
                  <td className="border border-black p-0">
                    <input
                      type="text"
                      disabled={isArchivedClosedDay || readOnly}
                      value={row.jamKirim}
                      onChange={(e) => updateRowCell(row, 'jamKirim', e.target.value)}
                      placeholder="HH:mm"
                      className="w-full h-[25px] px-1 text-center bg-transparent focus:bg-yellow-50 outline-none text-[11.5px] font-mono text-black disabled:cursor-default"
                    />
                  </td>

                  {/* AKSI BARIS (Detail + Reset/Hapus) */}
                  <td className="border border-black text-center bg-slate-50/70 p-0">
                    <div className="flex items-center justify-center">
                      <button
                        type="button"
                        onClick={() => setSelectedDetailRowKey(row.rowKey)}
                        title={`Baca detail pengiriman #${row.urut} (${row.sourceLabel})`}
                        className="h-[25px] px-1 inline-flex items-center justify-center text-cyan-700 hover:bg-cyan-100 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      {!isArchivedClosedDay && !readOnly && row.isManual ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteOrResetRow(row)}
                          title="Hapus baris manual ini"
                          className="h-[25px] px-0.5 inline-flex items-center justify-center text-rose-600 hover:bg-rose-100 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      ) : !isArchivedClosedDay && !readOnly && row.isEdited ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteOrResetRow(row)}
                          title="Kembalikan ke data asli HMI/Tiket"
                          className="h-[25px] px-0.5 inline-flex items-center justify-center text-amber-700 hover:bg-amber-100 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}

              {/* BARIS KOSONG TAMBAHAN AGAR TAMPILAN IDENTIK LEMBAR EXCEL */}
              {Array.from({ length: emptyPadCount }).map((_, idx) => (
                <tr key={`empty-bhp-${idx}`} className="h-[25px]">
                  <td className="border border-black">&nbsp;</td>
                  <td className="border border-black"></td>
                  <td className="border border-black"></td>
                  <td className="border border-black"></td>
                  <td className="border border-black"></td>
                  <td className="border border-black"></td>
                  <td className="border border-black"></td>
                  <td className="border border-black"></td>
                  <td className="border border-black"></td>
                  <td className="border border-black"></td>
                  <td className="border border-black"></td>
                  <td className="border border-black"></td>
                  <td className="border border-black"></td>
                  <td className="border border-black bg-slate-50/40"></td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* RINGKASAN BAWAH: KIRI "keterangan;" & KANAN "total pengecoran;" (IDENTIK GAMBAR) */}
          <div className="mt-5 grid grid-cols-12 gap-6 text-[13px] leading-relaxed text-black">
            <div className="col-span-6">
              <div className="mb-1">keterangan;</div>
              {keteranganSummaries.length === 0 ? (
                <div className="text-slate-400 italic text-[12px]">
                  Belum ada data pengecoran pada tanggal ini.
                </div>
              ) : (
                <div className="space-y-0.5">
                  {keteranganSummaries.map((item, idx) => (
                    <div key={`${item.namaProyek}-${item.lokasi}-${item.mutuBeton}-${idx}`}>
                      {idx + 1}. {formatKeteranganLine(item)}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="col-span-6">
              <div className="mb-1">total pengecoran;</div>
              {totalPengecoranByMutu.length === 0 ? (
                <div className="text-slate-400 italic text-[12px]">-</div>
              ) : (
                <div className="space-y-0.5">
                  {totalPengecoranByMutu.map((item) => (
                    <div key={item.mutu}>
                      {item.mutu} : {formatNumberId(item.vol)} m3
                    </div>
                  ))}
                  {grandTotalVolume > 0 && (
                    <div className="pt-1 mt-1 border-t border-black/30 font-bold inline-block min-w-[160px]">
                      Total : {formatNumberId(grandTotalVolume)} m3
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
          </div>
        </div>
      </div>
      )}

      {/* =====================================================================
          MODAL BACA DETAIL PENGIRIMAN (BHP) — TERSEDIA DI MODE EXCEL & DETAIL
      ===================================================================== */}
      {selectedDetailRow && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedDetailRowKey(null)}
        >
          <div
            className="w-full max-w-2xl bg-[#0d1629] border-2 border-cyan-500/60 rounded-xl shadow-2xl overflow-hidden text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-gradient-to-r from-cyan-950/90 via-[#0f1d38] to-slate-900 border-b border-cyan-500/40 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-cyan-500/20 border border-cyan-400/50 flex items-center justify-center text-cyan-300 shrink-0">
                  <Truck className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-black uppercase tracking-wider text-white">
                      DETAIL PENGIRIMAN #{selectedDetailRow.urut} • RITASI {selectedDetailRow.ritasi}
                    </h3>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-black uppercase border ${
                        selectedDetailRow.ticketStatus === 'PRINTED'
                          ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-300'
                          : selectedDetailRow.ticketStatus === 'PENDING'
                          ? 'bg-amber-950/70 border-amber-500/50 text-amber-300'
                          : selectedDetailRow.ticketStatus === 'MANUAL'
                          ? 'bg-indigo-950/70 border-indigo-500/50 text-indigo-300'
                          : 'bg-cyan-950/70 border-cyan-500/50 text-cyan-300'
                      }`}
                    >
                      {selectedDetailRow.ticketStatus === 'PRINTED'
                        ? 'Surat Jalan Tercetak'
                        : selectedDetailRow.ticketStatus === 'PENDING'
                        ? 'Menunggu Cetak Surat Jalan'
                        : selectedDetailRow.ticketStatus === 'MANUAL'
                        ? 'Input Manual BHP'
                        : 'Tercatat Otomatis HMI'}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-300 mt-0.5 flex items-center gap-2 flex-wrap">
                    <span>{formatIsoDateLongId(selectedDate)}</span>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3 text-cyan-400" />
                      Jam Kirim: {selectedDetailRow.jamKirim || '-'}
                    </span>
                    <span>•</span>
                    <span className="text-cyan-300">{selectedDetailRow.bpLabel}</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetailRowKey(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
                title="Tutup detail"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-slate-950/90 border border-slate-800 rounded-lg p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Nama Proyek / Pelanggan</div>
                  <div className="text-sm font-black text-white mt-0.5">
                    {selectedDetailRow.namaProyek || '-'}
                  </div>
                </div>
                <div className="bg-slate-950/90 border border-slate-800 rounded-lg p-3">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Lokasi Pengecoran</div>
                  <div className="text-sm font-black text-cyan-200 mt-0.5">
                    {selectedDetailRow.lokasi || '-'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono">
                <div className="bg-slate-950 border border-amber-500/40 rounded-lg p-2.5">
                  <div className="text-[10px] font-sans font-bold uppercase text-slate-400">Mutu Beton</div>
                  <div className="text-lg font-black text-amber-300 mt-0.5">
                    {selectedDetailRow.mutuBeton || '-'}
                  </div>
                </div>
                <div className="bg-slate-950 border border-emerald-500/40 rounded-lg p-2.5">
                  <div className="text-[10px] font-sans font-bold uppercase text-slate-400">Volume Kirim</div>
                  <div className="text-lg font-black text-emerald-300 mt-0.5">
                    {formatNumberId(selectedDetailRow.volumeNum)} m³
                  </div>
                </div>
                <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5">
                  <div className="text-[10px] font-sans font-bold uppercase text-slate-400">Remarks Lokasi</div>
                  <div className="text-lg font-black text-cyan-300 mt-0.5">
                    {formatNumberId(selectedDetailRow.remarksM3)} m³
                  </div>
                </div>
                <div className="bg-slate-950 border border-slate-800 rounded-lg p-2.5">
                  <div className="text-[10px] font-sans font-bold uppercase text-slate-400">Total Harian s.d. Ini</div>
                  <div className="text-lg font-black text-white mt-0.5">
                    {formatNumberId(selectedDetailRow.totalM3)} m³
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-slate-950/70 border border-slate-800 rounded-lg p-3 font-mono text-[11.5px]">
                <div>
                  <div className="text-[10px] font-sans uppercase text-slate-500">CP / Manual</div>
                  <div className="font-bold text-slate-100 mt-0.5">{selectedDetailRow.mediaCor || '-'}</div>
                </div>
                <div>
                  <div className="text-[10px] font-sans uppercase text-slate-500">Slump (cm)</div>
                  <div className="font-bold text-slate-100 mt-0.5">{selectedDetailRow.slump || '-'}</div>
                </div>
                <div>
                  <div className="text-[10px] font-sans uppercase text-slate-500">No. Polisi (TM)</div>
                  <div className="font-bold text-cyan-200 mt-0.5">{selectedDetailRow.noPolisi || '-'}</div>
                </div>
                <div>
                  <div className="text-[10px] font-sans uppercase text-slate-500">Nama Sopir</div>
                  <div className="font-bold text-slate-100 mt-0.5">{selectedDetailRow.sopir || '-'}</div>
                </div>
                <div>
                  <div className="text-[10px] font-sans uppercase text-slate-500">Operator HMI / Mode</div>
                  <div className="font-bold text-slate-100 mt-0.5">
                    {selectedDetailRow.operatorName || '-'} ({selectedDetailRow.productionMode || '-'})
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-sans uppercase text-slate-500">No. Batch HMI</div>
                  <div className="font-bold text-slate-300 mt-0.5 truncate" title={selectedDetailRow.batchId}>
                    {selectedDetailRow.batchId || '-'}
                  </div>
                </div>
              </div>

              {selectedDetailRow.note && (
                <div className="bg-slate-950/70 border border-slate-800 rounded-lg px-3 py-2 text-[11.5px] text-slate-300">
                  <span className="text-slate-400 font-bold uppercase text-[10px] mr-2">Catatan:</span>
                  {selectedDetailRow.note}
                </div>
              )}
            </div>

            <div className="px-5 py-3 bg-slate-950/80 border-t border-slate-800 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={selectedDetailIndex <= 0}
                  onClick={() => {
                    if (selectedDetailIndex > 0) {
                      setSelectedDetailRowKey(computedRows[selectedDetailIndex - 1].rowKey);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Sebelumnya</span>
                </button>
                <span className="text-[11px] font-mono text-slate-400">
                  {selectedDetailIndex + 1} / {computedRows.length}
                </span>
                <button
                  type="button"
                  disabled={selectedDetailIndex < 0 || selectedDetailIndex >= computedRows.length - 1}
                  onClick={() => {
                    if (selectedDetailIndex >= 0 && selectedDetailIndex < computedRows.length - 1) {
                      setSelectedDetailRowKey(computedRows[selectedDetailIndex + 1].rowKey);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Berikutnya</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-2">
                {selectedDetailRow.linkedTicket && onReprintDeliveryTicket && (
                  <button
                    type="button"
                    onClick={() => {
                      const tk = selectedDetailRow.linkedTicket;
                      if (tk) {
                        setSelectedDetailRowKey(null);
                        onReprintDeliveryTicket(tk);
                      }
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Buka / Cetak Surat Jalan</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedDetailRowKey(null)}
                  className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
