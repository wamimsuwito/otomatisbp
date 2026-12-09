import React from "react";
import { Zap } from "lucide-react";
import { ARDUINO_PINS_ORDER, RelayRow } from "./ConfigState";
import { TimerInput } from "./TimerInput";

interface RelayTableProps {
  rows: RelayRow[];
  onRowChange: (index: number, updatedField: keyof RelayRow, newVal: string) => void;
  activePins?: Record<string, boolean>;
  testingPins?: Record<string, boolean>;
  onToggleTestPin?: (row: RelayRow) => void;
}

export const RelayTable: React.FC<RelayTableProps> = ({
  rows,
  onRowChange,
  activePins,
  testingPins,
  onToggleTestPin
}) => {
  return (
    <div className="flex-1 min-h-[220px] flex flex-col bg-[#0b1329]/95 border border-[#1e293b]/80 rounded-[8px] overflow-hidden shadow-2xl select-none">
      {/* Horizontal Scroll Wrapper to prevent columns squishing */}
      <div className="flex-1 flex flex-col min-h-0 overflow-x-auto scrollbar-thin">
        <div className="min-w-[1140px] flex-1 flex flex-col min-h-0">
          
          {/* Table Headers (Sticky Area) */}
          <div className="w-full bg-[#0c152a] border-b border-slate-800/90 py-2.5 px-4 grid grid-cols-[1.5fr_0.55fr_0.8fr_0.95fr_0.85fr_0.95fr_0.95fr_0.95fr_0.95fr_0.95fr_0.95fr] gap-2 text-slate-400 font-sans font-black text-[9.5px] tracking-wider uppercase select-none">
            <div className="text-left flex items-center">Nama Component</div>
            <div className="text-center flex items-center justify-center">Relay #</div>
            <div className="text-center flex items-center justify-center">Modbus Coil</div>
            <div className="text-center text-cyan-400 font-extrabold flex items-center justify-center">Pin Arduino</div>
            <div className="text-center text-amber-400 font-extrabold flex items-center justify-center">Test</div>
            <div className="text-center flex flex-col justify-center">Timer 1 <span className="text-slate-500 font-semibold block text-[7.5px] leading-tight">(Buka 1 / ON - dtk)</span></div>
            <div className="text-center flex flex-col justify-center">Timer 2 <span className="text-slate-500 font-semibold block text-[7.5px] leading-tight">(Diam 1 / OFF - dtk)</span></div>
            <div className="text-center flex flex-col justify-center">Timer 3 <span className="text-slate-500 font-semibold block text-[7.5px] leading-tight">(Buka 2 - dtk)</span></div>
            <div className="text-center flex flex-col justify-center">Timer 4 <span className="text-slate-500 font-semibold block text-[7.5px] leading-tight">(Diam 2 - dtk)</span></div>
            <div className="text-center flex flex-col justify-center">Timer 5 <span className="text-slate-500 font-semibold block text-[7.5px] leading-tight">(Buka 3 - dtk)</span></div>
            <div className="text-center flex flex-col justify-center">Timer 6 <span className="text-slate-500 font-semibold block text-[7.5px] leading-tight">(Diam 3 - dtk)</span></div>
          </div>

          {/* Dynamic Scrollable Rows Part */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-800/40 scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-slate-900/60">
            {rows.map((row, idx) => {
              const pinStr = (row.arduinoPin || "").trim();
              const isSupportedPin = ARDUINO_PINS_ORDER.includes(pinStr);
              const isTesting = !!(testingPins && pinStr && testingPins[pinStr]);
              const isActive = isTesting || !!(activePins && pinStr && activePins[pinStr]);
              return (
                <div
                  key={row.relay}
                  className={`px-4 h-[42px] grid grid-cols-[1.5fr_0.55fr_0.8fr_0.95fr_0.85fr_0.95fr_0.95fr_0.95fr_0.95fr_0.95fr_0.95fr] gap-2 items-center hover:bg-slate-800/15 transition-all text-slate-100 ${
                    isTesting ? "bg-emerald-950/25" : isActive ? "bg-emerald-950/10" : ""
                  }`}
                >
                  {/* Relay Name */}
                  <div className="text-left font-sans font-black text-white text-[11px] tracking-wide truncate flex items-center gap-1.5 animate-fade-in">
                    <span className={`w-1.5 h-1.5 rounded-full inline-block shrink-0 ${
                      isActive ? "bg-[#00ffd0] animate-pulse shadow-[0_0_8px_#00ffd0]" : "bg-slate-700"
                    }`} />
                    {row.name}
                  </div>

                  {/* Relay Number */}
                  <div className="flex items-center justify-center">
                    <div className="w-[32px] h-[26px] bg-[#0c1220] border border-slate-800/70 rounded-[4px] font-mono text-[10px] font-black text-slate-400 flex items-center justify-center">
                      #{row.relay}
                    </div>
                  </div>

                  {/* Modbus Coil */}
                  <div className="flex items-center justify-center">
                    <input
                      type="text"
                      value={row.modbusCoil}
                      onChange={(e) => {
                        const val = e.target.value.replace(/[^0-9]/g, "");
                        onRowChange(idx, "modbusCoil", val);
                      }}
                      className="w-[56px] h-[26px] bg-white border border-[#cbd5e1] focus:ring-2 focus:ring-[#00e5ff] text-slate-900 font-mono font-black text-[11px] rounded-[3px] text-center outline-hidden transition-all shadow-sm"
                    />
                  </div>

                  {/* Pin Arduino Input */}
                  <div className="flex items-center justify-center">
                    <input
                      type="text"
                      value={row.arduinoPin}
                      onChange={(e) => {
                        const val = e.target.value.replace(/[^0-9]/g, "");
                        onRowChange(idx, "arduinoPin", val);
                      }}
                      className={`w-[58px] h-[26px] bg-[#070b13] border focus:shadow-[0_0_6px_rgba(34,211,238,0.2)] font-mono font-black text-[11px] rounded-[3px] text-center outline-hidden transition-all ${
                        isSupportedPin
                          ? "border-slate-800 focus:border-cyan-400 text-cyan-400"
                          : "border-rose-500/60 focus:border-rose-400 text-rose-400"
                      }`}
                    />
                  </div>

                  {/* Test Output Relay Button */}
                  <div className="flex items-center justify-center">
                    <button
                      type="button"
                      onClick={() => onToggleTestPin && onToggleTestPin(row)}
                      title={
                        !isSupportedPin
                          ? `Pin ${pinStr || "-"} tidak termasuk 27 pin aktif Arduino Mega`
                          : isTesting
                            ? `Klik untuk MATIKAN output relay Pin ${pinStr}`
                            : `Klik untuk NYALAKAN output relay Pin ${pinStr} (${row.name})`
                      }
                      className={`h-[26px] min-w-[62px] px-2 rounded-[4px] font-mono font-black text-[9.5px] uppercase tracking-wider flex items-center justify-center gap-1 border transition-all cursor-pointer active:scale-95 ${
                        !isSupportedPin
                          ? "bg-slate-900/70 border-rose-500/35 text-rose-400/80 hover:border-rose-400"
                          : isTesting
                            ? "bg-emerald-500 border-emerald-300 text-slate-950 shadow-[0_0_12px_rgba(16,185,129,0.7)]"
                            : "bg-[#070b13] border-amber-500/45 text-amber-300 hover:bg-amber-500/15 hover:border-amber-400"
                      }`}
                    >
                      <Zap size={10} className={isTesting ? "fill-slate-950" : ""} />
                      <span>{!isSupportedPin ? "N/A" : isTesting ? "ON" : "TEST"}</span>
                    </button>
                  </div>

                  {/* Timer 1 */}
                  <div className="flex items-center justify-center">
                    <TimerInput
                      value={row.timer1}
                      onChange={(val) => onRowChange(idx, "timer1", val)}
                    />
                  </div>

                  {/* Timer 2 */}
                  <div className="flex items-center justify-center">
                    <TimerInput
                      value={row.timer2}
                      onChange={(val) => onRowChange(idx, "timer2", val)}
                    />
                  </div>

                  {/* Timer 3 */}
                  <div className="flex items-center justify-center">
                    <TimerInput
                      value={row.timer3}
                      onChange={(val) => onRowChange(idx, "timer3", val)}
                    />
                  </div>

                  {/* Timer 4 */}
                  <div className="flex items-center justify-center">
                    <TimerInput
                      value={row.timer4}
                      onChange={(val) => onRowChange(idx, "timer4", val)}
                    />
                  </div>

                  {/* Timer 5 */}
                  <div className="flex items-center justify-center">
                    <TimerInput
                      value={row.timer5}
                      onChange={(val) => onRowChange(idx, "timer5", val)}
                    />
                  </div>

                  {/* Timer 6 */}
                  <div className="flex items-center justify-center">
                    <TimerInput
                      value={row.timer6}
                      onChange={(val) => onRowChange(idx, "timer6", val)}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
