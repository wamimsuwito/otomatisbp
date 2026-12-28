import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Captions,
  CreditCard,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Square,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  WORLD_H,
  WORLD_W,
  YardSimulationState,
  applyHmiLivePayloadToYard,
  createInitialYardState,
  resetYardForLiveMode,
  stepYardSimulation,
  triggerManualRfidTap,
} from './yardSimulationEngine';
import {
  PresentationPlantSlot,
  connectLocalHubForPresentation,
  getPreferredHmiHubHost,
  loadCachedPresentationLiveSnapshots,
  savePreferredHmiHubHost,
  sendRfidConfirmFromPresentation,
  shouldAutoConnectLocalHub,
  subscribeHmiLiveForPresentation,
} from '../../lib/presentationLiveBridge';
import { renderYardScene } from './yardCanvasRenderer';
import {
  announceDriverCallout,
  buildDriverCalloutText,
  stopDriverCallout,
} from './driverCalloutVoice';

function formatRecTime(seconds: number): string {
  const m = String(Math.floor(seconds / 60)).padStart(2, '0');
  const s = String(seconds % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export const PresentationYardApp: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<YardSimulationState>(createInitialYardState());
  const isPlayingRef = useRef<boolean>(true);
  const showCaptionsRef = useRef<boolean>(true);
  const focusRfidRef = useRef<boolean>(false);

  const cameraRef = useRef<{ zoom: number; cx: number; cy: number }>({
    zoom: 1,
    cx: WORLD_W / 2,
    cy: WORLD_H / 2,
  });

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<BlobPart[]>([]);
  const recTimerRef = useRef<number | null>(null);

  const [isPlaying, setIsPlaying] = useState(true);
  const [speed, setSpeed] = useState<1 | 2 | 3>(1);
  const [showCaptions, setShowCaptions] = useState(true);
  const [focusRfid, setFocusRfid] = useState(false);
  const [isLiveHmiMode, setIsLiveHmiMode] = useState<boolean>(() => shouldAutoConnectLocalHub());
  const [liveConnectedCount, setLiveConnectedCount] = useState(0);
  const [hmiHost, setHmiHost] = useState<string>(() => getPreferredHmiHubHost());
  const [hmiHostDraft, setHmiHostDraft] = useState<string>(() => getPreferredHmiHubHost());
  const [wsStatus, setWsStatus] = useState<'idle' | 'connecting' | 'connected' | 'disconnected'>('idle');
  const [isRecording, setIsRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [recNotice, setRecNotice] = useState<string | null>(null);
  const [waitingRfidList, setWaitingRfidList] = useState<
    Array<{ id: PresentationPlantSlot; plate: string; driver: string; urgent: boolean }>
  >([]);
  const waitingRfidKeyRef = useRef<string>('');
  const [paVoiceEnabled, setPaVoiceEnabled] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const lastAnnouncedByPlantRef = useRef<Record<string, number>>({});
  const wasUrgentByPlantRef = useRef<Record<string, boolean>>({});

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    simRef.current.speedMultiplier = speed;
  }, [speed]);

  useEffect(() => {
    showCaptionsRef.current = showCaptions;
  }, [showCaptions]);

  useEffect(() => {
    focusRfidRef.current = focusRfid;
  }, [focusRfid]);

  useEffect(() => {
    document.title = 'Simulasi Presentasi — 3 Batching Plant Otomatis & RFID';
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);

    const api = (
      window as unknown as {
        electronAPI?: {
          isFullscreen?: () => Promise<boolean>;
          onFullscreenChanged?: (cb: (fs: boolean) => void) => () => void;
        };
      }
    ).electronAPI;

    let unsubElectronFs: (() => void) | undefined;
    if (api?.isFullscreen) {
      void api.isFullscreen().then((fs) => setIsFullscreen(Boolean(fs))).catch(() => {});
    }
    if (api?.onFullscreenChanged) {
      unsubElectronFs = api.onFullscreenChanged((fs) => setIsFullscreen(Boolean(fs)));
    }

    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      if (unsubElectronFs) unsubElectronFs();
    };
  }, []);

  const handleToggleFullscreen = () => {
    const api = (
      window as unknown as {
        electronAPI?: {
          toggleFullscreen?: () => void;
        };
      }
    ).electronAPI;

    if (api && typeof api.toggleFullscreen === 'function') {
      api.toggleFullscreen();
      return;
    }

    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  };

  // Panggilan suara PA otomatis saat mixing selesai & belum ada konfirmasi RFID
  useEffect(() => {
    const urgentItems = waitingRfidList.filter((w) => w.urgent);
    const activeUrgentIds = new Set(urgentItems.map((w) => w.id));

    for (const key of Object.keys(wasUrgentByPlantRef.current)) {
      if (!activeUrgentIds.has(key as PresentationPlantSlot)) {
        wasUrgentByPlantRef.current[key] = false;
      }
    }

    if (urgentItems.length === 0) {
      stopDriverCallout();
      return;
    }

    if (!paVoiceEnabled) {
      stopDriverCallout();
      return;
    }

    const newlyUrgent = urgentItems.find((w) => !wasUrgentByPlantRef.current[w.id]);
    if (newlyUrgent) {
      wasUrgentByPlantRef.current[newlyUrgent.id] = true;
      lastAnnouncedByPlantRef.current[newlyUrgent.id] = Date.now();
      announceDriverCallout(newlyUrgent.id);
    }

    const repeatTimer = window.setInterval(() => {
      if (!paVoiceEnabled) return;
      const now = Date.now();
      const target = urgentItems.find(
        (w) => now - (lastAnnouncedByPlantRef.current[w.id] || 0) >= 18_000
      );
      if (target) {
        lastAnnouncedByPlantRef.current[target.id] = now;
        announceDriverCallout(target.id);
      }
    }, 2500);

    return () => {
      window.clearInterval(repeatTimer);
    };
  }, [waitingRfidList, paVoiceEnabled]);

  useEffect(() => {
    return () => {
      stopDriverCallout();
    };
  }, []);

  // Langganan sinyal real-time dari jendela HMI utama (BroadcastChannel + localStorage)
  useEffect(() => {
    const cached = loadCachedPresentationLiveSnapshots();
    Object.values(cached).forEach((snap) => {
      if (snap && Date.now() - snap.updatedAt < 60_000) {
        applyHmiLivePayloadToYard(simRef.current, snap);
      }
    });
    setLiveConnectedCount(
      Object.values(simRef.current.liveLastSeenMs).filter(
        (ts) => typeof ts === 'number' && Date.now() - ts < 120_000
      ).length
    );

    const unsub = subscribeHmiLiveForPresentation((payload) => {
      applyHmiLivePayloadToYard(simRef.current, payload);
      setLiveConnectedCount(
        Object.values(simRef.current.liveLastSeenMs).filter(
          (ts) => typeof ts === 'number' && Date.now() - ts < 120_000
        ).length
      );
    });
    return unsub;
  }, []);

  // Koneksi langsung ke WebSocket Hub aplikasi HMI .exe (Port 3001) saat mode Live HMI aktif
  useEffect(() => {
    if (!isLiveHmiMode) {
      setWsStatus('idle');
      return;
    }
    const liveState = resetYardForLiveMode(simRef.current);
    simRef.current = liveState;
    const cached = loadCachedPresentationLiveSnapshots();
    Object.values(cached).forEach((snap) => {
      if (snap) applyHmiLivePayloadToYard(simRef.current, snap);
    });
    setLiveConnectedCount(
      Object.values(simRef.current.liveLastSeenMs).filter(
        (ts) => typeof ts === 'number' && Date.now() - ts < 120_000
      ).length
    );

    const disconnect = connectLocalHubForPresentation(hmiHost, {
      onUpdate: (payload) => {
        applyHmiLivePayloadToYard(simRef.current, payload);
        setLiveConnectedCount(
          Object.values(simRef.current.liveLastSeenMs).filter(
            (ts) => typeof ts === 'number' && Date.now() - ts < 120_000
          ).length
        );
      },
      onStatusChange: (status) => {
        setWsStatus(status);
      },
    });
    return disconnect;
  }, [isLiveHmiMode, hmiHost]);

  const handleToggleLiveHmi = () => {
    const nextLive = !isLiveHmiMode;
    setIsLiveHmiMode(nextLive);
    if (nextLive) {
      setIsPlaying(true);
      setRecNotice(`Live HMI aktif — menghubungkan ke HMI .exe (${hmiHost}:3001) / tab HMI...`);
      window.setTimeout(() => setRecNotice(null), 4500);
    } else {
      const demo = createInitialYardState();
      demo.speedMultiplier = speed;
      simRef.current = demo;
      setIsPlaying(true);
      setRecNotice('Kembali ke Mode Demo Otomatis.');
      window.setTimeout(() => setRecNotice(null), 3000);
    }
  };

  const handleSaveHmiHost = () => {
    const saved = savePreferredHmiHubHost(hmiHostDraft);
    setHmiHostDraft(saved);
    setHmiHost(saved);
    setRecNotice(`Menghubungkan ke PC HMI ${saved}:3001...`);
    window.setTimeout(() => setRecNotice(null), 3500);
  };

  // Main 60 FPS animation loop (logical 1920x1080 canvas)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTs = performance.now();

    const frame = (ts: number) => {
      const rawDt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
      lastTs = ts;

      const sim = simRef.current;
      if (isPlayingRef.current) {
        stepYardSimulation(sim, rawDt);
      }

      // Smooth camera zoom (full yard vs Fokus RFID)
      let targetZoom = 1;
      let targetCx = WORLD_W / 2;
      let targetCy = WORLD_H / 2;

      if (focusRfidRef.current) {
        const focusPlant =
          sim.plants.find((p) => p.phase === 'WAITING_RFID') ||
          sim.plants.find((p) => p.phase === 'LOADING') ||
          sim.plants.find((p) => p.phase === 'TICKET_PRINT') ||
          sim.plants.find((p) => p.phase === 'WAITING_TRUCK') ||
          sim.plants[0];
        if (focusPlant) {
          targetZoom = 1.9;
          targetCx = Math.max(WORLD_W / (2 * targetZoom), Math.min(WORLD_W - WORLD_W / (2 * targetZoom), focusPlant.bayX - 10));
          targetCy = Math.max(WORLD_H / (2 * targetZoom), Math.min(WORLD_H - WORLD_H / (2 * targetZoom), 408));
        }
      }

      const cam = cameraRef.current;
      const lerp = 1 - Math.exp(-rawDt * 3.5);
      cam.zoom += (targetZoom - cam.zoom) * lerp;
      cam.cx += (targetCx - cam.cx) * lerp;
      cam.cy += (targetCy - cam.cy) * lerp;

      renderYardScene(ctx, sim, {
        showCaptions: showCaptionsRef.current,
        cameraZoom: cam.zoom,
        cameraCenterX: cam.cx,
        cameraCenterY: cam.cy,
      });

      const waiting = sim.plants
        .filter((p) => {
          if (p.rfidVerified) return false;
          return (
            p.phase === 'WAITING_RFID' ||
            p.phase === 'PRE_START' ||
            p.phase === 'WAITING_TRUCK'
          );
        })
        .map((p) => {
          const t = p.assignedTruckId
            ? sim.trucks.find((tr) => tr.id === p.assignedTruckId) || null
            : null;
          return {
            id: p.id,
            plate: t?.plate || p.lastTruckPlate || 'ARMADA',
            driver: t?.driverName || p.lastDriverName || 'Sopir',
            urgent: p.phase === 'WAITING_RFID',
          };
        });
      const nextKey = waiting
        .map((w) => `${w.id}:${w.plate}:${w.driver}:${w.urgent ? 1 : 0}`)
        .join('|');
      if (nextKey !== waitingRfidKeyRef.current) {
        waitingRfidKeyRef.current = nextKey;
        setWaitingRfidList(waiting);
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  const stopRecording = () => {
    if (recTimerRef.current !== null) {
      window.clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    }
    setIsRecording(false);
  };

  useEffect(() => {
    return () => {
      stopRecording();
    };
  }, []);

  const handleToggleRecord = () => {
    if (isRecording) {
      stopRecording();
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas || typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      setRecNotice('Browser ini tidak mendukung perekaman video otomatis.');
      window.setTimeout(() => setRecNotice(null), 4000);
      return;
    }

    try {
      const stream = canvas.captureStream(30);
      const candidates = [
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm',
      ];
      const mimeType = candidates.find((c) => MediaRecorder.isTypeSupported(c)) || '';
      const recorder = new MediaRecorder(
        stream,
        mimeType ? { mimeType, videoBitsPerSecond: 6_000_000 } : { videoBitsPerSecond: 6_000_000 }
      );

      recordedChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };
      recorder.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, { type: mimeType || 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Presentasi_Batching_Plant_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.webm`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
        setRecNotice('Video simulasi (.webm) berhasil disimpan.');
        window.setTimeout(() => setRecNotice(null), 4500);
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
      setRecSeconds(0);
      if (!isPlaying) setIsPlaying(true);

      recTimerRef.current = window.setInterval(() => {
        setRecSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      setRecNotice(`Gagal memulai perekaman: ${err instanceof Error ? err.message : String(err)}`);
      window.setTimeout(() => setRecNotice(null), 4500);
    }
  };

  const handleReset = () => {
    const fresh = isLiveHmiMode
      ? resetYardForLiveMode(simRef.current)
      : createInitialYardState();
    fresh.speedMultiplier = speed;
    simRef.current = fresh;
    cameraRef.current = { zoom: 1, cx: WORLD_W / 2, cy: WORLD_H / 2 };
    setIsPlaying(true);
  };

  const handleConfirmRfidTap = (plantId: PresentationPlantSlot) => {
    const result = triggerManualRfidTap(simRef.current, plantId);
    if (!result) return;

    if (simRef.current.controlMode === 'LIVE_HMI') {
      sendRfidConfirmFromPresentation(
        {
          plantSlot: plantId,
          driverName: result.driverName,
          truckPlate: result.truckPlate,
        },
        hmiHost
      );
      setRecNotice(`Kartu RFID ditap! Konfirmasi dikirim ke HMI ${plantId} (${result.truckPlate}).`);
    } else {
      setRecNotice(`RFID VALID ✓ ${plantId} (${result.truckPlate} — ${result.driverName}).`);
    }
    window.setTimeout(() => setRecNotice(null), 3500);
  };

  // Izinkan presenter klik langsung tiang RFID pada kanvas animasi untuk tap kartu
  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const worldAspect = WORLD_W / WORLD_H;
    const boxAspect = rect.width / rect.height;
    let drawW = rect.width;
    let drawH = rect.height;
    let offsetX = 0;
    let offsetY = 0;
    if (boxAspect > worldAspect) {
      drawW = rect.height * worldAspect;
      offsetX = (rect.width - drawW) / 2;
    } else {
      drawH = rect.width / worldAspect;
      offsetY = (rect.height - drawH) / 2;
    }

    const sx = ((e.clientX - rect.left - offsetX) / drawW) * WORLD_W;
    const sy = ((e.clientY - rect.top - offsetY) / drawH) * WORLD_H;

    const cam = cameraRef.current;
    const wx = cam.cx + (sx - WORLD_W / 2) / cam.zoom;
    const wy = cam.cy + (sy - WORLD_H / 2) / cam.zoom;

    const hitPlant = simRef.current.plants.find((p) => {
      if (p.rfidVerified) return false;
      const canTap =
        p.phase === 'WAITING_RFID' ||
        p.phase === 'PRE_START' ||
        p.phase === 'WAITING_TRUCK';
      if (!canTap) return false;
      const dx = wx - p.kioskX;
      const dy = wy - p.kioskY;
      return dx * dx + dy * dy <= 72 * 72;
    });

    if (hitPlant) {
      handleConfirmRfidTap(hitPlant.id);
    }
  };

  return (
    <div className="w-screen h-screen bg-[#070d19] flex items-center justify-center overflow-hidden relative select-none">
      {/* FULL HD 16:9 CANVAS CONTAINER (RESPONSIVE FIT) */}
      <canvas
        ref={canvasRef}
        width={WORLD_W}
        height={WORLD_H}
        onClick={handleCanvasClick}
        className={`w-full h-full object-contain shadow-2xl ${
          waitingRfidList.length > 0 ? 'cursor-pointer' : ''
        }`}
      />

      {/* TOAST NOTIFIKASI REKAMAN / RFID */}
      {recNotice && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-emerald-950/95 border border-emerald-400/70 text-emerald-100 text-xs font-bold shadow-2xl">
          {recNotice}
        </div>
      )}

      {/* BANNER PANGGILAN SUARA PA UNTUK SOPIR (MUNCUL SAAT MIXING SELESAI & BELUM TAP RFID) */}
      {waitingRfidList.some((w) => w.urgent) && (() => {
        const activeCall = waitingRfidList.find((w) => w.urgent)!;
        const callText = buildDriverCalloutText(activeCall.id);
        return (
          <div className="fixed top-[68px] left-1/2 -translate-x-1/2 z-40 w-[92%] max-w-[740px] rounded-2xl bg-[#1c1306]/95 border-2 border-amber-400/90 px-4 py-2.5 shadow-[0_0_28px_rgba(251,191,36,0.45)] flex items-center gap-3 backdrop-blur-md">
            <div className="w-10 h-10 rounded-xl bg-amber-500/25 border border-amber-400/70 flex items-center justify-center text-amber-300 shrink-0 animate-pulse">
              <Volume2 className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[10.5px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-2">
                <span>PANGGILAN SOPIR — {activeCall.id}</span>
                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-[9.5px] font-mono text-amber-100">
                  BELUM KONFIRMASI RFID
                </span>
              </div>
              <div className="text-[13px] font-bold text-white leading-snug mt-0.5">
                &ldquo;{callText}&rdquo;
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setPaVoiceEnabled(true);
                lastAnnouncedByPlantRef.current[activeCall.id] = Date.now();
                announceDriverCallout(activeCall.id);
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] uppercase tracking-wider cursor-pointer shrink-0 flex items-center gap-1.5"
              title="Ulangi suara panggilan sopir"
            >
              <Volume2 className="w-3.5 h-3.5" />
              Panggil
            </button>
          </div>
        );
      })()}

      {/* TOMBOL KONFIRMASI TAP RFID INTERAKTIF (POJOK KIRI BAWAH — MUNCUL SAAT TRUK MENUNGGU TAP RFID) */}
      {waitingRfidList.length > 0 && (
        <div className="fixed bottom-3 left-3 z-40 flex flex-col gap-2">
          {waitingRfidList.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleConfirmRfidTap(item.id)}
              className={`group flex items-center gap-3 px-4 py-2.5 rounded-xl border-2 text-left shadow-2xl cursor-pointer transition-transform active:scale-95 ${
                item.urgent
                  ? 'bg-emerald-600/95 hover:bg-emerald-500 border-emerald-200 text-white animate-pulse shadow-[0_0_24px_rgba(16,185,129,0.65)]'
                  : 'bg-amber-600/95 hover:bg-amber-500 border-amber-200 text-slate-950 shadow-[0_0_20px_rgba(245,158,11,0.5)]'
              }`}
              title={`Konfirmasi Tap Kartu RFID untuk ${item.id} (${item.plate})`}
            >
              <div
                className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                  item.urgent ? 'bg-emerald-950/40 text-emerald-100' : 'bg-slate-950/20 text-slate-950'
                }`}
              >
                <CreditCard className="w-5 h-5" />
              </div>
              <div className="leading-tight">
                <div className="text-[11px] font-black uppercase tracking-wider">
                  Konfirmasi Tap RFID — {item.id}
                </div>
                <div
                  className={`text-[10.5px] font-mono font-bold ${
                    item.urgent ? 'text-emerald-100' : 'text-slate-900'
                  }`}
                >
                  {item.plate} • {item.driver}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* KONTROL PRESENTASI MENGAMBANG (POJOK KANAN BAWAH — TIDAK IKUT TEREKAM DI VIDEO) */}
      <div className="fixed bottom-3 right-3 z-40 flex flex-wrap items-center gap-1.5 bg-[#091122]/90 backdrop-blur-md border border-slate-700/80 rounded-xl px-2.5 py-1.5 shadow-2xl">
        <button
          type="button"
          onClick={handleToggleLiveHmi}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-black border cursor-pointer ${
            isLiveHmiMode
              ? wsStatus === 'connected' || liveConnectedCount > 0
                ? 'bg-emerald-600 border-emerald-300 text-white shadow-[0_0_12px_rgba(16,185,129,0.5)]'
                : 'bg-amber-600 border-amber-300 text-white'
              : 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-emerald-300'
          }`}
          title="Hubungkan langsung ke aplikasi HMI .exe (port 3001) atau tab HMI di browser yang sama"
        >
          <Radio className={`w-3.5 h-3.5 ${isLiveHmiMode ? 'animate-pulse' : ''}`} />
          {isLiveHmiMode
            ? wsStatus === 'connected'
              ? `Live .exe (${liveConnectedCount})`
              : liveConnectedCount > 0
              ? `Live HMI (${liveConnectedCount})`
              : 'Menunggu HMI'
            : 'Live HMI'}
        </button>

        {isLiveHmiMode && wsStatus !== 'connected' && liveConnectedCount === 0 && (
          <div className="inline-flex items-center gap-1 bg-slate-900/95 border border-slate-600 rounded-lg px-1.5 py-0.5">
            <input
              type="text"
              value={hmiHostDraft}
              onChange={(e) => setHmiHostDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSaveHmiHost();
              }}
              placeholder="127.0.0.1"
              className="w-24 bg-transparent text-[10.5px] font-mono text-slate-100 outline-none px-1"
              title="IP PC tempat aplikasi HMI .exe berjalan (default 127.0.0.1 jika di 1 PC)"
            />
            <button
              type="button"
              onClick={handleSaveHmiHost}
              className="px-1.5 py-0.5 rounded bg-cyan-600 hover:bg-cyan-500 text-[10px] font-black text-white cursor-pointer"
            >
              Sambung
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setIsPlaying((p) => !p)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-black bg-cyan-600 hover:bg-cyan-500 text-white cursor-pointer"
          title={isPlaying ? 'Jeda animasi' : 'Putar animasi'}
        >
          {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          {isPlaying ? 'Pause' : 'Play'}
        </button>

        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
          title="Ulangi simulasi dari awal"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Ulang
        </button>

        <div className="flex items-center rounded-lg bg-slate-900 border border-slate-700 p-0.5">
          {([1, 2, 3] as const).map((spd) => (
            <button
              key={spd}
              type="button"
              onClick={() => setSpeed(spd)}
              className={`px-2 py-1 rounded text-[10.5px] font-mono font-black cursor-pointer ${
                speed === spd ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              {spd}x
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setFocusRfid((f) => !f)}
          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
            focusRfid
              ? 'bg-emerald-600 border-emerald-400 text-white'
              : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
          }`}
          title="Zoom otomatis ke area sopir tap RFID & corong loading"
        >
          <Camera className="w-3.5 h-3.5" />
          {focusRfid ? 'Full Yard' : 'Fokus RFID'}
        </button>

        <button
          type="button"
          onClick={() => setPaVoiceEnabled((v) => !v)}
          className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
            paVoiceEnabled
              ? 'bg-amber-600/90 border-amber-300 text-slate-950'
              : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
          }`}
          title={paVoiceEnabled ? 'Suara panggilan sopir AKTIF (klik untuk bisukan)' : 'Suara panggilan sopir dibisukan (klik untuk aktifkan)'}
        >
          {paVoiceEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={() => setShowCaptions((c) => !c)}
          className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
            showCaptions
              ? 'bg-slate-700 border-cyan-400/60 text-cyan-200'
              : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
          }`}
          title="Tampilkan/sembunyikan teks penjelasan presentasi di bawah video"
        >
          <Captions className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={handleToggleFullscreen}
          className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer ${
            isFullscreen
              ? 'bg-cyan-700 border-cyan-300 text-white'
              : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
          }`}
          title={isFullscreen ? 'Keluar dari layar penuh (F11 / Esc)' : 'Layar penuh untuk presentasi (F11)'}
        >
          {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={handleToggleRecord}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-black cursor-pointer ${
            isRecording
              ? 'bg-rose-600 hover:bg-rose-500 text-white animate-pulse'
              : 'bg-emerald-600 hover:bg-emerald-500 text-white'
          }`}
          title="Rekam langsung ke file video Full HD .webm"
        >
          {isRecording ? (
            <>
              <Square className="w-3.5 h-3.5 fill-current" />
              REC {formatRecTime(recSeconds)}
            </>
          ) : (
            <>
              <Video className="w-3.5 h-3.5" />
              Rekam Video
            </>
          )}
        </button>
      </div>
    </div>
  );
};
