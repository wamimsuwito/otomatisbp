import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, Scale, X } from 'lucide-react';
import { MaterialConversionConfig, formatNumberId } from '../../lib/ticketingStore';

interface MaterialConversionModalProps {
  isOpen: boolean;
  config: MaterialConversionConfig;
  onClose: () => void;
  onSave: (next: MaterialConversionConfig) => void;
}

export const MaterialConversionModal: React.FC<MaterialConversionModalProps> = ({
  isOpen,
  config,
  onClose,
  onSave,
}) => {
  const [pasirInput, setPasirInput] = useState<string>('');
  const [batuInput, setBatuInput] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setPasirInput(String(config.pasirKgPerM3));
    setBatuInput(String(config.batuKgPerM3));
    setErrorMsg(null);
  }, [isOpen, config]);

  if (!isOpen) return null;

  const parsedPasir = parseFloat(pasirInput.replace(',', '.'));
  const parsedBatu = parseFloat(batuInput.replace(',', '.'));

  const handleSubmit = () => {
    if (!Number.isFinite(parsedPasir) || parsedPasir <= 0) {
      setErrorMsg('Nilai konversi Pasir (kg/m³) harus angka lebih dari 0.');
      return;
    }
    if (!Number.isFinite(parsedBatu) || parsedBatu <= 0) {
      setErrorMsg('Nilai konversi Batu (kg/m³) harus angka lebih dari 0.');
      return;
    }
    onSave({
      pasirKgPerM3: Math.round(parsedPasir * 100) / 100,
      batuKgPerM3: Math.round(parsedBatu * 100) / 100,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#0d1629] border border-cyan-500/50 rounded-xl shadow-2xl overflow-hidden">
        {/* HEADER */}
        <div className="px-5 py-3.5 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Scale className="w-5 h-5 text-cyan-400 shrink-0" />
            <div>
              <h3 className="text-sm font-black uppercase tracking-wide text-white">
                Nilai Konversi Batu & Pasir
              </h3>
              <p className="text-[11px] text-slate-400">
                Berat jenis untuk mengubah total timbangan HMI (KG) menjadi satuan M³
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white cursor-pointer"
            aria-label="Tutup pengaturan konversi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* BODY */}
        <div className="p-5 space-y-4 text-xs text-slate-200">
          {errorMsg && (
            <div className="rounded-md bg-red-950/80 border border-red-500/60 px-3 py-2 text-xs text-red-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">
                Konversi Pasir (KG / M³):
              </label>
              <input
                type="number"
                min={1}
                step="10"
                value={pasirInput}
                onChange={(e) => {
                  setPasirInput(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="1400"
                className="w-full bg-slate-950 border border-cyan-500/50 focus:border-cyan-400 rounded-md px-3 py-2 font-mono font-black text-amber-300 text-right outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">
                Konversi Batu (KG / M³):
              </label>
              <input
                type="number"
                min={1}
                step="10"
                value={batuInput}
                onChange={(e) => {
                  setBatuInput(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="1350"
                className="w-full bg-slate-950 border border-cyan-500/50 focus:border-cyan-400 rounded-md px-3 py-2 font-mono font-black text-cyan-300 text-right outline-none"
              />
            </div>
          </div>

          <div className="rounded-lg bg-slate-950/90 border border-slate-800 p-3 space-y-1.5 text-[11px] text-slate-300">
            <div className="font-bold text-cyan-300 uppercase text-[10px] tracking-wider">
              Rumus Konversi Otomatis
            </div>
            <div className="font-mono">
              • Pasir (m³) = Total Pasir HMI (kg) ÷{' '}
              <strong className="text-amber-300">
                {Number.isFinite(parsedPasir) && parsedPasir > 0 ? formatNumberId(parsedPasir) : '-'}
              </strong>
            </div>
            <div className="font-mono">
              • Batu (m³) = Total Batu HMI (kg) ÷{' '}
              <strong className="text-cyan-300">
                {Number.isFinite(parsedBatu) && parsedBatu > 0 ? formatNumberId(parsedBatu) : '-'}
              </strong>
            </div>
            <div className="text-slate-400 pt-1">
              Contoh: 14.000 kg pasir ÷ {Number.isFinite(parsedPasir) && parsedPasir > 0 ? parsedPasir : 1400} ={' '}
              <strong className="text-white font-mono">
                {Number.isFinite(parsedPasir) && parsedPasir > 0
                  ? formatNumberId(14000 / parsedPasir)
                  : '0'}{' '}
                m³
              </strong>
            </div>
          </div>
        </div>

        {/* FOOTER */}
        <div className="px-5 py-3 bg-slate-950/80 border-t border-slate-800 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="px-4 py-2 rounded-md bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-black uppercase tracking-wide flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Check className="w-4 h-4" />
            <span>Simpan Konversi</span>
          </button>
        </div>
      </div>
    </div>
  );
};
