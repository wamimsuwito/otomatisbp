import React from 'react';
import {
  CementStorageUnit,
  SiteMaterialStockState,
  computeSiteMaterialSummary,
  round2,
} from '../../lib/siteMaterialStockStore';

export interface TicketingLiveStockSnapshot {
  pasirM3: number;
  batuM3: number;
  semenKg: number;
  semenTon: number;
  sourceDate: string | null;
  hasData: boolean;
}

interface SiteMaterialYardMapProps {
  state: SiteMaterialStockState;
  ticketingStock: TicketingLiveStockSnapshot;
}

function getFillColor(pct: number): string {
  if (pct <= 15) return '#ef4444';
  if (pct <= 40) return '#f59e0b';
  return '#10b981';
}

function formatTonShort(val: number): string {
  const n = round2(val);
  if (n === 0) return '0 T';
  return Number.isInteger(n) ? `${n} T` : `${n.toFixed(1)} T`;
}

function formatTonCompact(val: number): string {
  const n = round2(val);
  if (n === 0) return '0T';
  return Number.isInteger(n) ? `${n}T` : `${n.toFixed(1)}T`;
}

function formatBpDisplayTitle(bpLabel: string, index: number): string {
  const clean = String(bpLabel || '').trim();
  if (/batching\s*plant/i.test(clean)) return clean;
  const numMatch = clean.match(/(\d+)/);
  if (numMatch) return `Batching Plant ${numMatch[1]}`;
  return clean || `Batching Plant ${index + 1}`;
}

/**
 * Silo vertikal bergaya industri biru-putih (mode baca) dengan angka tonase langsung di bodi silo
 */
const VisualVerticalSilo: React.FC<{
  unit: CementStorageUnit;
  code: string;
  compact?: boolean;
}> = ({ unit, code, compact = false }) => {
  const pct = Math.min(
    100,
    Math.max(0, Math.round((unit.currentTon / Math.max(1, unit.capacityTon)) * 100))
  );
  const fillColor = getFillColor(pct);
  const wClass = compact ? 'w-[42px]' : 'w-[48px]';
  const bodyHClass = compact ? 'h-[48px]' : 'h-[56px]';

  return (
    <div
      title={`${unit.label}: ${unit.currentTon.toFixed(1)} / ${unit.capacityTon} Ton (${pct}%)`}
      className="relative flex flex-col items-center select-none"
    >
      {/* Railing kuning atas silo */}
      <div
        className={`${
          compact ? 'w-7' : 'w-8'
        } h-1 rounded-t-sm border-x border-t border-amber-400/90 bg-amber-300/20`}
      />

      {/* Bodi Silinder Silo Biru-Putih */}
      <div
        className={`relative ${wClass} ${bodyHClass} rounded-t-md border-[1.5px] border-slate-500 overflow-hidden shadow flex flex-col justify-between`}
        style={{
          background:
            'linear-gradient(90deg, #cbd5e1 0%, #f8fafc 28%, #e2e8f0 68%, #94a3b8 100%)',
        }}
      >
        {/* Strip biru khas silo batching plant */}
        <div
          className="w-full h-3 shrink-0 flex items-center justify-center border-b border-blue-900/40"
          style={{
            background: 'linear-gradient(90deg, #1d4ed8 0%, #3b82f6 35%, #1e40af 100%)',
          }}
        >
          <span className="text-[8px] font-mono font-black text-white tracking-tight leading-none">
            {code}
          </span>
        </div>

        {/* Visualisi Isi Semen Dinamis */}
        <div className="relative flex-1 w-full bg-slate-900/20 flex items-end overflow-hidden">
          <div
            className="w-full transition-all duration-500 opacity-85"
            style={{
              height: `${Math.max(pct > 0 ? 8 : 0, pct)}%`,
              background: `linear-gradient(180deg, ${fillColor}dd 0%, ${fillColor} 100%)`,
            }}
          />
          <div className="absolute inset-0 flex flex-col items-center justify-center px-0.5">
            <span className="px-1 py-[1px] rounded bg-slate-950/85 text-[9px] font-mono font-black text-white leading-none shadow">
              {compact ? formatTonCompact(unit.currentTon) : formatTonShort(unit.currentTon)}
            </span>
            <span className="mt-0.5 text-[7.5px] font-mono font-black text-slate-950 bg-white/85 px-1 rounded leading-tight">
              {pct}%
            </span>
          </div>
        </div>
      </div>

      {/* Corong Kerucut + Kaki Penyangga Silo */}
      <svg viewBox="0 0 56 16" className={`${wClass} h-3 -mt-[1px] drop-shadow-sm`}>
        <polygon points="4,0 52,0 33,10 23,10" fill="#94a3b8" stroke="#475569" strokeWidth="1.2" />
        <line x1="8" y1="2" x2="8" y2="15" stroke="#334155" strokeWidth="2.2" />
        <line x1="48" y1="2" x2="48" y2="15" stroke="#334155" strokeWidth="2.2" />
        <line x1="8" y1="12" x2="48" y2="12" stroke="#475569" strokeWidth="1.4" />
        <line x1="10" y1="5" x2="23" y2="12" stroke="#64748b" strokeWidth="1.1" />
        <line x1="46" y1="5" x2="33" y2="12" stroke="#64748b" strokeWidth="1.1" />
      </svg>

      {unit.hmiLiveTon !== null && unit.hmiLiveTon !== undefined && (
        <span className="-mt-0.5 text-[7px] font-mono font-bold px-1 rounded bg-cyan-950/90 text-cyan-200 border border-cyan-500/50 leading-tight">
          HMI {unit.hmiLiveTon.toFixed(0)}T
        </span>
      )}
    </div>
  );
};

