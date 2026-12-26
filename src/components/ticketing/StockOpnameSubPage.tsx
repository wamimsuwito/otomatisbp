import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Database,
  History,
  Layers,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Trash2,
  UserCheck,
  ArrowRightCircle,
} from 'lucide-react';
import {
  BpEndpointConfig,
  MaterialConversionConfig,
  OpnameApplyTarget,
  OpnameBpSemenConfig,
  RealisasiSheetHeaderConfig,
  StockOpnameBpBreakdown,
  StockOpnameRecord,
  StockOpnameState,
  ensureOpnameBpSemenList,
  formatDateIdLong,
  formatDateIdShort,
  formatNumberId,
} from '../../lib/ticketingStore';

interface StockOpnameSubPageProps {
  selectedDate: string;
  plantEndpoints: BpEndpointConfig[];
  headerConfig: RealisasiSheetHeaderConfig;
  conversionConfig: MaterialConversionConfig;
  opnameState: StockOpnameState;
  onChangeOpnameState: (next: StockOpnameState) => void;
  onSaveOpname: () => void;
  onApplyOpnameToSheet: (
    record: StockOpnameRecord,
    nextOpnameState: StockOpnameState,
    options?: { unchanged?: boolean }
  ) => void;
  hasUnsavedOpname: boolean;
  readOnly?: boolean;
}

