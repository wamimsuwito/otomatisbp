import React, { useEffect, useRef, useState } from "react";
import { Monitor, Maximize2, Minimize2, X, Radio } from "lucide-react";

export interface MimicPanelState {
  gatePasir1SiloOpen: boolean;
  gatePasir2SiloOpen: boolean;
  gatePasirHopperOpen: boolean;
  gatePasir2HopperOpen?: boolean;
  gateBatu1SiloOpen: boolean;
  gateBatu2SiloOpen: boolean;
  gateBatuHopperOpen: boolean;
  gateBatu2HopperOpen?: boolean;
  activeSiloSemen: string;
  screwSemenActive: boolean;
  gateSemenHopperOpen: boolean;
  gateSemen2HopperOpen?: boolean;
  selectedDumpSemen?: 1 | 2;
  valveWaterActive: boolean;
  gateWaterHopperOpen: boolean;
  conveyorBottomActive: boolean;
  conveyorUpperActive: boolean;
  waitingHopperGateOpen: boolean;
  mixerDoorPercent: number;
  mixerDoorStateText: string;
  mixerDoor1OpenActive?: boolean;
  mixerDoor2OpenActive?: boolean;
  mixerDoor3OpenActive?: boolean;
  mixerDoorClosingActive?: boolean;
  compressorActive: boolean;
  vibratorActive: boolean;
  klaksonActive: boolean;
  mixerShaftActive: boolean;
  admixInActive: boolean;
  admixOutActive: boolean;
  isAuto: boolean;
  isRunning: boolean;
  isPaused?: boolean;
  isPowerOn?: boolean;
  isTelegramUtilityActive?: boolean;
  batchingMode?: "MANUAL" | "SEMI_AUTO" | "AUTO";
  operationMode?: "SIMULASI" | "PRODUKSI";
  productionState?: string;
  currentStep?: string;
  semiAutoDosing?: Record<string, boolean>;
  jogPhases?: Record<string, string>;
  scales?: {
    pasir?: { actual: number; target: number };
    batu?: { actual: number; target: number };
    semen?: { actual: number; target: number };
    air?: { actual: number; target: number };
  };
  hardwareButtons?: Record<string, boolean>;
}

const DEFAULT_MIMIC_STATE: MimicPanelState = {
  gatePasir1SiloOpen: false,
  gatePasir2SiloOpen: false,
  gatePasirHopperOpen: false,
  gatePasir2HopperOpen: false,
  gateBatu1SiloOpen: false,
  gateBatu2SiloOpen: false,
  gateBatuHopperOpen: false,
  gateBatu2HopperOpen: false,
  activeSiloSemen: "Silo 1",
  screwSemenActive: false,
  gateSemenHopperOpen: false,
  gateSemen2HopperOpen: false,
  selectedDumpSemen: 1,
  valveWaterActive: false,
  gateWaterHopperOpen: false,
  conveyorBottomActive: false,
  conveyorUpperActive: false,
  waitingHopperGateOpen: false,
  mixerDoorPercent: 0,
  mixerDoorStateText: "CLOSED",
  mixerDoor1OpenActive: false,
  mixerDoor2OpenActive: false,
  mixerDoor3OpenActive: false,
  mixerDoorClosingActive: false,
  compressorActive: false,
  vibratorActive: false,
  klaksonActive: false,
  mixerShaftActive: false,
  admixInActive: false,
  admixOutActive: false,
  isAuto: false,
  isRunning: false,
  isPaused: false,
  isPowerOn: false,
  isTelegramUtilityActive: false,
  batchingMode: "MANUAL",
  operationMode: "SIMULASI",
  productionState: "IDLE",
  hardwareButtons: {},
};

interface MimicControlPanelProps {
  externalState?: Partial<MimicPanelState>;
  onAction?: (deviceKey: string, valForce?: boolean) => void;
  isEmbedded?: boolean;
  onClose?: () => void;
}

const CornerScrew: React.FC<{ className?: string }> = ({ className = "" }) => (
  <div
    className={`w-5 h-5 rounded-full bg-gradient-to-br from-slate-100 via-slate-400 to-slate-600 border border-slate-700/80 shadow-[inset_0_1px_1px_rgba(255,255,255,0.9),0_1px_3px_rgba(0,0,0,0.45)] flex items-center justify-center pointer-events-none ${className}`}
  >
    <div className="relative w-3 h-3">
      <div className="absolute top-1/2 left-0 right-0 h-[1.8px] -translate-y-1/2 bg-slate-800/85 rotate-45 rounded-full" />
      <div className="absolute top-1/2 left-0 right-0 h-[1.8px] -translate-y-1/2 bg-slate-800/85 -rotate-45 rounded-full" />
    </div>
  </div>
);

type DomeColor = "green" | "red" | "yellow" | "blue";

interface IndustrialPushButtonProps {
  label: string;
  color: DomeColor;
  active: boolean;
  hwActive?: boolean;
  disabled?: boolean;
  momentary?: boolean;
  statusTag?: string;
  icon?: "horn" | "power";
  onPressStart: () => void;
  onPressEnd?: () => void;
  onToggle?: () => void;
}

const DOME_PALETTE: Record<
  DomeColor,
  {
    idle: string;
    active: string;
    glow: string;
    rimGlow: string;
    tileGlow: string;
    badgeGlow: string;
  }