/**
 * Tangki Kapsul Duduk (kapasitas 35 Ton, proporsional untuk 30 tangki 10x3)
 */
const VisualKapsulTank: React.FC<{
  unit: CementStorageUnit;
}> = ({ unit }) => {
  const pct = Math.min(
    100,
    Math.max(0, Math.round((unit.currentTon / Math.max(1, unit.capacityTon)) * 100))
  );
  const fillColor = getFillColor(pct);

  return (
    <div
      title={`${unit.label}: ${unit.currentTon.toFixed(1)} / ${unit.capacityTon} Ton (${pct}%)`}
      className="relative flex flex-col items-center w-full select-none"
    >
      {/* Kubah & ring keselamatan kuning */}
      <div className="w-7 h-1 rounded-t-full border-x border-t border-amber-400 bg-slate-200" />
      {/* Bodi tangki */}
      <div
        className="relative w-full h-[36px] rounded border-[1.5px] border-slate-500 overflow-hidden shadow-sm flex flex-col justify-between"
        style={{
          background:
            'linear-gradient(90deg, #cbd5e1 0%, #f8fafc 30%, #e2e8f0 70%, #94a3b8 100%)',
        }}
      >
        <div className="absolute inset-0 flex items-end pointer-events-none">
          <div
            className="w-full transition-all duration-500 opacity-80"
            style={{
              height: `${Math.max(pct > 0 ? 10 : 0, pct)}%`,
              backgroundColor: fillColor,
            }}
          />
        </div>
        <div className="relative z-10 w-full flex items-center justify-between px-0.5 pt-[1px]">
          <span className="text-[7px] font-mono font-black px-0.5 rounded bg-slate-900/80 text-white leading-tight">
            K{unit.indexNumber}
          </span>
          <span className="text-[7px] font-mono font-black text-slate-900 bg-white/85 px-0.5 rounded leading-tight">
            {pct}%
          </span>
        </div>
        <div className="relative z-10 flex items-center justify-center pb-[2px]">
          <span className="px-1 py-[1px] rounded bg-slate-950/85 text-[8.5px] font-mono font-black text-white leading-none shadow">
            {formatTonCompact(unit.currentTon)}
          </span>
        </div>
      </div>
      {/* Dudukan bawah */}
      <div className="w-8 h-[3px] bg-slate-600 rounded-b-sm" />
    </div>
  );
};

/**
 * Bunker Tumpukan Agregat (Pasir atau Batu Split) - Mode Baca dari data Ticketing
 */
