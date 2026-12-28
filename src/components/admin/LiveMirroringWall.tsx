import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  Monitor,
  Radio,
  RefreshCw,
  Maximize2,
  Minimize2,
  Lock,
  Activity,
  Gauge,
  Layers,
  Power,
  X,
  Truck,
  Building2,
  Wifi,
  WifiOff,
  CheckCircle2,
  PauseCircle,
  Clock,
  SlidersHorizontal,
  Info,
  User
} from "lucide-react";
import {
  CloudLivePlantDoc,
  LiveMirrorPayload,
  LiveMirroringConfig,
  LIVE_MIRRORING_CONFIG_EVENT,
  computeTodayProductionSummary,
  fetchAllLivePlantsFromCloud,
  formatShortBpLabel,
  loadLiveMirroringConfig,
  sanitizeDocIdSegment,
  saveLiveMirroringConfig,
  BatchLogSummaryInput
} from "../../lib/cloudMonitoring";

interface LiveMirroringWallProps {
  localLivePayload?: LiveMirrorPayload | null;
  logs: BatchLogSummaryInput[];
  branchName: string;
  batchingPlantCode: string;
  batchingPlantName: string;
  companyName?: string;
  standaloneReadOnly?: boolean;
  headerExtra?: React.ReactNode;
  titleOverride?: string;
  subtitleOverride?: string;
  isAppFullscreen?: boolean;
  onToggleAppFullscreen?: () => void;
  refreshSignal?: number;
}

interface UnifiedPlantCardData {
  docId: string;
  isLocal: boolean;
  branchName: string;
  bpCodeFull: string;
  bpLabel: string;
  bpFullName: string;
  todayVolumeM3: number;
  currentMixingVolumeM3: number;
  todayBatchCount: number;
  currentConcreteGrade: string;
  activeOperatorName: string;
  status: "ACTIVE" | "IDLE";
  lastUpdatedMillis: number;
  live: LiveMirrorPayload | null;
  siloTotalKg: number;
  siloDetails: { siloNumber: number; stockKg: number }[];
}

function parseLiveMirrorJson(raw?: string): LiveMirrorPayload | null {
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !parsed.scales || !parsed.devices) {
      return null;
    }
    return parsed as LiveMirrorPayload;
  } catch {
    return null;
  }
}

function parseSiloDetailsFromDailyJson(raw?: string): { siloNumber: number; stockKg: number }[] {
  if (!raw || typeof raw !== "string") return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.silos)) {
      return parsed.silos.map((s: any, i: number) => ({
        siloNumber: Number(s?.siloNumber) || i + 1,
        stockKg: Math.max(0, Number(s?.stockKg) || 0),
      }));
    }
  } catch {
    // ignore
  }
  return [];
}

function formatAgeText(lastUpdatedMillis: number, nowMs: number, isLocal: boolean): string {
  if (isLocal) return "LIVE LOKAL";
  if (!lastUpdatedMillis) return "Belum ada data";
  const diffSec = Math.max(0, Math.floor((nowMs - lastUpdatedMillis) / 1000));
  if (diffSec <= 5) return "Baru saja";
  if (diffSec < 60) return `${diffSec} dtk lalu`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHour = Math.floor(diffMin / 60);
  return `${diffHour} jam lalu`;
}

type PlantVisualStatus = "PRODUKSI" | "PAUSE" | "STANDBY" | "OFFLINE";

function resolvePlantVisualStatus(plant: UnifiedPlantCardData, nowMs: number): PlantVisualStatus {
  if (!plant.isLocal && plant.lastUpdatedMillis > 0 && nowMs - plant.lastUpdatedMillis > 120000) {
    return "OFFLINE";
  }
  if (plant.live) {
    if (plant.live.isRunning && plant.live.isPaused) return "PAUSE";
    if (plant.live.isRunning) return "PRODUKSI";
    return "STANDBY";
  }
  return plant.status === "ACTIVE" ? "PRODUKSI" : "STANDBY";
}

function clampPct(actual: number, target: number): number {
  if (!Number.isFinite(actual) || actual <= 0) return 0;
  if (!Number.isFinite(target) || target <= 0) return Math.min(100, actual > 0 ? 100 : 0);
  return Math.max(0, Math.min(100, Math.round((actual / target) * 100)));
}

