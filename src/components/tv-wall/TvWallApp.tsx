import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import type { CloudBranchPlantHistoryDoc, CloudLivePlantDoc } from '../../lib/cloudMonitoring';
import { FARIKA_LOGO_DATA_URL } from './tvWallLogoData';
import { TvWallGridTab } from './TvWallGridTab';
import { TvWallLiveScadaTab } from './TvWallLiveScadaTab';
import { TvWallPengaturanTab } from './TvWallPengaturanTab';
import { RekapSubTab, TvWallRekapHarianTab } from './TvWallRekapHarianTab';
import {
  DEFAULT_HISTORY_COLLECTION,
  DEFAULT_TV_DATABASE_ID,
  DEFAULT_TV_PROJECT_ID,
  TvWallCloudStatus,
  TvWallGridCols,
  TvWallMonitorConfig,
  TvWallStatusFilter,
  TvWallTab,
  enrichLivePlant,
  formatWibHeaderClock,
  getTvWallApi,
  getWibTodayDate,
  loadLocalMonitorConfig,
  saveLocalMonitorConfig,
} from './tvWallTypes';

const NAV_TABS: Array<{ id: TvWallTab; label: string }> = [
  { id: 'tv_wall', label: 'TV Wall' },
  { id: 'live_scada', label: 'Live SCADA' },
  { id: 'rekap_harian', label: 'Rekap Harian' },
  { id: 'pengaturan', label: 'Pengaturan' },
];

