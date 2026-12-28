import React, { useMemo } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import type { CloudBranchPlantHistoryDoc } from '../../lib/cloudMonitoring';
import {
  LOW_SILO_THRESHOLD_KG,
  SILO_BAR_MAX_KG,
  TvWallPlantEnriched,
  exportRecapToCsv,
  formatDurationMinutes,
  formatNumberId,
  getDisplayUnitCode,
  parseDailyReportJson,
} from './tvWallTypes';

export type RekapSubTab = 'live' | 'archive';

interface TvWallRekapHarianTabProps {
  subTab: RekapSubTab;
  plants: TvWallPlantEnriched[];
  historyDocs: CloudBranchPlantHistoryDoc[];
  historyCollection: string;
  historyLoading: boolean;
  historyError: string | null;
  archiveDate: string;
  todayWib: string;
  branchFilter: string;
  onSubTabChange: (tab: RekapSubTab) => void;
  onBranchFilterChange: (branch: string) => void;
  onArchiveDateChange: (date: string) => void;
  onReloadArchive: () => void;
}

interface RecapGradeRow {
  key: string;
  branchName: string;
  unitCode: string;
  productionDate: string;
  opHours: string;
  grade: string;
  batchCount: number;
  volumeM3: number;
  cementKg: number;
  pasirKg: number;
  batuKg: number;
  airKg: number;
}

