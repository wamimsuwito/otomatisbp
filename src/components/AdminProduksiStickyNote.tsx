import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  GripHorizontal,
  LogOut,
  MapPin,
  Minimize2,
  Pin,
  PinOff,
  Save,
  Settings,
  StickyNote,
  UserCheck,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { CustomerItem, loadCustomerList } from "./admin/CustomerManagement";

export type PlantSlot = "BP1" | "BP2" | "BP3";

const PLANT_SLOTS: PlantSlot[] = ["BP1", "BP2", "BP3"];
const ENDPOINTS_STORAGE_KEY = "admin_sticky_plant_endpoints_v1";
const RECORDS_STORAGE_KEY = "admin_sticky_plant_records_v1";

export interface PlantEndpointConfig {
  mode: "local" | "remote";
  host: string; // IP or host:port e.g. 192.168.1.12 or 192.168.1.12:3001
}

export type PlantEndpointsMap = Record<PlantSlot, PlantEndpointConfig>;

export interface StickyPlantBatchRecord {
  plantSlot: PlantSlot;
  batchingPlantCode: string;
  batchId: string;
  recipeName: string;
  volume: number;
  mixingCycles: number;
  productionState: string;
  isRunning: boolean;
  isDone: boolean;
  startTime: string;
  pelanggan: string;
  lokasi: string;
  status: "PENDING" | "COMPLETED";
  updatedAt: number;
}

interface AdminProduksiStickyNoteProps {
  /** True when rendered inside dedicated Electron always-on-top window (?view=admin-note) or logged in as ADMIN PRODUKSI */
  isStandaloneWindow?: boolean;
  /** Called when closing in-page floating widget mode */
  onClose?: () => void;
  /** Called when ADMIN PRODUKSI user logs out or switches back to portal */
  onLogout?: () => void;
}