const parseDec = (raw: string | undefined): number => {
  if (!raw) return 0;
  const cleaned = raw.trim().replace(',', '.');
  const n = parseFloat(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

const round2 = (n: number): number => Math.round(n * 100) / 100;
const round1 = (n: number): number => Math.round(n * 10) / 10;

const formatBpCode = (bp: BpEndpointConfig, idx: number): string => {
  const m = bp.id.match(/(\d+)/) || bp.label.match(/(\d+)/);
  return `BP#${m ? m[1] : idx + 1}`;
};

const formatDateTimeShort = (iso: string | null): string => {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '-';
  }
};

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const targetModeLabel = (mode: OpnameApplyTarget): string => {
  if (mode === 'KARTU_DAN_AKTUAL') return 'Kartu Stok & Aktual Lapangan';
  if (mode === 'AKTUAL_SAJA') return 'Aktual Lapangan Saja';
  return 'Kartu Stok Saja';
};

const buildOpnameSignature = (params: {
  date: string;
  petugas: string;
  pasirM3: number;
  batuM3: number;
  semenTotalTon: number;
  semenTotalKg: number;
  bpSemenBreakdown: StockOpnameBpBreakdown[];
  targetMode: OpnameApplyTarget;
  catatan: string;
}): string =>
  JSON.stringify({
    d: params.date,
    p: params.petugas.trim().toLowerCase(),
    pa: params.pasirM3,
    ba: params.batuM3,
    st: params.semenTotalTon,
    sk: params.semenTotalKg,
    tm: params.targetMode,
    c: params.catatan.trim(),
    bp: params.bpSemenBreakdown.map((b) => ({
      id: b.bpId,
      t: b.totalTon,
      s: b.silos.map((s) => `${s.label}:${s.ton}`),
    })),
  });

export const StockOpnameSubPage: React.FC<StockOpnameSubPageProps> = ({
  selectedDate,
  plantEndpoints,
  headerConfig,
  conversionConfig,
  opnameState,
  onChangeOpnameState,
  onSaveOpname,
  onApplyOpnameToSheet,
  hasUnsavedOpname,
  readOnly = false,
}) => {
  const [applyTarget, setApplyTarget] = useState<OpnameApplyTarget>('KARTU_DAN_AKTUAL');

  const visibleBps = useMemo(() => {
    if (plantEndpoints.length > 0) return plantEndpoints;
    return [
      { id: 'BP1', label: 'BP 1', host: '', port: 3001, enabled: true },
      { id: 'BP2', label: 'BP 2', host: '', port: 3001, enabled: true },
      { id: 'BP3', label: 'BP 3', host: '', port: 3001, enabled: true },
    ];
  }, [plantEndpoints]);

  const bpIds = useMemo(() => visibleBps.map((b) => b.id), [visibleBps]);

  const syncedBpSemenList = useMemo<OpnameBpSemenConfig[]>(
    () => ensureOpnameBpSemenList(opnameState.bpSemenList, bpIds),
    [opnameState.bpSemenList, bpIds]
  );

  // Hitung ringkasan per BP dan total seluruh plant
  const computed = useMemo(() => {
    const pasirM3 = round2(parseDec(opnameState.pasirM3));
    const batuM3 = round2(parseDec(opnameState.batuM3));
    const pasirKgEst = round1(pasirM3 * (conversionConfig.pasirKgPerM3 || 1400));
    const batuKgEst = round1(batuM3 * (conversionConfig.batuKgPerM3 || 1350));

    let totalSiloCount = 0;
    let semenTotalTon = 0;

    const bpBreakdown: StockOpnameBpBreakdown[] = visibleBps.map((bp, bpIdx) => {
      const cfg = syncedBpSemenList.find((x) => x.bpId === bp.id);
      const silos = (cfg?.silos || []).map((s) => {
        const ton = round2(parseDec(s.stockTon));
        const kg = round1(ton * 1000);
        return {
          label: s.label || `Silo ${s.siloNumber}`,
          ton,
          kg,
        };
      });
      totalSiloCount += silos.length;
      const totalTon = round2(silos.reduce((acc, s) => acc + s.ton, 0));
      const totalKg = round1(totalTon * 1000);
      semenTotalTon = round2(semenTotalTon + totalTon);
      return {
        bpId: bp.id,
        bpLabel: formatBpCode(bp, bpIdx),
        totalTon,
        totalKg,
        silos,
      };
    });

    const semenTotalKg = round1(semenTotalTon * 1000);

    return {
      pasirM3,
      batuM3,
      pasirKgEst,
      batuKgEst,
      totalSiloCount,
      semenTotalTon,
      semenTotalKg,
      bpBreakdown,
    };
  }, [opnameState.pasirM3, opnameState.batuM3, syncedBpSemenList, visibleBps, conversionConfig]);

  const commitOpname = (updater: (prev: StockOpnameState) => StockOpnameState) => {
    const base: StockOpnameState = {
      ...opnameState,
      bpSemenList: syncedBpSemenList,
    };
    onChangeOpnameState(updater(base));
  };

  const handleUpdateSiloStock = (bpId: string, siloId: string, stockTon: string) => {
    commitOpname((prev) => ({
      ...prev,
      bpSemenList: prev.bpSemenList.map((bp) =>
        bp.bpId === bpId
          ? {
              ...bp,
              silos: bp.silos.map((s) => (s.id === siloId ? { ...s, stockTon } : s)),
            }
          : bp
      ),
    }));
  };

  const handleUpdateSiloLabel = (bpId: string, siloId: string, label: string) => {
    commitOpname((prev) => ({
      ...prev,
      bpSemenList: prev.bpSemenList.map((bp) =>
        bp.bpId === bpId
          ? {
              ...bp,
              silos: bp.silos.map((s) => (s.id === siloId ? { ...s, label } : s)),
            }
          : bp
      ),
    }));
  };

  const handleAddSilo = (bpId: string) => {
    commitOpname((prev) => ({
      ...prev,
      bpSemenList: prev.bpSemenList.map((bp) => {
        if (bp.bpId !== bpId || bp.silos.length >= 6) return bp;
        const maxNum = bp.silos.reduce((m, s) => Math.max(m, s.siloNumber), 0);
        const nextNum = maxNum + 1;
        return {
          ...bp,
          silos: [
            ...bp.silos,
            {
              id: `SILO-${bpId}-${nextNum}-${Date.now().toString(36)}`,
              siloNumber: nextNum,
              label: `Silo ${nextNum}`,
              stockTon: '',
              catatan: '',
            },
          ],
        };
      }),
    }));
  };

  const handleRemoveSilo = (bpId: string, siloId: string) => {
    commitOpname((prev) => ({
      ...prev,
      bpSemenList: prev.bpSemenList.map((bp) => {
        if (bp.bpId !== bpId || bp.silos.length <= 1) return bp;
        return {
          ...bp,
          silos: bp.silos.filter((s) => s.id !== siloId),
        };
      }),
    }));
  };

  const handleResetAllInputs = () => {
    commitOpname((prev) => ({
      ...prev,
      pasirM3: '',
      batuM3: '',
      bpSemenList: prev.bpSemenList.map((bp) => ({
        ...bp,
        silos: bp.silos.map((s) => ({ ...s, stockTon: '' })),
      })),
      catatan: '',
    }));
  };

  const currentOpnameSignature = useMemo(
    () =>
      buildOpnameSignature({
        date: selectedDate,
        petugas: opnameState.petugas.trim() || 'Admin Ticketing',
        pasirM3: computed.pasirM3,
        batuM3: computed.batuM3,
        semenTotalTon: computed.semenTotalTon,
        semenTotalKg: computed.semenTotalKg,
        bpSemenBreakdown: computed.bpBreakdown,
        targetMode: applyTarget,
        catatan: opnameState.catatan.trim(),
      }),
    [selectedDate, opnameState.petugas, opnameState.catatan, computed, applyTarget]
  );

  const matchingSavedHistoryRecord = useMemo(
    () =>
      opnameState.history.find(
        (rec) =>
          buildOpnameSignature({
            date: rec.date,
            petugas: rec.petugas,
            pasirM3: rec.pasirM3,
            batuM3: rec.batuM3,
            semenTotalTon: rec.semenTotalTon,
            semenTotalKg: rec.semenTotalKg,
            bpSemenBreakdown: rec.bpSemenBreakdown,
            targetMode: rec.targetMode,
            catatan: rec.catatan,
          }) === currentOpnameSignature
      ) || null,
    [opnameState.history, currentOpnameSignature]
  );

  const handleApplyResetToWorksheet = () => {
    // Jika tidak ada pengeditan/perubahan dibanding opname yang sudah tersimpan untuk tanggal yang sama,
    // JANGAN menambah file/entri riwayat opname baru agar tidak terjadi duplikasi.
    if (matchingSavedHistoryRecord) {
      const unchangedState: StockOpnameState = {
        ...opnameState,
        bpSemenList: syncedBpSemenList,
      };
      onApplyOpnameToSheet(matchingSavedHistoryRecord, unchangedState, { unchanged: true });
      return;
    }

    const nowIso = new Date().toISOString();
    const record: StockOpnameRecord = {
      id: `OPN-${Date.now().toString(36).toUpperCase()}`,
      date: selectedDate,
      appliedAt: nowIso,
      petugas: opnameState.petugas.trim() || 'Admin Ticketing',
      pasirM3: computed.pasirM3,
      batuM3: computed.batuM3,
      semenTotalTon: computed.semenTotalTon,
      semenTotalKg: computed.semenTotalKg,
      bpSemenBreakdown: computed.bpBreakdown,
      targetMode: applyTarget,
      catatan: opnameState.catatan.trim(),
    };

    const nextOpnameState: StockOpnameState = {
      ...opnameState,
      bpSemenList: syncedBpSemenList,
      lastSavedAt: nowIso,
      history: [record, ...opnameState.history].slice(0, 60),
    };

    onApplyOpnameToSheet(record, nextOpnameState, { unchanged: false });
  };

  const handleDeleteHistory = (recordId: string) => {
    commitOpname((prev) => ({
      ...prev,
      history: prev.history.filter((h) => h.id !== recordId),
    }));
  };

  const handlePrintOpname = (recordOverride?: StockOpnameRecord) => {
    const printDate = recordOverride?.date || selectedDate;
    const printPetugas = recordOverride?.petugas || opnameState.petugas.trim() || '-';
    const printCatatan = recordOverride?.catatan ?? opnameState.catatan.trim();
    const printPasir = recordOverride ? recordOverride.pasirM3 : computed.pasirM3;
    const printBatu = recordOverride ? recordOverride.batuM3 : computed.batuM3;
    const printSemenTon = recordOverride ? recordOverride.semenTotalTon : computed.semenTotalTon;
    const printSemenKg = recordOverride ? recordOverride.semenTotalKg : computed.semenTotalKg;
    const printBreakdown = recordOverride ? recordOverride.bpSemenBreakdown : computed.bpBreakdown;
    const printTarget = recordOverride ? targetModeLabel(recordOverride.targetMode) : targetModeLabel(applyTarget);

    const bpRowsHtml = printBreakdown
      .map((bp) => {
        const siloRows = bp.silos
          .map(
            (s, idx) => `<tr>
              ${idx === 0 ? `<td rowspan="${bp.silos.length + 1}" class="c bold">${escapeHtml(bp.bpLabel)}</td>` : ''}
              <td>${escapeHtml(s.label)} (${escapeHtml(bp.bpLabel)})</td>
              <td class="r">${formatNumberId(s.ton)} Ton</td>
              <td class="r">${formatNumberId(s.kg)} kg</td>
            </tr>`
          )
          .join('');
        return `${siloRows}
          <tr class="subtot">
            <td class="bold">Subtotal ${escapeHtml(bp.bpLabel)}</td>
            <td class="r bold">${formatNumberId(bp.totalTon)} Ton</td>
            <td class="r bold">${formatNumberId(bp.totalKg)} kg</td>
          </tr>`;
      })
      .join('');

    const html = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>Berita Acara Re-set Stock / Opname - ${escapeHtml(formatDateIdShort(printDate))}</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  body { font-family: Calibri, 'Segoe UI', Arial, sans-serif; color: #000; background: #fff; margin: 0; padding: 12px; font-size: 10pt; }
  .company { font-weight: 700; font-size: 12pt; text-transform: uppercase; }
  .site { font-style: italic; font-size: 10pt; margin-bottom: 8px; }
  .title { text-align: center; font-weight: 700; font-size: 13pt; text-transform: uppercase; border-top: 2px solid #000; border-bottom: 2px solid #000; padding: 6px 0; margin: 8px 0 12px 0; }
  .meta-tbl { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
  .meta-tbl td { padding: 3px 4px; font-size: 9.5pt; }
  table.grid { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
  table.grid th, table.grid td { border: 1px solid #000; padding: 5px 7px; font-size: 9.5pt; }
  table.grid th { background: #f1f5f9; font-weight: 700; text-align: center; }
  .c { text-align: center; }
  .r { text-align: right; }
  .bold { font-weight: 700; }
  .subtot td { background: #f8fafc; }
  .grand td { background: #e2e8f0; font-weight: 700; border-top: 2px solid #000; }
  .sec { font-weight: 700; font-size: 10.5pt; margin: 10px 0 5px 0; text-transform: uppercase; }
  .sign-tbl { width: 100%; margin-top: 32px; border-collapse: collapse; }
  .sign-tbl td { width: 33.3%; text-align: center; vertical-align: top; font-size: 9.5pt; }
  .sign-space { height: 60px; }
</style>
</head>
<body>
  <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px;">
    ${
      headerConfig.logoDataUrl
        ? `<img src="${escapeHtml(headerConfig.logoDataUrl)}" alt="Logo" style="height:42px;width:42px;object-fit:contain;" />`
        : ''
    }
    <div>
      <div class="company">${escapeHtml(headerConfig.companyName)}</div>
      <div class="site" style="margin-bottom:0;">${escapeHtml(headerConfig.siteName)}</div>
    </div>
  </div>
  <div class="title">BERITA ACARA RE-SET STOCK / OPNAME MATERIAL</div>

  <table class="meta-tbl">
    <tr>
      <td style="width:18%;">Tanggal Opname</td>
      <td style="width:32%;">: <strong>${escapeHtml(formatDateIdLong(printDate))}</strong></td>
      <td style="width:18%;">Petugas Opname</td>
      <td style="width:32%;">: <strong>${escapeHtml(printPetugas)}</strong></td>
    </tr>
    <tr>
      <td>Target Re-set</td>
      <td>: ${escapeHtml(printTarget)}</td>
      <td>Konversi Agregat</td>
      <td>: Pasir ${formatNumberId(conversionConfig.pasirKgPerM3)} • Batu ${formatNumberId(conversionConfig.batuKgPerM3)} kg/m³</td>
    </tr>
    ${printCatatan ? `<tr><td>Catatan</td><td colspan="3">: ${escapeHtml(printCatatan)}</td></tr>` : ''}
  </table>

  <div class="sec">1. Ringkasan Hasil Opname Material Utama</div>
  <table class="grid">
    <thead>
      <tr>
        <th style="width:8%;">NO</th>
        <th style="width:32%;">JENIS MATERIAL</th>
        <th style="width:30%;">STOK HASIL OPNAME</th>
        <th style="width:30%;">EKUIVALEN BERAT / KETERANGAN</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td class="c">1</td>
        <td class="bold">PASIR</td>
        <td class="r bold">${formatNumberId(printPasir)} m³</td>
        <td class="r">± ${formatNumberId(round1(printPasir * (conversionConfig.pasirKgPerM3 || 1400)))} kg</td>
      </tr>
      <tr>
        <td class="c">2</td>
        <td class="bold">BATU / SPLIT</td>
        <td class="r bold">${formatNumberId(printBatu)} m³</td>
        <td class="r">± ${formatNumberId(round1(printBatu * (conversionConfig.batuKgPerM3 || 1350)))} kg</td>
      </tr>
      <tr class="grand">
        <td class="c">3</td>
        <td>SEMEN (TOTAL SELURUH BP)</td>
        <td class="r">${formatNumberId(printSemenTon)} Ton</td>
        <td class="r">${formatNumberId(printSemenKg)} kg</td>
      </tr>
    </tbody>
  </table>

  <div class="sec">2. Rincian Opname Semen Per Batching Plant &amp; Per Silo</div>
  <table class="grid">
    <thead>
      <tr>
        <th style="width:16%;">BATCHING PLANT</th>
        <th style="width:36%;">LOKASI SILO</th>
        <th style="width:24%;">STOK (TON)</th>
        <th style="width:24%;">STOK (KG)</th>
      </tr>
    </thead>
    <tbody>
      ${bpRowsHtml}
      <tr class="grand">
        <td colspan="2" class="c">GRAND TOTAL SEMEN SELURUH BP</td>
        <td class="r">${formatNumberId(printSemenTon)} Ton</td>
        <td class="r">${formatNumberId(printSemenKg)} kg</td>
      </tr>
    </tbody>
  </table>

  <table class="sign-tbl">
    <tr>
      <td>Dibuat Oleh,<br/>Admin Ticketing<div class="sign-space"></div>( ${escapeHtml(printPetugas === '-' ? '....................' : printPetugas)} )</td>
      <td>Diperiksa Oleh,<br/>Kepala Plant / Logistik<div class="sign-space"></div>( .................... )</td>
      <td>Disetujui Oleh,<br/>Manager Operasional<div class="sign-space"></div>( .................... )</td>
    </tr>
  </table>
</body>
</html>`;

    const win = window.open('', '_blank', 'width=960,height=780');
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

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
      {/* TOP ACTION BAR */}
      <div className="bg-[#0b1222] border border-slate-800 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="h-8 w-8 rounded-lg bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-300">
              <ClipboardCheck className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-xs md:text-sm font-black uppercase tracking-wider text-white leading-tight">
                RE-SET STOCK / OPNAME MATERIAL
              </h2>
              <p className="text-[11px] text-slate-400 leading-tight mt-0.5 flex items-center gap-1.5">
                <Calendar className="w-3 h-3 text-cyan-400" />
                <span>Tanggal Lembar Aktif: <strong className="text-cyan-200">{formatDateIdLong(selectedDate)}</strong></span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-700 rounded-md px-2.5 py-1">
            <UserCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <input
              type="text"
              disabled={readOnly}
              value={opnameState.petugas}
              onChange={(e) => commitOpname((prev) => ({ ...prev, petugas: e.target.value }))}
              placeholder="Nama petugas opname..."
              className="bg-transparent text-xs text-white placeholder:text-slate-500 outline-none w-44 disabled:opacity-70"
            />
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {opnameState.lastSavedAt && (
            <span className="text-[11px] font-mono text-emerald-300/90 flex items-center gap-1 bg-emerald-950/50 border border-emerald-500/30 rounded px-2 py-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Tersimpan {formatDateTimeShort(opnameState.lastSavedAt)}</span>
            </span>
          )}

          {!readOnly && (
            <>
              <button
                type="button"
                onClick={handleResetAllInputs}
                className="px-2.5 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                title="Kosongkan seluruh isian angka opname"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Kosongkan</span>
              </button>

              <button
                type="button"
                onClick={onSaveOpname}
                className={`px-3.5 py-1.5 rounded-md text-xs font-black tracking-wide uppercase flex items-center gap-1.5 cursor-pointer transition-all border ${
                  hasUnsavedOpname
                    ? 'bg-amber-600 hover:bg-amber-500 text-white border-amber-400 shadow-md shadow-amber-950/60'
                    : 'bg-cyan-700 hover:bg-cyan-600 text-white border-cyan-500/60'
                }`}
              >
                <Save className="w-3.5 h-3.5" />
                <span>{hasUnsavedOpname ? 'Simpan Opname' : 'Simpan'}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => handlePrintOpname()}
            className="px-3.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold uppercase flex items-center gap-1.5 border border-slate-600 cursor-pointer transition-colors"
          >
            <Printer className="w-3.5 h-3.5 text-cyan-300" />
            <span>Cetak Opname</span>
          </button>
        </div>
      </div>

      {/* SCROLLABLE CONTENT */}
      <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-1">
        {/* RINGKASAN KPI ATAS */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-[#0b1222] border border-amber-500/35 rounded-lg p-3.5">
            <div className="text-[10px] font-black uppercase tracking-wider text-amber-300">
              STOK PASIR OPNAME
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-2xl font-mono font-black text-white">
                {formatNumberId(computed.pasirM3)}
              </span>
              <span className="text-xs font-bold text-amber-300">m³</span>
            </div>
            <div className="mt-1 text-[11px] font-mono text-slate-400">
              ± {formatNumberId(computed.pasirKgEst)} kg ({formatNumberId(round2(computed.pasirKgEst / 1000))} Ton)
            </div>
          </div>

          <div className="bg-[#0b1222] border border-sky-500/35 rounded-lg p-3.5">
            <div className="text-[10px] font-black uppercase tracking-wider text-sky-300">
              STOK BATU / SPLIT OPNAME
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-2xl font-mono font-black text-white">
                {formatNumberId(computed.batuM3)}
              </span>
              <span className="text-xs font-bold text-sky-300">m³</span>
            </div>
            <div className="mt-1 text-[11px] font-mono text-slate-400">
              ± {formatNumberId(computed.batuKgEst)} kg ({formatNumberId(round2(computed.batuKgEst / 1000))} Ton)
            </div>
          </div>

          <div className="bg-[#0b1222] border border-emerald-500/45 rounded-lg p-3.5">
            <div className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
              TOTAL SEMEN SELURUH BP
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-2xl font-mono font-black text-emerald-300">
                {formatNumberId(computed.semenTotalTon)}
              </span>
              <span className="text-xs font-bold text-emerald-200">Ton</span>
            </div>
            <div className="mt-1 text-[11px] font-mono text-emerald-200/80 font-bold">
              = {formatNumberId(computed.semenTotalKg)} kg (masuk kolom SEMEN KG)
            </div>
          </div>

          <div className="bg-[#0b1222] border border-slate-700 rounded-lg p-3.5">
            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              CAKUPAN SILO SEMEN
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-2xl font-mono font-black text-cyan-200">
                {visibleBps.length} BP
              </span>
              <span className="text-xs font-bold text-slate-400">• {computed.totalSiloCount} Silo</span>
            </div>
            <div className="mt-1 text-[11px] text-slate-400">
              Otomatis menjumlahkan setiap Silo di tiap BP
            </div>
          </div>
        </div>

        {/* BAGIAN 1: INPUT OPNAME AGREGAT (PASIR & BATU) */}
        <div className="bg-[#0b1222] border border-slate-800 rounded-lg p-4">
          <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-400" />
              <h3 className="text-xs font-black uppercase tracking-wider text-white">
                1. Opname Material Agregat (Pasir &amp; Batu)
              </h3>
            </div>
            <span className="text-[11px] font-mono text-slate-400">
              Konversi aktif: Pasir {formatNumberId(conversionConfig.pasirKgPerM3)} kg/m³ • Batu{' '}
              {formatNumberId(conversionConfig.batuKgPerM3)} kg/m³
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* PASIR */}
            <div className="bg-[#070c17] border border-amber-500/30 rounded-lg p-3.5">
              <label className="block text-xs font-black uppercase tracking-wide text-amber-300 mb-1.5">
                Stok Fisik Pasir (m³)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  disabled={readOnly}
                  value={opnameState.pasirM3}
                  onChange={(e) => commitOpname((prev) => ({ ...prev, pasirM3: e.target.value }))}
                  placeholder="Contoh: 450"
                  className="flex-1 h-11 bg-slate-950 border border-slate-700 focus:border-amber-400 rounded-md px-3.5 text-lg font-mono font-black text-white text-right outline-none disabled:opacity-70"
                />
                <span className="px-3 py-2.5 rounded-md bg-amber-500/15 border border-amber-400/40 text-amber-200 text-xs font-black">
                  m³
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-slate-400">
                <span>Estimasi berat berdasarkan konversi:</span>
                <strong className="text-amber-200">
                  {formatNumberId(computed.pasirKgEst)} kg ({formatNumberId(round2(computed.pasirKgEst / 1000))} Ton)
                </strong>
              </div>
            </div>

            {/* BATU */}
            <div className="bg-[#070c17] border border-sky-500/30 rounded-lg p-3.5">
              <label className="block text-xs font-black uppercase tracking-wide text-sky-300 mb-1.5">
                Stok Fisik Batu / Split (m³)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  disabled={readOnly}
                  value={opnameState.batuM3}
                  onChange={(e) => commitOpname((prev) => ({ ...prev, batuM3: e.target.value }))}
                  placeholder="Contoh: 620"
                  className="flex-1 h-11 bg-slate-950 border border-slate-700 focus:border-sky-400 rounded-md px-3.5 text-lg font-mono font-black text-white text-right outline-none disabled:opacity-70"
                />
                <span className="px-3 py-2.5 rounded-md bg-sky-500/15 border border-sky-400/40 text-sky-200 text-xs font-black">
                  m³
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-slate-400">
                <span>Estimasi berat berdasarkan konversi:</span>
                <strong className="text-sky-200">
                  {formatNumberId(computed.batuKgEst)} kg ({formatNumberId(round2(computed.batuKgEst / 1000))} Ton)
                </strong>
              </div>
            </div>
          </div>
        </div>

        {/* BAGIAN 2: INPUT OPNAME SEMEN DETAIL PER BP & PER SILO */}
        <div className="bg-[#0b1222] border border-slate-800 rounded-lg p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-3.5 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-emerald-400" />
              <h3 className="text-xs font-black uppercase tracking-wider text-white">
                2. Opname Detail Semen Per Batching Plant &amp; Per Silo (Ton)
              </h3>
            </div>
            <span className="text-[11px] font-mono text-emerald-300 font-bold bg-emerald-950/60 border border-emerald-500/40 px-2.5 py-1 rounded">
              Grand Total Semen: {formatNumberId(computed.semenTotalTon)} Ton ({formatNumberId(computed.semenTotalKg)} kg)
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
            {visibleBps.map((bp, bpIdx) => {
              const bpCode = formatBpCode(bp, bpIdx);
              const bpCfg = syncedBpSemenList.find((x) => x.bpId === bp.id);
              const silos = bpCfg?.silos || [];
              const bpSummary = computed.bpBreakdown.find((b) => b.bpId === bp.id);

              return (
                <div
                  key={bp.id}
                  className="bg-[#070c17] border border-slate-700/90 rounded-lg overflow-hidden flex flex-col"
                >
                  {/* Header Card BP */}
                  <div className="px-3 py-2.5 bg-gradient-to-r from-emerald-950/70 via-[#0d182d] to-slate-900 border-b border-slate-700/80 flex items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 font-mono font-black text-xs">
                          {bpCode}
                        </span>
                        <span className="text-xs font-bold text-slate-200">{bp.label}</span>
                      </div>
                      <div className="text-[10.5px] font-mono text-emerald-300 mt-1 font-bold">
                        Total {bpCode}: {formatNumberId(bpSummary?.totalTon || 0)} Ton (
                        {formatNumberId(bpSummary?.totalKg || 0)} kg)
                      </div>
                    </div>

                    {!readOnly && (
                      <button
                        type="button"
                        disabled={silos.length >= 6}
                        onClick={() => handleAddSilo(bp.id)}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-slate-600 text-cyan-200 text-[10px] font-black uppercase inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                        title="Tambah silo pada BP ini (maksimal 6 silo)"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Silo</span>
                      </button>
                    )}
                  </div>

                  {/* Tabel Silo dalam BP */}
                  <div className="p-2.5 flex-1">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="text-[10px] font-black uppercase text-slate-400 border-b border-slate-800">
                          <th className="py-1.5 text-left pr-1.5">Silo ({bpCode})</th>
                          <th className="py-1.5 text-right px-1 w-24">Stok (Ton)</th>
                          <th className="py-1.5 text-right pl-1.5 w-24">Berat (KG)</th>
                          <th className="py-1.5 w-7" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {silos.map((silo) => {
                          const tonNum = parseDec(silo.stockTon);
                          const kgNum = round1(tonNum * 1000);
                          return (
                            <tr key={silo.id}>
                              <td className="py-1.5 pr-1.5">
                                <input
                                  type="text"
                                  disabled={readOnly}
                                  value={silo.label}
                                  onChange={(e) => handleUpdateSiloLabel(bp.id, silo.id, e.target.value)}
                                  className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-400 rounded px-2 py-1 text-xs font-bold text-slate-100 outline-none disabled:opacity-75"
                                  placeholder={`Silo ${silo.siloNumber}`}
                                />
                              </td>
                              <td className="py-1.5 px-1">
                                <input
                                  type="number"
                                  min={0}
                                  step="0.1"
                                  disabled={readOnly}
                                  value={silo.stockTon}
                                  onChange={(e) => handleUpdateSiloStock(bp.id, silo.id, e.target.value)}
                                  placeholder="0"
                                  className="w-full bg-slate-950 border border-slate-700 focus:border-emerald-400 rounded px-2 py-1 font-mono font-black text-emerald-200 text-right outline-none disabled:opacity-75"
                                />
                              </td>
                              <td className="py-1.5 pl-1.5 text-right font-mono text-[11px] text-slate-300">
                                {formatNumberId(kgNum)}
                              </td>
                              <td className="py-1.5 text-center">
                                {!readOnly && silos.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveSilo(bp.id, silo.id)}
                                    className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                                    title="Hapus baris silo ini"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Subtotal Footer BP */}
                  <div className="px-3 py-2 bg-slate-900/90 border-t border-slate-800 flex items-center justify-between text-xs font-mono">
                    <span className="font-bold text-slate-400 uppercase">Subtotal {bpCode}</span>
                    <span className="font-black text-emerald-300">
                      {formatNumberId(bpSummary?.totalTon || 0)} Ton • {formatNumberId(bpSummary?.totalKg || 0)} kg
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* REKAP HORIZONTAL PER BP + GRAND TOTAL */}
          <div className="mt-3.5 rounded-lg bg-[#070c17] border border-emerald-500/35 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 flex-wrap text-xs font-mono">
              <span className="text-[11px] font-sans font-black uppercase text-slate-400">
                Rekap Per BP:
              </span>
              {computed.bpBreakdown.map((bp) => (
                <span
                  key={bp.bpId}
                  className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200"
                >
                  <strong className="text-cyan-300">{bp.bpLabel}</strong>: {formatNumberId(bp.totalTon)} Ton
                </span>
              ))}
            </div>
            <div className="text-xs font-mono font-black text-emerald-300">
              TOTAL SEMEN = {formatNumberId(computed.semenTotalTon)} TON ({formatNumberId(computed.semenTotalKg)} KG)
            </div>
          </div>
        </div>

        {/* BAGIAN 3: TERAPKAN RE-SET STOK KE LEMBAR KERJA */}
        {!readOnly && (
        <div className="bg-[#0b1222] border border-emerald-500/40 rounded-lg p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-2 flex-1 min-w-[260px]">
              <h3 className="text-xs font-black uppercase tracking-wider text-emerald-300">
                3. Terapkan Hasil Re-set Stock / Opname ke Lembar Pemakaian &amp; Stok
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                    Kolom Stok Awal Tujuan ({formatDateIdShort(selectedDate)})
                  </label>
                  <select
                    value={applyTarget}
                    onChange={(e) => setApplyTarget(e.target.value as OpnameApplyTarget)}
                    className="w-full h-9 bg-slate-950 border border-slate-700 focus:border-emerald-400 rounded-md px-2.5 text-xs font-bold text-white outline-none"
                  >
                    <option value="KARTU_DAN_AKTUAL">Kartu Stok &amp; Aktual Lapangan (Reset Penuh)</option>
                    <option value="AKTUAL_SAJA">Aktual Lapangan Saja</option>
                    <option value="KARTU_SAJA">Kartu Stok Saja</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                    Catatan Berita Acara Opname (Opsional)
                  </label>
                  <input
                    type="text"
                    value={opnameState.catatan}
                    onChange={(e) => commitOpname((prev) => ({ ...prev, catatan: e.target.value }))}
                    placeholder="Contoh: Opname fisik akhir bulan / kalibrasi silo..."
                    className="w-full h-9 bg-slate-950 border border-slate-700 focus:border-emerald-400 rounded-md px-2.5 text-xs text-white placeholder:text-slate-500 outline-none"
                  />
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleApplyResetToWorksheet}
              className={`px-5 py-3 rounded-lg border text-white text-xs font-black uppercase tracking-wide inline-flex items-center gap-2 cursor-pointer transition-all shadow-lg shrink-0 ${
                matchingSavedHistoryRecord
                  ? 'bg-slate-700 hover:bg-slate-600 border-emerald-400/50 shadow-slate-950/60'
                  : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-400/70 shadow-emerald-950/60'
              }`}
            >
              {matchingSavedHistoryRecord ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-300" />
              ) : (
                <ArrowRightCircle className="w-4 h-4" />
              )}
              <span>
                {matchingSavedHistoryRecord
                  ? `Opname Sudah Tersimpan (${formatDateIdShort(selectedDate)})`
                  : `Terapkan ke Stok Awal (${formatDateIdShort(selectedDate)})`}
              </span>
            </button>
          </div>
          <p className="mt-2 text-[11px] text-slate-400">
            {matchingSavedHistoryRecord ? (
              <>
                Hasil opname dengan angka ini <strong className="text-emerald-300">sudah tersimpan</strong> pada{' '}
                <strong className="text-slate-200">{formatDateTimeShort(matchingSavedHistoryRecord.appliedAt)}</strong>.
                Menekan tombol simpan ulang tanpa mengubah data tidak akan menambah riwayat opname baru.
              </>
            ) : (
              <>
                Menekan tombol ini akan langsung mengisi <strong>Stok Awal</strong> pada lembar tanggal{' '}
                <strong className="text-slate-200">{formatDateIdShort(selectedDate)}</strong> dengan Pasir{' '}
                <strong className="text-amber-300">{formatNumberId(computed.pasirM3)} m³</strong>, Batu{' '}
                <strong className="text-sky-300">{formatNumberId(computed.batuM3)} m³</strong>, dan Semen{' '}
                <strong className="text-emerald-300">{formatNumberId(computed.semenTotalKg)} kg</strong> (
                {formatNumberId(computed.semenTotalTon)} Ton), sekaligus mencatatnya ke riwayat opname di bawah.
              </>
            )}
          </p>
        </div>
        )}

        {/* BAGIAN 4: RIWAYAT RE-SET STOCK / OPNAME */}
        <div className="bg-[#0b1222] border border-slate-800 rounded-lg p-4">
          <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-cyan-400" />
              <h3 className="text-xs font-black uppercase tracking-wider text-white">
                4. Riwayat Re-set Stock / Opname ({opnameState.history.length})
              </h3>
            </div>
          </div>

          {opnameState.history.length === 0 ? (
            <div className="text-center py-6 text-xs text-slate-500">
              Belum ada riwayat Re-set Stock / Opname yang diterapkan. Isi angka di atas lalu klik{' '}
              <strong className="text-slate-300">Terapkan ke Stok Awal</strong> untuk mencatat riwayat.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-900/90 text-[10px] font-black uppercase text-slate-400 border-b border-slate-700">
                    <th className="px-2.5 py-2 text-left">Tanggal / Waktu</th>
                    <th className="px-2.5 py-2 text-left">Petugas</th>
                    <th className="px-2.5 py-2 text-right">Pasir (m³)</th>
                    <th className="px-2.5 py-2 text-right">Batu (m³)</th>
                    <th className="px-2.5 py-2 text-right">Total Semen</th>
                    <th className="px-2.5 py-2 text-left">Rincian Semen Per BP</th>
                    <th className="px-2.5 py-2 text-left">Target &amp; Catatan</th>
                    <th className="px-2.5 py-2 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {opnameState.history.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-900/50">
                      <td className="px-2.5 py-2 font-mono whitespace-nowrap">
                        <div className="font-bold text-cyan-200">{formatDateIdShort(rec.date)}</div>
                        <div className="text-[10px] text-slate-500">{formatDateTimeShort(rec.appliedAt)}</div>
                      </td>
                      <td className="px-2.5 py-2 font-bold text-slate-200">{rec.petugas}</td>
                      <td className="px-2.5 py-2 text-right font-mono font-bold text-amber-200">
                        {formatNumberId(rec.pasirM3)}
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono font-bold text-sky-200">
                        {formatNumberId(rec.batuM3)}
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono whitespace-nowrap">
                        <div className="font-black text-emerald-300">{formatNumberId(rec.semenTotalTon)} Ton</div>
                        <div className="text-[10px] text-slate-400">{formatNumberId(rec.semenTotalKg)} kg</div>
                      </td>
                      <td className="px-2.5 py-2 font-mono text-[11px] text-slate-300">
                        <div className="flex flex-wrap gap-1">
                          {rec.bpSemenBreakdown.map((b) => (
                            <span
                              key={b.bpId}
                              className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700"
                              title={b.silos.map((s) => `${s.label}: ${formatNumberId(s.ton)} Ton`).join(' | ')}
                            >
                              <strong className="text-cyan-300">{b.bpLabel}</strong>: {formatNumberId(b.totalTon)}T
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-2.5 py-2 text-[11px] text-slate-300">
                        <div className="font-bold text-slate-200">{targetModeLabel(rec.targetMode)}</div>
                        {rec.catatan && <div className="text-slate-400 mt-0.5">{rec.catatan}</div>}
                      </td>
                      <td className="px-2.5 py-2 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handlePrintOpname(rec)}
                            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 cursor-pointer"
                            title="Cetak Berita Acara Opname ini"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={() => handleDeleteHistory(rec.id)}
                              className="p-1.5 rounded bg-slate-900 hover:bg-rose-950 text-slate-400 hover:text-rose-300 cursor-pointer"
                              title="Hapus riwayat ini"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
