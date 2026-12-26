import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FlaskConical,
  ImagePlus,
  Layers,
  MapPin,
  Smartphone,
  Thermometer,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  QC_SPECIMEN_TYPE_LABELS,
  QC_UMUR_UJI_PRESETS,
  QcPhotoAttachment,
  QcSampleSpecimenType,
  QcSlumpSampleReport,
  compressImageFileToDataUrl,
  evaluateSlumpAgainstTarget,
} from '../../lib/qcStore';
import { formatNumberId } from '../../lib/ticketingStore';

export interface QcCastingLocationOption {
  locationKey: string;
  bukaJalurId: string | null;
  proyek: string;
  kontraktor: string;
  lokasiCor: string;
  mutuBeton: string;
  slumpTarget: string;
  volumeRequest: number;
  volumeRealisasi: number;
  statusCor: 'BERJALAN' | 'SELESAI';
  isLiveMixing: boolean;
  batchingPlant: string;
  mediaCor?: string;
  openedAt: string | null;
  closedAt: string | null;
}

interface SlumpSampleMobileFormModalProps {
  isOpen: boolean;
  operationalDate: string;
  locations: QcCastingLocationOption[];
  initialLocationKey: string | null;
  defaultQcMemberName: string;
  knownQcMemberNames: string[];
  onClose: () => void;
  onSubmitReport: (report: QcSlumpSampleReport) => void;
  onNotify: (type: 'success' | 'warning' | 'error', text: string) => void;
}

const getNowHHmm = (): string => {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
};

