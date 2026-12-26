import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  DoorClosed,
  Factory,
  History,
  Layers,
  Lock,
  Printer,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  BpEndpointConfig,
  BukaJalurRow,
  ClosedProductionBpSummary,
  ProductionCloseSession,
  RealisasiSheetHeaderConfig,
  TicketingDispatchRecord,
  formatDateIdLong,
  formatDateIdShort,
  formatNumberId,
  normalizeHmiMutuBeton,
} from '../../lib/ticketingStore';
import { HmiActiveRunningBatch, HmiSyncedDayAggregate } from '../../lib/hmiLanSync';

interface TutupJalurPanelProps {
  selectedDate: string;
  closedRows: BukaJalurRow[];
  openRowsCount: number;
  isDispatchingToHmi: boolean;
  dispatches: TicketingDispatchRecord[];
  activeHmiBatches?: HmiActiveRunningBatch[];
  activeProsesCount?: number;
  activeQueuedCount?: number;
  plantEndpoints: BpEndpointConfig[];
  hmiSyncData: HmiSyncedDayAggregate | null;
  headerConfig: RealisasiSheetHeaderConfig;
  closedSessions: ProductionCloseSession[];
  closedSessionForSelectedDate?: ProductionCloseSession;
  draftBukaRowsCount?: number;
  unarchivedJadwalCountOnDate?: number;
  onConfirmCloseProduction: (session: ProductionCloseSession) => void;
  onGoToBukaJalur: () => void;
  readOnly?: boolean;
}

const r2 = (n: number): number => Math.round(n * 100) / 100;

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

