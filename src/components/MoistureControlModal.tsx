import React, { useState, useEffect } from 'react';
import { X, ChevronDown } from 'lucide-react';

export interface MoistureRecipeOption {
  id: string;
  name: string;
  targets: {
    pasir: number;
    batu: number;
    semen: number;
    air: number;
  };
}

interface MoistureControlModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (pasir: number, batu: number, air: number) => void;
  currentPasir: number;
  currentBatu: number;
  currentAir: number;
  recipes: MoistureRecipeOption[];
  selectedRecipe: MoistureRecipeOption;
  onRecipeChange: (recipe: MoistureRecipeOption) => void;
}

export const MoistureControlModal: React.FC<MoistureControlModalProps> = ({
  isOpen,
  onClose,
  onSave,
  currentPasir,
  currentBatu,
  currentAir,
  recipes,
  selectedRecipe,
  onRecipeChange,
}) => {
  const [localPasir, setLocalPasir] = useState<string>(currentPasir.toString());
  const [localBatu, setLocalBatu] = useState<string>(currentBatu.toString());
  const [localAir, setLocalAir] = useState<string>(currentAir.toString());

  useEffect(() => {
    if (isOpen) {
      setLocalPasir(currentPasir.toString());
      setLocalBatu(currentBatu.toString());
      setLocalAir(currentAir.toString());
    }
  }, [isOpen, currentPasir, currentBatu, currentAir]);

  if (!isOpen) return null;

  const parsePercent = (val: string) => {
    const normalized = val.replace(',', '.').trim();
    const parsed = parseFloat(normalized);
    return Number.isFinite(parsed) ? parsed : 0;
  };

  const numPasir = parsePercent(localPasir);
  const numBatu = parsePercent(localBatu);
  const numAir = parsePercent(localAir);

  const targetAirLocal = selectedRecipe?.targets.air || 160;
  const targetPasirLocal = selectedRecipe?.targets.pasir || 450;
  const targetBatuLocal = selectedRecipe?.targets.batu || 450;

  const pasirSetelahAdjustment = Math.round(targetPasirLocal * (1 + numPasir / 100));
  const batuSetelahAdjustment = Math.round(targetBatuLocal * (1 + numBatu / 100));
  const airSetelahAdjustment = Math.round(targetAirLocal * (1 + numAir / 100));

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center p-2 bg-slate-950/85 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="bg-[#0c101d] border border-slate-700/60 p-4 rounded-[12px] shadow-[0_20px_50px_rgba(0,0,0,0.85)] flex flex-col gap-3.5 w-full max-w-sm max-h-[95vh] overflow-y-auto text-left"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-2 select-none">
          <h3 className="text-[15px] font-black uppercase text-white tracking-wide">MOISTURE CONTROL</h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form */}
        <div className="flex flex-col gap-3 text-slate-200">
          {/* Mutu Beton Dropdown */}
          <div className="flex flex-col gap-1">
            <label className="text-[12.5px] font-extrabold text-slate-300 select-none">Mutu Beton</label>
            <div className="relative">
              <select
                value={selectedRecipe?.id || ''}
                onChange={(e) => {
                  const found = recipes.find((r) => r.id === e.target.value);
                  if (found) {
                    onRecipeChange(found);
                  }
                }}
                className="w-full h-[36px] bg-[#070b13] border border-slate-800 hover:border-slate-700 focus:border-cyan-400 focus:shadow-[0_0_8px_rgba(34,211,238,0.25)] text-white text-[12.5px] font-sans rounded-[8px] px-2.5 pr-8 outline-hidden appearance-none transition-all cursor-pointer"
              >
                {recipes.map((r) => (
                  <option key={r.id} value={r.id} className="text-white bg-[#0c101d] py-1 font-sans">
                    {r.name}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={14}
                className="absolute right-3 top-[11px] text-slate-500 pointer-events-none"
              />
            </div>
          </div>

          {/* Pasir (Moisture %) */}
          <div className="flex flex-col gap-1">
            <label className="text-[12.5px] font-extrabold text-slate-300 select-none">Pasir (Moisture %)</label>
            <div className="relative flex items-center bg-[#070b13] border border-cyan-500/80 focus-within:border-cyan-400 rounded-[8px] focus-within:shadow-[0_0_8px_rgba(34,211,238,0.25)] h-[36px] px-2.5 transition-colors">
              <input
                type="number"
                step="any"
                value={localPasir}
                onChange={(e) => setLocalPasir(e.target.value)}
                onFocus={(e) => e.target.select()}
                className="w-full bg-transparent border-none text-white text-[14px] font-semibold font-mono focus:outline-none placeholder:text-slate-600 select-text"
                placeholder="0"
              />
              <span className="text-slate-400 font-mono text-[13.5px] pl-1.5 select-none">%</span>
            </div>
            <span className="text-[9px] italic text-slate-500 font-medium leading-none select-none">
              Positif = tambah timbangan, negatif = kurang timbangan
            </span>
          </div>

          {/* Batu (Moisture %) */}
          <div className="flex flex-col gap-1">
            <label className="text-[12.5px] font-extrabold text-slate-300 select-none">Batu (Moisture %)</label>
            <div className="relative flex items-center bg-[#070b13] border border-slate-800 focus-within:border-cyan-400 rounded-[8px] focus-within:border-cyan-500/50 focus-within:shadow-[0_0_8px_rgba(34,211,238,0.2)] h-[36px] px-2.5 transition-colors">
              <input
                type="number"
                step="any"
                value={localBatu}
                onChange={(e) => setLocalBatu(e.target.value)}
                onFocus={(e) => e.target.select()}
                className="w-full bg-transparent border-none text-white text-[14px] font-semibold font-mono focus:outline-none placeholder:text-slate-600 select-text"
                placeholder="0"
              />
              <span className="text-slate-400 font-mono text-[13.5px] pl-1.5 select-none">%</span>
            </div>
            <span className="text-[9px] italic text-slate-500 font-medium leading-none select-none">
              Positif = tambah timbangan, negatif = kurang timbangan
            </span>
          </div>

          {/* Air (Adjustment %) */}
          <div className="flex flex-col gap-1">
            <label className="text-[12.5px] font-extrabold text-slate-300 select-none">Air (Adjustment %)</label>
            <div className="relative flex items-center bg-[#070b13] border border-slate-800 focus-within:border-cyan-400 rounded-[8px] focus-within:border-cyan-500/50 focus-within:shadow-[0_0_8px_rgba(34,211,238,0.2)] h-[36px] px-2.5 transition-colors">
              <input
                type="number"
                step="any"
                value={localAir}
                onChange={(e) => setLocalAir(e.target.value)}
                onFocus={(e) => e.target.select()}
                className="w-full bg-transparent border-none text-white text-[14px] font-semibold font-mono focus:outline-none placeholder:text-slate-600 select-text"
                placeholder="0"
              />
              <span className="text-slate-400 font-mono text-[13.5px] pl-1.5 select-none">%</span>
            </div>
            <span className="text-[9px] italic text-slate-500 font-medium leading-none select-none">
              Koreksi langsung pemakaian air (positif = tambah, negatif = kurang)
            </span>
          </div>
        </div>

        {/* Divider */}
        <div className="border-t border-slate-800/80 my-0.5" />

        {/* Preview Panel */}
        <div className="flex flex-col gap-1.5 select-none">
          <h4 className="text-[11px] font-bold text-slate-400 text-left">Preview ({selectedRecipe?.name || 'K300'})</h4>
          <div className="bg-[#070b13]/60 border border-slate-800/60 p-2.5 rounded-[8px] flex flex-col gap-1.5 font-sans text-[12px]">
            <div className="flex items-center justify-between text-slate-300">
              <span className="font-medium">Pasir setelah adj:</span>
              <span className="font-mono font-black text-slate-200">
                {targetPasirLocal} kg →{' '}
                <span className={numPasir !== 0 ? 'text-[#00ffd0]' : 'text-slate-400'}>
                  {pasirSetelahAdjustment} kg
                </span>{' '}
                ({numPasir >= 0 ? '+' : ''}
                {numPasir.toFixed(1)}%)
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-300">
              <span className="font-medium">Batu setelah adj:</span>
              <span className="font-mono font-black text-slate-200">
                {targetBatuLocal} kg →{' '}
                <span className={numBatu !== 0 ? 'text-[#00ffd0]' : 'text-slate-400'}>
                  {batuSetelahAdjustment} kg
                </span>{' '}
                ({numBatu >= 0 ? '+' : ''}
                {numBatu.toFixed(1)}%)
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-200">
              <span className="font-bold text-slate-300">Air setelah adjustment:</span>
              <span className="font-mono font-black text-[#00ffd0] text-[14.5px] drop-shadow-[0_0_6px_rgba(0,255,208,0.25)]">
                {targetAirLocal} kg → <span>{airSetelahAdjustment} kg</span> ({numAir >= 0 ? '+' : ''}
                {numAir.toFixed(1)}%)
              </span>
            </div>
          </div>
        </div>

        {/* Buttons */}
        <div className="flex items-center justify-between mt-1 pt-2 border-t border-slate-800/40 select-none">
          <button
            type="button"
            onClick={() => {
              setLocalPasir('0');
              setLocalBatu('0');
              setLocalAir('0');
            }}
            className="px-3.5 py-1.5 bg-transparent hover:bg-slate-850 border border-slate-800 text-slate-400 hover:text-white rounded-[6px] text-[11.5px] font-sans font-bold transition-all active:scale-95 cursor-pointer shrink-0"
          >
            Reset
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 bg-[#0c1220]/80 hover:bg-slate-850 border border-slate-800 text-slate-500 hover:text-white rounded-[6px] text-[11.5px] font-sans font-bold transition-all active:scale-95 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => onSave(numPasir, numBatu, numAir)}
              className="px-4.5 py-1.5 bg-[#00e5ff] hover:bg-[#00ffd0] text-black rounded-[6px] text-[12px] font-sans font-extrabold transition-all active:scale-95 cursor-pointer shadow-md"
            >
              Simpan
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