> = {
  green: {
    idle: "radial-gradient(circle at 38% 30%, #2d6a45 0%, #144026 55%, #071b0f 100%)",
    active: "radial-gradient(circle at 42% 35%, #f0fff4 0%, #4eff8b 32%, #00e653 68%, #047832 100%)",
    glow: "0 0 28px rgba(0, 255, 94, 1), 0 0 12px rgba(134, 239, 172, 0.95), inset 0 0 12px rgba(255,255,255,0.95)",
    rimGlow: "ring-4 ring-[#22ff66] shadow-[0_0_20px_rgba(34,255,102,0.9)]",
    tileGlow: "ring-2 ring-emerald-500 bg-gradient-to-b from-[#e9fff1] via-[#c6f6d5] to-[#9ae6b4] shadow-[0_0_16px_rgba(16,185,129,0.45)]",
    badgeGlow: "bg-emerald-600 text-white shadow-[0_0_10px_rgba(16,185,129,0.8)]",
  },
  red: {
    idle: "radial-gradient(circle at 38% 30%, #7c2d34 0%, #471419 55%, #1f0709 100%)",
    active: "radial-gradient(circle at 42% 35%, #fff1f2 0%, #ff5c6c 32%, #ff142c 68%, #991b1b 100%)",
    glow: "0 0 28px rgba(255, 30, 56, 1), 0 0 12px rgba(252, 165, 165, 0.95), inset 0 0 12px rgba(255,255,255,0.95)",
    rimGlow: "ring-4 ring-[#ff384c] shadow-[0_0_20px_rgba(255,56,76,0.9)]",
    tileGlow: "ring-2 ring-rose-500 bg-gradient-to-b from-[#fff1f2] via-[#fecdd3] to-[#fda4af] shadow-[0_0_16px_rgba(244,63,94,0.45)]",
    badgeGlow: "bg-rose-600 text-white shadow-[0_0_10px_rgba(244,63,94,0.8)]",
  },
  yellow: {
    idle: "radial-gradient(circle at 38% 30%, #7a6318 0%, #473709 55%, #1f1703 100%)",
    active: "radial-gradient(circle at 42% 35%, #ffffff 0%, #fff452 34%, #ffd000 70%, #b45309 100%)",
    glow: "0 0 28px rgba(255, 224, 25, 1), 0 0 12px rgba(254, 240, 138, 0.95), inset 0 0 12px rgba(255,255,255,0.95)",
    rimGlow: "ring-4 ring-[#ffe600] shadow-[0_0_20px_rgba(255,230,0,0.9)]",
    tileGlow: "ring-2 ring-amber-500 bg-gradient-to-b from-[#fefce8] via-[#fef08a] to-[#fde047] shadow-[0_0_16px_rgba(245,158,11,0.45)]",
    badgeGlow: "bg-amber-500 text-slate-950 shadow-[0_0_10px_rgba(245,158,11,0.8)]",
  },
  blue: {
    idle: "radial-gradient(circle at 38% 30%, #1d5375 0%, #0d2f45 55%, #051624 100%)",
    active: "radial-gradient(circle at 42% 35%, #f0f9ff 0%, #52ccff 32%, #00a2ff 68%, #0369a1 100%)",
    glow: "0 0 28px rgba(0, 183, 255, 1), 0 0 12px rgba(125, 211, 252, 0.95), inset 0 0 12px rgba(255,255,255,0.95)",
    rimGlow: "ring-4 ring-[#24bfff] shadow-[0_0_20px_rgba(36,191,255,0.9)]",
    tileGlow: "ring-2 ring-sky-500 bg-gradient-to-b from-[#f0f9ff] via-[#bae6fd] to-[#7dd3fc] shadow-[0_0_16px_rgba(14,165,233,0.45)]",
    badgeGlow: "bg-sky-600 text-white shadow-[0_0_10px_rgba(14,165,233,0.8)]",
  },
};

const IndustrialPushButton: React.FC<IndustrialPushButtonProps> = ({
  label,
  color,
  active,
  hwActive = false,
  disabled = false,
  momentary = false,
  statusTag,
  icon,
  onPressStart,
  onPressEnd,
  onToggle,
}) => {
  const isLit = active || hwActive;
  const palette = DOME_PALETTE[color];
  const pressedRef = useRef(false);

  const handlePointerDown = (e: React.PointerEvent) => {
    if (disabled) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    if (momentary) {
      pressedRef.current = true;
      onPressStart();
    } else if (onToggle) {
      onToggle();
    }
  };

  const handlePointerUpOrLeave = () => {
    if (momentary && pressedRef.current) {
      pressedRef.current = false;
      onPressEnd?.();
    }
  };

  return (
    <div
      className={`rounded-[10px] border p-2 flex flex-col items-center justify-between gap-1.5 select-none transition-all duration-150 ${
        isLit
          ? `${palette.tileGlow} border-transparent`
          : "border-slate-500/80 bg-gradient-to-b from-[#cdd5df] via-[#bcc6d2] to-[#aeb9c7] shadow-[inset_0_1px_0_rgba(255,255,255,0.75),0_2px_4px_rgba(15,23,42,0.2)]"
      }`}
    >
      <span className="text-[11px] sm:text-[12px] font-extrabold text-slate-900 tracking-tight uppercase text-center leading-[1.15] min-h-[28px] flex items-center justify-center px-0.5">
        {label}
      </span>

      <button
        type="button"
        disabled={disabled}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUpOrLeave}
        onPointerLeave={handlePointerUpOrLeave}
        onPointerCancel={handlePointerUpOrLeave}
        aria-pressed={isLit}
        className={`relative w-[64px] h-[64px] sm:w-[72px] sm:h-[72px] rounded-full flex items-center justify-center transition-transform duration-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 ${
          disabled ? "cursor-not-allowed opacity-85" : "cursor-pointer"
        } ${isLit ? "scale-95 translate-y-[1px]" : "hover:scale-[1.02] active:scale-95"}`}
        style={{
          background:
            "conic-gradient(from 135deg, #f8fafc, #94a3b8, #334155, #cbd5e1, #475569, #f8fafc)",
          boxShadow: isLit
            ? "0 0 14px rgba(255,255,255,0.65), 0 4px 10px rgba(0,0,0,0.45), inset 0 1px 2px rgba(255,255,255,0.95)"
            : "0 4px 8px rgba(0,0,0,0.45), inset 0 1px 2px rgba(255,255,255,0.8)",
        }}
      >
        {/* Recessed black bezel socket */}
        <div
          className={`w-[54px] h-[54px] sm:w-[60px] sm:h-[60px] rounded-full bg-slate-950 flex items-center justify-center shadow-[inset_0_2px_5px_rgba(0,0,0,0.95)] transition-all duration-150 ${
            isLit ? palette.rimGlow : ""
          }`}
        >
          {/* Illuminated Spherical Dome */}
          <div
            className="w-[46px] h-[46px] sm:w-[52px] sm:h-[52px] rounded-full relative overflow-hidden flex items-center justify-center transition-all duration-150"
            style={{
              background: isLit ? palette.active : palette.idle,
              boxShadow: isLit
                ? palette.glow
                : "inset 0 2px 4px rgba(255,255,255,0.22), inset 0 -5px 8px rgba(0,0,0,0.75)",
              filter: isLit ? "brightness(1.18) saturate(1.25)" : "brightness(0.75) saturate(0.75)",
            }}
          >
            {/* Top Specular Gloss Arc */}
            <div
              className={`absolute top-[3px] left-[16%] right-[16%] h-[34%] rounded-full bg-gradient-to-b pointer-events-none ${
                isLit ? "from-white/95 to-transparent" : "from-white/30 to-transparent"
              }`}
            />
            {isLit && (
              <div className="absolute inset-1 rounded-full bg-white/25 animate-pulse pointer-events-none" />
            )}

            {/* Optional Icons for KLAKSON & POWER ON matching image */}
            {icon === "horn" && (
              <svg
                viewBox="0 0 36 28"
                className={`w-7 h-7 z-10 transition-all ${
                  isLit
                    ? "text-white drop-shadow-[0_0_6px_rgba(255,255,255,0.95)]"
                    : "text-white/50 drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]"
                }`}
                fill="currentColor"
              >
                <path d="M5 12h6l11-6v16l-11-6H5a2 2 0 0 1-2-2v0a2 2 0 0 1 2-2zm19-4.5c2.2 1.8 3.5 4.2 3.5 6.5s-1.3 4.7-3.5 6.5l1.5 1.8C28.3 20 30 17.1 30 14s-1.7-6-4.5-8.3L24 7.5z" />
              </svg>
            )}
            {icon === "power" && (
              <svg
                viewBox="0 0 24 24"
                className={`w-7 h-7 z-10 transition-all ${
                  isLit
                    ? "text-white drop-shadow-[0_0_6px_rgba(255,255,255,0.95)]"
                    : "text-white/50 drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]"
                }`}
                fill="none"
                stroke="currentColor"
                strokeWidth="2.8"
                strokeLinecap="round"
              >
                <path d="M12 3v8" />
                <path d="M17.66 6.34a8 8 0 1 1-11.32 0" />
              </svg>
            )}
          </div>
        </div>
      </button>

      <div className="h-4 flex items-center justify-center">
        <span
          className={`px-2 py-0.5 rounded-full text-[8.5px] font-mono font-black tracking-widest uppercase transition-all flex items-center gap-1 ${
            isLit ? palette.badgeGlow : statusTag ? "bg-amber-600/90 text-white" : "bg-slate-400/50 text-slate-700"
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isLit ? "bg-white animate-ping" : statusTag ? "bg-amber-200 animate-pulse" : "bg-slate-600"
            }`}
          />
          {statusTag || (isLit ? "ON" : "OFF")}
        </span>
      </div>
    </div>
  );
};