export const TutupJalurPanel: React.FC<TutupJalurPanelProps> = ({
  selectedDate,
  closedRows,
  openRowsCount,
  isDispatchingToHmi,
  dispatches,
  activeHmiBatches = [],
  activeProsesCount = 0,
  activeQueuedCount = 0,
  plantEndpoints,
  hmiSyncData,
  headerConfig,
  closedSessions,
  closedSessionForSelectedDate,
  draftBukaRowsCount = 0,
  unarchivedJadwalCountOnDate = 0,
  onConfirmCloseProduction,
  onGoToBukaJalur,
  readOnly = false,
}) => {
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [closedByInput, setClosedByInput] = useState('');
  const [catatanInput, setCatatanInput] = useState('');

  const visibleBps = useMemo(() => {
    if (plantEndpoints.length > 0) return plantEndpoints;
    return [
      { id: 'BP1', label: 'BP 1', host: '', port: 3001, enabled: true },
      { id: 'BP2', label: 'BP 2', host: '', port: 3001, enabled: true },
      { id: 'BP3', label: 'BP 3', host: '', port: 3001, enabled: true },
    ];
  }, [plantEndpoints]);

  const bpLabelById = useMemo(() => {
    const map: Record<string, string> = {};
    visibleBps.forEach((bp, idx) => {
      map[bp.id] = formatBpCode(bp, idx);
    });
    return map;
  }, [visibleBps]);

  // Hitung rincian dispatch per jalurId (untuk kolom Batch Tujuan & Volume Kirim pada tabel persis Buka Jalur)
  const dispatchInfoByJalurId = useMemo(() => {
    const map: Record<string, { totalVolume: number; bpIds: string[]; count: number }> = {};
    for (const d of dispatches) {
      if (d.hmiStatus === 'REJECTED') continue;
      if (!map[d.jalurId]) {
        map[d.jalurId] = { totalVolume: 0, bpIds: [], count: 0 };
      }
      map[d.jalurId].totalVolume = r2(map[d.jalurId].totalVolume + (Number(d.volume) || 0));
      map[d.jalurId].count += 1;
      if (d.batchTujuan && !map[d.jalurId].bpIds.includes(d.batchTujuan)) {
        map[d.jalurId].bpIds.push(d.batchTujuan);
      }
    }
    return map;
  }, [dispatches]);

  // Rangkuman Detail Total Cor Sampai Saat Itu — Per BP & Per Mutu
  const productionSummary = useMemo(() => {
    const matrix: Record<string, Record<string, number>> = {}; // [mutu][bpId] = m3
    const addCell = (rawMutu: string, bpId: string, vol: number) => {
      const mutu = normalizeHmiMutuBeton(rawMutu) || 'LAINNYA';
      if (!(vol > 0)) return;
      const targetBpId = bpId || visibleBps[0]?.id || 'BP1';
      if (!matrix[mutu]) matrix[mutu] = {};
      matrix[mutu][targetBpId] = r2((matrix[mutu][targetBpId] || 0) + vol);
    };

    const closedJalurIds = new Set(closedRows.map((r) => r.id));

    // 1. Jika data HMI LAN online & memiliki volume per mutu untuk tanggal aktif, gunakan data aktual HMI
    const hasHmiLiveMatrix =
      Boolean(hmiSyncData) &&
      hmiSyncData!.date === selectedDate &&
      Object.keys(hmiSyncData!.bpMutuVolumes || {}).length > 0;

    let dataSourceLabel = 'Data Aktual Jalur Tertutup & Pengiriman';

    if (hasHmiLiveMatrix) {
      dataSourceLabel = `Sinkron Aktual HMI (${hmiSyncData!.onlineBpIds.length}/${visibleBps.length} BP Online)`;
      for (const [mutu, bpMap] of Object.entries(hmiSyncData!.bpMutuVolumes)) {
        for (const [bpId, vol] of Object.entries(bpMap)) {
          addCell(mutu, bpId, Number(vol) || 0);
        }
      }
    } else {
      // 2. Fallback dari jalur yang sudah ditutup + rincian dispatch ke masing-masing BP
      const coveredJalurIds = new Set<string>();
      for (const row of closedRows) {
        const rowRealVol = Number(row.terkirimVolume) || 0;
        const rowDispatches = dispatches.filter((d) => d.jalurId === row.id);
        const totalDispatchedForRow = rowDispatches.reduce((s, d) => s + (Number(d.volume) || 0), 0);

        if (rowDispatches.length > 0 && totalDispatchedForRow > 0) {
          // Distribusikan volume aktual (atau volume kirim jika aktual HMI belum masuk) proporsional per BP tujuan
          const baseTotal = rowRealVol > 0 ? rowRealVol : totalDispatchedForRow;
          for (const d of rowDispatches) {
            const share = (Number(d.volume) || 0) / totalDispatchedForRow;
            addCell(d.mutuBeton || row.mutuBeton, d.batchTujuan || row.batchTujuan, r2(baseTotal * share));
          }
          coveredJalurIds.add(row.id);
        } else if (rowRealVol > 0) {
          addCell(row.mutuBeton, row.batchTujuan, rowRealVol);
          coveredJalurIds.add(row.id);
        }
      }

      // Jika ada dispatch hari ini yang belum masuk closedRows (kecuali yang ditolak operator HMI)
      for (const d of dispatches) {
        if (
          d.hmiStatus !== 'REJECTED' &&
          d.operationalDate === selectedDate &&
          !coveredJalurIds.has(d.jalurId) &&
          !closedJalurIds.has(d.jalurId)
        ) {
          addCell(d.mutuBeton, d.batchTujuan, Number(d.volume) || 0);
        }
      }
    }

    const mutuList = Object.keys(matrix).sort((a, b) => a.localeCompare(b, 'id'));
    const mutuTotals: Record<string, number> = {};
    const bpTotals: Record<string, number> = {};
    visibleBps.forEach((bp) => {
      bpTotals[bp.id] = 0;
    });

    let grandTotalCor = 0;
    for (const mutu of mutuList) {
      let rowTotal = 0;
      for (const [bpId, vol] of Object.entries(matrix[mutu])) {
        rowTotal = r2(rowTotal + vol);
        bpTotals[bpId] = r2((bpTotals[bpId] || 0) + vol);
      }
      mutuTotals[mutu] = rowTotal;
      grandTotalCor = r2(grandTotalCor + rowTotal);
    }

    const bpSummaries: ClosedProductionBpSummary[] = visibleBps.map((bp, idx) => {
      const byMutu: Record<string, number> = {};
      for (const mutu of mutuList) {
        const v = matrix[mutu]?.[bp.id] || 0;
        if (v > 0) byMutu[mutu] = v;
      }
      return {
        bpId: bp.id,
        bpLabel: formatBpCode(bp, idx),
        totalVolume: r2(bpTotals[bp.id] || 0),
        byMutu,
      };
    });

    let totalEstimasiClosed = 0;
    let totalTerkirimClosed = 0;
    let totalDispatchCountClosed = 0;
    for (const row of closedRows) {
      totalEstimasiClosed += parseFloat(String(row.estimasiVolume).replace(',', '.')) || 0;
      totalTerkirimClosed += Number(row.terkirimVolume) || 0;
      totalDispatchCountClosed += Number(row.dispatchCount) || 0;
    }

    return {
      matrix,
      mutuList,
      mutuTotals,
      bpTotals,
      bpSummaries,
      grandTotalCor: r2(grandTotalCor),
      totalEstimasiClosed: r2(totalEstimasiClosed),
      totalTerkirimClosed: r2(totalTerkirimClosed),
      totalDispatchCountClosed,
      dataSourceLabel,
    };
  }, [closedRows, dispatches, hmiSyncData, selectedDate, visibleBps]);

  // =========================================================================
  // SAFETY INTERLOCK: TOMBOL "TUTUP JALUR PRODUKSI" TIDAK BOLEH BERFUNGSI
  // SELAMA MASIH ADA PROSES PRODUKSI, ANTRIAN PERINTAH, JALUR TERBUKA, ATAU HMI RUNNING
  // =========================================================================
  const runningHmiBpLabels = useMemo(() => {
    const idSet = new Set<string>(hmiSyncData?.runningBpIds || []);
    for (const b of activeHmiBatches) {
      if (b.bpId) idSet.add(b.bpId);
    }
    return Array.from(idSet).map((id) => bpLabelById[id] || id);
  }, [hmiSyncData?.runningBpIds, activeHmiBatches, bpLabelById]);

  const effectiveActiveProsesCount = Math.max(activeProsesCount, activeHmiBatches.length);
  const effectiveActiveQueuedCount = useMemo(() => {
    if (activeQueuedCount > 0) return activeQueuedCount;
    const runningDispatchIds = new Set(
      activeHmiBatches.map((b) => b.dispatchId).filter(Boolean)
    );
    return dispatches.filter(
      (d) =>
        d.deliveryState === 'SENT_LAN' &&
        d.hmiStatus !== 'COMPLETED' &&
        d.hmiStatus !== 'REJECTED' &&
        d.hmiStatus !== 'ACCEPTED' &&
        !runningDispatchIds.has(d.id)
    ).length;
  }, [activeQueuedCount, activeHmiBatches, dispatches]);

  const blockingReasons = useMemo(() => {
    const reasons: string[] = [];
    if (isDispatchingToHmi) {
      reasons.push('Menu Buka Jalur sedang mengirim perintah loading ke komputer HMI.');
    }
    if (runningHmiBpLabels.length > 0 || activeHmiBatches.length > 0) {
      const detailBatches = activeHmiBatches
        .map((b) =>
          `${b.bpLabel || bpLabelById[b.bpId] || b.bpId}${b.lokasi ? ` (${b.lokasi} • ${formatNumberId(b.volume)} m³)` : ''}`
        )
        .filter(Boolean);
      reasons.push(
        detailBatches.length > 0
          ? `Mesin HMI sedang menjalankan proses produksi/mixing aktif di: ${detailBatches.join(', ')}.`
          : `Mesin HMI sedang menjalankan proses produksi/mixing aktif di: ${runningHmiBpLabels.join(', ')}.`
      );
    }
    if (effectiveActiveProsesCount > 0 && activeHmiBatches.length === 0) {
      reasons.push(
        `Masih ada ${effectiveActiveProsesCount} perintah produksi berstatus PROSES yang sedang berjalan di HMI.`
      );
    }
    if (effectiveActiveQueuedCount > 0) {
      reasons.push(
        `Masih ada ${effectiveActiveQueuedCount} perintah dalam tahap ANTRIAN / menunggu konfirmasi operator HMI. Selesaikan atau batalkan antrian terlebih dahulu di menu Buka Jalur.`
      );
    }
    if (openRowsCount > 0) {
      reasons.push(
        `Masih ada ${openRowsCount} jalur aktif (TERBUKA) di menu Buka Jalur. Tutup seluruh jalur di Buka Jalur terlebih dahulu setelah proses & antrian selesai.`
      );
    }
    return reasons;
  }, [
    isDispatchingToHmi,
    openRowsCount,
    runningHmiBpLabels,
    activeHmiBatches,
    bpLabelById,
    effectiveActiveProsesCount,
    effectiveActiveQueuedCount,
  ]);

  const isProductionStillRunning = blockingReasons.length > 0;
  const isSelectedDateAlreadyClosed = Boolean(closedSessionForSelectedDate);
  const hasAnyActivityToClose =
    closedRows.length > 0 || draftBukaRowsCount > 0 || unarchivedJadwalCountOnDate > 0;
  const canCloseProduction =
    !readOnly && !isProductionStillRunning && !isSelectedDateAlreadyClosed && hasAnyActivityToClose;

  const handleOpenConfirmModal = () => {
    if (readOnly || !canCloseProduction) return;
    setIsConfirmModalOpen(true);
  };

  const handleExecuteCloseProduction = () => {
    if (readOnly || !canCloseProduction) return;
    const nowIso = new Date().toISOString();
    const session: ProductionCloseSession = {
      id: `TJP-${Date.now().toString(36).toUpperCase()}`,
      operationalDate: selectedDate,
      closedAt: nowIso,
      closedBy: closedByInput.trim() || 'Admin Ticketing',
      catatan: catatanInput.trim(),
      totalRows: closedRows.length,
      totalEstimasi: productionSummary.totalEstimasiClosed,
      totalVolume: productionSummary.grandTotalCor,
      totalDispatches: productionSummary.totalDispatchCountClosed,
      mutuTotals: productionSummary.mutuTotals,
      bpSummaries: productionSummary.bpSummaries,
      items: closedRows,
    };

    setIsConfirmModalOpen(false);
    setCatatanInput('');
    onConfirmCloseProduction(session);
  };

  const handlePrintSession = (session: ProductionCloseSession) => {
    const mutuKeys = Object.keys(session.mutuTotals).sort((a, b) => a.localeCompare(b, 'id'));
    const bpHeadersHtml = session.bpSummaries
      .map((bp) => `<th>${escapeHtml(bp.bpLabel)} (m³)</th>`)
      .join('');

    const matrixRowsHtml = mutuKeys
      .map((mutu) => {
        const cells = session.bpSummaries
          .map((bp) => `<td class="r">${formatNumberId(bp.byMutu[mutu] || 0)}</td>`)
          .join('');
        return `<tr>
          <td class="c bold">${escapeHtml(mutu)}</td>
          ${cells}
          <td class="r bold">${formatNumberId(session.mutuTotals[mutu] || 0)}</td>
        </tr>`;
      })
      .join('');

    const bpTotalsHtml = session.bpSummaries
      .map((bp) => `<td class="r bold">${formatNumberId(bp.totalVolume)}</td>`)
      .join('');

    const itemRowsHtml = session.items
      .map(
        (r) => `<tr>
          <td class="c">${r.noUrut}</td>
          <td>${escapeHtml(r.namaJalur || '-')}</td>
          <td class="c bold">${escapeHtml(r.mutuBeton || '-')}</td>
          <td class="c">${escapeHtml(r.slump || '-')}</td>
          <td class="r">${escapeHtml(r.estimasiVolume || '0')}</td>
          <td>${escapeHtml(r.namaKontraktor || '-')}</td>
          <td>${escapeHtml(r.lokasiProyek || '-')}</td>
          <td class="r bold">${formatNumberId(r.terkirimVolume || 0)}</td>
          <td class="c">${escapeHtml(formatTimeShort(r.openedAt))}</td>
          <td class="c">${escapeHtml(formatTimeShort(r.closedAt))}</td>
        </tr>`
      )
      .join('');

    const html = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>Laporan Tutup Jalur Produksi - ${escapeHtml(formatDateIdShort(session.operationalDate))}</title>
<style>
  @page { size: A4 landscape; margin: 10mm; }
  body { font-family: Calibri, 'Segoe UI', Arial, sans-serif; color: #000; background: #fff; margin: 0; padding: 10px; font-size: 9.5pt; }
  .company { font-weight: 700; font-size: 11.5pt; text-transform: uppercase; }
  .site { font-style: italic; font-size: 9.5pt; margin-bottom: 6px; }
  .title { text-align: center; font-weight: 700; font-size: 12.5pt; border-top: 2px solid #000; border-bottom: 2px solid #000; padding: 5px 0; margin: 6px 0 10px 0; text-transform: uppercase; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
  th, td { border: 1px solid #000; padding: 4px 6px; font-size: 9pt; }
  th { background: #f1f5f9; font-weight: 700; text-align: center; }
  .c { text-align: center; }
  .r { text-align: right; }
  .bold { font-weight: 700; }
  .tot td { background: #e2e8f0; font-weight: 700; border-top: 2px solid #000; }
</style>
</head>
<body>
  <div class="company">${escapeHtml(headerConfig.companyName)}</div>
  <div class="site">${escapeHtml(headerConfig.siteName)}</div>
  <div class="title">LAPORAN TUTUP JALUR PRODUKSI</div>
  <div style="margin-bottom:8px;">
    Tanggal: <strong>${escapeHtml(formatDateIdLong(session.operationalDate))}</strong> |
    Waktu Tutup Produksi: <strong>${escapeHtml(formatDateTimeShort(session.closedAt))}</strong> |
    Petugas: <strong>${escapeHtml(session.closedBy)}</strong>
    ${session.catatan ? ` | Catatan: ${escapeHtml(session.catatan)}` : ''}
  </div>

  <table>
    <thead>
      <tr>
        <th>NO</th><th>PROYEK</th><th>MUTU</th><th>SLUMP</th><th>ESTIMASI (m³)</th>
        <th>KONTRAKTOR</th><th>LOKASI PROYEK</th><th>TERKIRIM (m³)</th><th>BUKA</th><th>TUTUP</th>
      </tr>
    </thead>
    <tbody>${itemRowsHtml}</tbody>
  </table>

  <div class="bold" style="margin-bottom:4px;">RANGKUMAN TOTAL COR PER BP &amp; PER MUTU</div>
  <table>
    <thead>
      <tr>
        <th>MUTU BETON</th>
        ${bpHeadersHtml}
        <th>TOTAL PER MUTU (m³)</th>
      </tr>
    </thead>
    <tbody>
      ${matrixRowsHtml}
      <tr class="tot">
        <td class="c">TOTAL COR</td>
        ${bpTotalsHtml}
        <td class="r">${formatNumberId(session.totalVolume)} m³</td>
      </tr>
    </tbody>
  </table>
</body>
</html>`;

    const win = window.open('', '_blank', 'width=1160,height=760');
    if (!win) {
      window.print();
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    window.setTimeout(() => win.print(), 250);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto pr-1">
      {/* HEADER BAR STATUS TUTUP JALUR */}
      <div className="bg-[#0b1222] border border-slate-800 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-rose-500/15 border border-rose-400/40 flex items-center justify-center text-rose-300">
            <DoorClosed className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-black uppercase tracking-wider text-white leading-tight">
              DAFTAR JALUR SELESAI (TUTUP JALUR)
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5 leading-tight">
              Setiap item yang ditutup dari menu <strong className="text-slate-200">Buka Jalur</strong> otomatis masuk ke tabel ini dengan format kolom yang sama persis.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap font-mono text-xs">
          <div className="bg-slate-950 border border-slate-800 rounded-md px-2.5 py-1.5 flex items-center gap-1.5">
            <span className="text-slate-400 text-[10px]">JALUR SELESAI:</span>
            <span className="font-black text-rose-300">{closedRows.length}</span>
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-md px-2.5 py-1.5 flex items-center gap-1.5">
            <span className="text-slate-400 text-[10px]">JALUR MASIH BUKA:</span>
            <span className={`font-black ${openRowsCount > 0 ? 'text-amber-300' : 'text-emerald-300'}`}>
              {openRowsCount}
            </span>
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-md px-2.5 py-1.5 flex items-center gap-1.5">
            <span className="text-slate-400 text-[10px]">PROSES AKTIF:</span>
            <span className={`font-black ${effectiveActiveProsesCount > 0 ? 'text-amber-300' : 'text-emerald-300'}`}>
              {effectiveActiveProsesCount}
            </span>
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-md px-2.5 py-1.5 flex items-center gap-1.5">
            <span className="text-slate-400 text-[10px]">ANTRIAN:</span>
            <span className={`font-black ${effectiveActiveQueuedCount > 0 ? 'text-amber-300' : 'text-emerald-300'}`}>
              {effectiveActiveQueuedCount}
            </span>
          </div>
          <div className="bg-slate-950 border border-cyan-500/35 rounded-md px-2.5 py-1.5 flex items-center gap-1.5">
            <span className="text-slate-400 text-[10px]">TOTAL COR:</span>
            <span className="font-black text-cyan-300">
              {formatNumberId(productionSummary.grandTotalCor)} m³
            </span>
          </div>
        </div>
      </div>

      {/* =====================================================================
          1. TABEL ITEM TUTUP JALUR — FORMAT KOLOM SAMA PERSIS DENGAN BUKA JALUR
      ===================================================================== */}
      <div className="bg-[#0b1222] border border-slate-800 rounded-lg overflow-hidden shrink-0">
        <div className="overflow-x-auto max-h-[380px]">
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
                <th className="px-2 py-2.5 text-center w-[84px] whitespace-normal leading-tight">
                  Kirim
                </th>
                <th className="px-2 py-2.5 text-center w-[104px] whitespace-normal leading-tight">
                  Tutup Jalur
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-800/80 text-xs">
              {closedRows.length === 0 ? (
                <tr>
                  <td colSpan={14} className="px-6 py-12 text-center">
                    <div className="flex flex-col items-center gap-2.5 text-slate-400">
                      <div className="w-11 h-11 rounded-full bg-slate-900 border border-slate-700 flex items-center justify-center">
                        <DoorClosed className="w-5 h-5 text-slate-500" />
                      </div>
                      <div className="text-sm font-bold text-slate-200">
                        Belum ada item jalur yang ditutup untuk sesi ini
                      </div>
                      <p className="text-xs text-slate-400 max-w-md">
                        Saat pengecoran suatu lokasi selesai di menu <strong className="text-emerald-300">Buka Jalur</strong> lalu klik <strong className="text-rose-300">Tutup Jalur</strong>, item tersebut otomatis masuk ke tabel ini.
                      </p>
                      <button
                        type="button"
                        onClick={onGoToBukaJalur}
                        className="mt-1 px-3.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600 text-cyan-200 text-xs font-bold cursor-pointer"
                      >
                        Kembali ke Buka Jalur
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                closedRows.map((row) => {
                  const estNum = parseFloat(String(row.estimasiVolume).replace(',', '.')) || 0;
                  const sisaReq = r2(Math.max(0, estNum - (Number(row.terkirimVolume) || 0)));
                  const dspInfo = dispatchInfoByJalurId[row.id];
                  const usedBpText =
                    dspInfo && dspInfo.bpIds.length > 0
                      ? dspInfo.bpIds.map((id) => bpLabelById[id] || id).join(', ')
                      : bpLabelById[row.batchTujuan] || row.batchTujuan || '-';
                  const dispatchedVol = dspInfo ? dspInfo.totalVolume : row.terkirimVolume;

                  return (
                    <tr key={row.id} className="bg-slate-950/65 hover:bg-slate-900/60 transition-colors">
                      {/* 1. No Urut */}
                      <td className="px-1.5 py-2.5 text-center font-mono font-black text-slate-200">
                        {row.noUrut}
                      </td>

                      {/* 2. Proyek */}
                      <td className="px-1.5 py-2.5 font-bold text-cyan-200">
                        {row.namaJalur || '-'}
                      </td>

                      {/* 3. Mutu Beton */}
                      <td className="px-1.5 py-2.5 font-mono font-bold text-amber-300">
                        {row.mutuBeton || '-'}
                      </td>

                      {/* 4. Slump */}
                      <td className="px-1.5 py-2.5 font-mono text-slate-200">
                        {row.slump || '-'}
                      </td>

                      {/* 5. Nama Kontraktor */}
                      <td className="px-2 py-2.5 text-white font-semibold">
                        {row.namaKontraktor || '-'}
                      </td>

                      {/* 6. Lokasi Proyek */}
                      <td className="px-2 py-2.5 text-slate-200">
                        {row.lokasiProyek || '-'}
                      </td>

                      {/* 7. Volume Request (M³) */}
                      <td className="px-1.5 py-2.5 font-mono font-bold text-white text-right">
                        {formatNumberId(estNum)}
                      </td>

                      {/* 8. Terkirim (M³) */}
                      <td className="px-1.5 py-2.5 text-center">
                        <div className="bg-slate-950/90 border border-slate-800 rounded px-2 py-1.5 flex items-center justify-center">
                          <span className="font-mono font-black text-cyan-300 text-xs">
                            {formatNumberId(Number(row.terkirimVolume) || 0)}
                          </span>
                        </div>
                      </td>

                      {/* 9. Sisa Request (M³) */}
                      <td className="px-1.5 py-2.5 text-center">
                        <div className="bg-slate-950/90 border border-slate-800 rounded px-2 py-1.5 flex items-center justify-center">
                          <span
                            className={`font-mono font-black text-xs ${
                              sisaReq <= 0 && estNum > 0 ? 'text-emerald-300' : 'text-amber-300'
                            }`}
                          >
                            {formatNumberId(sisaReq)}
                          </span>
                        </div>
                      </td>

                      {/* 10. Buka Jalur */}
                      <td className="px-1.5 py-2.5 text-center">
                        <div className="inline-flex flex-col items-center px-1.5 py-1 rounded bg-emerald-950/50 border border-emerald-500/30 text-emerald-300/90 w-full">
                          <span className="text-[10px] font-black uppercase leading-tight">DIBUKA</span>
                          <span className="text-[9px] font-mono leading-tight mt-0.5">
                            {formatTimeShort(row.openedAt)}
                          </span>
                        </div>
                      </td>

                      {/* 11. Batch Tujuan */}
                      <td className="px-1.5 py-2.5 font-mono font-bold text-cyan-200 text-center">
                        {usedBpText}
                      </td>

                      {/* 12. Volume (M³) */}
                      <td className="px-1.5 py-2.5 font-mono font-bold text-slate-200 text-right">
                        {formatNumberId(dispatchedVol)}
                      </td>

                      {/* 13. Kirim */}
                      <td className="px-1.5 py-2.5 text-center">
                        <span className="inline-flex items-center justify-center gap-1 px-1.5 py-1 rounded bg-slate-900 border border-slate-700 text-slate-300 text-[10px] font-mono font-bold w-full">
                          <Send className="w-3 h-3 text-cyan-400" />
                          {row.dispatchCount}x
                        </span>
                      </td>

                      {/* 14. Tutup Jalur */}
                      <td className="px-1.5 py-2.5 text-center">
                        <div className="inline-flex flex-col items-center px-1.5 py-1 rounded bg-rose-950/60 border border-rose-500/40 text-rose-200 w-full">
                          <span className="text-[10px] font-black uppercase leading-tight flex items-center gap-1">
                            <Lock className="w-3 h-3 text-rose-400" />
                            SELESAI
                          </span>
                          <span className="text-[9px] font-mono text-rose-200/80 leading-tight mt-0.5">
                            {formatTimeShort(row.closedAt)}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* =====================================================================
          2. RANGKUMAN TOTAL COR SAMPAI SAAT ITU — RINCIAN DETAIL PER BP & PER MUTU
      ===================================================================== */}
      <div className="bg-[#0b1222] border border-slate-800 rounded-lg p-4 space-y-4 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Factory className="w-4 h-4 text-cyan-400" />
            <h3 className="text-xs md:text-sm font-black uppercase tracking-wider text-white">
              RANGKUMAN TOTAL COR SAMPAI SAAT ITU (DETAIL PER BP &amp; PER MUTU)
            </h3>
          </div>
          <span className="text-[11px] font-mono px-2.5 py-1 rounded bg-slate-950 border border-slate-700 text-cyan-300">
            Sumber: {productionSummary.dataSourceLabel}
          </span>
        </div>

        {/* Kartu Ringkasan Grand Total + Kartu Per BP */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* GRAND TOTAL COR */}
          <div className="bg-gradient-to-br from-cyan-950/80 via-[#0d1a33] to-slate-950 border-2 border-cyan-400/60 rounded-lg p-3.5">
            <div className="text-[10px] font-black uppercase tracking-wider text-cyan-300">
              TOTAL COR SAMPAI SAAT INI
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-3xl font-mono font-black text-white">
                {formatNumberId(productionSummary.grandTotalCor)}
              </span>
              <span className="text-sm font-bold text-cyan-300">m³</span>
            </div>
            <div className="mt-1.5 text-[11px] font-mono text-slate-300">
              {closedRows.length} jalur selesai • {productionSummary.mutuList.length} jenis mutu
            </div>
          </div>

          {/* KARTU RINCIAN PER BP */}
          {productionSummary.bpSummaries.map((bp) => {
            const sharePct =
              productionSummary.grandTotalCor > 0
                ? Math.round((bp.totalVolume / productionSummary.grandTotalCor) * 100)
                : 0;
            const mutuEntries = (Object.entries(bp.byMutu) as Array<[string, number]>).sort(
              (a, b) => b[1] - a[1]
            );
            const isBpRunning =
              (hmiSyncData?.runningBpIds || []).includes(bp.bpId) ||
              activeHmiBatches.some((b) => b.bpId === bp.bpId);

            return (
              <div
                key={bp.bpId}
                className={`bg-[#070c17] border rounded-lg p-3.5 ${
                  isBpRunning ? 'border-amber-400/70' : 'border-slate-700/90'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 font-mono font-black text-xs">
                    {bp.bpLabel}
                  </span>
                  {isBpRunning ? (
                    <span className="text-[10px] font-black uppercase px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/60 text-amber-200 animate-pulse">
                      MIXING AKTIF
                    </span>
                  ) : (
                    <span className="text-[10px] font-mono text-slate-400">{sharePct}% porsi</span>
                  )}
                </div>

                <div className="mt-1.5 flex items-baseline gap-1">
                  <span className="text-2xl font-mono font-black text-white">
                    {formatNumberId(bp.totalVolume)}
                  </span>
                  <span className="text-xs font-bold text-slate-400">m³</span>
                </div>

                <div className="mt-2 pt-2 border-t border-slate-800/80 flex flex-wrap gap-1">
                  {mutuEntries.length === 0 ? (
                    <span className="text-[10.5px] text-slate-500 italic">Belum ada produksi</span>
                  ) : (
                    mutuEntries.map(([mutu, vol]) => (
                      <span
                        key={mutu}
                        className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10.5px] font-mono text-slate-200"
                      >
                        <strong className="text-amber-300">{mutu}</strong>: {formatNumberId(vol)} m³
                      </span>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Tabel Matriks Detail BP × Mutu Beton */}
        <div className="overflow-x-auto rounded-lg border border-slate-800">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-[#0f1a30] text-[11px] font-black uppercase tracking-wider text-slate-300 border-b border-slate-700">
                <th className="px-3 py-2.5 text-left w-36">Mutu Beton</th>
                {productionSummary.bpSummaries.map((bp) => (
                  <th key={bp.bpId} className="px-3 py-2.5 text-right">
                    {bp.bpLabel} (m³)
                  </th>
                ))}
                <th className="px-3 py-2.5 text-right bg-cyan-950/50 text-cyan-200">
                  Total Per Mutu (m³)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {productionSummary.mutuList.length === 0 ? (
                <tr>
                  <td
                    colSpan={productionSummary.bpSummaries.length + 2}
                    className="px-4 py-6 text-center text-slate-500 italic"
                  >
                    Belum ada volume pengecoran yang tercatat pada sesi ini.
                  </td>
                </tr>
              ) : (
                productionSummary.mutuList.map((mutu) => (
                  <tr key={mutu} className="bg-[#070c17] hover:bg-slate-900/60">
                    <td className="px-3 py-2 font-mono font-black text-amber-300">{mutu}</td>
                    {productionSummary.bpSummaries.map((bp) => {
                      const val = productionSummary.matrix[mutu]?.[bp.bpId] || 0;
                      return (
                        <td
                          key={bp.bpId}
                          className={`px-3 py-2 text-right font-mono ${
                            val > 0 ? 'font-bold text-slate-100' : 'text-slate-600'
                          }`}
                        >
                          {val > 0 ? formatNumberId(val) : '0'}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2 text-right font-mono font-black text-cyan-200 bg-cyan-950/25">
                      {formatNumberId(productionSummary.mutuTotals[mutu] || 0)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr className="bg-[#0f1a30] border-t-2 border-cyan-500/50 font-mono font-black">
                <td className="px-3 py-2.5 uppercase text-white">TOTAL PER BP</td>
                {productionSummary.bpSummaries.map((bp) => (
                  <td key={bp.bpId} className="px-3 py-2.5 text-right text-emerald-300">
                    {formatNumberId(bp.totalVolume)} m³
                  </td>
                ))}
                <td className="px-3 py-2.5 text-right text-cyan-300 text-sm bg-cyan-950/50">
                  {formatNumberId(productionSummary.grandTotalCor)} m³
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* =====================================================================
          3. PANEL INTERLOCK & TOMBOL BESAR "TUTUP JALUR PRODUKSI"
      ===================================================================== */}
      <div
        className={`rounded-xl border-2 p-5 shrink-0 ${
          isProductionStillRunning
            ? 'bg-amber-950/25 border-amber-500/60'
            : isSelectedDateAlreadyClosed
            ? 'bg-emerald-950/25 border-emerald-500/60'
            : 'bg-gradient-to-r from-[#140b16] via-[#1a0d16] to-[#0f1322] border-rose-500/60'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2 flex-1">
            {isProductionStillRunning ? (
              <>
                <div className="flex items-center gap-2 text-amber-300">
                  <ShieldAlert className="w-5 h-5 shrink-0 animate-pulse" />
                  <h3 className="text-sm font-black uppercase tracking-wider">
                    TOMBOL TUTUP JALUR PRODUKSI DIKUNCI — PROSES PRODUKSI MASIH BERJALAN
                  </h3>
                </div>
                <ul className="space-y-1 text-xs text-amber-100/90 list-disc pl-5">
                  {blockingReasons.map((reason, idx) => (
                    <li key={idx}>{reason}</li>
                  ))}
                </ul>
              </>
            ) : isSelectedDateAlreadyClosed && closedSessionForSelectedDate ? (
              <>
                <div className="flex items-center gap-2 text-emerald-300">
                  <Lock className="w-5 h-5 shrink-0" />
                  <h3 className="text-sm font-black uppercase tracking-wider">
                    PRODUKSI TANGGAL {formatDateIdShort(selectedDate)} SUDAH DITUTUP &amp; DIARSIPKAN
                  </h3>
                </div>
                <p className="text-xs text-slate-300">
                  Seluruh menu untuk tanggal{' '}
                  <strong className="text-white">{formatDateIdShort(selectedDate)}</strong> telah ditutup oleh{' '}
                  <strong className="text-emerald-200">{closedSessionForSelectedDate.closedBy}</strong> pada{' '}
                  <strong className="text-cyan-200">{formatDateTimeShort(closedSessionForSelectedDate.closedAt)}</strong>{' '}
                  dan tersimpan di Arsip. Jadwal yang belum terealisasi tetap dapat dikirim ke Buka Jalur dari Arsip menu Jadwal Hari Ini.
                </p>
              </>
            ) : !hasAnyActivityToClose ? (
              <>
                <div className="flex items-center gap-2 text-slate-300">
                  <Layers className="w-5 h-5 text-slate-400" />
                  <h3 className="text-sm font-black uppercase tracking-wider">
                    MENUNGGU AKTIVITAS JADWAL / JALUR YANG DITUTUP
                  </h3>
                </div>
                <p className="text-xs text-slate-400">
                  Belum ada jalur selesai atau jadwal aktif untuk sesi tanggal{' '}
                  <strong className="text-slate-200">{formatDateIdShort(selectedDate)}</strong>. Setelah jalur lokasi ditutup dan tidak ada produksi berjalan, tombol Tutup Jalur Produksi akan aktif.
                </p>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2 text-emerald-300">
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <h3 className="text-sm font-black uppercase tracking-wider">
                    SELURUH JALUR PENGIRIMAN SUDAH SELESAI — SIAP TUTUP JALUR PRODUKSI
                  </h3>
                </div>
                <p className="text-xs text-slate-300">
                  Menekan tombol di samping menandakan seluruh produksi tanggal{' '}
                  <strong className="text-white">{formatDateIdShort(selectedDate)}</strong> telah selesai ({formatNumberId(productionSummary.grandTotalCor)} m³).{' '}
                  <strong className="text-amber-200">
                    Semua menu (Jadwal Hari Ini, Buka Jalur, Jadwal &amp; Realisasi, BHP, Pemakaian Material &amp; Stok, dan Tutup Jalur) akan otomatis menutup halaman sesi ini dan menjadi Arsip.
                  </strong>{' '}
                  Jadwal yang belum terealisasi tetap bisa dikirim dari Arsip ke Buka Jalur dan otomatis masuk ke jadwal hari aktif berikutnya.
                </p>
              </>
            )}
          </div>

          {readOnly ? (
            <div className="px-5 py-3.5 rounded-xl bg-violet-950/60 border border-violet-500/50 text-violet-200 text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 shrink-0">
              <Lock className="w-4 h-4 text-violet-300" />
              <span>Mode Baca (Kepala Produksi)</span>
            </div>
          ) : (
            <button
              type="button"
              disabled={!canCloseProduction}
              onClick={handleOpenConfirmModal}
              className={`px-8 py-4 rounded-xl text-sm md:text-base font-black uppercase tracking-wider inline-flex items-center justify-center gap-2.5 border-2 transition-all shrink-0 ${
                canCloseProduction
                  ? 'bg-rose-600 hover:bg-rose-500 active:bg-rose-700 text-white border-rose-300/80 shadow-[0_0_30px_rgba(225,29,72,0.45)] cursor-pointer'
                  : 'bg-slate-900 text-slate-500 border-slate-700 cursor-not-allowed opacity-75'
              }`}
              title={
                isProductionStillRunning
                  ? 'Tidak dapat menutup jalur produksi karena masih ada proses pengiriman/produksi yang berjalan'
                  : isSelectedDateAlreadyClosed
                  ? 'Produksi tanggal ini sudah ditutup dan diarsipkan'
                  : !hasAnyActivityToClose
                  ? 'Belum ada item jalur atau jadwal untuk ditutup'
                  : 'Tutup seluruh sesi produksi hari ini dan arsipkan semua menu'
              }
            >
              <Lock className="w-5 h-5" />
              <span>{isSelectedDateAlreadyClosed ? 'Sudah Ditutup' : 'Tutup Jalur Produksi'}</span>
            </button>
          )}
        </div>
      </div>

      {/* =====================================================================
          4. RIWAYAT TUTUP JALUR PRODUKSI (ARSIP SESI SELESAI)
      ===================================================================== */}
      {closedSessions.length > 0 && (
        <div className="bg-[#0b1222] border border-slate-800 rounded-lg p-4 shrink-0">
          <div className="flex items-center gap-2 pb-2.5 mb-3 border-b border-slate-800">
            <History className="w-4 h-4 text-cyan-400" />
            <h3 className="text-xs font-black uppercase tracking-wider text-white">
              RIWAYAT TUTUP JALUR PRODUKSI ({closedSessions.length})
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-900/90 text-[10px] font-black uppercase text-slate-400 border-b border-slate-700">
                  <th className="px-2.5 py-2 text-left">Tanggal / Waktu Tutup</th>
                  <th className="px-2.5 py-2 text-left">Petugas</th>
                  <th className="px-2.5 py-2 text-center">Jalur</th>
                  <th className="px-2.5 py-2 text-right">Total Cor</th>
                  <th className="px-2.5 py-2 text-left">Rincian Per BP</th>
                  <th className="px-2.5 py-2 text-left">Catatan</th>
                  <th className="px-2.5 py-2 text-center">Cetak</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {closedSessions.map((ses) => (
                  <tr key={ses.id} className="hover:bg-slate-900/50">
                    <td className="px-2.5 py-2 font-mono whitespace-nowrap">
                      <div className="font-bold text-cyan-200">{formatDateIdShort(ses.operationalDate)}</div>
                      <div className="text-[10px] text-slate-500">{formatDateTimeShort(ses.closedAt)}</div>
                    </td>
                    <td className="px-2.5 py-2 font-bold text-slate-200">{ses.closedBy}</td>
                    <td className="px-2.5 py-2 text-center font-mono font-bold text-slate-200">
                      {ses.totalRows}
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono font-black text-emerald-300">
                      {formatNumberId(ses.totalVolume)} m³
                    </td>
                    <td className="px-2.5 py-2 font-mono text-[11px]">
                      <div className="flex flex-wrap gap-1">
                        {ses.bpSummaries.map((bp) => (
                          <span
                            key={bp.bpId}
                            className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-slate-200"
                          >
                            <strong className="text-cyan-300">{bp.bpLabel}</strong>: {formatNumberId(bp.totalVolume)} m³
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-2.5 py-2 text-slate-400">{ses.catatan || '-'}</td>
                    <td className="px-2.5 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => handlePrintSession(ses)}
                        className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 cursor-pointer"
                        title="Cetak laporan Tutup Jalur Produksi"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL KONFIRMASI TUTUP JALUR PRODUKSI
      ===================================================================== */}
      {isConfirmModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setIsConfirmModalOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-[#0d1527] border-2 border-rose-500/60 rounded-xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-rose-950/60 border-b border-rose-500/40 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
                <h3 className="text-sm font-black uppercase tracking-wider text-rose-100">
                  KONFIRMASI TUTUP JALUR PRODUKSI
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsConfirmModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs md:text-sm text-slate-200 leading-relaxed">
                Anda akan menutup seluruh produksi tanggal{' '}
                <strong className="text-white">{formatDateIdLong(selectedDate)}</strong>. Seluruh halaman menu (Jadwal Hari Ini, Buka Jalur, Jadwal &amp; Realisasi, BHP, Pemakaian Material &amp; Stok, dan Tutup Jalur) akan otomatis ditutup dan menjadi <strong className="text-amber-300">Arsip</strong>. Jadwal yang belum terealisasi tetap bisa dikirim dari Arsip ke Buka Jalur.
              </p>

              <div className="rounded-lg bg-slate-950 border border-slate-800 p-3.5 space-y-2 text-xs font-mono">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Jumlah Jalur Selesai:</span>
                  <strong className="text-white">{closedRows.length} lokasi</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Total Cor Final:</span>
                  <strong className="text-cyan-300 text-sm">
                    {formatNumberId(productionSummary.grandTotalCor)} m³
                  </strong>
                </div>
                <div className="pt-2 border-t border-slate-800 flex flex-wrap gap-1.5">
                  {productionSummary.bpSummaries.map((bp) => (
                    <span
                      key={bp.bpId}
                      className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200"
                    >
                      <strong className="text-emerald-300">{bp.bpLabel}</strong>: {formatNumberId(bp.totalVolume)} m³
                    </span>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                    Nama Petugas (Opsional)
                  </label>
                  <input
                    type="text"
                    value={closedByInput}
                    onChange={(e) => setClosedByInput(e.target.value)}
                    placeholder="Admin Ticketing"
                    className="w-full h-9 bg-slate-950 border border-slate-700 focus:border-rose-400 rounded px-2.5 text-xs text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                    Catatan Penutupan (Opsional)
                  </label>
                  <input
                    type="text"
                    value={catatanInput}
                    onChange={(e) => setCatatanInput(e.target.value)}
                    placeholder="Contoh: Shift siang selesai lancar"
                    className="w-full h-9 bg-slate-950 border border-slate-700 focus:border-rose-400 rounded px-2.5 text-xs text-white outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-950/90 border-t border-slate-800 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsConfirmModalOpen(false)}
                className="px-4 py-2 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={!canCloseProduction}
                onClick={handleExecuteCloseProduction}
                className="px-5 py-2 rounded-md bg-rose-600 hover:bg-rose-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Ya, Tutup Jalur Produksi</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
