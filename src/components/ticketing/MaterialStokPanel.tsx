import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Download,
  FileSpreadsheet,
  History,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Scale,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  BpEndpointConfig,
  MaterialConversionConfig,
  MaterialDailySheet,
  MaterialStockTriplet,
  MaterialUsageRow,
  OperatorDeviationRow,
  ProductionCloseSession,
  RealisasiSheetHeaderConfig,
  StockOpnameRecord,
  StockOpnameState,
  createEmptyMaterialDailySheet,
  createEmptyMaterialUsageRow,
  formatDateIdLong,
  formatDateIdShort,
  formatNumberId,
  getTodayOperationalDate,
  normalizeHmiMutuBeton,
  shiftIsoDate,
} from '../../lib/ticketingStore';
import { HmiSyncedDayAggregate } from '../../lib/hmiLanSync';
import { MaterialConversionModal } from './MaterialConversionModal';
import { StockOpnameSubPage } from './StockOpnameSubPage';

interface MaterialStokPanelProps {
  selectedDate: string;
  onSelectDate: (isoDate: string) => void;
  activeOperationalDate?: string;
  closedSessionByDate?: Record<string, ProductionCloseSession>;
  plantEndpoints: BpEndpointConfig[];
  headerConfig: RealisasiSheetHeaderConfig;
  conversionConfig: MaterialConversionConfig;
  onSaveConversionConfig: (next: MaterialConversionConfig) => void;
  sheetsMap: Record<string, MaterialDailySheet>;
  onUpdateSheet: (date: string, nextSheet: MaterialDailySheet) => void;
  opnameState: StockOpnameState;
  onChangeOpnameState: (next: StockOpnameState) => void;
  onSaveOpname: () => void;
  onApplyOpnameToSheet: (
    record: StockOpnameRecord,
    nextOpnameState: StockOpnameState,
    options?: { unchanged?: boolean }
  ) => void;
  hasUnsavedOpname: boolean;
  hmiSyncData?: HmiSyncedDayAggregate | null;
  isSyncingHmi?: boolean;
  onSyncFromHmi?: () => void;
  onSave: () => void;
  hasUnsavedChanges: boolean;
  lastSavedAt: string | null;
  readOnly?: boolean;
}

const parseNum = (raw: string | undefined): number => {
  if (!raw) return 0;
  const cleaned = raw.trim().replace(',', '.');
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
};

const round2 = (n: number): number => Math.round(n * 100) / 100;
const round1 = (n: number): number => Math.round(n * 10) / 10;

const formatSignedNum = (n: number): string => {
  const r = round1(n);
  if (r === 0 || Object.is(r, -0)) return '0';
  return `${r > 0 ? '+' : ''}${formatNumberId(r)}`;
};

const formatSignedPct = (n: number | null): string => {
  if (n === null || !Number.isFinite(n)) return '';
  const r = round1(n);
  if (r === 0 || Object.is(r, -0)) return '0%';
  return `${r > 0 ? '+' : ''}${formatNumberId(r)}%`;
};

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

const formatBpCode = (bp: BpEndpointConfig, idx: number): string => {
  const m = bp.id.match(/(\d+)/) || bp.label.match(/(\d+)/);
  return `BP#${m ? m[1] : idx + 1}`;
};

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const calcMaterialDeviation = (jobMix: number, aktual: number) => {
  if (jobMix <= 0 && aktual <= 0) {
    return { hasData: false, kg: 0, pct: null as number | null };
  }
  const kg = round1(aktual - jobMix);
  const pct = jobMix > 0 ? round1(((aktual - jobMix) / jobMix) * 100) : null;
  return { hasData: true, kg, pct };
};

const computeSheetStockSummary = (
  sheet: MaterialDailySheet,
  conversion: MaterialConversionConfig
) => {
  let totalVolume = 0;
  let jmPasir = 0;
  let jmBatu = 0;
  let jmSemen = 0;
  let jmAir = 0;
  let akPasir = 0;
  let akBatu = 0;
  let akSemen = 0;
  let akAir = 0;

  for (const r of sheet.usageRows) {
    totalVolume += parseNum(r.volume);
    jmPasir += parseNum(r.jobMixPasir);
    jmBatu += parseNum(r.jobMixBatu);
    jmSemen += parseNum(r.jobMixSemen);
    jmAir += parseNum(r.jobMixAir);
    akPasir += parseNum(r.aktualPasir);
    akBatu += parseNum(r.aktualBatu);
    akSemen += parseNum(r.aktualSemen);
    akAir += parseNum(r.aktualAir);
  }

  const pasirDiv = conversion.pasirKgPerM3 > 0 ? conversion.pasirKgPerM3 : 1400;
  const batuDiv = conversion.batuKgPerM3 > 0 ? conversion.batuKgPerM3 : 1350;

  // Kartu Stok pemakaian berdasarkan Job Mix (jika Job Mix 0 & Aktual > 0, ikut Aktual agar tetap terbaca)
  const baseKartuPasirKg = jmPasir > 0 ? jmPasir : akPasir;
  const baseKartuBatuKg = jmBatu > 0 ? jmBatu : akBatu;
  const baseKartuSemenKg = jmSemen > 0 ? jmSemen : akSemen;

  const autoPemakaianKartu = {
    pasirM3: round2(baseKartuPasirKg / pasirDiv),
    batuM3: round2(baseKartuBatuKg / batuDiv),
    semenKg: round1(baseKartuSemenKg),
  };

  const autoPemakaianAktual = {
    pasirM3: round2(akPasir / pasirDiv),
    batuM3: round2(akBatu / batuDiv),
    semenKg: round1(akSemen),
  };

  const pemakaianKartu = {
    pasirM3:
      sheet.pemakaianKartuOverride?.pasirM3 !== undefined
        ? parseNum(sheet.pemakaianKartuOverride.pasirM3)
        : autoPemakaianKartu.pasirM3,
    batuM3:
      sheet.pemakaianKartuOverride?.batuM3 !== undefined
        ? parseNum(sheet.pemakaianKartuOverride.batuM3)
        : autoPemakaianKartu.batuM3,
    semenKg:
      sheet.pemakaianKartuOverride?.semenKg !== undefined
        ? parseNum(sheet.pemakaianKartuOverride.semenKg)
        : autoPemakaianKartu.semenKg,
  };

  const pemakaianAktual = {
    pasirM3:
      sheet.pemakaianAktualOverride?.pasirM3 !== undefined
        ? parseNum(sheet.pemakaianAktualOverride.pasirM3)
        : autoPemakaianAktual.pasirM3,
    batuM3:
      sheet.pemakaianAktualOverride?.batuM3 !== undefined
        ? parseNum(sheet.pemakaianAktualOverride.batuM3)
        : autoPemakaianAktual.batuM3,
    semenKg:
      sheet.pemakaianAktualOverride?.semenKg !== undefined
        ? parseNum(sheet.pemakaianAktualOverride.semenKg)
        : autoPemakaianAktual.semenKg,
  };

  let pemasukanPasir = 0;
  let pemasukanBatu = 0;
  let pemasukanSemen = 0;
  for (const p of sheet.pemasukanRows) {
    pemasukanPasir += parseNum(p.pasirM3);
    pemasukanBatu += parseNum(p.batuM3);
    pemasukanSemen += parseNum(p.semenKg);
  }
  const pemasukanTotal = {
    pasirM3: round2(pemasukanPasir),
    batuM3: round2(pemasukanBatu),
    semenKg: round1(pemasukanSemen),
  };

  const stokAwalKartu = {
    pasirM3: parseNum(sheet.stokAwalKartu.pasirM3),
    batuM3: parseNum(sheet.stokAwalKartu.batuM3),
    semenKg: parseNum(sheet.stokAwalKartu.semenKg),
  };

  const stokAwalAktual = {
    pasirM3: parseNum(sheet.stokAwalAktual.pasirM3),
    batuM3: parseNum(sheet.stokAwalAktual.batuM3),
    semenKg: parseNum(sheet.stokAwalAktual.semenKg),
  };

  const stokAkhirKartu = {
    pasirM3: round2(stokAwalKartu.pasirM3 + pemasukanTotal.pasirM3 - pemakaianKartu.pasirM3),
    batuM3: round2(stokAwalKartu.batuM3 + pemasukanTotal.batuM3 - pemakaianKartu.batuM3),
    semenKg: round1(stokAwalKartu.semenKg + pemasukanTotal.semenKg - pemakaianKartu.semenKg),
  };

  const autoStokAkhirAktual = {
    pasirM3: round2(stokAwalAktual.pasirM3 + pemasukanTotal.pasirM3 - pemakaianAktual.pasirM3),
    batuM3: round2(stokAwalAktual.batuM3 + pemasukanTotal.batuM3 - pemakaianAktual.batuM3),
    semenKg: round1(stokAwalAktual.semenKg + pemasukanTotal.semenKg - pemakaianAktual.semenKg),
  };

  const stokAkhirAktual = {
    pasirM3:
      sheet.stokAkhirAktualOverride?.pasirM3 !== undefined
        ? parseNum(sheet.stokAkhirAktualOverride.pasirM3)
        : autoStokAkhirAktual.pasirM3,
    batuM3:
      sheet.stokAkhirAktualOverride?.batuM3 !== undefined
        ? parseNum(sheet.stokAkhirAktualOverride.batuM3)
        : autoStokAkhirAktual.batuM3,
    semenKg:
      sheet.stokAkhirAktualOverride?.semenKg !== undefined
        ? parseNum(sheet.stokAkhirAktualOverride.semenKg)
        : autoStokAkhirAktual.semenKg,
  };

  return {
    totalVolume: round2(totalVolume),
    jmPasir: round1(jmPasir),
    jmBatu: round1(jmBatu),
    jmSemen: round1(jmSemen),
    jmAir: round1(jmAir),
    akPasir: round1(akPasir),
    akBatu: round1(akBatu),
    akSemen: round1(akSemen),
    akAir: round1(akAir),
    autoPemakaianKartu,
    autoPemakaianAktual,
    pemakaianKartu,
    pemakaianAktual,
    pemasukanTotal,
    stokAkhirKartu,
    autoStokAkhirAktual,
    stokAkhirAktual,
  };
};

