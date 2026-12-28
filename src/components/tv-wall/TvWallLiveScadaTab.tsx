import React from 'react';
import { ArrowLeft, Gauge, Truck, Zap } from 'lucide-react';
import {
  LOW_SILO_THRESHOLD_KG,
  SILO_BAR_MAX_KG,
  TvWallPlantEnriched,
  formatNumberId,
  formatRelativeAge,
  formatWibTime,
  getDisplayUnitCode,
} from './tvWallTypes';

interface TvWallLiveScadaTabProps {
  plants: TvWallPlantEnriched[];
  selectedDocId: string;
  todayWib: string;
  nowMs: number;
  autoRotateSec: number;
  onSelectUnit: (docId: string) => void;
  onBackToWall: () => void;
}

const DEVICE_LABELS: Array<{ key: string; label: string }> = [
  { key: 'mixer', label: 'Mixer' },
  { key: 'convBottom', label: 'Conv Bottom' },
  { key: 'convUpper', label: 'Conv Upper' },
  { key: 'compressor', label: 'Compressor' },
  { key: 'vibrator', label: 'Vibrator' },
  { key: 'screwSemen', label: 'Screw Semen' },
  { key: 'valveWater', label: 'Valve Water' },
  { key: 'gatePasirSilo', label: 'Gate Pasir Silo' },
  { key: 'gateBatuSilo', label: 'Gate Batu Silo' },
  { key: 'gatePasirHopper', label: 'Gate Pasir Hopper' },
  { key: 'gateBatuHopper', label: 'Gate Batu Hopper' },
  { key: 'gateSemenHopper', label: 'Gate Semen Hopper' },
  { key: 'gateWaterHopper', label: 'Gate Water Hopper' },
  { key: 'waitingHopper', label: 'Waiting Hopper' },
];

