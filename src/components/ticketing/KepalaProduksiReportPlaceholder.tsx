import React from 'react';
import {
  FlaskConical,
  Package,
  Truck,
  ShieldAlert,
  Calendar,
  Eye,
  Clock,
  CheckCircle2,
} from 'lucide-react';
import type { RealisasiSheetHeaderConfig } from '../../lib/ticketingStore';

export type KepalaProduksiReportTab =
  | 'laporan_qc'
  | 'laporan_logistik'
  | 'laporan_armada'
  | 'laporan_hse_k3';

interface KepalaProduksiReportPlaceholderProps {
  tab: KepalaProduksiReportTab;
  selectedDate: string;
  headerConfig: RealisasiSheetHeaderConfig;
  userFullName: string;
}

const REPORT_META: Record<
  KepalaProduksiReportTab,
  {
    title: string;
    subtitle: string;
    badge: string;
    accentBorder: string;
    accentBg: string;
    accentText: string;
    icon: React.ComponentType<{ className?: string }>;
    plannedModules: Array<{ title: string; desc: string }>;
  }
> = {
  laporan_qc: {
    title: 'Laporan QC',
    subtitle: 'Monitoring Mutu Beton, Pengujian Slump, Benda Uji Silinder/Kubus & Hasil Kuat Tekan',
    badge: 'QUALITY CONTROL',
    accentBorder: 'border-sky-500/50',
    accentBg: 'bg-sky-500/15',
    accentText: 'text-sky-300',
    icon: FlaskConical,
    plannedModules: [
      {
        title: 'Pemeriksaan Slump & Suhu Beton',
        desc: 'Rekap hasil uji slump harian per mutu beton, proyek, dan nomor surat jalan.',
      },
      {
        title: 'Sampel Benda Uji & Kuat Tekan',
        desc: 'Pemantauan jadwal uji kuat tekan umur 7, 14, dan 28 hari serta evaluasi deviasi mutu.',
      },
      {
        title: 'Uji Material Agregat & Air',
        desc: 'Monitoring kadar lumpur pasir, gradasi batu split, dan kualitas air campuran batching plant.',
      },
    ],
  },
  laporan_logistik: {
    title: 'Laporan Logistik',
    subtitle: 'Monitoring Pemasukan Material, Surat Jalan Supplier, Stok Silo & Evaluasi Kebutuhan Harian',
    badge: 'LOGISTIK & MATERIAL',
    accentBorder: 'border-amber-500/50',
    accentBg: 'bg-amber-500/15',
    accentText: 'text-amber-300',
    icon: Package,
    plannedModules: [
      {
        title: 'Penerimaan Material Harian',
        desc: 'Rekap pemasukan Pasir, Batu Split, Semen Curah, dan Admixture beserta supplier dan nomor DO.',
      },
      {
        title: 'Kontrol Stok & Buffer Persediaan',
        desc: 'Pemantauan kecukupan stok terhadap target jadwal pengecoran serta peringatan batas minimum.',
      },
      {
        title: 'Rekonsiliasi Pemasukan & Opname',
        desc: 'Perbandingan data logistik masuk dengan pemakaian aktual HMI dan hasil stok opname fisik.',
      },
    ],
  },
  laporan_armada: {
    title: 'Laporan Armada',
    subtitle: 'Monitoring Kesiapan Truck Mixer, Concrete Pump, Ritase Harian, BBM & Status Perawatan',
    badge: 'ARMADA & PERALATAN',
    accentBorder: 'border-emerald-500/50',
    accentBg: 'bg-emerald-500/15',
    accentText: 'text-emerald-300',
    icon: Truck,
    plannedModules: [
      {
        title: 'Status Kesiapan Unit TM & CP',
        desc: 'Ringkasan unit operasional aktif, standby, serta unit dalam perbaikan/maintenance berkala.',
      },
      {
        title: 'Rekap Ritase & Waktu Siklus',
        desc: 'Monitoring jumlah ritase per nomor polisi, nama sopir, dan estimasi waktu tempuh pengiriman.',
      },
      {
        title: 'Pemakaian BBM & Checklist Unit',
        desc: 'Catatan rasio pemakaian bahan bakar dan laporan kondisi teknis armada sebelum keberangkatan.',
      },
    ],
  },
  laporan_hse_k3: {
    title: 'Laporan HSE K3',
    subtitle: 'Monitoring Keselamatan Kerja, Inspeksi APD, Safety Briefing, Temuan Bahaya & Insiden Site',
    badge: 'HSE & K3 PLANT',
    accentBorder: 'border-rose-500/50',
    accentBg: 'bg-rose-500/15',
    accentText: 'text-rose-300',
    icon: ShieldAlert,
    plannedModules: [
      {
        title: 'Safety Briefing & Kepatuhan APD',
        desc: 'Laporan pelaksanaan P5M / toolbox meeting harian dan kepatuhan pemakaian APD seluruh kru plant.',
      },
      {
        title: 'Inspeksi Area Batching Plant',
        desc: 'Checklist kelayakan keselamatan area mixer, silo, jalur manuver truk, dan kebersihan lingkungan.',
      },
      {
        title: 'Log Hazard, Near-Miss & Tindak Lanjut',
        desc: 'Pencatatan temuan potensi bahaya, insiden kerja, serta status tindakan korektif di lapangan.',
      },
    ],
  },
};

