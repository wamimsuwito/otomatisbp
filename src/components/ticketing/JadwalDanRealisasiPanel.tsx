import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Filter,
  History,
  Lock,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Ticket,
} from 'lucide-react';
import {
  BpEndpointConfig,
  BukaJalurRow,
  JadwalGroup,
  JadwalHariIniRow,
  ProductionCloseSession,
  RealisasiDailyOverrides,
  RealisasiSheetHeaderConfig,
  TicketingDispatchRecord,
  formatDateIdLong,
  formatDateIdShort,
  formatLoadingTimestampId,
  formatNumberId,
  getTodayOperationalDate,
  normalizeHmiMutuBeton,
  shiftIsoDate,
} from '../../lib/ticketingStore';
import { HmiSyncedDayAggregate } from '../../lib/hmiLanSync';
import {
  DeliveryTicketData,
  DeliveryTicketLayoutConfig,
} from '../../lib/deliveryTicketStore';
import { BlangkoTicketingSubPage } from './BlangkoTicketingSubPage';
import {
  QcRealisasiSampleEntry,
  parsePembuatSampleNames,
  parseSamplePcsNumber,
} from '../../lib/qcStore';

export type RealisasiSubTab = 'lembar_realisasi' | 'blangko_ticketing';

interface JadwalDanRealisasiPanelProps {
  activeSubTab?: RealisasiSubTab;
  onChangeSubTab?: (tab: RealisasiSubTab) => void;
  selectedDate: string;
  onSelectDate: (isoDate: string) => void;
  activeOperationalDate?: string;
  closedSessionByDate?: Record<string, ProductionCloseSession>;
  groups: JadwalGroup[];
  jadwalRows: JadwalHariIniRow[];
  bukaJalurRows: BukaJalurRow[];
  dispatches: TicketingDispatchRecord[];
  plantEndpoints: BpEndpointConfig[];
  realisasiByBukaJalurId: Record<string, number>;
  hmiSyncData?: HmiSyncedDayAggregate | null;
  headerConfig: RealisasiSheetHeaderConfig;
  onUpdateHeaderConfig: (next: RealisasiSheetHeaderConfig) => void;
  dailyOverride: RealisasiDailyOverrides;
  onUpdateDailyOverride: (date: string, next: RealisasiDailyOverrides) => void;
  onUpdateJadwalKeterangan: (jadwalId: string, keterangan: string) => void;
  onSave: () => void;
  hasUnsavedChanges: boolean;
  lastSavedAt: string | null;
  blangkoLayout: DeliveryTicketLayoutConfig;
  onChangeBlangkoLayout: (next: DeliveryTicketLayoutConfig) => void;
  onSaveBlangkoLayout: () => void;
  hasUnsavedBlangkoLayout: boolean;
  blangkoLayoutLastSavedAt: string | null;
  deliveryTicketHistory: DeliveryTicketData[];
  currentAdminName: string;
  onOpenManualDeliveryTicket: () => void;
  onReprintDeliveryTicket: (ticket: DeliveryTicketData) => void;
  onNotify: (type: 'success' | 'warning' | 'error', text: string) => void;
  readOnly?: boolean;
  qcSampleMode?: boolean;
  qcSamplesForDate?: Record<string, QcRealisasiSampleEntry>;
  onUpdateQcSample?: (
    rowKey: string,
    field: 'jumlahSamplePcs' | 'pembuatSample',
    value: string
  ) => void;
  onSaveQcSamples?: () => void;
  hasUnsavedQcSamples?: boolean;
  qcSamplesLastSavedAt?: string | null;
}

interface ConsolidatedSheetRow {
  key: string;
  jadwalId: string | null;
  proyek: string;
  kontraktor: string;
  lokasiCor: string;
  mutuBeton: string;
  slump: string;
  request: number;
  realisasi: number;
  deviasi: number;
  keterangan: string;
  isRescheduled: boolean;
}

const DEFAULT_EMPTY_MUTU_LIST = ['K225', 'K300', 'K400', 'K125'];
const MIN_EXCEL_ROWS = 12;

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

const parseFlexibleDecimal = (raw: string | undefined): number => {
  if (!raw) return 0;
  const cleaned = raw.trim().replace(',', '.');
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
};

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const formatBpCode = (bp: BpEndpointConfig, index: number): string => {
  const numMatch = bp.id.match(/(\d+)/) || bp.label.match(/(\d+)/);
  return `BP#${numMatch ? numMatch[1] : index + 1}`;
};

