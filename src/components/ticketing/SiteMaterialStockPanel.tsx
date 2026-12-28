import React, { useMemo } from 'react';
import {
  Cloud,
  CloudOff,
  Database,
  Eye,
  Factory,
  RefreshCw,
} from 'lucide-react';
import type { QcSyncStatus } from '../../lib/qcAndroidSyncService';
import {
  SiteMaterialStockState,
  computeSiteMaterialSummary,
} from '../../lib/siteMaterialStockStore';
import {
  SiteMaterialYardMap,
  TicketingLiveStockSnapshot,
} from './SiteMaterialYardMap';

interface SiteMaterialStockPanelProps {
  state: SiteMaterialStockState;
  ticketingStock: TicketingLiveStockSnapshot;
  qcSyncStatus: QcSyncStatus;
  isSyncingCloud: boolean;
  lastSyncedAt: string | null;
  onSyncNow: () => void;
  onSyncHmiLiveSilos: (overwriteCurrent: boolean) => void;
}

function formatDateTimeShort(iso: string | null | undefined): string {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const SiteMaterialStockPanel: React.FC<SiteMaterialStockPanelProps> = ({
  state,
  ticketingStock,
  qcSyncStatus,
  isSyncingCloud,
  lastSyncedAt,
  onSyncNow,
  onSyncHmiLiveSilos,
}) => {
  const summary = useMemo(() => computeSiteMaterialSummary(state), [state]);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
      <div className="max-w-[1520px] mx-auto py-1 space-y-2">
        {/* TOP STRIP RINGKAS (KHUSUS MODE BACA) */}
        <section className="bg-[#0b1222] border border-cyan-500/35 rounded-xl px-3 py-1.5 shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                <Database className="w-4 h-4 text-cyan-300 shrink-0" />
                <h2 className="text-xs sm:text-sm font-black uppercase tracking-wide text-white">
                  Stok Material — {state.branchName}
                </h2>
              </div>

              <span className="inline-flex items-center gap-1 text-[10px] font-mono font-black px-2 py-0.5 rounded bg-slate-800 border border-slate-600 text-slate-200 uppercase">
                <Eye className="w-3 h-3 text-cyan-300" />
                Mode Baca
              </span>

              <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-200">
                Semen: {summary.grandTotalCementTon.toLocaleString('id-ID')} T
              </span>

              <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-200">
                Pasir: {ticketingStock.pasirM3.toLocaleString('id-ID', { maximumFractionDigits: 2 })} m³
              </span>

              <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/35 text-sky-200">
                Batu Split: {ticketingStock.batuM3.toLocaleString('id-ID', { maximumFractionDigits: 2 })} m³
              </span>

              {qcSyncStatus.cloudConfigured ? (
                <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-emerald-300">
                  <Cloud className="w-3 h-3" /> Cloud Aktif
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-slate-400">
                  <CloudOff className="w-3 h-3" />{' '}
                  {lastSyncedAt ? `Sync ${formatDateTimeShort(lastSyncedAt)}` : 'LAN Aktif'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onSyncHmiLiveSilos(true)}
                disabled={isSyncingCloud}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-bold bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-200 disabled:opacity-50"
                title="Muat pembacaan saldo silo BP dari HMI Live"
              >
                <Factory className="w-3.5 h-3.5" />
                Sync HMI
              </button>
              <button
                type="button"
                onClick={onSyncNow}
                disabled={isSyncingCloud}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-bold bg-slate-800 hover:bg-slate-700 border border-slate-700 text-emerald-200 disabled:opacity-50"
                title="Segarkan stok hasil sinkronisasi Android"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncingCloud ? 'animate-spin' : ''}`} />
                Refresh Sync
              </button>
            </div>
          </div>
        </section>

        {/* DENAH VISUAL STOK LOKASI (PROPORSIONAL 1 HALAMAN PENUH) */}
        <SiteMaterialYardMap state={state} ticketingStock={ticketingStock} />
      </div>
    </div>
  );
};
