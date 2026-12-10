import React, { useState, useEffect, useRef } from "react";
import { Palette, Check } from "lucide-react";
import {
  HMI_THEMES,
  HmiThemeId,
  applyHmiTheme,
  loadSavedHmiTheme,
} from "../lib/hmiTheme";

export const ThemeSwitcherButton: React.FC = () => {
  const [activeTheme, setActiveTheme] = useState<HmiThemeId>(() => loadSavedHmiTheme());
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sync = () => setActiveTheme(loadSavedHmiTheme());
    const handleCustom = (e: Event) => {
      const next = (e as CustomEvent<HmiThemeId>).detail;
      if (next) setActiveTheme(next);
    };
    window.addEventListener("hmi_theme_changed", handleCustom);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("hmi_theme_changed", handleCustom);
      window.removeEventListener("storage", sync);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [isOpen]);

  const currentMeta = HMI_THEMES.find((t) => t.id === activeTheme) || HMI_THEMES[0];

  const handleSelect = (id: HmiThemeId) => {
    setActiveTheme(id);
    applyHmiTheme(id, true);
    setIsOpen(false);
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        title={`Ganti Tema Tampilan HMI (Aktif: ${currentMeta.label}) — Tanpa perlu login Admin`}
        className="hmi-theme-trigger bg-slate-800/85 hover:bg-slate-700 border border-slate-600/70 rounded-full px-2.5 h-7 flex items-center gap-1.5 text-[10px] text-slate-100 cursor-pointer transition-all uppercase font-bold whitespace-nowrap active:scale-95"
      >
        <span
          className="w-2.5 h-2.5 rounded-full border border-white/40 shrink-0"
          style={{ backgroundColor: currentMeta.swatchAccent }}
        />
        <Palette size={11} className="shrink-0 opacity-90" />
        <span className="hidden xl:inline">{currentMeta.label.split(" ")[0]}</span>
      </button>

      {isOpen && (
        <div
          className="hmi-theme-popover absolute right-0 mt-2 w-64 rounded-[8px] border border-slate-700 bg-[#0b1326] shadow-[0_18px_45px_rgba(0,0,0,0.85)] p-2.5 z-[1400] select-none"
        >
          <div className="flex items-center justify-between px-1.5 pb-2 mb-2 border-b border-slate-800">
            <span className="text-[10px] font-sans font-black uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
              <Palette size={12} className="text-[#00ffd0]" />
              <span>PILIH TEMA HMI</span>
            </span>
            <span className="text-[8.5px] font-mono text-slate-400 uppercase">INSTAN</span>
          </div>

          <div className="space-y-1.5">
            {HMI_THEMES.map((t) => {
              const selected = t.id === activeTheme;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleSelect(t.id)}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[6px] border text-left transition-all cursor-pointer ${
                    selected
                      ? "bg-slate-800/90 border-cyan-400/80 shadow-[0_0_12px_rgba(0,229,255,0.18)]"
                      : "bg-slate-900/60 hover:bg-slate-800/75 border-slate-800 hover:border-slate-600"
                  }`}
                >
                  {/* Visual Swatch Preview */}
                  <div
                    className="w-8 h-8 rounded-[5px] border border-white/20 shrink-0 flex flex-col justify-between p-1 overflow-hidden shadow-inner"
                    style={{ backgroundColor: t.swatchBg }}
                  >
                    <div
                      className="w-full h-2.5 rounded-[2px]"
                      style={{ backgroundColor: t.swatchPanel }}
                    />
                    <div
                      className="w-full h-1.5 rounded-full"
                      style={{ backgroundColor: t.swatchAccent }}
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-sans font-extrabold text-white leading-tight truncate">
                      {t.label}
                    </div>
                    <div className="text-[9px] font-mono text-slate-400 leading-tight mt-0.5 truncate">
                      {t.subtitle}
                    </div>
                  </div>

                  {selected && (
                    <span className="w-5 h-5 rounded-full bg-emerald-500/20 border border-emerald-400/60 flex items-center justify-center shrink-0">
                      <Check size={11} className="text-emerald-300" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
