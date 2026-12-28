import React, { useMemo } from 'react';
import { ArrowUpRight, RefreshCw, Search } from 'lucide-react';
import {
  LOW_SILO_THRESHOLD_KG,
  TvWallGridCols,
  TvWallPlantEnriched,
  TvWallStatusFilter,
  formatNumberId,
  formatRelativeAge,
  formatWibTime,
  getDisplayUnitCode,
} from './tvWallTypes';

interface TvWallGridTabProps {
  plants: TvWallPlantEnriched[];
  todayWib: string;
  nowMs: number;
  lastSyncAt: number | null;
  isFetching: boolean;
  configured: boolean;
  isElectron: boolean;
  branchFilter: string;
  statusFilter: TvWallStatusFilter;
  searchQuery: string;
  gridCols: TvWallGridCols;
  onBranchFilterChange: (branch: string) => void;
  onStatusFilterChange: (status: TvWallStatusFilter) => void;
  onSearchQueryChange: (q: string) => void;
  onGridColsChange: (cols: TvWallGridCols) => void;
  onRefresh: () => void;
  onOpenDetailScada: (docId: string) => void;
  onOpenSettings: () => void;
}

export const TvWallGridTab: React.FC<TvWallGridTabProps> = ({
  plants,
  todayWib,
  nowMs,
  lastSyncAt,
  isFetching,
  configured,
  isElectron,
  branchFilter,
  statusFilter,
  searchQuery,
  gridCols,
  onBranchFilterChange,
  onStatusFilterChange,
  onSearchQueryChange,
  onGridColsChange,
  onRefresh,
  onOpenDetailScada,
  onOpenSettings,
}) => {
  const branches = useMemo(() => {
    const set = new Set<string>();
    plants.forEach((p) => {
      if (p.branchName) set.add(p.branchName);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  }, [plants]);

  const kpis = useMemo(() => {
    let totalVol = 0;
    let totalBatch = 0;
    let operating = 0;
    let liveMirror = 0;
    let stale = 0;
    for (const p of plants) {
      totalVol += p.displayVolumeM3;
      totalBatch += p.displayBatchCount;
      if (p.isOperating) operating += 1;
      if (p.isLiveMirrorOn) liveMirror += 1;
      if (p.isStale) stale += 1;
    }
    return { totalVol, totalBatch, operating, liveMirror, stale, total: plants.length };
  }, [plants]);

  const filteredPlants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return plants.filter((p) => {
      if (branchFilter !== 'ALL' && p.branchName !== branchFilter) return false;
      if (statusFilter === 'active' && p.badgeType !== 'active') return false;
      if (statusFilter === 'live_mirror' && !p.isLiveMirrorOn) return false;
      if (statusFilter === 'idle' && p.badgeType !== 'idle') return false;
      if (statusFilter === 'offline' && p.badgeType !== 'offline') return false;
      if (q) {
        const hay = [
          p.bpCodeFull,
          p.bpFullName,
          p.branchName,
          p.bpLabel,
          p.displayGrade,
          p.currentConcreteGrade,
          p.mirror?.pelanggan || '',
          p.mirror?.lokasi || '',
          p.mirror?.noKendaraan || '',
          p.mirror?.sopir || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [plants, branchFilter, statusFilter, searchQuery]);

  const gridClass =
    gridCols === '2'
      ? 'grid-cols-1 md:grid-cols-2'
      : gridCols === '3'
      ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
      : gridCols === '4'
      ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4'
      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4';

  const statusTabs: Array<{ id: TvWallStatusFilter; label: string }> = [
    { id: 'all', label: 'Semua' },
    { id: 'active', label: 'Aktif' },
    { id: 'live_mirror', label: 'Live Mirror' },
    { id: 'idle', label: 'Idle' },
    { id: 'offline', label: 'Offline' },
  ];

  const colOptions: Array<{ id: TvWallGridCols; label: string }> = [
    { id: 'auto', label: 'Auto' },
    { id: '2', label: '2 Kol' },
    { id: '3', label: '3 Kol' },
    { id: '4', label: '4 Kol' },
  ];

  return (
    <div className="space-y-4">
      {/* 5 KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 rounded-xl bg-[#0a1320] border border-[#1a283d] divide-y lg:divide-y-0 lg:divide-x divide-[#1a283d] overflow-hidden">
        <div className="px-5 py-4">
          <div className="text-[12px] text-slate-400 font-medium">Total Produksi ({todayWib})</div>
          <div className="mt-2 flex items-baseline gap-1.5 font-mono">
            <span className="text-[30px] leading-none font-bold text-white tracking-tight">
              {formatNumberId(kpis.totalVol, 1)}
            </span>
            <span className="text-xs text-slate-400">m³</span>
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-[12px] text-slate-400 font-medium">Total Batch Hari Ini</div>
          <div className="mt-2 flex items-baseline gap-1.5 font-mono">
            <span className="text-[30px] leading-none font-bold text-white tracking-tight">
              {formatNumberId(kpis.totalBatch, 0)}
            </span>
            <span className="text-xs text-slate-400">batch</span>
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-[12px] text-slate-400 font-medium">Unit Beroperasi</div>
          <div className="mt-2 flex items-baseline gap-1.5 font-mono">
            <span className="text-[30px] leading-none font-bold text-[#10b981] tracking-tight">
              {kpis.operating}
            </span>
            <span className="text-xs text-slate-400">/ {kpis.total} unit</span>
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-[12px] text-slate-400 font-medium">Live Mirroring Aktif</div>
          <div className="mt-2 flex items-baseline gap-1.5 font-mono">
            <span className="text-[30px] leading-none font-bold text-[#22d3ee] tracking-tight">
              {kpis.liveMirror}
            </span>
            <span className="text-xs text-slate-400">· {kpis.stale} stale</span>
          </div>
        </div>

        <div className="px-5 py-4 col-span-2 lg:col-span-1">
          <div className="text-[12px] text-slate-400 font-medium">Sinkronisasi Data</div>
          <div className="mt-2 font-mono text-[19px] leading-tight font-bold text-white">
            {lastSyncAt ? `${formatWibTime(lastSyncAt)} WIB` : '--:--:-- WIB'}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            {lastSyncAt ? formatRelativeAge(lastSyncAt, nowMs) : 'Menunggu sinkronisasi'}
          </div>
        </div>
      </div>

      {/* Filter Bar Row 1: Branch pills + Status pills */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#0a1320] border border-[#1a283d]">
          <button
            type="button"
            onClick={() => onBranchFilterChange('ALL')}
            className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold transition-colors cursor-pointer ${
              branchFilter === 'ALL'
                ? 'bg-[#17283f] text-white border border-[#2a4262]'
                : 'text-slate-300 hover:text-white border border-transparent'
            }`}
          >
            Semua Cabang ({plants.length})
          </button>
          {branches.map((branch) => (
            <button
              key={branch}
              type="button"
              onClick={() => onBranchFilterChange(branch)}
              className={`px-3 py-1.5 rounded-lg text-[12px] font-medium transition-colors cursor-pointer ${
                branchFilter === branch
                  ? 'bg-[#17283f] text-white border border-[#2a4262]'
                  : 'text-slate-300 hover:text-white border border-transparent'
              }`}
            >
              {branch}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#0a1320] border border-[#1a283d]">
          {statusTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onStatusFilterChange(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold transition-colors cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-[#0b333d] text-[#22d3ee] border border-[#0e7490]'
                  : 'text-slate-300 hover:text-white border border-transparent'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Filter Bar Row 2: Search + Column Switch + Segarkan */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative w-full sm:w-56">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder="Cari unit, mutu, pelanggan..."
            className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#0a1320] border border-[#1a283d] focus:border-[#06b6d4] text-[12px] text-slate-100 placeholder:text-slate-500 outline-none"
          />
        </div>

        <div className="flex items-center gap-0.5 p-1 rounded-lg bg-[#0a1320] border border-[#1a283d]">
          {colOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onGridColsChange(opt.id)}
              className={`px-2.5 py-1 rounded-md text-[11.5px] font-semibold transition-colors cursor-pointer ${
                gridCols === opt.id
                  ? 'bg-[#17283f] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isFetching}
          className="h-9 px-3.5 rounded-lg bg-[#0a1320] hover:bg-[#111f33] border border-[#1a283d] hover:border-[#2a4262] text-[12px] font-semibold text-slate-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          <RefreshCw size={13} className={isFetching ? 'animate-spin text-[#22d3ee]' : 'text-slate-300'} />
          Segarkan
        </button>
      </div>

      {/* Empty State */}
      {filteredPlants.length === 0 ? (
        <div className="rounded-xl bg-[#0a1320] border border-[#1a283d] px-6 py-16 text-center">
          <div className="text-base font-bold text-white">
            {!configured && isElectron
              ? 'Kunci akses server (.json) belum terpasang'
              : plants.length === 0
              ? isElectron
                ? 'Belum ada data unit Batching Plant dari server'
                : 'Aplikasi berjalan di mode pratinjau browser'
              : 'Tidak ada unit yang cocok dengan filter saat ini'}
          </div>
          <p className="mt-1.5 text-[13px] text-slate-400">
            {!configured && isElectron
              ? 'Buka tab Pengaturan untuk mengimpor file kredensial Firebase Service Account (.json) read-only.'
              : plants.length === 0 && !isElectron
              ? 'Buka aplikasi Windows Portable (.exe) untuk koneksi langsung read-only ke Firebase Firestore.'
              : 'Coba ubah filter cabang, status, atau kata kunci pencarian.'}
          </p>
          {!configured && isElectron && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="mt-4 px-4 py-2 rounded-lg bg-[#06b6d4] hover:bg-[#22d3ee] text-slate-950 text-[12px] font-bold cursor-pointer"
            >
              Buka Pengaturan
            </button>
          )}
        </div>
      ) : (
        /* Grid Unit Cards */
        <div className={`grid gap-3.5 ${gridClass}`}>
          {filteredPlants.map((plant) => {
            const unitCode = getDisplayUnitCode(plant);
            const borderClass =
              plant.badgeType === 'active'
                ? 'border-[#10b981]/50 hover:border-[#10b981]/80'
                : plant.badgeType === 'offline'
                ? 'border-[#882841]/70 hover:border-[#e11d48]/80'
                : 'border-[#1f3149] hover:border-[#355276]';

            const topBarAccent =
              plant.badgeType === 'active'
                ? 'bg-[#10b981]'
                : plant.badgeType === 'offline'
                ? 'bg-[#e11d48]'
                : 'bg-[#475569]';

            const opHours =
              plant.isTodayData && plant.report?.startTime
                ? `${plant.report.startTime}${plant.report.endTime ? ` - ${plant.report.endTime}` : ''}`
                : null;

            return (
              <div
                key={plant.docId}
                onClick={() => onOpenDetailScada(plant.docId)}
                className={`group relative rounded-xl bg-[#0a1320] border ${borderClass} overflow-hidden transition-colors cursor-pointer flex flex-col`}
              >
                {/* Thin colored top indicator bar */}
                <div className={`h-[2px] w-full opacity-60 ${topBarAccent}`} />

                <div className="p-4 flex flex-col flex-1">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[15px] font-bold text-white tracking-wide truncate">
                          {unitCode}
                        </span>
                        <ArrowUpRight
                          size={14}
                          className="text-slate-500 group-hover:text-[#22d3ee] transition-colors shrink-0"
                        />
                      </div>
                      <div className="mt-0.5 text-[11px] font-mono text-slate-400 truncate uppercase">
                        {plant.branchName} · {plant.bpFullName}
                      </div>
                    </div>

                    {plant.badgeType === 'active' && (
                      <span className="shrink-0 font-mono text-[11px] font-bold text-[#10b981] inline-flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#10b981] animate-pulse" />
                        ACTIVE
                      </span>
                    )}
                    {plant.badgeType === 'offline' && (
                      <span className="shrink-0 font-mono text-[11px] font-bold text-[#f43f5e] whitespace-nowrap">
                        ✕ OFFLINE / STALE
                      </span>
                    )}
                    {plant.badgeType === 'idle' && (
                      <span className="shrink-0 font-mono text-[11px] font-bold text-slate-400 inline-flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
                        IDLE
                      </span>
                    )}
                  </div>

                  {/* 4-column metric row */}
                  <div className="mt-4 pb-3.5 border-b border-[#162235] grid grid-cols-4 gap-2">
                    <div className="min-w-0">
                      <div className="text-[10.5px] text-slate-400 truncate">Volume Hari Ini</div>
                      <div className="mt-1 font-mono flex items-baseline gap-0.5">
                        <span className="text-[17px] font-bold text-white leading-none">
                          {formatNumberId(plant.displayVolumeM3, 1)}
                        </span>
                        <span className="text-[10px] text-slate-400">m³</span>
                      </div>
                    </div>

                    <div className="min-w-0">
                      <div className="text-[10.5px] text-slate-400 truncate">Total Batch</div>
                      <div className="mt-1 font-mono text-[17px] font-bold text-white leading-none">
                        {formatNumberId(plant.displayBatchCount, 0)}
                      </div>
                    </div>

                    <div className="min-w-0">
                      <div className="text-[10.5px] text-slate-400 truncate">Mutu Aktif</div>
                      <div
                        className={`mt-1 font-mono text-[16px] font-bold leading-none truncate ${
                          plant.displayGrade !== '-' ? 'text-[#22d3ee]' : 'text-slate-500'
                        }`}
                      >
                        {plant.displayGrade}
                      </div>
                    </div>

                    <div className="min-w-0">
                      <div className="text-[10.5px] text-slate-400 truncate">Volume Aktif</div>
                      <div className="mt-1 font-mono text-[16px] font-bold leading-none text-slate-300">
                        {plant.displayActiveVolumeM3 !== null
                          ? `${formatNumberId(plant.displayActiveVolumeM3, 1)}`
                          : '-'}
                      </div>
                    </div>
                  </div>

                  {/* Live Mirroring & Jam Operasi */}
                  <div className="py-3 border-b border-[#162235] space-y-1.5 text-[11.5px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400">Live Mirroring PC Cabang</span>
                      <span
                        className={`font-mono font-bold text-[11px] ${
                          plant.isLiveMirrorOn ? 'text-[#22d3ee]' : 'text-slate-500'
                        }`}
                      >
                        {plant.isLiveMirrorOn ? 'AKTIF' : 'NONAKTIF'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400">
                        {opHours ? `Jam Operasi (${todayWib})` : `Produksi Tanggal ${todayWib}`}
                      </span>
                      <span className={`font-mono text-[11px] ${opHours ? 'text-slate-200 font-semibold' : 'text-slate-500'}`}>
                        {opHours || 'Belum ada'}
                      </span>
                    </div>
                  </div>

                  {/* Stok Semen Silo Mini-Grid */}
                  <div className="py-3 flex-1">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[11.5px] font-semibold text-slate-300">
                        Stok Semen {plant.silos.length} Silo
                      </span>
                      <span className="font-mono text-[11.5px] font-bold text-[#22d3ee]">
                        Total {formatNumberId(plant.totalSiloKg, 0)} kg
                      </span>
                    </div>
                    {plant.silos.length === 0 ? (
                      <div className="text-[11px] font-mono text-slate-500">Data silo belum tersedia</div>
                    ) : (
                      <div className="grid grid-cols-3 gap-x-3 gap-y-1 font-mono text-[11px]">
                        {plant.silos.map((s) => {
                          const isLow = s.stockKg < LOW_SILO_THRESHOLD_KG;
                          return (
                            <div key={s.siloNumber} className="flex items-center justify-between gap-1 min-w-0">
                              <span className="text-slate-400 truncate">Silo {s.siloNumber}</span>
                              <span className={isLow ? 'text-[#f59e0b] font-bold' : 'text-slate-200 font-semibold'}>
                                {formatNumberId(s.stockKg, 0)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Card Footer */}
                  <div className="pt-2.5 border-t border-[#162235] flex items-end justify-between gap-2">
                    <div className="font-mono text-[11px] text-slate-400 leading-snug">
                      Update {formatWibTime(plant.lastUpdatedMillis)} WIB ({formatRelativeAge(plant.lastUpdatedMillis, nowMs)})
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenDetailScada(plant.docId);
                      }}
                      className="shrink-0 text-[11px] font-semibold text-slate-200 hover:text-[#22d3ee] transition-colors cursor-pointer text-right leading-tight"
                    >
                      Detail
                      <br />
                      SCADA
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
