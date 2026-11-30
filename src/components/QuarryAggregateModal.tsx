import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';

interface QuarryAggregateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (p1: string, p2: string, b1: string, b2: string) => void;
  currentPasir1: string;
  currentPasir2: string;
  currentBatu1: string;
  currentBatu2: string;
}

export const QuarryAggregateModal: React.FC<QuarryAggregateModalProps> = ({
  isOpen,
  onClose,
  onSave,
  currentPasir1,
  currentPasir2,
  currentBatu1,
  currentBatu2,
}) => {
  const [localPasir1, setLocalPasir1] = useState(currentPasir1);
  const [localPasir2, setLocalPasir2] = useState(currentPasir2);
  const [localBatu1, setLocalBatu1] = useState(currentBatu1);
  const [localBatu2, setLocalBatu2] = useState(currentBatu2);

  useEffect(() => {
    if (isOpen) {
      setLocalPasir1(currentPasir1);
      setLocalPasir2(currentPasir2);
      setLocalBatu1(currentBatu1);
      setLocalBatu2(currentBatu2);
    }
  }, [isOpen, currentPasir1, currentPasir2, currentBatu1, currentBatu2]);

  if (!isOpen) return null;

  const handleSubmit = () => {
    onSave(
      localPasir1.trim() || 'PASIR #1',
      localPasir2.trim() || 'PASIR #2',
      localBatu1.trim() || 'BATU #1',
      localBatu2.trim() || 'BATU #2'
    );
  };

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center p-2 bg-slate-950/85 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="bg-[#0c101d] border border-slate-700/60 p-5 rounded-[12px] shadow-[0_20px_50px_rgba(0,0,0,0.85)] flex flex-col gap-4 w-full max-w-sm max-h-[95vh] overflow-y-auto text-left"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-2 select-none">
          <h3 className="text-[15px] font-black uppercase text-white tracking-wide">QUARRY AGGREGATE</h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form */}
        <div className="flex flex-col gap-3.5 text-slate-200">
          {/* Pasir 1 */}
          <div className="flex flex-col gap-1.5 font-sans">
            <label className="text-[12.5px] font-extrabold text-[#00ffd0] select-none">Pasir 1 / Pasir #1</label>
            <div className="relative flex items-center bg-[#070b13] border border-slate-800 focus-within:border-cyan-400 rounded-[8px] focus-within:shadow-[0_0_8px_rgba(34,211,238,0.25)] h-[38px] px-2.5 transition-all">
              <input
                type="text"
                value={localPasir1}
                onChange={(e) => setLocalPasir1(e.target.value)}
                onFocus={(e) => e.target.select()}
                className="w-full bg-transparent border-none text-white text-[13px] font-semibold focus:outline-none placeholder:text-slate-600 outline-none select-text"
                placeholder="e.g., Pasir Galunggung"
              />
            </div>
          </div>

          {/* Pasir 2 */}
          <div className="flex flex-col gap-1.5 font-sans">
            <label className="text-[12.5px] font-extrabold text-[#00ffd0] select-none">Pasir 2 / Pasir #2</label>
            <div className="relative flex items-center bg-[#070b13] border border-slate-800 focus-within:border-cyan-400 rounded-[8px] focus-within:shadow-[0_0_8px_rgba(34,211,238,0.25)] h-[38px] px-2.5 transition-all">
              <input
                type="text"
                value={localPasir2}
                onChange={(e) => setLocalPasir2(e.target.value)}
                onFocus={(e) => e.target.select()}
                className="w-full bg-transparent border-none text-white text-[13px] font-semibold focus:outline-none placeholder:text-slate-600 outline-none select-text"
                placeholder="e.g., Pasir Sungai"
              />
            </div>
          </div>

          {/* Batu 1 */}
          <div className="flex flex-col gap-1.5 font-sans">
            <label className="text-[12.5px] font-extrabold text-[#00ffd0] select-none">Batu 1 / Batu #1</label>
            <div className="relative flex items-center bg-[#070b13] border border-slate-800 focus-within:border-cyan-400 rounded-[8px] focus-within:shadow-[0_0_8px_rgba(34,211,238,0.25)] h-[38px] px-2.5 transition-all">
              <input
                type="text"
                value={localBatu1}
                onChange={(e) => setLocalBatu1(e.target.value)}
                onFocus={(e) => e.target.select()}
                className="w-full bg-transparent border-none text-white text-[13px] font-semibold focus:outline-none placeholder:text-slate-600 outline-none select-text"
                placeholder="e.g., Batu Split 1-2"
              />
            </div>
          </div>

          {/* Batu 2 */}
          <div className="flex flex-col gap-1.5 font-sans">
            <label className="text-[12.5px] font-extrabold text-[#00ffd0] select-none">Batu 2 / Batu #2</label>
            <div className="relative flex items-center bg-[#070b13] border border-slate-800 focus-within:border-cyan-400 rounded-[8px] focus-within:shadow-[0_0_8px_rgba(34,211,238,0.25)] h-[38px] px-2.5 transition-all">
              <input
                type="text"
                value={localBatu2}
                onChange={(e) => setLocalBatu2(e.target.value)}
                onFocus={(e) => e.target.select()}
                className="w-full bg-transparent border-none text-white text-[13px] font-semibold focus:outline-none placeholder:text-slate-600 outline-none select-text"
                placeholder="e.g., Batu Split 2-3"
              />
            </div>
          </div>
        </div>

        {/* Buttons */}
        <div className="flex items-center justify-end gap-2 mt-2 pt-3 border-t border-slate-800/60 font-sans select-none">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-[#0c1220]/80 hover:bg-slate-850 border border-slate-800 text-slate-500 hover:text-white rounded-[6px] text-[11.5px] font-bold transition-all active:scale-95 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="px-4.5 py-1.5 bg-[#00e5ff] hover:bg-[#00ffd0] text-black rounded-[6px] text-[12px] font-extrabold transition-all active:scale-95 cursor-pointer shadow-md"
          >
            Simpan
          </button>
        </div>
      </div>
    </div>
  );
};
