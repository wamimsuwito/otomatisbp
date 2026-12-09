import React, { useState, useEffect, useRef } from "react";
import { InfoPanel } from "./InfoPanel";
import { RelayTable } from "./RelayTable";
import { ActionButtons } from "./ActionButtons";
import { ARDUINO_PINS_ORDER, RelayRow, loadRelayConfig, saveRelayConfig } from "./ConfigState";
import { CheckCircle, HelpCircle, PowerOff, AlertTriangle, Cpu } from "lucide-react";
import { webSerialService, SerialStatus } from "../../../lib/webSerial";

interface RelayConfigViewProps {
  activePins?: Record<string, boolean>;
}

export const RelayConfigView: React.FC<RelayConfigViewProps> = ({ activePins }) => {
  const [rows, setRows] = useState<RelayRow[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [testingPins, setTestingPins] = useState<Record<string, boolean>>({});
  const [serialStatus, setSerialStatus] = useState<SerialStatus>(() => webSerialService.getStatus());
  const [testNotice, setTestNotice] = useState<{ text: string; type: "info" | "warn" } | null>(null);

  const testingPinsRef = useRef<Record<string, boolean>>({});
  const activePinsRef = useRef<Record<string, boolean>>(activePins || {});
  const noticeTimeoutRef = useRef<number | null>(null);

  activePinsRef.current = activePins || {};

  const showTempNotice = (text: string, type: "info" | "warn" = "info") => {
    setTestNotice({ text, type });
    if (noticeTimeoutRef.current !== null) {
      window.clearTimeout(noticeTimeoutRef.current);
    }
    noticeTimeoutRef.current = window.setTimeout(() => {
      setTestNotice(null);
      noticeTimeoutRef.current = null;
    }, 3500);
  };

  const pushTestStatesToArduino = (nextTestMap: Record<string, boolean>) => {
    const basePins = activePinsRef.current || {};
    const states = ARDUINO_PINS_ORDER.map((pin) => !!(basePins[pin] || nextTestMap[pin]));
    webSerialService.sendRelaysState(states);
  };

  useEffect(() => {
    // Load initial config from localStorage or fallback to template defaults
    const loaded = loadRelayConfig();
    setRows(loaded);
  }, []);

  useEffect(() => {
    const handleStatus = (st: SerialStatus) => {
      setSerialStatus(st);
      if (st !== "CONNECTED" && Object.keys(testingPinsRef.current).length > 0) {
        testingPinsRef.current = {};
        setTestingPins({});
      }
    };
    webSerialService.registerStatusCallback(handleStatus);
    return () => {
      webSerialService.unregisterStatusCallback(handleStatus);
      if (noticeTimeoutRef.current !== null) {
        window.clearTimeout(noticeTimeoutRef.current);
      }
      // Keamanan: saat keluar dari halaman Relay & Pintu Mixer, matikan semua relay test yang sedang ON
      if (Object.keys(testingPinsRef.current).length > 0) {
        testingPinsRef.current = {};
        pushTestStatesToArduino({});
      }
    };
  }, []);

  const handleRowChange = (index: number, updatedField: keyof RelayRow, newVal: string) => {
    setRows((prev) => {
      const copy = [...prev];
      const oldPin = (copy[index]?.arduinoPin || "").trim();
      if (updatedField === "arduinoPin" && oldPin && testingPinsRef.current[oldPin]) {
        const nextTest = { ...testingPinsRef.current };
        delete nextTest[oldPin];
        testingPinsRef.current = nextTest;
        setTestingPins(nextTest);
        pushTestStatesToArduino(nextTest);
      }
      copy[index] = {
        ...copy[index],
        [updatedField]: newVal,
      };
      return copy;
    });
  };

  const handleToggleTestPin = (row: RelayRow) => {
    const pin = (row.arduinoPin || "").trim();
    if (!pin || !ARDUINO_PINS_ORDER.includes(pin)) {
      showTempNotice(
        `Pin "${pin || "-"}" tidak terdaftar di 27 pin aktif Arduino Mega (22–52).`,
        "warn"
      );
      return;
    }

    if (webSerialService.getStatus() !== "CONNECTED") {
      showTempNotice(
        `Kontroler USB Arduino belum terhubung. Hubungkan terlebih dahulu di menu Setting COM Port untuk tes Pin ${pin}.`,
        "warn"
      );
      return;
    }

    const nextTest = { ...testingPinsRef.current };
    const willTurnOn = !nextTest[pin];
    if (willTurnOn) {
      nextTest[pin] = true;
    } else {
      delete nextTest[pin];
    }

    testingPinsRef.current = nextTest;
    setTestingPins(nextTest);
    pushTestStatesToArduino(nextTest);

    showTempNotice(
      willTurnOn
        ? `TEST ON → Pin ${pin} (${row.name}) menyala di Arduino.`
        : `TEST OFF → Pin ${pin} (${row.name}) dimatikan.`,
      "info"
    );
  };

  const handleStopAllTests = () => {
    testingPinsRef.current = {};
    setTestingPins({});
    pushTestStatesToArduino({});
    showTempNotice("Semua output relay TEST telah dimatikan (OFF).", "info");
  };

  const handleSave = () => {
    setIsSaving(true);
    // Matikan relay test aktif sebelum menyimpan konfigurasi pin baru agar tidak tertinggal ON
    if (Object.keys(testingPinsRef.current).length > 0) {
      testingPinsRef.current = {};
      setTestingPins({});
      pushTestStatesToArduino({});
    }
    setTimeout(() => {
      const ok = saveRelayConfig(rows);
      setIsSaving(false);
      if (ok) {
        setShowSuccess(true);
        // Force a window storage event to reload configurations dynamically
        window.dispatchEvent(new Event("storage"));
        window.dispatchEvent(new Event("hmi_pin_config_updated"));
        setTimeout(() => setShowSuccess(false), 3000);
      }
    }, 500);
  };

  const handleExport = () => {
    try {
      const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(rows, null, 2));
      const downloadAnchor = document.createElement("a");
      downloadAnchor.setAttribute("href", dataStr);
      downloadAnchor.setAttribute("download", "scada_relay_modbus_config.json");
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
    } catch (e) {
      console.error("Export falied: ", e);
      alert("Gagal melakukan export konfigurasi.");
    }
  };

  const activeTestCount = Object.keys(testingPins).length;

  return (
    <div className="flex-1 flex flex-col gap-3 min-h-0 overflow-hidden font-sans">
      {/* Top Solenoid Info Panel */}
      <InfoPanel />

      {/* Catatan sub-label & USB Test Control Strip right above the table header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 select-none shrink-0">
        <div className="flex items-center gap-1.5 text-slate-400 font-sans text-[10.5px]">
          <HelpCircle size={12} className="text-slate-500 shrink-0" />
          <span>
            <strong>Catatan:</strong> Nilai dalam satuan detik (second). Contoh: <span className="font-mono font-bold text-[#00ffd0]">2</span> = 2 detik. Klik tombol <span className="font-mono font-bold text-amber-300">TEST</span> di samping Pin Arduino untuk menyalakan/mematikan output relay fisik.
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Live USB Controller status badge */}
          <div
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] border text-[9.5px] font-mono font-black uppercase tracking-wider ${
              serialStatus === "CONNECTED"
                ? "bg-emerald-950/50 border-emerald-500/45 text-emerald-300"
                : "bg-slate-900/80 border-slate-700 text-slate-400"
            }`}
          >
            <Cpu size={11} className={serialStatus === "CONNECTED" ? "text-emerald-400" : "text-slate-500"} />
            <span>{serialStatus === "CONNECTED" ? "ARDUINO USB: CONNECT" : "ARDUINO USB: OFFLINE"}</span>
          </div>

          {/* Emergency / Quick All Test OFF button */}
          {activeTestCount > 0 && (
            <button
              type="button"
              onClick={handleStopAllTests}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-rose-600 hover:bg-rose-500 border border-rose-400 rounded-[4px] text-white text-[9.5px] font-mono font-black uppercase tracking-wider cursor-pointer active:scale-95 shadow-[0_0_10px_rgba(244,63,94,0.45)]"
            >
              <PowerOff size={11} />
              <span>MATIKAN TEST ({activeTestCount} ON)</span>
            </button>
          )}

          {/* Temporary green success notification badge */}
          {showSuccess && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 bg-emerald-950/60 border border-emerald-500/50 rounded-[4px] text-emerald-400 text-[10px] font-sans font-bold uppercase tracking-wider select-none">
              <CheckCircle size={11} className="text-emerald-400 shrink-0" />
              <span>Konfigurasi Berhasil Disimpan</span>
            </div>
          )}
        </div>
      </div>

      {/* Inline feedback notice for relay test actions */}
      {testNotice && (
        <div
          className={`flex items-center gap-2 px-3 py-1.5 rounded-[5px] border text-[10.5px] font-mono font-bold shrink-0 ${
            testNotice.type === "warn"
              ? "bg-amber-950/45 border-amber-500/50 text-amber-300"
              : "bg-emerald-950/45 border-emerald-500/50 text-emerald-300"
          }`}
        >
          {testNotice.type === "warn" ? (
            <AlertTriangle size={13} className="text-amber-400 shrink-0" />
          ) : (
            <CheckCircle size={13} className="text-emerald-400 shrink-0" />
          )}
          <span>{testNotice.text}</span>
        </div>
      )}

      {/* Main SCADA Scrollable Grid Table */}
      <RelayTable
        rows={rows}
        onRowChange={handleRowChange}
        activePins={activePins}
        testingPins={testingPins}
        onToggleTestPin={handleToggleTestPin}
      />

      {/* Footer trigger buttons area */}
      <ActionButtons onSave={handleSave} onExport={handleExport} isSaving={isSaving} />
    </div>
  );
};
