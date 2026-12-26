import React, { useMemo, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Eye,
  EyeOff,
  History,
  Move,
  Printer,
  RotateCcw,
  Save,
  Sliders,
  Ticket,
} from 'lucide-react';
import {
  DELIVERY_TICKET_FIELD_ORDER,
  DeliveryTicketData,
  DeliveryTicketFieldKey,
  DeliveryTicketLayoutConfig,
  buildDeliveryTicketPrintHtml,
  cloneDefaultDeliveryTicketLayout,
  createSampleDeliveryTicket,
  formatCurrentClockHHmm,
  formatCustomerWithProyek,
  printDeliveryTicketHtml,
} from '../../lib/deliveryTicketStore';
import { BlangkoDeliveryPreview } from './BlangkoDeliveryPreview';

interface BlangkoTicketingSubPageProps {
  layout: DeliveryTicketLayoutConfig;
  onChangeLayout: (next: DeliveryTicketLayoutConfig) => void;
  onSaveLayout: () => void;
  hasUnsavedLayout: boolean;
  layoutLastSavedAt: string | null;
  ticketHistory: DeliveryTicketData[];
  currentAdminName: string;
  onOpenManualPrintModal: () => void;
  onReprintTicket: (ticket: DeliveryTicketData) => void;
  onNotify: (type: 'success' | 'warning' | 'error', text: string) => void;
  readOnly?: boolean;
}

const roundHalf = (val: number): number => Math.round(val * 2) / 2;

const formatTimeShort = (iso: string | null): string => {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '-';
  }
};

