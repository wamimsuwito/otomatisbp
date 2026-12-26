import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Printer,
  Settings,
  SkipForward,
  Ticket,
  Truck,
  X,
} from 'lucide-react';
import {
  DeliveryTicketData,
  DeliveryTicketLayoutConfig,
  buildDeliveryTicketPrintHtml,
  formatCurrentClockHHmm,
  formatCustomerWithProyek,
  printDeliveryTicketHtml,
} from '../../lib/deliveryTicketStore';
import { MediaCorType } from '../../lib/ticketingStore';
import { BlangkoDeliveryPreview } from './BlangkoDeliveryPreview';

interface DeliveryTicketPrintModalProps {
  queue: DeliveryTicketData[];
  layout: DeliveryTicketLayoutConfig;
  currentAdminName: string;
  onMarkPrinted: (ticket: DeliveryTicketData) => void;
  onSkipTicket: (ticketId: string) => void;
  onCloseAll: () => void;
  onOpenBlangkoCalibrator: () => void;
  onNotify: (type: 'success' | 'warning' | 'error', text: string) => void;
  readOnly?: boolean;
}

export const DeliveryTicketPrintModal: React.FC<DeliveryTicketPrintModalProps> = ({
  queue,
  layout,
  currentAdminName,
  onMarkPrinted,
  onSkipTicket,
  onCloseAll,
  onOpenBlangkoCalibrator,
  onNotify,
  readOnly = false,
}) => {
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(queue[0]?.id || null);
  const frontTicketId = queue[0]?.id || null;

  // Setiap kali ada batch baru yang selesai dari HMI (masuk di posisi terdepan queue[0]),
  // otomatis tampilkan surat jalan terbaru tersebut agar 100% sinkron dengan hasil timbang HMI yang baru dicetak
  useEffect(() => {
    setSelectedTicketId(frontTicketId);
  }, [frontTicketId]);

  const activeTicket =
    (selectedTicketId ? queue.find((item) => item.id === selectedTicketId) : null) ||
    queue[0] ||
    null;

  const [draft, setDraft] = useState<DeliveryTicketData | null>(activeTicket);
  const [autoStampPrintTime, setAutoStampPrintTime] = useState(true);
  const [isPrinting, setIsPrinting] = useState(false);

  useEffect(() => {
    if (!activeTicket) {
      setDraft(null);
      return;
    }
    setDraft({
      ...activeTicket,
      jamKirim: activeTicket.jamKirim || formatCurrentClockHHmm(new Date()),
      namaPengirim: activeTicket.namaPengirim || currentAdminName || 'Admin Ticketing',
    });
    setAutoStampPrintTime(true);
  }, [activeTicket?.id, currentAdminName]);

  if (!activeTicket) return null;

  // Pastikan pratinjau & form tidak pernah menampilkan draft lama dari tiket sebelumnya saat berpindah antrean
  const currentDraft: DeliveryTicketData =
    draft && draft.id === activeTicket.id
      ? draft
      : {
          ...activeTicket,
          jamKirim: activeTicket.jamKirim || formatCurrentClockHHmm(new Date()),
          namaPengirim: activeTicket.namaPengirim || currentAdminName || 'Admin Ticketing',
        };

  const missingVehicleOrDriver = !currentDraft.noPolisi.trim() || !currentDraft.supir.trim();

  const handlePrintNow = async () => {
    setIsPrinting(true);
    try {
      const finalJamKirim = readOnly
        ? currentDraft.jamKirim.trim() || formatCurrentClockHHmm(new Date())
        : autoStampPrintTime
        ? formatCurrentClockHHmm(new Date())
        : currentDraft.jamKirim.trim() || formatCurrentClockHHmm(new Date());

      const finalTicket: DeliveryTicketData = {
        ...currentDraft,
        noPolisi: currentDraft.noPolisi.trim().toUpperCase(),
        supir: currentDraft.supir.trim(),
        jamKirim: finalJamKirim,
        namaPengirim: currentDraft.namaPengirim.trim() || currentAdminName || 'Admin Ticketing',
        status: 'PRINTED',
        printedAt: currentDraft.printedAt || new Date().toISOString(),
      };

      const html = buildDeliveryTicketPrintHtml(finalTicket, layout);
      const res = await printDeliveryTicketHtml(html, layout);

      if (res.ok) {
        onMarkPrinted(finalTicket);
        onNotify(
          'success',
          `Surat Jalan Rit #${finalTicket.noRitase} (${formatCustomerWithProyek(
            finalTicket.proyek,
            finalTicket.pelanggan
          )} • ${finalTicket.volume} m³) dicetak pada jam ${finalJamKirim}.`
        );
      } else {
        onNotify('error', res.error || 'Gagal mengirim perintah cetak ke printer.');
      }
    } finally {
      setIsPrinting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 md:p-5">
      <div className="w-full max-w-[1260px] max-h-[94vh] bg-[#0b1324] border-2 border-cyan-400/70 rounded-2xl shadow-[0_28px_80px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden">
        {/* TOP HEADER */}
        <div className="px-5 py-3 bg-gradient-to-r from-cyan-950/90 via-[#0e1b35] to-emerald-950/80 border-b border-cyan-500/40 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/60 flex items-center justify-center shrink-0">
              <Ticket className="w-5 h-5 text-emerald-300" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm md:text-base font-black uppercase tracking-wider text-white">
                  SURAT JALAN SIAP CETAK (DELIVERY TIKET)
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400/60 text-emerald-200 text-[10.5px] font-mono font-black uppercase">
                  {currentDraft.bpLabel || currentDraft.bpId} SELESAI MIXING
                </span>
                {currentDraft.sourceBatchId && (
                  <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-600 text-cyan-200 text-[10px] font-mono font-bold">
                    Batch: {currentDraft.sourceBatchId.split('::').pop()}
                  </span>
                )}
                {queue.length > 1 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/25 border border-amber-400/60 text-amber-200 text-[10.5px] font-mono font-black uppercase">
                    {queue.findIndex((q) => q.id === activeTicket.id) + 1} / {queue.length} Antrean
                  </span>
                )}
              </div>
              <p className="text-[11.5px] text-cyan-200/90 mt-0.5">
                Blangko FM-FRP-42-00 (Setengah A4) • Hanya isi data dicetak tepat pada kolom blangko
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!readOnly && (
              <button
                type="button"
                onClick={onOpenBlangkoCalibrator}
                className="px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-600 text-cyan-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                title="Atur posisi koordinat cetak blangko"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Atur Tata Letak</span>
              </button>
            )}
            <button
              type="button"
              onClick={onCloseAll}
              className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              title="Tutup popup sementara"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* PEMILIH ANTREAN SURAT JALAN (JIKA LEBIH DARI 1 TIKET BELUM DICETAK) */}
        {queue.length > 1 && (
          <div className="px-5 py-2 bg-slate-950/90 border-b border-slate-800 flex items-center gap-2 overflow-x-auto shrink-0">
            <span className="text-[10px] font-black uppercase tracking-wider text-amber-300 shrink-0">
              Pilih Tiket ({queue.length}):
            </span>
            {queue.map((item, idx) => {
              const isSelected = item.id === activeTicket.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedTicketId(item.id)}
                  className={`px-2.5 py-1 rounded-md border text-[11px] font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-cyan-600/30 border-cyan-400 text-white shadow-sm'
                      : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500 hover:text-white'
                  }`}
                >
                  {idx === 0 && (
                    <span className="px-1 py-0.2 rounded bg-emerald-500/30 border border-emerald-400/60 text-emerald-200 text-[9px] font-black uppercase">
                      TERBARU
                    </span>
                  )}
                  <span className="truncate max-w-[200px]">
                    {item.alamatProyek || item.pelanggan || 'Tanpa Lokasi'}
                  </span>
                  <span className="font-mono text-[10px] text-cyan-300">
                    ({item.klasMutu} • {item.volume} m³)
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* BODY: FORM VERIFIKASI KIRI + PRATINJAU BLANGKO KANAN */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 md:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* KIRI (5 COL): FORM DATA SURAT JALAN */}
          <fieldset disabled={readOnly} className="lg:col-span-5 space-y-3 border-0 p-0 m-0 min-w-0">
            {!readOnly && missingVehicleOrDriver && (
              <div className="rounded-lg bg-amber-950/75 border border-amber-500/60 px-3 py-2 text-xs text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  <strong>No. Polisi</strong> atau <strong>Nama Supir</strong> belum terisi dari HMI. Silakan lengkapi di bawah sebelum klik cetak.
                </span>
              </div>
            )}

            {!readOnly && (!currentDraft.pelanggan.trim() || !currentDraft.alamatProyek.trim()) && (
              <div className="rounded-lg bg-cyan-950/60 border border-cyan-500/45 px-3 py-2 text-xs text-cyan-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                <span>
                  <strong>Pelanggan / Lokasi Proyek</strong> dikosongkan dari HMI (produksi tanpa Buka Jalur). Biarkan kosong atau isi manual sebelum cetak.
                </span>
              </div>
            )}

            {/* Proyek & Nama Customer */}
            <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 space-y-2.5">
              <div className="grid grid-cols-5 gap-2">
                <div className="col-span-2">
                  <label className="block text-[10px] font-black uppercase text-cyan-300 mb-1">
                    Proyek (Prefix)
                  </label>
                  <input
                    type="text"
                    value={currentDraft.proyek}
                    onChange={(e) => setDraft({ ...currentDraft, proyek: e.target.value })}
                    placeholder="Kosong (opsional)"
                    className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-cyan-400 rounded px-2.5 text-xs font-bold text-white outline-none"
                  />
                </div>
                <div className="col-span-3">
                  <label className="block text-[10px] font-black uppercase text-slate-300 mb-1">
                    Nama Customer (Pelanggan)
                  </label>
                  <input
                    type="text"
                    value={currentDraft.pelanggan}
                    onChange={(e) => setDraft({ ...currentDraft, pelanggan: e.target.value })}
                    placeholder="Kosong (isi jika perlu)"
                    className={`w-full h-9 bg-slate-900 rounded px-2.5 text-xs font-bold text-white outline-none border ${
                      !currentDraft.pelanggan.trim()
                        ? 'border-cyan-500/50 focus:border-cyan-400'
                        : 'border-slate-700 focus:border-cyan-400'
                    }`}
                  />
                </div>
              </div>
              <div className="text-[11px] bg-cyan-950/50 border border-cyan-500/30 rounded px-2.5 py-1.5 text-cyan-200 font-mono">
                Tercetak di Nama Customer:{' '}
                <strong className="text-white">
                  {formatCustomerWithProyek(currentDraft.proyek, currentDraft.pelanggan) || '(Kosong)'}
                </strong>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-slate-300 mb-1">
                  Alamat Proyek (Lokasi)
                </label>
                <input
                  type="text"
                  value={currentDraft.alamatProyek}
                  onChange={(e) => setDraft({ ...currentDraft, alamatProyek: e.target.value })}
                  placeholder="Kosong (isi lokasi pengecoran jika perlu)"
                  className={`w-full h-9 bg-slate-900 rounded px-2.5 text-xs text-white outline-none border ${
                    !currentDraft.alamatProyek.trim()
                      ? 'border-cyan-500/50 focus:border-cyan-400'
                      : 'border-slate-700 focus:border-cyan-400'
                  }`}
                />
              </div>
            </div>

            {/* Data Armada (No Polisi & Supir) + Tanggal & No Ritase */}
            <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-black uppercase text-amber-300 mb-1">
                  No. Polisi TM *
                </label>
                <input
                  type="text"
                  autoFocus={!currentDraft.noPolisi.trim()}
                  value={currentDraft.noPolisi}
                  onChange={(e) => setDraft({ ...currentDraft, noPolisi: e.target.value.toUpperCase() })}
                  placeholder="Contoh: BM 8842 AU"
                  className={`w-full h-9 bg-slate-900 rounded px-2.5 text-xs font-mono font-black text-white outline-none border ${
                    !currentDraft.noPolisi.trim()
                      ? 'border-amber-400 ring-1 ring-amber-400/50'
                      : 'border-slate-700 focus:border-cyan-400'
                  }`}
                />
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-amber-300 mb-1">
                  Nama Supir *
                </label>
                <input
                  type="text"
                  value={currentDraft.supir}
                  onChange={(e) => setDraft({ ...currentDraft, supir: e.target.value })}
                  placeholder="Isi nama supir..."
                  className={`w-full h-9 bg-slate-900 rounded px-2.5 text-xs font-bold text-white outline-none border ${
                    !currentDraft.supir.trim()
                      ? 'border-amber-400 ring-1 ring-amber-400/50'
                      : 'border-slate-700 focus:border-cyan-400'
                  }`}
                />
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-slate-300 mb-1">
                  Tanggal Produksi
                </label>
                <input
                  type="text"
                  value={currentDraft.tanggalProduksi}
                  onChange={(e) => setDraft({ ...currentDraft, tanggalProduksi: e.target.value })}
                  className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-cyan-400 rounded px-2.5 text-xs font-mono text-white outline-none"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-slate-300 mb-1">
                  No. Ritase (Urut Lokasi)
                </label>
                <input
                  type="number"
                  min={1}
                  value={currentDraft.noRitase}
                  onChange={(e) =>
                    setDraft({ ...currentDraft, noRitase: Math.max(1, parseInt(e.target.value, 10) || 1) })
                  }
                  className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-cyan-400 rounded px-2.5 text-xs font-mono font-black text-amber-300 outline-none"
                />
              </div>
            </div>

            {/* Spesifikasi Beton: Mutu, Slump, Volume, Remarks Kumulatif, Media Cor */}
            <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-300 mb-1">
                  Klas Mutu
                </label>
                <input
                  type="text"
                  value={currentDraft.klasMutu}
                  onChange={(e) => setDraft({ ...currentDraft, klasMutu: e.target.value.toUpperCase() })}
                  className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-cyan-400 rounded px-2.5 text-xs font-mono font-black text-emerald-300 outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-300 mb-1">
                  Slump (cm)
                </label>
                <input
                  type="text"
                  value={currentDraft.slump}
                  onChange={(e) => setDraft({ ...currentDraft, slump: e.target.value })}
                  placeholder="12 ± 2"
                  className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-cyan-400 rounded px-2.5 text-xs font-mono text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-300 mb-1">
                  Media Cor
                </label>
                <select
                  value={currentDraft.mediaCor}
                  onChange={(e) => setDraft({ ...currentDraft, mediaCor: e.target.value as MediaCorType })}
                  className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-cyan-400 rounded px-2 text-xs font-black text-cyan-200 outline-none"
                >
                  <option value="CP">CP (Concrete Pump)</option>
                  <option value="M">M (Manual)</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-slate-300 mb-1">
                  Volume Truk (m³)
                </label>
                <input
                  type="text"
                  value={currentDraft.volume}
                  onChange={(e) => setDraft({ ...currentDraft, volume: e.target.value })}
                  className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-cyan-400 rounded px-2.5 text-xs font-mono font-black text-white outline-none"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-[10px] font-black uppercase text-emerald-300 mb-1">
                  Remarks / Volume Kumulatif (m³)
                </label>
                <input
                  type="text"
                  value={currentDraft.remarksKumulatif}
                  onChange={(e) => setDraft({ ...currentDraft, remarksKumulatif: e.target.value })}
                  className="w-full h-9 bg-slate-900 border border-emerald-500/40 focus:border-emerald-400 rounded px-2.5 text-xs font-mono font-black text-emerald-200 outline-none"
                />
              </div>
            </div>

            {/* Jam Kirim, Pengirim (Admin Login) & Note */}
            <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[10px] font-black uppercase text-slate-300 flex items-center gap-1">
                      <Clock className="w-3 h-3 text-cyan-400" />
                      <span>Jam Kirim (A)</span>
                    </label>
                    <label className="inline-flex items-center gap-1 text-[10px] text-cyan-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoStampPrintTime}
                        onChange={(e) => setAutoStampPrintTime(e.target.checked)}
                        className="accent-cyan-500"
                      />
                      <span>Auto saat cetak</span>
                    </label>
                  </div>
                  <input
                    type="text"
                    value={currentDraft.jamKirim}
                    onChange={(e) => {
                      setAutoStampPrintTime(false);
                      setDraft({ ...currentDraft, jamKirim: e.target.value });
                    }}
                    placeholder="HH:mm"
                    className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-cyan-400 rounded px-2.5 text-xs font-mono font-bold text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-300 mb-1">
                    Nama Pengirim (Admin Login)
                  </label>
                  <input
                    type="text"
                    value={currentDraft.namaPengirim}
                    onChange={(e) => setDraft({ ...currentDraft, namaPengirim: e.target.value })}
                    className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-cyan-400 rounded px-2.5 text-xs font-bold text-white outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">
                  Note (Opsional)
                </label>
                <input
                  type="text"
                  value={currentDraft.note}
                  onChange={(e) => setDraft({ ...currentDraft, note: e.target.value })}
                  placeholder="Kosongkan jika tidak ada catatan khusus..."
                  className="w-full h-8 bg-slate-900 border border-slate-700 focus:border-cyan-400 rounded px-2.5 text-xs text-white outline-none"
                />
              </div>

              <div className="text-[10.5px] text-slate-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>
                  <strong>Jam Terima (B)</strong> &amp; <strong>Jam Selesai (C)</strong> dikosongkan otomatis untuk diisi penerima di proyek.
                </span>
              </div>
            </div>
          </fieldset>

          {/* KANAN (7 COL): PRATINJAU LANGSUNG BLANGKO FM-FRP-42-00 */}
          <div className="lg:col-span-7 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-black uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
                <Truck className="w-4 h-4 text-cyan-400" />
                <span>Pratinjau Posisi Cetak pada Blangko FM-FRP-42-00</span>
              </span>
              <span className="font-mono text-[11px] text-slate-400">
                {layout.paperWidthMm} × {layout.paperHeightMm} mm
              </span>
            </div>

            <BlangkoDeliveryPreview
              data={currentDraft}
              layout={layout}
              showBlangkoGuide
              interactive={false}
            />

            <p className="text-[11px] text-slate-400">
              Posisi teks mengikuti kalibrasi di menu <strong className="text-cyan-300">Jadwal dan Realisasi → Blangko Ticketing</strong>. Saat dicetak ke blangko fisik, garis dan tulisan panduan tidak ikut tercetak.
            </p>
          </div>
        </div>

        {/* BOTTOM FOOTER ACTIONS */}
        <div className="px-5 py-3.5 bg-slate-950/95 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onSkipTicket(activeTicket.id)}
            className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <SkipForward className="w-3.5 h-3.5" />
            <span>{queue.length > 1 ? 'Lewati & Lanjut Antrean' : 'Tutup Tanpa Cetak'}</span>
          </button>

          <button
            type="button"
            disabled={isPrinting}
            onClick={() => void handlePrintNow()}
            className="px-6 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 border border-emerald-400/70 text-white text-sm font-black uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer transition-all shadow-lg shadow-emerald-950/80"
          >
            <Printer className="w-4 h-4" />
            <span>
              {isPrinting ? 'Mengirim ke Printer...' : 'Cetak Surat Jalan (Blangko)'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
