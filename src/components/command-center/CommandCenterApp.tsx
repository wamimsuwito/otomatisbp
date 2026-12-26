import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Camera,
  CheckCircle2,
  Clock,
  Cloud,
  FlaskConical,
  History,
  Layers,
  LayoutGrid,
  Lock,
  Maximize2,
  Minimize2,
  Monitor,
  PauseCircle,
  Power,
  Radio,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Truck,
  User,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  CloudLivePlantDoc,
  CloudSyncStatus,
  fetchAllLivePlantsFromCloud,
  formatShortBpLabel,
  getCloudSyncStatus,
} from '../../lib/cloudMonitoring';
import {
  RegisteredBpUnit,
  buildPlantDocId,
  createEmptyCameras,
  extractBpNumber,
  loadCommandCenterRegistry,
  normalizeBranchKey,
  resolveBranchPrefix,
  resolveCanonicalBranchName,
  sanitizeRegisteredBpUnit,
  saveCommandCenterRegistry,
} from '../../lib/commandCenterRegistry';
import {
  CloudRemoteCommandDoc,
  REMOTE_CONTROL_LOCK_TTL_MS,
  RemoteCommandType,
  fetchCommandCenterRegistryFromCloud,
  generateRemoteCommandId,
  listRecentRemoteCommandsFromCloud,
  saveCommandCenterRegistryToCloud,
  sendCloudRemoteCommand,
} from '../../lib/remoteCommandProtocol';
import { BranchBpDirectoryPanel } from './BranchBpDirectoryPanel';
import { CommandCenterSettingsModal } from './CommandCenterSettingsModal';
import { PlantFocusControlView } from './PlantFocusControlView';
import {
  CommandCenterPlantView,
  buildSimulatedMultiBranchLiveDocs,
  formatRelativeAge,
  parseLiveMirrorSafe,
  parseSilosFromDailyJson,
  resolveVisualStatus,
} from './commandCenterTypes';

const CC_OPERATOR_KEY = 'frp_cc_operator_name_v1';
const CC_STATION_KEY = 'frp_cc_station_id_v1';

type ActiveTab = 'WALL' | 'DIRECTORY' | 'AUDIT';

function clampPct(actual: number, target: number): number {
  if (!Number.isFinite(actual) || actual <= 0) return 0;
  if (!Number.isFinite(target) || target <= 0) return actual > 0 ? 100 : 0;
  return Math.max(0, Math.min(100, Math.round((actual / target) * 100)));
}