export const TvWallApp: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TvWallTab>('tv_wall');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [status, setStatus] = useState<TvWallCloudStatus | null>(null);
  const [config, setConfig] = useState<TvWallMonitorConfig>(() => loadLocalMonitorConfig());

  const [rawPlants, setRawPlants] = useState<CloudLivePlantDoc[]>([]);
  const [isFetching, setIsFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);

  // Filter state for Tab 1 (TV Wall)
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<TvWallStatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [gridCols, setGridCols] = useState<TvWallGridCols>('auto');

  // Selected unit for Tab 2 (Live SCADA)
  const [selectedDocId, setSelectedDocId] = useState('');

  // State for Tab 3 (Rekap Harian)
  const [rekapSubTab, setRekapSubTab] = useState<RekapSubTab>('live');
  const [rekapBranchFilter, setRekapBranchFilter] = useState('ALL');
  const [archiveDate, setArchiveDate] = useState(() => getWibTodayDate());
  const [historyDocs, setHistoryDocs] = useState<CloudBranchPlantHistoryDoc[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const isElectron = Boolean(getTvWallApi()?.cloudSyncGetStatus);
  const todayWib = useMemo(() => getWibTodayDate(nowMs), [nowMs]);

  // Live 1-second WIB clock
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Fetch plant_live_status (strictly read-only)
  const fetchLivePlants = useCallback(async () => {
    const api = getTvWallApi();
    if (!api?.cloudSyncFetchAllLivePlants) return;
    setIsFetching(true);
    try {
      const res = await api.cloudSyncFetchAllLivePlants();
      if (res.skipped) return;
      if (res.ok) {
        setRawPlants(Array.isArray(res.items) ? res.items : []);
        setLastSyncAt(Date.now());
        setFetchError(null);
      } else if (res.error) {
        setFetchError(res.error);
      }
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsFetching(false);
    }
  }, []);

  // Fetch plant_daily_history archive (strictly read-only)
  const fetchArchiveHistory = useCallback(async (dateOverride?: string) => {
    const api = getTvWallApi();
    if (!api?.tvWallFetchDailyHistory) return;
    const targetDate = dateOverride ?? archiveDate;
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const res = await api.tvWallFetchDailyHistory({ productionDate: targetDate });
      if (res.skipped) return;
      if (res.ok) {
        setHistoryDocs(Array.isArray(res.items) ? res.items : []);
      } else {
        setHistoryError(res.error || 'Gagal memuat data arsip histori.');
      }
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : String(err));
    } finally {
      setHistoryLoading(false);
    }
  }, [archiveDate]);

  // Merge cloud status settings with local config cleanly
  const syncStatusIntoConfig = useCallback((s: TvWallCloudStatus) => {
    setStatus(s);
    if (s.lastSyncAt) setLastSyncAt(s.lastSyncAt);
    setConfig((prev) => {
      const merged: TvWallMonitorConfig = {
        projectId: s.projectId || prev.projectId || DEFAULT_TV_PROJECT_ID,
        databaseId: s.databaseId || prev.databaseId || DEFAULT_TV_DATABASE_ID,
        historyCollection: s.historyCollection || prev.historyCollection || DEFAULT_HISTORY_COLLECTION,
        refreshIntervalSec:
          s.refreshIntervalSec && s.refreshIntervalSec >= 3 ? s.refreshIntervalSec : prev.refreshIntervalSec,
        staleThresholdSec:
          s.staleThresholdSec && s.staleThresholdSec >= 30 ? s.staleThresholdSec : prev.staleThresholdSec,
        autoRotateSec: s.autoRotateSec !== undefined && s.autoRotateSec >= 0 ? s.autoRotateSec : prev.autoRotateSec,
      };
      saveLocalMonitorConfig(merged);
      return merged;
    });
  }, []);

  // Initial load + Electron subscriptions
  useEffect(() => {
    document.title = 'FRP TV Wall Monitor — Mode Pantau Read-Only';
    const api = getTvWallApi();
    const cleanups: Array<() => void> = [];

    if (api?.cloudSyncGetStatus) {
      void api
        .cloudSyncGetStatus()
        .then((s) => {
          syncStatusIntoConfig(s);
          if (s.configured) {
            void fetchLivePlants();
          }
        })
        .catch(() => {});
    }

    if (api?.onCloudSyncStatusUpdated) {
      cleanups.push(
        api.onCloudSyncStatusUpdated((s) => {
          syncStatusIntoConfig(s);
        })
      );
    }

    if (api?.isFullscreen) {
      void api.isFullscreen().then((fs) => setIsFullscreen(Boolean(fs))).catch(() => {});
    }
    if (api?.onFullscreenChanged) {
      cleanups.push(api.onFullscreenChanged((fs) => setIsFullscreen(Boolean(fs))));
    }

    const onDomFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onDomFs);
    cleanups.push(() => document.removeEventListener('fullscreenchange', onDomFs));

    return () => cleanups.forEach((fn) => fn());
  }, [fetchLivePlants, syncStatusIntoConfig]);

  // Auto refresh polling loop
  const configuredRef = useRef(false);
  configuredRef.current = Boolean(status?.configured);

  useEffect(() => {
    if (!isElectron || !status?.configured) return;
    const intervalMs = Math.max(3, Number(config.refreshIntervalSec) || 5) * 1000;
    const timer = window.setInterval(() => {
      if (configuredRef.current) {
        void fetchLivePlants();
      }
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isElectron, status?.configured, config.refreshIntervalSec, fetchLivePlants]);

  // Enrich raw plant documents
  const enrichedPlants = useMemo(
    () => rawPlants.map((doc) => enrichLivePlant(doc, nowMs, todayWib, config.staleThresholdSec)),
    [rawPlants, nowMs, todayWib, config.staleThresholdSec]
  );

  // Keep selected unit valid for Live SCADA tab
  useEffect(() => {
    if (enrichedPlants.length === 0) return;
    if (!selectedDocId || !enrichedPlants.some((p) => p.docId === selectedDocId)) {
      setSelectedDocId(enrichedPlants[0].docId);
    }
  }, [enrichedPlants, selectedDocId]);

  // Auto-Rotate units on Live SCADA tab
  useEffect(() => {
    if (activeTab !== 'live_scada') return;
    const rotateSec = Number(config.autoRotateSec) || 0;
    if (rotateSec <= 0 || enrichedPlants.length < 2) return;
    const timer = window.setInterval(() => {
      setSelectedDocId((prev) => {
        const idx = enrichedPlants.findIndex((p) => p.docId === prev);
        const nextIdx = idx < 0 ? 0 : (idx + 1) % enrichedPlants.length;
        return enrichedPlants[nextIdx].docId;
      });
    }, rotateSec * 1000);
    return () => window.clearInterval(timer);
  }, [activeTab, config.autoRotateSec, enrichedPlants]);

  // Load archive automatically when user switches to archive sub-tab or changes date
  useEffect(() => {
    if (activeTab === 'rekap_harian' && rekapSubTab === 'archive' && status?.configured) {
      void fetchArchiveHistory(archiveDate);
    }
  }, [activeTab, rekapSubTab, archiveDate, status?.configured, fetchArchiveHistory]);

  const handleToggleFullscreen = () => {
    const api = getTvWallApi();
    if (api?.toggleFullscreen) {
      api.toggleFullscreen();
      return;
    }
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  };

  const handleOpenDetailScada = (docId: string) => {
    setSelectedDocId(docId);
    setActiveTab('live_scada');
  };

  const handleConfigSaved = (next: TvWallMonitorConfig) => {
    setConfig(next);
    saveLocalMonitorConfig(next);
  };

  return (
    <div className="min-h-screen w-full bg-[#060d17] text-slate-100 flex flex-col selection:bg-cyan-500/30 selection:text-cyan-100">
      {/* Persistent Top Header Bar */}
      <header className="sticky top-0 z-40 h-14 bg-[#08101c] border-b border-[#18263b] px-4 lg:px-5 flex items-center justify-between gap-4 shrink-0">
        {/* Left: Circular Farika Logo + Proper App Name */}
        <div className="flex items-center gap-3 min-w-0 shrink-0">
          <img
            src={FARIKA_LOGO_DATA_URL}
            alt="Logo PT. Farika Riau Perkasa"
            className="w-8 h-8 rounded-full bg-white object-contain p-[1px] border border-slate-500/50 shrink-0"
          />
          <span className="text-[15px] font-extrabold text-white tracking-tight whitespace-nowrap">
            FRP TV Wall Monitor
          </span>
        </div>

        {/* Center: 4 Navigation Tabs */}
        <nav className="flex items-center h-full gap-1 sm:gap-2 overflow-x-auto">
          {NAV_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative h-full px-3 sm:px-4 text-[13px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  isActive ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
                {isActive && (
                  <span className="absolute bottom-0 left-2 right-2 h-[2px] bg-[#06b6d4] rounded-t-full" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Right: Layar Penuh Button */}
        <button
          type="button"
          onClick={handleToggleFullscreen}
          className="h-9 px-3.5 rounded-lg bg-[#0d1828] hover:bg-[#14243a] border border-[#1e2f47] text-[12px] font-semibold text-slate-100 inline-flex items-center gap-2 shrink-0 cursor-pointer"
          title="Layar Penuh (F11)"
        >
          {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          <span className="hidden sm:inline">{isFullscreen ? 'Keluar Fullscreen' : 'Layar Penuh'}</span>
        </button>
      </header>

      {/* Sub-header strip: Company · Read-Only mode | Live WIB clock */}
      <div className="px-4 lg:px-5 pt-3 pb-2 flex flex-wrap items-center justify-between gap-2 text-[12px] shrink-0">
        <div className="text-slate-400 font-medium">
          PT. Farika Riau Perkasa <span className="mx-1 text-slate-600">·</span> Mode Pantau Read-Only
        </div>
        <div className="font-mono text-slate-200 font-medium tracking-wide">
          {formatWibHeaderClock(nowMs)}
        </div>
      </div>

      {/* Inline error banner (only when sync fails and configured) */}
      {fetchError && status?.configured && activeTab !== 'pengaturan' && (
        <div className="mx-4 lg:mx-5 mb-2 px-3.5 py-2 rounded-lg bg-rose-950/60 border border-rose-500/40 text-[12px] text-rose-200 flex items-center justify-between gap-3">
          <span className="truncate">Koneksi sinkronisasi tertunda: {fetchError}</span>
          <button
            type="button"
            onClick={() => setActiveTab('pengaturan')}
            className="text-[11.5px] font-bold text-rose-100 underline shrink-0 cursor-pointer"
          >
            Cek Pengaturan
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 px-4 lg:px-5 pb-6">
        {activeTab === 'tv_wall' && (
          <TvWallGridTab
            plants={enrichedPlants}
            todayWib={todayWib}
            nowMs={nowMs}
            lastSyncAt={lastSyncAt}
            isFetching={isFetching}
            configured={Boolean(status?.configured)}
            isElectron={isElectron}
            branchFilter={branchFilter}
            statusFilter={statusFilter}
            searchQuery={searchQuery}
            gridCols={gridCols}
            onBranchFilterChange={setBranchFilter}
            onStatusFilterChange={setStatusFilter}
            onSearchQueryChange={setSearchQuery}
            onGridColsChange={setGridCols}
            onRefresh={() => void fetchLivePlants()}
            onOpenDetailScada={handleOpenDetailScada}
            onOpenSettings={() => setActiveTab('pengaturan')}
          />
        )}

        {activeTab === 'live_scada' && (
          <TvWallLiveScadaTab
            plants={enrichedPlants}
            selectedDocId={selectedDocId}
            todayWib={todayWib}
            nowMs={nowMs}
            autoRotateSec={config.autoRotateSec}
            onSelectUnit={setSelectedDocId}
            onBackToWall={() => setActiveTab('tv_wall')}
          />
        )}

        {activeTab === 'rekap_harian' && (
          <TvWallRekapHarianTab
            subTab={rekapSubTab}
            plants={enrichedPlants}
            historyDocs={historyDocs}
            historyCollection={config.historyCollection}
            historyLoading={historyLoading}
            historyError={historyError}
            archiveDate={archiveDate}
            todayWib={todayWib}
            branchFilter={rekapBranchFilter}
            onSubTabChange={setRekapSubTab}
            onBranchFilterChange={setRekapBranchFilter}
            onArchiveDateChange={setArchiveDate}
            onReloadArchive={() => void fetchArchiveHistory(archiveDate)}
          />
        )}

        {activeTab === 'pengaturan' && (
          <TvWallPengaturanTab
            status={status}
            config={config}
            isElectron={isElectron}
            onStatusUpdated={syncStatusIntoConfig}
            onConfigSaved={handleConfigSaved}
            onTriggerRefresh={() => void fetchLivePlants()}
          />
        )}
      </main>
    </div>
  );
};