export const MaterialStokPanel: React.FC<MaterialStokPanelProps> = ({
  selectedDate,
  onSelectDate,
  activeOperationalDate,
  closedSessionByDate = {},
  plantEndpoints,
  headerConfig,
  conversionConfig,
  onSaveConversionConfig,
  sheetsMap,
  onUpdateSheet,
  opnameState,
  onChangeOpnameState,
  onSaveOpname,
  onApplyOpnameToSheet,
  hasUnsavedOpname,
  hmiSyncData,
  isSyncingHmi = false,
  onSyncFromHmi,
  onSave,
  hasUnsavedChanges,
  lastSavedAt,
  readOnly = false,
}) => {
  const [activeSubPage, setActiveSubPage] = useState<'worksheet' | 'opname'>('worksheet');
  const [isConversionModalOpen, setIsConversionModalOpen] = useState(false);
  const [allowArchivedEdit, setAllowArchivedEdit] = useState(false);

  useEffect(() => {
    setAllowArchivedEdit(false);
  }, [selectedDate]);

  const todayDate = getTodayOperationalDate();
  const effectiveActiveDate = activeOperationalDate || todayDate;
  const isToday = selectedDate === effectiveActiveDate;
  const closedSessionForDate = closedSessionByDate[selectedDate];
  const isArchivedClosedDay = Boolean(closedSessionForDate);
  const isSheetLockedReadOnly = readOnly || (isArchivedClosedDay && !allowArchivedEdit);

  const visibleBps = useMemo(() => {
    if (plantEndpoints.length > 0) return plantEndpoints;
    return [
      { id: 'BP1', label: 'BP 1', host: '', port: 3001, enabled: true },
      { id: 'BP2', label: 'BP 2', host: '', port: 3001, enabled: true },
      { id: 'BP3', label: 'BP 3', host: '', port: 3001, enabled: true },
    ];
  }, [plantEndpoints]);

  const bpIds = useMemo(() => visibleBps.map((b) => b.id), [visibleBps]);

  // Lembar kerja aktif untuk tanggal terpilih (pastikan setiap BP yang dikonfigurasi punya baris)
  const currentSheet = useMemo<MaterialDailySheet>(() => {
    const existing = sheetsMap[selectedDate];
    if (!existing) {
      return createEmptyMaterialDailySheet(selectedDate, bpIds);
    }
    const existingBps = new Set(existing.usageRows.map((r) => r.bpId));
    const missingRows: MaterialUsageRow[] = [];
    bpIds.forEach((bpId) => {
      if (!existingBps.has(bpId)) {
        for (let i = 0; i < 4; i++) {
          missingRows.push(createEmptyMaterialUsageRow(bpId, `-m${i}`));
        }
      }
    });
    if (missingRows.length === 0) return existing;
    return {
      ...existing,
      usageRows: [...existing.usageRows, ...missingRows],
    };
  }, [sheetsMap, selectedDate, bpIds]);

  const archivedDates = useMemo(() => {
    const set = new Set<string>(Object.keys(sheetsMap));
    for (const d of Object.keys(closedSessionByDate)) {
      set.add(d);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [sheetsMap, closedSessionByDate]);

  const prevDate = shiftIsoDate(selectedDate, -1);
  const hasPrevDaySheet = Boolean(sheetsMap[prevDate]);

  const commitSheet = (updater: (prev: MaterialDailySheet) => MaterialDailySheet) => {
    const next = updater(currentSheet);
    onUpdateSheet(selectedDate, next);
  };

  // Grouping baris tabel atas per BP
  const rowsByBp = useMemo(() => {
    const map: Record<string, MaterialUsageRow[]> = {};
    for (const bp of visibleBps) map[bp.id] = [];
    for (const row of currentSheet.usageRows) {
      if (!map[row.bpId]) map[row.bpId] = [];
      map[row.bpId].push(row);
    }
    return map;
  }, [visibleBps, currentSheet.usageRows]);

  // Ringkasan angka atas + konversi + stok akhir
  const summary = useMemo(
    () => computeSheetStockSummary(currentSheet, conversionConfig),
    [currentSheet, conversionConfig]
  );

  // Rata-rata deviasi per BP diluar pemakaian air (Pasir, Batu, Semen)
  const avgDeviationByBp = useMemo(() => {
    const map: Record<
      string,
      { pasirPct: number | null; batuPct: number | null; semenPct: number | null; overallPct: number | null }
    > = {};

    for (const bp of visibleBps) {
      const bpRows = rowsByBp[bp.id] || [];
      let jmP = 0, akP = 0, jmB = 0, akB = 0, jmS = 0, akS = 0;
      for (const r of bpRows) {
        jmP += parseNum(r.jobMixPasir);
        akP += parseNum(r.aktualPasir);
        jmB += parseNum(r.jobMixBatu);
        akB += parseNum(r.aktualBatu);
        jmS += parseNum(r.jobMixSemen);
        akS += parseNum(r.aktualSemen);
      }
      const pasirPct = jmP > 0 ? round1(((akP - jmP) / jmP) * 100) : null;
      const batuPct = jmB > 0 ? round1(((akB - jmB) / jmB) * 100) : null;
      const semenPct = jmS > 0 ? round1(((akS - jmS) / jmS) * 100) : null;

      const validPcts = [pasirPct, batuPct, semenPct].filter((v): v is number => v !== null);
      const overallPct =
        validPcts.length > 0
          ? round1(validPcts.reduce((acc, v) => acc + v, 0) / validPcts.length)
          : null;

      map[bp.id] = { pasirPct, batuPct, semenPct, overallPct };
    }
    return map;
  }, [visibleBps, rowsByBp]);

  // Handlers
  const updateUsageCell = <K extends keyof MaterialUsageRow>(
    rowId: string,
    field: K,
    value: MaterialUsageRow[K]
  ) => {
    commitSheet((prev) => ({
      ...prev,
      usageRows: prev.usageRows.map((r) => (r.id === rowId ? { ...r, [field]: value } : r)),
    }));
  };

  const handleAddRowToBp = (bpId: string) => {
    commitSheet((prev) => ({
      ...prev,
      usageRows: [...prev.usageRows, createEmptyMaterialUsageRow(bpId)],
    }));
  };

  const updateOperatorRow = <K extends keyof OperatorDeviationRow>(
    id: string,
    field: K,
    value: OperatorDeviationRow[K]
  ) => {
    commitSheet((prev) => ({
      ...prev,
      operators: prev.operators.map((op) => (op.id === id ? { ...op, [field]: value } : op)),
    }));
  };

  const handleAddOperator = () => {
    commitSheet((prev) => ({
      ...prev,
      operators: [
        ...prev.operators,
        { id: `OP-${Date.now().toString(36)}`, nama: '', bpId: '', deviasiPct: '' },
      ],
    }));
  };

  const handleDeleteOperator = (id: string) => {
    commitSheet((prev) => ({
      ...prev,
      operators: prev.operators.filter((op) => op.id !== id),
    }));
  };

  const updateStokAwal = (
    kind: 'stokAwalKartu' | 'stokAwalAktual',
    field: keyof MaterialStockTriplet,
    value: string
  ) => {
    commitSheet((prev) => ({
      ...prev,
      [kind]: { ...prev[kind], [field]: value },
    }));
  };

  const handleCopyKartuToAktualAwal = () => {
    commitSheet((prev) => ({
      ...prev,
      stokAwalAktual: { ...prev.stokAwalKartu },
    }));
  };

  const handleCarryOverFromYesterday = () => {
    const prevSheet = sheetsMap[prevDate];
    if (!prevSheet) return;
    const prevSummary = computeSheetStockSummary(prevSheet, conversionConfig);
    commitSheet((prev) => ({
      ...prev,
      stokAwalKartu: {
        pasirM3: formatNumberId(prevSummary.stokAkhirKartu.pasirM3),
        batuM3: formatNumberId(prevSummary.stokAkhirKartu.batuM3),
        semenKg: formatNumberId(prevSummary.stokAkhirKartu.semenKg),
      },
      stokAwalAktual: {
        pasirM3: formatNumberId(prevSummary.stokAkhirAktual.pasirM3),
        batuM3: formatNumberId(prevSummary.stokAkhirAktual.batuM3),
        semenKg: formatNumberId(prevSummary.stokAkhirAktual.semenKg),
      },
    }));
  };

  const updatePemasukanCell = (
    id: string,
    field: keyof MaterialStockTriplet,
    value: string
  ) => {
    commitSheet((prev) => ({
      ...prev,
      pemasukanRows: prev.pemasukanRows.map((p) => (p.id === id ? { ...p, [field]: value } : p)),
    }));
  };

  const updatePemakaianOverride = (
    kind: 'pemakaianKartuOverride' | 'pemakaianAktualOverride',
    field: keyof MaterialStockTriplet,
    value: string
  ) => {
    commitSheet((prev) => ({
      ...prev,
      [kind]: { ...(prev[kind] || {}), [field]: value },
    }));
  };

  const handleResetPemakaianOverrides = () => {
    commitSheet((prev) => ({
      ...prev,
      pemakaianKartuOverride: undefined,
      pemakaianAktualOverride: undefined,
    }));
  };

  const updateStokAkhirAktualOverride = (field: keyof MaterialStockTriplet, value: string) => {
    commitSheet((prev) => ({
      ...prev,
      stokAkhirAktualOverride: { ...(prev.stokAkhirAktualOverride || {}), [field]: value },
    }));
  };

  const handleResetStokAkhirOverride = () => {
    commitSheet((prev) => ({
      ...prev,
      stokAkhirAktualOverride: undefined,
    }));
  };

  const hasPemakaianOverride =
    Boolean(currentSheet.pemakaianKartuOverride && Object.keys(currentSheet.pemakaianKartuOverride).length > 0) ||
    Boolean(currentSheet.pemakaianAktualOverride && Object.keys(currentSheet.pemakaianAktualOverride).length > 0);

  const hasStokAkhirOverride = Boolean(
    currentSheet.stokAkhirAktualOverride && Object.keys(currentSheet.stokAkhirAktualOverride).length > 0
  );

  // Total deviasi baris footer tabel atas
  const totalDevPasir = calcMaterialDeviation(summary.jmPasir, summary.akPasir);
  const totalDevBatu = calcMaterialDeviation(summary.jmBatu, summary.akBatu);
  const totalDevSemen = calcMaterialDeviation(summary.jmSemen, summary.akSemen);
  const totalDevAir = calcMaterialDeviation(summary.jmAir, summary.akAir);

  const getOperatorDisplayPct = (op: OperatorDeviationRow): string => {
    if (op.deviasiPct.trim() !== '') {
      const cleaned = op.deviasiPct.trim();
      return cleaned.endsWith('%') ? cleaned : `${cleaned}%`;
    }
    if (op.bpId && avgDeviationByBp[op.bpId]?.overallPct !== null) {
      return formatSignedPct(avgDeviationByBp[op.bpId].overallPct);
    }
    return '';
  };

  // =====================================================================
  // EXPORT EXCEL (.xls) & CETAK A4 LANDSCAPE (LEBAR ATAS = LEBAR BAWAH)
  // =====================================================================
  const buildPrintableHtml = (forExcel: boolean): string => {
    const bpTableRowsHtml = visibleBps
      .map((bp, bpIdx) => {
        const bpCode = formatBpCode(bp, bpIdx);
        const bpRows = rowsByBp[bp.id] || [];
        return bpRows
          .map((row, rowIdx) => {
            const devP = calcMaterialDeviation(parseNum(row.jobMixPasir), parseNum(row.aktualPasir));
            const devB = calcMaterialDeviation(parseNum(row.jobMixBatu), parseNum(row.aktualBatu));
            const devS = calcMaterialDeviation(parseNum(row.jobMixSemen), parseNum(row.aktualSemen));
            const devA = calcMaterialDeviation(parseNum(row.jobMixAir), parseNum(row.aktualAir));
            return `<tr>
              ${rowIdx === 0 ? `<td rowspan="${bpRows.length}" class="c bold">${escapeHtml(bpCode)}</td>` : ''}
              <td class="c bold">${escapeHtml(row.mutuBeton)}</td>
              <td class="r">${escapeHtml(row.volume)}</td>
              <td class="r">${escapeHtml(row.jobMixPasir)}</td>
              <td class="r">${escapeHtml(row.jobMixBatu)}</td>
              <td class="r">${escapeHtml(row.jobMixSemen)}</td>
              <td class="r">${escapeHtml(row.jobMixAir)}</td>
              <td class="r">${escapeHtml(row.aktualPasir)}</td>
              <td class="r">${escapeHtml(row.aktualBatu)}</td>
              <td class="r">${escapeHtml(row.aktualSemen)}</td>
              <td class="r">${escapeHtml(row.aktualAir)}</td>
              <td class="r">${devP.hasData ? formatSignedNum(devP.kg) : ''}</td>
              <td class="r">${devP.hasData ? formatSignedPct(devP.pct) : ''}</td>
              <td class="r">${devB.hasData ? formatSignedNum(devB.kg) : ''}</td>
              <td class="r">${devB.hasData ? formatSignedPct(devB.pct) : ''}</td>
              <td class="r">${devS.hasData ? formatSignedNum(devS.kg) : ''}</td>
              <td class="r">${devS.hasData ? formatSignedPct(devS.pct) : ''}</td>
              <td class="r">${devA.hasData ? formatSignedNum(devA.kg) : ''}</td>
              <td class="r">${devA.hasData ? formatSignedPct(devA.pct) : ''}</td>
            </tr>`;
          })
          .join('');
      })
      .join('');

    const avgRowsHtml = visibleBps
      .map((bp, idx) => {
        const d = avgDeviationByBp[bp.id];
        return `<tr>
          <td class="c bold">${escapeHtml(formatBpCode(bp, idx))}</td>
          <td class="c">${d?.pasirPct !== null ? formatSignedPct(d.pasirPct) : '-'}</td>
          <td class="c">${d?.batuPct !== null ? formatSignedPct(d.batuPct) : '-'}</td>
          <td class="c">${d?.semenPct !== null ? formatSignedPct(d.semenPct) : '-'}</td>
        </tr>`;
      })
      .join('');

    const opRowsHtml = currentSheet.operators
      .map((op) => {
        const pct = getOperatorDisplayPct(op);
        return `<tr>
          <td class="bold">${escapeHtml(op.nama || '-')}</td>
          <td class="c">${escapeHtml(pct || '-')}</td>
        </tr>`;
      })
      .join('');

    const pemasukanRowsHtml = currentSheet.pemasukanRows
      .map(
        (p) => `<tr>
          <td class="r">${escapeHtml(p.pasirM3)}</td>
          <td class="r">${escapeHtml(p.batuM3)}</td>
          <td class="r">${escapeHtml(p.semenKg)}</td>
        </tr>`
      )
      .join('');

    return `<!DOCTYPE html>
<html lang="id"${forExcel ? ' xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"' : ''}>
<head>
<meta charset="utf-8" />
<title>Pemasukan, Pemakaian dan Stok Material - ${escapeHtml(formatDateIdShort(selectedDate))}</title>
<style>
  @page { size: A4 landscape; margin: 8mm; }
  body { font-family: Calibri, 'Segoe UI', Arial, sans-serif; color: #000; background: #fff; margin: 0; padding: ${forExcel ? '0' : '12px'}; font-size: 9pt; }
  .company { font-weight: 700; font-size: 11pt; text-transform: uppercase; }
  .site { font-style: italic; font-size: 9.5pt; }
  .title { text-align: center; font-weight: 700; font-size: 12pt; margin: 4px 0 2px 0; text-transform: uppercase; }
  .meta { display: flex; justify-content: space-between; font-size: 9pt; margin-bottom: 6px; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border: 1px solid #000; padding: 3px 4px; font-size: 8.5pt; }
  th { background: #f1f5f9; font-weight: 700; text-align: center; }
  .c { text-align: center; }
  .r { text-align: right; }
  .bold { font-weight: 700; }
  .tot td { background: #f8fafc; font-weight: 700; border-top: 2px solid #000; }
  .section-gap { margin-top: 10px; }
  .layout-tbl { width: 100%; border-collapse: collapse; }
  .layout-tbl > tbody > tr > td { border: none; padding: 0; vertical-align: top; }
  .stok-title { text-align: center; font-weight: 700; font-size: 10.5pt; text-decoration: underline; margin: 12px 0 6px 0; }
</style>
</head>
<body>
  <div style="display:flex;align-items:center;gap:10px;margin-bottom:4px;">
    ${
      headerConfig.logoDataUrl
        ? `<img src="${escapeHtml(headerConfig.logoDataUrl)}" alt="Logo" style="height:38px;width:38px;object-fit:contain;" />`
        : ''
    }
    <div>
      <div class="company">${escapeHtml(headerConfig.companyName)}</div>
      <div class="site">${escapeHtml(headerConfig.siteName)}</div>
    </div>
  </div>
  <div class="title">PEMASUKAN, PEMAKAIAN DAN STOK MATERIAL</div>
  <div class="meta">
    <span>Tanggal, ${escapeHtml(formatDateIdLong(selectedDate))}</span>
    <span>Konversi: Pasir = ${formatNumberId(conversionConfig.pasirKgPerM3)} kg/m³ | Batu = ${formatNumberId(conversionConfig.batuKgPerM3)} kg/m³</span>
  </div>

  <table>
    <thead>
      <tr>
        <th rowspan="3">NAMA BP</th>
        <th rowspan="3">MUTU BETON</th>
        <th rowspan="3">VOLUME</th>
        <th colspan="4">JOB MIX</th>
        <th colspan="4">AKTUAL PEMAKAIAN</th>
        <th colspan="8">DEVIASI</th>
      </tr>
      <tr>
        <th rowspan="2">PASIR</th>
        <th rowspan="2">BATU</th>
        <th rowspan="2">SEMEN</th>
        <th rowspan="2">AIR</th>
        <th rowspan="2">PASIR</th>
        <th rowspan="2">BATU</th>
        <th rowspan="2">SEMEN</th>
        <th rowspan="2">AIR</th>
        <th colspan="2">PASIR</th>
        <th colspan="2">BATU</th>
        <th colspan="2">SEMEN</th>
        <th colspan="2">AIR</th>
      </tr>
      <tr>
        <th>KG</th><th>%</th>
        <th>KG</th><th>%</th>
        <th>KG</th><th>%</th>
        <th>KG</th><th>%</th>
      </tr>
    </thead>
    <tbody>
      ${bpTableRowsHtml}
      <tr class="tot">
        <td colspan="2" class="c">TOTAL</td>
        <td class="r">${formatNumberId(summary.totalVolume)}</td>
        <td class="r">${formatNumberId(summary.jmPasir)}</td>
        <td class="r">${formatNumberId(summary.jmBatu)}</td>
        <td class="r">${formatNumberId(summary.jmSemen)}</td>
        <td class="r">${formatNumberId(summary.jmAir)}</td>
        <td class="r">${formatNumberId(summary.akPasir)}</td>
        <td class="r">${formatNumberId(summary.akBatu)}</td>
        <td class="r">${formatNumberId(summary.akSemen)}</td>
        <td class="r">${formatNumberId(summary.akAir)}</td>
        <td class="r">${totalDevPasir.hasData ? formatSignedNum(totalDevPasir.kg) : ''}</td>
        <td class="r">${totalDevPasir.hasData ? formatSignedPct(totalDevPasir.pct) : ''}</td>
        <td class="r">${totalDevBatu.hasData ? formatSignedNum(totalDevBatu.kg) : ''}</td>
        <td class="r">${totalDevBatu.hasData ? formatSignedPct(totalDevBatu.pct) : ''}</td>
        <td class="r">${totalDevSemen.hasData ? formatSignedNum(totalDevSemen.kg) : ''}</td>
        <td class="r">${totalDevSemen.hasData ? formatSignedPct(totalDevSemen.pct) : ''}</td>
        <td class="r">${totalDevAir.hasData ? formatSignedNum(totalDevAir.kg) : ''}</td>
        <td class="r">${totalDevAir.hasData ? formatSignedPct(totalDevAir.pct) : ''}</td>
      </tr>
    </tbody>
  </table>

  <div class="section-gap">
    <table class="layout-tbl">
      <tbody>
        <tr>
          <td style="width:36%;padding-right:10px;">
            <div class="bold" style="margin-bottom:3px;">RATA - RATA DEVIASI DILUAR PEMAKAIAN AIR</div>
            <table>
              <thead>
                <tr>
                  <th rowspan="2">NAMA BP</th>
                  <th colspan="3">MATERIAL</th>
                </tr>
                <tr>
                  <th>PASIR</th><th>BATU</th><th>SEMEN</th>
                </tr>
              </thead>
              <tbody>${avgRowsHtml}</tbody>
            </table>
          </td>
          <td style="width:28%;padding-right:10px;">
            <div class="bold" style="margin-bottom:3px;">HASIL DEVIASI MASING MASING OPERATOR</div>
            <table>
              <thead>
                <tr><th>NAMA</th><th>DEVIASI %</th></tr>
              </thead>
              <tbody>${opRowsHtml}</tbody>
            </table>
          </td>
          <td style="width:36%;">
            <div class="bold" style="margin-bottom:3px;">KONVERSI PEMAKAIAN HMI (KG → M³)</div>
            <table>
              <thead>
                <tr><th>MATERIAL</th><th>KONVERSI</th><th>JOB MIX</th><th>AKTUAL</th></tr>
              </thead>
              <tbody>
                <tr>
                  <td class="bold">PASIR</td>
                  <td class="r">${formatNumberId(conversionConfig.pasirKgPerM3)} kg/m³</td>
                  <td class="r">${formatNumberId(summary.autoPemakaianKartu.pasirM3)} m³</td>
                  <td class="r bold">${formatNumberId(summary.autoPemakaianAktual.pasirM3)} m³</td>
                </tr>
                <tr>
                  <td class="bold">BATU</td>
                  <td class="r">${formatNumberId(conversionConfig.batuKgPerM3)} kg/m³</td>
                  <td class="r">${formatNumberId(summary.autoPemakaianKartu.batuM3)} m³</td>
                  <td class="r bold">${formatNumberId(summary.autoPemakaianAktual.batuM3)} m³</td>
                </tr>
                <tr>
                  <td class="bold">SEMEN</td>
                  <td class="r">Langsung (kg)</td>
                  <td class="r">${formatNumberId(summary.autoPemakaianKartu.semenKg)} kg</td>
                  <td class="r bold">${formatNumberId(summary.autoPemakaianAktual.semenKg)} kg</td>
                </tr>
              </tbody>
            </table>
          </td>
        </tr>
      </tbody>
    </table>
  </div>

  <div class="stok-title">STOK MATERIAL</div>
  <table class="layout-tbl">
    <tbody>
      <tr>
        <td style="width:50%;padding-right:8px;padding-bottom:8px;">
          <div class="bold" style="margin-bottom:3px;">STOK AWAL</div>
          <table>
            <thead>
              <tr><th colspan="3">KARTU STOK</th><th colspan="3">AKTUAL LAPANGAN</th></tr>
              <tr><th>PASIR M³</th><th>BATU M³</th><th>SEMEN (KG)</th><th>PASIR M³</th><th>BATU M³</th><th>SEMEN (KG)</th></tr>
            </thead>
            <tbody>
              <tr>
                <td class="r">${escapeHtml(currentSheet.stokAwalKartu.pasirM3 || '0')}</td>
                <td class="r">${escapeHtml(currentSheet.stokAwalKartu.batuM3 || '0')}</td>
                <td class="r">${escapeHtml(currentSheet.stokAwalKartu.semenKg || '0')}</td>
                <td class="r">${escapeHtml(currentSheet.stokAwalAktual.pasirM3 || '0')}</td>
                <td class="r">${escapeHtml(currentSheet.stokAwalAktual.batuM3 || '0')}</td>
                <td class="r">${escapeHtml(currentSheet.stokAwalAktual.semenKg || '0')}</td>
              </tr>
            </tbody>
          </table>
        </td>
        <td style="width:50%;padding-bottom:8px;">
          <div class="bold" style="margin-bottom:3px;">PEMASUKAN</div>
          <table>
            <thead>
              <tr><th colspan="3">KARTU STOK</th></tr>
              <tr><th>PASIR M³</th><th>BATU M³</th><th>SEMEN (KG)</th></tr>
            </thead>
            <tbody>
              ${pemasukanRowsHtml}
              <tr class="tot">
                <td class="r">${formatNumberId(summary.pemasukanTotal.pasirM3)}</td>
                <td class="r">${formatNumberId(summary.pemasukanTotal.batuM3)}</td>
                <td class="r">${formatNumberId(summary.pemasukanTotal.semenKg)}</td>
              </tr>
            </tbody>
          </table>
        </td>
      </tr>
      <tr>
        <td style="width:50%;padding-right:8px;">
          <div class="bold" style="margin-bottom:3px;">PEMAKAIAN</div>
          <table>
            <thead>
              <tr><th colspan="3">KARTU STOK</th><th colspan="3">AKTUAL LAPANGAN</th></tr>
              <tr><th>PASIR M³</th><th>BATU M³</th><th>SEMEN (KG)</th><th>PASIR M³</th><th>BATU M³</th><th>SEMEN (KG)</th></tr>
            </thead>
            <tbody>
              <tr>
                <td class="r">${formatNumberId(summary.pemakaianKartu.pasirM3)}</td>
                <td class="r">${formatNumberId(summary.pemakaianKartu.batuM3)}</td>
                <td class="r">${formatNumberId(summary.pemakaianKartu.semenKg)}</td>
                <td class="r">${formatNumberId(summary.pemakaianAktual.pasirM3)}</td>
                <td class="r">${formatNumberId(summary.pemakaianAktual.batuM3)}</td>
                <td class="r">${formatNumberId(summary.pemakaianAktual.semenKg)}</td>
              </tr>
            </tbody>
          </table>
        </td>
        <td style="width:50%;">
          <div class="bold" style="margin-bottom:3px;">STOK AKHIR (STOK AWAL + PEMASUKAN − PEMAKAIAN)</div>
          <table>
            <thead>
              <tr><th colspan="3">KARTU STOK</th><th colspan="3">AKTUAL LAPANGAN</th></tr>
              <tr><th>PASIR M³</th><th>BATU M³</th><th>SEMEN (KG)</th><th>PASIR M³</th><th>BATU M³</th><th>SEMEN (KG)</th></tr>
            </thead>
            <tbody>
              <tr class="tot">
                <td class="r">${formatNumberId(summary.stokAkhirKartu.pasirM3)}</td>
                <td class="r">${formatNumberId(summary.stokAkhirKartu.batuM3)}</td>
                <td class="r">${formatNumberId(summary.stokAkhirKartu.semenKg)}</td>
                <td class="r">${formatNumberId(summary.stokAkhirAktual.pasirM3)}</td>
                <td class="r">${formatNumberId(summary.stokAkhirAktual.batuM3)}</td>
                <td class="r">${formatNumberId(summary.stokAkhirAktual.semenKg)}</td>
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
    const html = buildPrintableHtml(true);
    const blob = new Blob(['\ufeff', html], {
      type: 'application/vnd.ms-excel;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Pemakaian_Material_dan_Stok_${selectedDate}.xls`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handlePrintSheet = () => {
    const html = buildPrintableHtml(false);
    const win = window.open('', '_blank', 'width=1220,height=780');
    if (!win) {
      window.print();
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    window.setTimeout(() => {
      win.print();
    }, 250);
  };

  const devCellColor = (pct: number | null) => {
    if (pct === null) return 'text-slate-700';
    if (Math.abs(pct) > 3) return 'text-red-700 font-bold';
    if (Math.abs(pct) >= 1.5) return 'text-amber-700 font-semibold';
    return 'text-emerald-800 font-semibold';
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
      {/* SUB-HALAMAN SWITCHER: LEMBAR PEMAKAIAN & STOK | RE-SET STOCK / OPNAME */}
      <div className="flex items-center justify-between gap-2 flex-wrap shrink-0">
        <div className="inline-flex items-center gap-1.5 bg-[#0b1222] border border-slate-800 rounded-lg p-1">
          <button
            type="button"
            onClick={() => setActiveSubPage('worksheet')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 cursor-pointer transition-all ${
              activeSubPage === 'worksheet'
                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/60 shadow-sm'
                : 'text-slate-400 hover:text-white border border-transparent'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Pemakaian &amp; Stok Harian</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubPage('opname')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 cursor-pointer transition-all ${
              activeSubPage === 'opname'
                ? 'bg-amber-500/20 text-amber-200 border border-amber-400/60 shadow-sm'
                : 'text-slate-400 hover:text-white border border-transparent'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>Re-set Stock / Opname</span>
            {hasUnsavedOpname && <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />}
          </button>
        </div>

        {activeSubPage === 'opname' && (
          <span className="text-[11px] font-mono text-slate-400">
            Sub-halaman Opname Material — hasil opname dapat langsung diterapkan ke Stok Awal tanggal terpilih
          </span>
        )}
      </div>

      {activeSubPage === 'opname' ? (
        <StockOpnameSubPage
          selectedDate={selectedDate}
          plantEndpoints={visibleBps}
          headerConfig={headerConfig}
          conversionConfig={conversionConfig}
          opnameState={opnameState}
          onChangeOpnameState={onChangeOpnameState}
          onSaveOpname={onSaveOpname}
          onApplyOpnameToSheet={onApplyOpnameToSheet}
          hasUnsavedOpname={hasUnsavedOpname}
          readOnly={readOnly}
        />
      ) : (
        <>
      {/* =====================================================================
          TOOLBAR KONTROL TANGGAL, TOMBOL KONVERSI BATU & PASIR, SIMPAN, CETAK
      ===================================================================== */}
      <div className="bg-[#0b1222] border border-slate-800 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        {/* KIRI: TANGGAL & ARSIP */}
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

          {archivedDates.length > 0 && (
            <div className="inline-flex items-center gap-1.5 bg-slate-950 border border-slate-700/80 rounded-md px-2 py-1">
              <History className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <select
                value={archivedDates.includes(selectedDate) ? selectedDate : ''}
                onChange={(e) => {
                  if (e.target.value) onSelectDate(e.target.value);
                }}
                className="bg-transparent text-[11px] font-mono text-slate-200 outline-none cursor-pointer"
                title="Buka arsip laporan material tanggal lain"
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

          {/* TOMBOL KECIL NILAI KONVERSI BATU & PASIR */}
          {readOnly ? (
            <div className="px-2.5 py-1.5 rounded-md bg-violet-950/50 border border-violet-500/40 text-violet-100 text-xs font-bold inline-flex items-center gap-1.5">
              <Scale className="w-3.5 h-3.5 text-violet-300 shrink-0" />
              <span>Konversi</span>
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-950/80 text-amber-300 border border-violet-500/40">
                P:{formatNumberId(conversionConfig.pasirKgPerM3)} • B:{formatNumberId(conversionConfig.batuKgPerM3)}
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setIsConversionModalOpen(true)}
              className="px-2.5 py-1.5 rounded-md bg-violet-950/70 hover:bg-violet-900/80 border border-violet-400/50 text-violet-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              title="Atur nilai konversi berat jenis Pasir dan Batu (KG ke M³)"
            >
              <Scale className="w-3.5 h-3.5 text-violet-300 shrink-0" />
              <span>Konversi Batu &amp; Pasir</span>
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-950/80 text-amber-300 border border-violet-500/40">
                P:{formatNumberId(conversionConfig.pasirKgPerM3)} • B:{formatNumberId(conversionConfig.batuKgPerM3)}
              </span>
            </button>
          )}

          {/* TOMBOL TARIK DATA LANGSUNG DARI HMI PRODUKSI (LAN) */}
          {onSyncFromHmi && (
            <button
              type="button"
              disabled={isSyncingHmi}
              onClick={onSyncFromHmi}
              className="px-2.5 py-1.5 rounded-md bg-cyan-950/70 hover:bg-cyan-900/80 border border-cyan-400/50 text-cyan-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60"
              title="Tarik data Job Mix, Aktual Pemakaian & Deviasi Operator yang login langsung dari seluruh PC HMI lewat LAN"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-cyan-300 shrink-0 ${isSyncingHmi ? 'animate-spin' : ''}`}
              />
              <span>Tarik Data HMI</span>
              {hmiSyncData && (
                <span
                  className={`font-mono text-[10px] px-1.5 py-0.5 rounded border ${
                    hmiSyncData.onlineBpIds.length > 0
                      ? 'bg-emerald-950/90 text-emerald-300 border-emerald-500/40'
                      : 'bg-slate-950/80 text-slate-400 border-slate-700'
                  }`}
                >
                  {hmiSyncData.onlineBpIds.length}/{visibleBps.length} BP
                </span>
              )}
            </button>
          )}
        </div>

        {/* KANAN: SIMPAN, EXPORT EXCEL, CETAK */}
        <div className="flex items-center gap-2 flex-wrap">
          {lastSavedAt && (
            <span className="text-[11px] font-mono text-emerald-300/90 flex items-center gap-1 bg-emerald-950/50 border border-emerald-500/30 rounded px-2 py-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Tersimpan {formatTimeShort(lastSavedAt)}</span>
            </span>
          )}

          {!readOnly && (
            <button
              type="button"
              onClick={onSave}
              className={`px-3.5 py-1.5 rounded-md text-xs font-black tracking-wide uppercase flex items-center gap-1.5 cursor-pointer transition-all border ${
                hasUnsavedChanges
                  ? 'bg-amber-600 hover:bg-amber-500 text-white border-amber-400 shadow-md shadow-amber-950/60'
                  : 'bg-cyan-700 hover:bg-cyan-600 text-white border-cyan-500/60'
              }`}
              title="Simpan seluruh data material & stok (Ctrl+S)"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{hasUnsavedChanges ? 'Simpan Perubahan' : 'Simpan'}</span>
              {hasUnsavedChanges && <span className="w-2 h-2 rounded-full bg-white animate-pulse" />}
            </button>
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
            title="Cetak lembar kerja Pemakaian Material & Stok"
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
              <strong>ARSIP MATERIAL DITUTUP ({formatDateIdShort(selectedDate)}):</strong> Laporan material tanggal ini telah ditutup oleh{' '}
              <strong>{closedSessionForDate.closedBy}</strong> dan diarsipkan.
            </span>
          </div>
          <div className="flex items-center gap-2">
            {!readOnly && (
              <button
                type="button"
                onClick={() => setAllowArchivedEdit((prev) => !prev)}
                className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-amber-400/50 text-amber-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                {allowArchivedEdit ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                <span>{allowArchivedEdit ? 'Kunci Kembali Arsip' : 'Edit Pemasukan / Koreksi'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onSelectDate(effectiveActiveDate)}
              className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
            >
              Buka Sesi Aktif ({formatDateIdShort(effectiveActiveDate)})
            </button>
          </div>
        </div>
      )}

      {/* =====================================================================
          LEMBAR KERJA EXCEL — LEBAR ATAS, TENGAH & BAWAH SAMA PERSIS (100%)
      ===================================================================== */}
      <div className="flex-1 min-h-0 overflow-auto bg-[#0c1424] border border-slate-800 rounded-lg p-4">
        <div className="mx-auto max-w-[1480px] min-w-[1220px] bg-white text-slate-950 rounded shadow-2xl border border-slate-300 select-text">
          <fieldset disabled={isSheetLockedReadOnly} className="border-0 p-0 m-0 min-w-0 w-full">
          <div className="px-6 py-5 space-y-5">
            {/* KOP & JUDUL */}
            <div>
              <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-2">
                <div className="flex items-center gap-3">
                  {headerConfig.logoDataUrl && (
                    <img
                      src={headerConfig.logoDataUrl}
                      alt="Logo Perusahaan"
                      className="w-10 h-10 object-contain shrink-0"
                    />
                  )}
                  <div>
                    <div className="text-[14px] font-extrabold tracking-wide text-black uppercase">
                      {headerConfig.companyName}
                    </div>
                    <div className="text-[12.5px] italic text-slate-800">{headerConfig.siteName}</div>
                  </div>
                </div>
                <div className="text-right text-[11.5px] text-slate-700 font-mono">
                  <div>
                    Tanggal, <strong className="text-black">{formatDateIdLong(selectedDate)}</strong>
                  </div>
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    Konversi: Pasir = <strong>{formatNumberId(conversionConfig.pasirKgPerM3)}</strong> kg/m³ •
                    Batu = <strong>{formatNumberId(conversionConfig.batuKgPerM3)}</strong> kg/m³
                  </div>
                </div>
              </div>

              <h2 className="text-center text-[15.5px] font-extrabold tracking-wider text-black uppercase pt-2.5 pb-1">
                PEMASUKAN, PEMAKAIAN DAN STOK MATERIAL
              </h2>
            </div>

            {/* ===============================================================
                BAGIAN 1: TABEL ATAS — JOB MIX, AKTUAL PEMAKAIAN & DEVIASI
            =============================================================== */}
            <table className="w-full border-collapse border-[1.5px] border-black text-[11.5px] table-fixed">
              <thead>
                <tr className="bg-slate-100 text-black font-bold text-[11px]">
                  <th rowSpan={3} className="border border-black px-1 py-1.5 text-center w-[62px]">
                    NAMA BP
                  </th>
                  <th rowSpan={3} className="border border-black px-1 py-1.5 text-center w-[72px]">
                    MUTU BETON
                  </th>
                  <th rowSpan={3} className="border border-black px-1 py-1.5 text-center w-[56px]">
                    VOLUME
                  </th>
                  <th colSpan={4} className="border border-black px-1 py-1 text-center bg-sky-50/80">
                    JOB MIX (KG)
                  </th>
                  <th colSpan={4} className="border border-black px-1 py-1 text-center bg-emerald-50/80">
                    AKTUAL PEMAKAIAN (KG)
                  </th>
                  <th colSpan={8} className="border border-black px-1 py-1 text-center bg-amber-50/80">
                    DEVIASI
                  </th>
                </tr>
                <tr className="bg-slate-50 text-black font-bold text-[10.5px]">
                  <th rowSpan={2} className="border border-black px-1 py-1 text-center">PASIR</th>
                  <th rowSpan={2} className="border border-black px-1 py-1 text-center">BATU</th>
                  <th rowSpan={2} className="border border-black px-1 py-1 text-center">SEMEN</th>
                  <th rowSpan={2} className="border border-black px-1 py-1 text-center">AIR</th>
                  <th rowSpan={2} className="border border-black px-1 py-1 text-center">PASIR</th>
                  <th rowSpan={2} className="border border-black px-1 py-1 text-center">BATU</th>
                  <th rowSpan={2} className="border border-black px-1 py-1 text-center">SEMEN</th>
                  <th rowSpan={2} className="border border-black px-1 py-1 text-center">AIR</th>
                  <th colSpan={2} className="border border-black px-1 py-0.5 text-center">PASIR</th>
                  <th colSpan={2} className="border border-black px-1 py-0.5 text-center">BATU</th>
                  <th colSpan={2} className="border border-black px-1 py-0.5 text-center">SEMEN</th>
                  <th colSpan={2} className="border border-black px-1 py-0.5 text-center">AIR</th>
                </tr>
                <tr className="bg-slate-50 text-black font-bold text-[10px]">
                  <th className="border border-black px-0.5 py-0.5 text-center">KG</th>
                  <th className="border border-black px-0.5 py-0.5 text-center">%</th>
                  <th className="border border-black px-0.5 py-0.5 text-center">KG</th>
                  <th className="border border-black px-0.5 py-0.5 text-center">%</th>
                  <th className="border border-black px-0.5 py-0.5 text-center">KG</th>
                  <th className="border border-black px-0.5 py-0.5 text-center">%</th>
                  <th className="border border-black px-0.5 py-0.5 text-center">KG</th>
                  <th className="border border-black px-0.5 py-0.5 text-center">%</th>
                </tr>
              </thead>
              <tbody>
                {visibleBps.map((bp, bpIdx) => {
                  const bpCode = formatBpCode(bp, bpIdx);
                  const bpRows = rowsByBp[bp.id] || [];
                  return bpRows.map((row, rowIdx) => {
                    const devP = calcMaterialDeviation(parseNum(row.jobMixPasir), parseNum(row.aktualPasir));
                    const devB = calcMaterialDeviation(parseNum(row.jobMixBatu), parseNum(row.aktualBatu));
                    const devS = calcMaterialDeviation(parseNum(row.jobMixSemen), parseNum(row.aktualSemen));
                    const devA = calcMaterialDeviation(parseNum(row.jobMixAir), parseNum(row.aktualAir));
                    const isLastOfBp = rowIdx === bpRows.length - 1;
                    const bottomBorder = isLastOfBp ? 'border-b-[1.5px] border-b-black' : '';

                    return (
                      <tr key={row.id} className="h-[27px] hover:bg-sky-50/40">
                        {rowIdx === 0 && (
                          <td
                            rowSpan={bpRows.length}
                            className="border border-black border-b-[1.5px] px-1 py-1 text-center font-extrabold bg-slate-50/70 align-middle"
                          >
                            <div className="flex flex-col items-center justify-center gap-1">
                              <span>{bpCode}</span>
                              <button
                                type="button"
                                onClick={() => handleAddRowToBp(bp.id)}
                                className="px-1.5 py-0.5 rounded bg-slate-200 hover:bg-sky-200 text-slate-800 text-[9px] font-bold inline-flex items-center gap-0.5 cursor-pointer transition-colors"
                                title={`Tambah baris untuk ${bpCode}`}
                              >
                                <Plus className="w-2.5 h-2.5" />
                                <span>Baris</span>
                              </button>
                            </div>
                          </td>
                        )}

                        {/* MUTU BETON */}
                        <td className={`border border-black p-0 ${bottomBorder}`}>
                          <input
                            type="text"
                            list="ticketing-mutu-list"
                            value={row.mutuBeton}
                            onChange={(e) =>
                              updateUsageCell(row.id, 'mutuBeton', e.target.value.toUpperCase())
                            }
                            onBlur={(e) =>
                              updateUsageCell(
                                row.id,
                                'mutuBeton',
                                normalizeHmiMutuBeton(e.target.value)
                              )
                            }
                            className="w-full h-full px-1.5 py-0.5 text-center font-mono font-bold text-[11.5px] bg-transparent focus:bg-sky-50 focus:outline focus:outline-1 focus:outline-sky-500"
                          />
                        </td>

                        {/* VOLUME */}
                        <td className={`border border-black p-0 ${bottomBorder}`}>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={row.volume}
                            onChange={(e) => updateUsageCell(row.id, 'volume', e.target.value)}
                            className="w-full h-full px-1.5 py-0.5 text-right font-mono text-[11.5px] bg-transparent focus:bg-sky-50 focus:outline focus:outline-1 focus:outline-sky-500"
                          />
                        </td>

                        {/* JOB MIX (PASIR, BATU, SEMEN, AIR) */}
                        {(['jobMixPasir', 'jobMixBatu', 'jobMixSemen', 'jobMixAir'] as const).map(
                          (field) => (
                            <td key={field} className={`border border-black p-0 ${bottomBorder}`}>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={row[field]}
                                onChange={(e) => updateUsageCell(row.id, field, e.target.value)}
                                className="w-full h-full px-1 py-0.5 text-right font-mono text-[11.5px] bg-transparent focus:bg-sky-50 focus:outline focus:outline-1 focus:outline-sky-500"
                              />
                            </td>
                          )
                        )}

                        {/* AKTUAL PEMAKAIAN (PASIR, BATU, SEMEN, AIR) */}
                        {(['aktualPasir', 'aktualBatu', 'aktualSemen', 'aktualAir'] as const).map(
                          (field) => (
                            <td key={field} className={`border border-black p-0 ${bottomBorder}`}>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={row[field]}
                                onChange={(e) => updateUsageCell(row.id, field, e.target.value)}
                                className="w-full h-full px-1 py-0.5 text-right font-mono text-[11.5px] bg-transparent focus:bg-emerald-50 focus:outline focus:outline-1 focus:outline-emerald-500"
                              />
                            </td>
                          )
                        )}

                        {/* DEVIASI OTOMATIS: PASIR, BATU, SEMEN, AIR */}
                        {[devP, devB, devS, devA].map((dev, dIdx) => (
                          <React.Fragment key={dIdx}>
                            <td
                              className={`border border-black px-1 py-0.5 text-right font-mono text-[11px] bg-slate-50/40 ${bottomBorder} ${
                                dev.hasData ? devCellColor(dev.pct) : ''
                              }`}
                            >
                              {dev.hasData ? formatSignedNum(dev.kg) : ''}
                            </td>
                            <td
                              className={`border border-black px-1 py-0.5 text-right font-mono text-[10.5px] bg-slate-50/40 ${bottomBorder} ${
                                dev.hasData ? devCellColor(dev.pct) : ''
                              }`}
                            >
                              {dev.hasData ? formatSignedPct(dev.pct) : ''}
                            </td>
                          </React.Fragment>
                        ))}
                      </tr>
                    );
                  });
                })}

                {/* BARIS TOTAL TABEL ATAS */}
                <tr className="h-[29px] bg-slate-100 font-extrabold text-black">
                  <td colSpan={2} className="border border-black border-t-2 px-2 py-1 text-center">
                    TOTAL
                  </td>
                  <td className="border border-black border-t-2 px-1.5 py-1 text-right font-mono">
                    {formatNumberId(summary.totalVolume)}
                  </td>
                  <td className="border border-black border-t-2 px-1 py-1 text-right font-mono">
                    {formatNumberId(summary.jmPasir)}
                  </td>
                  <td className="border border-black border-t-2 px-1 py-1 text-right font-mono">
                    {formatNumberId(summary.jmBatu)}
                  </td>
                  <td className="border border-black border-t-2 px-1 py-1 text-right font-mono">
                    {formatNumberId(summary.jmSemen)}
                  </td>
                  <td className="border border-black border-t-2 px-1 py-1 text-right font-mono">
                    {formatNumberId(summary.jmAir)}
                  </td>
                  <td className="border border-black border-t-2 px-1 py-1 text-right font-mono text-emerald-900">
                    {formatNumberId(summary.akPasir)}
                  </td>
                  <td className="border border-black border-t-2 px-1 py-1 text-right font-mono text-emerald-900">
                    {formatNumberId(summary.akBatu)}
                  </td>
                  <td className="border border-black border-t-2 px-1 py-1 text-right font-mono text-emerald-900">
                    {formatNumberId(summary.akSemen)}
                  </td>
                  <td className="border border-black border-t-2 px-1 py-1 text-right font-mono text-emerald-900">
                    {formatNumberId(summary.akAir)}
                  </td>
                  {[totalDevPasir, totalDevBatu, totalDevSemen, totalDevAir].map((d, idx) => (
                    <React.Fragment key={idx}>
                      <td
                        className={`border border-black border-t-2 px-1 py-1 text-right font-mono text-[11px] ${
                          d.hasData ? devCellColor(d.pct) : ''
                        }`}
                      >
                        {d.hasData ? formatSignedNum(d.kg) : ''}
                      </td>
                      <td
                        className={`border border-black border-t-2 px-1 py-1 text-right font-mono text-[10.5px] ${
                          d.hasData ? devCellColor(d.pct) : ''
                        }`}
                      >
                        {d.hasData ? formatSignedPct(d.pct) : ''}
                      </td>
                    </React.Fragment>
                  ))}
                </tr>
              </tbody>
            </table>

            {/* ===============================================================
                BAGIAN 2: RATA-RATA DEVIASI DILUAR AIR, DEVIASI OPERATOR & KONVERSI
                (SAMA LEBAR 100% DENGAN TABEL ATAS & BAWAH)
            =============================================================== */}
            <div className="grid grid-cols-12 gap-4 items-start">
              {/* KIRI (4 KOLOM): RATA - RATA DEVIASI DILUAR PEMAKAIAN AIR */}
              <div className="col-span-4">
                <div className="text-[11.5px] font-extrabold text-black uppercase mb-1">
                  RATA - RATA DEVIASI DILUAR PEMAKAIAN AIR
                </div>
                <table className="w-full border-collapse border-[1.5px] border-black text-[11.5px]">
                  <thead>
                    <tr className="bg-slate-100 font-bold text-black">
                      <th rowSpan={2} className="border border-black px-2 py-1 text-center w-[74px]">
                        NAMA BP
                      </th>
                      <th colSpan={3} className="border border-black px-2 py-1 text-center">
                        MATERIAL
                      </th>
                    </tr>
                    <tr className="bg-slate-50 font-bold text-black text-[10.5px]">
                      <th className="border border-black px-2 py-1 text-center">PASIR</th>
                      <th className="border border-black px-2 py-1 text-center">BATU</th>
                      <th className="border border-black px-2 py-1 text-center">SEMEN</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleBps.map((bp, idx) => {
                      const d = avgDeviationByBp[bp.id];
                      return (
                        <tr key={bp.id} className="h-[27px]">
                          <td className="border border-black px-2 py-1 text-center font-bold bg-slate-50/60">
                            {formatBpCode(bp, idx)}
                          </td>
                          <td
                            className={`border border-black px-2 py-1 text-center font-mono ${devCellColor(
                              d?.pasirPct ?? null
                            )}`}
                          >
                            {d?.pasirPct !== null ? formatSignedPct(d.pasirPct) : '-'}
                          </td>
                          <td
                            className={`border border-black px-2 py-1 text-center font-mono ${devCellColor(
                              d?.batuPct ?? null
                            )}`}
                          >
                            {d?.batuPct !== null ? formatSignedPct(d.batuPct) : '-'}
                          </td>
                          <td
                            className={`border border-black px-2 py-1 text-center font-mono ${devCellColor(
                              d?.semenPct ?? null
                            )}`}
                          >
                            {d?.semenPct !== null ? formatSignedPct(d.semenPct) : '-'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* TENGAH (4 KOLOM): HASIL DEVIASI MASING MASING OPERATOR */}
              <div className="col-span-4">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11.5px] font-extrabold text-black uppercase">
                    HASIL DEVIASI MASING MASING OPERATOR
                  </span>
                  <button
                    type="button"
                    onClick={handleAddOperator}
                    className="px-1.5 py-0.5 rounded bg-slate-200 hover:bg-sky-200 text-slate-900 text-[10px] font-bold inline-flex items-center gap-0.5 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Operator</span>
                  </button>
                </div>
                <table className="w-full border-collapse border-[1.5px] border-black text-[11.5px]">
                  <thead>
                    <tr className="bg-slate-100 font-bold text-black text-[11px]">
                      <th className="border border-black px-2 py-1 text-left">NAMA</th>
                      <th className="border border-black px-1.5 py-1 text-center w-[76px]">BP</th>
                      <th className="border border-black px-2 py-1 text-center w-[92px]">
                        DEVIASI %
                      </th>
                      <th className="border border-black px-1 py-1 text-center w-[28px]">&nbsp;</th>
                    </tr>
                  </thead>
                  <tbody>
                    {currentSheet.operators.map((op) => {
                      const autoPct =
                        op.bpId && avgDeviationByBp[op.bpId]?.overallPct !== null
                          ? formatSignedPct(avgDeviationByBp[op.bpId].overallPct)
                          : '';
                      return (
                        <tr key={op.id} className="h-[27px]">
                          <td className="border border-black p-0">
                            <input
                              type="text"
                              value={op.nama}
                              placeholder="Nama operator..."
                              onChange={(e) =>
                                updateOperatorRow(op.id, 'nama', e.target.value.toUpperCase())
                              }
                              className="w-full h-full px-2 py-0.5 font-bold text-[11.5px] bg-transparent focus:bg-sky-50 focus:outline focus:outline-1 focus:outline-sky-500"
                            />
                          </td>
                          <td className="border border-black p-0">
                            <select
                              value={op.bpId}
                              onChange={(e) => updateOperatorRow(op.id, 'bpId', e.target.value)}
                              className="w-full h-full px-1 py-0.5 text-[11px] font-mono bg-transparent focus:bg-sky-50 outline-none cursor-pointer"
                              title="Pilih BP agar deviasi otomatis mengikuti rata-rata BP, atau Manual"
                            >
                              <option value="">Manual</option>
                              {visibleBps.map((bp, idx) => (
                                <option key={bp.id} value={bp.id}>
                                  {formatBpCode(bp, idx)}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="border border-black p-0">
                            <input
                              type="text"
                              value={op.deviasiPct}
                              placeholder={autoPct || '0%'}
                              onChange={(e) =>
                                updateOperatorRow(op.id, 'deviasiPct', e.target.value)
                              }
                              className="w-full h-full px-2 py-0.5 text-center font-mono font-bold text-[11.5px] bg-transparent focus:bg-sky-50 focus:outline focus:outline-1 focus:outline-sky-500"
                              title={
                                autoPct
                                  ? `Otomatis dari ${op.bpId}: ${autoPct} (ketik jika ingin ubah manual)`
                                  : 'Ketik angka deviasi %'
                              }
                            />
                          </td>
                          <td className="border border-black p-0 text-center">
                            {currentSheet.operators.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleDeleteOperator(op.id)}
                                className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                                title="Hapus baris operator"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* KANAN (4 KOLOM): RINGKASAN KONVERSI KG -> M³ */}
              <div className="col-span-4">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11.5px] font-extrabold text-black uppercase">
                    KONVERSI PEMAKAIAN HMI (KG → M³)
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsConversionModalOpen(true)}
                    className="px-1.5 py-0.5 rounded bg-violet-100 hover:bg-violet-200 text-violet-900 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Scale className="w-3 h-3" />
                    <span>Ubah Nilai</span>
                  </button>
                </div>
                <table className="w-full border-collapse border-[1.5px] border-black text-[11.5px]">
                  <thead>
                    <tr className="bg-slate-100 font-bold text-black text-[10.5px]">
                      <th className="border border-black px-2 py-1 text-left">MATERIAL</th>
                      <th className="border border-black px-2 py-1 text-right">KONVERSI</th>
                      <th className="border border-black px-2 py-1 text-right">JOB MIX</th>
                      <th className="border border-black px-2 py-1 text-right">AKTUAL HMI</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="h-[27px]">
                      <td className="border border-black px-2 py-1 font-bold bg-slate-50/60">
                        PASIR
                      </td>
                      <td className="border border-black px-2 py-1 text-right font-mono text-slate-700">
                        ÷ {formatNumberId(conversionConfig.pasirKgPerM3)}
                      </td>
                      <td className="border border-black px-2 py-1 text-right font-mono">
                        {formatNumberId(summary.autoPemakaianKartu.pasirM3)} m³
                      </td>
                      <td className="border border-black px-2 py-1 text-right font-mono font-bold text-emerald-900">
                        {formatNumberId(summary.autoPemakaianAktual.pasirM3)} m³
                      </td>
                    </tr>
                    <tr className="h-[27px]">
                      <td className="border border-black px-2 py-1 font-bold bg-slate-50/60">
                        BATU
                      </td>
                      <td className="border border-black px-2 py-1 text-right font-mono text-slate-700">
                        ÷ {formatNumberId(conversionConfig.batuKgPerM3)}
                      </td>
                      <td className="border border-black px-2 py-1 text-right font-mono">
                        {formatNumberId(summary.autoPemakaianKartu.batuM3)} m³
                      </td>
                      <td className="border border-black px-2 py-1 text-right font-mono font-bold text-emerald-900">
                        {formatNumberId(summary.autoPemakaianAktual.batuM3)} m³
                      </td>
                    </tr>
                    <tr className="h-[27px]">
                      <td className="border border-black px-2 py-1 font-bold bg-slate-50/60">
                        SEMEN
                      </td>
                      <td className="border border-black px-2 py-1 text-right font-mono text-slate-600">
                        Langsung KG
                      </td>
                      <td className="border border-black px-2 py-1 text-right font-mono">
                        {formatNumberId(summary.autoPemakaianKartu.semenKg)} kg
                      </td>
                      <td className="border border-black px-2 py-1 text-right font-mono font-bold text-emerald-900">
                        {formatNumberId(summary.autoPemakaianAktual.semenKg)} kg
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* ===============================================================
                BAGIAN 3: STOK MATERIAL (LEBAR 100% SAMA DENGAN TABEL ATAS!)
                Tersusun rapih dalam grid simetris 2x2:
                Atas: STOK AWAL | PEMASUKAN
                Bawah: PEMAKAIAN | STOK AKHIR
            =============================================================== */}
            <div className="pt-1">
              <div className="border-t-2 border-b border-black py-1.5 text-center text-[13px] font-extrabold tracking-wider uppercase text-black bg-slate-100/80 mb-3">
                STOK MATERIAL
              </div>

              <div className="grid grid-cols-2 gap-4 items-stretch">
                {/* 1. STOK AWAL */}
                <div className="flex flex-col">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11.5px] font-extrabold text-black uppercase">
                      STOK AWAL
                    </span>
                    <div className="flex items-center gap-1.5">
                      {hasPrevDaySheet && (
                        <button
                          type="button"
                          onClick={handleCarryOverFromYesterday}
                          className="px-2 py-0.5 rounded bg-sky-100 hover:bg-sky-200 text-sky-900 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          title={`Salin otomatis Stok Akhir tanggal ${formatDateIdShort(prevDate)} ke Stok Awal hari ini`}
                        >
                          <ArrowDownToLine className="w-3 h-3" />
                          <span>Ambil Stok Kemarin</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleCopyKartuToAktualAwal}
                        className="px-2 py-0.5 rounded bg-slate-200 hover:bg-slate-300 text-slate-800 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        title="Samakan Stok Awal Aktual Lapangan dengan Kartu Stok"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Samakan Aktual</span>
                      </button>
                    </div>
                  </div>
                  <table className="w-full border-collapse border-[1.5px] border-black text-[11.5px] flex-1">
                    <thead>
                      <tr className="bg-slate-100 font-bold text-black text-[10.5px]">
                        <th colSpan={3} className="border border-black px-2 py-1 text-center">
                          KARTU STOK
                        </th>
                        <th colSpan={3} className="border border-black px-2 py-1 text-center bg-sky-50/70">
                          AKTUAL LAPANGAN
                        </th>
                      </tr>
                      <tr className="bg-slate-50 font-bold text-black text-[10px]">
                        <th className="border border-black px-1.5 py-1 text-center">PASIR M³</th>
                        <th className="border border-black px-1.5 py-1 text-center">BATU M³</th>
                        <th className="border border-black px-1.5 py-1 text-center">SEMEN (KG)</th>
                        <th className="border border-black px-1.5 py-1 text-center">PASIR M³</th>
                        <th className="border border-black px-1.5 py-1 text-center">BATU M³</th>
                        <th className="border border-black px-1.5 py-1 text-center">SEMEN (KG)</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="h-[34px]">
                        {(['pasirM3', 'batuM3', 'semenKg'] as const).map((field) => (
                          <td key={`k-${field}`} className="border border-black p-0">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={currentSheet.stokAwalKartu[field]}
                              placeholder="0"
                              onChange={(e) => updateStokAwal('stokAwalKartu', field, e.target.value)}
                              className="w-full h-full px-2 py-1 text-right font-mono font-semibold text-[12px] bg-transparent focus:bg-sky-50 focus:outline focus:outline-1 focus:outline-sky-500"
                            />
                          </td>
                        ))}
                        {(['pasirM3', 'batuM3', 'semenKg'] as const).map((field) => (
                          <td key={`a-${field}`} className="border border-black p-0">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={currentSheet.stokAwalAktual[field]}
                              placeholder="0"
                              onChange={(e) => updateStokAwal('stokAwalAktual', field, e.target.value)}
                              className="w-full h-full px-2 py-1 text-right font-mono font-semibold text-[12px] bg-transparent focus:bg-sky-50 focus:outline focus:outline-1 focus:outline-sky-500"
                            />
                          </td>
                        ))}
                      </tr>
                      <tr className="bg-slate-50/50 text-[10.5px] text-slate-500">
                        <td colSpan={6} className="border border-black px-2.5 py-1.5 italic">
                          Isi saldo awal material hari ini (atau klik "Ambil Stok Kemarin" untuk meneruskan stok akhir sebelumnya).
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* 2. PEMASUKAN (MULTI BARIS + TOTAL OTOMATIS — DIISI MANUAL ADMIN / SIAP APLIKASI LOGISTIK) */}
                <div className="flex flex-col">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11.5px] font-extrabold text-black uppercase">
                        PEMASUKAN
                      </span>
                      <span className="text-[9.5px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300">
                        Manual Admin (Siap Logistik)
                      </span>
                    </div>
                    <span className="text-[10.5px] text-slate-600 font-mono">
                      Total: P {formatNumberId(summary.pemasukanTotal.pasirM3)} m³ • B{' '}
                      {formatNumberId(summary.pemasukanTotal.batuM3)} m³ • S{' '}
                      {formatNumberId(summary.pemasukanTotal.semenKg)} kg
                    </span>
                  </div>
                  <table className="w-full border-collapse border-[1.5px] border-black text-[11.5px]">
                    <thead>
                      <tr className="bg-slate-100 font-bold text-black text-[10.5px]">
                        <th colSpan={3} className="border border-black px-2 py-1 text-center">
                          KARTU STOK (MASUK HARIAN)
                        </th>
                      </tr>
                      <tr className="bg-slate-50 font-bold text-black text-[10px]">
                        <th className="border border-black px-2 py-1 text-center">PASIR M³</th>
                        <th className="border border-black px-2 py-1 text-center">BATU M³</th>
                        <th className="border border-black px-2 py-1 text-center">SEMEN (KG)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {currentSheet.pemasukanRows.map((entry) => (
                        <tr key={entry.id} className="h-[27px]">
                          {(['pasirM3', 'batuM3', 'semenKg'] as const).map((field) => (
                            <td key={field} className="border border-black p-0">
                              <input
                                type="text"
                                inputMode="decimal"
                                value={entry[field]}
                                placeholder=""
                                onChange={(e) =>
                                  updatePemasukanCell(entry.id, field, e.target.value)
                                }
                                className="w-full h-full px-2 py-0.5 text-right font-mono text-[12px] bg-transparent focus:bg-emerald-50 focus:outline focus:outline-1 focus:outline-emerald-500"
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                      <tr className="h-[28px] bg-slate-100 font-extrabold text-black">
                        <td className="border border-black border-t-2 px-2 py-1 text-right font-mono">
                          {formatNumberId(summary.pemasukanTotal.pasirM3)}
                        </td>
                        <td className="border border-black border-t-2 px-2 py-1 text-right font-mono">
                          {formatNumberId(summary.pemasukanTotal.batuM3)}
                        </td>
                        <td className="border border-black border-t-2 px-2 py-1 text-right font-mono">
                          {formatNumberId(summary.pemasukanTotal.semenKg)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* 3. PEMAKAIAN (OTOMATIS DARI TOTAL KG HMI ÷ NILAI KONVERSI) */}
                <div className="flex flex-col">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11.5px] font-extrabold text-black uppercase">
                      PEMAKAIAN (OTOMATIS KONVERSI HMI)
                    </span>
                    {hasPemakaianOverride && (
                      <button
                        type="button"
                        onClick={handleResetPemakaianOverrides}
                        className="px-2 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset Otomatis</span>
                      </button>
                    )}
                  </div>
                  <table className="w-full border-collapse border-[1.5px] border-black text-[11.5px]">
                    <thead>
                      <tr className="bg-slate-100 font-bold text-black text-[10.5px]">
                        <th colSpan={3} className="border border-black px-2 py-1 text-center">
                          KARTU STOK (JOB MIX)
                        </th>
                        <th colSpan={3} className="border border-black px-2 py-1 text-center bg-emerald-50/70">
                          AKTUAL LAPANGAN (HMI)
                        </th>
                      </tr>
                      <tr className="bg-slate-50 font-bold text-black text-[10px]">
                        <th className="border border-black px-1.5 py-1 text-center">PASIR M³</th>
                        <th className="border border-black px-1.5 py-1 text-center">BATU M³</th>
                        <th className="border border-black px-1.5 py-1 text-center">SEMEN (KG)</th>
                        <th className="border border-black px-1.5 py-1 text-center">PASIR M³</th>
                        <th className="border border-black px-1.5 py-1 text-center">BATU M³</th>
                        <th className="border border-black px-1.5 py-1 text-center">SEMEN (KG)</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="h-[34px]">
                        {(
                          [
                            ['pasirM3', summary.autoPemakaianKartu.pasirM3],
                            ['batuM3', summary.autoPemakaianKartu.batuM3],
                            ['semenKg', summary.autoPemakaianKartu.semenKg],
                          ] as const
                        ).map(([field, autoVal]) => (
                          <td key={`pk-${field}`} className="border border-black p-0">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={
                                currentSheet.pemakaianKartuOverride?.[field] !== undefined
                                  ? currentSheet.pemakaianKartuOverride[field]!
                                  : formatNumberId(autoVal)
                              }
                              onChange={(e) =>
                                updatePemakaianOverride('pemakaianKartuOverride', field, e.target.value)
                              }
                              className="w-full h-full px-2 py-1 text-right font-mono font-semibold text-[12px] bg-transparent focus:bg-sky-50 focus:outline focus:outline-1 focus:outline-sky-500"
                              title={`Otomatis: ${formatNumberId(autoVal)}`}
                            />
                          </td>
                        ))}
                        {(
                          [
                            ['pasirM3', summary.autoPemakaianAktual.pasirM3],
                            ['batuM3', summary.autoPemakaianAktual.batuM3],
                            ['semenKg', summary.autoPemakaianAktual.semenKg],
                          ] as const
                        ).map(([field, autoVal]) => (
                          <td key={`pa-${field}`} className="border border-black p-0">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={
                                currentSheet.pemakaianAktualOverride?.[field] !== undefined
                                  ? currentSheet.pemakaianAktualOverride[field]!
                                  : formatNumberId(autoVal)
                              }
                              onChange={(e) =>
                                updatePemakaianOverride('pemakaianAktualOverride', field, e.target.value)
                              }
                              className="w-full h-full px-2 py-1 text-right font-mono font-bold text-emerald-900 text-[12px] bg-emerald-50/30 focus:bg-emerald-50 focus:outline focus:outline-1 focus:outline-emerald-500"
                              title={`Otomatis dari HMI: ${formatNumberId(autoVal)}`}
                            />
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* 4. STOK AKHIR (STOK AWAL + PEMASUKAN - PEMAKAIAN) */}
                <div className="flex flex-col">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11.5px] font-extrabold text-black uppercase">
                      STOK AKHIR (AWAL + MASUK − PAKAI)
                    </span>
                    {hasStokAkhirOverride && (
                      <button
                        type="button"
                        onClick={handleResetStokAkhirOverride}
                        className="px-2 py-0.5 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset Rumus</span>
                      </button>
                    )}
                  </div>
                  <table className="w-full border-collapse border-[1.5px] border-black text-[11.5px]">
                    <thead>
                      <tr className="bg-slate-100 font-bold text-black text-[10.5px]">
                        <th colSpan={3} className="border border-black px-2 py-1 text-center">
                          KARTU STOK
                        </th>
                        <th colSpan={3} className="border border-black px-2 py-1 text-center bg-amber-50/80">
                          AKTUAL LAPANGAN
                        </th>
                      </tr>
                      <tr className="bg-slate-50 font-bold text-black text-[10px]">
                        <th className="border border-black px-1.5 py-1 text-center">PASIR M³</th>
                        <th className="border border-black px-1.5 py-1 text-center">BATU M³</th>
                        <th className="border border-black px-1.5 py-1 text-center">SEMEN (KG)</th>
                        <th className="border border-black px-1.5 py-1 text-center">PASIR M³</th>
                        <th className="border border-black px-1.5 py-1 text-center">BATU M³</th>
                        <th className="border border-black px-1.5 py-1 text-center">SEMEN (KG)</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="h-[34px] bg-slate-100/80 font-extrabold">
                        {(
                          [
                            summary.stokAkhirKartu.pasirM3,
                            summary.stokAkhirKartu.batuM3,
                            summary.stokAkhirKartu.semenKg,
                          ] as const
                        ).map((val, idx) => (
                          <td
                            key={`sak-${idx}`}
                            className={`border border-black px-2 py-1 text-right font-mono text-[12px] ${
                              val < 0 ? 'text-red-700' : 'text-black'
                            }`}
                          >
                            {formatNumberId(val)}
                          </td>
                        ))}
                        {(
                          [
                            ['pasirM3', summary.autoStokAkhirAktual.pasirM3],
                            ['batuM3', summary.autoStokAkhirAktual.batuM3],
                            ['semenKg', summary.autoStokAkhirAktual.semenKg],
                          ] as const
                        ).map(([field, autoVal]) => {
                          const displayNum =
                            currentSheet.stokAkhirAktualOverride?.[field] !== undefined
                              ? parseNum(currentSheet.stokAkhirAktualOverride[field])
                              : autoVal;
                          return (
                            <td key={`saa-${field}`} className="border border-black p-0">
                              <input
                                type="text"
                                inputMode="decimal"
                                value={
                                  currentSheet.stokAkhirAktualOverride?.[field] !== undefined
                                    ? currentSheet.stokAkhirAktualOverride[field]!
                                    : formatNumberId(autoVal)
                                }
                                onChange={(e) =>
                                  updateStokAkhirAktualOverride(field, e.target.value)
                                }
                                className={`w-full h-full px-2 py-1 text-right font-mono font-extrabold text-[12px] bg-amber-50/40 focus:bg-amber-50 focus:outline focus:outline-1 focus:outline-amber-500 ${
                                  displayNum < 0 ? 'text-red-700' : 'text-black'
                                }`}
                                title={`Hasil rumus: ${formatNumberId(autoVal)} (bisa diedit jika ada opname fisik lapangan)`}
                              />
                            </td>
                          );
                        })}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
          </fieldset>
        </div>
      </div>

      {/* MODAL PENGATURAN NILAI KONVERSI BATU & PASIR */}
      {!readOnly && (
        <MaterialConversionModal
          isOpen={isConversionModalOpen}
          config={conversionConfig}
          onClose={() => setIsConversionModalOpen(false)}
          onSave={onSaveConversionConfig}
        />
      )}
        </>
      )}
    </div>
  );
};