export const BlangkoTicketingSubPage: React.FC<BlangkoTicketingSubPageProps> = ({
  layout,
  onChangeLayout,
  onSaveLayout,
  hasUnsavedLayout,
  layoutLastSavedAt,
  ticketHistory,
  currentAdminName,
  onOpenManualPrintModal,
  onReprintTicket,
  onNotify,
  readOnly = false,
}) => {
  const [selectedField, setSelectedField] = useState<DeliveryTicketFieldKey>('namaCustomer');
  const [showBlangkoGuide, setShowBlangkoGuide] = useState(true);
  const [nudgeStepMm, setNudgeStepMm] = useState<number>(0.5);
  const [isTestPrinting, setIsTestPrinting] = useState(false);

  const [sampleTicket, setSampleTicket] = useState<DeliveryTicketData>(() =>
    createSampleDeliveryTicket(currentAdminName)
  );

  const activeFieldCfg = layout.fields[selectedField];

  const updateField = (
    key: DeliveryTicketFieldKey,
    patch: Partial<DeliveryTicketLayoutConfig['fields'][DeliveryTicketFieldKey]>
  ) => {
    onChangeLayout({
      ...layout,
      fields: {
        ...layout.fields,
        [key]: {
          ...layout.fields[key],
          ...patch,
        },
      },
    });
  };

  const handleMoveField = (key: DeliveryTicketFieldKey, nextXMm: number, nextYMm: number) => {
    updateField(key, { xMm: nextXMm, yMm: nextYMm });
  };

  const nudgeSelectedField = (dx: number, dy: number) => {
    const cur = layout.fields[selectedField];
    updateField(selectedField, {
      xMm: roundHalf(Math.max(0, Math.min(layout.paperWidthMm - 5, cur.xMm + dx))),
      yMm: roundHalf(Math.max(0, Math.min(layout.paperHeightMm - 4, cur.yMm + dy))),
    });
  };

  const handleResetDefault = () => {
    onChangeLayout(cloneDefaultDeliveryTicketLayout());
    onNotify('success', 'Tata letak blangko FM-FRP-42-00 dikembalikan ke posisi default. Klik Simpan untuk menyimpan.');
  };

  const handleTestPrintCalibration = async () => {
    setIsTestPrinting(true);
    try {
      const testData: DeliveryTicketData = {
        ...sampleTicket,
        jamKirim: formatCurrentClockHHmm(new Date()),
        namaPengirim: currentAdminName || sampleTicket.namaPengirim,
      };
      const html = buildDeliveryTicketPrintHtml(testData, layout);
      const res = await printDeliveryTicketHtml(html, layout);
      if (res.ok) {
        onNotify(
          'success',
          res.mode === 'electron'
            ? 'Tes cetak kalibrasi dikirim langsung ke printer default (hanya isi data sesuai posisi blangko).'
            : 'Jendela tes cetak kalibrasi dibuka. Pastikan skala cetak 100% (Actual Size) tanpa margin.'
        );
      } else {
        onNotify('error', res.error || 'Gagal menjalankan tes cetak kalibrasi.');
      }
    } finally {
      setIsTestPrinting(false);
    }
  };

  const printedHistorySorted = useMemo(
    () => [...ticketHistory].slice(0, 60),
    [ticketHistory]
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
      {/* TOP ACTION BAR */}
      <div className="bg-[#0b1222] border border-slate-800 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center shrink-0">
            <Ticket className="w-4 h-4 text-cyan-300" />
          </div>
          <div>
            <h2 className="text-xs md:text-sm font-black uppercase tracking-wider text-white leading-tight">
              BLANGKO TICKETING — FORMAT &amp; KALIBRASI CETAK (FM-FRP-42-00)
            </h2>
            <p className="text-[11px] text-slate-400 leading-tight mt-0.5">
              Seret langsung tiap teks di atas pratinjau blangko atau atur koordinat mm agar presisi di printer setengah A4
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {layoutLastSavedAt && (
            <span className="text-[11px] font-mono text-emerald-300/90 flex items-center gap-1 bg-emerald-950/50 border border-emerald-500/30 rounded px-2 py-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Tersimpan {formatTimeShort(layoutLastSavedAt)}</span>
            </span>
          )}

          <button
            type="button"
            onClick={() => setShowBlangkoGuide((v) => !v)}
            className={`px-3 py-1.5 rounded-md text-xs font-bold inline-flex items-center gap-1.5 border cursor-pointer transition-colors ${
              showBlangkoGuide
                ? 'bg-slate-800 border-cyan-500/50 text-cyan-200'
                : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
            }`}
            title="Tampilkan/sembunyikan gambar latar blangko (gambar latar tidak pernah ikut dicetak)"
          >
            {showBlangkoGuide ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>{showBlangkoGuide ? 'Panduan Blangko: ON' : 'Hanya Teks Cetak'}</span>
          </button>

          {!readOnly && (
            <button
              type="button"
              onClick={onOpenManualPrintModal}
              className="px-3 py-1.5 rounded-md bg-indigo-700/80 hover:bg-indigo-600 text-white text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 border border-indigo-400/50 cursor-pointer transition-colors"
            >
              <Ticket className="w-3.5 h-3.5" />
              <span>Buat Surat Jalan Manual</span>
            </button>
          )}

          <button
            type="button"
            disabled={isTestPrinting}
            onClick={() => void handleTestPrintCalibration()}
            className="px-3 py-1.5 rounded-md bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 border border-emerald-400/60 cursor-pointer transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{isTestPrinting ? 'Mencetak...' : 'Tes Cetak ke Blangko'}</span>
          </button>

          {!readOnly && (
            <>
              <button
                type="button"
                onClick={handleResetDefault}
                className="px-2.5 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                title="Kembalikan koordinat ke posisi default FM-FRP-42-00"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>

              <button
                type="button"
                onClick={onSaveLayout}
                className={`px-3.5 py-1.5 rounded-md text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 cursor-pointer transition-all border ${
                  hasUnsavedLayout
                    ? 'bg-amber-600 hover:bg-amber-500 text-white border-amber-400 shadow-md shadow-amber-950/60'
                    : 'bg-cyan-700 hover:bg-cyan-600 text-white border-cyan-500/60'
                }`}
              >
                <Save className="w-3.5 h-3.5" />
                <span>{hasUnsavedLayout ? 'Simpan Tata Letak' : 'Simpan'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* SCROLLABLE MAIN WORKSPACE */}
      <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pr-1">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* KIRI (8 COL): PRATINJAU BLANGKO INTERAKTIF + PENGATURAN KERTAS & GESER GLOBAL */}
          <div className="xl:col-span-8 space-y-3">
            <div className="bg-[#0c1424] border border-slate-800 rounded-xl p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 text-xs font-bold text-cyan-200">
                  <Move className="w-4 h-4 text-cyan-400" />
                  <span>
                    Klik &amp; seret kotak kuning/biru di atas blangko untuk menggeser posisi cetak
                  </span>
                </div>
                <span className="text-[11px] font-mono text-slate-400">
                  Kertas: <strong className="text-white">{layout.paperWidthMm} × {layout.paperHeightMm} mm</strong> •
                  Offset Global: <strong className="text-amber-300">X {layout.globalOffsetXMm >= 0 ? '+' : ''}{layout.globalOffsetXMm}mm, Y {layout.globalOffsetYMm >= 0 ? '+' : ''}{layout.globalOffsetYMm}mm</strong>
                </span>
              </div>

              <BlangkoDeliveryPreview
                data={{
                  ...sampleTicket,
                  namaPengirim: currentAdminName || sampleTicket.namaPengirim,
                }}
                layout={layout}
                showBlangkoGuide={showBlangkoGuide}
                interactive={!readOnly}
                selectedField={selectedField}
                onSelectField={setSelectedField}
                onMoveField={readOnly ? undefined : handleMoveField}
              />

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                <span>
                  Saat mencetak, <strong className="text-emerald-300">hanya isi data</strong> yang tercetak (kop, garis tabel, nomor seri blangko, Jam Terima &amp; Jam Selesai tidak dicetak).
                </span>
                <span className="font-mono text-cyan-300">
                  Format Customer: {formatCustomerWithProyek(sampleTicket.proyek, sampleTicket.pelanggan)}
                </span>
              </div>
            </div>

            {/* PENGATURAN KERTAS & OFFSET GLOBAL PRINTER */}
            <fieldset disabled={readOnly} className="border-0 p-0 m-0 min-w-0">
            <div className="bg-[#0b1222] border border-slate-800 rounded-xl p-4">
              <div className="flex items-center gap-2 mb-3">
                <Sliders className="w-4 h-4 text-amber-400" />
                <h3 className="text-xs font-black uppercase tracking-wider text-white">
                  Pengaturan Kertas &amp; Geser Global (Kalibrasi Printer Dot-Matrix)
                </h3>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                    Lebar Kertas (mm)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={100}
                    max={300}
                    value={layout.paperWidthMm}
                    onChange={(e) =>
                      onChangeLayout({
                        ...layout,
                        paperWidthMm: Math.max(100, Math.min(300, parseFloat(e.target.value) || 210)),
                      })
                    }
                    className="w-full h-9 bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-2.5 text-xs font-mono font-bold text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                    Tinggi Kertas (mm)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={80}
                    max={300}
                    value={layout.paperHeightMm}
                    onChange={(e) =>
                      onChangeLayout({
                        ...layout,
                        paperHeightMm: Math.max(80, Math.min(300, parseFloat(e.target.value) || 139.7)),
                      })
                    }
                    className="w-full h-9 bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-2.5 text-xs font-mono font-bold text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-amber-300 mb-1">
                    Geser Semua X (mm)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={-30}
                    max={30}
                    value={layout.globalOffsetXMm}
                    onChange={(e) =>
                      onChangeLayout({
                        ...layout,
                        globalOffsetXMm: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full h-9 bg-slate-950 border border-amber-500/50 focus:border-amber-400 rounded px-2.5 text-xs font-mono font-bold text-amber-200 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-amber-300 mb-1">
                    Geser Semua Y (mm)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={-30}
                    max={30}
                    value={layout.globalOffsetYMm}
                    onChange={(e) =>
                      onChangeLayout({
                        ...layout,
                        globalOffsetYMm: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full h-9 bg-slate-950 border border-amber-500/50 focus:border-amber-400 rounded px-2.5 text-xs font-mono font-bold text-amber-200 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                    Jenis Huruf Cetak
                  </label>
                  <select
                    value={layout.fontFamily}
                    onChange={(e) =>
                      onChangeLayout({
                        ...layout,
                        fontFamily: e.target.value as DeliveryTicketLayoutConfig['fontFamily'],
                      })
                    }
                    className="w-full h-9 bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-2 text-xs font-bold text-white outline-none"
                  >
                    <option value="monospace">Courier (Dot-Matrix)</option>
                    <option value="sans">Arial (Sans-Serif)</option>
                    <option value="serif">Times (Serif)</option>
                  </select>
                </div>
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px]">
                <span className="text-slate-400">Preset Ukuran:</span>
                <button
                  type="button"
                  onClick={() =>
                    onChangeLayout({ ...layout, paperWidthMm: 210, paperHeightMm: 139.7 })
                  }
                  className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-200 font-mono cursor-pointer"
                >
                  Continuous 5.5" (210 × 139.7 mm)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeLayout({ ...layout, paperWidthMm: 210, paperHeightMm: 148 })
                  }
                  className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-mono cursor-pointer"
                >
                  Setengah A4 / A5 (210 × 148 mm)
                </button>
              </div>
            </div>
            </fieldset>
          </div>

          {/* KANAN (4 COL): INSPEKTOR POSISI KOLOM TERPILIH + DAFTAR 14 FIELD */}
          <div className="xl:col-span-4 space-y-3">
            <fieldset disabled={readOnly} className="border-0 p-0 m-0 min-w-0">
            <div className="bg-[#0b1222] border border-cyan-500/40 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
                <div>
                  <div className="text-[10px] font-mono uppercase text-cyan-400">
                    Kolom Terpilih
                  </div>
                  <h3 className="text-xs font-black text-white uppercase">
                    {activeFieldCfg.label}
                  </h3>
                </div>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeFieldCfg.visible}
                    onChange={(e) => updateField(selectedField, { visible: e.target.checked })}
                    className="accent-cyan-500"
                  />
                  <span>Cetak</span>
                </label>
              </div>

              {/* Tombol Geser Halus (Nudge) */}
              <div className="flex items-center justify-between gap-3 bg-slate-950 border border-slate-800 rounded-lg p-2.5">
                <div className="grid grid-cols-3 gap-1 w-28">
                  <div />
                  <button
                    type="button"
                    onClick={() => nudgeSelectedField(0, -nudgeStepMm)}
                    className="h-7 rounded bg-slate-800 hover:bg-cyan-700 text-white flex items-center justify-center cursor-pointer"
                    title="Geser Atas"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <div />
                  <button
                    type="button"
                    onClick={() => nudgeSelectedField(-nudgeStepMm, 0)}
                    className="h-7 rounded bg-slate-800 hover:bg-cyan-700 text-white flex items-center justify-center cursor-pointer"
                    title="Geser Kiri"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => nudgeSelectedField(0, nudgeStepMm)}
                    className="h-7 rounded bg-slate-800 hover:bg-cyan-700 text-white flex items-center justify-center cursor-pointer"
                    title="Geser Bawah"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => nudgeSelectedField(nudgeStepMm, 0)}
                    className="h-7 rounded bg-slate-800 hover:bg-cyan-700 text-white flex items-center justify-center cursor-pointer"
                    title="Geser Kanan"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex-1 space-y-1.5">
                  <div className="text-[10px] font-bold uppercase text-slate-400">
                    Langkah Geser
                  </div>
                  <div className="flex items-center gap-1">
                    {[0.5, 1, 2].map((step) => (
                      <button
                        key={step}
                        type="button"
                        onClick={() => setNudgeStepMm(step)}
                        className={`flex-1 py-1 rounded text-[11px] font-mono font-bold border cursor-pointer ${
                          nudgeStepMm === step
                            ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                            : 'bg-slate-900 border-slate-700 text-slate-400'
                        }`}
                      >
                        {step}mm
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Input Numerik X, Y, Lebar, Font */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                    Posisi Kiri / X (mm)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    value={activeFieldCfg.xMm}
                    onChange={(e) =>
                      updateField(selectedField, { xMm: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full h-8 bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-2 text-xs font-mono font-bold text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                    Posisi Atas / Y (mm)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    value={activeFieldCfg.yMm}
                    onChange={(e) =>
                      updateField(selectedField, { yMm: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full h-8 bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-2 text-xs font-mono font-bold text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                    Lebar Kotak (mm)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={8}
                    max={180}
                    value={activeFieldCfg.widthMm}
                    onChange={(e) =>
                      updateField(selectedField, {
                        widthMm: Math.max(8, parseFloat(e.target.value) || 20),
                      })
                    }
                    className="w-full h-8 bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-2 text-xs font-mono font-bold text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                    Ukuran Font (pt)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={6}
                    max={18}
                    value={activeFieldCfg.fontSizePt}
                    onChange={(e) =>
                      updateField(selectedField, {
                        fontSizePt: Math.max(6, Math.min(18, parseFloat(e.target.value) || 9.5)),
                      })
                    }
                    className="w-full h-8 bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-2 text-xs font-mono font-bold text-white outline-none"
                  />
                </div>
              </div>

              {/* Perataan & Tebal */}
              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-1">
                  {([
                    ['left', AlignLeft],
                    ['center', AlignCenter],
                    ['right', AlignRight],
                  ] as const).map(([align, Icon]) => (
                    <button
                      key={align}
                      type="button"
                      onClick={() => updateField(selectedField, { align })}
                      className={`p-1.5 rounded border cursor-pointer ${
                        activeFieldCfg.align === align
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                          : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                      }`}
                      title={`Rata ${align}`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => updateField(selectedField, { bold: !activeFieldCfg.bold })}
                  className={`px-3 py-1.5 rounded text-xs font-black border cursor-pointer ${
                    activeFieldCfg.bold
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                      : 'bg-slate-900 border-slate-700 text-slate-400'
                  }`}
                >
                  {activeFieldCfg.bold ? 'Tebal (Bold): ON' : 'Tebal (Bold): OFF'}
                </button>
              </div>
            </div>
            </fieldset>

            {/* DAFTAR SEMUA 14 KOLOM BLANGKO */}
            <div className="bg-[#0b1222] border border-slate-800 rounded-xl p-3">
              <div className="text-[11px] font-black uppercase tracking-wider text-slate-300 mb-2">
                Pilih Kolom untuk Diatur ({DELIVERY_TICKET_FIELD_ORDER.length} Bagian)
              </div>
              <div className="grid grid-cols-2 gap-1.5 max-h-[250px] overflow-y-auto pr-0.5">
                {DELIVERY_TICKET_FIELD_ORDER.map((key) => {
                  const cfg = layout.fields[key];
                  const isSel = selectedField === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedField(key)}
                      className={`px-2 py-1.5 rounded text-left border transition-all cursor-pointer ${
                        isSel
                          ? 'bg-cyan-500/20 border-cyan-400 text-white'
                          : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <div className="text-[11px] font-bold truncate">{cfg.label}</div>
                      <div className="text-[9.5px] font-mono text-slate-400">
                        X:{cfg.xMm} • Y:{cfg.yMm}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* DATA CONTOH CEPAT UNTUK TES CETAK */}
            {!readOnly && (
            <div className="bg-[#0b1222] border border-slate-800 rounded-xl p-3 space-y-2">
              <div className="text-[11px] font-black uppercase tracking-wider text-slate-300">
                Data Contoh Uji Kalibrasi
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <input
                  type="text"
                  value={sampleTicket.proyek}
                  onChange={(e) => setSampleTicket((p) => ({ ...p, proyek: e.target.value }))}
                  placeholder="Proyek (misal OKI 3)"
                  className="h-8 bg-slate-950 border border-slate-700 rounded px-2 text-xs text-white outline-none"
                />
                <input
                  type="text"
                  value={sampleTicket.pelanggan}
                  onChange={(e) => setSampleTicket((p) => ({ ...p, pelanggan: e.target.value }))}
                  placeholder="Nama Customer"
                  className="h-8 bg-slate-950 border border-slate-700 rounded px-2 text-xs text-white outline-none"
                />
                <input
                  type="text"
                  value={sampleTicket.noPolisi}
                  onChange={(e) => setSampleTicket((p) => ({ ...p, noPolisi: e.target.value }))}
                  placeholder="No Polisi"
                  className="h-8 bg-slate-950 border border-slate-700 rounded px-2 text-xs font-mono text-white outline-none"
                />
                <input
                  type="text"
                  value={sampleTicket.supir}
                  onChange={(e) => setSampleTicket((p) => ({ ...p, supir: e.target.value }))}
                  placeholder="Nama Supir"
                  className="h-8 bg-slate-950 border border-slate-700 rounded px-2 text-xs text-white outline-none"
                />
              </div>
            </div>
            )}
          </div>
        </div>

        {/* RIWAYAT SURAT JALAN TERCETAK & CETAK ULANG */}
        <div className="bg-[#0b1222] border border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-cyan-400" />
              <h3 className="text-xs font-black uppercase tracking-wider text-white">
                Riwayat Surat Jalan Delivery Tiket ({printedHistorySorted.length})
              </h3>
            </div>
            <span className="text-[11px] text-slate-400">
              Otomatis tercatat setiap kali mixing HMI selesai &amp; dicetak dari popup
            </span>
          </div>

          {printedHistorySorted.length === 0 ? (
            <div className="text-center py-6 text-xs text-slate-500">
              Belum ada surat jalan yang dicetak. Begitu HMI selesai mixing, popup cetak akan muncul otomatis dan riwayatnya tampil di sini.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-[#0f1a30] text-[10.5px] font-black uppercase text-slate-300 border-b border-slate-700">
                    <th className="px-2.5 py-2 text-center">Rit</th>
                    <th className="px-2.5 py-2 text-left">Tanggal / Jam</th>
                    <th className="px-2.5 py-2 text-left">BP</th>
                    <th className="px-2.5 py-2 text-left">Nama Customer (Proyek - Customer)</th>
                    <th className="px-2.5 py-2 text-left">Alamat Proyek</th>
                    <th className="px-2.5 py-2 text-center">Mutu</th>
                    <th className="px-2.5 py-2 text-right">Vol / Kumulatif</th>
                    <th className="px-2.5 py-2 text-left">No Polisi / Supir</th>
                    <th className="px-2.5 py-2 text-left">Pengirim</th>
                    <th className="px-2.5 py-2 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {printedHistorySorted.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-900/50">
                      <td className="px-2.5 py-2 text-center font-mono font-black text-amber-300">
                        #{t.noRitase}
                      </td>
                      <td className="px-2.5 py-2 font-mono text-[11px] text-slate-300 whitespace-nowrap">
                        {t.tanggalProduksi} • {t.jamKirim}
                      </td>
                      <td className="px-2.5 py-2 font-mono font-bold text-cyan-300 whitespace-nowrap">
                        {t.bpLabel || t.bpId}
                      </td>
                      <td className="px-2.5 py-2 font-bold text-white">
                        {formatCustomerWithProyek(t.proyek, t.pelanggan)}
                      </td>
                      <td className="px-2.5 py-2 text-slate-300 max-w-[200px] truncate" title={t.alamatProyek}>
                        {t.alamatProyek}
                      </td>
                      <td className="px-2.5 py-2 text-center font-mono font-bold text-emerald-300">
                        {t.klasMutu} ({t.mediaCor})
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono whitespace-nowrap">
                        <span className="font-bold text-white">{t.volume} m³</span>
                        <span className="text-slate-400"> / {t.remarksKumulatif} m³</span>
                      </td>
                      <td className="px-2.5 py-2 font-mono text-[11px] text-slate-200 whitespace-nowrap">
                        {t.noPolisi || '-'} • {t.supir || '-'}
                      </td>
                      <td className="px-2.5 py-2 text-slate-300 whitespace-nowrap">
                        {t.namaPengirim || '-'}
                      </td>
                      <td className="px-2.5 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => onReprintTicket(t)}
                          className="px-2.5 py-1 rounded bg-cyan-700/80 hover:bg-cyan-600 text-white text-[10.5px] font-black uppercase inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Printer className="w-3 h-3" />
                          <span>Cetak Ulang</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