function formatDateIdLong(iso: string): string {
  try {
    const [y, m, d] = iso.split('-').map((n) => parseInt(n, 10));
    const dt = new Date(y, (m || 1) - 1, d || 1);
    return dt.toLocaleDateString('id-ID', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

export const KepalaProduksiReportPlaceholder: React.FC<KepalaProduksiReportPlaceholderProps> = ({
  tab,
  selectedDate,
  headerConfig,
  userFullName,
}) => {
  const meta = REPORT_META[tab];
  const Icon = meta.icon;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto pr-1">
      <div className="max-w-5xl mx-auto py-4 space-y-4">
        {/* HEADER BANNER */}
        <section className={`bg-[#0b1222] border ${meta.accentBorder} rounded-xl p-5 shadow-xl`}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div
                className={`w-12 h-12 rounded-xl ${meta.accentBg} border ${meta.accentBorder} flex items-center justify-center shrink-0`}
              >
                <Icon className={`w-6 h-6 ${meta.accentText}`} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg font-black uppercase tracking-wide text-white">
                    {meta.title}
                  </h2>
                  <span
                    className={`text-[10px] font-mono font-black px-2 py-0.5 rounded border uppercase ${meta.accentBg} ${meta.accentText} ${meta.accentBorder}`}
                  >
                    {meta.badge}
                  </span>
                  <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded bg-violet-500/20 text-violet-200 border border-violet-400/50 uppercase inline-flex items-center gap-1">
                    <Eye className="w-3 h-3" />
                    Khusus Kepala Produksi
                  </span>
                </div>
                <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">{meta.subtitle}</p>
                <div className="flex items-center gap-3 flex-wrap mt-2.5 text-[11px] font-mono text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Tanggal Aktif: {formatDateIdLong(selectedDate)}</span>
                  </span>
                  <span>•</span>
                  <span>
                    {headerConfig.companyName || 'PT FARIKA RIAU PERKASA'} —{' '}
                    {headerConfig.siteName || 'Site Batching Plant'}
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-slate-950/90 border border-slate-700/80 rounded-lg px-3.5 py-2.5 text-right shrink-0">
              <div className="text-[10px] font-mono uppercase text-slate-400">Status Modul</div>
              <div className="text-xs font-black text-amber-300 inline-flex items-center gap-1.5 mt-0.5">
                <Clock className="w-3.5 h-3.5" />
                <span>Tahap Pengembangan Berikutnya</span>
              </div>
              <div className="text-[10px] font-mono text-slate-400 mt-1">
                Viewer: {userFullName} (Kepala Produksi)
              </div>
            </div>
          </div>
        </section>

        {/* INFO BANNER */}
        <div className="bg-slate-900/70 border border-slate-700/80 rounded-xl px-4 py-3 text-xs text-slate-300 flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>
            Menu <strong className="text-white">{meta.title}</strong> telah disiapkan khusus pada halaman{' '}
            <strong className="text-violet-300">Kepala Produksi</strong> dan siap dikembangkan dengan format
            laporan, sinkronisasi data lapangan, serta fitur cetak pada tahap berikutnya.
          </span>
        </div>

        {/* PLANNED SCOPE CARDS */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {meta.plannedModules.map((mod, idx) => (
            <div
              key={mod.title}
              className="bg-[#0b1222] border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[10px] font-mono font-black uppercase px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300">
                    Bagian {idx + 1}
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">Siap Dikembangkan</span>
                </div>
                <h3 className="text-sm font-black text-white">{mod.title}</h3>
                <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{mod.desc}</p>
              </div>
              <div className="pt-2 border-t border-slate-800/80 text-[10.5px] font-mono text-slate-500">
                Mode Akses: Baca &amp; Cetak Laporan
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
