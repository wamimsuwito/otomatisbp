import React, { useState, useEffect, useMemo } from "react";
import { motion } from "motion/react";
import {
  Cpu,
  Clock,
  Save,
  CheckCircle,
  AlertTriangle,
  RefreshCw,
  Terminal,
  Download,
  Flame,
  Cable,
  Server,
  ExternalLink,
  Volume2,
  PowerOff,
  Search
} from "lucide-react";
import {
  webSerialService,
  SerialStatus,
  DEFAULT_ARDUINO_COM_PORT,
  getSavedArduinoSerialConfig
} from "../../lib/webSerial";
import {
  scaleIndicatorService,
  ScaleChannel,
  ScaleChannelState,
  DetectedComPort,
  normalizeScaleChannelKey
} from "../../lib/scaleIndicatorService";

export interface SerialConfig {
  port: string;
  baudRate: string;
  dataBits: string;
  parity: string;
  stopBits: string;
}

export interface ComPortSettings {
  pasir: SerialConfig;
  batu: SerialConfig;
  semen: SerialConfig;
  airAditif: SerialConfig;
  arduino: SerialConfig;
}

const DEFAULT_SETTINGS: ComPortSettings = {
  pasir: { port: "COM3", baudRate: "9600", dataBits: "8", parity: "None", stopBits: "1" },
  batu: { port: "COM4", baudRate: "9600", dataBits: "8", parity: "None", stopBits: "1" },
  semen: { port: "COM5", baudRate: "9600", dataBits: "8", parity: "None", stopBits: "1" },
  airAditif: { port: "COM6", baudRate: "9600", dataBits: "8", parity: "None", stopBits: "1" },
  arduino: { port: DEFAULT_ARDUINO_COM_PORT, baudRate: "115200", dataBits: "8", parity: "None", stopBits: "1" }
};

const BASE_PORT_OPTIONS = [
  ...Array.from({ length: 60 }, (_, idx) => `COM${idx + 1}`),
  "/dev/ttyUSB0", "/dev/ttyUSB1", "/dev/ttyS0", "/dev/ttyS1", "DISCONNECTED"
];
const BAUD_OPTIONS = ["1200", "2400", "4800", "9600", "19200", "38400", "57600", "115200"];
const DATABITS_OPTIONS = ["7", "8"];
const PARITY_OPTIONS = ["None", "Even", "Odd"];
const STOPBITS_OPTIONS = ["1", "2"];