interface IndustrialRotarySwitchProps {
  label: string;
  active: boolean;
  hwActive?: boolean;
  disabled?: boolean;
  statusTag?: string;
  momentary?: boolean;
  onPressStart?: () => void;
  onPressEnd?: () => void;
  onToggle: () => void;
}

const IndustrialRotarySwitch: React.FC<IndustrialRotarySwitchProps> = ({
  label,
  active,
  hwActive = false,
  disabled = false,
  statusTag,
  momentary = false,
  onPressStart,
  onPressEnd,
  onToggle,
}) => {
  const isOn = active || hwActive;
  const pressedRef = useRef(false);

  const handleRelease = () => {
    if (!pressedRef.current) return;
    pressedRef.current = false;
    onPressEnd?.();
  };

  useEffect(() => {
    if (!momentary) return;
    const onWindowUp = () => {
      handleRelease();
    };
    window.addEventListener("pointerup", onWindowUp);
    window.addEventListener("blur", onWindowUp);
    return () => {
      window.removeEventListener("pointerup", onWindowUp);
      window.removeEventListener("blur", onWindowUp);
      if (pressedRef.current) {
        pressedRef.current = false;
        onPressEnd?.();
      }
    };
  }, [momentary]);

  return (
    <div
      className={`rounded-[10px] border p-2 flex flex-col items-center justify-between gap-1 select-none transition-all duration-150 ${
        isOn
          ? "ring-2 ring-emerald-500 border-emerald-500 bg-gradient-to-b from-[#eafff2] via-[#c7f9da] to-[#a7f3c6] shadow-[0_0_16px_rgba(16,185,129,0.45)]"
          : "border-slate-500/80 bg-gradient-to-b from-[#cdd5df] via-[#bcc6d2] to-[#aeb9c7] shadow-[inset_0_1px_0_rgba(255,255,255,0.75),0_2px_4px_rgba(15,23,42,0.2)]"
      }`}
    >
      <span className="text-[11px] sm:text-[12px] font-extrabold text-slate-900 tracking-tight uppercase text-center leading-[1.15] min-h-[28px] flex items-center justify-center px-0.5">
        {label}
      </span>

      {/* Curved OFF <-> ON indicator header matching industrial panel */}
      <div className="w-full flex flex-col items-center -mt-0.5">
        <div className="flex items-center justify-between w-[74px] px-0.5 text-[8.5px] font-black tracking-tight leading-none">
          <span className={!isOn ? "text-slate-900 bg-slate-400/40 px-1 rounded" : "text-slate-400"}>OFF</span>
          <svg viewBox="0 0 34 10" className="w-6 h-2.5 text-slate-800 shrink-0" fill="none">
            <path d="M5 8 Q17 1 29 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            <path d="M7 5 L4 8 L8 9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M27 5 L30 8 L26 9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className={isOn ? "text-white bg-emerald-600 px-1 rounded shadow-[0_0_8px_rgba(16,185,129,0.9)]" : "text-slate-400"}>ON</span>
        </div>

        <button
          type="button"
          disabled={disabled}
          onPointerDown={() => {
            if (disabled || !momentary) return;
            pressedRef.current = true;
            onPressStart?.();
          }}
          onPointerUp={handleRelease}
          onPointerLeave={handleRelease}
          onPointerCancel={handleRelease}
          onClick={() => {
            if (disabled) return;
            if (!momentary) onToggle();
          }}
          aria-pressed={isOn}
          className={`relative mt-1 w-[60px] h-[60px] sm:w-[66px] sm:h-[66px] rounded-full flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 transition-transform duration-150 ${
            disabled ? "cursor-not-allowed opacity-85" : "cursor-pointer hover:scale-[1.03] active:scale-95"
          }`}
          style={{
            background:
              "conic-gradient(from 135deg, #f8fafc, #94a3b8, #334155, #cbd5e1, #475569, #f8fafc)",
            boxShadow: isOn
              ? "0 0 14px rgba(16,185,129,0.7), 0 4px 8px rgba(0,0,0,0.45), inset 0 1px 2px rgba(255,255,255,0.95)"
              : "0 4px 8px rgba(0,0,0,0.45), inset 0 1px 2px rgba(255,255,255,0.8)",
          }}
        >
          {/* Dark Rotary Socket */}
          <div
            className={`w-[50px] h-[50px] sm:w-[54px] sm:h-[54px] rounded-full bg-gradient-to-b from-slate-800 to-slate-950 flex items-center justify-center shadow-[inset_0_2px_6px_rgba(0,0,0,0.95)] transition-all duration-150 ${
              isOn ? "ring-4 ring-[#00ff6a] shadow-[0_0_22px_rgba(0,255,106,0.95)]" : ""
            }`}
          >
            {/* Rotating Selector Lever (-42deg OFF, +42deg ON) */}
            <div
              className="w-[42px] h-[42px] sm:w-[46px] sm:h-[46px] rounded-full bg-gradient-to-br from-slate-700 via-slate-900 to-black border border-slate-600/70 relative flex items-center justify-center transition-transform duration-100 ease-out shadow-md"
              style={{
                transform: isOn ? "rotate(42deg)" : "rotate(-42deg)",
              }}
            >
              {/* Raised Center Selector Ridge */}
              <div className="w-[10px] h-[44px] sm:h-[48px] rounded-full bg-gradient-to-r from-slate-800 via-slate-600 to-slate-900 border border-slate-500/50 shadow-[0_2px_4px_rgba(0,0,0,0.8)] flex flex-col items-center pt-1">
                {/* White / Glowing Tip Pointer */}
                <div
                  className={`w-[3.5px] h-[18px] rounded-full transition-all ${
                    isOn
                      ? "bg-[#3eff96] shadow-[0_0_10px_#00ff6a]"
                      : "bg-slate-400 opacity-75"
                  }`}
                />
              </div>
            </div>
          </div>
        </button>
      </div>

      <div className="h-4 flex items-center justify-center">
        <span
          className={`px-2 py-0.5 rounded-full text-[8.5px] font-mono font-black tracking-widest uppercase transition-all flex items-center gap-1 ${
            isOn
              ? "bg-emerald-600 text-white shadow-[0_0_10px_rgba(16,185,129,0.85)]"
              : statusTag
                ? "bg-amber-600/90 text-white"
                : "bg-slate-400/50 text-slate-700"
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isOn ? "bg-white animate-ping" : statusTag ? "bg-amber-200 animate-pulse" : "bg-slate-600"
            }`}
          />
          {statusTag || (isOn ? "ON" : "OFF")}
        </span>
      </div>
    </div>
  );
};

