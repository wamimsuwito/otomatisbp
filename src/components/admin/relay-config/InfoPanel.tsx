import React from "react";
import { AlertTriangle } from "lucide-react";

export const InfoPanel: React.FC = () => {
  return (
    <div className="bg-[#fefce8] border border-[#fef08a] rounded-[6px] p-2.5 text-slate-800 font-sans shadow-xs shrink-0 select-none text-left flex flex-col justify-between max-h-[140px] overflow-y-auto">
      <div className="flex items-center gap-1.5 text-[#ca8a04] shrink-0">
        <AlertTriangle size={13} className="shrink-0" />
        <span className="text-[10.5px] font-sans font-black tracking-wide uppercase">
          PENTING - SOLENOID PINTU MIXER:
        </span>
      </div>

      <ul className="mt-1 space-y-1 pl-4 list-disc text-[9.5px] leading-tight text-slate-700 flex-1">
        <li>
          <strong className="text-slate-850">Buka (Relay #14, #28, #29):</strong> Buka Bertahap (1 m³, 2 m³, 3.5 m³)
          <div className="pl-3 text-[9px] text-slate-600 leading-normal">
            <strong>Timer 1, 3, 5:</strong> Buka ON (detik) / <strong>Timer 2, 4, 6:</strong> Diam (detik)
            <div className="text-[#b45309] font-semibold">Sequence: 7cm → diam → 24cm → diam → 30cm → diam</div>
          </div>
        </li>
        <li>
          <strong className="text-slate-850">Tutup (Relay #15):</strong> Tutup Penuh — <strong>Timer 1:</strong> Tutup ON (detik) <span className="text-slate-500 italic">(Aktif setelah siklus buka selesai)</span>
        </li>
        <li>
          <strong className="text-slate-850">Dump Pasir 1 &amp; 2 / Dump Batu 1 &amp; 2 (Relay #9, #25, #10, #26):</strong> Buka-tutup otomatis System 1
          <div className="pl-3 text-[9px] text-slate-600 leading-normal">
            <strong>Timer 1:</strong> Pintu BUKA/ON (detik) / <strong>Timer 2:</strong> Pintu TUTUP/OFF (detik) — <span className="text-[#b45309] font-semibold">Dump 1 berulang hingga 50%, lanjut Dump 2 berulang hingga Vibrator ON (semua pintu terbuka penuh)</span>
          </div>
        </li>
      </ul>
    </div>
  );
};