export const SettingComPort: React.FC = () => {
  const [settings, setSettings] = useState<ComPortSettings>(() => {
    const migratedArduino = getSavedArduinoSerialConfig();
    const saved = localStorage.getItem("batching_plant_com_settings");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return {
          ...DEFAULT_SETTINGS,
          ...parsed,
          arduino: {
            ...DEFAULT_SETTINGS.arduino,
            ...(parsed?.arduino || {}),
            port: parsed?.arduino?.port || migratedArduino.port,
            baudRate: String(parsed?.arduino?.baudRate || migratedArduino.baudRate)
          }
        };
      } catch {
        return DEFAULT_SETTINGS;
      }
    }
    return DEFAULT_SETTINGS;
  });

  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [serialStatus, setSerialStatus] = useState<SerialStatus>(() => webSerialService.getStatus());
  const [scaleStates, setScaleStates] = useState<Record<ScaleChannel, ScaleChannelState>>(() =>
    scaleIndicatorService.getSnapshot()
  );
  const [detectedPorts, setDetectedPorts] = useState<DetectedComPort[]>([]);
  const [isScanningPorts, setIsScanningPorts] = useState(false);
  const [isConnectingAllScales, setIsConnectingAllScales] = useState(false);
  const [realLogs, setRealLogs] = useState<string[]>([]);
  const [isSupported, setIsSupported] = useState(false);
  const [isElectronScaleNative, setIsElectronScaleNative] = useState(false);
  const [batchingPlantMode, setBatchingPlantMode] = useState<string>(
    () => localStorage.getItem("batching_plant_mode") || "SYSTEM_1"
  );
  const isSystem2 = batchingPlantMode === "SYSTEM_2";

  const [consoleLogs, setConsoleLogs] = useState<string[]>([
    "INITIALIZING PCIe RS-232 DB9 & SERIAL PORT SUBSYSTEM...",
    `READY FOR ${localStorage.getItem("batching_plant_mode") === "SYSTEM_2" ? "3x" : "4x"} GSC SGW-3015s INDICATORS + KONTROLER...`
  ]);

  const isInIframe = typeof window !== "undefined" && window.self !== window.top;

  const portOptions = useMemo(() => {
    const set = new Set<string>(BASE_PORT_OPTIONS);
    detectedPorts.forEach((p) => {
      if (p.path) set.add(p.path);
    });
    (Object.values(settings) as SerialConfig[]).forEach((cfg) => {
      if (cfg?.port) set.add(cfg.port);
    });
    return Array.from(set);
  }, [detectedPorts, settings]);

  const scanSystemComPorts = async () => {
    setIsScanningPorts(true);
    try {
      const res = await scaleIndicatorService.listAvailablePorts();
      if (res.supported) {
        setDetectedPorts(res.ports);
        const summary = res.ports.length > 0
          ? res.ports.map((p) => `${p.path} (${p.friendlyName})`).join(" | ")
          : "Tidak ada port COM terdeteksi";
        setRealLogs((prev) => [
          ...prev.slice(-30),
          `[${new Date().toLocaleTimeString()}] [PCIe SCAN] ${summary}`
        ]);
      } else {
        setRealLogs((prev) => [
          ...prev.slice(-30),
          `[${new Date().toLocaleTimeString()}] [SCAN] Berjalan di Browser — gunakan tombol Konek tiap indikator (atau jalankan Electron Desktop untuk scan otomatis COM PCIe).`
        ]);
      }
    } finally {
      setIsScanningPorts(false);
    }
  };

  useEffect(() => {
    setIsSupported(webSerialService.isSupported());
    setIsElectronScaleNative(scaleIndicatorService.isElectronNativeSupported());

    const handleStatusChange = (status: SerialStatus) => {
      setSerialStatus(status);
    };

    const handleNewLog = (msg: string) => {
      setRealLogs((prev) => [...prev.slice(-30), msg]);
    };

    webSerialService.registerStatusCallback(handleStatusChange);
    webSerialService.registerLogCallback(handleNewLog);

    const unsubScaleStatus = scaleIndicatorService.subscribeStatus((snap) => {
      setScaleStates(snap);
    });
    const unsubScaleLog = scaleIndicatorService.subscribeLog((msg) => {
      setRealLogs((prev) => [...prev.slice(-30), msg]);
    });

    if (scaleIndicatorService.isElectronNativeSupported()) {
      scanSystemComPorts();
    }

    const handleModeSync = () => {
      setBatchingPlantMode(localStorage.getItem("batching_plant_mode") || "SYSTEM_1");
    };
    window.addEventListener("storage", handleModeSync);
    window.addEventListener("batching_plant_mode_updated", handleModeSync);

    return () => {
      webSerialService.unregisterStatusCallback(handleStatusChange);
      webSerialService.unregisterLogCallback(handleNewLog);
      unsubScaleStatus();
      unsubScaleLog();
      window.removeEventListener("storage", handleModeSync);
      window.removeEventListener("batching_plant_mode_updated", handleModeSync);
    };
  }, []);

  useEffect(() => {
    if (realLogs.length > 0) {
      setConsoleLogs(realLogs);
    } else {
      const activePorts = (
        isSystem2
          ? [settings.pasir.port, settings.semen.port, settings.airAditif.port, settings.arduino.port]
          : [settings.pasir.port, settings.batu.port, settings.semen.port, settings.airAditif.port, settings.arduino.port]
      ).filter((p) => p !== "DISCONNECTED");

      const baseLogs = [
        `[${new Date().toLocaleTimeString()}] MODEL INDIKATOR: GSC SGW-3015s (RS-232 DB9 via PCI Express)`,
        `[${new Date().toLocaleTimeString()}] KONFIGURASI PORT AKTIF: ${activePorts.join(", ")}`,
        `[${new Date().toLocaleTimeString()}] ${isSystem2 ? "TIMBANGAN AGGREGATE" : "PASIR"} -> ${settings.pasir.port} (${settings.pasir.baudRate} ${settings.pasir.dataBits}${settings.pasir.parity[0]}${settings.pasir.stopBits})`,
        ...(isSystem2
          ? []
          : [`[${new Date().toLocaleTimeString()}] BATU -> ${settings.batu.port} (${settings.batu.baudRate} ${settings.batu.dataBits}${settings.batu.parity[0]}${settings.batu.stopBits})`]),
        `[${new Date().toLocaleTimeString()}] SEMEN -> ${settings.semen.port} (${settings.semen.baudRate} ${settings.semen.dataBits}${settings.semen.parity[0]}${settings.semen.stopBits})`,
        `[${new Date().toLocaleTimeString()}] AIR -> ${settings.airAditif.port} (${settings.airAditif.baudRate} ${settings.airAditif.dataBits}${settings.airAditif.parity[0]}${settings.airAditif.stopBits})`,
        `[${new Date().toLocaleTimeString()}] KONTROLER -> ${settings.arduino.port} (${settings.arduino.baudRate} bps)`
      ];
      setConsoleLogs(baseLogs);
    }
  }, [settings, serialStatus, realLogs, isSystem2]);

  const handleChange = (
    key: keyof ComPortSettings,
    field: keyof SerialConfig,
    value: string
  ) => {
    setSettings((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        [field]: value
      }
    }));
  };

  const buildEffectiveSettings = (): ComPortSettings =>
    isSystem2
      ? {
          ...settings,
          batu: { ...settings.batu, port: "DISCONNECTED" }
        }
      : settings;

  const handleSave = () => {
    setIsSaving(true);
    setTimeout(async () => {
      localStorage.setItem("batching_plant_com_settings", JSON.stringify(settings));
      window.dispatchEvent(new Event("hmi_com_settings_updated"));

      if (scaleIndicatorService.isElectronNativeSupported()) {
        if (isSystem2) {
          await scaleIndicatorService.disconnectChannel("batu").catch(() => {});
        }
        await scaleIndicatorService.connectAll(buildEffectiveSettings());
      }

      if (webSerialService.isElectronNativeActive()) {
        if (settings.arduino.port === "DISCONNECTED") {
          await webSerialService.disconnect().catch(() => {});
        } else {
          await webSerialService
            .connect(parseInt(settings.arduino.baudRate, 10) || 115200, settings.arduino.port)
            .catch(() => {});
        }
      }

      setIsSaving(false);
      setSaveSuccess(true);
      setRealLogs((prev) => [
        ...prev.slice(-28),
        `[${new Date().toLocaleTimeString()}] Konfigurasi COM PCIe DB9 (${isSystem2 ? "3x" : "4x"} GSC SGW-3015s) & Kontroler (${settings.arduino.port}) berhasil disimpan.`
      ]);

      setTimeout(() => {
        setSaveSuccess(false);
      }, 3000);
    }, 350);
  };

  const handleConnectAllScales = async () => {
    setIsConnectingAllScales(true);
    try {
      localStorage.setItem("batching_plant_com_settings", JSON.stringify(settings));
      if (isSystem2) {
        await scaleIndicatorService.disconnectChannel("batu").catch(() => {});
      }
      await scaleIndicatorService.connectAll(buildEffectiveSettings());
    } finally {
      setIsConnectingAllScales(false);
    }
  };

  const handleDisconnectAllScales = async () => {
    setIsConnectingAllScales(true);
    try {
      await scaleIndicatorService.disconnectAll();
    } finally {
      setIsConnectingAllScales(false);
    }
  };

  const handleExportJSON = () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(settings, null, 2));
    const downloadAnchor = document.createElement("a");
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", "com-settings.json");
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();

    setRealLogs((prev) => [
      ...prev.slice(-29),
      `[${new Date().toLocaleTimeString()}] CONFIGURATION EXPORTED TO 'com-settings.json' FILE`
    ]);
  };

  const isPortEnabled = (port: string) => port !== "DISCONNECTED";

  const anyScaleConnected = (
    isSystem2 ? (["pasir", "semen", "air"] as ScaleChannel[]) : (["pasir", "batu", "semen", "air"] as ScaleChannel[])
  ).some((ch) => scaleStates[ch]?.status === "CONNECTED");

  const statusSummary = [
    { label: isSystem2 ? "AGGREGATE" : "PASIR", port: settings.pasir.port, st: scaleStates.pasir },
    ...(isSystem2 ? [] : [{ label: "BATU", port: settings.batu.port, st: scaleStates.batu }]),
    { label: "SEMEN", port: settings.semen.port, st: scaleStates.semen },
    { label: "AIR", port: settings.airAditif.port, st: scaleStates.air },
    {
      label: "KONTROLER",
      port: settings.arduino.port,
      isArduino: true,
      active: serialStatus === "CONNECTED"
    }
  ].map((item: any) => {
    const active = item.isArduino ? item.active : item.st?.status === "CONNECTED";
    const isErr = !item.isArduino && item.st?.status === "ERROR";
    return (
      <span key={item.label} className="px-2 flex items-center gap-1.5 shrink-0">
        <span
          className={`w-2 h-2 rounded-full ${
            active ? "bg-emerald-400 animate-pulse" : isErr ? "bg-amber-400" : "bg-rose-500"
          }`}
        />
        <span className="font-sans font-bold text-slate-300 text-[10px]">{item.label}:</span>
        <span
          className={`font-mono font-black text-[10px] ${
            active ? "text-emerald-400" : isErr ? "text-amber-400" : "text-rose-400"
          }`}
        >
          {item.isArduino
            ? active
              ? `${item.port} (ON)`
              : "OFF"
            : active
            ? `${item.port} (${
                item.st?.channel === "pasir" || item.st?.channel === "batu"
                  ? Math.round(item.st.weight)
                  : item.st.weight.toFixed(1)
              } kg)`
            : isErr
            ? `${item.port} (ERR)`
            : `${item.port} (OFF)`}
        </span>
      </span>
    );
  });

  return (
    <div id="setting-com-port-root" className="flex-1 flex flex-col gap-3.5 min-h-0 overflow-y-auto pr-1">
      {/* Title & Description Header */}
      <div className="bg-[#0b1329]/80 border border-[#1e293b]/70 rounded-[6px] p-4 shrink-0 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-cyan-950/40 border border-cyan-800/40 rounded-[5px] text-[#00e5ff] shadow-[0_0_10px_rgba(0,229,255,0.15)]">
              <Cable size={18} className="animate-pulse" />
            </div>
            <div>
              <h4 className="text-sm font-sans font-black tracking-widest text-white uppercase">
                SETTING INTERFACE SERIAL COM &amp; PORT (PCIe DB9 + USB)
              </h4>
              <p className="text-[9.5px] font-mono text-cyan-400 uppercase tracking-wider mt-0.5">
                {isSystem2 ? "3x" : "4x"} Indikator Timbangan GSC SGW-3015s (RS-232 DB9 PCI Express) &amp; Kontroler (27 Relai)
              </p>
            </div>
          </div>
          <div className="flex gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportJSON}
              className="px-3 py-1.5 bg-[#0b1c2b] border border-cyan-800/60 hover:border-cyan-400/90 text-cyan-400 font-mono text-[9.5px] font-bold uppercase rounded-[4px] flex items-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer"
            >
              <Download size={12} />
              <span>Export JSON</span>
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="px-4 py-1.5 bg-[#00e5ff] text-[#070b13] font-sans text-[10px] font-black uppercase rounded-[4px] flex items-center gap-1.5 transition-all hover:bg-[#33f0ff] active:scale-[0.98] cursor-pointer"
            >
              {isSaving ? <RefreshCw size={12} className="animate-spin" /> : <Save size={12} />}
              <span>{isSaving ? "Menyimpan..." : "Simpan Config"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Grid Layout for Configuring Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 min-h-0 shrink-0">
        {/* Section 1: 4 Material Indicator Rows (Left & Center Panel) */}
        <div className="lg:col-span-2 flex flex-col gap-3">
          <div className="bg-[#0b1329]/80 border border-[#1e293b]/70 rounded-[6px] p-4 flex-1 flex flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-cyan-400 border-b border-slate-800/80 pb-2 mb-3">
                <div className="flex items-center gap-2">
                  <Server size={14} />
                  <span className="text-[11px] font-sans font-black uppercase tracking-wider">
                    SECTION 1: {isSystem2 ? "3" : "4"} INDIKATOR GSC SGW-3015s (PCI EXPRESS RS-232 DB9)
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={scanSystemComPorts}
                    disabled={isScanningPorts}
                    className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 border border-cyan-800/60 text-cyan-300 font-mono text-[8.5px] font-bold uppercase rounded flex items-center gap-1 cursor-pointer"
                  >
                    <Search size={10} className={isScanningPorts ? "animate-spin" : ""} />
                    <span>Scan COM PCIe</span>
                  </button>
                  {isElectronScaleNative && (
                    anyScaleConnected ? (
                      <button
                        type="button"
                        disabled={isConnectingAllScales}
                        onClick={handleDisconnectAllScales}
                        className="px-2.5 py-1 bg-rose-950/70 hover:bg-rose-900 border border-rose-500/50 text-rose-300 font-mono text-[8.5px] font-bold uppercase rounded flex items-center gap-1 cursor-pointer"
                      >
                        <PowerOff size={10} />
                        <span>Putus {isSystem2 ? "3" : "4"} Indikator</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isConnectingAllScales}
                        onClick={handleConnectAllScales}
                        className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-mono text-[8.5px] font-bold uppercase rounded flex items-center gap-1 cursor-pointer"
                      >
                        <Cable size={10} />
                        <span>{isConnectingAllScales ? "Menghubungkan..." : `Hubungkan ${isSystem2 ? "3" : "4"} Indikator`}</span>
                      </button>
                    )
                  )}
                </div>
              </div>

              {!isElectronScaleNative && (
                <div className="mb-2.5 p-2 bg-cyan-950/25 border border-cyan-800/40 rounded text-[8.5px] font-mono text-cyan-200 leading-relaxed">
                  Info: Untuk membuka {isSystem2 ? "3" : "4"} port COM kartu PCI Express DB9 sekaligus secara otomatis tanpa dialog browser, jalankan melalui Aplikasi Desktop <b>Electron</b> (`npm run electron:start` / `.exe`). Di mode browser, klik <b>Konek</b> di masing-masing indikator untuk memilih port.
                </div>
              )}

              {detectedPorts.length > 0 && (
                <div className="mb-2.5 px-2.5 py-1.5 bg-slate-950/70 border border-slate-800 rounded flex flex-wrap items-center gap-1.5 text-[8.5px] font-mono text-slate-300">
                  <span className="text-cyan-400 font-bold uppercase">Port PCIe/Serial Terdeteksi:</span>
                  {detectedPorts.map((dp) => (
                    <span key={dp.path} className="px-1.5 py-0.5 bg-cyan-950/60 border border-cyan-800/40 rounded text-cyan-300">
                      {dp.path}
                    </span>
                  ))}
                </div>
              )}

              {/* Rows for GSC SGW-3015s Materials */}
              <div className="space-y-2.5">
                {(isSystem2
                  ? [
                      { key: "pasir", scaleKey: "pasir" as ScaleChannel, label: "TIMBANGAN AGGREGATE (PASIR & BATU)", subtitle: "GSC SGW-3015s · PCIe DB9 CH-1" },
                      { key: "semen", scaleKey: "semen" as ScaleChannel, label: "SEMEN (CEMENT)", subtitle: "GSC SGW-3015s · PCIe DB9 CH-2" },
                      { key: "airAditif", scaleKey: "air" as ScaleChannel, label: "AIR (WATER)", subtitle: "GSC SGW-3015s · PCIe DB9 CH-3" }
                    ]
                  : [
                      { key: "pasir", scaleKey: "pasir" as ScaleChannel, label: "PASIR (SAND)", subtitle: "GSC SGW-3015s · PCIe DB9 CH-1" },
                      { key: "batu", scaleKey: "batu" as ScaleChannel, label: "BATU (STONE AGG)", subtitle: "GSC SGW-3015s · PCIe DB9 CH-2" },
                      { key: "semen", scaleKey: "semen" as ScaleChannel, label: "SEMEN (CEMENT)", subtitle: "GSC SGW-3015s · PCIe DB9 CH-3" },
                      { key: "airAditif", scaleKey: "air" as ScaleChannel, label: "AIR (WATER)", subtitle: "GSC SGW-3015s · PCIe DB9 CH-4" }
                    ]
                ).map((row) => {
                  const mKey = row.key as keyof ComPortSettings;
                  const rowConfig = settings[mKey];
                  const active = isPortEnabled(rowConfig.port);
                  const liveState = scaleStates[row.scaleKey];
                  const isConnectedNow = liveState?.status === "CONNECTED";
                  const isConnectingNow = liveState?.status === "CONNECTING";
                  const isErrorNow = liveState?.status === "ERROR";

                  return (
                    <div
                      key={row.key}
                      className={`p-2.5 rounded-[5px] border transition-all ${
                        isConnectedNow
                          ? "bg-emerald-950/15 border-emerald-700/50"
                          : active
                          ? "bg-slate-900/40 border-slate-800/70 hover:border-cyan-900/60"
                          : "bg-rose-950/5 border-rose-950/40 opacity-70"
                      }`}
                    >
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                        <div className="md:col-span-3 flex flex-col text-left pl-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                isConnectedNow
                                  ? "bg-emerald-400 animate-pulse"
                                  : isConnectingNow
                                  ? "bg-amber-400 animate-pulse"
                                  : isErrorNow
                                  ? "bg-rose-500"
                                  : "bg-slate-600"
                              }`}
                            />
                            <span className={`text-[10px] font-sans font-black uppercase ${active ? "text-slate-200" : "text-slate-500"}`}>
                              {row.label}
                            </span>
                          </div>
                          <span className="text-[8px] font-mono text-cyan-500/80 uppercase">
                            {row.subtitle}
                          </span>
                          <div className="mt-1 flex items-center gap-1.5 font-mono text-[9px]">
                            <span className={`font-black ${isConnectedNow ? "text-emerald-400" : "text-slate-400"}`}>
                              {row.scaleKey === "pasir" || row.scaleKey === "batu"
                                ? `${isConnectedNow ? Math.round(liveState.weight) : 0} kg`
                                : isConnectedNow
                                ? `${liveState.weight.toFixed(1)} kg`
                                : "0.0 kg"}
                            </span>
                            {isConnectedNow && liveState.stable !== null && (
                              <span
                                className={`px-1 rounded text-[7.5px] font-bold ${
                                  liveState.stable
                                    ? "bg-emerald-900/60 text-emerald-300"
                                    : "bg-amber-900/60 text-amber-300"
                                }`}
                              >
                                {liveState.stable ? "ST" : "US"}
                              </span>
                            )}
                            {liveState?.overload && (
                              <span className="px-1 rounded text-[7.5px] font-bold bg-rose-900/70 text-rose-300">
                                OL
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Dropdown Inputs + Connect Toggle */}
                        <div className="md:col-span-9 grid grid-cols-6 gap-1.5 items-end">
                          <div className="flex flex-col gap-0.5">
                            <span className="text-[8px] text-slate-500 font-sans font-bold uppercase truncate">Port COM</span>
                            <select
                              value={rowConfig.port}
                              onChange={(e) => handleChange(mKey, "port", e.target.value)}
                              className={`bg-[#05080e] border ${active ? "border-slate-800 text-cyan-400" : "border-rose-900/40 text-rose-400"} px-1 py-1 text-[9.5px] font-mono outline-none rounded-[3px] focus:border-cyan-500`}
                            >
                              {portOptions.map((opt) => {
                                const detected = detectedPorts.find((p) => p.path === opt);
                                return (
                                  <option key={opt} value={opt}>
                                    {detected ? `${opt}` : opt}
                                  </option>
                                );
                              })}
                            </select>
                          </div>

                          <div className="flex flex-col gap-0.5">
                            <span className="text-[8px] text-slate-500 font-sans font-bold uppercase truncate">Baud Rate</span>
                            <select
                              disabled={!active}
                              value={rowConfig.baudRate}
                              onChange={(e) => handleChange(mKey, "baudRate", e.target.value)}
                              className="bg-[#05080e] border border-slate-800 text-slate-300 disabled:text-slate-600 px-1 py-1 text-[9.5px] font-mono outline-none rounded-[3px]"
                            >
                              {BAUD_OPTIONS.map((opt) => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          </div>

                          <div className="flex flex-col gap-0.5">
                            <span className="text-[8px] text-slate-500 font-sans font-bold uppercase truncate">Data Bits</span>
                            <select
                              disabled={!active}
                              value={rowConfig.dataBits}
                              onChange={(e) => handleChange(mKey, "dataBits", e.target.value)}
                              className="bg-[#05080e] border border-slate-800 text-slate-300 disabled:text-slate-600 px-1 py-1 text-[9.5px] font-mono outline-none rounded-[3px]"
                            >
                              {DATABITS_OPTIONS.map((opt) => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          </div>

                          <div className="flex flex-col gap-0.5">
                            <span className="text-[8px] text-slate-500 font-sans font-bold uppercase truncate">Parity</span>
                            <select
                              disabled={!active}
                              value={rowConfig.parity}
                              onChange={(e) => handleChange(mKey, "parity", e.target.value)}
                              className="bg-[#05080e] border border-slate-800 text-slate-300 disabled:text-slate-600 px-1 py-1 text-[9.5px] font-mono outline-none rounded-[3px]"
                            >
                              {PARITY_OPTIONS.map((opt) => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          </div>

                          <div className="flex flex-col gap-0.5">
                            <span className="text-[8px] text-slate-500 font-sans font-bold uppercase truncate">Stop Bit</span>
                            <select
                              disabled={!active}
                              value={rowConfig.stopBits}
                              onChange={(e) => handleChange(mKey, "stopBits", e.target.value)}
                              className="bg-[#05080e] border border-slate-800 text-slate-300 disabled:text-slate-600 px-1 py-1 text-[9.5px] font-mono outline-none rounded-[3px]"
                            >
                              {STOPBITS_OPTIONS.map((opt) => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          </div>

                          <div className="flex flex-col gap-0.5">
                            <span className="text-[8px] text-slate-500 font-sans font-bold uppercase truncate">Aksi</span>
                            {isConnectedNow ? (
                              <button
                                type="button"
                                onClick={() => scaleIndicatorService.disconnectChannel(row.scaleKey)}
                                className="py-1 px-1.5 bg-rose-950/70 hover:bg-rose-900 border border-rose-500/50 text-rose-300 font-mono text-[8.5px] font-bold uppercase rounded-[3px] cursor-pointer"
                              >
                                Putus
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={!active || isConnectingNow}
                                onClick={() => {
                                  const ch = normalizeScaleChannelKey(row.key);
                                  if (ch) scaleIndicatorService.connectChannel(ch, rowConfig);
                                }}
                                className="py-1 px-1.5 bg-cyan-600 hover:bg-cyan-500 disabled:bg-slate-800 disabled:text-slate-600 text-slate-950 font-mono text-[8.5px] font-black uppercase rounded-[3px] cursor-pointer"
                              >
                                {isConnectingNow ? "..." : "Konek"}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {liveState?.error && (
                        <div className="mt-1.5 px-2 py-1 bg-rose-950/40 border border-rose-800/40 rounded text-[8px] font-mono text-rose-300">
                          {liveState.error}
                        </div>
                      )}
                      {isConnectedNow && liveState?.rawFrame && (
                        <div className="mt-1 text-[7.5px] font-mono text-slate-400 truncate">
                          Frame terakhir: <span className="text-emerald-300">{liveState.rawFrame}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Right Columns (Arduino controller Config & Monitoring Shell Terminal logs) */}
        <div className="flex flex-col gap-3.5">
          {/* SECTION 2: ARDUINO MEGA RELAY CONTROLLER CONFIG CARD */}
          <div className="bg-[#0b1329]/80 border border-[#1e293b]/70 rounded-[6px] p-4 shadow-lg flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-amber-400 border-b border-slate-800/80 pb-2 mb-3">
                <div className="flex items-center gap-2">
                  <Cpu size={14} className={serialStatus === "CONNECTED" ? "animate-spin text-emerald-400" : ""} />
                  <span className="text-[11px] font-sans font-black uppercase tracking-wider">
                    SECTION 2: OUTPUT RELAY DEVICE
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      serialStatus === "CONNECTED"
                        ? "bg-emerald-400 animate-pulse"
                        : serialStatus === "CONNECTING" || serialStatus === "RECONNECTING"
                        ? "bg-amber-400 animate-pulse"
                        : "bg-rose-500"
                    }`}
                  />
                  <span className="font-mono text-[8.5px] font-black uppercase tracking-wider">
                    {serialStatus}
                  </span>
                </div>
              </div>

              <div className="bg-amber-950/10 border border-amber-900/20 p-2.5 rounded-[4px] mb-3">
                <div className="flex items-center gap-1.5 text-amber-400">
                  <Flame size={12} />
                  <span className="text-[9.5px] font-sans font-black uppercase">
                    KONTROLER · KABEL USB SERIAL
                  </span>
                </div>
                <p className="text-[8.2px] font-mono text-slate-400 uppercase mt-0.5">
                  Kontroler 27 relai fisik (Pin 22-53) via USB 115200 bps. Relai aktif secara nyata baik di Mode SIMULASI maupun PRODUKSI.
                </p>
              </div>

              {isInIframe && (
                <div className="mb-3 p-2.5 bg-rose-950/30 border border-rose-500/30 rounded text-left">
                  <div className="flex items-center gap-1.5 text-rose-400 font-sans text-[9px] font-black uppercase mb-1">
                    <AlertTriangle size={11} className="animate-pulse" />
                    <span>PENTING: JALANKAN DI TAB BARU</span>
                  </div>
                  <p className="text-[8.2px] text-slate-300 font-sans leading-relaxed mb-2 uppercase">
                    Browser memblokir izin USB Serial di dalam iframe preview. Buka aplikasi di Tab Baru atau jalankan aplikasi Desktop Electron agar port USB Kontroler terdeteksi langsung.
                  </p>
                  <button
                    type="button"
                    onClick={() => window.open(window.location.href, "_blank")}
                    className="w-full py-1 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-sans text-[8.5px] font-black uppercase tracking-wider rounded border border-amber-400/50 shadow-md flex items-center justify-center gap-1 transition-all"
                  >
                    <ExternalLink size={10} />
                    <span>BUKA APLIKASI DI TAB BARU</span>
                  </button>
                </div>
              )}

              {!isSupported ? (
                <div className="mb-3 p-2 bg-rose-950/20 border border-rose-900/40 rounded text-[8.2px] font-sans font-medium text-rose-300 uppercase leading-normal text-left">
                  <AlertTriangle className="inline mr-1 text-rose-400" size={11} />
                  Web Serial tidak didukung di iframe ini. Buka aplikasi di{" "}
                  <b className="text-white underline cursor-pointer" onClick={() => window.open(window.location.href, "_blank")}>
                    Tab Baru (New Tab)
                  </b>{" "}
                  menggunakan Chrome/Edge/Electron untuk dikoneksikan ke Kontroler via USB.
                </div>
              ) : (
                <div className="mb-3 space-y-2">
                  {serialStatus === "CONNECTED" ? (
                    <>
                      <button
                        type="button"
                        onClick={() => webSerialService.disconnect()}
                        className="w-full py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-sans text-[10px] font-black uppercase tracking-wider rounded border border-emerald-500 shadow-md flex items-center justify-center gap-1.5 transition-all text-center cursor-pointer"
                      >
                        <RefreshCw size={11} className="animate-spin" />
                        <span>PUTUS KONEKSI KONTROLER</span>
                      </button>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const testStates = Array(27).fill(false);
                            testStates[20] = true; // Relay 16 = Pin 52 (Klakson Sirene)
                            webSerialService.sendRelaysState(testStates);
                            setTimeout(() => {
                              webSerialService.forceSyncRelays();
                            }, 800);
                          }}
                          className="py-1 px-2 bg-cyan-950/70 hover:bg-cyan-900 border border-cyan-500/40 text-cyan-300 font-mono text-[8.5px] font-bold uppercase rounded flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Volume2 size={11} />
                          <span>TES RELAY KLAKSON</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => webSerialService.sendRelaysState(Array(27).fill(false))}
                          className="py-1 px-2 bg-rose-950/60 hover:bg-rose-900 border border-rose-500/40 text-rose-300 font-mono text-[8.5px] font-bold uppercase rounded flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <PowerOff size={11} />
                          <span>TES ALL RELAY OFF</span>
                        </button>
                      </div>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={serialStatus === "CONNECTING"}
                      onClick={() => webSerialService.connect(parseInt(settings.arduino.baudRate, 10) || 115200, settings.arduino.port)}
                      className="w-full py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-900 font-sans text-[10px] font-black uppercase tracking-wider rounded border border-amber-400 shadow-md flex items-center justify-center gap-1.5 transition-all text-center cursor-pointer"
                    >
                      <Cpu size={11} />
                      <span>{serialStatus === "CONNECTING" ? "MENGHUBUNGKAN USB..." : "KONEKSIKAN KONTROLER (USB)"}</span>
                    </button>
                  )}

                  <div className="p-2 bg-emerald-950/20 border border-emerald-900/35 rounded text-[8px] font-sans text-emerald-300 leading-normal text-left">
                    <span className="font-bold block text-emerald-400 mb-0.5">⚡ AUTO-CONNECT SAAT STARTUP / RESTART:</span>
                    Setiap kali aplikasi dibuka atau di-restart, sistem otomatis menyambung langsung ke{" "}
                    <b className="text-white font-mono">{settings.arduino.port}</b> ({settings.arduino.baudRate} bps) tanpa popup pilih port.
                  </div>

                  <div className="p-2 bg-amber-950/20 border border-amber-900/30 rounded text-[8px] font-sans text-amber-300 leading-normal text-left">
                    <span className="font-bold block text-amber-400 mb-0.5">⚠️ TIPS UPLOAD SKETCH (.INO):</span>
                    Jika akan mengupload firmware ke Kontroler dari Arduino IDE, klik{" "}
                    <b className="text-white font-black">PUTUS KONEKSI KONTROLER</b> terlebih dahulu agar port USB COM tidak terkunci.
                  </div>
                </div>
              )}

              {/* Form Grid */}
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex flex-col gap-0.5 text-left">
                    <span className="text-[8px] text-slate-400 font-sans font-bold uppercase">Port (COM)</span>
                    <select
                      value={settings.arduino.port}
                      onChange={(e) => handleChange("arduino", "port", e.target.value)}
                      className="bg-[#05080e] border border-slate-800 text-amber-400 px-2 py-1 text-[9.5px] font-mono outline-none rounded-[3px]"
                    >
                      {portOptions.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-0.5 text-left">
                    <span className="text-[8px] text-slate-400 font-sans font-bold uppercase">Baud Rate</span>
                    <select
                      value={settings.arduino.baudRate}
                      disabled={!isPortEnabled(settings.arduino.port)}
                      onChange={(e) => handleChange("arduino", "baudRate", e.target.value)}
                      className="bg-[#05080e] border border-slate-800 text-slate-300 disabled:text-slate-600 px-2 py-1 text-[9.5px] font-mono outline-none rounded-[3px]"
                    >
                      {BAUD_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>{opt} bps</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5 pt-1">
                  <div className="flex flex-col gap-0.5 text-left">
                    <span className="text-[8px] text-slate-400 font-sans font-bold uppercase truncate">Data Bits</span>
                    <select
                      value={settings.arduino.dataBits}
                      id="data-bits-select"
                      disabled={!isPortEnabled(settings.arduino.port)}
                      onChange={(e) => handleChange("arduino", "dataBits", e.target.value)}
                      className="bg-[#05080e] border border-slate-800 text-slate-300 disabled:text-slate-600 px-1 py-1 text-[9.5px] font-mono outline-none"
                    >
                      {DATABITS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-0.5 text-left">
                    <span className="text-[8px] text-slate-400 font-sans font-bold uppercase truncate">Parity</span>
                    <select
                      value={settings.arduino.parity}
                      id="parity-select"
                      disabled={!isPortEnabled(settings.arduino.port)}
                      onChange={(e) => handleChange("arduino", "parity", e.target.value)}
                      className="bg-[#05080e] border border-slate-800 text-slate-300 disabled:text-slate-600 px-1 py-1 text-[9.5px] font-mono outline-none"
                    >
                      {PARITY_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-0.5 text-left">
                    <span className="text-[8px] text-slate-400 font-sans font-bold uppercase truncate">Stop Bit</span>
                    <select
                      value={settings.arduino.stopBits}
                      id="stop-bits-select"
                      disabled={!isPortEnabled(settings.arduino.port)}
                      onChange={(e) => handleChange("arduino", "stopBits", e.target.value)}
                      className="bg-[#05080e] border border-slate-800 text-slate-300 disabled:text-slate-600 px-1 py-1 text-[9.5px] font-mono outline-none"
                    >
                      {STOPBITS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* REALTIME SYSTEM TERMINAL LOGGER PANEL */}
          <div className="bg-[#040810] border border-slate-800 rounded-[6px] p-3 shadow-inner flex-1 flex flex-col min-h-[150px]">
            <div className="flex items-center justify-between text-slate-500 border-b border-slate-900 pb-1.5 mb-2">
              <div className="flex items-center gap-1.5">
                <Terminal size={11} className="text-[#00e5ff]" />
                <span className="text-[8.5px] font-mono font-bold tracking-wider uppercase">COMMUNICATION TELEMETRY CONSOLE</span>
              </div>
              <span className="text-[7.5px] font-mono bg-cyan-950/50 text-cyan-400 px-1 py-0.2 rounded border border-cyan-900/30">
                SGW-3015s + KONTROLER
              </span>
            </div>

            <div className="flex-1 font-mono text-[8.2px] text-slate-400 space-y-1 overflow-y-auto pr-1 select-text max-h-[180px]">
              {consoleLogs.map((log, i) => (
                <div key={i} className="leading-tight break-all whitespace-pre-wrap hover:bg-slate-900/55 rounded py-0.5 px-1" title={log}>
                  <span className="text-cyan-500/80 mr-1">&gt;&gt;</span>
                  {log}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Success Notification Banner overlay */}
      {saveSuccess && (
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -15 }}
          className="bg-emerald-900/80 border border-emerald-500/70 p-3 rounded-[5px] flex items-center gap-3 shadow-[0_0_15px_rgba(16,185,129,0.2)]"
        >
          <CheckCircle size={20} className="text-emerald-400 shrink-0" />
          <div className="text-left">
            <h5 className="text-[10px] font-sans font-black text-white uppercase tracking-wider">BERHASIL DISIMPAN</h5>
            <p className="text-[8.5px] font-mono text-emerald-200 uppercase mt-0.2">
              Konfigurasi {isSystem2 ? "3" : "4"} Indikator GSC SGW-3015s (PCIe DB9) &amp; Kontroler sukses disimpan dan disinkronkan.
            </p>
          </div>
        </motion.div>
      )}

      {/* SECTION 3: BOTTOM STATUS CONNECTIONS SUMMARY FOOTER */}
      <div className="bg-[#0c1f1a]/80 border border-emerald-950/70 rounded-[6px] p-3 text-left shadow-lg shrink-0 flex items-center md:flex-row flex-col justify-between gap-3">
        <div className="flex items-center gap-2 text-emerald-400 shrink-0">
          <Clock size={15} className="shrink-0 animate-spin" />
          <div className="flex flex-col text-left">
            <span className="text-[9.5px] font-sans font-black text-emerald-400 uppercase">SYS CONNECTION TELEMETRY HEALTH</span>
            <span className="text-[8px] font-mono text-slate-500 uppercase">Status realtime {isSystem2 ? "3" : "4"} port COM PCIe DB9 &amp; USB Controller</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center bg-[#06100d]/90 border border-emerald-900/30 py-1.5 px-3 rounded-[4px] text-slate-400 text-[8.5px] font-mono max-w-full overflow-x-auto divide-x divide-emerald-900/40">
          {statusSummary}
        </div>
      </div>
    </div>
  );
};