export const TvWallLiveScadaTab: React.FC<TvWallLiveScadaTabProps> = ({
  plants,
  selectedDocId,
  todayWib,
  nowMs,
  autoRotateSec,
  onSelectUnit,
  onBackToWall,
}) => {
  const selected = plants.find((p) => p.docId === selectedDocId) || plants[0] || null;

  if (!selected) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBackToWall}
          className="h-9 px-3.5 rounded-lg bg-[#0a1320] hover:bg-[#111f33] border border-[#1a283d] text-[12px] font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft size={14} />
          TV Wall
        </button>
        <div className="rounded-xl bg-[#0a1320] border border-[#1a283d] px-6 py-16 text-center">
          <div className="text-[15px] font-bold text-white">Belum ada unit Batching Plant yang tersedia</div>
          <p className="mt-1 text-[12.5px] text-slate-400">
            Pastikan kunci akses server sudah terpasang di tab Pengaturan dan data unit telah tersinkronisasi.
          </p>
        </div>
      </div>
    );
  }

  const unitCode = getDisplayUnitCode(selected);
  const mirror = selected.mirror;
  const isMirrorLive = selected.isLiveMirrorOn && Boolean(mirror);
  const modeOperasiText = isMirrorLive && mirror?.operationMode ? mirror.operationMode : 'MIRROR OFF';

  return (
    <div className="space-y-3.5">
      {/* Top Unit Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBackToWall}
            className="h-9 px-3.5 rounded-lg bg-[#0a1320] hover:bg-[#111f33] border border-[#1a283d] text-[12px] font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <ArrowLeft size={14} />
            TV Wall
          </button>

          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#0a1320] border border-[#1a283d] max-w-full overflow-x-auto">
            {plants.map((p) => {
              const code = getDisplayUnitCode(p);
              const isSelected = p.docId === selected.docId;
              const dotColor =
                p.badgeType === 'active'
                  ? 'text-[#10b981]'
                  : p.badgeType === 'offline'
                  ? 'text-[#f43f5e]'
                  : 'text-slate-400';
              return (
                <button
                  key={p.docId}
                  type="button"
                  onClick={() => onSelectUnit(p.docId)}
                  className={`px-3 py-1.5 rounded-lg font-mono text-[11.5px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                    isSelected
                      ? 'bg-[#17283f] text-white border border-[#2a4262]'
                      : 'text-slate-300 hover:text-white border border-transparent'
                  }`}
                >
                  <span className={dotColor}>{p.badgeType === 'offline' ? '×' : '•'}</span>
                  {code}
                </button>
              );
            })}
          </div>
        </div>

        <div className="font-mono text-[11.5px] text-slate-400 shrink-0">
          {autoRotateSec > 0 ? `Auto-Rotate ${autoRotateSec} dtk · ` : ''}
          Update: {formatWibTime(selected.lastUpdatedMillis)} WIB ({formatRelativeAge(selected.lastUpdatedMillis, nowMs)})
        </div>
      </div>

      {/* Selected Unit Summary Header Card */}
      <div className="rounded-xl bg-[#0a1320] border border-[#1a283d] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-mono text-[20px] font-bold text-white tracking-wide">{unitCode}</h2>
            {selected.badgeType === 'active' && (
              <span className="font-mono text-[11.5px] font-bold text-[#10b981] inline-flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#10b981] animate-pulse" />
                ACTIVE
              </span>
            )}
            {selected.badgeType === 'offline' && (
              <span className="font-mono text-[11.5px] font-bold text-[#f43f5e]">✕ OFFLINE / STALE</span>
            )}
            {selected.badgeType === 'idle' && (
              <span className="font-mono text-[11.5px] font-bold text-slate-400">• IDLE</span>
            )}
          </div>
          <div className="mt-1 font-mono text-[12px] text-slate-400 uppercase">
            {selected.branchName} · {selected.bpFullName} · Tanggal Produksi{' '}
            <span className="text-slate-200">{selected.productionDate || todayWib}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 shrink-0">
          <div>
            <div className="text-[11px] text-slate-400">Produksi Hari Ini ({todayWib})</div>
            <div className="mt-0.5 font-mono flex items-baseline gap-1">
              <span className="text-[22px] font-bold text-white leading-none">
                {formatNumberId(selected.displayVolumeM3, 1)}
              </span>
              <span className="text-xs text-slate-400">m³</span>
            </div>
          </div>

          <div>
            <div className="text-[11px] text-slate-400">Total Batch</div>
            <div className="mt-0.5 font-mono text-[22px] font-bold text-white leading-none">
              {formatNumberId(selected.displayBatchCount, 0)}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-slate-400">Mode Operasi</div>
            <div
              className={`mt-0.5 font-mono text-[15px] font-bold leading-tight ${
                modeOperasiText === 'PRODUKSI'
                  ? 'text-[#10b981]'
                  : modeOperasiText === 'SIMULASI'
                  ? 'text-[#f59e0b]'
                  : 'text-[#22d3ee]'
              }`}
            >
              {modeOperasiText}
            </div>
          </div>
        </div>
      </div>

      {/* Main SCADA Body */}
      {!isMirrorLive || !mirror ? (
        <div className="rounded-xl bg-[#0a1320] border border-[#1a283d] px-6 py-16 text-center">
          <div className="text-[16px] font-bold text-white">
            Live Mirroring pada PC Cabang {unitCode} sedang NONAKTIF
          </div>
          <p className="mt-2 text-[13px] text-slate-400">
            {selected.isTodayData && selected.displayBatchCount > 0
              ? `Data produksi hari ini tersedia (${formatNumberId(selected.displayVolumeM3, 1)} m³ / ${selected.displayBatchCount} batch), namun siaran Live SCADA dari PC cabang sedang mati atau belum diperbarui.`
              : `Belum ada data produksi maupun live mirroring untuk tanggal ${todayWib}.`}
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {/* Row 1: Order Info & Cycle Telemetry */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-3.5">
            <div className="xl:col-span-2 rounded-xl bg-[#0a1320] border border-[#1a283d] p-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#162235]">
                <div className="flex items-center gap-2 text-[13px] font-bold text-white">
                  <Truck size={15} className="text-[#22d3ee]" />
                  Informasi Pengiriman & Produksi Aktif
                </div>
                <div className="flex items-center gap-2 font-mono text-[11px]">
                  <span className="px-2 py-0.5 rounded bg-[#0b333d] border border-[#0e7490] text-[#22d3ee] font-bold">
                    {mirror.productionState || 'IDLE'}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#142235] border border-[#243752] text-slate-200 font-semibold">
                    {mirror.batchingMode || 'AUTO'}
                  </span>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12px]">
                <div>
                  <div className="text-slate-400 text-[11px]">Mutu Beton</div>
                  <div className="mt-0.5 font-mono text-[16px] font-bold text-[#22d3ee]">
                    {mirror.recipeName || '-'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400 text-[11px]">Volume Order</div>
                  <div className="mt-0.5 font-mono text-[16px] font-bold text-white">
                    {formatNumberId(Number(mirror.volume) || 0, 1)} m³
                  </div>
                </div>
                <div>
                  <div className="text-slate-400 text-[11px]">Slump</div>
                  <div className="mt-0.5 font-mono text-[15px] font-bold text-slate-100">
                    {mirror.slump || '-'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400 text-[11px]">Siklus / Mixing</div>
                  <div className="mt-0.5 font-mono text-[15px] font-bold text-[#10b981]">
                    {mirror.currentCycle || 0} / {mirror.totalCycles || 0}
                    {Number(mirror.mixingCountdown) > 0 ? ` · ${mirror.mixingCountdown} dtk` : ''}
                  </div>
                </div>

                <div>
                  <div className="text-slate-400 text-[11px]">Pelanggan</div>
                  <div className="mt-0.5 font-semibold text-slate-100 truncate">{mirror.pelanggan || '-'}</div>
                </div>
                <div>
                  <div className="text-slate-400 text-[11px]">Lokasi Proyek</div>
                  <div className="mt-0.5 font-semibold text-slate-100 truncate">{mirror.lokasi || '-'}</div>
                </div>
                <div>
                  <div className="text-slate-400 text-[11px]">No. Kendaraan</div>
                  <div className="mt-0.5 font-mono font-bold text-white">{mirror.noKendaraan || '-'}</div>
                </div>
                <div>
                  <div className="text-slate-400 text-[11px]">Sopir</div>
                  <div className="mt-0.5 font-semibold text-slate-100 truncate">{mirror.sopir || '-'}</div>
                </div>
              </div>
            </div>

            {/* Right: Mixer & Mechanical Telemetry */}
            <div className="rounded-xl bg-[#0a1320] border border-[#1a283d] p-4 flex flex-col justify-between gap-3">
              <div className="flex items-center gap-2 pb-2.5 border-b border-[#162235] text-[13px] font-bold text-white">
                <Gauge size={15} className="text-[#22d3ee]" />
                Telemetri Mesin (Read-Only)
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div className="p-2.5 rounded-lg bg-[#060d17] border border-[#162235]">
                  <div className="text-[10.5px] text-slate-400">Tekanan Angin</div>
                  <div className="mt-1 font-mono text-[16px] font-bold text-white">
                    {formatNumberId(Number(mirror.airPressure) || 0, 1)}
                    <span className="text-[10px] text-slate-400 ml-0.5">psi</span>
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#060d17] border border-[#162235]">
                  <div className="text-[10.5px] text-slate-400">Arus Mixer</div>
                  <div className="mt-1 font-mono text-[16px] font-bold text-[#22d3ee]">
                    {mirror.ampere !== null && mirror.ampere !== undefined
                      ? formatNumberId(Number(mirror.ampere), 1)
                      : '-'}
                    <span className="text-[10px] text-slate-400 ml-0.5">A</span>
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#060d17] border border-[#162235]">
                  <div className="text-[10.5px] text-slate-400">Pintu Mixer</div>
                  <div className="mt-1 font-mono text-[16px] font-bold text-white">
                    {formatNumberId(Number(mirror.mixerDoorPercent) || 0, 0)}%
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between text-[11.5px] font-mono pt-1">
                <span className="text-slate-400">Status Pintu:</span>
                <span className="text-[#10b981] font-bold">{mirror.mixerDoorStateText || 'CLOSED'}</span>
              </div>
              <div className="flex items-center justify-between text-[11.5px] font-mono">
                <span className="text-slate-400">Silo Aktif:</span>
                <span className="text-[#22d3ee] font-bold truncate ml-2">{mirror.activeSiloSemen || '-'}</span>
              </div>
            </div>
          </div>

          {/* Row 2: 4 Timbangan / Scale Bars */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {(
              [
                { label: 'Timbangan Pasir', val: mirror.scales?.pasir },
                { label: 'Timbangan Batu', val: mirror.scales?.batu },
                { label: 'Timbangan Semen', val: mirror.scales?.semen },
                { label: 'Timbangan Air', val: mirror.scales?.air },
              ] as const
            ).map((scale) => {
              const actual = Number(scale.val?.actual) || 0;
              const target = Number(scale.val?.target) || 0;
              const pct = target > 0 ? Math.min(100, Math.max(0, (actual / target) * 100)) : 0;
              const isFull = target > 0 && actual >= target * 0.98;
              return (
                <div key={scale.label} className="rounded-xl bg-[#0a1320] border border-[#1a283d] p-4">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-slate-300 font-semibold">{scale.label}</span>
                    <span className="font-mono text-[11px] text-slate-400">{pct.toFixed(0)}%</span>
                  </div>
                  <div className="mt-2 font-mono flex items-baseline justify-between gap-2">
                    <span className="text-[22px] font-bold text-white leading-none">
                      {formatNumberId(Math.round(actual), 0)}
                    </span>
                    <span className="text-[11.5px] text-slate-400">
                      / {formatNumberId(Math.round(target), 0)} kg
                    </span>
                  </div>
                  <div className="mt-3 h-2 w-full rounded-full bg-[#132135] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        isFull ? 'bg-[#10b981]' : 'bg-[#06b6d4]'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Row 3: Device Indicators & Silo Levels */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-3.5">
            <div className="xl:col-span-2 rounded-xl bg-[#0a1320] border border-[#1a283d] p-4">
              <div className="flex items-center gap-2 pb-3 border-b border-[#162235] text-[13px] font-bold text-white">
                <Zap size={15} className="text-[#10b981]" />
                Status Perangkat & Aktuator (Pantau Saja)
              </div>
              <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
                {DEVICE_LABELS.map((dev) => {
                  const active = Boolean((mirror.devices as Record<string, boolean> | undefined)?.[dev.key]);
                  return (
                    <div
                      key={dev.key}
                      className={`px-3 py-2.5 rounded-lg border flex items-center justify-between gap-2 text-[11.5px] font-mono ${
                        active
                          ? 'bg-[#082c25] border-[#10b981]/60 text-[#6ee7b7]'
                          : 'bg-[#060d17] border-[#162235] text-slate-400'
                      }`}
                    >
                      <span className="truncate font-semibold">{dev.label}</span>
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          active ? 'bg-[#10b981] shadow-[0_0_8px_#10b981]' : 'bg-slate-600'
                        }`}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl bg-[#0a1320] border border-[#1a283d] p-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#162235]">
                <span className="text-[13px] font-bold text-white">Stok Silo Semen</span>
                <span className="font-mono text-[11.5px] font-bold text-[#22d3ee]">
                  Total {formatNumberId(selected.totalSiloKg, 0)} kg
                </span>
              </div>
              <div className="mt-3 space-y-2.5">
                {selected.silos.map((s) => {
                  const isLow = s.stockKg < LOW_SILO_THRESHOLD_KG;
                  const pct = Math.min(100, Math.max(2, (s.stockKg / SILO_BAR_MAX_KG) * 100));
                  return (
                    <div key={s.siloNumber} className="space-y-1">
                      <div className="flex items-center justify-between text-[11.5px] font-mono">
                        <span className="text-slate-300">Silo {s.siloNumber}</span>
                        <span className={isLow ? 'text-[#f59e0b] font-bold' : 'text-white font-semibold'}>
                          {isLow ? `▲ Stok Rendah · ` : ''}
                          {formatNumberId(s.stockKg, 0)} kg
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-[#132135] overflow-hidden">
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
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