export const MimicControlPanel: React.FC<MimicControlPanelProps> = ({
  externalState,
  onAction,
  isEmbedded = false,
  onClose,
}) => {
  const [panelState, setPanelState] = useState<MimicPanelState>(() => ({
    ...DEFAULT_MIMIC_STATE,
    ...(externalState || {}),
  }));
  const [hwButtons, setHwButtons] = useState<Record<string, boolean>>({});
  const [lastSignalSource, setLastSignalSource] = useState<string>("STANDBY");
  const [displays, setDisplays] = useState<any[]>([]);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [manualJogMode, setManualJogMode] = useState(false);
  const jogPulseTimersRef = useRef<Record<string, number>>({});

  const isElectron = typeof window !== "undefined" && !!(window as any).electronAPI;
  const wsRef = useRef<WebSocket | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);

  // Sinkronisasi langsung jika externalState dipassing dari parent (mode preview tertanam)
  useEffect(() => {
    if (externalState) {
      setPanelState((prev) => ({ ...prev, ...externalState }));
    }
  }, [externalState]);

  // Setup Electron IPC + BroadcastChannel + WebSocket real-time listeners
  useEffect(() => {
    if (externalState && onAction) {
      return; // Mode embedded langsung memakai props parent
    }

    const api = (window as any).electronAPI;
    const unsubs: Array<() => void> = [];

    if (api) {
      if (typeof api.onStateUpdated === "function") {
        unsubs.push(
          api.onStateUpdated((incoming: Partial<MimicPanelState>) => {
            if (incoming && typeof incoming === "object") {
              setPanelState((prev) => ({ ...prev, ...incoming }));
              if (incoming.hardwareButtons) {
                setHwButtons((prev) => ({ ...prev, ...incoming.hardwareButtons }));
              }
              setLastSignalSource("IPC DUAL-MONITOR");
            }
          })
        );
      }

      if (typeof api.onHardwareButtonUpdate === "function") {
        unsubs.push(
          api.onHardwareButtonUpdate((payload: any) => {
            if (payload?.btn && typeof payload.btn === "object") {
              setHwButtons((prev) => ({ ...prev, ...payload.btn }));
              setLastSignalSource(
                payload._source === "arduino-usb" || payload._source === "serial-ipc"
                  ? "ARDUINO MEGA USB"
                  : payload._source === "hardware-http"
                    ? "HARDWARE HTTP"
                    : "SERIAL USB"
              );
            }
          })
        );
      }

      if (typeof api.getDisplays === "function") {
        api.getDisplays().then((list: any[]) => {
          if (Array.isArray(list)) setDisplays(list);
        }).catch(() => {});
      }

      if (typeof api.onDisplaysChanged === "function") {
        unsubs.push(
          api.onDisplaysChanged(() => {
            api.getDisplays?.().then((list: any[]) => {
              if (Array.isArray(list)) setDisplays(list);
            }).catch(() => {});
          })
        );
      }

      api.requestHmiState?.();
    }

    // BroadcastChannel fallback (untuk browser preview / multi-tab)
    const channel = new BroadcastChannel("remote_tablet_sync");
    channelRef.current = channel;
    channel.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === "STATE_UPDATE" && data.states) {
          setPanelState((prev) => ({ ...prev, ...data.states }));
          setLastSignalSource("BROADCAST SYNC");
        } else if (data.btn && typeof data.btn === "object") {
          setHwButtons((prev) => ({ ...prev, ...data.btn }));
          setLastSignalSource("ARDUINO MEGA USB");
        }
      } catch {}
    };

    try {
      channel.postMessage(JSON.stringify({ type: "REQUEST_STATE" }));
    } catch {}

    // WebSocket Hub fallback (port 3001)
    let ws: WebSocket | null = null;
    let reconnectTimer: any = null;

    const connectWs = () => {
      try {
        const host = window.location.hostname || "localhost";
        ws = new WebSocket(`ws://${host}:3001`);
        wsRef.current = ws;

        ws.onopen = () => {
          ws?.send(JSON.stringify({ type: "REQUEST_STATE" }));
        };
        ws.onmessage = (ev) => {
          try {
            const data = JSON.parse(ev.data);
            if (data.type === "STATE_UPDATE" && data.states) {
              setPanelState((prev) => ({ ...prev, ...data.states }));
              setLastSignalSource("WS SYNC");
            } else if (data.btn && typeof data.btn === "object") {
              setHwButtons((prev) => ({ ...prev, ...data.btn }));
              setLastSignalSource("ARDUINO MEGA USB");
            }
          } catch {}
        };
        ws.onclose = () => {
          ws = null;
          wsRef.current = null;
          reconnectTimer = setTimeout(connectWs, 3000);
        };
        ws.onerror = () => ws?.close();
      } catch {
        reconnectTimer = setTimeout(connectWs, 4000);
      }
    };

    connectWs();

    return () => {
      unsubs.forEach((fn) => fn());
      channel.close();
      channelRef.current = null;
      if (ws) ws.close();
      wsRef.current = null;
      clearTimeout(reconnectTimer);
    };
  }, [externalState, onAction]);

  const sendModeChange = (mode: "MANUAL" | "SEMI_AUTO" | "AUTO") => {
    if (onAction) {
      onAction("setBatchingMode", mode as any);
      return;
    }
    const api = (window as any).electronAPI;
    if (api?.sendMimicAction) {
      api.sendMimicAction({ type: "SET_BATCHING_MODE", mode });
      return;
    }
    const msg = JSON.stringify({ type: "SET_BATCHING_MODE", mode });
    try {
      channelRef.current?.postMessage(msg);
    } catch {}
    try {
      if (wsRef.current?.readyState === WebSocket.OPEN) wsRef.current.send(msg);
    } catch {}
  };

  const dispatchDeviceAction = (deviceKey: string, valForce?: boolean, selectSiloIdx?: number) => {
    // Tombol tidak berfungsi jika POWER ON belum aktif
    if (!panelState.isPowerOn) return;
    // Kunci hanya saat mode AUTO sedang aktif produksi berjalan dan TIDAK sedang di-PAUSE
    if (panelState.isAuto && panelState.isRunning && !panelState.isPaused) return;

    // Tidak boleh pindah mode secara otomatis saat tombol mimic ditekan; perpindahan mode hanya lewat tombol mode.

    if (onAction) {
      if (selectSiloIdx !== undefined) {
        onAction("selectSilo", selectSiloIdx as any);
      }
      onAction(deviceKey, valForce);
      return;
    }

    const api = (window as any).electronAPI;
    if (api?.sendMimicAction) {
      if (selectSiloIdx !== undefined) {
        api.sendMimicAction({ type: "TOGGLE_DEVICE", deviceKey: "selectSilo", valForce: selectSiloIdx });
      }
      api.sendMimicAction({ type: "TOGGLE_DEVICE", deviceKey, valForce });
      return;
    }

    const sendFallbackMsg = (msgObj: any) => {
      const serialized = JSON.stringify(msgObj);
      try {
        channelRef.current?.postMessage(serialized);
      } catch {}
      try {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(serialized);
        }
      } catch {}
    };

    if (selectSiloIdx !== undefined) {
      sendFallbackMsg({ type: "TOGGLE_DEVICE", deviceKey: "selectSilo", valForce: selectSiloIdx });
    }
    sendFallbackMsg({ type: "TOGGLE_DEVICE", deviceKey, valForce });
  };

  const handlePowerToggle = () => {
    // POWER ON adalah tombol independen: tidak memicu START/STOP maupun relay apa pun
    if (onAction) {
      onAction("powerToggle");
      return;
    }
    const api = (window as any).electronAPI;
    if (api?.sendMimicAction) {
      api.sendMimicAction({ type: "TOGGLE_DEVICE", deviceKey: "powerToggle" });
      return;
    }
    const msg = JSON.stringify({ type: "TOGGLE_DEVICE", deviceKey: "powerToggle" });
    try {
      channelRef.current?.postMessage(msg);
    } catch {}
    try {
      if (wsRef.current?.readyState === WebSocket.OPEN) wsRef.current.send(msg);
    } catch {}
  };

  const getJogPulseMs = (materialName: string): number => {
    try {
      const saved = localStorage.getItem("batching_plant_joging_settings");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const found = parsed.find((r: any) =>
            String(r?.material || "").toLowerCase().includes(materialName.toLowerCase())
          );
          const sec = parseFloat(found?.onTime || found?.onPulse);
          if (!Number.isNaN(sec) && sec > 0) return Math.max(300, Math.round(sec * 1000));
        }
      }
    } catch {}
    return 450;
  };

  const triggerManualDosingAction = (
    deviceKey: string,
    materialName: string,
    selectSiloIdx?: number
  ) => {
    if (!panelState.isPowerOn) return;
    if (panelState.isAuto && panelState.isRunning && !panelState.isPaused) return;
    const isSemi = !panelState.isAuto && panelState.batchingMode === "SEMI_AUTO";
    const isAutoPaused = panelState.isAuto && panelState.isRunning && panelState.isPaused;
    if (!manualJogMode || isSemi || isAutoPaused || (panelState.isAuto && !panelState.isRunning)) {
      if (selectSiloIdx !== undefined) {
        const isSelected = activeSiloNum === selectSiloIdx;
        const nextVal = !(isSemenFlowing && isSelected);
        dispatchDeviceAction(deviceKey, nextVal, selectSiloIdx);
      } else {
        dispatchDeviceAction(deviceKey);
      }
      return;
    }

    // Mode JOG PULSA MANUAL: klik tombol memicu pulsa ON singkat sesuai setting onTime Jogging lalu otomatis OFF
    if (jogPulseTimersRef.current[deviceKey]) {
      window.clearTimeout(jogPulseTimersRef.current[deviceKey]);
    }
    dispatchDeviceAction(deviceKey, true, selectSiloIdx);
    const pulseMs = getJogPulseMs(materialName);
    jogPulseTimersRef.current[deviceKey] = window.setTimeout(() => {
      dispatchDeviceAction(deviceKey, false);
      delete jogPulseTimersRef.current[deviceKey];
    }, pulseMs);
  };

  useEffect(() => {
    return () => {
      (Object.values(jogPulseTimersRef.current) as number[]).forEach((t) => window.clearTimeout(t));
      jogPulseTimersRef.current = {};
    };
  }, []);

  const activeSiloMatch =
    panelState.activeSiloSemen?.match(/Silo\s*(\d+)/i) ||
    panelState.activeSiloSemen?.match(/(\d+)/);
  const activeSiloNum = activeSiloMatch ? parseInt(activeSiloMatch[1], 10) : 1;

  // Semua tombol push-button pada Layar 2 berfungsi click-to-toggle (ON/OFF) kecuali klakson yang berbunyi per klik/tekan.
  // Saat mode AUTO sedang di-PAUSE, seluruh tombol Mimic diizinkan aktif untuk penyelesaian manual tanpa berpindah mode (selama POWER ON aktif).
  // Selama POWER ON mati (OFF), tombol panel tidak mendapat arus kontrol sehingga tidak dapat digunakan.
  const isControlsLocked = (panelState.isAuto && panelState.isRunning && !panelState.isPaused) || !panelState.isPowerOn;

  // Interlock Pintu Mixer Buka vs Tutup: keduanya tidak boleh ON bersamaan, dan animasi buka mengikuti solenoid bertahap (OFF saat jeda/diam)
  const isAnyOpenSolenoidActive =
    !!panelState.mixerDoor1OpenActive ||
    !!panelState.mixerDoor2OpenActive ||
    !!panelState.mixerDoor3OpenActive;

  const isDoorActivelyClosing =
    !!panelState.mixerDoorClosingActive ||
    (!!hwButtons.mixer_tutup && !hwButtons.mixer_buka);

  const isStagedOrOpened =
    !!panelState.mixerDoorStateText?.startsWith("PHASE") ||
    !!panelState.mixerDoorStateText?.startsWith("JEDA") ||
    panelState.mixerDoorStateText === "OPENED";

  const isMixerDoorOpening =
    !isDoorActivelyClosing && (
      isStagedOrOpened
        ? isAnyOpenSolenoidActive
        : (isAnyOpenSolenoidActive || (!!hwButtons.mixer_buka && (panelState.mixerDoorPercent || 0) < 100))
    );

  const isMixerDoorClosing = isDoorActivelyClosing && !isAnyOpenSolenoidActive && !hwButtons.mixer_buka;
  const isDinamoPintuActive = isMixerDoorOpening || isMixerDoorClosing;

  const doorOpenStatusTag = isMixerDoorOpening
    ? `BUKA ${Math.round(panelState.mixerDoorPercent || 0)}%`
    : panelState.mixerDoorPercent > 0 && panelState.mixerDoorPercent < 100 && !isMixerDoorClosing
      ? `JEDA ${Math.round(panelState.mixerDoorPercent)}%`
      : undefined;

  const doorCloseStatusTag = isMixerDoorClosing
    ? `TUTUP ${Math.round(panelState.mixerDoorPercent || 0)}%`
    : undefined;

  // Silo selector switch mengikuti status aktual screwSemenActive (berkedip ON-OFF saat jogging) dan wajib OFF saat Dump Semen ON
  const isDumpSemenActive =
    !!panelState.gateSemenHopperOpen || !!panelState.gateSemen2HopperOpen || !!hwButtons.dump_semen || !!hwButtons.dump_semen_2;
  const isSemenFlowing = !!panelState.screwSemenActive && !isDumpSemenActive;

  const isBottomConveyorLit =
    !!panelState.conveyorBottomActive &&
    (!!panelState.isTelegramUtilityActive ||
      !(panelState.isAuto && ((!panelState.isRunning && !panelState.isPaused) || panelState.productionState === "COMPLETE")));

  const formatJogTag = (key: string): string | undefined => {
    if (panelState.isPaused) return undefined;
    const phase = panelState.jogPhases?.[key];
    if (!phase || phase === "done" || phase === "fast") return undefined;
    if (phase === "jeda") return "JEDA";
    if (phase === "jog_on") return "JOG ON";
    if (phase === "jog_off") return "JOG OFF";
    return undefined;
  };

  return (
    <div className="w-full h-full min-h-screen bg-slate-900 flex flex-col items-center justify-center p-2 sm:p-4 select-none overflow-auto">
      {/* Top Dual-Monitor & Telemetry Utility Bar */}
      <div className="w-full max-w-[1280px] flex flex-wrap items-center justify-between gap-2 mb-2 px-2 py-1.5 rounded-lg bg-slate-950/90 border border-slate-700/80 text-slate-200">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs font-mono font-bold text-cyan-300">
            <Radio size={14} className="text-emerald-400 animate-pulse" />
            <span>LAYAR 2 · MIMIC CONTROL PANEL</span>
          </div>
          <span className="text-slate-600">|</span>
          <div className="flex items-center gap-1 bg-slate-900 border border-slate-700 rounded p-0.5">
            {(["MANUAL", "SEMI_AUTO", "AUTO"] as const).map((m) => {
              const isCurrentMode = panelState.isAuto ? m === "AUTO" : (panelState.batchingMode || "MANUAL") === m;
              return (
                <button
                  key={m}
                  type="button"
                  disabled={panelState.isRunning && panelState.isAuto && m !== "AUTO"}
                  onClick={() => sendModeChange(m)}
                  className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold cursor-pointer transition-colors ${
                    isCurrentMode
                      ? m === "AUTO"
                        ? "bg-emerald-600 text-white"
                        : m === "SEMI_AUTO"
                          ? "bg-amber-600 text-white"
                          : "bg-cyan-600 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {m === "SEMI_AUTO" ? "SEMI" : m}
                </button>
              );
            })}
          </div>
          {!panelState.isAuto && panelState.batchingMode !== "SEMI_AUTO" && (
            <button
              type="button"
              onClick={() => setManualJogMode((p) => !p)}
              title="Aktifkan mode Pulsa Jogging pada tombol material saat mode MANUAL"
              className={`px-2 py-1 rounded text-[10px] font-mono font-bold border cursor-pointer transition-colors ${
                manualJogMode
                  ? "bg-amber-500 text-slate-950 border-amber-300 shadow-[0_0_10px_rgba(245,158,11,0.7)]"
                  : "bg-slate-900 text-slate-400 border-slate-700 hover:text-white"
              }`}
            >
              JOG TOMBOL: {manualJogMode ? "PULSA ON" : "TOGGLE"}
            </button>
          )}
          <span className="text-slate-600 hidden sm:inline">|</span>
          <span className="text-[11px] font-mono text-slate-400 hidden sm:inline">
            SYNC: <strong className="text-emerald-400">{lastSignalSource}</strong>
          </span>
        </div>

        <div className="flex items-center gap-2">
          {isElectron && displays.length > 1 && (
            <div className="flex items-center gap-1">
              {displays.map((d, idx) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => (window as any).electronAPI?.moveMimicToDisplay(d.id)}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-cyan-900/60 border border-slate-700 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Monitor size={12} className="text-cyan-400" />
                  <span>Layar {idx + 1}</span>
                </button>
              ))}
            </div>
          )}

          {isElectron && (
            <button
              type="button"
              onClick={() => {
                (window as any).electronAPI?.toggleMimicFullscreen();
                setIsFullscreen((p) => !p);
              }}
              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              {isFullscreen ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
              <span>{isFullscreen ? "Windowed" : "Fullscreen"}</span>
            </button>
          )}

          {isEmbedded && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1 rounded bg-rose-900/80 hover:bg-rose-700 border border-rose-600 text-[11px] font-bold text-white flex items-center gap-1 cursor-pointer"
            >
              <X size={13} />
              <span>Tutup Panel</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Brushed-Aluminum Industrial Mimic Panel Chassis */}
      <div
        className="w-full max-w-[1280px] rounded-[18px] border-[3px] border-slate-500 p-4 sm:p-6 relative shadow-[0_24px_60px_rgba(0,0,0,0.75),inset_0_2px_4px_rgba(255,255,255,0.9)]"
        style={{
          background:
            "repeating-linear-gradient(0deg, rgba(255,255,255,0.06) 0px, rgba(255,255,255,0.06) 1px, transparent 1px, transparent 3px), linear-gradient(135deg, #d8dfe7 0%, #eef2f6 26%, #bfc8d3 54%, #e6ebf1 78%, #b7c1cc 100%)",
        }}
      >
        {/* 4 Corner Phillips Screws */}
        <CornerScrew className="absolute top-3 left-3" />
        <CornerScrew className="absolute top-3 right-3" />
        <CornerScrew className="absolute bottom-3 left-3" />
        <CornerScrew className="absolute bottom-3 right-3" />

        {/* Blue Metallic Header Plaque ("CONTROL PANEL") */}
        <div className="flex justify-center mb-4">
          <div className="w-full max-w-[760px] h-11 sm:h-12 rounded-full border-2 border-slate-300 shadow-[0_4px_12px_rgba(15,23,42,0.45),inset_0_2px_3px_rgba(255,255,255,0.55)] bg-gradient-to-b from-[#1e5cb3] via-[#0b3a82] to-[#062356] flex items-center justify-center gap-4 px-8 relative overflow-hidden">
            <div className="absolute top-0 left-4 right-4 h-[42%] bg-gradient-to-b from-white/30 to-transparent rounded-t-full pointer-events-none" />
            <div className="flex-1 h-[2px] bg-white/80 rounded-full z-10" />
            <h1 className="text-lg sm:text-2xl font-black tracking-[0.12em] text-white uppercase drop-shadow-[0_2px_3px_rgba(0,0,0,0.65)] z-10 whitespace-nowrap">
              CONTROL PANEL
            </h1>
            <div className="flex-1 h-[2px] bg-white/80 rounded-full z-10" />
          </div>
        </div>

        {/* 4-Row Industrial Grid Matching Reference Image */}
        <div className="flex flex-col gap-3">
          {/* ROW 1: PASIR 1, PASIR 2, BATU 1, BATU 2, TIMBANG AIR, DUMP AIR, DUMP SEMEN 1, DUMP SEMEN 2 */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
            <IndustrialPushButton
              label="PASIR 1"
              color="green"
              active={panelState.gatePasir1SiloOpen}
              hwActive={!!hwButtons.pasir1}
              disabled={isControlsLocked}
              momentary={false}
              statusTag={formatJogTag("pasir1")}
              onPressStart={() => triggerManualDosingAction("pasir1", "Pasir 1")}
              onPressEnd={() => dispatchDeviceAction("pasir1", false)}
              onToggle={() => triggerManualDosingAction("pasir1", "Pasir 1")}
            />
            <IndustrialPushButton
              label="PASIR 2"
              color="green"
              active={panelState.gatePasir2SiloOpen}
              hwActive={!!hwButtons.pasir2}
              disabled={isControlsLocked}
              momentary={false}
              statusTag={formatJogTag("pasir2")}
              onPressStart={() => triggerManualDosingAction("pasir2", "Pasir 2")}
              onPressEnd={() => dispatchDeviceAction("pasir2", false)}
              onToggle={() => triggerManualDosingAction("pasir2", "Pasir 2")}
            />
            <IndustrialPushButton
              label="BATU 1"
              color="green"
              active={panelState.gateBatu1SiloOpen}
              hwActive={!!hwButtons.batu1}
              disabled={isControlsLocked}
              momentary={false}
              statusTag={formatJogTag("batu1")}
              onPressStart={() => triggerManualDosingAction("batu1", "Batu 1")}
              onPressEnd={() => dispatchDeviceAction("batu1", false)}
              onToggle={() => triggerManualDosingAction("batu1", "Batu 1")}
            />
            <IndustrialPushButton
              label="BATU 2"
              color="green"
              active={panelState.gateBatu2SiloOpen}
              hwActive={!!hwButtons.batu2}
              disabled={isControlsLocked}
              momentary={false}
              statusTag={formatJogTag("batu2")}
              onPressStart={() => triggerManualDosingAction("batu2", "Batu 2")}
              onPressEnd={() => dispatchDeviceAction("batu2", false)}
              onToggle={() => triggerManualDosingAction("batu2", "Batu 2")}
            />
            <IndustrialPushButton
              label="TIMBANG AIR"
              color="green"
              active={panelState.valveWaterActive}
              hwActive={!!hwButtons.air}
              disabled={isControlsLocked}
              momentary={false}
              statusTag={formatJogTag("air")}
              onPressStart={() => triggerManualDosingAction("valveIsiAir", "Air")}
              onPressEnd={() => dispatchDeviceAction("valveIsiAir", false)}
              onToggle={() => triggerManualDosingAction("valveIsiAir", "Air")}
            />
            <IndustrialRotarySwitch
              label="DUMP AIR"
              active={panelState.gateWaterHopperOpen}
              hwActive={!!hwButtons.dump_air}
              disabled={isControlsLocked}
              onToggle={() => dispatchDeviceAction("dischargeAir")}
            />
            <IndustrialRotarySwitch
              label="DUMP SEMEN 1"
              active={panelState.gateSemenHopperOpen}
              hwActive={!!hwButtons.dump_semen}
              disabled={isControlsLocked}
              onToggle={() => dispatchDeviceAction("dischargeSemen")}
            />
            <IndustrialRotarySwitch
              label="DUMP SEMEN 2"
              active={!!panelState.gateSemen2HopperOpen}
              hwActive={!!hwButtons.dump_semen_2}
              disabled={isControlsLocked}
              onToggle={() => dispatchDeviceAction("dischargeSemen2")}
            />
          </div>

          {/* ROW 2: DUMP PASIR 1, DUMP PASIR 2, DUMP BATU 1, DUMP BATU 2, KOMPRESOR, DINAMO MIXER, PINTU MIXER BUKA, PINTU MIXER TUTUP */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
            <IndustrialPushButton
              label="DUMP PASIR 1"
              color="red"
              active={panelState.gatePasirHopperOpen}
              hwActive={!!hwButtons.dump_pasir}
              disabled={isControlsLocked}
              momentary={false}
              onPressStart={() => dispatchDeviceAction("dischargePasir", true)}
              onPressEnd={() => dispatchDeviceAction("dischargePasir", false)}
              onToggle={() => dispatchDeviceAction("dischargePasir")}
            />
            <IndustrialPushButton
              label="DUMP PASIR 2"
              color="red"
              active={!!panelState.gatePasir2HopperOpen}
              hwActive={!!hwButtons.dump_pasir_2}
              disabled={isControlsLocked}
              momentary={false}
              onPressStart={() => dispatchDeviceAction("dischargePasir2", true)}
              onPressEnd={() => dispatchDeviceAction("dischargePasir2", false)}
              onToggle={() => dispatchDeviceAction("dischargePasir2")}
            />
            <IndustrialPushButton
              label="DUMP BATU 1"
              color="red"
              active={panelState.gateBatuHopperOpen}
              hwActive={!!hwButtons.dump_batu}
              disabled={isControlsLocked}
              momentary={false}
              onPressStart={() => dispatchDeviceAction("dischargeBatu", true)}
              onPressEnd={() => dispatchDeviceAction("dischargeBatu", false)}
              onToggle={() => dispatchDeviceAction("dischargeBatu")}
            />
            <IndustrialPushButton
              label="DUMP BATU 2"
              color="red"
              active={!!panelState.gateBatu2HopperOpen}
              hwActive={!!hwButtons.dump_batu_2}
              disabled={isControlsLocked}
              momentary={false}
              onPressStart={() => dispatchDeviceAction("dischargeBatu2", true)}
              onPressEnd={() => dispatchDeviceAction("dischargeBatu2", false)}
              onToggle={() => dispatchDeviceAction("dischargeBatu2")}
            />
            <IndustrialPushButton
              label="KOMPRESOR"
              color="yellow"
              active={panelState.compressorActive || panelState.mixerShaftActive}
              hwActive={!!hwButtons.compressor || !!hwButtons.mixer}
              disabled={isControlsLocked}
              momentary={false}
              onPressStart={() => dispatchDeviceAction("compressor")}
              onToggle={() => dispatchDeviceAction("compressor")}
            />
            <IndustrialPushButton
              label="DINAMO MIXER"
              color="yellow"
              active={panelState.mixerShaftActive}
              hwActive={!!hwButtons.mixer}
              disabled={isControlsLocked}
              momentary={false}
              onPressStart={() => dispatchDeviceAction("mixer")}
              onToggle={() => dispatchDeviceAction("mixer")}
            />
            <IndustrialRotarySwitch
              label="PINTU MIXER BUKA"
              active={isMixerDoorOpening}
              hwActive={!isDoorActivelyClosing && (isStagedOrOpened ? isAnyOpenSolenoidActive : (!!hwButtons.mixer_buka && (panelState.mixerDoorPercent || 0) < 100))}
              disabled={isControlsLocked}
              statusTag={doorOpenStatusTag}
              momentary={!panelState.isAuto}
              onPressStart={() => dispatchDeviceAction("mixerDoorOpen", true)}
              onPressEnd={() => dispatchDeviceAction("mixerDoorOpen", false)}
              onToggle={() => dispatchDeviceAction("mixerDoorOpen")}
            />
            <IndustrialRotarySwitch
              label="PINTU MIXER TUTUP"
              active={isMixerDoorClosing}
              hwActive={!isMixerDoorOpening && !!hwButtons.mixer_tutup}
              disabled={isControlsLocked}
              statusTag={doorCloseStatusTag}
              momentary={!panelState.isAuto}
              onPressStart={() => dispatchDeviceAction("mixerDoorClose", true)}
              onPressEnd={() => dispatchDeviceAction("mixerDoorClose", false)}
              onToggle={() => dispatchDeviceAction("mixerDoorClose", true)}
            />
          </div>

          {/* ROW 3: SILO 1..6, KONVEYOR ATAS, KONVEYOR BAWAH */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
            {[1, 2, 3, 4, 5, 6].map((siloNum) => {
              const isSelectedSilo = activeSiloNum === siloNum;
              const semenJogPhase = panelState.jogPhases?.semen;
              const isSemenJogPaused = !panelState.isPaused && (semenJogPhase === "jeda" || semenJogPhase === "jog_off");
              const isSemenJogPulsingOn = !panelState.isPaused && semenJogPhase === "jog_on";
              const isSiloOn =
                !isDumpSemenActive &&
                !isSemenJogPaused && (
                  (isSemenFlowing && isSelectedSilo) ||
                  (isSemenJogPulsingOn && isSelectedSilo) ||
                  !!hwButtons[`silo${siloNum}`] ||
                  (!!hwButtons.semen && isSelectedSilo)
                );
              const isSiloHwActive =
                !isDumpSemenActive &&
                !isSemenJogPaused &&
                !!hwButtons[`silo${siloNum}`];
              return (
                <IndustrialRotarySwitch
                  key={siloNum}
                  label={`SILO ${siloNum}`}
                  active={isSiloOn}
                  hwActive={isSiloHwActive}
                  disabled={isControlsLocked}
                  statusTag={isSelectedSilo && !isDumpSemenActive ? formatJogTag("semen") : undefined}
                  onToggle={() => {
                    triggerManualDosingAction(`silo${siloNum}`, "Semen", siloNum);
                  }}
                />
              );
            })}
            <IndustrialRotarySwitch
              label="KONVEYOR ATAS"
              active={panelState.conveyorUpperActive}
              hwActive={!!hwButtons.conveyor_atas}
              disabled={isControlsLocked}
              onToggle={() => dispatchDeviceAction("conveyorUpper")}
            />
            <IndustrialRotarySwitch
              label="KONVEYOR BAWAH"
              active={isBottomConveyorLit}
              hwActive={!!hwButtons.conveyor_bawah}
              disabled={isControlsLocked}
              onToggle={() => dispatchDeviceAction("conveyorBottom")}
            />
          </div>

          {/* ROW 4: DINAMO PINTU MIXER, VIBRO PASIR, ADDITIVE IN, ADDITIVE OUT, KLAKSON, POWER ON */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <IndustrialPushButton
              label="DINAMO PINTU MIXER"
              color="green"
              active={isDinamoPintuActive}
              hwActive={!!hwButtons.mixer_buka || !!hwButtons.mixer_tutup}
              disabled={isControlsLocked}
              momentary={false}
              statusTag={doorOpenStatusTag || doorCloseStatusTag}
              onPressStart={() => dispatchDeviceAction("mixerDischargeGate")}
              onToggle={() => dispatchDeviceAction("mixerDischargeGate")}
            />
            <IndustrialPushButton
              label="VIBRO PASIR"
              color="green"
              active={panelState.vibratorActive}
              hwActive={!!hwButtons.vibrator}
              disabled={isControlsLocked}
              momentary={false}
              onPressStart={() => dispatchDeviceAction("vibrator", true)}
              onPressEnd={() => dispatchDeviceAction("vibrator", false)}
              onToggle={() => dispatchDeviceAction("vibrator")}
            />
            <IndustrialPushButton
              label="ADDITIVE IN"
              color="blue"
              active={panelState.admixInActive}
              hwActive={!!hwButtons.admix || !!hwButtons.admix_in}
              disabled={isControlsLocked}
              momentary={false}
              onPressStart={() => dispatchDeviceAction("admixIn", true)}
              onPressEnd={() => dispatchDeviceAction("admixIn", false)}
              onToggle={() => dispatchDeviceAction("admixIn")}
            />
            <IndustrialPushButton
              label="ADDITIVE OUT"
              color="blue"
              active={panelState.admixOutActive}
              hwActive={!!hwButtons.admix_out}
              disabled={isControlsLocked}
              momentary={false}
              onPressStart={() => dispatchDeviceAction("admixOut", true)}
              onPressEnd={() => dispatchDeviceAction("admixOut", false)}
              onToggle={() => dispatchDeviceAction("admixOut")}
            />
            <IndustrialPushButton
              label="KLAKSON"
              color="blue"
              icon="horn"
              active={panelState.klaksonActive}
              hwActive={!!hwButtons.klakson}
              disabled={isControlsLocked}
              momentary={false}
              onPressStart={() => dispatchDeviceAction("klakson", true)}
              onPressEnd={() => dispatchDeviceAction("klakson", false)}
              onToggle={() => dispatchDeviceAction("klakson")}
            />
            <IndustrialPushButton
              label="POWER ON"
              color="green"
              icon="power"
              active={!!panelState.isPowerOn}
              hwActive={!!hwButtons.power}
              disabled={false}
              momentary={false}
              onPressStart={handlePowerToggle}
              onToggle={handlePowerToggle}
            />
          </div>
        </div>

        {/* Live Scale Weights Readout Strip at Bottom of Panel */}
        {panelState.scales && (
          <div className="mt-3 pt-2.5 border-t border-slate-500/50 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-mono">
            {[
              { name: "TIMBANGAN PASIR", data: panelState.scales.pasir },
              { name: "TIMBANGAN BATU", data: panelState.scales.batu },
              { name: "TIMBANGAN SEMEN", data: panelState.scales.semen },
              { name: "AIR (WATER)", data: panelState.scales.air },
            ].map((item) => (
              <div
                key={item.name}
                className="bg-slate-900/90 border border-slate-700 rounded-md px-3 py-1.5 flex items-center justify-between text-xs shadow-inner"
              >
                <span className="text-slate-400 font-bold text-[10px]">{item.name}</span>
                <span className="text-cyan-300 font-black tabular-nums">
                  {(item.data?.actual ?? 0).toFixed(0)} / {(item.data?.target ?? 0).toFixed(0)} kg
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