export const TvWallRekapHarianTab: React.FC<TvWallRekapHarianTabProps> = ({
  subTab,
  plants,
  historyDocs,
  historyCollection,
  historyLoading,
  historyError,
  archiveDate,
  todayWib,
  branchFilter,
  onSubTabChange,
  onBranchFilterChange,
  onArchiveDateChange,
  onReloadArchive,
}) => {
  const branches = useMemo(() => {
    const set = new Set<string>();
    const list = subTab === 'live' ? plants : historyDocs;
    list.forEach((item) => {
      if (item.branchName) set.add(item.branchName);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  }, [subTab, plants, historyDocs]);

  const { rows, unitCount, totals } = useMemo(() => {
    const outRows: RecapGradeRow[] = [];
    const seenUnits = new Set<string>();
    let totalVol = 0;
    let totalBatch = 0;
    let totalCement = 0;
    let totalPasir = 0;
    let totalBatu = 0;
    let totalAir = 0;

    if (subTab === 'live') {
      const targetUnits = plants.filter((p) => branchFilter === 'ALL' || p.branchName === branchFilter);
      targetUnits.forEach((p) => seenUnits.add(p.docId));

      for (const p of targetUnits) {
        if (!p.isTodayData) continue;
        const unitCode = getDisplayUnitCode(p);
        const opRange =
          p.report?.startTime
            ? `${p.report.startTime}${p.report.endTime ? ` - ${p.report.endTime}` : ''}${
                p.report.durationMinutes !== null ? ` (${formatDurationMinutes(p.report.durationMinutes)})` : ''
              }`
            : '-';

        if (p.report && p.report.grades.length > 0) {
          for (const g of p.report.grades) {
            outRows.push({
              key: `${p.docId}__${g.grade}`,
              branchName: p.branchName,
              unitCode,
              productionDate: p.productionDate,
              opHours: opRange,
              grade: g.grade,
              batchCount: g.batchCount,
              volumeM3: g.volumeM3,
              cementKg: g.cementKg,
              pasirKg: g.pasirKg,
              batuKg: g.batuKg,
              airKg: g.airKg,
            });
            totalVol += g.volumeM3;
            totalBatch += g.batchCount;
            totalCement += g.cementKg;
            totalPasir += g.pasirKg;
            totalBatu += g.batuKg;
            totalAir += g.airKg;
          }
        } else if (p.displayBatchCount > 0 || p.displayVolumeM3 > 0) {
          outRows.push({
            key: `${p.docId}__summary`,
            branchName: p.branchName,
            unitCode,
            productionDate: p.productionDate,
            opHours: opRange,
            grade: p.displayGrade !== '-' ? p.displayGrade : 'LAINNYA',
            batchCount: p.displayBatchCount,
            volumeM3: p.displayVolumeM3,
            cementKg: 0,
            pasirKg: 0,
            batuKg: 0,
            airKg: 0,
          });
          totalVol += p.displayVolumeM3;
          totalBatch += p.displayBatchCount;
        }
      }
    } else {
      const targetDocs = historyDocs.filter((d) => branchFilter === 'ALL' || d.branchName === branchFilter);
      targetDocs.forEach((d) => seenUnits.add(`${d.branchName}__${d.bpCodeFull}`));

      for (const d of targetDocs) {
        const parsed = parseDailyReportJson(d.dailyReportJson);
        const unitCode = getDisplayUnitCode(d);
        const opRange =
          parsed?.startTime
            ? `${parsed.startTime}${parsed.endTime ? ` - ${parsed.endTime}` : ''}${
                parsed.durationMinutes !== null ? ` (${formatDurationMinutes(parsed.durationMinutes)})` : ''
              }`
            : '-';

        if (parsed && parsed.grades.length > 0) {
          for (const g of parsed.grades) {
            outRows.push({
              key: `${d.docId}__${g.grade}`,
              branchName: d.branchName,
              unitCode,
              productionDate: d.productionDate,
              opHours: opRange,
              grade: g.grade,
              batchCount: g.batchCount,
              volumeM3: g.volumeM3,
              cementKg: g.cementKg,
              pasirKg: g.pasirKg,
              batuKg: g.batuKg,
              airKg: g.airKg,
            });
            totalVol += g.volumeM3;
            totalBatch += g.batchCount;
            totalCement += g.cementKg;
            totalPasir += g.pasirKg;
            totalBatu += g.batuKg;
            totalAir += g.airKg;
          }
        } else if (d.totalBatchCount > 0 || d.totalVolumeM3 > 0) {
          outRows.push({
            key: `${d.docId}__summary`,
            branchName: d.branchName,
            unitCode,
            productionDate: d.productionDate,
            opHours: opRange,
            grade: '-',
            batchCount: d.totalBatchCount,
            volumeM3: d.totalVolumeM3,
            cementKg: 0,
            pasirKg: 0,
            batuKg: 0,
            airKg: 0,
          });
          totalVol += d.totalVolumeM3;
          totalBatch += d.totalBatchCount;
        }
      }
    }

    return {
      rows: outRows,
      unitCount: seenUnits.size,
      totals: { totalVol, totalBatch, totalCement, totalPasir, totalBatu, totalAir },
    };
  }, [subTab, plants, historyDocs, branchFilter]);

  const siloCards = useMemo(() => {
    const filtered = plants.filter((p) => branchFilter === 'ALL' || p.branchName === branchFilter);
    return filtered;
  }, [plants, branchFilter]);

  const handleExportCsv = () => {
    const dateTag = subTab === 'live' ? todayWib : archiveDate || 'semua-tanggal';
    const headers = [
      'Tanggal',
      'Cabang',
      'Unit',
      'Jam Operasi',
      'Mutu',
      'Batch',
      'Volume (m3)',
      'Semen (kg)',
      'Pasir (kg)',
      'Batu (kg)',
      'Air (kg)',
    ];
    const dataRows = rows.map((r) => [
      r.productionDate,
      r.branchName,
      r.unitCode,
      r.opHours,
      r.grade,
      r.batchCount,
      r.volumeM3.toFixed(2),
      Math.round(r.cementKg),
      Math.round(r.pasirKg),
      Math.round(r.batuKg),
      Math.round(r.airKg),
    ]);
    exportRecapToCsv(`rekap-produksi-${subTab}-${dateTag}.csv`, headers, dataRows);
  };

  return (
    <div className="space-y-4">
      {/* Sub-tabs & Action Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0a1320] border border-[#1a283d]">
            <button
              type="button"
              onClick={() => onSubTabChange('live')}
              className={`px-3.5 py-1.5 rounded-lg text-[12px] font-semibold transition-colors cursor-pointer ${
                subTab === 'live'
                  ? 'bg-[#17283f] text-white border border-[#2a4262]'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              Rekap Hari Ini (Live)
            </button>
            <button
              type="button"
              onClick={() => onSubTabChange('archive')}
              className={`px-3.5 py-1.5 rounded-lg text-[12px] font-semibold transition-colors cursor-pointer ${
                subTab === 'archive'
                  ? 'bg-[#17283f] text-white border border-[#2a4262]'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              Arsip Histori ({historyCollection})
            </button>
          </div>

          {subTab === 'archive' && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={archiveDate}
                onChange={(e) => onArchiveDateChange(e.target.value)}
                className="h-9 px-3 rounded-lg bg-[#0a1320] border border-[#1a283d] focus:border-[#06b6d4] text-[12px] font-mono text-slate-100 outline-none"
              />
              <button
                type="button"
                onClick={onReloadArchive}
                disabled={historyLoading}
                className="h-9 px-3 rounded-lg bg-[#0a1320] hover:bg-[#111f33] border border-[#1a283d] text-[12px] font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw size={13} className={historyLoading ? 'animate-spin text-[#22d3ee]' : ''} />
                Muat
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <select
            value={branchFilter}
            onChange={(e) => onBranchFilterChange(e.target.value)}
            className="h-9 px-3 rounded-lg bg-[#0a1320] border border-[#1a283d] focus:border-[#06b6d4] text-[12px] font-medium text-slate-100 outline-none cursor-pointer"
          >
            <option value="ALL">Semua Cabang</option>
            {branches.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={rows.length === 0}
            className="h-9 px-3.5 rounded-lg bg-[#0a1320] hover:bg-[#111f33] border border-[#1a283d] text-[12px] font-semibold text-slate-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Download size={13} />
            Ekspor CSV
          </button>
        </div>
      </div>

      {/* 6 KPI Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 rounded-xl bg-[#0a1320] border border-[#1a283d] divide-y md:divide-y-0 md:divide-x divide-[#1a283d] overflow-hidden">
        <div className="px-4 py-4">
          <div className="text-[11.5px] text-slate-400 font-medium">Total Volume</div>
          <div className="mt-2 flex items-baseline gap-1 font-mono">
            <span className="text-[24px] leading-none font-bold text-white">
              {formatNumberId(totals.totalVol, 1)}
            </span>
            <span className="text-[11px] text-slate-400">m³</span>
          </div>
        </div>

        <div className="px-4 py-4">
          <div className="text-[11.5px] text-slate-400 font-medium">Total Batch</div>
          <div className="mt-2 font-mono text-[24px] leading-none font-bold text-white">
            {formatNumberId(totals.totalBatch, 0)}
          </div>
        </div>

        <div className="px-4 py-4">
          <div className="text-[11.5px] text-slate-400 font-medium">Pemakaian Semen</div>
          <div className="mt-2 flex items-baseline gap-1 font-mono">
            <span className="text-[24px] leading-none font-bold text-[#22d3ee]">
              {formatNumberId(totals.totalCement, 0)}
            </span>
            <span className="text-[11px] text-slate-400">kg</span>
          </div>
        </div>

        <div className="px-4 py-4">
          <div className="text-[11.5px] text-slate-400 font-medium">Pemakaian Pasir</div>
          <div className="mt-2 flex items-baseline gap-1 font-mono">
            <span className="text-[24px] leading-none font-bold text-white">
              {formatNumberId(totals.totalPasir, 0)}
            </span>
            <span className="text-[11px] text-slate-400">kg</span>
          </div>
        </div>

        <div className="px-4 py-4">
          <div className="text-[11.5px] text-slate-400 font-medium">Pemakaian Batu</div>
          <div className="mt-2 flex items-baseline gap-1 font-mono">
            <span className="text-[24px] leading-none font-bold text-white">
              {formatNumberId(totals.totalBatu, 0)}
            </span>
            <span className="text-[11px] text-slate-400">kg</span>
          </div>
        </div>

        <div className="px-4 py-4">
          <div className="text-[11.5px] text-slate-400 font-medium">Pemakaian Air</div>
          <div className="mt-2 flex items-baseline gap-1 font-mono">
            <span className="text-[24px] leading-none font-bold text-[#22d3ee]">
              {formatNumberId(totals.totalAir, 0)}
            </span>
            <span className="text-[11px] text-slate-400">kg</span>
          </div>
        </div>
      </div>

      {/* Table: Rincian Produksi per Unit & Mutu Beton */}
      <div className="rounded-xl bg-[#0a1320] border border-[#1a283d] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#162235] flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[13.5px] font-bold text-white">Rincian Produksi per Unit & Mutu Beton</h3>
          <span className="font-mono text-[11.5px] text-slate-400">
            {rows.length} baris mutu · {unitCount} unit
          </span>
        </div>

        {subTab === 'archive' && historyError && (
          <div className="mx-5 my-3 px-3.5 py-2.5 rounded-lg bg-rose-950/50 border border-rose-500/40 text-[12px] text-rose-200">
            Gagal memuat arsip histori: {historyError}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#162235] text-[11.5px] text-slate-400 font-medium">
                <th className="px-5 py-3">Cabang</th>
                <th className="px-4 py-3">Unit</th>
                <th className="px-4 py-3">Jam Operasi</th>
                <th className="px-4 py-3">Mutu</th>
                <th className="px-4 py-3 text-right">Batch</th>
                <th className="px-4 py-3 text-right">Volume (m³)</th>
                <th className="px-4 py-3 text-right">Semen (kg)</th>
                <th className="px-4 py-3 text-right">Pasir (kg)</th>
                <th className="px-4 py-3 text-right">Batu (kg)</th>
                <th className="px-5 py-3 text-right">Air (kg)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#132033] text-[12px]">
              {subTab === 'archive' && historyLoading ? (
                <tr>
                  <td colSpan={10} className="px-5 py-10 text-center text-slate-400">
                    Memuat data arsip histori...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-5 py-10 text-center text-slate-400">
                    {subTab === 'live'
                      ? `Belum ada rincian produksi mutu beton untuk tanggal ${todayWib}.`
                      : `Belum ada dokumen arsip pada tanggal ${archiveDate}.`}
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.key} className="hover:bg-[#0e1b2d] transition-colors">
                    <td className="px-5 py-3 font-mono text-slate-200 whitespace-nowrap">{r.branchName}</td>
                    <td className="px-4 py-3 font-mono font-bold text-white whitespace-nowrap">{r.unitCode}</td>
                    <td className="px-4 py-3 font-mono text-slate-300 whitespace-nowrap">{r.opHours}</td>
                    <td className="px-4 py-3 font-mono font-bold text-[#22d3ee] whitespace-nowrap">{r.grade}</td>
                    <td className="px-4 py-3 font-mono text-right text-slate-100 whitespace-nowrap">
                      {formatNumberId(r.batchCount, 0)}
                    </td>
                    <td className="px-4 py-3 font-mono text-right font-bold text-white whitespace-nowrap">
                      {formatNumberId(r.volumeM3, 1)}
                    </td>
                    <td className="px-4 py-3 font-mono text-right text-slate-100 whitespace-nowrap">
                      {formatNumberId(r.cementKg, 0)}
                    </td>
                    <td className="px-4 py-3 font-mono text-right text-slate-100 whitespace-nowrap">
                      {formatNumberId(r.pasirKg, 0)}
                    </td>
                    <td className="px-4 py-3 font-mono text-right text-slate-100 whitespace-nowrap">
                      {formatNumberId(r.batuKg, 0)}
                    </td>
                    <td className="px-5 py-3 font-mono text-right text-slate-100 whitespace-nowrap">
                      {formatNumberId(r.airKg, 0)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Panel: Stok Silo Semen Seluruh Cabang */}
      <div className="rounded-xl bg-[#0a1320] border border-[#1a283d] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h3 className="text-[13.5px] font-bold text-white">Stok Silo Semen Seluruh Cabang</h3>
          <span className="text-[11.5px] font-mono text-slate-400">
            Ambang peringatan stok rendah: &lt; {formatNumberId(LOW_SILO_THRESHOLD_KG, 0)} kg
          </span>
        </div>

        {siloCards.length === 0 ? (
          <div className="py-8 text-center text-[12.5px] text-slate-400">Belum ada data stok silo tersedia.</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {siloCards.map((unit) => {
              const code = getDisplayUnitCode(unit);
              return (
                <div key={unit.docId} className="rounded-xl bg-[#08101c] border border-[#18263b] p-4">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="min-w-0 truncate">
                      <span className="font-mono text-[13.5px] font-bold text-white">{code}</span>
                      <span className="ml-2 font-mono text-[10.5px] text-slate-400 uppercase">
                        {unit.branchName}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-[11.5px] font-bold text-[#22d3ee]">
                      {unit.silos.length} Silo · Total {formatNumberId(unit.totalSiloKg, 0)} kg
                    </span>
                  </div>

                  {unit.silos.length === 0 ? (
                    <div className="text-[11.5px] font-mono text-slate-500">Data silo belum tersedia</div>
                  ) : (
                    <div className="space-y-2.5">
                      {unit.silos.map((s) => {
                        const isLow = s.stockKg < LOW_SILO_THRESHOLD_KG;
                        const maxVal = Math.max(SILO_BAR_MAX_KG, ...unit.silos.map((x) => x.stockKg));
                        const pct = Math.min(100, Math.max(s.stockKg > 0 ? 2 : 0, (s.stockKg / maxVal) * 100));
                        return (
                          <div key={s.siloNumber} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 font-mono text-[11.5px]">
                              <span className="text-slate-300">Silo {s.siloNumber}</span>
                              <span className={isLow ? 'text-[#f59e0b] font-bold' : 'text-slate-100 font-semibold'}>
                                {isLow ? `▲ Stok Rendah · ` : ''}
                                {formatNumberId(s.stockKg, 0)} kg
                              </span>
                            </div>
                            <div className="h-[6px] w-full rounded-full bg-[#132135] overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${
                                  isLow ? 'bg-[#f59e0b]' : 'bg-[#06b6d4]'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
