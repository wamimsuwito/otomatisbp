import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckSquare,
  ClipboardPaste,
  Eye,
  EyeOff,
  FileText,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  GeminiScannerConfig,
  GeminiScannerModel,
  ScannedJadwalItem,
  getEffectiveGeminiApiKey,
  loadGeminiScannerConfig,
  prepareDocumentForScanner,
  saveGeminiScannerConfig,
  scanSchedulePhotoWithGemini,
} from '../../lib/geminiScheduleScanner';
import { MediaCorType, normalizeHmiMutuBeton } from '../../lib/ticketingStore';

interface ScanFotoJadwalModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportRows: (items: ScannedJadwalItem[]) => void;
  targetGroupName?: string;
}

interface EditableScannedRow extends ScannedJadwalItem {
  tempId: string;
  selected: boolean;
}

export const ScanFotoJadwalModal: React.FC<ScanFotoJadwalModalProps> = ({
  isOpen,
  onClose,
  onImportRows,
  targetGroupName,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pdfBlobUrlRef = useRef<string | null>(null);

  const [config, setConfig] = useState<GeminiScannerConfig>(() => loadGeminiScannerConfig());
  const [showKeyConfig, setShowKeyConfig] = useState(false);
  const [showKeyText, setShowKeyText] = useState(false);
  const [draftApiKey, setDraftApiKey] = useState(config.apiKey);
  const [draftModel, setDraftModel] = useState<GeminiScannerModel>(config.model);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileKind, setFileKind] = useState<'image' | 'pdf'>('image');
  const [fileSizeKb, setFileSizeKb] = useState<number>(0);
  const [base64Data, setBase64Data] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>('image/jpeg');
  const [fileName, setFileName] = useState<string>('');
  const [extraInstruction, setExtraInstruction] = useState<string>('');

  const [isScanning, setIsScanning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [scannedRows, setScannedRows] = useState<EditableScannedRow[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);

  const effectiveKey = getEffectiveGeminiApiKey(config);

  const revokePreviousPdfUrl = () => {
    if (pdfBlobUrlRef.current) {
      URL.revokeObjectURL(pdfBlobUrlRef.current);
      pdfBlobUrlRef.current = null;
    }
  };

  useEffect(() => {
    return () => revokePreviousPdfUrl();
  }, []);

  // Sync saved config whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    const loaded = loadGeminiScannerConfig();
    setConfig(loaded);
    setDraftApiKey(loaded.apiKey);
    setDraftModel(loaded.model);
    const eff = getEffectiveGeminiApiKey(loaded);
    if (!eff.apiKey) {
      setShowKeyConfig(true);
    }
  }, [isOpen]);

  // Handle Ctrl+V paste image directly from WhatsApp Web / Snipping Tool
  useEffect(() => {
    if (!isOpen) return;
    const handlePaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith('image/') || item.type === 'application/pdf') {
          const blob = item.getAsFile();
          if (blob) {
            event.preventDefault();
            void handleLoadFileBlob(
              blob,
              item.type === 'application/pdf'
                ? 'Tempelan PDF (Ctrl+V).pdf'
                : 'Tempelan Clipboard (Ctrl+V)'
            );
            return;
          }
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleLoadFileBlob = async (blob: Blob, label: string) => {
    setErrorMsg(null);
    try {
      const prepared = await prepareDocumentForScanner(blob, label);
      revokePreviousPdfUrl();
      if (prepared.kind === 'pdf') {
        pdfBlobUrlRef.current = prepared.previewUrl;
      }
      setPreviewUrl(prepared.previewUrl);
      setFileKind(prepared.kind);
      setFileSizeKb(prepared.sizeKb);
      setBase64Data(prepared.base64Data);
      setMimeType(prepared.mimeType);
      setFileName(label);
      setScannedRows([]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat file.');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleLoadFileBlob(file, file.name);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (file.type.startsWith('image/') || isPdf) {
      void handleLoadFileBlob(file, file.name);
    } else {
      setErrorMsg('Pilih file foto (JPG, PNG, WEBP) atau dokumen PDF (.pdf).');
    }
  };

  const handleSaveApiConfig = () => {
    const next: GeminiScannerConfig = {
      apiKey: draftApiKey.trim(),
      model: draftModel,
    };
    saveGeminiScannerConfig(next);
    setConfig(next);
    setShowKeyConfig(false);
    setErrorMsg(null);
  };

  const handleRunScan = async () => {
    if (!base64Data) {
      setErrorMsg('Pilih foto/PDF atau tempel gambar (Ctrl+V) terlebih dahulu.');
      return;
    }
    const keyToUse = getEffectiveGeminiApiKey(config).apiKey;
    if (!keyToUse) {
      setShowKeyConfig(true);
      setErrorMsg('Masukkan kunci akses terlebih dahulu sebelum mulai membaca file.');
      return;
    }

    setIsScanning(true);
    setErrorMsg(null);
    try {
      const extracted = await scanSchedulePhotoWithGemini({
        base64Data,
        mimeType,
        apiKey: keyToUse,
        model: config.model,
        extraInstruction,
      });

      setScannedRows(
        extracted.map((item, idx) => ({
          ...item,
          tempId: `SCAN-${Date.now()}-${idx}`,
          selected: true,
        }))
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca file.');
    } finally {
      setIsScanning(false);
    }
  };

  const updateScannedField = <K extends keyof EditableScannedRow>(
    tempId: string,
    field: K,
    value: EditableScannedRow[K]
  ) => {
    setScannedRows((prev) =>
      prev.map((r) => (r.tempId === tempId ? { ...r, [field]: value } : r))
    );
  };

  const removeScannedRow = (tempId: string) => {
    setScannedRows((prev) => prev.filter((r) => r.tempId !== tempId));
  };

  const selectedCount = scannedRows.filter((r) => r.selected).length;

  const handleConfirmImport = () => {
    const chosen = scannedRows
      .filter((r) => r.selected)
      .map(({ tempId: _id, selected: _sel, ...rest }) => ({
        ...rest,
        mutuBeton: normalizeHmiMutuBeton(rest.mutuBeton),
      }));
    if (chosen.length === 0) {
      setErrorMsg('Centang minimal 1 baris hasil pembacaan untuk dimasukkan ke Jadwal Hari Ini.');
      return;
    }
    onImportRows(chosen);
    revokePreviousPdfUrl();
    setPreviewUrl(null);
    setBase64Data(null);
    setFileName('');
    setFileSizeKb(0);
    setScannedRows([]);
    setErrorMsg(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 md:p-5">
      <div className="w-full max-w-[1260px] max-h-[92vh] bg-[#0c1426] border border-cyan-500/40 rounded-xl shadow-2xl flex flex-col overflow-hidden">
        {/* HEADER */}
        <div className="px-5 py-3.5 bg-[#0f1a33] border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-cyan-500/25 to-violet-500/25 border border-cyan-400/50 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-cyan-300" />
            </div>
            <div>
              <h3 className="text-sm font-black uppercase tracking-wide text-white">
                Scan Foto atau PDF
              </h3>
              <p className="text-[11px] text-slate-400">
                Upload foto kertas, screenshot WhatsApp, atau file PDF → otomatis isi kolom Jadwal Hari Ini
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowKeyConfig((v) => !v)}
              className={`px-3 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 border cursor-pointer transition-colors ${
                effectiveKey.apiKey
                  ? 'bg-slate-900 border-emerald-500/40 text-emerald-300 hover:border-emerald-400'
                  : 'bg-amber-950/70 border-amber-500/60 text-amber-200 hover:bg-amber-900/60'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{effectiveKey.apiKey ? 'Kunci Akses Siap' : 'Atur Kunci Akses'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              aria-label="Tutup jendela scan"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* COLLAPSIBLE ACCESS KEY SETTINGS */}
        {showKeyConfig && (
          <div className="px-5 py-3.5 bg-slate-950/90 border-b border-slate-800 shrink-0">
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[260px]">
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Kunci Akses Pembacaan Dokumen (disimpan lokal di komputer Admin ini)
                </label>
                <div className="relative">
                  <input
                    type={showKeyText ? 'text' : 'password'}
                    value={draftApiKey}
                    onChange={(e) => setDraftApiKey(e.target.value)}
                    placeholder="Masukkan kunci akses pembacaan dokumen..."
                    className="w-full bg-slate-900 border border-slate-700 focus:border-cyan-400 rounded-md pl-3 pr-10 py-1.5 text-xs font-mono text-white outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKeyText((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    title={showKeyText ? 'Sembunyikan' : 'Tampilkan'}
                  >
                    {showKeyText ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {effectiveKey.source === 'env' && !draftApiKey && (
                  <p className="text-[10px] text-emerald-300 mt-1">
                    Kunci akses sistem aktif. Untuk komputer kantor, Anda juga dapat menyimpan kunci akses sendiri di kolom ini.
                  </p>
                )}
              </div>

              <div className="w-52">
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Mode Pembacaan
                </label>
                <select
                  value={draftModel}
                  onChange={(e) => setDraftModel(e.target.value as GeminiScannerModel)}
                  className="w-full bg-slate-900 border border-slate-700 focus:border-cyan-400 rounded-md px-2.5 py-1.5 text-xs font-semibold text-cyan-200 outline-none"
                >
                  <option value="gemini-2.5-flash-lite">Mode Utama (Stabil &amp; Cepat)</option>
                  <option value="gemini-2.5-flash">Mode Presisi Tinggi</option>
                  <option value="gemini-2.0-flash">Mode Cadangan</option>
                </select>
              </div>

              <button
                type="button"
                onClick={handleSaveApiConfig}
                className="px-4 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wide flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Simpan Kunci</span>
              </button>
            </div>
          </div>
        )}

        {/* ERROR BANNER */}
        {errorMsg && (
          <div className="px-5 pt-3 shrink-0">
            <div className="rounded-md bg-red-950/85 border border-red-500/60 px-3.5 py-2 text-xs text-red-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
                <span>{errorMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                className="text-red-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* BODY: LEFT PHOTO/PDF INPUT + RIGHT EXTRACTED PREVIEW TABLE */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 p-5 overflow-hidden">
          {/* LEFT PANEL: UPLOAD / PASTE PHOTO OR PDF */}
          <div className="lg:col-span-4 flex flex-col gap-3 min-h-0">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.pdf,application/pdf"
              onChange={handleFileChange}
              className="hidden"
            />

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={handleDrop}
              className={`flex-1 min-h-[220px] rounded-lg border-2 border-dashed flex flex-col items-center justify-center p-3 overflow-hidden transition-colors ${
                isDragOver
                  ? 'border-cyan-400 bg-cyan-950/30'
                  : previewUrl
                  ? 'border-slate-700 bg-slate-950'
                  : 'border-slate-700 bg-slate-950/70 hover:border-cyan-500/60'
              }`}
            >
              {previewUrl ? (
                <div className="w-full h-full flex flex-col gap-2 min-h-0">
                  <div className="flex items-center justify-between text-[11px] text-slate-400 px-1 shrink-0">
                    <span className="truncate flex items-center gap-1.5">
                      {fileKind === 'pdf' ? (
                        <FileText className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      ) : (
                        <ImageIcon className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      )}
                      <span className="truncate">{fileName || 'File terpilih'}</span>
                      {fileSizeKb > 0 && (
                        <span className="text-[10px] font-mono text-slate-500 shrink-0">
                          ({fileSizeKb} KB)
                        </span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-cyan-300 hover:text-cyan-200 font-bold cursor-pointer shrink-0 ml-2"
                    >
                      Ganti File
                    </button>
                  </div>

                  {fileKind === 'pdf' ? (
                    <div className="flex-1 min-h-0 rounded bg-slate-900 border border-slate-800 overflow-hidden flex flex-col">
                      <iframe
                        src={previewUrl}
                        title="Preview Dokumen PDF"
                        className="w-full flex-1 min-h-[200px] bg-white"
                      />
                    </div>
                  ) : (
                    <div className="flex-1 min-h-0 overflow-auto rounded bg-black/50 flex items-center justify-center">
                      <img
                        src={previewUrl}
                        alt="Preview foto jadwal pengecoran"
                        className="max-w-full max-h-full object-contain"
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-center space-y-3 p-4">
                  <div className="w-12 h-12 mx-auto rounded-full bg-cyan-500/10 border border-cyan-400/40 flex items-center justify-center">
                    <Camera className="w-6 h-6 text-cyan-300" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-200">
                      Upload Foto Kertas, Screenshot WA, atau File PDF
                    </p>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Tarik file Foto/PDF ke sini, pilih file, atau langsung tekan{' '}
                      <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-600 text-cyan-300 font-mono text-[10px]">
                        Ctrl + V
                      </kbd>{' '}
                      dari WhatsApp Web.
                    </p>
                  </div>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3.5 py-2 rounded-md bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Pilih Foto / PDF</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* OPTIONAL HELPER NOTE */}
            <div className="shrink-0">
              <label className="block text-[11px] font-bold text-slate-400 mb-1">
                Petunjuk Tambahan (opsional)
              </label>
              <input
                type="text"
                value={extraInstruction}
                onChange={(e) => setExtraInstruction(e.target.value)}
                placeholder="Contoh: Ambil hanya yang tanggal hari ini, atau media cor default Manual"
                className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-md px-3 py-1.5 text-xs text-white outline-none"
              />
            </div>

            {/* SCAN BUTTON */}
            <button
              type="button"
              disabled={!base64Data || isScanning}
              onClick={handleRunScan}
              className="w-full py-2.5 rounded-md bg-gradient-to-r from-cyan-600 to-violet-600 hover:from-cyan-500 hover:to-violet-500 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg cursor-pointer transition-all shrink-0"
            >
              {isScanning ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Sedang Membaca {fileKind === 'pdf' ? 'PDF' : 'Foto'}...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Klik untuk Baca Foto</span>
                </>
              )}
            </button>
          </div>

          {/* RIGHT PANEL: EXTRACTED RESULT PREVIEW & QUICK EDIT */}
          <div className="lg:col-span-8 bg-[#080f1d] border border-slate-800 rounded-lg flex flex-col min-h-0 overflow-hidden">
            <div className="px-3.5 py-2.5 bg-[#0f1a30] border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
              <div className="text-xs font-black uppercase tracking-wide text-slate-200 flex items-center gap-2">
                <span>Hasil Pembacaan (Bisa Diedit Sebelum Masuk Tabel)</span>
                {scannedRows.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-mono text-[10px]">
                    {selectedCount} / {scannedRows.length} dipilih
                  </span>
                )}
              </div>
              {scannedRows.length > 0 && (
                <span className="text-[10px] text-slate-400 hidden sm:inline">
                  Periksa angka/ejaan sebelum klik Masukkan ke Jadwal
                </span>
              )}
            </div>

            <div className="flex-1 overflow-auto">
              {scannedRows.length === 0 ? (
                <div className="h-full min-h-[240px] flex flex-col items-center justify-center p-6 text-center text-slate-400 gap-2.5">
                  <ClipboardPaste className="w-8 h-8 text-slate-600" />
                  <p className="text-xs font-bold text-slate-300">
                    Hasil pembacaan akan muncul di sini
                  </p>
                  <p className="text-[11px] text-slate-500 max-w-md leading-relaxed">
                    1. Pilih file Foto/PDF atau tekan <strong className="text-slate-300">Ctrl+V</strong> untuk menempel gambar request.<br />
                    2. Klik <strong className="text-cyan-300">Klik untuk Baca Foto</strong>.<br />
                    3. Cek hasilnya lalu klik <strong className="text-emerald-300">Masukkan ke Jadwal Hari Ini</strong>.
                  </p>
                </div>
              ) : (
                <table className="w-full border-collapse text-left min-w-[760px]">
                  <thead className="sticky top-0 z-10 bg-slate-950 border-b border-slate-800 text-[10px] font-black uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-2 py-2 text-center w-9">Pilih</th>
                      <th className="px-2 py-2 min-w-[130px]">Pelanggan</th>
                      <th className="px-2 py-2 min-w-[140px]">Lokasi</th>
                      <th className="px-2 py-2 w-[88px]">Mutu</th>
                      <th className="px-2 py-2 w-[78px]">Slump</th>
                      <th className="px-2 py-2 w-[92px]">Vol Request (m³)</th>
                      <th className="px-2 py-2 min-w-[110px]">PIC Lapangan</th>
                      <th className="px-2 py-2 text-center w-[76px]">Media</th>
                      <th className="px-2 py-2 text-center w-9"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-xs">
                    {scannedRows.map((row) => (
                      <React.Fragment key={row.tempId}>
                        <tr
                          className={
                            row.selected
                              ? 'bg-emerald-950/10 hover:bg-slate-900/60'
                              : 'opacity-45 bg-slate-950/40'
                          }
                        >
                          <td className="px-2 py-2 text-center">
                            <button
                              type="button"
                              onClick={() => updateScannedField(row.tempId, 'selected', !row.selected)}
                              className="text-emerald-400 hover:text-emerald-300 cursor-pointer"
                              aria-label="Pilih baris ini"
                            >
                              {row.selected ? (
                                <CheckSquare className="w-4 h-4" />
                              ) : (
                                <Square className="w-4 h-4 text-slate-500" />
                              )}
                            </button>
                          </td>
                          <td className="px-1.5 py-2">
                            <input
                              type="text"
                              value={row.pelanggan}
                              onChange={(e) =>
                                updateScannedField(row.tempId, 'pelanggan', e.target.value)
                              }
                              className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-2 py-1 text-white outline-none"
                            />
                          </td>
                          <td className="px-1.5 py-2">
                            <input
                              type="text"
                              value={row.lokasi}
                              onChange={(e) =>
                                updateScannedField(row.tempId, 'lokasi', e.target.value)
                              }
                              className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-2 py-1 text-white outline-none"
                            />
                          </td>
                          <td className="px-1.5 py-2">
                            <input
                              type="text"
                              list="ticketing-mutu-list"
                              value={row.mutuBeton}
                              onChange={(e) =>
                                updateScannedField(
                                  row.tempId,
                                  'mutuBeton',
                                  e.target.value.toUpperCase()
                                )
                              }
                              onBlur={(e) =>
                                updateScannedField(
                                  row.tempId,
                                  'mutuBeton',
                                  normalizeHmiMutuBeton(e.target.value)
                                )
                              }
                              className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-1.5 py-1 font-mono font-bold text-amber-300 outline-none"
                            />
                          </td>
                          <td className="px-1.5 py-2">
                            <input
                              type="text"
                              list="ticketing-slump-list"
                              value={row.slump}
                              onChange={(e) =>
                                updateScannedField(row.tempId, 'slump', e.target.value)
                              }
                              className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-1.5 py-1 font-mono text-slate-100 outline-none"
                            />
                          </td>
                          <td className="px-1.5 py-2">
                            <input
                              type="number"
                              min={0}
                              step="0.5"
                              value={row.volume}
                              onChange={(e) =>
                                updateScannedField(row.tempId, 'volume', e.target.value)
                              }
                              className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-1.5 py-1 font-mono font-bold text-white text-right outline-none"
                            />
                          </td>
                          <td className="px-1.5 py-2">
                            <input
                              type="text"
                              value={row.picLapangan}
                              onChange={(e) =>
                                updateScannedField(row.tempId, 'picLapangan', e.target.value)
                              }
                              className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-2 py-1 text-slate-200 outline-none"
                            />
                          </td>
                          <td className="px-1.5 py-2 text-center">
                            <select
                              value={row.mediaCor}
                              onChange={(e) =>
                                updateScannedField(
                                  row.tempId,
                                  'mediaCor',
                                  e.target.value as MediaCorType
                                )
                              }
                              className="bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-1.5 py-1 font-mono font-bold text-cyan-300 outline-none"
                            >
                              <option value="CP">CP</option>
                              <option value="M">M</option>
                            </select>
                          </td>
                          <td className="px-1.5 py-2 text-center">
                            <button
                              type="button"
                              onClick={() => removeScannedRow(row.tempId)}
                              className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                              title="Hapus baris"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                        {row.catatan && (
                          <tr className="bg-amber-950/25">
                            <td colSpan={9} className="px-3 py-1 text-[10px] text-amber-300">
                              <span className="font-bold">Catatan:</span> {row.catatan}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>

        {/* FOOTER ACTIONS */}
        <div className="px-5 py-3 bg-slate-950/80 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <p className="text-[11px] text-slate-400">
            Tips: Bisa pilih file Foto/PDF atau langsung copy gambar dari WhatsApp Web lalu tekan{' '}
            <strong className="text-cyan-300">Ctrl + V</strong> di jendela ini.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
            >
              Tutup
            </button>
            <button
              type="button"
              disabled={selectedCount === 0}
              onClick={handleConfirmImport}
              className="px-5 py-2 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-xs font-black uppercase tracking-wide flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Check className="w-4 h-4" />
              <span>
                Masukkan {selectedCount} Baris ke {targetGroupName || 'Jadwal Hari Ini'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