function normalizePlantSlot(code?: string): PlantSlot {
  const raw = String(code || "").toUpperCase();
  if (/BP\s*[-_#]?\s*3\b|BP0?3\b|\b3$/.test(raw)) return "BP3";
  if (/BP\s*[-_#]?\s*2\b|BP0?2\b|\b2$/.test(raw)) return "BP2";
  return "BP1";
}

function buildApiBaseUrl(host: string): string {
  const cleaned = host.trim().replace(/\/+$/, "");
  if (!cleaned) return "";
  const withProto = /^https?:\/\//i.test(cleaned) ? cleaned : `http://${cleaned}`;
  try {
    const parsed = new URL(withProto);
    if (!parsed.port) parsed.port = "3001";
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return cleaned.includes(":") ? `http://${cleaned}` : `http://${cleaned}:3001`;
  }
}

function loadDefaultEndpoints(): PlantEndpointsMap {
  try {
    const saved = localStorage.getItem(ENDPOINTS_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      return {
        BP1: parsed?.BP1 || { mode: "local", host: "localhost:3001" },
        BP2: parsed?.BP2 || { mode: "remote", host: "" },
        BP3: parsed?.BP3 || { mode: "remote", host: "" },
      };
    }
  } catch {}
  return {
    BP1: { mode: "local", host: "localhost:3001" },
    BP2: { mode: "remote", host: "" },
    BP3: { mode: "remote", host: "" },
  };
}

function loadSavedRecords(): Partial<Record<PlantSlot, StickyPlantBatchRecord>> {
  try {
    const saved = localStorage.getItem(RECORDS_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === "object") return parsed;
    }
  } catch {}
  return {};
}

export const AdminProduksiStickyNote: React.FC<AdminProduksiStickyNoteProps> = ({
  isStandaloneWindow = false,
  onClose,
  onLogout,
}) => {
  const isElectron = Boolean((window as any).electronAPI?.isElectron?.());

  const [endpoints, setEndpoints] = useState<PlantEndpointsMap>(() => loadDefaultEndpoints());
  const [draftEndpoints, setDraftEndpoints] = useState<PlantEndpointsMap>(() => loadDefaultEndpoints());
  const [records, setRecords] = useState<Partial<Record<PlantSlot, StickyPlantBatchRecord>>>(() =>
    loadSavedRecords()
  );
  const [connectionStatus, setConnectionStatus] = useState<Record<PlantSlot, "connected" | "offline" | "unconfigured">>({
    BP1: "connected",
    BP2: "unconfigured",
    BP3: "unconfigured",
  });

  // Form typing buffers keyed by PlantSlot so live polls never wipe active typing
  const [draftInputs, setDraftInputs] = useState<Record<PlantSlot, { pelanggan: string; lokasi: string }>>({
    BP1: { pelanggan: "", lokasi: "" },
    BP2: { pelanggan: "", lokasi: "" },
    BP3: { pelanggan: "", lokasi: "" },
  });
  const [editingSlot, setEditingSlot] = useState<Partial<Record<PlantSlot, boolean>>>({});
  const [savingSlot, setSavingSlot] = useState<Partial<Record<PlantSlot, boolean>>>({});
  const [feedbackBySlot, setFeedbackBySlot] = useState<Partial<Record<PlantSlot, { type: "ok" | "err"; text: string }>>>({});

  // UI controls
  const [selectedFilter, setSelectedFilter] = useState<"ALL" | PlantSlot>("ALL");
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isPinned, setIsPinned] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [customerList, setCustomerList] = useState<CustomerItem[]>(() => loadCustomerList());

  // Browser floating widget drag position
  const [widgetPos, setWidgetPos] = useState<{ x: number; y: number }>(() => ({
    x: Math.max(16, (typeof window !== "undefined" ? window.innerWidth : 1280) - 384),
    y: 64,
  }));
  const dragOffsetRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const localWsRef = useRef<WebSocket | null>(null);
  const broadcastRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    localStorage.setItem(ENDPOINTS_STORAGE_KEY, JSON.stringify(endpoints));
  }, [endpoints]);

  useEffect(() => {
    localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(records));
  }, [records]);

  useEffect(() => {
    const reloadCustomers = () => setCustomerList(loadCustomerList());
    window.addEventListener("customer_list_updated", reloadCustomers);
    window.addEventListener("storage", reloadCustomers);
    return () => {
      window.removeEventListener("customer_list_updated", reloadCustomers);
      window.removeEventListener("storage", reloadCustomers);
    };
  }, []);

  // Reconcile incoming live plant snapshot into Sticky Note cards
  const ingestSnapshot = (targetSlotHint: PlantSlot | null, snap: any) => {
    if (!snap || typeof snap !== "object") return;

    const resolvedSlot = targetSlotHint || normalizePlantSlot(snap.plantSlot || snap.batchingPlantCode);
    const incomingBatchId = String(snap.batchId || "").trim();
    const isRunning = Boolean(snap.isRunning);
    const isDone = Boolean(snap.isDone) || snap.productionState === "COMPLETE";
    const prodState = String(snap.productionState || "IDLE");
    const hasProductionIdentity = Boolean(incomingBatchId) && (isRunning || isDone || prodState !== "IDLE");

    if (!hasProductionIdentity) {
      return;
    }

    const incomingPelanggan = typeof snap.pelanggan === "string"
      ? snap.pelanggan.trim()
      : typeof snap.activePelanggan === "string"
      ? snap.activePelanggan.trim()
      : "";
    const incomingLokasi = typeof snap.lokasi === "string"
      ? snap.lokasi.trim()
      : typeof snap.activeLokasi === "string"
      ? snap.activeLokasi.trim()
      : "";

    setRecords((prev) => {
      const existing = prev[resolvedSlot];
      const isNewBatch = !existing || existing.batchId !== incomingBatchId;

      const finalPelanggan = incomingPelanggan || (!isNewBatch ? existing.pelanggan : "");
      const finalLokasi = incomingLokasi || (!isNewBatch ? existing.lokasi : "");
      const isComplete = Boolean(finalPelanggan.trim() && finalLokasi.trim());

      const nextRec: StickyPlantBatchRecord = {
        plantSlot: resolvedSlot,
        batchingPlantCode: String(snap.batchingPlantCode || resolvedSlot),
        batchId: incomingBatchId,
        recipeName: String(snap.recipeName || snap.activeRecipeName || existing?.recipeName || "BETON"),
        volume: Number(snap.volume ?? snap.activeVolume ?? existing?.volume ?? 0) || 0,
        mixingCycles: Number(snap.mixingCycles ?? snap.activeMixingCount ?? existing?.mixingCycles ?? 1) || 1,
        productionState: prodState,
        isRunning,
        isDone,
        startTime: String(snap.startTime || snap.autoStartTime || existing?.startTime || ""),
        pelanggan: finalPelanggan,
        lokasi: finalLokasi,
        status: isComplete ? "COMPLETED" : "PENDING",
        updatedAt: Date.now(),
      };

      if (isNewBatch) {
        setDraftInputs((dPrev) => ({
          ...dPrev,
          [resolvedSlot]: { pelanggan: finalPelanggan, lokasi: finalLokasi },
        }));
        setEditingSlot((ePrev) => ({ ...ePrev, [resolvedSlot]: false }));
        setFeedbackBySlot((fPrev) => {
          const copy = { ...fPrev };
          delete copy[resolvedSlot];
          return copy;
        });
      } else if (incomingPelanggan && incomingLokasi && existing?.status !== "COMPLETED") {
        setDraftInputs((dPrev) => ({
          ...dPrev,
          [resolvedSlot]: { pelanggan: finalPelanggan, lokasi: finalLokasi },
        }));
      }

      return { ...prev, [resolvedSlot]: nextRec };
    });
  };

  // 1. Local plant real-time bridge (Electron IPC + BroadcastChannel + local WebSocket)
  useEffect(() => {
    const api = (window as any).electronAPI;
    const unsubs: Array<() => void> = [];

    const handleLiveStates = (states: any) => {
      if (!states || typeof states !== "object") return;
      const slot = normalizePlantSlot(states.batchingPlantCode);
      setConnectionStatus((prev) => ({ ...prev, [slot]: "connected" }));
      ingestSnapshot(slot, states);
    };

    if (api?.onStateUpdated) {
      unsubs.push(api.onStateUpdated(handleLiveStates));
      api.requestHmiState?.();
    }

    const bc = new BroadcastChannel("remote_tablet_sync");
    broadcastRef.current = bc;
    bc.onmessage = (event) => {
      try {
        const msg = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
        if (msg?.type === "STATE_UPDATE" && msg.states) {
          handleLiveStates(msg.states);
        }
      } catch {}
    };
    try {
      bc.postMessage(JSON.stringify({ type: "REQUEST_STATE" }));
    } catch {}

    let ws: WebSocket | null = null;
    let reconnectTimer: any = null;
    const connectLocalWs = () => {
      try {
        const host = window.location.hostname || "localhost";
        ws = new WebSocket(`ws://${host}:3001`);
        localWsRef.current = ws;
        ws.onopen = () => {
          ws?.send(JSON.stringify({ type: "REQUEST_STATE" }));
        };
        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(evt.data);
            if (msg?.type === "STATE_UPDATE" && msg.states) {
              handleLiveStates(msg.states);
            }
          } catch {}
        };
        ws.onclose = () => {
          localWsRef.current = null;
          reconnectTimer = setTimeout(connectLocalWs, 3000);
        };
        ws.onerror = () => ws?.close();
      } catch {}
    };
    connectLocalWs();

    return () => {
      unsubs.forEach((u) => u());
      bc.close();
      broadcastRef.current = null;
      clearTimeout(reconnectTimer);
      if (ws) ws.close();
      localWsRef.current = null;
    };
  }, []);

  // 2. Multi-Plant HTTP Polling (polls configured LAN IPs for BP1, BP2, BP3 every 1.5s)
  useEffect(() => {
    let active = true;
    const pollAll = async () => {
      await Promise.all(
        PLANT_SLOTS.map(async (slot) => {
          const cfg = endpoints[slot];
          if (!cfg) return;
          if (cfg.mode === "remote" && !cfg.host.trim()) {
            if (active) {
              setConnectionStatus((prev) => ({
                ...prev,
                [slot]: prev[slot] === "connected" ? "connected" : "unconfigured",
              }));
            }
            return;
          }

          const baseUrl =
            cfg.mode === "local"
              ? `http://${window.location.hostname || "localhost"}:3001`
              : buildApiBaseUrl(cfg.host);
          if (!baseUrl) return;

          try {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 1400);
            const res = await fetch(`${baseUrl}/api/admin-note/status`, {
              signal: ctrl.signal,
              cache: "no-store",
            });
            clearTimeout(timer);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            if (active && data?.ok) {
              setConnectionStatus((prev) => ({ ...prev, [slot]: "connected" }));
              ingestSnapshot(slot, data);
            }
          } catch {
            if (active && cfg.mode === "remote") {
              setConnectionStatus((prev) => ({ ...prev, [slot]: "offline" }));
            }
          }
        })
      );
    };

    pollAll();
    const interval = setInterval(pollAll, 1500);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [endpoints]);

  // 3. Submit Pelanggan & Lokasi to a Plant (while mixing or latest batch)
  const handleSaveCustomer = async (slot: PlantSlot) => {
    const rec = records[slot];
    if (!rec) return;

    const draft = draftInputs[slot] || { pelanggan: "", lokasi: "" };
    const cleanPelanggan = draft.pelanggan.trim();
    const cleanLokasi = draft.lokasi.trim();

    if (!cleanPelanggan || !cleanLokasi) {
      setFeedbackBySlot((prev) => ({
        ...prev,
        [slot]: { type: "err", text: "Nama Pelanggan & Lokasi wajib diisi keduanya." },
      }));
      return;
    }

    setSavingSlot((prev) => ({ ...prev, [slot]: true }));
    setFeedbackBySlot((prev) => {
      const next = { ...prev };
      delete next[slot];
      return next;
    });

    const payload = {
      type: "UPDATE_BATCH_CUSTOMER",
      plantSlot: slot,
      batchId: rec.batchId,
      pelanggan: cleanPelanggan,
      lokasi: cleanLokasi,
      updatedBy: "Admin Produksi",
    };

    const cfg = endpoints[slot];
    let deliveredRemote = false;

    // A. Remote HTTP endpoint when configured or local HTTP server
    const targetBaseUrl =
      cfg?.mode === "remote" && cfg.host.trim()
        ? buildApiBaseUrl(cfg.host)
        : `http://${window.location.hostname || "localhost"}:3001`;

    if (targetBaseUrl) {
      try {
        const res = await fetch(`${targetBaseUrl}/api/admin-note/customer`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            batchId: rec.batchId,
            pelanggan: cleanPelanggan,
            lokasi: cleanLokasi,
            updatedBy: "Admin Produksi",
          }),
        });
        if (res.ok) deliveredRemote = true;
      } catch {}
    }

    // B. Local delivery guarantees (IPC + BroadcastChannel + WebSocket) when same host or matching local slot
    if (!cfg || cfg.mode === "local" || normalizePlantSlot(rec.batchingPlantCode) === slot) {
      try {
        (window as any).electronAPI?.sendMimicAction?.(payload);
      } catch {}
      try {
        broadcastRef.current?.postMessage(JSON.stringify(payload));
      } catch {}
      try {
        if (localWsRef.current && localWsRef.current.readyState === WebSocket.OPEN) {
          localWsRef.current.send(JSON.stringify(payload));
        }
      } catch {}
      deliveredRemote = true;
    }

    setSavingSlot((prev) => ({ ...prev, [slot]: false }));

    if (!deliveredRemote && cfg?.mode === "remote") {
      setFeedbackBySlot((prev) => ({
        ...prev,
        [slot]: { type: "err", text: `Gagal terhubung ke ${slot} (${cfg.host}). Periksa IP LAN.` },
      }));
      return;
    }

    // Immediately mark card KOMPLIT & keep displayed until new production starts
    setRecords((prev) => {
      const cur = prev[slot];
      if (!cur) return prev;
      return {
        ...prev,
        [slot]: {
          ...cur,
          pelanggan: cleanPelanggan,
          lokasi: cleanLokasi,
          status: "COMPLETED",
          updatedAt: Date.now(),
        },
      };
    });
    setEditingSlot((prev) => ({ ...prev, [slot]: false }));
    setFeedbackBySlot((prev) => ({
      ...prev,
      [slot]: { type: "ok", text: "Tersimpan ke batch & bukti timbang." },
    }));
  };

  // Dragging in browser floating widget mode
  useEffect(() => {
    if (isStandaloneWindow) return;
    const onMove = (e: MouseEvent) => {
      if (!dragOffsetRef.current.active) return;
      const dx = e.clientX - dragOffsetRef.current.startX;
      const dy = e.clientY - dragOffsetRef.current.startY;
      setWidgetPos({
        x: Math.max(8, Math.min(window.innerWidth - 360, dragOffsetRef.current.origX + dx)),
        y: Math.max(8, Math.min(window.innerHeight - 60, dragOffsetRef.current.origY + dy)),
      });
    };
    const onUp = () => {
      dragOffsetRef.current.active = false;
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [isStandaloneWindow]);

  const toggleCollapse = () => {
    const next = !isCollapsed;
    setIsCollapsed(next);
    if (isStandaloneWindow && isElectron) {
      (window as any).electronAPI?.setStickyCompact?.(next, 510);
    }
  };

  const togglePin = () => {
    const next = !isPinned;
    setIsPinned(next);
    if (isStandaloneWindow && isElectron) {
      (window as any).electronAPI?.setStickyAlwaysOnTop?.(next);
    }
  };

  const handleCloseAction = () => {
    if (isStandaloneWindow && isElectron) {
      (window as any).electronAPI?.closeAdminStickyWindow?.();
      return;
    }
    if (onClose) {
      onClose();
    } else if (onLogout) {
      onLogout();
    }
  };

  const activeRecords = useMemo(() => {
    const list: StickyPlantBatchRecord[] = [];
    for (const slot of PLANT_SLOTS) {
      const rec = records[slot];
      if (!rec) continue;
      if (selectedFilter !== "ALL" && slot !== selectedFilter) continue;
      list.push(rec);
    }
    // Prioritaskan yang masih PENDING di paling atas agar admin langsung lihat
    return list.sort((a, b) => {
      if (a.status !== b.status) return a.status === "PENDING" ? -1 : 1;
      return PLANT_SLOTS.indexOf(a.plantSlot) - PLANT_SLOTS.indexOf(b.plantSlot);
    });
  }, [records, selectedFilter]);

  const pendingCount = useMemo(
    () => PLANT_SLOTS.filter((s) => records[s]?.status === "PENDING").length,
    [records]
  );

  const handlePickCustomerPreset = (slot: PlantSlot, typedName: string) => {
    const match = customerList.find(
      (c) => c.namaPelanggan.trim().toLowerCase() === typedName.trim().toLowerCase()
    );
    setDraftInputs((prev) => ({
      ...prev,
      [slot]: {
        pelanggan: typedName,
        lokasi: match && !prev[slot]?.lokasi.trim() ? match.lokasi : prev[slot]?.lokasi || "",
      },
    }));
  };

  const shellClass = isStandaloneWindow
    ? "h-screen w-screen bg-[#0b1120] text-slate-100 flex flex-col border border-slate-800 overflow-hidden select-none"
    : `fixed z-[950] w-[364px] ${
        isCollapsed ? "h-auto" : "max-h-[82vh]"
      } bg-[#0b1120] text-slate-100 rounded-[8px] border border-cyan-500/40 shadow-[0_18px_45px_rgba(0,0,0,0.75)] flex flex-col overflow-hidden select-none`;

  const containerStyle = isStandaloneWindow
    ? undefined
    : { left: `${widgetPos.x}px`, top: `${widgetPos.y}px` };

  return (
    <div className={shellClass} style={containerStyle}>
      {/* Sticky Note Accent Line */}
      <div className="h-[2px] w-full bg-gradient-to-r from-cyan-400 via-emerald-400 to-amber-400 shrink-0" />

      {/* Sticky Header Bar (Draggable in Electron & Browser Floating Mode) */}
      <div
        onMouseDown={(e) => {
          if (isStandaloneWindow) return;
          if ((e.target as HTMLElement).closest("button")) return;
          dragOffsetRef.current = {
            active: true,
            startX: e.clientX,
            startY: e.clientY,
            origX: widgetPos.x,
            origY: widgetPos.y,
          };
        }}
        style={isStandaloneWindow ? ({ WebkitAppRegion: "drag" } as any) : undefined}
        className="px-3 py-2 bg-[#0f172a] border-b border-slate-800 flex items-center justify-between gap-2 shrink-0 cursor-move"
      >
        <div className="flex items-center gap-2 min-w-0">
          <GripHorizontal size={14} className="text-slate-500 shrink-0" />
          <StickyNote size={14} className="text-amber-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-[11px] font-bold tracking-wide text-white uppercase truncate leading-tight">
              ADMIN PRODUKSI
            </div>
            <div className="text-[9px] font-mono text-slate-400 tabular-nums leading-tight">
              {pendingCount > 0 ? `${pendingCount} perlu isian` : "BP1 · BP2 · BP3 siap"}
            </div>
          </div>
        </div>

        {/* Compact Window Controls */}
        <div
          style={isStandaloneWindow ? ({ WebkitAppRegion: "no-drag" } as any) : undefined}
          className="flex items-center gap-1 shrink-0"
        >
          {isStandaloneWindow && isElectron && (
            <>
              <button
                type="button"
                onClick={togglePin}
                title={isPinned ? "Lepas Always-on-Top" : "Tempel Always-on-Top"}
                className={`p-1 rounded border transition-colors cursor-pointer ${
                  isPinned
                    ? "bg-cyan-950/80 border-cyan-500/50 text-cyan-300"
                    : "bg-slate-900 border-slate-700 text-slate-400 hover:text-white"
                }`}
              >
                {isPinned ? <Pin size={12} /> : <PinOff size={12} />}
              </button>
              <button
                type="button"
                onClick={() => (window as any).electronAPI?.minimizeStickyWindow?.()}
                title="Minimize ke Taskbar"
                className="p-1 rounded bg-slate-900 border border-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <Minimize2 size={12} />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              if (isCollapsed) toggleCollapse();
              setDraftEndpoints(endpoints);
              setShowSettings((s) => !s);
            }}
            title="Pengaturan IP Plant (BP1 / BP2 / BP3)"
            className={`p-1 rounded border transition-colors cursor-pointer ${
              showSettings
                ? "bg-cyan-950/80 border-cyan-500/50 text-cyan-300"
                : "bg-slate-900 border-slate-700 text-slate-400 hover:text-white"
            }`}
          >
            <Settings size={12} />
          </button>

          <button
            type="button"
            onClick={toggleCollapse}
            title={isCollapsed ? "Perluas Sticky Note" : "Lipat Menjadi Bar Ringkas"}
            className="p-1 rounded bg-slate-900 border border-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            {isCollapsed ? <ChevronDown size={12} /> : <ChevronUp size={12} />}
          </button>

          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              title="Keluar ke Portal Login"
              className="p-1 rounded bg-rose-950/70 border border-rose-800/70 text-rose-300 hover:text-white transition-colors cursor-pointer"
            >
              <LogOut size={12} />
            </button>
          )}

          {(onClose || (isStandaloneWindow && isElectron)) && (
            <button
              type="button"
              onClick={handleCloseAction}
              title="Tutup Sticky Note"
              className="p-1 rounded bg-slate-900 border border-slate-700 text-slate-400 hover:bg-rose-950 hover:border-rose-700 hover:text-rose-200 transition-colors cursor-pointer"
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Collapsed Strip Summary */}
      {isCollapsed ? (
        <div
          onClick={toggleCollapse}
          className="px-3 py-1.5 bg-[#0b1120] flex items-center justify-between gap-2 text-[10px] font-mono cursor-pointer hover:bg-slate-900/60"
        >
          <div className="flex items-center gap-1.5">
            {PLANT_SLOTS.map((slot) => {
              const rec = records[slot];
              const badgeCls =
                rec?.status === "PENDING"
                  ? "bg-amber-950/80 border-amber-500/50 text-amber-300"
                  : rec?.status === "COMPLETED"
                  ? "bg-emerald-950/80 border-emerald-500/50 text-emerald-300"
                  : "bg-slate-900 border-slate-800 text-slate-500";
              return (
                <span key={slot} className={`px-1.5 py-0.5 rounded border font-bold tabular-nums ${badgeCls}`}>
                  {slot}
                </span>
              );
            })}
          </div>
          <span className="text-slate-400 text-[9px] uppercase whitespace-nowrap">Klik untuk buka</span>
        </div>
      ) : (
        <>
          {/* BP1 / BP2 / BP3 Status Filter Bar */}
          <div className="px-3 py-2 bg-[#0d1526] border-b border-slate-800/90 flex items-center justify-between gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setSelectedFilter("ALL")}
              className={`px-2 py-1 rounded text-[10px] font-bold uppercase border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                selectedFilter === "ALL"
                  ? "bg-cyan-950/80 border-cyan-500/60 text-cyan-200"
                  : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
              }`}
            >
              Semua
            </button>
            <div className="grid grid-cols-3 gap-1.5 flex-1">
              {PLANT_SLOTS.map((slot) => {
                const rec = records[slot];
                const conn = connectionStatus[slot];
                const isSelected = selectedFilter === slot;
                const statusLabel =
                  rec?.status === "PENDING"
                    ? "ISI"
                    : rec?.status === "COMPLETED"
                    ? "OK"
                    : conn === "offline"
                    ? "OFF"
                    : "IDLE";
                const colorCls =
                  rec?.status === "PENDING"
                    ? "border-amber-500/60 bg-amber-950/40 text-amber-300"
                    : rec?.status === "COMPLETED"
                    ? "border-emerald-500/50 bg-emerald-950/35 text-emerald-300"
                    : "border-slate-800 bg-slate-900/90 text-slate-400";

                return (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setSelectedFilter(isSelected ? "ALL" : slot)}
                    className={`px-2 py-1 rounded border flex items-center justify-between gap-1 text-[10px] font-mono font-bold transition-all cursor-pointer ${colorCls} ${
                      isSelected ? "ring-1 ring-cyan-400" : ""
                    }`}
                  >
                    <span>{slot}</span>
                    <span className="text-[8.5px] opacity-90">{statusLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Collapsible LAN Plant Endpoint Settings */}
          {showSettings && (
            <div className="px-3 py-2.5 bg-[#0f172a] border-b border-slate-800 space-y-2 shrink-0">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                  Koneksi Jaringan BP1 · BP2 · BP3
                </span>
                <span className="text-[9px] font-mono text-slate-500">Port Default: 3001</span>
              </div>
              <div className="space-y-1.5">
                {PLANT_SLOTS.map((slot) => {
                  const cfg = draftEndpoints[slot];
                  return (
                    <div key={slot} className="flex items-center gap-1.5">
                      <span className="w-8 text-[10px] font-mono font-bold text-slate-300 shrink-0">{slot}</span>
                      <select
                        value={cfg.mode}
                        onChange={(e) =>
                          setDraftEndpoints((prev) => ({
                            ...prev,
                            [slot]: { ...prev[slot], mode: e.target.value as "local" | "remote" },
                          }))
                        }
                        className="bg-[#070b13] border border-slate-700 rounded px-1.5 py-1 text-[10px] font-mono text-slate-200 outline-none focus:border-cyan-400 shrink-0"
                      >
                        <option value="local">PC Ini</option>
                        <option value="remote">IP LAN</option>
                      </select>
                      <input
                        type="text"
                        disabled={cfg.mode === "local"}
                        value={cfg.mode === "local" ? "localhost:3001" : cfg.host}
                        onChange={(e) =>
                          setDraftEndpoints((prev) => ({
                            ...prev,
                            [slot]: { ...prev[slot], host: e.target.value },
                          }))
                        }
                        placeholder="Contoh: 192.168.1.12"
                        className="flex-1 min-w-0 bg-[#070b13] border border-slate-700 disabled:opacity-50 rounded px-2 py-1 text-[10px] font-mono text-white outline-none focus:border-cyan-400"
                      />
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowSettings(false)}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-slate-300 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEndpoints(draftEndpoints);
                    setShowSettings(false);
                  }}
                  className="px-3 py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-[10px] font-bold text-white cursor-pointer"
                >
                  Simpan IP Plant
                </button>
              </div>
            </div>
          )}

          {/* Main Cards Viewport */}
          <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 custom-scrollbar">
            {/* Datalist for instant Customer autocomplete from Admin master list */}
            <datalist id="sticky-note-customers">
              {customerList.map((c) => (
                <option key={c.id} value={c.namaPelanggan}>
                  {c.lokasi}
                </option>
              ))}
            </datalist>
            <datalist id="sticky-note-locations">
              {Array.from(new Set(customerList.map((c) => c.lokasi).filter(Boolean))).map((loc) => (
                <option key={loc} value={loc} />
              ))}
            </datalist>

            {activeRecords.length === 0 ? (
              <div className="py-10 px-4 text-center border border-dashed border-slate-800 rounded-[6px] bg-[#0f172a]/50 space-y-2">
                <Clock size={22} className="mx-auto text-slate-500" />
                <div className="text-[11px] font-bold text-slate-300 uppercase">
                  Belum Ada Produksi Aktif
                </div>
                <p className="text-[10px] text-slate-500 leading-relaxed">
                  Saat operator di BP1, BP2, atau BP3 memulai produksi tanpa mengisi Pelanggan &amp; Lokasi, kartu isian akan otomatis muncul di sini.
                </p>
              </div>
            ) : (
              activeRecords.map((rec) => {
                const isPending = rec.status === "PENDING";
                const isEditing = Boolean(editingSlot[rec.plantSlot]);
                const showForm = isPending || isEditing;
                const draft = draftInputs[rec.plantSlot] || {
                  pelanggan: rec.pelanggan,
                  lokasi: rec.lokasi,
                };
                const feedback = feedbackBySlot[rec.plantSlot];
                const conn = connectionStatus[rec.plantSlot];

                return (
                  <div
                    key={`${rec.plantSlot}-${rec.batchId}`}
                    className={`rounded-[6px] border p-2.5 space-y-2 transition-colors ${
                      isPending
                        ? "bg-[#111a2e] border-amber-500/55"
                        : "bg-[#0e1923] border-emerald-600/45"
                    }`}
                  >
                    {/* Top Row: Plant + Mutu/Volume + Status Badge */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-black shrink-0 ${
                            isPending
                              ? "bg-amber-500 text-slate-950"
                              : "bg-emerald-500 text-slate-950"
                          }`}
                        >
                          {rec.plantSlot}
                        </span>
                        <span className="text-[11.5px] font-bold text-white truncate">
                          {rec.recipeName}
                        </span>
                        <span className="text-[11px] font-mono font-bold text-cyan-300 tabular-nums shrink-0">
                          {rec.volume} m³
                        </span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {conn === "offline" ? (
                          <WifiOff size={11} className="text-rose-400" title="Plant tidak terjangkau" />
                        ) : (
                          <Wifi size={11} className="text-emerald-400" title="Terhubung" />
                        )}
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase whitespace-nowrap ${
                            isPending
                              ? "bg-amber-950 text-amber-300 border border-amber-500/40"
                              : "bg-emerald-950 text-emerald-300 border border-emerald-500/40"
                          }`}
                        >
                          {isPending ? "BELUM LENGKAP" : "KOMPLIT"}
                        </span>
                      </div>
                    </div>

                    {/* Metadata Row: Batch ID, Mixing State */}
                    <div className="flex items-center justify-between text-[9.5px] font-mono text-slate-400 tabular-nums border-b border-slate-800/80 pb-1.5">
                      <span>ID: {rec.batchId}</span>
                      <span
                        className={
                          rec.isRunning
                            ? "text-cyan-300 font-bold"
                            : rec.isDone
                            ? "text-emerald-400"
                            : "text-slate-400"
                        }
                      >
                        {rec.isRunning ? "PROSES MIXING BERJALAN" : rec.isDone ? "MIXING SELESAI" : rec.productionState}
                      </span>
                    </div>

                    {/* Input Mode OR Completed Summary */}
                    {showForm ? (
                      <div className="space-y-1.5">
                        <div>
                          <label className="block text-[9.5px] font-bold text-slate-400 uppercase mb-0.5">
                            Pelanggan
                          </label>
                          <div className="relative">
                            <UserCheck size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-500" />
                            <input
                              type="text"
                              list="sticky-note-customers"
                              value={draft.pelanggan}
                              onChange={(e) => handlePickCustomerPreset(rec.plantSlot, e.target.value)}
                              placeholder="Isi nama pelanggan..."
                              className="w-full h-7 bg-[#070b13] border border-slate-700 focus:border-cyan-400 rounded pl-7 pr-2 text-[11px] text-white outline-none"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[9.5px] font-bold text-slate-400 uppercase mb-0.5">
                            Lokasi
                          </label>
                          <div className="relative">
                            <MapPin size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-500" />
                            <input
                              type="text"
                              list="sticky-note-locations"
                              value={draft.lokasi}
                              onChange={(e) =>
                                setDraftInputs((prev) => ({
                                  ...prev,
                                  [rec.plantSlot]: { ...draft, lokasi: e.target.value },
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  handleSaveCustomer(rec.plantSlot);
                                }
                              }}
                              placeholder="Isi lokasi proyek..."
                              className="w-full h-7 bg-[#070b13] border border-slate-700 focus:border-cyan-400 rounded pl-7 pr-2 text-[11px] text-white outline-none"
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-1.5 pt-1">
                          {isEditing && (
                            <button
                              type="button"
                              onClick={() => setEditingSlot((prev) => ({ ...prev, [rec.plantSlot]: false }))}
                              className="px-2.5 h-7 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-slate-300 cursor-pointer"
                            >
                              Batal
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={Boolean(savingSlot[rec.plantSlot])}
                            onClick={() => handleSaveCustomer(rec.plantSlot)}
                            className="flex-1 h-7 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-[10.5px] font-bold uppercase tracking-wide flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                          >
                            <Save size={12} />
                            <span>{savingSlot[rec.plantSlot] ? "Menyimpan..." : "Simpan ke Batch"}</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <div className="grid grid-cols-1 gap-1 text-[10.5px] bg-[#070b13]/70 border border-slate-800/80 rounded p-2">
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-slate-400 shrink-0">Pelanggan:</span>
                            <span className="text-white font-bold text-right truncate">{rec.pelanggan}</span>
                          </div>
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-slate-400 shrink-0">Lokasi:</span>
                            <span className="text-slate-200 font-medium text-right truncate">{rec.lokasi}</span>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[9.5px] font-mono text-emerald-400 flex items-center gap-1">
                            <CheckCircle2 size={11} />
                            <span>Siap masuk DB &amp; printout</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setDraftInputs((prev) => ({
                                ...prev,
                                [rec.plantSlot]: { pelanggan: rec.pelanggan, lokasi: rec.lokasi },
                              }));
                              setEditingSlot((prev) => ({ ...prev, [rec.plantSlot]: true }));
                            }}
                            className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[9.5px] font-bold text-slate-300 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <Edit3 size={10} />
                            <span>Ubah</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {feedback && (
                      <div
                        className={`text-[9.5px] font-mono px-2 py-1 rounded border ${
                          feedback.type === "ok"
                            ? "bg-emerald-950/60 border-emerald-600/40 text-emerald-300"
                            : "bg-rose-950/60 border-rose-600/40 text-rose-300"
                        }`}
                      >
                        {feedback.text}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </>
      )}
    </div>
  );
};