export const CommandCenterApp: React.FC = () => {
  const [activeTab, setActiveTab] = useState<ActiveTab>('WALL');
  const [focusedDocId, setFocusedDocId] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState<boolean>(false);

  // Operator Shift Identity
  const [operatorName, setOperatorName] = useState<string>(
    () => localStorage.getItem(CC_OPERATOR_KEY) || 'OPERATOR PUSAT 01'
  );
  const [stationId, setStationId] = useState<string>(
    () => localStorage.getItem(CC_STATION_KEY) || `HQ-DESK-${Math.floor(10 + Math.random() * 89)}`
  );

  // Registry (All Branches & BP Units)
  const [registryUnits, setRegistryUnits] = useState<RegisteredBpUnit[]>(() => loadCommandCenterRegistry());

  // Cloud State & Live Plant Telemetry
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus | null>(null);
  const [cloudDocs, setCloudDocs] = useState<CloudLivePlantDoc[]>([]);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [isFetching, setIsFetching] = useState<boolean>(false);
  const [lastFetchedAt, setLastFetchedAt] = useState<number | null>(null);

  // Interactive Multi-Branch Simulation Mode (for testing without live Cloud or training)
  const [simulationMode, setSimulationMode] = useState<boolean>(false);
  const [simDocs, setSimDocs] = useState<CloudLivePlantDoc[]>([]);

  // Audit / Recent Commands
  const [recentCommands, setRecentCommands] = useState<CloudRemoteCommandDoc[]>([]);

  // Wallboard Controls
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [refreshSec, setRefreshSec] = useState<2 | 3 | 5>(3);
  const [groupByBranch, setGroupByBranch] = useState<boolean>(true);
  const [branchFilter, setBranchFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ONLINE' | 'PRODUKSI' | 'REMOTE_READY' | 'ALARM' | 'OFFLINE'>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const fetchBusyRef = useRef<boolean>(false);

  // Persist initial generated stationId
  useEffect(() => {
    localStorage.setItem(CC_OPERATOR_KEY, operatorName);
    localStorage.setItem(CC_STATION_KEY, stationId);
  }, [operatorName, stationId]);

  // 1-second clock ticker for relative ages & simulation animations
  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  // Load Cloud Status & Registry from Cloud on mount
  const fetchLiveFromCloud = useCallback(async () => {
    if (fetchBusyRef.current) return;
    fetchBusyRef.current = true;
    setIsFetching(true);
    try {
      const [plantsRes, cmdsRes] = await Promise.all([
        fetchAllLivePlantsFromCloud(),
        listRecentRemoteCommandsFromCloud('', 80),
      ]);
      if (plantsRes.ok) {
        setCloudDocs(Array.isArray(plantsRes.items) ? plantsRes.items : []);
        setCloudError(null);
        setLastFetchedAt(Date.now());
      } else {
        setCloudError(plantsRes.error || 'Cloud belum terhubung.');
      }
      if (cmdsRes.ok && Array.isArray(cmdsRes.items)) {
        setRecentCommands(cmdsRes.items);
      }
    } catch (err: any) {
      setCloudError(err?.message || 'Gagal mengambil data Cloud.');
    } finally {
      fetchBusyRef.current = false;
      setIsFetching(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      const st = await getCloudSyncStatus();
      setCloudStatus(st);
      if (st.configured) {
        const regRes = await fetchCommandCenterRegistryFromCloud();
        if (regRes.ok && Array.isArray(regRes.items) && regRes.items.length > 0) {
          const clean = regRes.items
            .map(sanitizeRegisteredBpUnit)
            .filter((u): u is RegisteredBpUnit => u !== null);
          if (clean.length > 0) {
            setRegistryUnits(saveCommandCenterRegistry(clean));
          }
        }
        await fetchLiveFromCloud();
      } else {
        // Jika belum ada kunci Cloud (misal preview browser), siapkan dataset simulasi agar operator bisa langsung uji coba
        setSimDocs(buildSimulatedMultiBranchLiveDocs(loadCommandCenterRegistry()));
        setSimulationMode(true);
      }
    })();
  }, [fetchLiveFromCloud]);

  // Auto-refresh interval when live Cloud is configured & not in pure simulation
  useEffect(() => {
    if (!autoRefresh || simulationMode || !cloudStatus?.configured) return;
    const timer = window.setInterval(() => {
      void fetchLiveFromCloud();
    }, refreshSec * 1000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, refreshSec, simulationMode, cloudStatus?.configured, fetchLiveFromCloud]);

  // Lightweight ticking simulation when Simulation Mode is active
  useEffect(() => {
    if (!simulationMode) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setSimDocs((prev) =>
        prev.map((doc) => {
          const live = parseLiveMirrorSafe(doc.liveMirrorJson);
          if (!live) return { ...doc, lastUpdatedMillis: now };
          let nextLive = { ...live, updatedAt: now };
          if (live.isRunning && !live.isPaused) {
            if (live.productionState === 'MIXING') {
              const nextCd = live.mixingCountdown > 1 ? live.mixingCountdown - 2 : 18;
              nextLive = { ...nextLive, mixingCountdown: nextCd };
            } else if (live.productionState === 'WEIGHING') {
              const bump = (actual: number, target: number) =>
                target <= 0 ? 0 : actual >= target ? Math.round(target * 0.25) : Math.min(target, Math.round(actual + target * 0.14));
              nextLive = {
                ...nextLive,
                scales: {
                  pasir: { ...live.scales.pasir, actual: bump(live.scales.pasir.actual, live.scales.pasir.target) },
                  batu: { ...live.scales.batu, actual: bump(live.scales.batu.actual, live.scales.batu.target) },
                  semen: { ...live.scales.semen, actual: bump(live.scales.semen.actual, live.scales.semen.target) },
                  air: { ...live.scales.air, actual: bump(live.scales.air.actual, live.scales.air.target) },
                },
              };
            }
          }
          return {
            ...doc,
            lastUpdatedMillis: now,
            liveMirrorJson: JSON.stringify(nextLive),
          };
        })
      );
    }, 2000);
    return () => window.clearInterval(timer);
  }, [simulationMode]);

  // Merge Registry Units + Live Cloud (or Simulation) Documents cleanly!
  const unifiedPlants = useMemo<CommandCenterPlantView[]>(() => {
    const activeDocs = simulationMode ? simDocs : cloudDocs;
    const docById = new Map<string, CloudLivePlantDoc>();
    const docByCanonicalKey = new Map<string, CloudLivePlantDoc>();

    for (const d of activeDocs) {
      if (!d || !d.docId) continue;
      docById.set(d.docId.toUpperCase(), d);
      const canonBranch = resolveCanonicalBranchName(d.branchName);
      const canonKey = `${normalizeBranchKey(canonBranch)}__${normalizeBranchKey(d.bpCodeFull || d.bpLabel)}`;
      docByCanonicalKey.set(canonKey, d);
    }

    const usedDocIds = new Set<string>();
    const results: CommandCenterPlantView[] = [];

    const buildViewFromDoc = (
      reg: RegisteredBpUnit | null,
      doc: CloudLivePlantDoc | null
    ): CommandCenterPlantView => {
      const branchName = reg?.branchName || resolveCanonicalBranchName(doc?.branchName || 'CABANG');
      const bpCodeFull = reg?.bpCodeFull || (doc?.bpCodeFull || 'BP#1').toUpperCase();
      const bpLabel = reg?.bpLabel || doc?.bpLabel || formatShortBpLabel(bpCodeFull);
      const bpFullName = reg?.bpFullName || doc?.bpFullName || `BATCHING PLANT ${bpCodeFull}`;
      const docId = doc?.docId || reg?.docId || buildPlantDocId(branchName, bpCodeFull);

      const live = parseLiveMirrorSafe(doc?.liveMirrorJson);
      const remote = live?.remote || null;
      const visualStatus = resolveVisualStatus(doc, live, nowMs);

      let siloDetails: Array<{ siloNumber: number; stockKg: number }> = [];
      if (live && Array.isArray(live.siloWeights) && live.siloWeights.length > 0) {
        const cnt = Math.max(1, Math.min(8, live.jumlahSilo || live.siloWeights.length));
        siloDetails = Array.from({ length: cnt }, (_, idx) => ({
          siloNumber: idx + 1,
          stockKg: Math.max(0, Math.round(Number(live.siloWeights[idx]) || 0)),
        }));
      } else if (doc?.dailyReportJson) {
        siloDetails = parseSilosFromDailyJson(doc.dailyReportJson);
      }

      const remoteControlEnabled = Boolean(
        remote?.remoteControlEnabled ?? doc?.remoteControlEnabled ?? false
      );
      const remoteLockOperator = String(
        remote?.activeLock && remote.activeLock.expiresAtMs > nowMs
          ? remote.activeLock.operatorName
          : doc?.remoteLockOperator || ''
      ).trim();

      return {
        docId,
        branchName,
        branchPrefix: reg?.branchPrefix || resolveBranchPrefix(branchName),
        bpNumber: reg?.bpNumber || extractBpNumber(bpCodeFull),
        bpCodeFull,
        bpLabel,
        bpFullName,
        mixerCapacityM3: remote?.mixerCapacityM3 || reg?.mixerCapacityM3 || 3.5,
        siloCount: live?.jumlahSilo || reg?.siloCount || 4,
        cameras: reg?.cameras || createEmptyCameras(),
        notes: reg?.notes || '',
        isRegistered: Boolean(reg),
        isLiveConnected: Boolean(doc) && visualStatus !== 'OFFLINE',
        isSimulated: simulationMode && Boolean(doc),
        visualStatus,
        todayVolumeM3: doc?.todayVolumeM3 || 0,
        currentMixingVolumeM3: doc?.currentMixingVolumeM3 || (live?.isRunning ? live.volume : 0),
        todayBatchCount: doc?.todayBatchCount || 0,
        currentConcreteGrade: doc?.currentConcreteGrade || live?.recipeName || '',
        activeOperatorName: String(doc?.activeOperatorName || doc?.operatorName || live?.operatorName || '').trim(),
        lastUpdatedMillis: doc?.lastUpdatedMillis || 0,
        live,
        remote,
        remoteControlEnabled,
        remoteLockOperator,
        siloTotalKg: siloDetails.reduce((acc, s) => acc + s.stockKg, 0),
        siloDetails,
        alarmMessage: String(remote?.alarmMessage || '').trim(),
      };
    };

    // 1. Proses semua unit terdaftar di Direktori Cabang & BP
    for (const reg of registryUnits) {
      let matched = docById.get(reg.docId.toUpperCase()) || null;
      if (!matched) {
        const canonKey = `${normalizeBranchKey(resolveCanonicalBranchName(reg.branchName))}__${normalizeBranchKey(reg.bpCodeFull)}`;
        matched = docByCanonicalKey.get(canonKey) || null;
      }
      if (matched) usedDocIds.add(matched.docId.toUpperCase());
      results.push(buildViewFromDoc(reg, matched));
    }

    // 2. Auto-discover unit BP baru dari Cloud Firestore yang belum sempat didaftarkan di Direktori
    for (const doc of activeDocs) {
      if (!doc || !doc.docId) continue;
      if (usedDocIds.has(doc.docId.toUpperCase())) continue;
      results.push(buildViewFromDoc(null, doc));
    }

    return results.sort((a, b) => {
      const c = a.branchName.localeCompare(b.branchName, 'id', { numeric: true });
      if (c !== 0) return c;
      return a.bpNumber - b.bpNumber || a.bpCodeFull.localeCompare(b.bpCodeFull, 'id', { numeric: true });
    });
  }, [registryUnits, cloudDocs, simDocs, simulationMode, nowMs]);

  const branchList = useMemo(() => {
    const set = new Set<string>();
    unifiedPlants.forEach((p) => set.add(p.branchName));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [unifiedPlants]);

  const filteredPlants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unifiedPlants.filter((p) => {
      if (branchFilter !== 'ALL' && p.branchName !== branchFilter) return false;
      if (statusFilter === 'ONLINE' && p.visualStatus === 'OFFLINE') return false;
      if (statusFilter === 'PRODUKSI' && p.visualStatus !== 'PRODUKSI') return false;
      if (statusFilter === 'REMOTE_READY' && (!p.remoteControlEnabled || p.visualStatus === 'OFFLINE')) return false;
      if (statusFilter === 'ALARM' && p.visualStatus !== 'ALARM') return false;
      if (statusFilter === 'OFFLINE' && p.visualStatus !== 'OFFLINE') return false;
      if (q) {
        const hay = `${p.branchName} ${p.bpCodeFull} ${p.bpFullName} ${p.activeOperatorName} ${p.currentConcreteGrade}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [unifiedPlants, branchFilter, statusFilter, searchQuery]);

  const groupedByBranch = useMemo(() => {
    const map = new Map<string, CommandCenterPlantView[]>();
    for (const p of filteredPlants) {
      const arr = map.get(p.branchName) || [];
      arr.push(p);
      map.set(p.branchName, arr);
    }
    return Array.from(map.entries());
  }, [filteredPlants]);

  const kpi = useMemo(() => {
    let produksi = 0;
    let standby = 0;
    let alarm = 0;
    let offline = 0;
    let remoteReady = 0;
    let totalVol = 0;
    let totalBatch = 0;
    for (const p of unifiedPlants) {
      if (p.visualStatus === 'PRODUKSI') produksi += 1;
      else if (p.visualStatus === 'ALARM') alarm += 1;
      else if (p.visualStatus === 'OFFLINE') offline += 1;
      else standby += 1;
      if (p.remoteControlEnabled && p.visualStatus !== 'OFFLINE') remoteReady += 1;
      totalVol += p.todayVolumeM3;
      totalBatch += p.todayBatchCount;
    }
    return {
      totalBranches: branchList.length,
      totalUnits: unifiedPlants.length,
      produksi,
      standby,
      alarm,
      offline,
      remoteReady,
      totalVol: Math.round(totalVol * 10) / 10,
      totalBatch,
    };
  }, [unifiedPlants, branchList.length]);

  const focusedPlant = useMemo(
    () => (focusedDocId ? unifiedPlants.find((p) => p.docId === focusedDocId) || null : null),
    [focusedDocId, unifiedPlants]
  );

  // Execute or Send Remote Command (Supports BOTH Real Cloud Firestore AND Interactive Simulation Mode)
  const handleSendCommand = useCallback(
    async (
      plant: CommandCenterPlantView,
      type: RemoteCommandType,
      payload: Record<string, any> = {}
    ): Promise<{ ok: boolean; error?: string }> => {
      if (simulationMode) {
        const now = Date.now();
        const cmdId = generateRemoteCommandId(plant.docId);
        let resultMsg = `Simulasi ${type} berhasil dijalankan pada ${plant.bpCodeFull}.`;
        let status: CloudRemoteCommandDoc['status'] = 'ACK_OK';

        setSimDocs((prev) =>
          prev.map((doc) => {
            if (doc.docId !== plant.docId) return doc;
            const live = parseLiveMirrorSafe(doc.liveMirrorJson);
            if (!live || !live.remote) return doc;
            const nextLive = { ...live, updatedAt: now, remote: { ...live.remote } };

            if (type === 'CLAIM_CONTROL') {
              nextLive.remote.activeLock = {
                operatorName,
                stationId,
                claimedAtMs: now,
                expiresAtMs: now + REMOTE_CONTROL_LOCK_TTL_MS,
              };
              resultMsg = `Kendali eksklusif ${plant.bpCodeFull} dipegang oleh ${operatorName}.`;
            } else if (type === 'RELEASE_CONTROL') {
              nextLive.remote.activeLock = null;
              resultMsg = `Kendali ${plant.bpCodeFull} dilepas.`;
            } else if (type === 'START_BATCH') {
              nextLive.isRunning = true;
              nextLive.isPaused = false;
              nextLive.productionState = 'WEIGHING';
              nextLive.recipeName = String(payload.recipeId || 'K250');
              nextLive.volume = Number(payload.volume) || 3.5;
              nextLive.currentCycle = 1;
              nextLive.totalCycles = Number(payload.mixingCycles) || 1;
              nextLive.slump = String(payload.slump || '12±2');
              nextLive.activeSiloSemen = String(payload.siloSemen || 'Silo 1');
              nextLive.pelanggan = String(payload.pelanggan || '');
              nextLive.lokasi = String(payload.lokasi || '');
              nextLive.noKendaraan = String(payload.noKendaraan || '');
              nextLive.sopir = String(payload.sopir || '');
              nextLive.scales = {
                pasir: { actual: 320, target: Math.round(nextLive.volume * 700) },
                batu: { actual: 410, target: Math.round(nextLive.volume * 950) },
                semen: { actual: 180, target: Math.round(nextLive.volume * 350) },
                air: { actual: 90, target: Math.round(nextLive.volume * 165) },
              };
              nextLive.devices = { ...nextLive.devices, mixer: true, convBottom: true, convUpper: true, screwSemen: true, valveWater: true };
              resultMsg = `Start Mixing AUTO ${nextLive.recipeName} (${nextLive.volume} m³) dimulai.`;
            } else if (type === 'PAUSE_BATCH') {
              nextLive.isPaused = true;
              nextLive.productionState = 'PAUSED';
              resultMsg = 'Produksi di-PAUSE dari Command Center.';
            } else if (type === 'RESUME_BATCH') {
              nextLive.isPaused = false;
              nextLive.productionState = 'MIXING';
              resultMsg = 'Produksi dilanjutkan (RESUME).';
            } else if (type === 'STOP_BATCH' || type === 'EMERGENCY_STOP') {
              nextLive.isRunning = false;
              nextLive.isPaused = false;
              nextLive.productionState = type === 'EMERGENCY_STOP' ? 'E-STOP' : 'STANDBY';
              nextLive.mixingCountdown = 0;
              nextLive.devices = {
                ...nextLive.devices,
                mixer: false,
                convBottom: false,
                convUpper: false,
                screwSemen: false,
                valveWater: false,
              };
              if (type === 'EMERGENCY_STOP') {
                nextLive.remote.alarmMessage = `EMERGENCY STOP DARI KANTOR PUSAT (${operatorName})`;
              }
              resultMsg = type === 'EMERGENCY_STOP' ? 'EMERGENCY STOP dieksekusi seketika!' : 'Siklus dihentikan normal.';
            } else if (type === 'CONFIRM_TRUCK_READY') {
              nextLive.remote.truckReadyConfirmed = Boolean(payload.ready);
              resultMsg = nextLive.remote.truckReadyConfirmed
                ? 'Posisi truk di bawah corong dikonfirmasi SIAP MUAT.'
                : 'Status konfirmasi truk direset.';
            } else if (type === 'MIXER_DOOR_OPEN') {
              nextLive.mixerDoorPercent = 100;
              nextLive.mixerDoorStateText = 'OPEN';
              resultMsg = 'Pintu Mixer dibuka 100%.';
            } else if (type === 'MIXER_DOOR_CLOSE') {
              nextLive.mixerDoorPercent = 0;
              nextLive.mixerDoorStateText = 'CLOSED';
              resultMsg = 'Pintu Mixer ditutup rapat.';
            } else if (type === 'SET_ACTIVE_SILO') {
              nextLive.activeSiloSemen = String(payload.siloSemen || 'Silo 1');
              resultMsg = `Silo aktif diganti ke ${nextLive.activeSiloSemen}.`;
            } else if (type === 'SET_MOISTURE_WATER') {
              const pct = Number(payload.airPercent) || 0;
              nextLive.remote.moisture = { ...nextLive.remote.moisture, enabled: pct !== 0, air: pct };
              resultMsg = `Koreksi air diatur ke ${pct > 0 ? '+' : ''}${pct}%.`;
            } else if (type === 'SOUND_HORN') {
              resultMsg = 'Klakson peringatan lapangan dibunyikan.';
            }

            return {
              ...doc,
              status: nextLive.isRunning && !nextLive.isPaused ? 'ACTIVE' : 'IDLE',
              currentConcreteGrade: nextLive.isRunning ? nextLive.recipeName : '',
              currentMixingVolumeM3: nextLive.isRunning ? nextLive.volume : 0,
              remoteLockOperator: nextLive.remote.activeLock?.operatorName || '',
              lastUpdatedMillis: now,
              liveMirrorJson: JSON.stringify(nextLive),
            };
          })
        );

        const simCmd: CloudRemoteCommandDoc = {
          commandId: cmdId,
          targetDocId: plant.docId,
          targetBranch: plant.branchName,
          targetBpCode: plant.bpCodeFull,
          type,
          payload,
          issuedBy: operatorName,
          stationId,
          createdAtMs: now,
          expiresAtMs: now + 45_000,
          status,
          resultMessage: resultMsg,
          executedAtMs: now,
        };
        setRecentCommands((prev) => [simCmd, ...prev].slice(0, 100));
        return { ok: true };
      }

      // Real Cloud Firestore Command Queue
      const res = await sendCloudRemoteCommand({
        targetDocId: plant.docId,
        targetBranch: plant.branchName,
        targetBpCode: plant.bpCodeFull,
        type,
        payload,
        issuedBy: operatorName,
        stationId,
      });
      if (res.ok && res.command) {
        setRecentCommands((prev) => [res.command!, ...prev].slice(0, 100));
        setTimeout(() => void fetchLiveFromCloud(), 1600);
      }
      return { ok: res.ok, error: res.error };
    },
    [simulationMode, operatorName, stationId, fetchLiveFromCloud]
  );

  const toggleSimulationMode = () => {
    if (!simulationMode) {
      setSimDocs(buildSimulatedMultiBranchLiveDocs(registryUnits));
      setSimulationMode(true);
    } else {
      setSimulationMode(false);
      void fetchLiveFromCloud();
    }
  };

  const toggleFullscreen = () => {
    const api = (window as any).electronAPI;
    if (!isFullscreen) {
      if (api?.enterFullscreen) api.enterFullscreen();
      setIsFullscreen(true);
    } else {
      if (api?.exitFullscreen) api.exitFullscreen();
      setIsFullscreen(false);
    }
  };

  const renderPlantCard = (plant: CommandCenterPlantView) => {
    const live = plant.live;
    const st = plant.visualStatus;
    const camCount = Object.values(plant.cameras).filter((c) => Boolean(c && c.trim())).length;

    const borderCls =
      st === 'ALARM'
        ? 'border-rose-500/80 shadow-[0_0_20px_rgba(244,63,94,0.22)]'
        : st === 'PRODUKSI'
        ? 'border-emerald-500/60 shadow-[0_0_18px_rgba(16,185,129,0.14)]'
        : st === 'PAUSE'
        ? 'border-amber-500/60'
        : st === 'OFFLINE'
        ? 'border-slate-800/80 opacity-75'
        : 'border-slate-700/85';

    return (
      <div
        key={plant.docId}
        onClick={() => setFocusedDocId(plant.docId)}
        className={`bg-[#091022]/95 border rounded-[6px] p-3 flex flex-col gap-2.5 cursor-pointer hover:border-cyan-400/80 transition-all select-none ${borderCls}`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-slate-800/90 pb-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-sans font-black text-white uppercase tracking-wide truncate">
                {plant.branchName}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-cyan-950 border border-cyan-500/45 text-[#00ffd0] text-[9px] font-mono font-black uppercase">
                {plant.bpCodeFull}
              </span>
            </div>
            <div className="text-[8.5px] font-mono text-slate-400 truncate mt-0.5">{plant.bpFullName}</div>
            <div className="flex items-center gap-1.5 flex-wrap mt-1">
              {st !== 'OFFLINE' && (
                <span
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[8px] font-mono font-black uppercase border ${
                    plant.remoteControlEnabled
                      ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-300'
                      : 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                  }`}
                >
                  {plant.remoteControlEnabled ? <Radio size={8} /> : <Lock size={8} />}
                  {plant.remoteControlEnabled ? 'REMOTE READY' : 'LOCAL ONLY'}
                </span>
              )}
              {plant.remoteLockOperator && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-950 border border-indigo-400/45 text-indigo-200 text-[8px] font-mono font-bold uppercase">
                  <ShieldCheck size={8} />
                  {plant.remoteLockOperator}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col items-end gap-1 shrink-0">
            {st === 'ALARM' ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-600/30 border border-rose-400 text-rose-200 text-[8.5px] font-mono font-black uppercase animate-pulse">
                <AlertTriangle size={9} />
                ALARM
              </span>
            ) : st === 'PRODUKSI' ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[8.5px] font-mono font-black uppercase">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                PRODUKSI
              </span>
            ) : st === 'PAUSE' ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[8.5px] font-mono font-black uppercase">
                <PauseCircle size={9} />
                PAUSE
              </span>
            ) : st === 'OFFLINE' ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-400 text-[8.5px] font-mono font-black uppercase">
                <WifiOff size={9} />
                OFFLINE
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-cyan-300 text-[8.5px] font-mono font-black uppercase">
                <CheckCircle2 size={9} />
                STANDBY
              </span>
            )}
            <span className="text-[8px] font-mono text-slate-500 flex items-center gap-1">
              <Clock size={8} />
              {formatRelativeAge(plant.lastUpdatedMillis, nowMs)}
            </span>
          </div>
        </div>

        {/* Alarm mini-banner if any */}
        {plant.alarmMessage && (
          <div className="bg-rose-950/70 border border-rose-500/50 rounded px-2 py-1 text-[8.5px] font-mono font-bold text-rose-200 truncate">
            ⚠ {plant.alarmMessage}
          </div>
        )}

        {/* Active Mix Bar */}
        <div className="bg-[#050811] border border-slate-800/80 rounded px-2.5 py-1.5 flex items-center justify-between gap-2 text-[9px] font-mono">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-amber-300 font-black">
              {live?.recipeName || plant.currentConcreteGrade || '—'}
            </span>
            {live && live.isRunning ? (
              <span className="text-emerald-300 font-bold">
                {live.volume.toFixed(1)} m³ • Skl {live.currentCycle}/{live.totalCycles}
              </span>
            ) : (
              <span className="text-slate-500">{st === 'OFFLINE' ? 'Tidak terhubung' : 'Siap menerima order'}</span>
            )}
          </div>
          {live?.productionState && st !== 'OFFLINE' && (
            <span className="text-[8px] font-black uppercase px-1.5 py-0.5 rounded bg-cyan-950/60 text-cyan-300 border border-cyan-800/50 shrink-0">
              {live.productionState}
            </span>
          )}
        </div>

        {/* 4 Mini Scale Bars when Live */}
        {live && st !== 'OFFLINE' ? (
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { label: 'PASIR', val: live.scales.pasir, bar: 'bg-amber-400', text: 'text-amber-300' },
                { label: 'BATU', val: live.scales.batu, bar: 'bg-sky-400', text: 'text-sky-300' },
                { label: 'SEMEN', val: live.scales.semen, bar: 'bg-emerald-400', text: 'text-emerald-300' },
                { label: 'AIR', val: live.scales.air, bar: 'bg-cyan-400', text: 'text-cyan-300' },
              ] as const
            ).map((sc) => (
              <div key={sc.label} className="bg-[#050914] border border-slate-800/90 rounded px-2 py-1 space-y-1">
                <div className="flex items-center justify-between text-[8px] font-mono">
                  <span className="text-slate-400">{sc.label}</span>
                  <span className={`font-black ${sc.text}`}>
                    {Math.round(sc.val.actual)}
                    <span className="text-slate-600">/{Math.round(sc.val.target)}</span>
                  </span>
                </div>
                <div className="h-1 bg-slate-900 rounded-full overflow-hidden">
                  <div className={`h-full ${sc.bar}`} style={{ width: `${clampPct(sc.val.actual, sc.val.target)}%` }} />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-[#050914] border border-dashed border-slate-800 rounded px-2.5 py-2 text-[8.5px] font-mono text-slate-500 flex items-center justify-between">
            <span>Mixer maks {plant.mixerCapacityM3} m³ • {plant.siloCount} Silo</span>
            <span className="flex items-center gap-1">
              <Camera size={9} />
              {camCount}/4 CCTV
            </span>
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/90 text-[9px] font-mono">
          <div className="flex items-center gap-2">
            <span className="text-[#00ffd0] font-black">{plant.todayVolumeM3.toFixed(1)} m³</span>
            <span className="text-slate-500">({plant.todayBatchCount} Bch)</span>
            {plant.siloTotalKg > 0 && (
              <span className="text-emerald-300/80 flex items-center gap-0.5">
                <Layers size={9} />
                {(plant.siloTotalKg / 1000).toFixed(0)}T
              </span>
            )}
          </div>

          <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/45 text-[#00ffd0] text-[8.5px] font-black uppercase">
            KENDALIKAN →
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="h-screen w-screen bg-[#050914] text-slate-100 flex flex-col overflow-hidden select-none">
      {/* TOP COMMAND BAR */}
      <header className="bg-[#091226] border-b border-cyan-500/30 px-4 py-2.5 flex items-center justify-between gap-3 flex-wrap shrink-0">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-[6px] bg-cyan-950 border border-cyan-400/50 text-[#00ffd0] shadow-[0_0_15px_rgba(0,255,208,0.2)]">
            <Monitor size={20} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-sm font-sans font-black tracking-widest uppercase text-white">
                FRP COMMAND CENTER
              </h1>
              <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/45 text-[#00ffd0] text-[9px] font-mono font-black uppercase">
                PUSAT KENDALI MULTI-CABANG
              </span>
              {simulationMode && (
                <span className="px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/50 text-indigo-200 text-[9px] font-mono font-black uppercase">
                  MODE SIMULASI
                </span>
              )}
            </div>
            <div className="text-[9.5px] font-mono text-slate-400 flex items-center gap-2 flex-wrap mt-0.5">
              <span>PT FARIKA RIAU PERKASA</span>
              <span>•</span>
              <span className="flex items-center gap-1 text-sky-300">
                <User size={10} />
                {operatorName} ({stationId})
              </span>
              <span>•</span>
              <span className="flex items-center gap-1">
                {cloudStatus?.configured ? (
                  <>
                    <Wifi size={10} className="text-emerald-400" />
                    <span className="text-emerald-300">Cloud Terhubung</span>
                  </>
                ) : (
                  <>
                    <WifiOff size={10} className="text-amber-400" />
                    <span className="text-amber-300">Kunci Cloud Belum Terpasang</span>
                  </>
                )}
              </span>
            </div>
          </div>
        </div>

        {/* Navigation & Action Controls */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center rounded bg-[#050811] border border-slate-700 overflow-hidden">
            {(
              [
                { id: 'WALL', label: 'Wall Cabang', icon: LayoutGrid },
                { id: 'DIRECTORY', label: 'Cabang & BP', icon: Building2 },
                { id: 'AUDIT', label: 'Audit Perintah', icon: History },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id && !focusedDocId;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setFocusedDocId(null);
                    setActiveTab(tab.id);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[10px] font-mono font-black uppercase cursor-pointer ${
                    active ? 'bg-cyan-500/25 text-[#00ffd0]' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Icon size={12} />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={toggleSimulationMode}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-[10px] font-mono font-black uppercase border cursor-pointer ${
              simulationMode
                ? 'bg-indigo-500/25 border-indigo-400 text-indigo-200'
                : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
            }`}
            title="Uji coba kontrol jarak jauh multi-cabang tanpa menyentuh plant asli"
          >
            <FlaskConical size={12} />
            {simulationMode ? 'SIMULASI ON' : 'UJI SIMULASI'}
          </button>

          <button
            type="button"
            onClick={() => setShowSettings(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-300 text-[10px] font-mono font-bold uppercase cursor-pointer"
          >
            <Settings size={12} />
            CLOUD &amp; AKUN
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-mono font-bold uppercase cursor-pointer"
            title="Layar Penuh Ruang Kontrol"
          >
            {isFullscreen ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
          </button>
        </div>
      </header>

      {/* GLOBAL KPI STRIP */}
      <div className="bg-[#070e1f] border-b border-slate-800/90 px-4 py-2 flex items-center justify-between gap-3 flex-wrap shrink-0 text-[10px] font-mono">
        <div className="flex items-center gap-3 flex-wrap">
          <span>Cabang: <strong className="text-white">{kpi.totalBranches}</strong></span>
          <span>Unit BP: <strong className="text-white">{kpi.totalUnits}</strong></span>
          <span className="h-3.5 w-px bg-slate-800" />
          <span className="text-emerald-300 font-bold">● Produksi: {kpi.produksi}</span>
          <span className="text-cyan-300 font-bold">● Remote Ready: {kpi.remoteReady}</span>
          <span className="text-amber-300">● Standby: {kpi.standby}</span>
          {kpi.alarm > 0 && <span className="text-rose-400 font-black animate-pulse">▲ Alarm: {kpi.alarm}</span>}
          <span className="text-slate-500">○ Offline: {kpi.offline}</span>
          <span className="h-3.5 w-px bg-slate-800" />
          <span className="text-[#00ffd0] font-black">
            Total Hari Ini: {kpi.totalVol.toLocaleString('id-ID')} m³ ({kpi.totalBatch} Batch)
          </span>
        </div>

        <div className="flex items-center gap-2">
          {!simulationMode && (
            <>
              <button
                type="button"
                onClick={() => void fetchLiveFromCloud()}
                disabled={isFetching}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-cyan-300 text-[9.5px] font-bold uppercase cursor-pointer disabled:opacity-40"
              >
                <RefreshCw size={10} className={isFetching ? 'animate-spin' : ''} />
                {lastFetchedAt ? new Date(lastFetchedAt).toLocaleTimeString('id-ID') : 'TARIK CLOUD'}
              </button>
              <div className="flex items-center rounded bg-slate-950 border border-slate-700 overflow-hidden">
                {([2, 3, 5] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setRefreshSec(s)}
                    className={`px-1.5 py-0.5 text-[9px] font-bold cursor-pointer ${
                      refreshSec === s ? 'bg-cyan-500/25 text-cyan-200' : 'text-slate-500'
                    }`}
                  >
                    {s}d
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setAutoRefresh((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[9.5px] font-black uppercase border cursor-pointer ${
                  autoRefresh
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                    : 'bg-slate-900 border-slate-700 text-slate-400'
                }`}
              >
                <Power size={10} />
                {autoRefresh ? 'LIVE' : 'PAUSE'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* MAIN CONTENT BODY */}
      <main className="flex-1 min-h-0 p-3.5 flex flex-col overflow-hidden">
        {focusedPlant ? (
          <PlantFocusControlView
            plant={focusedPlant}
            nowMs={nowMs}
            operatorName={operatorName}
            stationId={stationId}
            recentCommands={recentCommands.filter((c) => c.targetDocId === focusedPlant.docId)}
            onBack={() => setFocusedDocId(null)}
            onRefresh={() => void fetchLiveFromCloud()}
            onOpenDirectory={() => {
              setFocusedDocId(null);
              setActiveTab('DIRECTORY');
            }}
            onSendCommand={handleSendCommand}
          />
        ) : activeTab === 'DIRECTORY' ? (
          <BranchBpDirectoryPanel
            units={registryUnits}
            cloudConfigured={Boolean(cloudStatus?.configured)}
            onSaveUnits={(next) => {
              const saved = saveCommandCenterRegistry(next);
              setRegistryUnits(saved);
              if (simulationMode) {
                setSimDocs(buildSimulatedMultiBranchLiveDocs(saved));
              }
            }}
            onSyncToCloud={(unitsToSave) => saveCommandCenterRegistryToCloud(unitsToSave)}
            onPullFromCloud={async () => {
              const res = await fetchCommandCenterRegistryFromCloud();
              if (!res.ok) return { ok: false, error: res.error };
              const clean = (res.items || [])
                .map(sanitizeRegisteredBpUnit)
                .filter((u): u is RegisteredBpUnit => u !== null);
              if (clean.length > 0) {
                setRegistryUnits(saveCommandCenterRegistry(clean));
              }
              return { ok: true, count: clean.length };
            }}
          />
        ) : activeTab === 'AUDIT' ? (
          <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
            <div className="bg-[#0b1329] border border-slate-800 rounded-[6px] p-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-sans font-black uppercase text-[#00ffd0]">
                <History size={16} />
                AUDIT TRAIL PERINTAH REMOTE SELURUH CABANG ({recentCommands.length})
              </div>
              <button
                type="button"
                onClick={() => void fetchLiveFromCloud()}
                className="px-3 py-1.5 rounded bg-slate-900 border border-slate-700 text-cyan-300 text-[10px] font-mono font-bold uppercase cursor-pointer"
              >
                REFRESH LOG
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto scrollbar-thin bg-[#080f20] border border-slate-800 rounded-[6px]">
              <table className="w-full text-left border-collapse text-[10px] font-mono">
                <thead className="sticky top-0 bg-[#0d1730] border-b border-slate-800 text-[9px] text-slate-400 uppercase">
                  <tr>
                    <th className="px-3 py-2">Waktu</th>
                    <th className="px-3 py-2">Cabang &amp; Unit BP</th>
                    <th className="px-3 py-2">Perintah</th>
                    <th className="px-3 py-2">Operator Pusat</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Respon HMI Cabang</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {recentCommands.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        Belum ada riwayat perintah remote yang tercatat.
                      </td>
                    </tr>
                  ) : (
                    recentCommands.map((c) => (
                      <tr key={c.commandId} className="hover:bg-slate-900/50">
                        <td className="px-3 py-2 text-slate-400 whitespace-nowrap">
                          {new Date(c.createdAtMs).toLocaleString('id-ID')}
                        </td>
                        <td className="px-3 py-2 font-bold text-white whitespace-nowrap">
                          {c.targetBranch} • <span className="text-[#00ffd0]">{c.targetBpCode}</span>
                        </td>
                        <td className="px-3 py-2 font-black text-amber-300">{c.type}</td>
                        <td className="px-3 py-2 text-sky-300">
                          {c.issuedBy} <span className="text-slate-500">({c.stationId})</span>
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[8.5px] font-black uppercase ${
                              c.status === 'ACK_OK'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : c.status === 'PENDING'
                                ? 'bg-cyan-500/20 text-cyan-300'
                                : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {c.status}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-slate-300">{c.resultMessage || 'Menunggu respon HMI...'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          /* WALL MULTI-CABANG */
          <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
            {/* Filter Toolbar */}
            <div className="bg-[#0b1329]/90 border border-slate-800 rounded-[6px] px-3 py-2 flex items-center justify-between gap-2.5 flex-wrap shrink-0">
              <div className="flex items-center gap-2 flex-wrap">
                <div className="relative">
                  <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari cabang / BP / mutu..."
                    className="bg-[#050811] border border-slate-700 focus:border-cyan-400 rounded pl-7 pr-2.5 py-1 text-[10px] font-mono text-white outline-none w-48"
                  />
                </div>

                <select
                  value={branchFilter}
                  onChange={(e) => setBranchFilter(e.target.value)}
                  className="bg-[#050811] border border-slate-700 rounded px-2.5 py-1 text-[10px] font-mono font-bold text-slate-200 uppercase outline-none cursor-pointer"
                >
                  <option value="ALL">Semua Cabang ({branchList.length})</option>
                  {branchList.map((b) => (
                    <option key={b} value={b}>
                      Cabang {b}
                    </option>
                  ))}
                </select>

                <div className="flex items-center rounded bg-[#050811] border border-slate-700 overflow-hidden">
                  {(
                    [
                      { id: 'ALL', label: 'Semua' },
                      { id: 'ONLINE', label: 'Online' },
                      { id: 'PRODUKSI', label: 'Produksi' },
                      { id: 'REMOTE_READY', label: 'Siap Remote' },
                      { id: 'ALARM', label: 'Alarm' },
                      { id: 'OFFLINE', label: 'Offline' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setStatusFilter(opt.id)}
                      className={`px-2 py-1 text-[9.5px] font-mono font-bold uppercase cursor-pointer ${
                        statusFilter === opt.id
                          ? 'bg-cyan-500/20 text-[#00ffd0]'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setGroupByBranch((v) => !v)}
                className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-[9.5px] font-mono font-bold text-cyan-300 uppercase cursor-pointer"
              >
                {groupByBranch ? 'TAMPILAN: KELOMPOK PER CABANG' : 'TAMPILAN: GRID DATAR'}
              </button>
            </div>

            {cloudError && !simulationMode && (
              <div className="shrink-0 bg-amber-950/40 border border-amber-500/40 rounded px-3.5 py-2 text-[10px] font-mono text-amber-200 flex items-center justify-between gap-2 flex-wrap">
                <span>
                  <Cloud size={12} className="inline mr-1.5 text-amber-400" />
                  <strong>{cloudError}</strong> — Pasang kunci Firebase Service Account di <em>Cloud &amp; Akun</em> atau aktifkan <em>Uji Simulasi</em>.
                </span>
                <button
                  type="button"
                  onClick={() => setShowSettings(true)}
                  className="px-2.5 py-1 rounded bg-amber-400 text-slate-950 font-black text-[9px] uppercase cursor-pointer"
                >
                  PASANG KUNCI CLOUD
                </button>
              </div>
            )}

            {/* Wall Grid */}
            <div className="flex-1 min-h-0 overflow-y-auto scrollbar-thin pr-1 space-y-4 pb-4">
              {filteredPlants.length === 0 ? (
                <div className="h-full flex items-center justify-center text-center p-10">
                  <div className="space-y-2">
                    <Truck size={32} className="mx-auto text-slate-600" />
                    <div className="text-xs font-sans font-black uppercase text-slate-300">
                      Tidak ada unit BP yang sesuai filter
                    </div>
                  </div>
                </div>
              ) : groupByBranch ? (
                groupedByBranch.map(([bName, list]) => {
                  const onlineCnt = list.filter((x) => x.visualStatus !== 'OFFLINE').length;
                  const branchVol = list.reduce((s, x) => s + x.todayVolumeM3, 0);
                  return (
                    <section key={bName} className="space-y-2">
                      <div className="flex items-center justify-between gap-2 px-1 border-b border-slate-800/80 pb-1.5">
                        <div className="flex items-center gap-2">
                          <Building2 size={14} className="text-[#00ffd0]" />
                          <h3 className="text-xs font-sans font-black tracking-widest uppercase text-white">
                            CABANG {bName}
                          </h3>
                          <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-[9px] font-mono text-slate-300">
                            {list.length} Unit BP • {onlineCnt} Online
                          </span>
                        </div>
                        <span className="text-[10px] font-mono font-black text-[#00ffd0]">
                          {branchVol.toFixed(1)} m³ hari ini
                        </span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
                        {list.map(renderPlantCard)}
                      </div>
                    </section>
                  );
                })
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
                  {filteredPlants.map(renderPlantCard)}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {showSettings && (
        <CommandCenterSettingsModal
          cloudStatus={cloudStatus}
          operatorName={operatorName}
          stationId={stationId}
          onSaveOperator={(name, station) => {
            setOperatorName(name);
            setStationId(station);
          }}
          onCloudStatusChanged={(next) => {
            setCloudStatus(next);
            if (next.configured) {
              setSimulationMode(false);
              void fetchLiveFromCloud();
            }
          }}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
};