const AggregateStockpileBunker: React.FC<{
  title: string;
  material: 'PASIR' | 'BATU_SPLIT';
  currentM3: number;
  capacityM3: number;
  minAlertM3: number;
  sourceDate: string | null;
}> = ({ title, material, currentM3, capacityM3, minAlertM3, sourceDate }) => {
  const safeCurrent = Math.max(0, round2(currentM3));
  const effectiveCap = Math.max(capacityM3, safeCurrent, 100);
  const pct = Math.min(100, Math.max(0, Math.round((safeCurrent / effectiveCap) * 100)));
  const isLow = safeCurrent > 0 && safeCurrent <= minAlertM3;
  const visualHeightFactor = safeCurrent <= 0 ? 0 : 0.24 + (pct / 100) * 0.76;
  const peak1Y = Math.round(108 - visualHeightFactor * 84);
  const peak2Y = Math.round(108 - visualHeightFactor * 70);
  const peak3Y = Math.round(108 - visualHeightFactor * 78);

  const isPasir = material === 'PASIR';

  return (
    <div className="flex flex-col items-center">
      {/* Navy blue title pill */}
      <div className="mb-1 flex items-center gap-1.5">
        <span className="px-4 py-0.5 rounded-md bg-[#0d3566] text-white text-[11px] sm:text-xs font-black tracking-wide shadow border border-blue-900/60">
          {title}
        </span>
        {isLow && (
          <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-mono font-black shadow">
            MENIPIS
          </span>
        )}
      </div>

      {/* Concrete Bunker Container (Read-Only) */}
      <div
        className="relative w-full h-[94px] rounded-md select-none overflow-hidden shadow-inner border-[3px] border-slate-400/90 bg-slate-500/40"
        style={{
          boxShadow: 'inset 0 6px 14px rgba(15,23,42,0.42), 0 3px 8px rgba(15,23,42,0.18)',
        }}
      >
        <svg viewBox="0 0 420 116" preserveAspectRatio="none" className="w-full h-full block">
          <defs>
            <linearGradient id={`mound-grad-${material}`} x1="0" y1="0" x2="0" y2="1">
              {isPasir ? (
                <>
                  <stop offset="0%" stopColor="#e8c896" />
                  <stop offset="55%" stopColor="#cfa369" />
                  <stop offset="100%" stopColor="#9d7442" />
                </>
              ) : (
                <>
                  <stop offset="0%" stopColor="#94a3b8" />
                  <stop offset="50%" stopColor="#64748b" />
                  <stop offset="100%" stopColor="#334155" />
                </>
              )}
            </linearGradient>
            <linearGradient id={`mound-shadow-${material}`} x1="0" y1="0" x2="1" y2="1">
              {isPasir ? (
                <>
                  <stop offset="0%" stopColor="#b58952" />
                  <stop offset="100%" stopColor="#7c5a30" />
                </>
              ) : (
                <>
                  <stop offset="0%" stopColor="#475569" />
                  <stop offset="100%" stopColor="#1e293b" />
                </>
              )}
            </linearGradient>
          </defs>

          <rect x="0" y="0" width="420" height="116" fill="#94a3b8" opacity="0.32" />
          <polygon points="0,0 24,20 396,20 420,0" fill="#64748b" opacity="0.45" />
          <polygon points="0,0 24,20 24,110 0,116" fill="#475569" opacity="0.45" />
          <polygon points="420,0 396,20 396,110 420,116" fill="#475569" opacity="0.45" />

          {safeCurrent > 0 ? (
            <>
              <path
                d={`M18 110 Q 115 ${peak2Y - 6}, 205 ${peak2Y + 8} Q 295 ${peak3Y - 6}, 402 110 Z`}
                fill={`url(#mound-shadow-${material})`}
                opacity="0.88"
              />
              <path
                d={`M10 112 Q 72 ${peak1Y}, 148 ${peak1Y + 10} Q 210 ${peak2Y}, 275 ${peak3Y + 4} Q 340 ${peak3Y}, 410 112 Z`}
                fill={`url(#mound-grad-${material})`}
              />
              {Array.from({ length: 24 }, (_, i) => {
                const cx = 28 + ((i * 39) % 364);
                const cy = Math.min(106, Math.max(peak1Y + 14, 46 + ((i * 23) % 58)));
                return (
                  <circle
                    key={i}
                    cx={cx}
                    cy={cy}
                    r={isPasir ? 1.4 : 2.0}
                    fill={
                      isPasir
                        ? i % 2 === 0
                          ? '#f6e2be'
                          : '#855f32'
                        : i % 2 === 0
                        ? '#cbd5e1'
                        : '#1e293b'
                    }
                    opacity="0.55"
                  />
                );
              })}
            </>
          ) : (
            <text
              x="210"
              y="66"
              textAnchor="middle"
              fill="#334155"
              fontSize="13"
              fontWeight="bold"
              fontFamily="monospace"
            >
              STOK 0 m³
            </text>
          )}
        </svg>

        {/* Angka Stok Langsung dari Ticketing */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <div className="bg-slate-950/85 backdrop-blur-sm border border-white/25 rounded-lg px-3.5 py-1 shadow-xl text-center">
            <div className="text-lg sm:text-xl font-black font-mono text-white leading-tight">
              {safeCurrent.toLocaleString('id-ID', { maximumFractionDigits: 2 })}{' '}
              <span className="text-xs font-bold text-amber-300">m³</span>
            </div>
            <div className="text-[9px] font-mono text-slate-300">
              {sourceDate ? `Stok Ticketing (${sourceDate})` : 'Stok Ticketing'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const SiteMaterialYardMap: React.FC<SiteMaterialYardMapProps> = ({
  state,
  ticketingStock,
}) => {
  const summary = computeSiteMaterialSummary(state);

  const bpGridCols =
    state.bpGroups.length <= 1
      ? 'grid-cols-1 max-w-md mx-auto'
      : state.bpGroups.length === 2
      ? 'grid-cols-1 md:grid-cols-2'
      : 'grid-cols-1 md:grid-cols-3';

  return (
    <div
      className="rounded-xl overflow-hidden shadow-2xl border-2 border-emerald-900/40"
      style={{
        background: 'linear-gradient(180deg, #5d8a3a 0%, #6d9a44 12%, #4a702c 100%)',
      }}
    >
      {/* Area Pagar Beton & Halaman Cor Plant */}
      <div className="p-2 pb-0">
        <div
          className="rounded-t-lg border-[4px] border-b-0 border-slate-300 shadow-inner px-3 py-2.5 space-y-2.5 relative"
          style={{
            backgroundColor: '#cfd6df',
            backgroundImage:
              'linear-gradient(to right, rgba(100,116,139,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(100,116,139,0.14) 1px, transparent 1px)',
            backgroundSize: '36px 36px',
          }}
        >
          {/* BARIS 1: BATCHING PLANT 1, 2, 3... */}
          <div className={`grid ${bpGridCols} gap-3 items-start`}>
            {state.bpGroups.map((group, gIdx) => {
              const bpTotalTon = round2(group.silos.reduce((s, u) => s + u.currentTon, 0));
              const bpCapTon = round2(group.silos.reduce((s, u) => s + u.capacityTon, 0));
              return (
                <div key={group.bpId} className="flex flex-col items-center">
                  <div className="mb-1 flex items-center gap-1.5 flex-wrap justify-center">
                    <span className="px-3.5 py-0.5 rounded-md bg-[#0d3566] text-white text-[11px] sm:text-xs font-black tracking-wide shadow">
                      {formatBpDisplayTitle(group.bpLabel, gIdx)}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-900/90 text-emerald-300 font-mono text-[10px] font-black shadow">
                      {bpTotalTon.toFixed(0)} / {bpCapTon.toFixed(0)} T
                    </span>
                  </div>

                  <div
                    className="w-full rounded-md px-2 py-1.5 bg-slate-300/75 shadow flex flex-col items-center"
                    style={{
                      border: '2px dashed #eab308',
                      outline: '1.5px solid #334155',
                    }}
                  >
                    <div className="flex items-end justify-center gap-1.5 flex-wrap">
                      {group.silos.map((silo) => (
                        <VisualVerticalSilo
                          key={silo.nodeId}
                          unit={silo}
                          code={`S${silo.indexNumber}`}
                        />
                      ))}
                    </div>
                    <div className="mt-1 flex items-center justify-center gap-1.5 w-full">
                      <div className="h-3 px-2.5 rounded-sm bg-[#1d4ed8] border border-blue-950 text-[8px] font-mono font-black text-white flex items-center justify-center shadow">
                        MIXER {group.bpLabel.toUpperCase()}
                      </div>
                      <div className="h-1 w-8 bg-slate-600 rounded-full -rotate-12 opacity-80" />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* BARIS 2: BUFFER SILO (12 SILO - 6x2) & TANGKI SEMEN / KAPSUL DUDUK (30 TANGKI - 10x3) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
            {/* TENGAH KIRI: BUFFER SILO (12 SILO @ 120 TON) */}
            <div className="lg:col-span-5 flex flex-col items-center">
              <div className="mb-1 flex items-center gap-1.5 flex-wrap justify-center">
                <span className="px-3.5 py-0.5 rounded-md bg-[#0d3566] text-white text-[11px] sm:text-xs font-black tracking-wide shadow">
                  Buffer Silo ({state.bufferSilos.length} Silo)
                </span>
                <span className="px-1.5 py-0.5 rounded bg-slate-900/90 text-cyan-300 font-mono text-[10px] font-black shadow">
                  {summary.bufferTotalTon.toFixed(0)} / {summary.bufferTotalCapacityTon.toFixed(0)} T
                </span>
              </div>

              <div
                className="w-full flex-1 rounded-md px-2 py-2 bg-slate-300/75 shadow flex items-center justify-center"
                style={{
                  border: '2px dashed #eab308',
                  outline: '1.5px solid #334155',
                }}
              >
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-x-1 gap-y-1.5 justify-items-center w-full">
                  {state.bufferSilos.map((buf) => (
                    <VisualVerticalSilo
                      key={buf.nodeId}
                      unit={buf}
                      code={`B${buf.indexNumber}`}
                      compact
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* TENGAH KANAN: KAPSUL DUDUK / TANGKI SEMEN (30 TANGKI @ 35 TON) */}
            <div className="lg:col-span-7 flex flex-col items-center">
              <div className="mb-1 flex items-center gap-1.5 flex-wrap justify-center">
                <span className="px-3.5 py-0.5 rounded-md bg-[#0d3566] text-white text-[11px] sm:text-xs font-black tracking-wide shadow">
                  Kapsul Duduk / Tangki Semen ({state.kapsulDudukList.length} Tangki)
                </span>
                <span className="px-1.5 py-0.5 rounded bg-slate-900/90 text-violet-300 font-mono text-[10px] font-black shadow">
                  {summary.kapsulTotalTon.toFixed(0)} / {summary.kapsulTotalCapacityTon.toFixed(0)} T
                </span>
              </div>

              <div
                className="w-full flex-1 rounded-md px-2 py-2 bg-slate-300/75 shadow flex items-center justify-center"
                style={{
                  border: '2px dashed #eab308',
                  outline: '1.5px solid #334155',
                }}
              >
                <div className="grid grid-cols-5 sm:grid-cols-6 lg:grid-cols-10 gap-1.5 w-full justify-items-center">
                  {state.kapsulDudukList.map((kap) => (
                    <VisualKapsulTank key={kap.nodeId} unit={kap} />
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* BARIS 3: TUMPUKAN PASIR (KIRI) & TUMPUKAN BATU SPLIT (KANAN) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <AggregateStockpileBunker
              title="Tumpukan Pasir"
              material="PASIR"
              currentM3={ticketingStock.pasirM3}
              capacityM3={state.sharedAggregates.pasir.capacityM3}
              minAlertM3={state.sharedAggregates.pasir.minAlertM3}
              sourceDate={ticketingStock.sourceDate}
            />
            <AggregateStockpileBunker
              title="Tumpukan Batu Split"
              material="BATU_SPLIT"
              currentM3={ticketingStock.batuM3}
              capacityM3={state.sharedAggregates.batuSplit.capacityM3}
              minAlertM3={state.sharedAggregates.batuSplit.minAlertM3}
              sourceDate={ticketingStock.sourceDate}
            />
          </div>
        </div>
      </div>

      {/* PEMBATAS KUNING-HITAM & JALAN ASPAL BAGIAN BAWAH */}
      <div
        className="h-1.5 w-full"
        style={{
          backgroundImage:
            'repeating-linear-gradient(90deg, #facc15 0px, #facc15 16px, #1e293b 16px, #1e293b 32px)',
        }}
      />
      <div className="bg-slate-800 px-3 py-1.5 flex items-center justify-between text-[10px] font-mono text-slate-300 relative overflow-hidden">
        <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 border-t-2 border-dashed border-white/35 pointer-events-none" />
        <span className="relative z-10 bg-slate-800/90 px-2 py-0.5 rounded text-amber-300 font-bold">
          LOKASI: {state.branchName}
        </span>
        <span className="relative z-10 bg-slate-800/90 px-2 py-0.5 rounded text-slate-200 hidden sm:inline">
          Monitoring Stok Material (Mode Baca — Sumber Data Ticketing &amp; Sinkron Android)
        </span>
        <span className="relative z-10 bg-slate-800/90 px-2 py-0.5 rounded text-emerald-300 font-bold">
          SEMEN LOKASI: {summary.grandTotalCementTon.toLocaleString('id-ID')} T
          {ticketingStock.hasData
            ? ` • TICKETING: ${ticketingStock.semenTon.toLocaleString('id-ID')} T`
            : ''}
        </span>
      </div>
    </div>
  );
};