export const LiveMirroringWall: React.FC<LiveMirroringWallProps> = ({
  localLivePayload,
  logs,
  branchName,
  batchingPlantCode,
  batchingPlantName,
  companyName = "PT FARIKA RIAU PERKASA",
  standaloneReadOnly = false,
  headerExtra,
  titleOverride,
  subtitleOverride,
  isAppFullscreen,
  onToggleAppFullscreen,
  refreshSignal = 0
}) => {
  // Saklar Master ON/OFF untuk PC Cabang ini (default OFF)
  const [mirrorConfig, setMirrorConfig] = useState<LiveMirroringConfig>(() => loadLiveMirroringConfig());

  // Saklar Auto-Refresh khusus Layar Pantau Kantor Pusat (berhenti otomatis saat keluar halaman)
  const [wallAutoRefresh, setWallAutoRefresh] = useState<boolean>(true);
  const [wallRefreshSec, setWallRefreshSec] = useState<3 | 5 | 10>(3);

  const [cloudPlants, setCloudPlants] = useState<CloudLivePlantDoc[]>([]);
  const [isFetching, setIsFetching] = useState<boolean>(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [lastFetchedAt, setLastFetchedAt] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Filter & Grid Layout
  const [selectedBranch, setSelectedBranch] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "STANDBY">("ALL");
  const [gridCols, setGridCols] = useState<"AUTO" | "2" | "3" | "4">("AUTO");
  const [isFullscreenWall, setIsFullscreenWall] = useState<boolean>(false);
  const [zoomedDocId, setZoomedDocId] = useState<string | null>(null);

  const wallContainerRef = useRef<HTMLDivElement | null>(null);
  const fetchInFlightRef = useRef<boolean>(false);

  // Sinkronkan saklar ON/OFF jika diubah dari CloudSyncPanel
  useEffect(() => {
    const syncCfg = () => setMirrorConfig(loadLiveMirroringConfig());
    window.addEventListener(LIVE_MIRRORING_CONFIG_EVENT, syncCfg);
    return () => window.removeEventListener(LIVE_MIRRORING_CONFIG_EVENT, syncCfg);
  }, []);

  const handleTogglePublish = () => {
    const next = saveLiveMirroringConfig({
      ...mirrorConfig,
      enabled: !mirrorConfig.enabled,
    });
    setMirrorConfig(next);
  };

  const handleChangePublishInterval = (sec: 3 | 5 | 10) => {
    const next = saveLiveMirroringConfig({
      ...mirrorConfig,
      intervalSec: sec,
    });
    setMirrorConfig(next);
  };

  const fetchCloudPlants = useCallback(async () => {
    if (fetchInFlightRef.current) return;
    fetchInFlightRef.current = true;
    setIsFetching(true);
    try {
      const res = await fetchAllLivePlantsFromCloud();
      if (res.ok) {
        setCloudPlants(Array.isArray(res.items) ? res.items : []);
        setCloudError(null);
        setLastFetchedAt(Date.now());
      } else {
        setCloudError(res.error || "Gagal mengambil data plant dari Cloud.");
      }
    } catch (err: any) {
      setCloudError(err?.message || "Gagal mengambil data plant dari Cloud.");
    } finally {
      fetchInFlightRef.current = false;
      setIsFetching(false);
    }
  }, []);

  // Tarik data awal sekali saat halaman dibuka atau ketika kredensial baru disimpan
  useEffect(() => {
    void fetchCloudPlants();
  }, [fetchCloudPlants, refreshSignal]);

  // Auto-Refresh Layar Kantor Pusat (hanya jalan ketika wallAutoRefresh ON & halaman ini terbuka)
  useEffect(() => {
    if (!wallAutoRefresh) return;
    const timer = window.setInterval(() => {
      void fetchCloudPlants();
    }, wallRefreshSec * 1000);
    return () => window.clearInterval(timer);
  }, [wallAutoRefresh, wallRefreshSec, fetchCloudPlants]);

  // Ticker ringan 1 detik untuk label "X dtk lalu"
  useEffect(() => {
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, []);

  // ESC keluar dari modal zoom / fullscreen
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (zoomedDocId) {
          setZoomedDocId(null);
        } else if (isFullscreenWall) {
          setIsFullscreenWall(false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [zoomedDocId, isFullscreenWall]);

  const effectiveFullscreen = onToggleAppFullscreen ? Boolean(isAppFullscreen) : isFullscreenWall;

  const toggleWallFullscreen = () => {
    if (onToggleAppFullscreen) {
      onToggleAppFullscreen();
      return;
    }
    setIsFullscreenWall((prev) => !prev);
  };

  // Gabungkan plant lokal (real-time) + seluruh plant cabang dari Cloud Firestore
  const allPlants = useMemo<UnifiedPlantCardData[]>(() => {
    const rawBranch = (branchName || localStorage.getItem("plant_name") || "PEKANBARU").trim().toUpperCase();
    const rawBpCode = (batchingPlantCode || localStorage.getItem("batching_plant_code") || "PKU-BP#1").trim().toUpperCase();
    const rawBpName = (batchingPlantName || localStorage.getItem("batching_plant_name") || rawBpCode).trim().toUpperCase();
    const localDocId = `${sanitizeDocIdSegment(rawBranch, "CABANG")}__${sanitizeDocIdSegment(rawBpCode, "BP1")}`;
    const todayLocal = computeTodayProductionSummary(logs);

    const localSiloWeights = localLivePayload?.siloWeights || [];
    const localSiloCount = localLivePayload?.jumlahSilo || localSiloWeights.length || 4;
    const localSiloDetails = Array.from({ length: localSiloCount }, (_, idx) => ({
      siloNumber: idx + 1,
      stockKg: Math.max(0, Math.round(Number(localSiloWeights[idx]) || 0)),
    }));

    const localCard: UnifiedPlantCardData = {
      docId: localDocId,
      isLocal: true,
      branchName: rawBranch,
      bpCodeFull: rawBpCode,
      bpLabel: formatShortBpLabel(rawBpCode),
      bpFullName: rawBpName,
      todayVolumeM3: todayLocal.todayVolumeM3,
      currentMixingVolumeM3: localLivePayload?.isRunning && !localLivePayload?.isPaused ? (Number(localLivePayload.volume) || 0) : 0,
      todayBatchCount: todayLocal.todayBatchCount,
      currentConcreteGrade: localLivePayload?.isRunning ? localLivePayload.recipeName : "",
      activeOperatorName: String(localLivePayload?.operatorName || "").trim(),
      status: localLivePayload?.isRunning && !localLivePayload?.isPaused ? "ACTIVE" : "IDLE",
      lastUpdatedMillis: Date.now(),
      live: localLivePayload || null,
      siloTotalKg: localSiloDetails.reduce((s, x) => s + x.stockKg, 0),
      siloDetails: localSiloDetails,
    };

    const map = new Map<string, UnifiedPlantCardData>();
    if (!standaloneReadOnly) {
      map.set(localDocId, localCard);
    }

    for (const doc of cloudPlants) {
      if (!doc || !doc.docId) continue;
      if (!standaloneReadOnly && doc.docId === localDocId) {
        // Lokal PC ini selalu lebih segar & tidak butuh delay roundtrip Cloud
        continue;
      }
      const parsedLive = parseLiveMirrorJson(doc.liveMirrorJson);
      let siloDetails: { siloNumber: number; stockKg: number }[] = [];
      if (parsedLive && Array.isArray(parsedLive.siloWeights) && parsedLive.siloWeights.length > 0) {
        const cnt = Math.max(1, Math.min(8, parsedLive.jumlahSilo || parsedLive.siloWeights.length));
        siloDetails = Array.from({ length: cnt }, (_, idx) => ({
          siloNumber: idx + 1,
          stockKg: Math.max(0, Math.round(Number(parsedLive.siloWeights[idx]) || 0)),
        }));
      } else {
        siloDetails = parseSiloDetailsFromDailyJson(doc.dailyReportJson);
      }

      map.set(doc.docId, {
        docId: doc.docId,
        isLocal: false,
        branchName: doc.branchName || "CABANG",
        bpCodeFull: doc.bpCodeFull || doc.docId,
        bpLabel: doc.bpLabel || formatShortBpLabel(doc.bpCodeFull),
        bpFullName: doc.bpFullName || doc.bpCodeFull,
        todayVolumeM3: doc.todayVolumeM3 || 0,
        currentMixingVolumeM3: doc.currentMixingVolumeM3 || (doc.status === "ACTIVE" ? (parsedLive?.volume || 0) : 0),
        todayBatchCount: doc.todayBatchCount || 0,
        currentConcreteGrade: doc.currentConcreteGrade || parsedLive?.recipeName || "",
        activeOperatorName: String(doc.activeOperatorName || doc.operatorName || parsedLive?.operatorName || "").trim(),
        status: doc.status === "ACTIVE" ? "ACTIVE" : "IDLE",
        lastUpdatedMillis: doc.lastUpdatedMillis || 0,
        live: parsedLive,
        siloTotalKg: siloDetails.reduce((s, x) => s + x.stockKg, 0),
        siloDetails,
      });
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.isLocal !== b.isLocal) return a.isLocal ? -1 : 1;
      const cmpBranch = a.branchName.localeCompare(b.branchName, "id", { numeric: true });
      if (cmpBranch !== 0) return cmpBranch;
      return a.bpLabel.localeCompare(b.bpLabel, "id", { numeric: true });
    });
  }, [branchName, batchingPlantCode, batchingPlantName, logs, localLivePayload, cloudPlants, standaloneReadOnly]);

  const branchOptions = useMemo(() => {
    const set = new Set<string>();
    allPlants.forEach((p) => set.add(p.branchName));
    return Array.from(set).sort((a, b) => a.localeCompare(b, "id"));
  }, [allPlants]);

  const filteredPlants = useMemo(() => {
    return allPlants.filter((p) => {
      if (selectedBranch !== "ALL" && p.branchName !== selectedBranch) return false;
      const st = resolvePlantVisualStatus(p, nowMs);
      if (statusFilter === "ACTIVE" && st !== "PRODUKSI") return false;
      if (statusFilter === "STANDBY" && st === "PRODUKSI") return false;
      return true;
    });
  }, [allPlants, selectedBranch, statusFilter, nowMs]);

  const kpi = useMemo(() => {
    let activeCount = 0;
    let standbyCount = 0;
    let offlineCount = 0;
    let totalVol = 0;
    let totalBatches = 0;
    for (const p of filteredPlants) {
      const st = resolvePlantVisualStatus(p, nowMs);
      if (st === "PRODUKSI") activeCount += 1;
      else if (st === "OFFLINE") offlineCount += 1;
      else standbyCount += 1;
      totalVol += p.todayVolumeM3;
      totalBatches += p.todayBatchCount;
    }
    return {
      totalPlants: filteredPlants.length,
      activeCount,
      standbyCount,
      offlineCount,
      totalVol: Math.round(totalVol * 100) / 100,
      totalBatches,
    };
  }, [filteredPlants, nowMs]);

  const zoomedPlant = useMemo(
    () => (zoomedDocId ? allPlants.find((p) => p.docId === zoomedDocId) || null : null),
    [zoomedDocId, allPlants]
  );

  const gridClassName = useMemo(() => {
    if (gridCols === "2") return "grid-cols-1 xl:grid-cols-2";
    if (gridCols === "3") return "grid-cols-1 md:grid-cols-2 2xl:grid-cols-3";
    if (gridCols === "4") return "grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4";
    // AUTO: adaptif sesuai jumlah plant
    if (filteredPlants.length <= 1) return "grid-cols-1 max-w-3xl";
    if (filteredPlants.length === 2) return "grid-cols-1 lg:grid-cols-2";
    return "grid-cols-1 md:grid-cols-2 2xl:grid-cols-3";
  }, [gridCols, filteredPlants.length]);

  const rootWrapperClass = isFullscreenWall
    ? "fixed inset-0 z-[200] bg-[#060b16] p-4 flex flex-col gap-3 overflow-hidden"
    : "flex-1 flex flex-col gap-3 min-h-0 overflow-hidden";

  return (
    <div ref={wallContainerRef} className={rootWrapperClass}>
      {/* HEADER BAR + MASTER SAKLAR ON/OFF */}
      <div className="bg-[#0b1329]/95 border border-cyan-500/30 rounded-[6px] p-3.5 shrink-0 space-y-3 shadow-[0_0_24px_rgba(0,229,255,0.06)]">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-[5px] bg-cyan-950/80 border border-cyan-500/40 text-[#00ffd0]">
              <Monitor size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-sans font-black tracking-widest text-white uppercase">
                  {titleOverride || "LIVE MIRRORING CABANG — COMMAND CENTER"}
                </h2>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[9px] font-mono font-black uppercase">
                  <Lock size={10} />
                  100% READ-ONLY
                </span>
              </div>
              <p className="text-[10px] font-mono text-slate-400 uppercase mt-0.5">
                {subtitleOverride || `${companyName} • Pantau layar produksi seluruh Batching Plant cabang dalam 1 layar besar tanpa mengganggu operasional lokal`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {headerExtra}
            <button
              type="button"
              onClick={() => void fetchCloudPlants()}
              disabled={isFetching}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-300 text-[10px] font-mono font-bold uppercase cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={12} className={isFetching ? "animate-spin" : ""} />
              {isFetching ? "MENARIK..." : "REFRESH"}
            </button>

            <button
              type="button"
              onClick={toggleWallFullscreen}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/50 text-[#00ffd0] text-[10px] font-mono font-black uppercase cursor-pointer"
            >
              {effectiveFullscreen ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
              {effectiveFullscreen ? "KELUAR LAYAR PENUH" : "MODE TV LAYAR PENUH"}
            </button>
          </div>
        </div>

        {/* BAR SAKLAR ON/OFF: (1) SAKLAR KIRIM PC INI (hanya di HMI) + (2) SAKLAR AUTO-REFRESH WALL */}
        <div className={`grid grid-cols-1 ${standaloneReadOnly ? "" : "lg:grid-cols-2"} gap-2.5 pt-2 border-t border-slate-800/80`}>
          {/* SAKLAR 1: KIRIM LIVE MIRRORING DARI PC CABANG INI */}
          {!standaloneReadOnly && (
          <div
            className={`flex items-center justify-between gap-3 px-3 py-2 rounded-[5px] border transition-all ${
              mirrorConfig.enabled
                ? "bg-emerald-950/35 border-emerald-500/45"
                : "bg-slate-950/90 border-slate-800"
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`p-1.5 rounded border shrink-0 ${
                  mirrorConfig.enabled
                    ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300"
                    : "bg-slate-900 border-slate-700 text-slate-500"
                }`}
              >
                <Radio size={15} className={mirrorConfig.enabled ? "animate-pulse" : ""} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-sans font-black uppercase text-slate-100">
                    Saklar Kirim Live Mirroring (PC Cabang Ini)
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[8.5px] font-mono font-black uppercase ${
                      mirrorConfig.enabled
                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/40"
                        : "bg-slate-800 text-slate-400 border border-slate-700"
                    }`}
                  >
                    {mirrorConfig.enabled ? `ON • TIAP ${mirrorConfig.intervalSec} DTK` : "OFF • 0 BEBAN EKSTRA"}
                  </span>
                </div>
                <p className="text-[9px] font-mono text-slate-400 truncate mt-0.5">
                  {mirrorConfig.enabled
                    ? "Aktif mengirim telemetri layar saat mesin produksi berjalan (background, tidak mengganggu HMI)."
                    : "Dimatikan — PC ini tidak mengirim data layar live tambahan ke Cloud sampai dinyalakan."}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {mirrorConfig.enabled && (
                <div className="flex items-center rounded bg-slate-950 border border-slate-700 overflow-hidden">
                  {([3, 5, 10] as const).map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => handleChangePublishInterval(sec)}
                      className={`px-2 py-1 text-[9px] font-mono font-bold cursor-pointer ${
                        mirrorConfig.intervalSec === sec
                          ? "bg-emerald-500/25 text-emerald-300"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {sec}d
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={handleTogglePublish}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-[10px] font-mono font-black uppercase cursor-pointer border transition-all ${
                  mirrorConfig.enabled
                    ? "bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.4)]"
                    : "bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-600"
                }`}
              >
                <Power size={12} />
                {mirrorConfig.enabled ? "ON" : "OFF"}
              </button>
            </div>
          </div>
          )}

          {/* SAKLAR 2: AUTO-REFRESH LAYAR PANTAU KANTOR PUSAT */}
          <div
            className={`flex items-center justify-between gap-3 px-3 py-2 rounded-[5px] border transition-all ${
              wallAutoRefresh
                ? "bg-cyan-950/30 border-cyan-500/40"
                : "bg-slate-950/90 border-slate-800"
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`p-1.5 rounded border shrink-0 ${
                  wallAutoRefresh
                    ? "bg-cyan-500/20 border-cyan-400/50 text-cyan-300"
                    : "bg-slate-900 border-slate-700 text-slate-500"
                }`}
              >
                <Activity size={15} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-sans font-black uppercase text-slate-100">
                    Auto-Refresh Layar Kantor Pusat
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[8.5px] font-mono font-black uppercase ${
                      wallAutoRefresh
                        ? "bg-cyan-500/20 text-cyan-300 border border-cyan-400/40"
                        : "bg-slate-800 text-slate-400 border border-slate-700"
                    }`}
                  >
                    {wallAutoRefresh ? `LIVE TIAP ${wallRefreshSec} DTK` : "MANUAL / PAUSE"}
                  </span>
                </div>
                <p className="text-[9px] font-mono text-slate-400 truncate mt-0.5">
                  {lastFetchedAt
                    ? `Terakhir tarik data Cloud: ${new Date(lastFetchedAt).toLocaleTimeString("id-ID")}`
                    : "Berhenti otomatis saat Anda keluar dari halaman Mirroring Cabang."}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {wallAutoRefresh && (
                <div className="flex items-center rounded bg-slate-950 border border-slate-700 overflow-hidden">
                  {([3, 5, 10] as const).map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setWallRefreshSec(sec)}
                      className={`px-2 py-1 text-[9px] font-mono font-bold cursor-pointer ${
                        wallRefreshSec === sec
                          ? "bg-cyan-500/25 text-cyan-300"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {sec}d
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() => setWallAutoRefresh((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-[10px] font-mono font-black uppercase cursor-pointer border transition-all ${
                  wallAutoRefresh
                    ? "bg-cyan-400 hover:bg-cyan-300 text-slate-950 border-cyan-200"
                    : "bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-600"
                }`}
              >
                <Power size={12} />
                {wallAutoRefresh ? "ON" : "OFF"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* KPI RINGKASAN + FILTER BAR */}
      <div className="flex items-center justify-between gap-2.5 flex-wrap shrink-0 bg-[#0b1329]/80 border border-slate-800/90 rounded-[6px] px-3 py-2">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5 text-[10px] font-mono">
            <span className="text-slate-400 uppercase">Plant:</span>
            <span className="text-white font-black">{kpi.totalPlants}</span>
          </div>
          <div className="h-3.5 w-px bg-slate-800" />
          <div className="flex items-center gap-1.5 text-[10px] font-mono">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" />
            <span className="text-slate-400 uppercase">Produksi:</span>
            <span className="text-emerald-300 font-black">{kpi.activeCount}</span>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] font-mono">
            <span className="w-2 h-2 rounded-full bg-amber-400" />
            <span className="text-slate-400 uppercase">Standby:</span>
            <span className="text-amber-300 font-black">{kpi.standbyCount}</span>
          </div>
          {kpi.offlineCount > 0 && (
            <div className="flex items-center gap-1.5 text-[10px] font-mono">
              <span className="w-2 h-2 rounded-full bg-rose-500" />
              <span className="text-slate-400 uppercase">Offline:</span>
              <span className="text-rose-400 font-black">{kpi.offlineCount}</span>
            </div>
          )}
          <div className="h-3.5 w-px bg-slate-800" />
          <div className="flex items-center gap-1.5 text-[10px] font-mono">
            <span className="text-slate-400 uppercase">Total Hari Ini:</span>
            <span className="text-[#00ffd0] font-black">{kpi.totalVol.toLocaleString("id-ID", { maximumFractionDigits: 2 })} m³</span>
            <span className="text-slate-500">({kpi.totalBatches} Batch)</span>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            <SlidersHorizontal size={12} className="text-slate-500" />
            <select
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
              className="bg-[#05080e] border border-slate-700 text-slate-200 text-[10px] font-mono font-bold uppercase px-2 py-1 rounded outline-none cursor-pointer"
            >
              <option value="ALL">Semua Cabang ({branchOptions.length})</option>
              {branchOptions.map((b) => (
                <option key={b} value={b}>
                  Cabang {b}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center rounded bg-[#05080e] border border-slate-700 overflow-hidden">
            {(
              [
                { id: "ALL", label: "Semua" },
                { id: "ACTIVE", label: "Produksi" },
                { id: "STANDBY", label: "Standby" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`px-2 py-1 text-[9.5px] font-mono font-bold uppercase cursor-pointer ${
                  statusFilter === opt.id
                    ? "bg-cyan-500/20 text-[#00ffd0]"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center rounded bg-[#05080e] border border-slate-700 overflow-hidden">
            {(["AUTO", "2", "3", "4"] as const).map((col) => (
              <button
                key={col}
                type="button"
                onClick={() => setGridCols(col)}
                className={`px-2 py-1 text-[9.5px] font-mono font-bold uppercase cursor-pointer ${
                  gridCols === col
                    ? "bg-indigo-500/25 text-indigo-200"
                    : "text-slate-400 hover:text-slate-200"
                }`}
                title={`Tampilan Grid ${col} kolom`}
              >
                {col === "AUTO" ? "Auto" : `${col} Kol`}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* INFO BANNER JIKA CLOUD BELUM TERPASANG */}
      {cloudError && (
        <div className="shrink-0 bg-amber-950/35 border border-amber-500/35 rounded-[5px] px-3 py-2 flex items-center gap-2 text-[10px] font-mono text-amber-200">
          <Info size={14} className="text-amber-400 shrink-0" />
          <span>
            Cloud Multi-Cabang: <strong>{cloudError}</strong> — Saat ini menampilkan preview langsung dari PC lokal. Pasang kunci Firebase Service Account di menu <strong>Pengaturan Plant &amp; Sync</strong> agar semua cabang tampil bersamaan.
          </span>
        </div>
      )}

      {/* GRID KARTU LIVE SCADA MINI-CARDS */}
      <div className="flex-1 min-h-0 overflow-y-auto scrollbar-thin pr-1">
        {filteredPlants.length === 0 ? (
          <div className="h-full flex items-center justify-center p-10 text-center">
            <div className="max-w-md space-y-2">
              <Monitor size={36} className="mx-auto text-slate-600" />
              <div className="text-xs font-sans font-black uppercase text-slate-300">
                Tidak ada plant sesuai filter
              </div>
              <p className="text-[10px] font-mono text-slate-500">
                Ubah filter cabang atau status di atas untuk melihat seluruh Batching Plant.
              </p>
            </div>
          </div>
        ) : (
          <div className={`grid ${gridClassName} gap-3 pb-4`}>
            {filteredPlants.map((plant) => {
              const vStatus = resolvePlantVisualStatus(plant, nowMs);
              const live = plant.live;
              const ageText = formatAgeText(plant.lastUpdatedMillis, nowMs, plant.isLocal);

              const borderColor =
                vStatus === "PRODUKSI"
                  ? "border-emerald-500/55 shadow-[0_0_20px_rgba(16,185,129,0.12)]"
                  : vStatus === "PAUSE"
                  ? "border-amber-500/55"
                  : vStatus === "OFFLINE"
                  ? "border-rose-900/60 opacity-80"
                  : "border-slate-700/80";

              const statusBadge =
                vStatus === "PRODUKSI" ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[9px] font-mono font-black uppercase">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                    PRODUKSI
                  </span>
                ) : vStatus === "PAUSE" ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[9px] font-mono font-black uppercase">
                    <PauseCircle size={10} />
                    PAUSE
                  </span>
                ) : vStatus === "OFFLINE" ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-950/70 border border-rose-500/40 text-rose-300 text-[9px] font-mono font-black uppercase">
                    <WifiOff size={10} />
                    OFFLINE
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 text-[9px] font-mono font-black uppercase">
                    <CheckCircle2 size={10} className="text-cyan-400" />
                    STANDBY
                  </span>
                );

              const scales = live?.scales;
              const devs = live?.devices;

              return (
                <div
                  key={plant.docId}
                  onClick={() => setZoomedDocId(plant.docId)}
                  className={`bg-[#091022]/95 border rounded-[6px] p-3 flex flex-col gap-2.5 cursor-pointer hover:border-cyan-400/70 transition-all select-none ${borderColor}`}
                >
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-2 border-b border-slate-800/90 pb-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] font-sans font-black text-white uppercase tracking-wide truncate">
                          {plant.branchName}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-cyan-950 border border-cyan-500/40 text-[#00ffd0] text-[9px] font-mono font-black uppercase">
                          {plant.bpLabel}
                        </span>
                        {plant.isLocal && (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-950 border border-indigo-500/40 text-indigo-300 text-[8px] font-mono font-black uppercase">
                            PC LOKAL
                          </span>
                        )}
                      </div>
                      <div className="text-[9px] font-mono text-slate-400 truncate mt-0.5">
                        {plant.bpFullName}
                      </div>
                      {plant.activeOperatorName && (
                        <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-950/80 border border-sky-500/40 text-sky-200 text-[8.5px] font-mono font-bold uppercase max-w-full">
                          <User size={9} className="text-sky-400 shrink-0" />
                          <span className="truncate">OP: {plant.activeOperatorName}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      {statusBadge}
                      <span className="text-[8.5px] font-mono text-slate-500 flex items-center gap-1">
                        <Clock size={9} />
                        {ageText}
                      </span>
                    </div>
                  </div>

                  {/* Active Order / Recipe Info */}
                  <div className="bg-[#050811] border border-slate-800/80 rounded px-2.5 py-1.5 flex items-center justify-between gap-2 text-[9.5px] font-mono">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-amber-300 font-black uppercase shrink-0">
                        {live?.recipeName || plant.currentConcreteGrade || "—"}
                      </span>
                      {live ? (
                        <span className="text-slate-200 font-bold shrink-0">
                          {live.volume.toFixed(1)} m³
                        </span>
                      ) : plant.status === "ACTIVE" && plant.currentMixingVolumeM3 > 0 ? (
                        <span className="text-emerald-300 font-bold shrink-0">
                          {plant.currentMixingVolumeM3.toFixed(1)} m³
                        </span>
                      ) : null}
                      {live && live.totalCycles > 0 && (
                        <span className="text-cyan-300 shrink-0">
                          Skl {live.currentCycle}/{live.totalCycles}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {live?.productionState && (
                        <span className="text-[8.5px] font-black uppercase px-1.5 py-0.5 rounded bg-cyan-950/60 text-cyan-300 border border-cyan-800/50">
                          {live.productionState}
                        </span>
                      )}
                      {live?.mixingCountdown ? (
                        <span className="text-[9px] font-black text-emerald-300">
                          MIX {live.mixingCountdown}s
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {/* Pelanggan & Truk (jika ada) */}
                  {live && (live.pelanggan || live.noKendaraan) && (
                    <div className="flex items-center justify-between gap-2 text-[9px] font-mono text-slate-300 px-1 truncate">
                      <span className="flex items-center gap-1 truncate">
                        <Building2 size={10} className="text-slate-500 shrink-0" />
                        <span className="truncate">{live.pelanggan || "—"}</span>
                      </span>
                      {live.noKendaraan && (
                        <span className="flex items-center gap-1 text-amber-300 shrink-0">
                          <Truck size={10} />
                          {live.noKendaraan}
                        </span>
                      )}
                    </div>
                  )}

                  {/* 4 LIVE SCALES */}
                  {scales ? (
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { key: "pasir", label: "PASIR", unit: "kg", val: scales.pasir, bar: "bg-amber-400", text: "text-amber-300" },
                          { key: "batu", label: "BATU", unit: "kg", val: scales.batu, bar: "bg-sky-400", text: "text-sky-300" },
                          { key: "semen", label: "SEMEN", unit: "kg", val: scales.semen, bar: "bg-emerald-400", text: "text-emerald-300" },
                          { key: "air", label: "AIR", unit: "L", val: scales.air, bar: "bg-cyan-400", text: "text-cyan-300" },
                        ] as const
                      ).map((sc) => {
                        const pct = clampPct(sc.val.actual, sc.val.target);
                        return (
                          <div
                            key={sc.key}
                            className="bg-[#050914] border border-slate-800/90 rounded px-2 py-1.5 space-y-1"
                          >
                            <div className="flex items-center justify-between text-[8.5px] font-mono">
                              <span className="text-slate-400 font-bold">{sc.label}</span>
                              <span className={`font-black ${sc.text}`}>
                                {Math.round(sc.val.actual)}
                                <span className="text-slate-500 font-normal">
                                  /{Math.round(sc.val.target)} {sc.unit}
                                </span>
                              </span>
                            </div>
                            <div className="h-1.5 w-full bg-slate-900 rounded-full overflow-hidden">
                              <div
                                className={`h-full ${sc.bar} transition-all duration-300`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="bg-[#050914] border border-dashed border-slate-800 rounded p-2.5 text-center space-y-1">
                      <div className="text-[9.5px] font-mono font-bold text-slate-400 uppercase">
                        Live Mirroring di Cabang Ini Sedang OFF
                      </div>
                      <div className="text-[8.5px] font-mono text-slate-500">
                        Nyalakan saklar Live Mirroring pada PC cabang ini untuk melihat timbangan &amp; status mesin real-time.
                      </div>
                    </div>
                  )}

                  {/* MACHINE LED STRIP + MIXER DOOR */}
                  {devs && (
                    <div className="space-y-1.5">
                      <div className="grid grid-cols-4 gap-1">
                        {[
                          { label: "MIXER", on: devs.mixer },
                          { label: "KNV BWH", on: devs.convBottom },
                          { label: "KNV ATS", on: devs.convUpper },
                          { label: "SCREW", on: devs.screwSemen },
                          { label: "AIR", on: devs.valveWater },
                          { label: "VIBR", on: devs.vibrator },
                          { label: "KOMP", on: devs.compressor },
                          { label: `${Math.round(live.airPressure || 0)} PSI`, on: (live.airPressure || 0) >= 60 },
                        ].map((led) => (
                          <div
                            key={led.label}
                            className={`flex items-center justify-center gap-1 px-1 py-0.5 rounded text-[8px] font-mono font-black border ${
                              led.on
                                ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300"
                                : "bg-slate-950 border-slate-800/90 text-slate-500"
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                led.on ? "bg-emerald-400 shadow-[0_0_5px_#34d399]" : "bg-slate-700"
                              }`}
                            />
                            <span className="truncate">{led.label}</span>
                          </div>
                        ))}
                      </div>

                      {/* Mixer Door Bar */}
                      <div className="flex items-center gap-2 text-[8.5px] font-mono">
                        <span className="text-slate-400 uppercase shrink-0">PINTU MIXER:</span>
                        <div className="flex-1 h-1.5 bg-slate-900 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-300"
                            style={{ width: `${Math.max(0, Math.min(100, live.mixerDoorPercent || 0))}%` }}
                          />
                        </div>
                        <span className="text-cyan-300 font-black shrink-0">
                          {Math.round(live.mixerDoorPercent || 0)}%
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Card Footer: Today KPI & Silo Stock */}
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/90 text-[9.5px] font-mono">
                    <div className="flex items-center gap-2.5">
                      <span className="text-[#00ffd0] font-black">
                        {plant.todayVolumeM3.toLocaleString("id-ID", { maximumFractionDigits: 2 })} m³
                      </span>
                      <span className="text-slate-400">{plant.todayBatchCount} Batch</span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-400">
                      {plant.siloTotalKg > 0 && (
                        <span className="flex items-center gap-1 text-emerald-300/90">
                          <Layers size={10} />
                          {(plant.siloTotalKg / 1000).toFixed(1)} T
                        </span>
                      )}
                      <span className="text-[8.5px] text-cyan-400 font-bold uppercase flex items-center gap-0.5">
                        <Maximize2 size={9} />
                        Zoom
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* FULL-SCREEN READ-ONLY ZOOM MODAL (KLIK KARTU PLANT) */}
      {zoomedPlant && (
        <ReadOnlyPlantZoomModal
          plant={zoomedPlant}
          nowMs={nowMs}
          onClose={() => setZoomedDocId(null)}
        />
      )}
    </div>
  );
};

interface ReadOnlyPlantZoomModalProps {
  plant: UnifiedPlantCardData;
  nowMs: number;
  onClose: () => void;
}

const ReadOnlyPlantZoomModal: React.FC<ReadOnlyPlantZoomModalProps> = ({ plant, nowMs, onClose }) => {
  const vStatus = resolvePlantVisualStatus(plant, nowMs);
  const live = plant.live;
  const ageText = formatAgeText(plant.lastUpdatedMillis, nowMs, plant.isLocal);

  return (
    <div
      className="fixed inset-0 z-[300] bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-3 md:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl max-h-[94vh] bg-[#070e1d] border-2 border-cyan-500/45 rounded-[8px] shadow-[0_0_45px_rgba(0,229,255,0.18)] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Security Read-Only Strip */}
        <div className="bg-amber-500/15 border-b border-amber-400/35 px-4 py-1.5 flex items-center justify-between gap-2 text-[10px] font-mono font-black text-amber-300 uppercase">
          <span className="flex items-center gap-1.5">
            <Lock size={12} />
            MODE PANTAU ONLY (100% READ-ONLY) — TIDAK DAPAT MENGUBAH ATAU MENGENDALIKAN MESIN CABANG
          </span>
          <span className="flex items-center gap-1.5 text-cyan-300">
            {vStatus === "OFFLINE" ? <WifiOff size={12} /> : <Wifi size={12} />}
            {ageText}
          </span>
        </div>

        {/* Plant Title Header */}
        <div className="px-5 py-3 border-b border-slate-800 flex items-center justify-between gap-3 flex-wrap bg-[#0b142a]">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-sans font-black text-white uppercase tracking-wider">
                CABANG {plant.branchName} — {plant.bpFullName}
              </h3>
              <span className="px-2 py-0.5 rounded bg-cyan-950 border border-cyan-500/40 text-[#00ffd0] text-[10px] font-mono font-black">
                {plant.bpCodeFull}
              </span>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-mono font-black uppercase ${
                  vStatus === "PRODUKSI"
                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/50"
                    : vStatus === "PAUSE"
                    ? "bg-amber-500/20 text-amber-300 border border-amber-400/50"
                    : vStatus === "OFFLINE"
                    ? "bg-rose-950 text-rose-300 border border-rose-500/40"
                    : "bg-slate-800 text-slate-300 border border-slate-700"
                }`}
              >
                {vStatus}
              </span>
            </div>
            <div className="text-[10px] font-mono text-slate-400 mt-1 flex items-center gap-3 flex-wrap">
              <span>Hari Ini: <strong className="text-[#00ffd0]">{plant.todayVolumeM3.toLocaleString("id-ID", { maximumFractionDigits: 2 })} m³</strong> ({plant.todayBatchCount} Batch)</span>
              <span className="inline-flex items-center gap-1">
                • <User size={11} className="text-sky-400" /> Operator:{" "}
                <strong className="text-sky-300 uppercase">
                  {plant.activeOperatorName || "Belum Login"}
                </strong>
              </span>
              {live && (
                <>
                  <span>• Mode: <strong className="text-slate-200">{live.batchingMode}</strong></span>
                  <span>• Tahap: <strong className="text-cyan-300">{live.productionState}</strong></span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded bg-slate-900 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/50 text-slate-300 hover:text-rose-300 cursor-pointer"
            title="Tutup Zoom (ESC)"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 scrollbar-thin">
          {!live ? (
            <div className="bg-slate-950/80 border border-dashed border-slate-700 rounded-lg p-10 text-center space-y-2">
              <Radio size={32} className="mx-auto text-slate-600" />
              <div className="text-sm font-sans font-black text-slate-200 uppercase">
                Live Mirroring Belum Diaktifkan di PC Cabang Ini
              </div>
              <p className="text-xs font-mono text-slate-400 max-w-lg mx-auto">
                Untuk melihat layar timbangan, konveyor, pintu mixer, dan tekanan angin secara real-time, aktifkan saklar <strong>Live Mirroring</strong> pada menu <strong>Mirroring Cabang</strong> atau <strong>Pengaturan Plant &amp; Sync</strong> di komputer cabang {plant.branchName} ({plant.bpLabel}).
              </p>
            </div>
          ) : (
            <>
              {/* Active Order Strip */}
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
                <div className="bg-[#0b1326] border border-sky-500/35 rounded p-3">
                  <div className="text-[9px] font-mono text-sky-400 uppercase flex items-center gap-1">
                    <User size={10} />
                    Operator Aktif
                  </div>
                  <div className="text-xs font-mono font-black text-sky-200 uppercase mt-1 truncate">
                    {plant.activeOperatorName || "Belum Login"}
                  </div>
                  <div className="text-[9px] font-mono text-slate-400 truncate">
                    Sesi Produksi
                  </div>
                </div>
                <div className="bg-[#0b1326] border border-slate-800 rounded p-3">
                  <div className="text-[9px] font-mono text-slate-400 uppercase">Mutu Beton &amp; Slump</div>
                  <div className="text-base font-mono font-black text-amber-300 mt-0.5">
                    {live.recipeName || "—"} <span className="text-xs text-slate-400 font-normal">({live.slump || "-"})</span>
                  </div>
                </div>
                <div className="bg-[#0b1326] border border-slate-800 rounded p-3">
                  <div className="text-[9px] font-mono text-slate-400 uppercase">Volume &amp; Siklus</div>
                  <div className="text-base font-mono font-black text-[#00ffd0] mt-0.5">
                    {live.volume.toFixed(2)} m³{" "}
                    <span className="text-xs text-cyan-300">
                      ({live.currentCycle}/{Math.max(1, live.totalCycles)})
                    </span>
                  </div>
                </div>
                <div className="bg-[#0b1326] border border-slate-800 rounded p-3">
                  <div className="text-[9px] font-mono text-slate-400 uppercase">Pelanggan / Proyek</div>
                  <div className="text-xs font-mono font-bold text-white mt-1 truncate">
                    {live.pelanggan || "—"}
                  </div>
                  <div className="text-[9px] font-mono text-slate-400 truncate">{live.lokasi || ""}</div>
                </div>
                <div className="bg-[#0b1326] border border-slate-800 rounded p-3">
                  <div className="text-[9px] font-mono text-slate-400 uppercase">Armada &amp; Sopir</div>
                  <div className="text-xs font-mono font-bold text-amber-200 mt-1 truncate">
                    {live.noKendaraan || "—"}
                  </div>
                  <div className="text-[9px] font-mono text-slate-400 truncate">{live.sopir || ""}</div>
                </div>
                <div className="bg-[#0b1326] border border-slate-800 rounded p-3">
                  <div className="text-[9px] font-mono text-slate-400 uppercase">Silo Aktif &amp; Mix Timer</div>
                  <div className="text-xs font-mono font-bold text-emerald-300 mt-1 truncate">
                    {live.activeSiloSemen || "—"}
                  </div>
                  <div className="text-[10px] font-mono text-cyan-300 font-black">
                    Countdown: {live.mixingCountdown || 0} dtk
                  </div>
                </div>
              </div>

              {/* 4 Digital Scales (Large SCADA View) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {(
                  [
                    {
                      title: "TIMBANGAN PASIR",
                      unit: "kg",
                      val: live.scales.pasir,
                      inletOpen: live.devices.gatePasirSilo,
                      outletOpen: live.devices.gatePasirHopper,
                      color: "text-amber-300",
                      bar: "bg-amber-400",
                    },
                    {
                      title: "TIMBANGAN BATU",
                      unit: "kg",
                      val: live.scales.batu,
                      inletOpen: live.devices.gateBatuSilo,
                      outletOpen: live.devices.gateBatuHopper,
                      color: "text-sky-300",
                      bar: "bg-sky-400",
                    },
                    {
                      title: "TIMBANGAN SEMEN",
                      unit: "kg",
                      val: live.scales.semen,
                      inletOpen: live.devices.screwSemen,
                      outletOpen: live.devices.gateSemenHopper,
                      color: "text-emerald-300",
                      bar: "bg-emerald-400",
                    },
                    {
                      title: "TIMBANGAN AIR",
                      unit: "L",
                      val: live.scales.air,
                      inletOpen: live.devices.valveWater,
                      outletOpen: live.devices.gateWaterHopper,
                      color: "text-cyan-300",
                      bar: "bg-cyan-400",
                    },
                  ] as const
                ).map((sc) => {
                  const pct = clampPct(sc.val.actual, sc.val.target);
                  return (
                    <div
                      key={sc.title}
                      className="bg-[#050a16] border border-slate-800 rounded-[6px] p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-sans font-black text-slate-300 uppercase">
                          {sc.title}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400">{pct}%</span>
                      </div>
                      <div className={`text-2xl font-mono font-black ${sc.color}`}>
                        {Math.round(sc.val.actual)}{" "}
                        <span className="text-xs text-slate-500 font-bold">
                          / {Math.round(sc.val.target)} {sc.unit}
                        </span>
                      </div>
                      <div className="h-2 w-full bg-slate-900 rounded-full overflow-hidden">
                        <div className={`h-full ${sc.bar} transition-all duration-300`} style={{ width: `${pct}%` }} />
                      </div>
                      <div className="flex items-center justify-between text-[9px] font-mono pt-1 border-t border-slate-900">
                        <span className={sc.inletOpen ? "text-emerald-400 font-black" : "text-slate-500"}>
                          ● ISI: {sc.inletOpen ? "BUKA" : "TUTUP"}
                        </span>
                        <span className={sc.outletOpen ? "text-amber-400 font-black" : "text-slate-500"}>
                          ● TUANG: {sc.outletOpen ? "BUKA" : "TUTUP"}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Mixer, Conveyor, Pressure & Silo Stock Row */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                {/* Motor & Conveyor Status */}
                <div className="bg-[#050a16] border border-slate-800 rounded-[6px] p-3.5 space-y-2.5">
                  <div className="text-[10px] font-sans font-black text-cyan-300 uppercase flex items-center gap-1.5">
                    <Activity size={13} />
                    Status Motor &amp; Aktuator Live
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { label: "Shaft Mixer", on: live.devices.mixer },
                      { label: "Konveyor Bawah", on: live.devices.convBottom },
                      { label: "Konveyor Atas", on: live.devices.convUpper },
                      { label: "Kompresor Angin", on: live.devices.compressor },
                      { label: "Screw Semen", on: live.devices.screwSemen },
                      { label: "Katup Air", on: live.devices.valveWater },
                      { label: "Vibrator Hopper", on: live.devices.vibrator },
                      { label: "Waiting Hopper", on: live.devices.waitingHopper },
                    ].map((d) => (
                      <div
                        key={d.label}
                        className={`flex items-center justify-between px-2.5 py-1.5 rounded border text-[10px] font-mono ${
                          d.on
                            ? "bg-emerald-500/15 border-emerald-400/50 text-emerald-300 font-black"
                            : "bg-slate-950 border-slate-800 text-slate-500"
                        }`}
                      >
                        <span>{d.label}</span>
                        <span>{d.on ? "ON" : "OFF"}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Mixer Door & Gauges */}
                <div className="bg-[#050a16] border border-slate-800 rounded-[6px] p-3.5 space-y-3">
                  <div className="text-[10px] font-sans font-black text-cyan-300 uppercase flex items-center gap-1.5">
                    <Gauge size={13} />
                    Pintu Mixer, Tekanan Angin &amp; Ampere
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className="text-slate-400">BUKAAN PINTU MIXER ({live.mixerDoorStateText})</span>
                      <span className="text-[#00ffd0] font-black">{Math.round(live.mixerDoorPercent || 0)}%</span>
                    </div>
                    <div className="h-3 w-full bg-slate-900 rounded-full overflow-hidden border border-slate-800">
                      <div
                        className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-300"
                        style={{ width: `${Math.max(0, Math.min(100, live.mixerDoorPercent || 0))}%` }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <div className="bg-slate-950 border border-slate-800 rounded p-2.5 text-center">
                      <div className="text-[9px] font-mono text-slate-400 uppercase">Tekanan Angin</div>
                      <div className="text-xl font-mono font-black text-cyan-300 mt-0.5">
                        {(live.airPressure || 0).toFixed(1)} <span className="text-[10px] text-slate-500">PSI</span>
                      </div>
                    </div>
                    <div className="bg-slate-950 border border-slate-800 rounded p-2.5 text-center">
                      <div className="text-[9px] font-mono text-slate-400 uppercase">Beban Mixer</div>
                      <div className="text-xl font-mono font-black text-amber-300 mt-0.5">
                        {live.ampere !== null && live.ampere !== undefined ? live.ampere.toFixed(1) : "—"}{" "}
                        <span className="text-[10px] text-slate-500">A</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Cement Silo Stock Grid */}
                <div className="bg-[#050a16] border border-slate-800 rounded-[6px] p-3.5 space-y-2.5">
                  <div className="text-[10px] font-sans font-black text-cyan-300 uppercase flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Layers size={13} />
                      Stok Silo Semen
                    </span>
                    <span className="text-emerald-300">
                      Total {(plant.siloTotalKg / 1000).toFixed(1)} Ton
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {plant.siloDetails.map((s) => {
                      const pct = Math.max(0, Math.min(100, Math.round((s.stockKg / 100000) * 100)));
                      const low = s.stockKg < 10000;
                      return (
                        <div key={s.siloNumber} className="bg-slate-950 border border-slate-800 rounded p-2 space-y-1">
                          <div className="flex items-center justify-between text-[9.5px] font-mono">
                            <span className="text-slate-300 font-bold">SILO {s.siloNumber}</span>
                            <span className={low ? "text-rose-400 font-black" : "text-emerald-300 font-black"}>
                              {(s.stockKg / 1000).toFixed(1)} T
                            </span>
                          </div>
                          <div className="h-1.5 bg-slate-900 rounded-full overflow-hidden">
                            <div
                              className={`h-full ${low ? "bg-rose-500" : "bg-emerald-400"}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
