import React, { useRef, useState } from "react";
import { Download, Upload, X, Check } from "lucide-react";
import { ImportMergeMode, parseMasterImportJson } from "../../lib/masterDataTransfer";

interface QuickExportImportButtonsProps<T> {
  category: "jmf" | "driverArmada" | "customers";
  entityLabel: string;
  onExport: () => void;
  onImportItems: (items: T[], mode: ImportMergeMode) => void;
  onError: (msg: string) => void;
}

export function QuickExportImportButtons<T>({
  category,
  entityLabel,
  onExport,
  onImportItems,
  onError,
}: QuickExportImportButtonsProps<T>) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [pendingItems, setPendingItems] = useState<T[] | null>(null);
  const [pendingFileName, setPendingFileName] = useState<string>("");
  const [importMode, setImportMode] = useState<ImportMergeMode>("replace");

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const { bundle, error } = parseMasterImportJson(text);
      if (!bundle) {
        onError(error || "File JSON tidak valid.");
        return;
      }

      let extracted: unknown[] | undefined;
      if (category === "jmf") extracted = bundle.data.jmfList;
      if (category === "driverArmada") extracted = bundle.data.driverArmadaList;
      if (category === "customers") extracted = bundle.data.customerList;

      if (!Array.isArray(extracted)) {
        onError(`File "${file.name}" tidak berisi data ${entityLabel}.`);
        return;
      }

      setPendingItems(extracted as T[]);
      setPendingFileName(file.name);
    } catch {
      onError("Gagal membaca file JSON.");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const confirmImport = () => {
    if (!pendingItems) return;
    onImportItems(pendingItems, importMode);
    setPendingItems(null);
    setPendingFileName("");
  };

  return (
    <>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onExport}
          title={`Export daftar ${entityLabel} ke file .json`}
          className="px-2.5 py-1.5 rounded bg-cyan-950/70 hover:bg-cyan-900/80 border border-cyan-500/45 text-[10px] font-mono font-bold text-cyan-200 flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <Download size={12} />
          <span>EXPORT {entityLabel.toUpperCase()}</span>
        </button>

        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          title={`Import daftar ${entityLabel} dari file .json`}
          className="px-2.5 py-1.5 rounded bg-amber-950/60 hover:bg-amber-900/75 border border-amber-500/45 text-[10px] font-mono font-bold text-amber-200 flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <Upload size={12} />
          <span>IMPORT {entityLabel.toUpperCase()}</span>
        </button>

        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          onChange={handleFileChange}
          className="hidden"
        />
      </div>

      {pendingItems && (
        <div className="fixed inset-0 z-[1100] bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#0b1329] border border-amber-400/50 rounded-[8px] shadow-2xl p-4 space-y-3 text-white">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <span className="text-xs font-sans font-black uppercase tracking-wider text-amber-300">
                KONFIRMASI IMPORT {entityLabel.toUpperCase()}
              </span>
              <button
                type="button"
                onClick={() => setPendingItems(null)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <div className="bg-[#060a14] border border-slate-800 rounded p-2.5 text-[10.5px] font-mono space-y-1">
              <div className="text-slate-300 truncate">
                File: <span className="text-white font-bold">{pendingFileName}</span>
              </div>
              <div className="text-amber-300 font-bold">
                Ditemukan {pendingItems.length} data {entityLabel} siap di-import.
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setImportMode("replace")}
                className={`p-2.5 rounded border text-left cursor-pointer ${
                  importMode === "replace"
                    ? "bg-amber-950/60 border-amber-400"
                    : "bg-[#060a14] border-slate-800 opacity-75"
                }`}
              >
                <div className="text-[10px] font-sans font-black text-amber-300 uppercase">
                  SAMAKAN PERSIS
                </div>
                <div className="text-[8.5px] font-mono text-slate-300 mt-0.5">
                  Ganti semua data {entityLabel} agar 100% sama dengan file.
                </div>
              </button>

              <button
                type="button"
                onClick={() => setImportMode("merge")}
                className={`p-2.5 rounded border text-left cursor-pointer ${
                  importMode === "merge"
                    ? "bg-cyan-950/60 border-cyan-400"
                    : "bg-[#060a14] border-slate-800 opacity-75"
                }`}
              >
                <div className="text-[10px] font-sans font-black text-cyan-300 uppercase">
                  GABUNGKAN
                </div>
                <div className="text-[8.5px] font-mono text-slate-300 mt-0.5">
                  Tambah yang baru &amp; update yang cocok tanpa hapus data lama.
                </div>
              </button>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingItems(null)}
                className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-mono font-bold text-slate-300 cursor-pointer"
              >
                BATAL
              </button>
              <button
                type="button"
                onClick={confirmImport}
                className="px-4 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-[10px] font-mono font-black flex items-center gap-1.5 cursor-pointer"
              >
                <Check size={13} />
                <span>TERAPKAN SEKARANG</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