export const JadwalDanRealisasiPanel: React.FC<JadwalDanRealisasiPanelProps> = ({
  activeSubTab: controlledSubTab,
  onChangeSubTab,
  selectedDate,
  onSelectDate,
  activeOperationalDate,
  closedSessionByDate = {},
  groups,
  jadwalRows,
  bukaJalurRows,
  dispatches,
  plantEndpoints,
  realisasiByBukaJalurId,
  hmiSyncData,
  headerConfig,
  onUpdateHeaderConfig,
  dailyOverride,
  onUpdateDailyOverride,
  onUpdateJadwalKeterangan,
  onSave,
  hasUnsavedChanges,
  lastSavedAt,
  blangkoLayout,
  onChangeBlangkoLayout,
  onSaveBlangkoLayout,
  hasUnsavedBlangkoLayout,
  blangkoLayoutLastSavedAt,
  deliveryTicketHistory,
  currentAdminName,
  onOpenManualDeliveryTicket,
  onReprintDeliveryTicket,
  onNotify,
  readOnly = false,
  qcSampleMode = false,
  qcSamplesForDate = {},
  onUpdateQcSample,
  onSaveQcSamples,
  hasUnsavedQcSamples = false,
  qcSamplesLastSavedAt = null,
}) => {
  const [internalSubTab, setInternalSubTab] = useState<RealisasiSubTab>('lembar_realisasi');
  const activeSubTab = controlledSubTab ?? internalSubTab;
  const setActiveSubTab = (next: RealisasiSubTab) => {
    setInternalSubTab(next);
    onChangeSubTab?.(next);
  };
  const [selectedProjectFilter, setSelectedProjectFilter] = useState<string>('ALL');
  const [newMutuDraft, setNewMutuDraft] = useState<string>('');

  const todayDate = getTodayOperationalDate();
  const effectiveActiveDate = activeOperationalDate || todayDate;
  const isToday = selectedDate === effectiveActiveDate;
  const closedSessionForDate = closedSessionByDate[selectedDate];
  const isArchivedClosedDay = Boolean(closedSessionForDate);

  const groupNameById = useMemo(() => {
    const map: Record<string, string> = {};
    groups.forEach((g) => {
      map[g.id] = g.name;
    });
    return map;
  }, [groups]);

  const groupOrderById = useMemo(() => {
    const map: Record<string, number> = {};
    groups.forEach((g, idx) => {
      map[g.id] = idx;
    });
    return map;
  }, [groups]);

  // Daftar semua tanggal yang punya data (jadwal / buka jalur / tutup jalur arsip) untuk dropdown Arsip
  const archivedDatesSummary = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of jadwalRows) {
      const d = r.scheduleDate || todayDate;
      map.set(d, (map.get(d) || 0) + 1);
    }
    for (const b of bukaJalurRows) {
      if (!b.sourceJadwalId) {
        const d = b.operationalDate || todayDate;
        map.set(d, (map.get(d) || 0) + 1);
      }
    }
    for (const d of Object.keys(closedSessionByDate)) {
      if (!map.has(d)) map.set(d, 0);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([date, count]) => ({ date, count, isClosed: Boolean(closedSessionByDate[date]) }));
  }, [jadwalRows, bukaJalurRows, closedSessionByDate, todayDate]);

  // Baris konsolidasi untuk lembar kerja Excel pada tanggal terpilih
  const sheetRows = useMemo<ConsolidatedSheetRow[]>(() => {
    const jadwalOnDate = jadwalRows
      .filter((r) => (r.scheduleDate || todayDate) === selectedDate)
      .sort((a, b) => {
        const gDiff = (groupOrderById[a.groupId] ?? 99) - (groupOrderById[b.groupId] ?? 99);
        if (gDiff !== 0) return gDiff;
        return (Number(a.noUrut) || 0) - (Number(b.noUrut) || 0);
      });

    const includedJadwalIds = new Set(jadwalOnDate.map((r) => r.id));
    const list: ConsolidatedSheetRow[] = [];

    for (const row of jadwalOnDate) {
      const proyekName = groupNameById[row.groupId] || 'Jadwal 1';
      if (selectedProjectFilter !== 'ALL' && row.groupId !== selectedProjectFilter) {
        continue;
      }
      const req = parseFlexibleDecimal(row.volume);
      const real =
        row.bukaJalurId && typeof realisasiByBukaJalurId[row.bukaJalurId] === 'number'
          ? realisasiByBukaJalurId[row.bukaJalurId]
          : Number(row.realisasiVolume) || 0;
      const dev = Math.round((real - req) * 100) / 100;
      list.push({
        key: row.id,
        jadwalId: row.id,
        proyek: proyekName,
        kontraktor: row.pelanggan || '',
        lokasiCor: row.lokasi || '',
        mutuBeton: normalizeHmiMutuBeton(row.mutuBeton),
        slump: row.slump || '',
        request: req,
        realisasi: real,
        deviasi: dev,
        keterangan: row.keterangan || '',
        isRescheduled: Boolean(row.rescheduledToDate),
      });
    }

    // Sertakan juga baris Buka Jalur manual pada tanggal yang sama (jika tidak berasal dari Jadwal Hari Ini)
    const standaloneBukaJalur = bukaJalurRows.filter(
      (b) =>
        b.operationalDate === selectedDate &&
        (!b.sourceJadwalId || !includedJadwalIds.has(b.sourceJadwalId))
    );
    for (const b of standaloneBukaJalur) {
      if (selectedProjectFilter !== 'ALL') {
        const filterName = groupNameById[selectedProjectFilter];
        if (b.sourceGroupId !== selectedProjectFilter && b.namaJalur !== filterName) {
          continue;
        }
      }
      const req = parseFlexibleDecimal(b.estimasiVolume);
      const real = Number(b.terkirimVolume) || 0;
      const dev = Math.round((real - req) * 100) / 100;
      list.push({
        key: `BJ-${b.id}`,
        jadwalId: null,
        proyek: b.namaJalur || '-',
        kontraktor: b.namaKontraktor || '',
        lokasiCor: b.lokasiProyek || '',
        mutuBeton: normalizeHmiMutuBeton(b.mutuBeton),
        slump: b.slump || '',
        request: req,
        realisasi: real,
        deviasi: dev,
        keterangan: b.status === 'CLOSED' ? 'Jalur selesai / ditutup' : '',
        isRescheduled: false,
      });
    }

    return list;
  }, [
    jadwalRows,
    bukaJalurRows,
    selectedDate,
    selectedProjectFilter,
    todayDate,
    groupNameById,
    groupOrderById,
    realisasiByBukaJalurId,
  ]);

  // Total Request, Realisasi & Total Sample QC (pcs) dari tabel utama
  const totals = useMemo(() => {
    let totalRequest = 0;
    let totalRealisasi = 0;
    let totalSamplePcs = 0;
    for (const r of sheetRows) {
      totalRequest += r.request;
      totalRealisasi += r.realisasi;
      if (qcSampleMode) {
        totalSamplePcs += parseSamplePcsNumber(qcSamplesForDate[r.key]?.jumlahSamplePcs);
      }
    }
    const pct = totalRequest > 0 ? Math.round((totalRealisasi / totalRequest) * 100) : 0;
    return {
      totalRequest: Math.round(totalRequest * 100) / 100,
      totalRealisasi: Math.round(totalRealisasi * 100) / 100,
      totalDeviasi: Math.round((totalRealisasi - totalRequest) * 100) / 100,
      totalSamplePcs: Math.round(totalSamplePcs * 100) / 100,
      pct,
    };
  }, [sheetRows, qcSampleMode, qcSamplesForDate]);

  // Auto START LOADING & FINISH LOADING dari aktivitas loading nyata HMI + lokal pada tanggal terpilih
  const autoLoadingWindow = useMemo(() => {
    const timestamps: number[] = [];
    if (hmiSyncData && hmiSyncData.date === selectedDate) {
      if (hmiSyncData.startLoadingIso) {
        const t = new Date(hmiSyncData.startLoadingIso).getTime();
        if (Number.isFinite(t)) timestamps.push(t);
      }
      if (hmiSyncData.finishLoadingIso) {
        const t = new Date(hmiSyncData.finishLoadingIso).getTime();
        if (Number.isFinite(t)) timestamps.push(t);
      }
    }
    for (const d of dispatches) {
      if (d.operationalDate === selectedDate && d.sentAt) {
        const t = new Date(d.sentAt).getTime();
        if (Number.isFinite(t)) timestamps.push(t);
      }
    }
    for (const b of bukaJalurRows) {
      if (b.operationalDate === selectedDate) {
        if (b.openedAt) {
          const t = new Date(b.openedAt).getTime();
          if (Number.isFinite(t)) timestamps.push(t);
        }
        if (b.closedAt) {
          const t = new Date(b.closedAt).getTime();
          if (Number.isFinite(t)) timestamps.push(t);
        }
      }
    }
    if (timestamps.length === 0) {
      return { start: '', finish: '' };
    }
    const minT = Math.min(...timestamps);
    const maxT = Math.max(...timestamps);
    return {
      start: formatLoadingTimestampId(new Date(minT).toISOString()),
      finish: formatLoadingTimestampId(new Date(maxT).toISOString()),
    };
  }, [hmiSyncData, dispatches, bukaJalurRows, selectedDate]);

  const effectiveStartLoading =
    dailyOverride.startLoading !== undefined
      ? dailyOverride.startLoading
      : autoLoadingWindow.start;
  const effectiveFinishLoading =
    dailyOverride.finishLoading !== undefined
      ? dailyOverride.finishLoading
      : autoLoadingWindow.finish;

  // Daftar Batching Plant yang tampil di matriks PRODUKSI M³ (default minimal BP#1..BP#3)
  const visibleBps = useMemo(() => {
    if (plantEndpoints.length > 0) return plantEndpoints;
    return [
      { id: 'BP1', label: 'BP 1', host: '', port: 3001, enabled: true },
      { id: 'BP2', label: 'BP 2', host: '', port: 3001, enabled: true },
      { id: 'BP3', label: 'BP 3', host: '', port: 3001, enabled: true },
    ];
  }, [plantEndpoints]);

  // Hitung otomatis produksi per Mutu × BP (prioritas data nyata HMI LAN, fallback ke riwayat dispatch lokal)
  const autoBpMutuVolumes = useMemo(() => {
    const map: Record<string, Record<string, number>> = {};
    const addVol = (mutuRaw: string, bpId: string, vol: number) => {
      const mutu = normalizeHmiMutuBeton(mutuRaw);
      if (!mutu || !bpId || !(vol > 0)) return;
      if (!map[mutu]) map[mutu] = {};
      map[mutu][bpId] = Math.round(((map[mutu][bpId] || 0) + vol) * 100) / 100;
    };

    if (
      hmiSyncData &&
      hmiSyncData.date === selectedDate &&
      Object.keys(hmiSyncData.bpMutuVolumes).length > 0
    ) {
      for (const [mutu, bpMap] of Object.entries(hmiSyncData.bpMutuVolumes)) {
        for (const [bpId, vol] of Object.entries(bpMap)) {
          addVol(mutu, bpId, vol);
        }
      }
      return map;
    }

    const dispatchesOnDate = dispatches.filter((d) => d.operationalDate === selectedDate);
    if (dispatchesOnDate.length > 0) {
      for (const d of dispatchesOnDate) {
        addVol(d.mutuBeton, d.batchTujuan, Number(d.volume) || 0);
      }
    } else {
      for (const b of bukaJalurRows) {
        if (b.operationalDate === selectedDate && b.terkirimVolume > 0) {
          addVol(b.mutuBeton, b.batchTujuan, b.terkirimVolume);
        }
      }
    }
    return map;
  }, [hmiSyncData, dispatches, bukaJalurRows, selectedDate]);

  // Daftar Mutu untuk tabel PRODUKSI M³
  const matrixMutuList = useMemo(() => {
    const set = new Set<string>();
    for (const r of sheetRows) {
      if (r.mutuBeton) set.add(r.mutuBeton);
    }
    for (const m of Object.keys(autoBpMutuVolumes)) {
      if (m) set.add(m);
    }
    if (dailyOverride.bpMutuVolumes) {
      for (const m of Object.keys(dailyOverride.bpMutuVolumes)) {
        if (m) set.add(m);
      }
    }
    if (dailyOverride.extraMutuList) {
      for (const m of dailyOverride.extraMutuList) {
        const norm = normalizeHmiMutuBeton(m);
        if (norm) set.add(norm);
      }
    }
    if (set.size === 0) {
      return [...DEFAULT_EMPTY_MUTU_LIST];
    }
    return Array.from(set);
  }, [sheetRows, autoBpMutuVolumes, dailyOverride]);

  const getCellProductionRaw = (mutu: string, bpId: string): string => {
    const manualVal = dailyOverride.bpMutuVolumes?.[mutu]?.[bpId];
    if (manualVal !== undefined) return manualVal;
    const autoVal = autoBpMutuVolumes[mutu]?.[bpId] || 0;
    return formatNumberId(autoVal);
  };

  const getCellProductionNum = (mutu: string, bpId: string): number => {
    const manualVal = dailyOverride.bpMutuVolumes?.[mutu]?.[bpId];
    if (manualVal !== undefined) return parseFlexibleDecimal(manualVal);
    return autoBpMutuVolumes[mutu]?.[bpId] || 0;
  };

  const handleBpMutuCellChange = (mutu: string, bpId: string, value: string) => {
    const nextVolumes = { ...(dailyOverride.bpMutuVolumes || {}) };
    nextVolumes[mutu] = { ...(nextVolumes[mutu] || {}), [bpId]: value };
    onUpdateDailyOverride(selectedDate, {
      ...dailyOverride,
      bpMutuVolumes: nextVolumes,
    });
  };

  const handleAddMatrixMutu = () => {
    const norm = normalizeHmiMutuBeton(newMutuDraft);
    if (!norm) return;
    const currentExtra = dailyOverride.extraMutuList || [];
    if (!matrixMutuList.includes(norm)) {
      onUpdateDailyOverride(selectedDate, {
        ...dailyOverride,
        extraMutuList: [...currentExtra, norm],
      });
    }
    setNewMutuDraft('');
  };

  const handleResetDailyOverrides = () => {
    onUpdateDailyOverride(selectedDate, {});
  };

  const hasManualOverrides =
    dailyOverride.startLoading !== undefined ||
    dailyOverride.finishLoading !== undefined ||
    Boolean(dailyOverride.bpMutuVolumes && Object.keys(dailyOverride.bpMutuVolumes).length > 0) ||
    Boolean(dailyOverride.extraMutuList && dailyOverride.extraMutuList.length > 0);

  // Total per kolom BP pada tabel PRODUKSI M³
  const bpColumnTotals = useMemo(() => {
    const totalsByBp: Record<string, number> = {};
    let grandTotal = 0;
    for (const bp of visibleBps) {
      let sum = 0;
      for (const mutu of matrixMutuList) {
        sum += getCellProductionNum(mutu, bp.id);
      }
      const rounded = Math.round(sum * 100) / 100;
      totalsByBp[bp.id] = rounded;
      grandTotal += rounded;
    }
    return {
      totalsByBp,
      grandTotal: Math.round(grandTotal * 100) / 100,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleBps, matrixMutuList, dailyOverride, autoBpMutuVolumes]);

  const emptyRowCount = Math.max(0, MIN_EXCEL_ROWS - sheetRows.length);

  // Bangun HTML Excel-compatible untuk Export .xls maupun Cetak A4 Landscape
  const buildPrintableSheetHtml = (forExcel: boolean): string => {
    const dateLong = formatDateIdLong(selectedDate);
    const bpHeaders = visibleBps
      .map((bp, idx) => `<th class="num-hdr">${escapeHtml(formatBpCode(bp, idx))}</th>`)
      .join('');

    const mainRowsHtml = sheetRows
      .map((row, idx) => {
        const devDisplay =
          row.request > 0 || row.realisasi > 0
            ? `${row.deviasi > 0 ? '+' : ''}${formatNumberId(row.deviasi)}`
            : '';
        const devColor = row.deviasi < 0 ? '#b91c1c' : row.deviasi > 0 ? '#047857' : '#111827';
        const sampleEntry = qcSamplesForDate[row.key];
        const qcColsHtml = qcSampleMode
          ? `<td class="c bold" style="background:#f0fdfa;">${escapeHtml(sampleEntry?.jumlahSamplePcs || '')}</td>
          <td style="background:#f0fdfa;">${escapeHtml(sampleEntry?.pembuatSample || '')}</td>`
          : '';
        return `<tr>
          <td class="c">${idx + 1}</td>
          <td class="c bold">${escapeHtml(row.proyek)}</td>
          <td>${escapeHtml(row.kontraktor)}</td>
          <td>${escapeHtml(row.lokasiCor)}</td>
          <td class="c bold">${escapeHtml(row.mutuBeton)}</td>
          <td class="c">${escapeHtml(row.slump)}</td>
          <td class="r">${row.request > 0 ? formatNumberId(row.request) : ''}</td>
          <td class="r">${row.realisasi > 0 || row.request > 0 ? formatNumberId(row.realisasi) : ''}</td>
          <td class="r" style="color:${devColor};font-weight:700;">${devDisplay}</td>
          ${qcColsHtml}
          <td>${escapeHtml(row.keterangan)}</td>
        </tr>`;
      })
      .join('');

    const fillerRowsHtml = Array.from({ length: emptyRowCount })
      .map(
        () => `<tr>
          <td class="c">&nbsp;</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td>${
            qcSampleMode ? '<td></td><td></td>' : ''
          }<td></td>
        </tr>`
      )
      .join('');

    const prodRowsHtml = matrixMutuList
      .map((mutu) => {
        const cells = visibleBps
          .map(
            (bp) => `<td class="r">${escapeHtml(getCellProductionRaw(mutu, bp.id))}</td>`
          )
          .join('');
        return `<tr>
          <td class="bold">${escapeHtml(mutu)}</td>
          ${cells}
        </tr>`;
      })
      .join('');

    const prodTotalCells = visibleBps
      .map(
        (bp) =>
          `<td class="r bold">${formatNumberId(bpColumnTotals.totalsByBp[bp.id] || 0)}</td>`
      )
      .join('');

    return `<!DOCTYPE html>
<html lang="id"${forExcel ? ' xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"' : ''}>
<head>
<meta charset="utf-8" />
<title>Jadwal dan Realisasi - ${escapeHtml(formatDateIdShort(selectedDate))}</title>
<style>
  @page { size: A4 landscape; margin: 10mm; }
  body { font-family: Calibri, 'Segoe UI', Arial, sans-serif; color: #000; background: #fff; margin: 0; padding: ${forExcel ? '0' : '16px'}; font-size: 11pt; }
  .company { font-weight: 700; font-size: 12pt; text-transform: uppercase; }
  .site { font-style: italic; font-size: 10.5pt; margin-bottom: 6px; }
  .sheet-title { text-align: center; font-weight: 700; font-size: 13pt; letter-spacing: 0.5px; margin: 6px 0 10px 0; }
  .date-line { font-size: 10.5pt; margin-bottom: 6px; }
  table.main { width: 100%; border-collapse: collapse; table-layout: fixed; }
  table.main th, table.main td { border: 1px solid #000; padding: 4px 6px; font-size: 10pt; vertical-align: middle; }
  table.main thead th { text-align: center; font-weight: 700; border-bottom: 3px double #000; background: #f8fafc; }
  .c { text-align: center; }
  .r { text-align: right; }
  .bold { font-weight: 700; }
  .footer-wrap { margin-top: 14px; width: 100%; border-collapse: collapse; }
  .footer-wrap > tbody > tr > td { vertical-align: top; }
  table.summary { border-collapse: collapse; width: 100%; }
  table.summary td { padding: 3px 6px; font-size: 10pt; border: 1px solid #d1d5db; }
  table.prod { border-collapse: collapse; width: 100%; }
  table.prod th, table.prod td { border: 1px solid #cbd5e1; padding: 3px 8px; font-size: 10pt; }
  table.prod th.prod-title { text-align: center; font-weight: 700; background: #f8fafc; border-bottom: 1px solid #94a3b8; }
  table.prod th.num-hdr { text-align: right; font-weight: 600; background: #f8fafc; }
  table.prod tr.total-row td { border-top: 2px solid #000; font-weight: 700; background: #f8fafc; }
</style>
</head>
<body>
  <div class="company">${escapeHtml(headerConfig.companyName)}</div>
  <div class="site">${escapeHtml(headerConfig.siteName)}</div>
  <div class="sheet-title">JADWAL DAN REALISASI</div>
  <div class="date-line">Tanggal, ${escapeHtml(dateLong)}</div>
  <table class="main">
    <thead>
      <tr>
        <th style="width:3.5%">NO</th>
        <th style="width:7.5%">PROYEK</th>
        <th style="width:${qcSampleMode ? '12%' : '14%'}">KONTRAKTOR</th>
        <th style="width:${qcSampleMode ? '14%' : '18%'}">LOKASI COR</th>
        <th style="width:7%">MUTU<br/>BETON</th>
        <th style="width:6.5%">SLUMP</th>
        <th style="width:7%">REQUEST</th>
        <th style="width:7.5%">REALISASI</th>
        <th style="width:6.5%">DEVIASI</th>
        ${
          qcSampleMode
            ? '<th style="width:7%;background:#ccfbf1;">JUMLAH SAMPLE<br/>(PCS)</th><th style="width:11%;background:#ccfbf1;">PEMBUAT SAMPLE</th>'
            : ''
        }
        <th style="width:${qcSampleMode ? '10.5%' : '16%'}">KETERANGAN</th>
      </tr>
    </thead>
    <tbody>
      ${mainRowsHtml}
      ${fillerRowsHtml}
    </tbody>
  </table>

  <table class="footer-wrap">
    <tbody>
      <tr>
        <td style="width:44%;padding-right:16px;">
          <table class="summary">
            <tr>
              <td class="bold" style="width:52%">TOTAL REQUEST</td>
              <td class="c" style="width:6%">:</td>
              <td class="bold">${formatNumberId(totals.totalRequest)} m³</td>
            </tr>
            <tr>
              <td class="bold">REALISASI PENGECORAN</td>
              <td class="c">:</td>
              <td class="bold">${formatNumberId(totals.totalRealisasi)} m³</td>
            </tr>
            ${
              qcSampleMode
                ? `<tr>
              <td class="bold" style="background:#f0fdfa;">TOTAL SAMPLE QC</td>
              <td class="c">:</td>
              <td class="bold" style="background:#f0fdfa;">${formatNumberId(totals.totalSamplePcs)} pcs</td>
            </tr>`
                : ''
            }
            <tr>
              <td>START LOADING</td>
              <td class="c">:</td>
              <td>${escapeHtml(effectiveStartLoading || '-')}</td>
            </tr>
            <tr>
              <td>FINISH LOADING</td>
              <td class="c">:</td>
              <td>${escapeHtml(effectiveFinishLoading || '-')}</td>
            </tr>
          </table>
        </td>
        <td style="width:56%;">
          <table class="prod">
            <thead>
              <tr>
                <th class="prod-title" colspan="${visibleBps.length + 1}">PRODUKSI M³</th>
              </tr>
              <tr>
                <th style="text-align:left;background:#f8fafc;">MUTU</th>
                ${bpHeaders}
              </tr>
            </thead>
            <tbody>
              ${prodRowsHtml}
              <tr class="total-row">
                <td>TOTAL</td>
                ${prodTotalCells}
              </tr>
            </tbody>
          </table>
        </td>
      </tr>
    </tbody>
  </table>
</body>
</html>`;
  };

  const handleExportExcel = () => {
    const html = buildPrintableSheetHtml(true);
    const blob = new Blob(['\ufeff', html], {
      type: 'application/vnd.ms-excel;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Jadwal_dan_Realisasi_${selectedDate}.xls`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handlePrintSheet = () => {
    const html = buildPrintableSheetHtml(false);
    const printWin = window.open('', '_blank', 'width=1120,height=760');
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

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
      {/* SUB-MENU SWITCHER: LEMBAR JADWAL & REALISASI | BLANGKO TICKETING */}
      <div className="bg-[#0b1222] border border-slate-800 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setActiveSubTab('lembar_realisasi')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 border cursor-pointer transition-all ${
              activeSubTab === 'lembar_realisasi'
                ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.2)]'
                : 'bg-slate-900/70 text-slate-400 border-slate-700/80 hover:text-white hover:border-slate-500'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Jadwal dan Realisasi</span>
          </button>

          {!qcSampleMode && (
            <button
              type="button"
              onClick={() => setActiveSubTab('blangko_ticketing')}
              className={`px-3.5 py-1.5 rounded-md text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 border cursor-pointer transition-all ${
                activeSubTab === 'blangko_ticketing'
                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
                  : 'bg-slate-900/70 text-slate-400 border-slate-700/80 hover:text-white hover:border-slate-500'
              }`}
            >
              <Ticket className="w-3.5 h-3.5" />
              <span>Blangko Ticketing</span>
              {deliveryTicketHistory.length > 0 && (
                <span className="ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-mono font-black bg-emerald-500/25 text-emerald-200 border border-emerald-400/40">
                  {deliveryTicketHistory.length}
                </span>
              )}
            </button>
          )}
        </div>

        <span className="text-[11px] text-slate-400">
          {qcSampleMode
            ? 'Data jadwal & realisasi otomatis dari Ticketing • Kolom Jumlah Sample (pcs) & Pembuat Sample dapat diisi manual oleh Kepala QC'
            : activeSubTab === 'blangko_ticketing'
            ? 'Atur tata letak cetak blangko FM-FRP-42-00 (setengah A4) & lihat riwayat surat jalan'
            : 'Lembar kerja Jadwal & Realisasi Pengecoran Harian'}
        </span>
      </div>

      {!qcSampleMode && activeSubTab === 'blangko_ticketing' ? (
        <BlangkoTicketingSubPage
          layout={blangkoLayout}
          onChangeLayout={onChangeBlangkoLayout}
          onSaveLayout={onSaveBlangkoLayout}
          hasUnsavedLayout={hasUnsavedBlangkoLayout}
          layoutLastSavedAt={blangkoLayoutLastSavedAt}
          ticketHistory={deliveryTicketHistory}
          currentAdminName={currentAdminName}
          onOpenManualPrintModal={onOpenManualDeliveryTicket}
          onReprintTicket={onReprintDeliveryTicket}
          onNotify={onNotify}
          readOnly={readOnly}
        />
      ) : (
        <>
      {/* =====================================================================
          TOOLBAR KONTROL TANGGAL, FILTER PROYEK, SIMPAN, EXPORT EXCEL & CETAK
      ===================================================================== */}
      <div className="bg-[#0b1222] border border-slate-800 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        {/* KIRI: TANGGAL & FILTER PROYEK */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-slate-400">
            <Calendar className="w-4 h-4 text-amber-400" />
            <span>Tanggal:</span>
          </div>

          <div className="inline-flex items-center bg-slate-950 border border-slate-700 rounded-md overflow-hidden">
            <button
              type="button"
              onClick={() => onSelectDate(shiftIsoDate(selectedDate, -1))}
              className="px-2 py-1.5 text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer transition-colors"
              title="Mundur 1 hari"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) onSelectDate(e.target.value);
              }}
              className="bg-transparent px-2 py-1 text-xs font-mono font-black text-cyan-200 outline-none cursor-pointer"
            />
            <button
              type="button"
              onClick={() => onSelectDate(shiftIsoDate(selectedDate, 1))}
              className="px-2 py-1.5 text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer transition-colors"
              title="Maju 1 hari"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => onSelectDate(effectiveActiveDate)}
            className={`px-2.5 py-1.5 rounded-md text-xs font-bold border cursor-pointer transition-colors ${
              isToday
                ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-emerald-400 hover:text-white'
            }`}
          >
            {effectiveActiveDate !== todayDate ? 'Sesi Aktif' : 'Hari Ini'}
          </button>

          {archivedDatesSummary.length > 0 && (
            <div className="inline-flex items-center gap-1.5 bg-slate-950 border border-slate-700/80 rounded-md px-2 py-1">
              <History className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <select
                value={archivedDatesSummary.some((d) => d.date === selectedDate) ? selectedDate : ''}
                onChange={(e) => {
                  if (e.target.value) onSelectDate(e.target.value);
                }}
                className="bg-transparent text-[11px] font-mono text-slate-200 outline-none cursor-pointer"
                title="Buka laporan tanggal arsip"
              >
                <option value="" className="bg-slate-950 text-slate-400">
                  Arsip ({archivedDatesSummary.length} tgl)
                </option>
                {archivedDatesSummary.map((item) => (
                  <option key={item.date} value={item.date} className="bg-slate-950 text-slate-100">
                    {formatDateIdShort(item.date)}
                    {item.isClosed ? ' [ARSIP DITUTUP]' : item.date === todayDate ? ' (Hari Ini)' : ''} — {item.count} baris
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Filter Proyek */}
          <div className="inline-flex items-center gap-1.5 bg-slate-950 border border-slate-700/80 rounded-md px-2 py-1">
            <Filter className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
            <select
              value={selectedProjectFilter}
              onChange={(e) => setSelectedProjectFilter(e.target.value)}
              className="bg-transparent text-[11px] font-bold text-cyan-200 outline-none cursor-pointer"
              title="Filter berdasarkan Proyek"
            >
              <option value="ALL" className="bg-slate-950 text-slate-100">
                Semua Proyek
              </option>
              {groups.map((g) => (
                <option key={g.id} value={g.id} className="bg-slate-950 text-slate-100">
                  Proyek: {g.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* KANAN: SIMPAN, EXPORT EXCEL & CETAK */}
        <div className="flex items-center gap-2 flex-wrap">
          {(qcSampleMode ? qcSamplesLastSavedAt : lastSavedAt) && (
            <span className="text-[11px] font-mono text-emerald-300/90 flex items-center gap-1 bg-emerald-950/50 border border-emerald-500/30 rounded px-2 py-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>
                Tersimpan {formatTimeShort(qcSampleMode ? qcSamplesLastSavedAt : lastSavedAt)}
              </span>
            </span>
          )}

          {qcSampleMode && onSaveQcSamples ? (
            <button
              type="button"
              onClick={onSaveQcSamples}
              className={`px-3.5 py-1.5 rounded-md text-xs font-black tracking-wide uppercase flex items-center gap-1.5 cursor-pointer transition-all border ${
                hasUnsavedQcSamples
                  ? 'bg-amber-600 hover:bg-amber-500 text-white border-amber-400 shadow-md shadow-amber-950/60'
                  : 'bg-teal-700 hover:bg-teal-600 text-white border-teal-400/60'
              }`}
              title="Simpan isian Jumlah Sample (pcs) & Pembuat Sample (Ctrl+S)"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{hasUnsavedQcSamples ? 'Simpan Sample QC' : 'Simpan Sample'}</span>
              {hasUnsavedQcSamples && <span className="w-2 h-2 rounded-full bg-white animate-pulse" />}
            </button>
          ) : (
            !isArchivedClosedDay &&
            !readOnly && (
              <button
                type="button"
                onClick={onSave}
                className={`px-3.5 py-1.5 rounded-md text-xs font-black tracking-wide uppercase flex items-center gap-1.5 cursor-pointer transition-all border ${
                  hasUnsavedChanges
                    ? 'bg-amber-600 hover:bg-amber-500 text-white border-amber-400 shadow-md shadow-amber-950/60'
                    : 'bg-cyan-700 hover:bg-cyan-600 text-white border-cyan-500/60'
                }`}
                title="Simpan seluruh perubahan lembar kerja (Ctrl+S)"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{hasUnsavedChanges ? 'Simpan Perubahan' : 'Simpan'}</span>
                {hasUnsavedChanges && <span className="w-2 h-2 rounded-full bg-white animate-pulse" />}
              </button>
            )
          )}

          <button
            type="button"
            onClick={handleExportExcel}
            className="px-3.5 py-1.5 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-black tracking-wide uppercase flex items-center gap-1.5 border border-emerald-500/60 cursor-pointer transition-colors"
            title="Unduh lembar kerja dalam format Excel (.xls)"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </button>

          <button
            type="button"
            onClick={handlePrintSheet}
            className="px-3.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold uppercase flex items-center gap-1.5 border border-slate-600 cursor-pointer transition-colors"
            title="Cetak lembar kerja Jadwal dan Realisasi"
          >
            <Printer className="w-3.5 h-3.5 text-cyan-300" />
            <span>Cetak</span>
          </button>
        </div>
      </div>

      {isArchivedClosedDay && closedSessionForDate && (
        <div className="bg-amber-950/40 border border-amber-500/50 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
          <div className="flex items-center gap-2 text-amber-200">
            <Lock className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              <strong>ARSIP PRODUKSI DITUTUP ({formatDateIdShort(selectedDate)}):</strong> Halaman ini sudah ditutup melalui Tutup Jalur Produksi oleh{' '}
              <strong>{closedSessionForDate.closedBy}</strong> dan berstatus Arsip (hanya baca, tetap bisa Export Excel &amp; Cetak).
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

      {/* =====================================================================
          LEMBAR KERJA EXCEL — JADWAL DAN REALISASI (KERTAS PUTIH RAPIH)
      ===================================================================== */}
      <div className="flex-1 min-h-0 overflow-auto bg-[#0c1424] border border-slate-800 rounded-lg p-4">
        <div className={`mx-auto ${qcSampleMode ? 'max-w-[1640px] min-w-[1260px]' : 'max-w-[1440px] min-w-[1060px]'} bg-white text-slate-950 rounded shadow-2xl border border-slate-300 select-text overflow-hidden`}>
          <div className="min-w-0 w-full">
          {/* Excel-style faint worksheet grid container */}
          <div className="px-6 py-5 bg-white">
            {/* BARIS 1–2: NAMA PERUSAHAAN & SITE (DAPAT DIKLIK UNTUK EDIT) */}
            <div className="flex flex-col gap-0.5 border-b border-slate-200 pb-2">
              <input
                type="text"
                disabled={isArchivedClosedDay || readOnly}
                value={headerConfig.companyName}
                onChange={(e) =>
                  onUpdateHeaderConfig({ ...headerConfig, companyName: e.target.value })
                }
                placeholder="NAMA PERUSAHAAN..."
                className="w-full max-w-md text-[15px] font-extrabold tracking-wide text-black uppercase bg-transparent hover:bg-slate-50 focus:bg-sky-50/70 focus:outline focus:outline-1 focus:outline-sky-500 rounded-sm px-1 -ml-1 py-0.5 transition-colors disabled:hover:bg-transparent"
                title="Klik untuk mengubah nama perusahaan"
              />
              <input
                type="text"
                disabled={isArchivedClosedDay || readOnly}
                value={headerConfig.siteName}
                onChange={(e) =>
                  onUpdateHeaderConfig({ ...headerConfig, siteName: e.target.value })
                }
                placeholder="Nama site batching plant..."
                className="w-full max-w-md text-[13px] italic text-slate-900 bg-transparent hover:bg-slate-50 focus:bg-sky-50/70 focus:outline focus:outline-1 focus:outline-sky-500 rounded-sm px-1 -ml-1 py-0.5 transition-colors disabled:hover:bg-transparent"
                title="Klik untuk mengubah nama site batching plant"
              />
            </div>

            {/* BARIS 3: JUDUL TENGAH "JADWAL DAN REALISASI" */}
            <div className="py-2 text-center border-b border-slate-200">
              <h2 className="text-[16px] font-extrabold tracking-wider text-black uppercase">
                JADWAL DAN REALISASI
              </h2>
            </div>

            {/* BARIS 4: TANGGAL OPERASIONAL */}
            <div className="pt-3 pb-1.5 flex items-center justify-between text-[13px] text-slate-900">
              <div className="font-medium">
                Tanggal, <span className="font-semibold">{formatDateIdLong(selectedDate)}</span>
              </div>
              <div className="text-[11px] text-slate-500">
                {selectedProjectFilter === 'ALL'
                  ? `Menampilkan semua proyek (${sheetRows.length} jadwal)`
                  : `Filter Proyek: ${groupNameById[selectedProjectFilter] || '-'} (${sheetRows.length} jadwal)`}
              </div>
            </div>

            {/* TABEL UTAMA GAYA EXCEL (10 KOLOM DENGAN DOUBLE BOTTOM BORDER DI HEADER) */}
            <table className="w-full border-collapse border-[1.5px] border-black text-[12.5px]">
              <thead>
                <tr className="bg-slate-50/90 text-black font-bold text-[12px] tracking-wide">
                  <th className="border border-black border-b-[3px] border-b-double px-2 py-2 text-center w-[46px]">
                    NO
                  </th>
                  <th className="border border-black border-b-[3px] border-b-double px-2 py-2 text-center w-[96px]">
                    PROYEK
                  </th>
                  <th className="border border-black border-b-[3px] border-b-double px-2.5 py-2 text-center w-[15%]">
                    KONTRAKTOR
                  </th>
                  <th className="border border-black border-b-[3px] border-b-double px-2.5 py-2 text-center w-[19%]">
                    LOKASI COR
                  </th>
                  <th className="border border-black border-b-[3px] border-b-double px-2 py-1.5 text-center w-[78px] leading-tight">
                    MUTU
                    <br />
                    BETON
                  </th>
                  <th className="border border-black border-b-[3px] border-b-double px-2 py-2 text-center w-[76px]">
                    SLUMP
                  </th>
                  <th className="border border-black border-b-[3px] border-b-double px-2 py-2 text-center w-[86px]">
                    REQUEST
                  </th>
                  <th className="border border-black border-b-[3px] border-b-double px-2 py-2 text-center w-[90px]">
                    REALISASI
                  </th>
                  <th className="border border-black border-b-[3px] border-b-double px-2 py-2 text-center w-[80px]">
                    DEVIASI
                  </th>
                  {qcSampleMode && (
                    <>
                      <th className="border border-black border-b-[3px] border-b-double px-2 py-1.5 text-center w-[98px] leading-tight bg-teal-50 text-teal-950">
                        JUMLAH SAMPLE
                        <br />
                        (PCS)
                      </th>
                      <th className="border border-black border-b-[3px] border-b-double px-2.5 py-2 text-center min-w-[185px] bg-teal-50 text-teal-950">
                        PEMBUAT SAMPLE
                      </th>
                    </>
                  )}
                  <th className="border border-black border-b-[3px] border-b-double px-2.5 py-2 text-center min-w-[175px]">
                    KETERANGAN
                  </th>
                </tr>
              </thead>
              <tbody>
                {sheetRows.map((row, idx) => {
                  const hasNums = row.request > 0 || row.realisasi > 0;
                  const devPrefix = row.deviasi > 0 ? '+' : '';
                  const devClass =
                    row.deviasi < 0
                      ? 'text-red-700 font-bold'
                      : row.deviasi > 0
                      ? 'text-emerald-700 font-bold'
                      : 'text-slate-900 font-semibold';
                  const sampleEntry = qcSamplesForDate[row.key];
                  const pembuatNames = qcSampleMode
                    ? parsePembuatSampleNames(sampleEntry?.pembuatSample)
                    : [];

                  return (
                    <tr
                      key={row.key}
                      className={`h-[30px] transition-colors ${
                        row.isRescheduled
                          ? 'bg-amber-50/70 hover:bg-amber-50'
                          : 'bg-white hover:bg-sky-50/40'
                      }`}
                    >
                      <td className="border border-black px-2 py-1 text-center font-mono text-[12px]">
                        {idx + 1}
                      </td>
                      <td className="border border-black px-2 py-1 text-center font-bold text-slate-900">
                        {row.proyek}
                      </td>
                      <td className="border border-black px-2.5 py-1 text-left text-slate-950">
                        {row.kontraktor}
                      </td>
                      <td className="border border-black px-2.5 py-1 text-left text-slate-950">
                        {row.lokasiCor}
                      </td>
                      <td className="border border-black px-2 py-1 text-center font-mono font-bold text-slate-950">
                        {row.mutuBeton}
                      </td>
                      <td className="border border-black px-2 py-1 text-center font-mono text-slate-900">
                        {row.slump}
                      </td>
                      <td className="border border-black px-2.5 py-1 text-right font-mono font-semibold text-slate-950">
                        {row.request > 0 ? formatNumberId(row.request) : ''}
                      </td>
                      <td className="border border-black px-2.5 py-1 text-right font-mono font-semibold text-slate-950">
                        {hasNums ? formatNumberId(row.realisasi) : ''}
                      </td>
                      <td
                        className={`border border-black px-2.5 py-1 text-right font-mono ${devClass}`}
                      >
                        {hasNums ? `${devPrefix}${formatNumberId(row.deviasi)}` : ''}
                      </td>
                      {qcSampleMode && (
                        <>
                          <td className="border border-black p-0 bg-teal-50/35">
                            <input
                              type="number"
                              min={0}
                              step="1"
                              value={sampleEntry?.jumlahSamplePcs ?? ''}
                              onChange={(e) =>
                                onUpdateQcSample?.(row.key, 'jumlahSamplePcs', e.target.value)
                              }
                              placeholder="0"
                              title="Isi jumlah benda uji / sample (pcs) untuk jadwal ini"
                              className="w-full h-full px-2 py-1 text-center font-mono font-bold text-[12.5px] text-teal-950 bg-transparent hover:bg-teal-50/70 focus:bg-teal-50 focus:outline focus:outline-2 focus:outline-teal-500"
                            />
                          </td>
                          <td className="border border-black p-0 bg-teal-50/35">
                            <div className="flex items-center w-full h-full">
                              <input
                                type="text"
                                value={sampleEntry?.pembuatSample ?? ''}
                                onChange={(e) =>
                                  onUpdateQcSample?.(row.key, 'pembuatSample', e.target.value)
                                }
                                placeholder="Nama 1, Nama 2, ..."
                                title="Isi nama pembuat sample (boleh lebih dari 1 orang, pisahkan dengan koma)"
                                className="w-full h-full px-2.5 py-1 text-[12px] font-medium text-teal-950 bg-transparent hover:bg-teal-50/70 focus:bg-teal-50 focus:outline focus:outline-2 focus:outline-teal-500"
                              />
                              {pembuatNames.length > 1 && (
                                <span
                                  className="mr-1.5 shrink-0 px-1.5 py-0.5 rounded bg-teal-100 border border-teal-400/60 text-[10px] font-mono font-bold text-teal-800"
                                  title={`Pembuat sample (${pembuatNames.length} orang): ${pembuatNames.join(', ')}`}
                                >
                                  {pembuatNames.length} org
                                </span>
                              )}
                            </div>
                          </td>
                        </>
                      )}
                      <td className="border border-black p-0">
                        {row.jadwalId ? (
                          <input
                            type="text"
                            disabled={isArchivedClosedDay || readOnly}
                            value={row.keterangan}
                            onChange={(e) =>
                              onUpdateJadwalKeterangan(row.jadwalId!, e.target.value)
                            }
                            placeholder=""
                            className={`w-full h-full px-2.5 py-1 bg-transparent focus:bg-sky-50 focus:outline focus:outline-1 focus:outline-sky-500 text-[12px] ${
                              row.isRescheduled ? 'text-amber-900 font-semibold' : 'text-slate-900'
                            }`}
                          />
                        ) : (
                          <div className="px-2.5 py-1 text-[12px] text-slate-800">
                            {row.keterangan}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}

                {/* Baris kosong gaya lembar kerja Excel agar tampilan selalu rapih dan proporsional */}
                {Array.from({ length: emptyRowCount }).map((_, idx) => (
                  <tr key={`empty-${idx}`} className="h-[30px] bg-white">
                    <td className="border border-black px-2 py-1">&nbsp;</td>
                    <td className="border border-black px-2 py-1">&nbsp;</td>
                    <td className="border border-black px-2 py-1">&nbsp;</td>
                    <td className="border border-black px-2 py-1">&nbsp;</td>
                    <td className="border border-black px-2 py-1">&nbsp;</td>
                    <td className="border border-black px-2 py-1">&nbsp;</td>
                    <td className="border border-black px-2 py-1">&nbsp;</td>
                    <td className="border border-black px-2 py-1">&nbsp;</td>
                    <td className="border border-black px-2 py-1">&nbsp;</td>
                    {qcSampleMode && (
                      <>
                        <td className="border border-black px-2 py-1 bg-teal-50/20">&nbsp;</td>
                        <td className="border border-black px-2 py-1 bg-teal-50/20">&nbsp;</td>
                      </>
                    )}
                    <td className="border border-black px-2 py-1">&nbsp;</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* =================================================================
                BAGIAN BAWAH: RINGKASAN KIRI & MATRIKS "PRODUKSI M³" KANAN
            ================================================================= */}
            <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* KIRI (5 KOLOM): TOTAL REQUEST, REALISASI PENGECORAN, START/FINISH LOADING */}
              <div className="lg:col-span-5">
                <table className="w-full border-collapse text-[12.5px]">
                  <tbody>
                    <tr className="h-[30px]">
                      <td className="border border-slate-300 px-2.5 py-1 font-bold text-black w-[48%] bg-slate-50/70">
                        TOTAL REQUEST
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-center font-bold w-[24px]">
                        :
                      </td>
                      <td className="border border-slate-300 px-2.5 py-1 font-mono font-extrabold text-black">
                        {formatNumberId(totals.totalRequest)} m³
                      </td>
                    </tr>
                    <tr className="h-[30px]">
                      <td className="border border-slate-300 px-2.5 py-1 font-bold text-black bg-slate-50/70">
                        REALISASI PENGECORAN
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-center font-bold">
                        :
                      </td>
                      <td className="border border-slate-300 px-2.5 py-1 font-mono font-extrabold text-emerald-800">
                        <div className="flex items-center justify-between gap-2">
                          <span>{formatNumberId(totals.totalRealisasi)} m³</span>
                          {totals.totalRequest > 0 && (
                            <span className="text-[11px] font-semibold text-slate-600">
                              ({totals.pct}%)
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                    {qcSampleMode && (
                      <tr className="h-[30px]">
                        <td className="border border-slate-300 px-2.5 py-1 font-bold text-teal-950 bg-teal-50/80">
                          TOTAL SAMPLE QC
                        </td>
                        <td className="border border-slate-300 px-2 py-1 text-center font-bold bg-teal-50/40">
                          :
                        </td>
                        <td className="border border-slate-300 px-2.5 py-1 font-mono font-extrabold text-teal-900 bg-teal-50/40">
                          {formatNumberId(totals.totalSamplePcs)} pcs
                        </td>
                      </tr>
                    )}
                    <tr className="h-[30px]">
                      <td className="border border-slate-300 px-2.5 py-1 font-medium text-slate-900 bg-slate-50/40">
                        START LOADING
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-center font-bold">
                        :
                      </td>
                      <td className="border border-slate-300 p-0">
                        <input
                          type="text"
                          disabled={isArchivedClosedDay || readOnly}
                          value={effectiveStartLoading}
                          onChange={(e) =>
                            onUpdateDailyOverride(selectedDate, {
                              ...dailyOverride,
                              startLoading: e.target.value,
                            })
                          }
                          placeholder={`${formatDateIdShort(selectedDate).replace(/-/g, '/')} jam 07.00`}
                          className="w-full h-full px-2.5 py-1 text-[12.5px] font-mono text-slate-900 bg-transparent hover:bg-slate-50 focus:bg-sky-50 focus:outline focus:outline-1 focus:outline-sky-500 disabled:hover:bg-transparent"
                        />
                      </td>
                    </tr>
                    <tr className="h-[30px]">
                      <td className="border border-slate-300 px-2.5 py-1 font-medium text-slate-900 bg-slate-50/40">
                        FINISH LOADING
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-center font-bold">
                        :
                      </td>
                      <td className="border border-slate-300 p-0">
                        <input
                          type="text"
                          disabled={isArchivedClosedDay || readOnly}
                          value={effectiveFinishLoading}
                          onChange={(e) =>
                            onUpdateDailyOverride(selectedDate, {
                              ...dailyOverride,
                              finishLoading: e.target.value,
                            })
                          }
                          placeholder={`${formatDateIdShort(selectedDate).replace(/-/g, '/')} jam 23.30`}
                          className="w-full h-full px-2.5 py-1 text-[12.5px] font-mono text-slate-900 bg-transparent hover:bg-slate-50 focus:bg-sky-50 focus:outline focus:outline-1 focus:outline-sky-500 disabled:hover:bg-transparent"
                        />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* KANAN (7 KOLOM): MATRIKS PRODUKSI M³ (MUTU × BP#1, BP#2, BP#3...) */}
              <div className="lg:col-span-7">
                <table className="w-full border-collapse text-[12.5px]">
                  <thead>
                    <tr className="h-[30px]">
                      <th
                        colSpan={visibleBps.length + 2}
                        className="border border-slate-300 bg-slate-100/90 px-3 py-1 text-center font-extrabold tracking-wide text-black uppercase"
                      >
                        PRODUKSI M³
                      </th>
                    </tr>
                    <tr className="h-[30px] bg-slate-50 text-black font-bold">
                      <th className="border border-slate-300 px-2.5 py-1 text-left w-[110px]">
                        MUTU
                      </th>
                      {visibleBps.map((bp, idx) => (
                        <th
                          key={bp.id}
                          className="border border-slate-300 px-2.5 py-1 text-right font-mono"
                        >
                          {formatBpCode(bp, idx)}
                        </th>
                      ))}
                      <th className="border border-slate-300 px-2.5 py-1 text-right bg-slate-100/80 w-[105px]">
                        JUMLAH
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {matrixMutuList.map((mutu) => {
                      const rowSum = visibleBps.reduce(
                        (acc, bp) => acc + getCellProductionNum(mutu, bp.id),
                        0
                      );
                      return (
                        <tr key={mutu} className="h-[29px] hover:bg-sky-50/40">
                          <td className="border border-slate-300 px-2.5 py-1 font-mono font-bold text-slate-950 bg-slate-50/40">
                            {mutu}
                          </td>
                          {visibleBps.map((bp) => (
                            <td key={bp.id} className="border border-slate-300 p-0">
                              <input
                                type="text"
                                inputMode="decimal"
                                disabled={isArchivedClosedDay || readOnly}
                                value={getCellProductionRaw(mutu, bp.id)}
                                onChange={(e) =>
                                  handleBpMutuCellChange(mutu, bp.id, e.target.value)
                                }
                                className="w-full h-full px-2.5 py-1 text-right font-mono text-[12.5px] text-slate-950 bg-transparent hover:bg-slate-50 focus:bg-sky-50 focus:outline focus:outline-1 focus:outline-sky-500 disabled:hover:bg-transparent"
                                title={`Produksi ${mutu} di ${bp.label} (otomatis dari HMI atau ketik manual)`}
                              />
                            </td>
                          ))}
                          <td className="border border-slate-300 px-2.5 py-1 text-right font-mono font-bold text-slate-900 bg-slate-50/60">
                            {formatNumberId(rowSum)}
                          </td>
                        </tr>
                      );
                    })}

                    {/* BARIS TOTAL TEBAL */}
                    <tr className="h-[31px] bg-slate-100/90 font-extrabold text-black">
                      <td className="border border-slate-400 border-t-2 border-t-black px-2.5 py-1">
                        TOTAL
                      </td>
                      {visibleBps.map((bp) => (
                        <td
                          key={bp.id}
                          className="border border-slate-400 border-t-2 border-t-black px-2.5 py-1 text-right font-mono"
                        >
                          {formatNumberId(bpColumnTotals.totalsByBp[bp.id] || 0)}
                        </td>
                      ))}
                      <td className="border border-slate-400 border-t-2 border-t-black px-2.5 py-1 text-right font-mono text-emerald-900">
                        {formatNumberId(bpColumnTotals.grandTotal)}
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* Kontrol mini tambah mutu & reset otomatis di bawah matriks */}
                {!readOnly && !isArchivedClosedDay && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      list="ticketing-mutu-list"
                      value={newMutuDraft}
                      onChange={(e) => setNewMutuDraft(e.target.value.toUpperCase())}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddMatrixMutu();
                        }
                      }}
                      placeholder="Tambah mutu (mis. K350)..."
                      className="w-40 border border-slate-300 focus:border-sky-500 rounded px-2 py-1 text-[11px] font-mono text-slate-900 outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddMatrixMutu}
                      className="px-2 py-1 rounded bg-slate-200 hover:bg-slate-300 text-slate-900 font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Mutu</span>
                    </button>
                  </div>

                  {hasManualOverrides && (
                    <button
                      type="button"
                      onClick={handleResetDailyOverrides}
                      className="px-2 py-1 rounded border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                      title="Kembalikan angka Start/Finish Loading & Produksi M³ ke perhitungan otomatis HMI"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Sinkron Ulang Otomatis</span>
                    </button>
                  )}
                </div>
                )}
              </div>
            </div>
          </div>
          </div>
        </div>
      </div>
        </>
      )}
    </div>
  );
};
