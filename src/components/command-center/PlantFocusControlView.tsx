import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Droplets,
  Gauge,
  Layers,
  Lock,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Square,
  Truck,
  Unlock,
  Volume2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type {
  CloudRemoteCommandDoc,
  RemoteCommandType,
} from '../../lib/remoteCommandProtocol';
import {
  CommandCenterPlantView,
  formatRelativeAge,
} from './commandCenterTypes';

interface PlantFocusControlViewProps {
  plant: CommandCenterPlantView;
  nowMs: number;
  operatorName: string;
  stationId: string;
  recentCommands: CloudRemoteCommandDoc[];
  onBack: () => void;
  onRefresh: () => void;
  onOpenDirectory: () => void;
  onSendCommand: (
    plant: CommandCenterPlantView,
    type: RemoteCommandType,
    payload?: Record<string, any>
  ) => Promise<{ ok: boolean; error?: string }>;
}

function clampPct(actual: number, target: number): number {
  if (!Number.isFinite(actual) || actual <= 0) return 0;
  if (!Number.isFinite(target) || target <= 0) return actual > 0 ? 100 : 0;
  return Math.max(0, Math.min(100, Math.round((actual / target) * 100)));
}

export const PlantFocusControlView: React.FC<PlantFocusControlViewProps> = ({
  plant,
  nowMs,
  operatorName,
  stationId,
  recentCommands,
  onBack,
  onRefresh,
  onOpenDirectory,
  onSendCommand,
}) => {
  const live = plant.live;
  const remote = plant.remote;
  const isOffline = plant.visualStatus === 'OFFLINE';
  const isRemoteAllowed = Boolean(plant.remoteControlEnabled);

  const activeLock = remote?.activeLock || null;
  const lockExpired = activeLock ? activeLock.expiresAtMs < nowMs : true;
  const isLockedByMe = Boolean(
    activeLock && !lockExpired && activeLock.stationId === stationId
  );
  const isLockedByOther = Boolean(
    activeLock && !lockExpired && activeLock.stationId !== stationId
  );

  // Form Start Mixing Remote
  const availableRecipes = useMemo(() => {
    if (remote?.availableRecipes && remote.availableRecipes.length > 0) {
      return remote.availableRecipes;
    }
    return [
      { id: 'K175', name: 'K175' },
      { id: 'K225', name: 'K225' },
      { id: 'K250', name: 'K250' },
      { id: 'K300', name: 'K300' },
      { id: 'K350', name: 'K350' },
    ];
  }, [remote?.availableRecipes]);

  const [recipeId, setRecipeId] = useState<string>(live?.recipeName || availableRecipes[0]?.name || 'K250');
  const [volume, setVolume] = useState<number>(live?.volume && live.volume > 0 ? live.volume : 3.5);
  const [mixingCycles, setMixingCycles] = useState<number>(1);
  const [slump, setSlump] = useState<string>(live?.slump || '12±2');
  const [siloChoice, setSiloChoice] = useState<string>(live?.activeSiloSemen || 'Silo 1');
  const [pelanggan, setPelanggan] = useState<string>('');
  const [lokasi, setLokasi] = useState<string>('');
  const [noKendaraan, setNoKendaraan] = useState<string>('');
  const [sopir, setSopir] = useState<string>('');
  const [waterAdjustPct, setWaterAdjustPct] = useState<number>(remote?.moisture?.air ?? 0);

  const [activeCamTab, setActiveCamTab] = useState<'QUAD' | 'corongTruk' | 'binAgregat' | 'konveyor' | 'mixerPanel'>('QUAD');
  const [busyCmd, setBusyCmd] = useState<string | null>(null);
  const [cmdFeedback, setCmdFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (live?.activeSiloSemen) setSiloChoice(live.activeSiloSemen);
  }, [live?.activeSiloSemen]);

  useEffect(() => {
    if (remote?.moisture?.air !== undefined) {
      setWaterAdjustPct(remote.moisture.air);
    }
  }, [remote?.moisture?.air]);

  const canOperate = !isOffline && isRemoteAllowed && isLockedByMe;

  const dispatchCmd = async (type: RemoteCommandType, payload?: Record<string, any>, label?: string) => {
    setBusyCmd(type);
    setCmdFeedback(null);
    const res = await onSendCommand(plant, type, payload);
    setBusyCmd(null);
    if (res.ok) {
      setCmdFeedback({ ok: true, text: `Perintah ${label || type} dikirim ke ${plant.branchName} • ${plant.bpCodeFull}.` });
    } else {
      setCmdFeedback({ ok: false, text: res.error || `Gagal mengirim ${type}.` });
    }
  };

  const handleStartBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canOperate) return;
    if (live?.isRunning) {
      setCmdFeedback({ ok: false, text: 'Mesin sedang berjalan. Hentikan/tunggu siklus selesai terlebih dahulu.' });
      return;
    }
    const maxCap = plant.mixerCapacityM3 || 3.5;
    const autoCycles = Math.max(1, mixingCycles || Math.ceil(volume / maxCap));
    await dispatchCmd(
      'START_BATCH',
      {
        recipeId,
        volume: Math.max(0.5, Number(volume) || 1),
        mixingCycles: autoCycles,
        slump: slump.trim() || '12±2',
        siloSemen: siloChoice,
        pelanggan: pelanggan.trim(),
        lokasi: lokasi.trim(),
        noKendaraan: noKendaraan.trim(),
        sopir: sopir.trim(),
        mode: 'AUTO',
      },
      `START MIXING (${recipeId} • ${volume} m³)`
    );
  };

  const handleEmergencyStop = async () => {
    const confirmed = window.confirm(
      `KONFIRMASI EMERGENCY STOP!\n\nHentikan seketika seluruh mesin & pintu pada:\n${plant.branchName} — ${plant.bpCodeFull} (${plant.bpFullName})?`
    );
    if (!confirmed) return;
    await dispatchCmd('EMERGENCY_STOP', { reason: `E-Stop dari Command Center oleh ${operatorName}` }, 'EMERGENCY STOP');
  };

  const cameraSlots: Array<{ key: keyof CommandCenterPlantView['cameras']; title: string; badge: string }> = [
    { key: 'corongTruk', title: 'CAM 1 — CORONG LOADING TRUK', badge: 'UTAMA / SAFETY' },
    { key: 'binAgregat', title: 'CAM 2 — BIN AGREGAT & LOADER', badge: 'MATERIAL' },
    { key: 'konveyor', title: 'CAM 3 — KONVEYOR & TIMBANGAN', badge: 'PROSES' },
    { key: 'mixerPanel', title: 'CAM 4 — MIXER & PANEL', badge: 'MESIN' },
  ];

  const renderCameraFeed = (slot: typeof cameraSlots[number], large = false) => {
    const url = (plant.cameras[slot.key] || '').trim();
    const isImageStream = /\.(jpg|jpeg|png|webp|mjpg|mjpeg)(\?|$)/i.test(url) || /mjpeg|snapshot|video\.cgi/i.test(url);
    return (
      <div
        key={slot.key}
        className={`relative bg-[#04070f] border border-slate-800 rounded-[5px] overflow-hidden flex flex-col ${
          large ? 'h-[320px]' : 'h-[156px]'
        }`}
      >
        <div className="px-2.5 py-1 bg-slate-950/90 border-b border-slate-800/90 flex items-center justify-between text-[8.5px] font-mono">
          <span className="text-slate-200 font-bold truncate">{slot.title}</span>
          <span className="text-[8px] px-1.5 py-0.5 rounded bg-cyan-950/80 text-cyan-300 border border-cyan-500/30 font-bold shrink-0">
            {slot.badge}
          </span>
        </div>
        <div className="flex-1 min-h-0 flex items-center justify-center relative">
          {url ? (
            isImageStream ? (
              <img
                src={url}
                alt={slot.title}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <iframe
                src={url}
                title={slot.title}
                className="w-full h-full border-0"
                allow="autoplay; fullscreen"
              />
            )
          ) : (
            <div className="text-center px-3 space-y-1.5">
              <Camera size={22} className="mx-auto text-slate-700" />
              <div className="text-[9px] font-mono text-slate-500 uppercase">
                URL CCTV belum diisi
              </div>
              <button
                type="button"
                onClick={onOpenDirectory}
                className="text-[8.5px] font-mono text-cyan-400 hover:underline uppercase cursor-pointer"
              >
                Atur di Direktori BP →
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  const siloCount = Math.max(1, Math.min(8, live?.jumlahSilo || plant.siloCount || 4));
  const truckConfirmed = Boolean(remote?.truckReadyConfirmed);
  const requireTruckForDoor = remote?.requireTruckConfirmForDoor !== false;
  const canOpenMixerDoor =
    canOperate &&
    remote?.allowedActions?.allowMixerDoor !== false &&
    (!requireTruckForDoor || truckConfirmed);

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
      {/* Top Focus Header */}
      <div className="bg-[#0b1329]/95 border border-cyan-500/35 rounded-[6px] px-4 py-3 flex items-center justify-between gap-3 flex-wrap shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-300 text-[10px] font-mono font-black uppercase cursor-pointer shrink-0"
          >
            <ArrowLeft size={13} />
            KEMBALI KE WALL
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-sans font-black text-white uppercase tracking-wide">
                {plant.branchName}
              </span>
              <span className="px-2 py-0.5 rounded bg-cyan-950 border border-cyan-400/50 text-[#00ffd0] text-[10px] font-mono font-black uppercase">
                {plant.bpCodeFull}
              </span>
              <span className="text-[10px] font-mono text-slate-400 hidden sm:inline">
                ({plant.bpFullName})
              </span>
              {plant.isSimulated && (
                <span className="px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/50 text-indigo-200 text-[9px] font-mono font-black uppercase">
                  SIMULASI UJI COBA
                </span>
              )}
            </div>
            <div className="flex items-center gap-3 text-[9.5px] font-mono text-slate-400 mt-0.5 flex-wrap">
              <span className="flex items-center gap-1">
                {isOffline ? <WifiOff size={11} className="text-rose-400" /> : <Wifi size={11} className="text-emerald-400" />}
                {formatRelativeAge(plant.lastUpdatedMillis, nowMs)}
              </span>
              <span>•</span>
              <span>Mode Plant: <strong className="text-cyan-300">{live?.operationMode || '—'}</strong> / <strong className="text-amber-300">{live?.batchingMode || 'AUTO'}</strong></span>
              <span>•</span>
              <span>Produksi Hari Ini: <strong className="text-[#00ffd0]">{plant.todayVolumeM3.toFixed(1)} m³</strong> ({plant.todayBatchCount} Batch)</span>
            </div>
          </div>
        </div>

        {/* Right Lock & E-Stop Strip */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-mono font-bold uppercase cursor-pointer"
          >
            <RefreshCw size={12} />
            SYNC
          </button>

          {!isOffline && isRemoteAllowed && (
            <button
              type="button"
              disabled={busyCmd === 'EMERGENCY_STOP'}
              onClick={() => void handleEmergencyStop()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-rose-600 hover:bg-rose-500 border border-rose-300 text-white text-[10.5px] font-mono font-black uppercase shadow-[0_0_16px_rgba(225,29,72,0.5)] cursor-pointer disabled:opacity-50"
            >
              <AlertOctagon size={14} />
              EMERGENCY STOP
            </button>
          )}
        </div>
      </div>

      {/* Alarm / Safety Strip */}
      {plant.alarmMessage && (
        <div className="shrink-0 bg-rose-950/75 border border-rose-500/70 rounded-[5px] px-4 py-2 flex items-center gap-2.5 text-[11px] font-mono font-black text-rose-200 uppercase animate-pulse">
          <ShieldAlert size={16} className="text-rose-400 shrink-0" />
          <span>ALARM CABANG: {plant.alarmMessage}</span>
        </div>
      )}

      {cmdFeedback && (
        <div
          className={`shrink-0 rounded-[5px] px-3.5 py-2 border text-[10px] font-mono flex items-center justify-between gap-2 ${
            cmdFeedback.ok
              ? 'bg-emerald-950/60 border-emerald-500/45 text-emerald-200'
              : 'bg-rose-950/60 border-rose-500/45 text-rose-200'
          }`}
        >
          <span>{cmdFeedback.text}</span>
          <button type="button" onClick={() => setCmdFeedback(null)} className="text-slate-400 hover:text-white cursor-pointer text-xs">
            ✕
          </button>
        </div>
      )}

      {/* Main 2-Column Split: Left Telemetry + CCTV | Right Control Console */}
      <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-3 overflow-hidden">
        {/* LEFT 7 COLS: TELEMETRY + CCTV */}
        <div className="xl:col-span-7 min-h-0 flex flex-col gap-3 overflow-y-auto scrollbar-thin pr-1">
          {/* 4 Large Digital Scale Indicators */}
          <div className="bg-[#091022] border border-slate-800 rounded-[6px] p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-[10.5px] font-sans font-black text-cyan-300 uppercase tracking-wider">
                <Gauge size={14} />
                TELEMETRI TIMBANGAN &amp; PROSES MIXING LIVE
              </div>
              <div className="flex items-center gap-2 text-[10px] font-mono">
                <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-amber-300 font-black">
                  {live?.recipeName || 'IDLE'}
                </span>
                <span className="px-2 py-0.5 rounded bg-cyan-950 border border-cyan-500/40 text-cyan-200 font-bold">
                  {live?.productionState || 'STANDBY'}
                </span>
                {live && live.totalCycles > 0 && (
                  <span className="text-emerald-300 font-black">
                    Siklus {live.currentCycle}/{live.totalCycles} ({live.volume.toFixed(1)} m³)
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {(
                [
                  { label: 'PASIR', unit: 'kg', val: live?.scales?.pasir, color: 'text-amber-300', bar: 'bg-amber-400' },
                  { label: 'BATU', unit: 'kg', val: live?.scales?.batu, color: 'text-sky-300', bar: 'bg-sky-400' },
                  { label: 'SEMEN', unit: 'kg', val: live?.scales?.semen, color: 'text-emerald-300', bar: 'bg-emerald-400' },
                  { label: 'AIR', unit: 'L', val: live?.scales?.air, color: 'text-cyan-300', bar: 'bg-cyan-400' },
                ] as const
              ).map((sc) => {
                const actual = sc.val?.actual ?? 0;
                const target = sc.val?.target ?? 0;
                const pct = clampPct(actual, target);
                return (
                  <div key={sc.label} className="bg-[#040812] border border-slate-800 rounded p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between text-[9px] font-mono text-slate-400 font-bold">
                      <span>{sc.label}</span>
                      <span>{pct}%</span>
                    </div>
                    <div className={`text-lg font-mono font-black leading-none ${sc.color}`}>
                      {Math.round(actual)} <span className="text-[10px] font-normal text-slate-500">{sc.unit}</span>
                    </div>
                    <div className="text-[9px] font-mono text-slate-500">
                      Target: {Math.round(target)} {sc.unit}
                    </div>
                    <div className="h-1.5 bg-slate-900 rounded-full overflow-hidden">
                      <div className={`h-full ${sc.bar} transition-all duration-300`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Mixer Door + Ampere + PSI + Countdown */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] font-mono">
              <div className="bg-[#040812] border border-slate-800 rounded px-2.5 py-2">
                <div className="text-[8.5px] text-slate-500 uppercase">Pintu Mixer</div>
                <div className="font-black text-cyan-300 mt-0.5">
                  {Math.round(live?.mixerDoorPercent || 0)}% ({live?.mixerDoorStateText || 'CLOSED'})
                </div>
              </div>
              <div className="bg-[#040812] border border-slate-800 rounded px-2.5 py-2">
                <div className="text-[8.5px] text-slate-500 uppercase">Ampere Mixer</div>
                <div className="font-black text-amber-300 mt-0.5">
                  {live?.ampere !== null && live?.ampere !== undefined ? `${live.ampere.toFixed(1)} A` : '—'}
                </div>
              </div>
              <div className="bg-[#040812] border border-slate-800 rounded px-2.5 py-2">
                <div className="text-[8.5px] text-slate-500 uppercase">Tekanan Angin</div>
                <div className={`font-black mt-0.5 ${(live?.airPressure || 0) < 60 ? 'text-rose-400' : 'text-emerald-300'}`}>
                  {(live?.airPressure || 0).toFixed(1)} PSI
                </div>
              </div>
              <div className="bg-[#040812] border border-slate-800 rounded px-2.5 py-2">
                <div className="text-[8.5px] text-slate-500 uppercase">Timer Mixing</div>
                <div className="font-black text-emerald-300 mt-0.5">
                  {live?.mixingCountdown ? `${live.mixingCountdown} dtk` : 'STANDBY'}
                </div>
              </div>
            </div>

            {/* Machine LED Status */}
            {live?.devices && (
              <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                {[
                  { label: 'MIXER', on: live.devices.mixer },
                  { label: 'KNV BWH', on: live.devices.convBottom },
                  { label: 'KNV ATS', on: live.devices.convUpper },
                  { label: 'SCREW', on: live.devices.screwSemen },
                  { label: 'VALVE AIR', on: live.devices.valveWater },
                  { label: 'VIBRATOR', on: live.devices.vibrator },
                  { label: 'KOMPRESOR', on: live.devices.compressor },
                ].map((led) => (
                  <div
                    key={led.label}
                    className={`flex items-center justify-center gap-1 px-1.5 py-1 rounded text-[8.5px] font-mono font-black border ${
                      led.on
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                        : 'bg-slate-950 border-slate-800 text-slate-500'
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${led.on ? 'bg-emerald-400 shadow-[0_0_5px_#34d399]' : 'bg-slate-700'}`} />
                    <span className="truncate">{led.label}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Silo Stock Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
              {Array.from({ length: siloCount }, (_, i) => {
                const siloNum = i + 1;
                const siloLabel = `Silo ${siloNum}`;
                const weightKg = plant.siloDetails.find((s) => s.siloNumber === siloNum)?.stockKg ?? 0;
                const isSelected = (live?.activeSiloSemen || '').toLowerCase() === siloLabel.toLowerCase();
                return (
                  <button
                    key={siloLabel}
                    type="button"
                    disabled={!canOperate || remote?.allowedActions?.allowSiloSwitch === false}
                    onClick={() => void dispatchCmd('SET_ACTIVE_SILO', { siloSemen: siloLabel }, `PILIH ${siloLabel}`)}
                    className={`rounded px-2.5 py-1.5 border text-left transition-all cursor-pointer disabled:cursor-not-allowed ${
                      isSelected
                        ? 'bg-emerald-950/60 border-emerald-400 text-emerald-200'
                        : 'bg-[#050914] border-slate-800 text-slate-300 hover:border-cyan-500/40'
                    }`}
                    title={canOperate ? `Klik untuk pindah ke ${siloLabel}` : 'Ambil kendali untuk ganti silo'}
                  >
                    <div className="flex items-center justify-between text-[9px] font-mono font-black">
                      <span className="flex items-center gap-1">
                        <Layers size={10} />
                        {siloLabel.toUpperCase()}
                      </span>
                      {isSelected && <span className="text-[8px] text-emerald-300">AKTIF</span>}
                    </div>
                    <div className="text-[11px] font-mono font-bold text-white mt-0.5">
                      {(weightKg / 1000).toFixed(1)} Ton
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Multi-Camera CCTV Viewer */}
          <div className="bg-[#091022] border border-slate-800 rounded-[6px] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-[10.5px] font-sans font-black text-emerald-300 uppercase tracking-wider">
                <Camera size={14} />
                PEMANTAUAN CCTV LAPANGAN ({plant.branchName} • {plant.bpLabel})
              </div>
              <div className="flex items-center gap-1 flex-wrap">
                {(
                  [
                    { id: 'QUAD', label: '4 LAYAR' },
                    { id: 'corongTruk', label: 'CORONG' },
                    { id: 'binAgregat', label: 'BIN' },
                    { id: 'konveyor', label: 'KONVEYOR' },
                    { id: 'mixerPanel', label: 'MIXER' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveCamTab(t.id)}
                    className={`px-2 py-1 rounded text-[8.5px] font-mono font-bold uppercase cursor-pointer border ${
                      activeCamTab === t.id
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {activeCamTab === 'QUAD' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {cameraSlots.map((slot) => renderCameraFeed(slot, false))}
              </div>
            ) : (
              <div>
                {renderCameraFeed(
                  cameraSlots.find((s) => s.key === activeCamTab) || cameraSlots[0],
                  true
                )}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT 5 COLS: REMOTE CONTROL CONSOLE */}
        <div className="xl:col-span-5 min-h-0 flex flex-col gap-3 overflow-y-auto scrollbar-thin pr-1">
          {/* Exclusive Control Lock Card */}
          <div
            className={`rounded-[6px] p-3.5 border space-y-2.5 ${
              !isRemoteAllowed
                ? 'bg-amber-950/30 border-amber-500/45'
                : isLockedByMe
                ? 'bg-emerald-950/35 border-emerald-400/60'
                : isLockedByOther
                ? 'bg-rose-950/35 border-rose-500/50'
                : 'bg-[#091022] border-cyan-500/40'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[10.5px] font-sans font-black uppercase">
                {!isRemoteAllowed ? (
                  <>
                    <Lock size={14} className="text-amber-400" />
                    <span className="text-amber-300">SAKLAR PLANT: LOCAL ONLY (TERKUNCI)</span>
                  </>
                ) : isLockedByMe ? (
                  <>
                    <ShieldCheck size={14} className="text-emerald-400" />
                    <span className="text-emerald-300">KENDALI AKTIF DI TANGAN ANDA</span>
                  </>
                ) : isLockedByOther ? (
                  <>
                    <Lock size={14} className="text-rose-400" />
                    <span className="text-rose-300">SEDANG DIKENDALIKAN OPERATOR LAIN</span>
                  </>
                ) : (
                  <>
                    <Radio size={14} className="text-cyan-400 animate-pulse" />
                    <span className="text-cyan-300">PLANT SIAP DIKENDALIKAN JARAK JAUH</span>
                  </>
                )}
              </div>
            </div>

            {!isRemoteAllowed ? (
              <p className="text-[10px] font-mono text-amber-200/90 leading-relaxed">
                Demi keselamatan kerja, sakelar <strong>IZINKAN KENDALI KANTOR PUSAT (REMOTE)</strong> pada PC HMI <strong>{plant.branchName} • {plant.bpCodeFull}</strong> sedang OFF (Mode Lokal). Minta petugas lapangan menyalakan sakelar REMOTE di HMI untuk mengaktifkan kendali dari sini.
              </p>
            ) : isLockedByOther && activeLock ? (
              <p className="text-[10px] font-mono text-rose-200">
                Unit BP ini sedang dipegang oleh <strong>{activeLock.operatorName}</strong> ({activeLock.stationId}). Hanya 1 operator pusat yang boleh mengendalikan 1 plant secara bersamaan.
              </p>
            ) : (
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="text-[10px] font-mono text-slate-300">
                  Operator: <strong className="text-white">{operatorName}</strong> ({stationId})
                </div>
                {isLockedByMe ? (
                  <button
                    type="button"
                    disabled={busyCmd === 'RELEASE_CONTROL'}
                    onClick={() => void dispatchCmd('RELEASE_CONTROL', {}, 'LEPAS KENDALI')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-amber-300 text-[10px] font-mono font-black uppercase cursor-pointer"
                  >
                    <Unlock size={12} />
                    LEPAS KENDALI
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isOffline || busyCmd === 'CLAIM_CONTROL'}
                    onClick={() => void dispatchCmd('CLAIM_CONTROL', { operatorName, stationId }, 'AMBIL KENDALI')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-[#00ffd0] hover:bg-cyan-300 text-slate-950 text-[10px] font-mono font-black uppercase cursor-pointer disabled:opacity-40"
                  >
                    <ShieldCheck size={13} />
                    AMBIL KENDALI BP INI
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Cycle Controls + Safety Interlock Truk & Pintu Mixer */}
          <div className="bg-[#091022] border border-slate-800 rounded-[6px] p-3.5 space-y-3">
            <div className="text-[10px] font-sans font-black text-cyan-300 uppercase tracking-wider">
              KONTROL SIKLUS &amp; INTERLOCK KESELAMATAN CORONG
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={!canOperate || !live?.isRunning || Boolean(live?.isPaused)}
                onClick={() => void dispatchCmd('PAUSE_BATCH', {}, 'PAUSE MIXING')}
                className="flex items-center justify-center gap-1.5 py-2 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 text-[10px] font-mono font-black uppercase cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <Pause size={13} />
                PAUSE
              </button>
              <button
                type="button"
                disabled={!canOperate || !live?.isRunning || !live?.isPaused}
                onClick={() => void dispatchCmd('RESUME_BATCH', {}, 'LANJUT MIXING')}
                className="flex items-center justify-center gap-1.5 py-2 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-200 text-[10px] font-mono font-black uppercase cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <Play size={13} />
                RESUME
              </button>
              <button
                type="button"
                disabled={!canOperate || !live?.isRunning}
                onClick={() => void dispatchCmd('STOP_BATCH', {}, 'STOP NORMAL')}
                className="flex items-center justify-center gap-1.5 py-2 rounded bg-slate-800 hover:bg-rose-950 border border-slate-600 hover:border-rose-500/60 text-rose-300 text-[10px] font-mono font-black uppercase cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <Square size={12} />
                STOP
              </button>
            </div>

            {/* Truck Ready Safety Interlock */}
            <div className="bg-[#050914] border border-slate-800 rounded p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[9.5px] font-mono font-bold text-slate-200 uppercase">
                  <Truck size={13} className={truckConfirmed ? 'text-emerald-400' : 'text-amber-400'} />
                  Interlock Posisi Truk di Bawah Corong
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[8.5px] font-mono font-black uppercase border ${
                    truckConfirmed
                      ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                      : 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                  }`}
                >
                  {truckConfirmed ? 'TRUK SIAP MUAT' : 'BELUM DIKONFIRMASI'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!canOperate}
                  onClick={() =>
                    void dispatchCmd(
                      'CONFIRM_TRUCK_READY',
                      { ready: !truckConfirmed },
                      truckConfirmed ? 'BATALKAN KONFIRMASI TRUK' : 'KONFIRMASI TRUK SIAP (CCTV)'
                    )
                  }
                  className={`flex-1 py-1.5 rounded text-[9.5px] font-mono font-black uppercase border cursor-pointer disabled:opacity-40 ${
                    truckConfirmed
                      ? 'bg-slate-800 border-slate-600 text-slate-300'
                      : 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/50 text-emerald-200'
                  }`}
                >
                  <CheckCircle2 size={11} className="inline mr-1" />
                  {truckConfirmed ? 'RESET STATUS TRUK' : 'KONFIRMASI TRUK PAS DI CORONG'}
                </button>
                <button
                  type="button"
                  disabled={!canOperate}
                  onClick={() => void dispatchCmd('SOUND_HORN', { durationMs: 700 }, 'BUNYIKAN KLAKSON')}
                  className="px-2.5 py-1.5 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-300 text-[9.5px] font-mono font-black uppercase cursor-pointer disabled:opacity-40 inline-flex items-center gap-1"
                  title="Bunyikan klakson lapangan"
                >
                  <Volume2 size={12} />
                  KLAKSON
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  disabled={!canOpenMixerDoor}
                  onClick={() => void dispatchCmd('MIXER_DOOR_OPEN', { pressed: true }, 'BUKA PINTU MIXER')}
                  className="py-1.5 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-[#00ffd0] text-[9.5px] font-mono font-black uppercase cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  BUKA PINTU MIXER
                </button>
                <button
                  type="button"
                  disabled={!canOperate || remote?.allowedActions?.allowMixerDoor === false}
                  onClick={() => void dispatchCmd('MIXER_DOOR_CLOSE', { pressed: true }, 'TUTUP PINTU MIXER')}
                  className="py-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-[9.5px] font-mono font-black uppercase cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  TUTUP PINTU MIXER
                </button>
              </div>
            </div>

            {/* Water / Moisture Quick Correction */}
            <div className="bg-[#050914] border border-slate-800 rounded p-2.5 space-y-2">
              <div className="flex items-center justify-between text-[9.5px] font-mono">
                <span className="text-cyan-300 font-bold uppercase flex items-center gap-1">
                  <Droplets size={12} />
                  Koreksi Air / Moisture Lapangan
                </span>
                <span className="font-black text-white">
                  {waterAdjustPct > 0 ? `+${waterAdjustPct}%` : `${waterAdjustPct}%`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={-15}
                  max={15}
                  step={1}
                  disabled={!canOperate || remote?.allowedActions?.allowMoisture === false}
                  value={waterAdjustPct}
                  onChange={(e) => setWaterAdjustPct(Number(e.target.value))}
                  className="flex-1 accent-cyan-400"
                />
                <button
                  type="button"
                  disabled={!canOperate || remote?.allowedActions?.allowMoisture === false}
                  onClick={() =>
                    void dispatchCmd(
                      'SET_MOISTURE_WATER',
                      { airPercent: waterAdjustPct },
                      `KOREKSI AIR ${waterAdjustPct > 0 ? '+' : ''}${waterAdjustPct}%`
                    )
                  }
                  className="px-2.5 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-[#00ffd0] text-[9px] font-mono font-black uppercase cursor-pointer disabled:opacity-35"
                >
                  TERAPKAN
                </button>
              </div>
            </div>
          </div>

          {/* Start Batch Remote Form */}
          <form
            onSubmit={handleStartBatch}
            className="bg-[#091022] border border-slate-800 rounded-[6px] p-3.5 space-y-2.5"
          >
            <div className="text-[10px] font-sans font-black text-emerald-300 uppercase tracking-wider flex items-center gap-1.5">
              <Send size={13} />
              KIRIM PERINTAH START MIXING OTOMATIS (AUTO)
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[8.5px] font-mono text-slate-400 uppercase block mb-0.5">Mutu JMF Cabang</label>
                <select
                  value={recipeId}
                  onChange={(e) => setRecipeId(e.target.value)}
                  className="w-full bg-[#050811] border border-slate-700 rounded px-2 py-1.5 text-[11px] font-mono font-black text-amber-300 outline-none"
                >
                  {availableRecipes.map((r) => (
                    <option key={r.id} value={r.name}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[8.5px] font-mono text-slate-400 uppercase block mb-0.5">Volume (m³)</label>
                <input
                  type="number"
                  step="0.5"
                  min={0.5}
                  max={10}
                  value={volume}
                  onChange={(e) => {
                    const v = Number(e.target.value) || 1;
                    setVolume(v);
                    setMixingCycles(Math.max(1, Math.ceil(v / (plant.mixerCapacityM3 || 3.5))));
                  }}
                  className="w-full bg-[#050811] border border-slate-700 rounded px-2 py-1.5 text-[11px] font-mono font-black text-white outline-none"
                />
              </div>
              <div>
                <label className="text-[8.5px] font-mono text-slate-400 uppercase block mb-0.5">Siklus Mix</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={mixingCycles}
                  onChange={(e) => setMixingCycles(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full bg-[#050811] border border-slate-700 rounded px-2 py-1.5 text-[11px] font-mono font-bold text-cyan-300 outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[8.5px] font-mono text-slate-400 uppercase block mb-0.5">Slump</label>
                <input
                  type="text"
                  value={slump}
                  onChange={(e) => setSlump(e.target.value)}
                  className="w-full bg-[#050811] border border-slate-700 rounded px-2 py-1.5 text-[10.5px] font-mono text-slate-200 outline-none"
                />
              </div>
              <div>
                <label className="text-[8.5px] font-mono text-slate-400 uppercase block mb-0.5">Silo Semen</label>
                <select
                  value={siloChoice}
                  onChange={(e) => setSiloChoice(e.target.value)}
                  className="w-full bg-[#050811] border border-slate-700 rounded px-2 py-1.5 text-[10.5px] font-mono text-emerald-300 outline-none"
                >
                  {Array.from({ length: siloCount }, (_, i) => `Silo ${i + 1}`).map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="Nama Pelanggan / Kontraktor"
                value={pelanggan}
                onChange={(e) => setPelanggan(e.target.value)}
                className="bg-[#050811] border border-slate-700 rounded px-2.5 py-1.5 text-[10.5px] font-mono text-slate-200 outline-none"
              />
              <input
                type="text"
                placeholder="Lokasi Proyek"
                value={lokasi}
                onChange={(e) => setLokasi(e.target.value)}
                className="bg-[#050811] border border-slate-700 rounded px-2.5 py-1.5 text-[10.5px] font-mono text-slate-200 outline-none"
              />
              <input
                type="text"
                placeholder="No. Polisi Truk Mixer"
                value={noKendaraan}
                onChange={(e) => setNoKendaraan(e.target.value)}
                className="bg-[#050811] border border-slate-700 rounded px-2.5 py-1.5 text-[10.5px] font-mono text-slate-200 uppercase outline-none"
              />
              <input
                type="text"
                placeholder="Nama Sopir"
                value={sopir}
                onChange={(e) => setSopir(e.target.value)}
                className="bg-[#050811] border border-slate-700 rounded px-2.5 py-1.5 text-[10.5px] font-mono text-slate-200 uppercase outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={!canOperate || Boolean(live?.isRunning) || remote?.allowedActions?.allowStartStop === false}
              className="w-full py-2.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-mono font-black uppercase tracking-wider cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed shadow-[0_0_16px_rgba(16,185,129,0.3)]"
            >
              ▶ MULAI MIXING REMOTE ({plant.bpCodeFull})
            </button>
          </form>

          {/* Recent Command ACK Feed for this BP */}
          <div className="bg-[#091022] border border-slate-800 rounded-[6px] p-3 space-y-2">
            <div className="text-[9.5px] font-mono font-black text-slate-400 uppercase">
              LOG PERINTAH TERAKHIR UNIT {plant.bpCodeFull}
            </div>
            {recentCommands.length === 0 ? (
              <div className="text-[9.5px] font-mono text-slate-500 py-2">
                Belum ada perintah remote pada sesi ini.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto scrollbar-thin">
                {recentCommands.slice(0, 12).map((c) => (
                  <div
                    key={c.commandId}
                    className="bg-[#050914] border border-slate-800/90 rounded px-2.5 py-1.5 text-[9.5px] font-mono flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-200 truncate">
                        {c.type} <span className="text-slate-500 font-normal">oleh {c.issuedBy}</span>
                      </div>
                      {c.resultMessage && (
                        <div className="text-[8.5px] text-slate-400 truncate mt-0.5">{c.resultMessage}</div>
                      )}
                    </div>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase shrink-0 ${
                        c.status === 'ACK_OK'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : c.status === 'PENDING'
                          ? 'bg-cyan-500/20 text-cyan-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {c.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