export const SlumpSampleMobileFormModal: React.FC<SlumpSampleMobileFormModalProps> = ({
  isOpen,
  operationalDate,
  locations,
  initialLocationKey,
  defaultQcMemberName,
  knownQcMemberNames,
  onClose,
  onSubmitReport,
  onNotify,
}) => {
  const [selectedLocationKey, setSelectedLocationKey] = useState<string>('');
  const [namaAnggotaQc, setNamaAnggotaQc] = useState<string>('');
  const [waktuPengambilan, setWaktuPengambilan] = useState<string>(getNowHHmm());
  const [noTmAtauSuratJalan, setNoTmAtauSuratJalan] = useState<string>('');
  const [slumpAktualCm, setSlumpAktualCm] = useState<string>('');
  const [suhuBetonC, setSuhuBetonC] = useState<string>('');
  const [jenisBendaUji, setJenisBendaUji] = useState<QcSampleSpecimenType>('SILINDER_15x30');
  const [jumlahSamplePcs, setJumlahSamplePcs] = useState<string>('3');
  const [kodeSample, setKodeSample] = useState<string>('');
  const [rencanaUmurUji, setRencanaUmurUji] = useState<string>(QC_UMUR_UJI_PRESETS[0]);
  const [catatanLapangan, setCatatanLapangan] = useState<string>('');
  const [fotoSample, setFotoSample] = useState<QcPhotoAttachment[]>([]);
  const [fotoSlump, setFotoSlump] = useState<QcPhotoAttachment[]>([]);
  const [isProcessingPhoto, setIsProcessingPhoto] = useState<boolean>(false);
  const [showErrors, setShowErrors] = useState<boolean>(false);

  const sampleFileInputRef = useRef<HTMLInputElement | null>(null);
  const slumpFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const defaultLoc =
      (initialLocationKey && locations.some((l) => l.locationKey === initialLocationKey)
        ? initialLocationKey
        : locations[0]?.locationKey) || '';
    setSelectedLocationKey(defaultLoc);
    setNamaAnggotaQc(defaultQcMemberName || '');
    setWaktuPengambilan(getNowHHmm());
    setNoTmAtauSuratJalan('');
    setSlumpAktualCm('');
    setSuhuBetonC('');
    setJenisBendaUji('SILINDER_15x30');
    setJumlahSamplePcs('3');
    setKodeSample('');
    setRencanaUmurUji(QC_UMUR_UJI_PRESETS[0]);
    setCatatanLapangan('');
    setFotoSample([]);
    setFotoSlump([]);
    setShowErrors(false);
  }, [isOpen, initialLocationKey, locations, defaultQcMemberName]);

  const selectedLocation = useMemo(
    () => locations.find((l) => l.locationKey === selectedLocationKey) || null,
    [locations, selectedLocationKey]
  );

  const slumpEval = useMemo(
    () => evaluateSlumpAgainstTarget(slumpAktualCm, selectedLocation?.slumpTarget || ''),
    [slumpAktualCm, selectedLocation?.slumpTarget]
  );

  const parsedSamplePcs = useMemo(() => {
    const n = parseInt(jumlahSamplePcs.trim(), 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [jumlahSamplePcs]);

  const missingChecklist = useMemo(() => {
    const missing: string[] = [];
    if (!selectedLocation) missing.push('Pilih Lokasi Pengecoran');
    if (!namaAnggotaQc.trim()) missing.push('Nama Anggota QC / Pembuat Sample');
    if (!slumpAktualCm.trim() || !Number.isFinite(parseFloat(slumpAktualCm.replace(',', '.')))) {
      missing.push('Hasil Slump Aktual (cm)');
    }
    if (parsedSamplePcs < 1) missing.push('Jumlah Sample (minimal 1 pcs)');
    if (fotoSample.length < 1) missing.push('Minimal 1 Foto Hasil Pembuatan Sample');
    if (fotoSlump.length < 1) missing.push('Minimal 1 Foto Hasil Slump Test');
    return missing;
  }, [selectedLocation, namaAnggotaQc, slumpAktualCm, parsedSamplePcs, fotoSample.length, fotoSlump.length]);

  const handleUploadPhotos = async (
    files: FileList | null,
    target: 'sample' | 'slump'
  ) => {
    if (!files || files.length === 0) return;
    setIsProcessingPhoto(true);
    try {
      const added: QcPhotoAttachment[] = [];
      const nowIso = new Date().toISOString();
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (!file.type.startsWith('image/')) continue;
        const dataUrl = await compressImageFileToDataUrl(file, 960, 0.72);
        added.push({
          id: `PH-${target.toUpperCase()}-${Date.now().toString(36)}-${i}-${Math.random()
            .toString(36)
            .slice(2, 5)}`,
          dataUrl,
          fileName: file.name || `foto-${target}-${i + 1}.jpg`,
          capturedAt: nowIso,
        });
      }
      if (added.length === 0) {
        onNotify('warning', 'Pilih file gambar (JPG, PNG, atau WEBP).');
        return;
      }
      if (target === 'sample') {
        setFotoSample((prev) => [...prev, ...added]);
      } else {
        setFotoSlump((prev) => [...prev, ...added]);
      }
    } catch {
      onNotify('error', 'Gagal memproses foto yang diunggah. Coba lagi dengan gambar lain.');
    } finally {
      setIsProcessingPhoto(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (missingChecklist.length > 0 || !selectedLocation) {
      setShowErrors(true);
      onNotify(
        'warning',
        `Laporan QC belum lengkap. Wajib diisi/diunggah: ${missingChecklist.join(', ')}.`
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const compactDate = operationalDate.replace(/-/g, '').slice(4); // MMDD
    const autoKode =
      kodeSample.trim() ||
      `${(selectedLocation.mutuBeton || 'BETON').replace(/\s+/g, '')}-${compactDate}-${waktuPengambilan.replace(':', '')}`;

    const report: QcSlumpSampleReport = {
      id: `QC-SS-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
      operationalDate,
      locationKey: selectedLocation.locationKey,
      bukaJalurId: selectedLocation.bukaJalurId,
      proyek: selectedLocation.proyek,
      kontraktor: selectedLocation.kontraktor,
      lokasiCor: selectedLocation.lokasiCor,
      mutuBeton: selectedLocation.mutuBeton,
      slumpTarget: selectedLocation.slumpTarget,
      batchingPlant: selectedLocation.batchingPlant || '-',
      namaAnggotaQc: namaAnggotaQc.trim(),
      waktuPengambilan: waktuPengambilan.trim() || getNowHHmm(),
      noTmAtauSuratJalan: noTmAtauSuratJalan.trim(),
      slumpAktualCm: slumpAktualCm.trim().replace(',', '.'),
      statusSlump: slumpEval.status,
      suhuBetonC: suhuBetonC.trim().replace(',', '.'),
      jenisBendaUji,
      jumlahSamplePcs: parsedSamplePcs,
      kodeSample: autoKode,
      rencanaUmurUji: rencanaUmurUji.trim() || QC_UMUR_UJI_PRESETS[0],
      catatanLapangan: catatanLapangan.trim(),
      fotoSample,
      fotoSlump,
      source: 'INPUT_QC_WEB',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    onSubmitReport(report);
    onClose();
  };

  if (!isOpen) return null;

  const suhuNum = parseFloat(suhuBetonC.trim().replace(',', '.'));
  const isSuhuTinggi = Number.isFinite(suhuNum) && suhuNum > 35;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 md:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[92vh] bg-[#0b1222] border border-teal-500/50 rounded-2xl shadow-2xl shadow-black/80 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* HEADER */}
        <div className="px-4 py-3 bg-[#0f1a30] border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-teal-500/20 border border-teal-400/50 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5 text-teal-300" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black uppercase tracking-wider text-white truncate">
                Form Laporan Anggota QC — Slump &amp; Sample
              </h3>
              <p className="text-[11px] text-slate-400 truncate">
                Format standar Aplikasi Android Anggota QC (wajib lampirkan foto pembuatan sample &amp; foto slump test)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
            aria-label="Tutup form"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* BODY */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
            <datalist id="qc-member-name-suggestions">
              {knownQcMemberNames.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
            <datalist id="qc-umur-uji-suggestions">
              {QC_UMUR_UJI_PRESETS.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>

            {showErrors && missingChecklist.length > 0 && (
              <div className="rounded-lg bg-rose-950/60 border border-rose-500/70 px-3.5 py-2.5 text-xs text-rose-100 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-black uppercase tracking-wide text-rose-200">
                    Laporan Belum Dapat Dikirim ({missingChecklist.length} Wajib Dilengkapi):
                  </div>
                  <div className="text-[11px] text-rose-200/90 mt-0.5">
                    {missingChecklist.join(' • ')}
                  </div>
                </div>
              </div>
            )}

            {/* 1. PILIH LOKASI PENGECORAN HARI INI */}
            <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
              <label className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-teal-200">
                <MapPin className="w-3.5 h-3.5 text-teal-400" />
                <span>1. Pilih Lokasi Pengecoran Hari Ini (Berjalan / Selesai)</span>
                <span className="text-rose-400">*</span>
              </label>

              {locations.length === 0 ? (
                <div className="rounded-lg bg-amber-950/40 border border-amber-500/40 px-3 py-2.5 text-xs text-amber-200">
                  Belum ada lokasi pengecoran yang sedang berjalan (Buka Jalur) atau selesai cor pada tanggal ini.
                </div>
              ) : (
                <>
                  <select
                    value={selectedLocationKey}
                    onChange={(e) => setSelectedLocationKey(e.target.value)}
                    className={`w-full h-10 rounded-lg px-3 text-xs font-bold text-white outline-none cursor-pointer border ${
                      showErrors && !selectedLocation
                        ? 'bg-rose-950/30 border-rose-500'
                        : 'bg-slate-900 border-teal-500/50 focus:border-teal-400'
                    }`}
                  >
                    {locations.map((loc) => (
                      <option key={loc.locationKey} value={loc.locationKey}>
                        [{loc.statusCor === 'BERJALAN' ? 'SEDANG COR' : 'SELESAI'}] {loc.lokasiCor} —{' '}
                        {loc.kontraktor} ({loc.mutuBeton || '-'} | Slump {loc.slumpTarget || '-'})
                      </option>
                    ))}
                  </select>

                  {selectedLocation && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px]">
                      <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-2.5 py-1.5">
                        <div className="text-[9.5px] uppercase text-slate-400 font-bold">Status Cor</div>
                        <div
                          className={`font-black ${
                            selectedLocation.statusCor === 'BERJALAN'
                              ? 'text-emerald-300'
                              : 'text-sky-300'
                          }`}
                        >
                          {selectedLocation.statusCor === 'BERJALAN' ? '● SEDANG COR' : '✓ SELESAI COR'}
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-2.5 py-1.5">
                        <div className="text-[9.5px] uppercase text-slate-400 font-bold">Mutu / Target Slump</div>
                        <div className="font-mono font-black text-amber-200">
                          {selectedLocation.mutuBeton || '-'} • {selectedLocation.slumpTarget || '-'} cm
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-2.5 py-1.5">
                        <div className="text-[9.5px] uppercase text-slate-400 font-bold">Realisasi / Req</div>
                        <div className="font-mono font-black text-cyan-200">
                          {formatNumberId(selectedLocation.volumeRealisasi)} /{' '}
                          {formatNumberId(selectedLocation.volumeRequest)} m³
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-2.5 py-1.5">
                        <div className="text-[9.5px] uppercase text-slate-400 font-bold">Kontraktor / BP</div>
                        <div className="font-bold text-slate-100 truncate">
                          {selectedLocation.kontraktor || '-'} ({selectedLocation.batchingPlant || '-'})
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* 2. IDENTITAS ANGGOTA QC & WAKTU */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-6 space-y-1">
                <label className="flex items-center gap-1 text-[10.5px] font-black uppercase tracking-wider text-slate-200">
                  <User className="w-3.5 h-3.5 text-teal-400" />
                  <span>Nama Anggota QC / Pembuat Sample</span>
                  <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  list="qc-member-name-suggestions"
                  value={namaAnggotaQc}
                  onChange={(e) => setNamaAnggotaQc(e.target.value)}
                  placeholder="Contoh: Budi Santoso"
                  className={`w-full h-9 rounded-md px-2.5 text-xs font-bold text-white placeholder:text-slate-500 outline-none border ${
                    showErrors && !namaAnggotaQc.trim()
                      ? 'bg-rose-950/30 border-rose-500 ring-1 ring-rose-500/40'
                      : 'bg-slate-900 border-slate-700 focus:border-teal-400'
                  }`}
                />
                <p className="text-[10px] text-slate-500">
                  1 lokasi cor dapat diisi oleh beberapa anggota QC secara terpisah.
                </p>
              </div>
              <div className="sm:col-span-3 space-y-1">
                <label className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-300">
                  Jam Ambil (WIB)
                </label>
                <input
                  type="time"
                  value={waktuPengambilan}
                  onChange={(e) => setWaktuPengambilan(e.target.value)}
                  className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-teal-400 rounded-md px-2.5 text-xs font-mono text-white outline-none"
                />
              </div>
              <div className="sm:col-span-3 space-y-1">
                <label className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-300">
                  No. TM / No. SJ
                </label>
                <input
                  type="text"
                  value={noTmAtauSuratJalan}
                  onChange={(e) => setNoTmAtauSuratJalan(e.target.value.toUpperCase())}
                  placeholder="TM-05 / SJ-12"
                  className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-teal-400 rounded-md px-2.5 text-xs font-mono text-white placeholder:text-slate-500 outline-none"
                />
              </div>
            </div>

            {/* 3. HASIL SLUMP TEST & DATA SAMPLE */}
            <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-cyan-200">
                  <FlaskConical className="w-3.5 h-3.5 text-cyan-400" />
                  <span>2. Hasil Slump Test &amp; Pembuatan Sample Benda Uji</span>
                </span>
                {slumpEval.aktualValue !== null && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                      slumpEval.status === 'MASUK_SPEK'
                        ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                        : slumpEval.status === 'BATAS_TOLERANSI'
                        ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                        : 'bg-rose-500/20 text-rose-200 border-rose-400/50'
                    }`}
                  >
                    {slumpEval.status === 'MASUK_SPEK'
                      ? 'SLUMP MASUK SPEK'
                      : slumpEval.status === 'BATAS_TOLERANSI'
                      ? 'BATAS TOLERANSI'
                      : 'DI LUAR SPEK'}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block text-[10.5px] font-black uppercase tracking-wider text-cyan-200">
                    Hasil Slump Aktual (cm) <span className="text-rose-400">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={slumpAktualCm}
                      onChange={(e) => setSlumpAktualCm(e.target.value)}
                      placeholder="Contoh: 12.5"
                      className={`w-full h-9 rounded-md pl-2.5 pr-9 text-xs font-mono font-black text-white placeholder:text-slate-500 outline-none border ${
                        showErrors &&
                        (!slumpAktualCm.trim() || !Number.isFinite(parseFloat(slumpAktualCm.replace(',', '.'))))
                          ? 'bg-rose-950/30 border-rose-500 ring-1 ring-rose-500/40'
                          : 'bg-slate-900 border-cyan-500/50 focus:border-cyan-400'
                      }`}
                    />
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-slate-400">
                      cm
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Target: {selectedLocation?.slumpTarget || '-'} cm
                    {slumpEval.minAllowed !== null && slumpEval.maxAllowed !== null
                      ? ` (${slumpEval.minAllowed}–${slumpEval.maxAllowed} cm)`
                      : ''}
                  </p>
                </div>

                <div className="space-y-1">
                  <label className="block text-[10.5px] font-black uppercase tracking-wider text-teal-200">
                    Jumlah Sample Dibuat (pcs) <span className="text-rose-400">*</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={jumlahSamplePcs}
                      onChange={(e) => setJumlahSamplePcs(e.target.value)}
                      className={`w-20 h-9 rounded-md px-2.5 text-xs font-mono font-black text-center text-white outline-none border ${
                        showErrors && parsedSamplePcs < 1
                          ? 'bg-rose-950/30 border-rose-500 ring-1 ring-rose-500/40'
                          : 'bg-slate-900 border-teal-500/50 focus:border-teal-400'
                      }`}
                    />
                    <div className="flex items-center gap-1 flex-wrap">
                      {[3, 4, 6, 9].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setJumlahSamplePcs(String(preset))}
                          className={`px-2 py-1 rounded text-[10.5px] font-mono font-bold border cursor-pointer transition-colors ${
                            parsedSamplePcs === preset
                              ? 'bg-teal-600 border-teal-400 text-white'
                              : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-teal-400/60'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-300">
                    <Thermometer className="w-3 h-3 text-amber-400" />
                    <span>Suhu Beton (°C)</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={suhuBetonC}
                      onChange={(e) => setSuhuBetonC(e.target.value)}
                      placeholder="Contoh: 31.5"
                      className={`w-full h-9 rounded-md pl-2.5 pr-8 text-xs font-mono text-white placeholder:text-slate-500 outline-none border ${
                        isSuhuTinggi
                          ? 'bg-amber-950/40 border-amber-500'
                          : 'bg-slate-900 border-slate-700 focus:border-teal-400'
                      }`}
                    />
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-slate-400">
                      °C
                    </span>
                  </div>
                  <p className={`text-[10px] ${isSuhuTinggi ? 'text-amber-300 font-bold' : 'text-slate-500'}`}>
                    {isSuhuTinggi ? 'Peringatan: Suhu > 35°C (batas SNI)' : 'Acuan SNI beton segar ≤ 35°C'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-300">
                    <Layers className="w-3 h-3 text-slate-400" />
                    <span>Jenis Benda Uji</span>
                  </label>
                  <select
                    value={jenisBendaUji}
                    onChange={(e) => setJenisBendaUji(e.target.value as QcSampleSpecimenType)}
                    className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-teal-400 rounded-md px-2 text-xs text-white outline-none cursor-pointer"
                  >
                    {(Object.keys(QC_SPECIMEN_TYPE_LABELS) as QcSampleSpecimenType[]).map((k) => (
                      <option key={k} value={k}>
                        {QC_SPECIMEN_TYPE_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-300">
                    Rencana Umur Uji
                  </label>
                  <input
                    type="text"
                    list="qc-umur-uji-suggestions"
                    value={rencanaUmurUji}
                    onChange={(e) => setRencanaUmurUji(e.target.value)}
                    placeholder="7, 14, 28 Hari"
                    className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-teal-400 rounded-md px-2.5 text-xs text-white placeholder:text-slate-500 outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-300">
                    Kode / Label Sample
                  </label>
                  <input
                    type="text"
                    value={kodeSample}
                    onChange={(e) => setKodeSample(e.target.value.toUpperCase())}
                    placeholder="Otomatis jika dikosongkan"
                    className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-teal-400 rounded-md px-2.5 text-xs font-mono text-white placeholder:text-slate-500 outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-300">
                  Catatan Lapangan (Opsional)
                </label>
                <input
                  type="text"
                  value={catatanLapangan}
                  onChange={(e) => setCatatanLapangan(e.target.value)}
                  placeholder="Contoh: Slump sebelum/sesudah tambah admixture, kondisi cuaca cerah, dll."
                  className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-teal-400 rounded-md px-2.5 text-xs text-white placeholder:text-slate-500 outline-none"
                />
              </div>
            </div>

            {/* 4. WAJIB UPLOAD FOTO: PEMBUATAN SAMPLE & SLUMP TEST */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* FOTO PEMBUATAN SAMPLE */}
              <div
                className={`rounded-xl p-3.5 border space-y-2.5 ${
                  showErrors && fotoSample.length < 1
                    ? 'bg-rose-950/30 border-rose-500 ring-1 ring-rose-500/40'
                    : fotoSample.length >= 1
                    ? 'bg-emerald-950/20 border-emerald-500/45'
                    : 'bg-slate-950/75 border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5 text-teal-400" />
                      <span>Foto Pembuatan Sample</span>
                      <span className="text-rose-400">*</span>
                    </div>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      Wajib minimal 1 foto bukti cetakan benda uji
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-black border shrink-0 ${
                      fotoSample.length >= 1
                        ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                        : 'bg-rose-500/20 text-rose-200 border-rose-400/50'
                    }`}
                  >
                    {fotoSample.length >= 1 ? `${fotoSample.length} FOTO ✓` : '0 / MIN 1'}
                  </span>
                </div>

                <input
                  ref={sampleFileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    void handleUploadPhotos(e.target.files, 'sample');
                    e.target.value = '';
                  }}
                />

                <button
                  type="button"
                  disabled={isProcessingPhoto}
                  onClick={() => sampleFileInputRef.current?.click()}
                  className="w-full py-2.5 px-3 rounded-lg bg-slate-900 hover:bg-teal-950/60 border border-dashed border-teal-500/60 text-teal-200 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <ImagePlus className="w-4 h-4 text-teal-400" />
                  <span>{fotoSample.length > 0 ? 'Tambah Foto Sample Lagi' : 'Unggah / Ambil Foto Sample'}</span>
                </button>

                {fotoSample.length > 0 && (
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    {fotoSample.map((ph, idx) => (
                      <div
                        key={ph.id}
                        className="relative group rounded-lg overflow-hidden border border-slate-700 aspect-square bg-slate-900"
                      >
                        <img
                          src={ph.dataUrl}
                          alt={`Foto Sample ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => setFotoSample((prev) => prev.filter((p) => p.id !== ph.id))}
                          className="absolute top-1 right-1 p-1 rounded-full bg-rose-600/90 hover:bg-rose-500 text-white cursor-pointer shadow"
                          title="Hapus foto"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                        <span className="absolute bottom-0 inset-x-0 bg-black/65 text-[9px] text-slate-200 px-1 py-0.5 truncate">
                          Sample #{idx + 1}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* FOTO HASIL SLUMP TEST */}
              <div
                className={`rounded-xl p-3.5 border space-y-2.5 ${
                  showErrors && fotoSlump.length < 1
                    ? 'bg-rose-950/30 border-rose-500 ring-1 ring-rose-500/40'
                    : fotoSlump.length >= 1
                    ? 'bg-emerald-950/20 border-emerald-500/45'
                    : 'bg-slate-950/75 border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Foto Hasil Slump Test</span>
                      <span className="text-rose-400">*</span>
                    </div>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      Wajib minimal 1 foto pengukuran kerucut Abrams
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-black border shrink-0 ${
                      fotoSlump.length >= 1
                        ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                        : 'bg-rose-500/20 text-rose-200 border-rose-400/50'
                    }`}
                  >
                    {fotoSlump.length >= 1 ? `${fotoSlump.length} FOTO ✓` : '0 / MIN 1'}
                  </span>
                </div>

                <input
                  ref={slumpFileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    void handleUploadPhotos(e.target.files, 'slump');
                    e.target.value = '';
                  }}
                />

                <button
                  type="button"
                  disabled={isProcessingPhoto}
                  onClick={() => slumpFileInputRef.current?.click()}
                  className="w-full py-2.5 px-3 rounded-lg bg-slate-900 hover:bg-cyan-950/60 border border-dashed border-cyan-500/60 text-cyan-200 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <ImagePlus className="w-4 h-4 text-cyan-400" />
                  <span>{fotoSlump.length > 0 ? 'Tambah Foto Slump Lagi' : 'Unggah / Ambil Foto Slump'}</span>
                </button>

                {fotoSlump.length > 0 && (
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    {fotoSlump.map((ph, idx) => (
                      <div
                        key={ph.id}
                        className="relative group rounded-lg overflow-hidden border border-slate-700 aspect-square bg-slate-900"
                      >
                        <img
                          src={ph.dataUrl}
                          alt={`Foto Slump ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => setFotoSlump((prev) => prev.filter((p) => p.id !== ph.id))}
                          className="absolute top-1 right-1 p-1 rounded-full bg-rose-600/90 hover:bg-rose-500 text-white cursor-pointer shadow"
                          title="Hapus foto"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                        <span className="absolute bottom-0 inset-x-0 bg-black/65 text-[9px] text-slate-200 px-1 py-0.5 truncate">
                          Slump #{idx + 1}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* FOOTER */}
          <div className="px-4 py-3 bg-[#0f1a30] border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="text-[11px] text-slate-400">
              {missingChecklist.length === 0 ? (
                <span className="text-emerald-300 font-bold inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Siap dikirim ({parsedSamplePcs} pcs • {fotoSample.length} foto sample &amp; {fotoSlump.length} foto slump)
                </span>
              ) : (
                <span>
                  Lengkapi data &amp; wajib unggah minimal 1 foto sample + 1 foto slump
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={locations.length === 0 || isProcessingPhoto}
                className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 border border-teal-400/60 cursor-pointer shadow-lg shadow-teal-950/60"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Kirim Laporan QC</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
