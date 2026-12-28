import React, { useMemo, useState } from 'react';
import {
  ArrowRightCircle,
  CheckCircle2,
  Edit3,
  Layers,
  Plus,
  Printer,
  Ship,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type { TicketingUser } from '../../lib/ticketingAuthStore';
import type { RealisasiSheetHeaderConfig } from '../../lib/ticketingStore';
import {
  LOGISTIK_MATERIAL_OPTIONS,
  LogistikMaterialType,
  ProsesBongkarRit,
  ProsesBongkarShipment,
  SEMEN_TARGET_TYPE_OPTIONS,
  SemenBongkarTargetType,
  computeTankTiming,
  createProsesBongkarShipment,
  ensureSixTankSessions,
  formatDurationCompact,
  formatIsoDateId,
  formatLogistikNumber,
  formatMinutesRounded,
  formatSemenTargetLabel,
  formatTimeHHmmFromMs,
  generateLogistikId,
  getCommandStatusLabel,
  getCurrentLocalTimeHHmm,
  getLogistikMaterialLabel,
  getLogistikMaterialUnit,
  getTankStatusLabel,
  getTodayLocalIsoDate,
} from '../../lib/logistikMaterialStore';
import { printLogistikReport } from '../../lib/logistikPrintHelper';
import { SemenTankUnloadingSection } from './SemenTankUnloadingSection';
import {
  LogistikDeleteConfirmModal,
  LogistikDeleteConfirmTarget,
} from './LogistikDeleteConfirmModal';

interface ProsesBongkarPanelProps {
  currentUser: TicketingUser;
  companyProfile: RealisasiSheetHeaderConfig;
  shipments: ProsesBongkarShipment[];
  selectedShipmentId: string;
  sentBongkarIds?: Set<string>;
  onSelectShipment: (id: string) => void;
  onShipmentsChange: (next: ProsesBongkarShipment[]) => void;
  onSendToPemasukan: (shipment: ProsesBongkarShipment, unloadedTotal: number, tankUnloadedKg?: number[]) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const getMaterialBadgeStyle = (material: LogistikMaterialType): string => {
  if (material === 'PASIR') return 'bg-amber-500/15 border-amber-400/50 text-amber-200';
  if (material === 'BATU') return 'bg-slate-500/20 border-slate-400/50 text-slate-200';
  if (material === 'SEMEN') return 'bg-cyan-500/15 border-cyan-400/50 text-cyan-200';
  return 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200';
};

export const ProsesBongkarPanel: React.FC<ProsesBongkarPanelProps> = ({
  currentUser,
  companyProfile,
  shipments,
  selectedShipmentId,
  sentBongkarIds,
  onSelectShipment,
  onShipmentsChange,
  onSendToPemasukan,
  onNotify,
}) => {
  // --- Form tambah pengiriman bongkar baru ---
  const [showNewForm, setShowNewForm] = useState(shipments.length === 0);
  const [nMaterial, setNMaterial] = useState<LogistikMaterialType>('BATU');
  const [nKapal, setNKapal] = useState('');
  const [nSupplier, setNSupplier] = useState('');
  const [nSpb, setNSpb] = useState('');
  const [nKapten, setNKapten] = useState('');
  const [nTotalVol, setNTotalVol] = useState('');
  const [nUseTankKg, setNUseTankKg] = useState(true);
  const [nTankKg, setNTankKg] = useState<string[]>(['', '', '', '', '', '']);
  const [nKet, setNKet] = useState('');

  // --- Form tambah / edit rit bongkar ---
  const [editingRitId, setEditingRitId] = useState<string | null>(null);
  const [ritDate, setRitDate] = useState(() => getTodayLocalIsoDate());
  const [ritTime, setRitTime] = useState(() => getCurrentLocalTimeHHmm());
  const [ritVehicle, setRitVehicle] = useState('');
  const [ritDriver, setRitDriver] = useState('');
  const [ritVol, setRitVol] = useState('');
  const [ritKet, setRitKet] = useState('');
  // Khusus Semen
  const [ritDariTangki, setRitDariTangki] = useState<number>(1);
  const [ritTargetType, setRitTargetType] = useState<SemenBongkarTargetType>('BP');
  const [ritTargetBp, setRitTargetBp] = useState('BP#1');
  const [ritTargetNomor, setRitTargetNomor] = useState('1');
  const [pendingDelete, setPendingDelete] = useState<LogistikDeleteConfirmTarget | null>(null);

  const activeShipment =
    shipments.find((s) => s.id === selectedShipmentId) || shipments[0] || null;

  const nUnit = getLogistikMaterialUnit(nMaterial);
  const nTankParsedKg = nTankKg.map((v) => {
    const n = parseFloat(v.trim().replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? n : 0;
  });
  const nTankSumKg = nTankParsedKg.reduce((a, b) => a + b, 0);

  const handleNewTankChange = (idx: number, raw: string) => {
    const next = [...nTankKg];
    next[idx] = raw;
    setNTankKg(next);
    const sum = next.reduce((acc, v) => {
      const n = parseFloat(v.trim().replace(',', '.'));
      return acc + (Number.isFinite(n) && n > 0 ? n : 0);
    }, 0);
    setNTotalVol(sum > 0 ? String(Math.round(sum)) : '');
  };

  const resetNewForm = () => {
    setNMaterial('BATU');
    setNKapal('');
    setNSupplier('');
    setNSpb('');
    setNKapten('');
    setNTotalVol('');
    setNUseTankKg(true);
    setNTankKg(['', '', '', '', '', '']);
    setNKet('');
  };

  const resetRitForm = () => {
    setEditingRitId(null);
    setRitDate(getTodayLocalIsoDate());
    setRitTime(getCurrentLocalTimeHHmm());
    setRitVehicle('');
    setRitDriver('');
    setRitVol('');
    setRitKet('');
    setRitDariTangki(1);
    setRitTargetType('BP');
    setRitTargetBp('BP#1');
    setRitTargetNomor('1');
  };

  const handleCreateShipment = (e: React.FormEvent) => {
    e.preventDefault();
    const useTanks = nMaterial === 'SEMEN' && nUseTankKg;
    const totalVal = useTanks
      ? Math.round(nTankSumKg)
      : parseFloat(nTotalVol.trim().replace(',', '.'));

    if (!nKapal.trim()) {
      onNotify('error', 'Nama kapal / angkutan wajib diisi.');
      return;
    }
    if (!nSupplier.trim()) {
      onNotify('error', 'Nama suplier wajib diisi.');
      return;
    }
    if (useTanks && nTankSumKg <= 0) {
      onNotify('error', 'Isi minimal satu tangki semen (kg) lebih dari 0.');
      return;
    }
    if (!Number.isFinite(totalVal) || totalVal <= 0) {
      onNotify('error', 'Total muatan kapal / angkutan harus lebih dari 0.');
      return;
    }

    const created = createProsesBongkarShipment({
      date: getTodayLocalIsoDate(),
      material: nMaterial,
      namaKapalAtauAngkutan: nKapal.trim(),
      namaSupplier: nSupplier.trim(),
      nomorSpb: nSpb.trim(),
      namaKaptenAtauSopir: nKapten.trim(),
      totalVolume: totalVal,
      tankInitialKg: useTanks ? nTankParsedKg : undefined,
      status: 'BERLANGSUNG',
      keterangan: nKet.trim(),
      createdBy: currentUser.fullName,
    });

    const next = [created, ...shipments];
    onShipmentsChange(next);
    onSelectShipment(created.id);
    resetNewForm();
    setShowNewForm(false);
    onNotify(
      'success',
      `Pengiriman bongkar ${getLogistikMaterialLabel(created.material)} (${created.namaKapalAtauAngkutan}) siap dicatat per rit.`
    );
  };

  const stats = useMemo(() => {
    if (!activeShipment) {
      return {
        unloaded: 0,
        remaining: 0,
        pct: 0,
        tankUnloadedKg: [0, 0, 0, 0, 0, 0],
        tankRemainingKg: [0, 0, 0, 0, 0, 0],
        doneTanks: 0,
        totalActiveTanks: 0,
      };
    }
    if (activeShipment.material === 'SEMEN') {
      const sessions = ensureSixTankSessions(activeShipment);
      const loaded = sessions.filter((s) => (Number(s.volumeKg) || 0) > 0 || s.status !== 'MENUNGGU');
      const activeList = loaded.length > 0 ? loaded : sessions;
      const tankUnloadedKg = sessions.map((s) =>
        s.status === 'SELESAI' ? Number(s.volumeKg) || 0 : 0
      );
      const tankRemainingKg = sessions.map((s) =>
        s.status === 'SELESAI' ? 0 : Math.max(0, Number(s.volumeKg) || 0)
      );
      const unloaded = tankUnloadedKg.reduce((a, b) => a + b, 0);
      const totalTarget = Math.max(
        activeShipment.totalVolume,
        sessions.reduce((a, s) => a + (Number(s.volumeKg) || 0), 0)
      );
      const remaining = Math.max(0, totalTarget - unloaded);
      const pct = totalTarget > 0 ? Math.min(100, (unloaded / totalTarget) * 100) : 0;
      const doneTanks = activeList.filter((s) => s.status === 'SELESAI').length;
      return {
        unloaded,
        remaining,
        pct,
        tankUnloadedKg,
        tankRemainingKg,
        doneTanks,
        totalActiveTanks: activeList.length,
      };
    }
    let unloaded = 0;
    const tankUnloadedKg = [0, 0, 0, 0, 0, 0];
    for (const r of activeShipment.rits) {
      unloaded += Number(r.volume) || 0;
    }
    const remaining = Math.max(0, activeShipment.totalVolume - unloaded);
    const pct =
      activeShipment.totalVolume > 0
        ? Math.min(100, (unloaded / activeShipment.totalVolume) * 100)
        : 0;
    return {
      unloaded,
      remaining,
      pct,
      tankUnloadedKg,
      tankRemainingKg: [0, 0, 0, 0, 0, 0],
      doneTanks: 0,
      totalActiveTanks: 0,
    };
  }, [activeShipment]);

  const handleSubmitRit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShipment) return;
    const vol = parseFloat(ritVol.trim().replace(',', '.'));
    if (!Number.isFinite(vol) || vol <= 0) {
      onNotify('error', `Jumlah bongkar (${activeShipment.satuan}) harus lebih dari 0.`);
      return;
    }

    const isSemen = activeShipment.material === 'SEMEN';
    if (!isSemen && !ritVehicle.trim()) {
      onNotify('error', 'No. kendaraan / Dump Truck wajib diisi.');
      return;
    }
    if (!isSemen && !ritDriver.trim()) {
      onNotify('error', 'Nama sopir Dump Truck wajib diisi.');
      return;
    }
    if (isSemen && !ritTargetNomor.trim()) {
      onNotify(
        'error',
        ritTargetType === 'BP'
          ? 'Nomor Silo BP wajib diisi.'
          : ritTargetType === 'BUFFER_SILO'
          ? 'Nomor Buffer Silo wajib diisi.'
          : 'Nomor Kapsul Duduk wajib diisi.'
      );
      return;
    }

    const ritData: ProsesBongkarRit = {
      id: editingRitId || generateLogistikId('RIT'),
      date: ritDate || getTodayLocalIsoDate(),
      time: ritTime || getCurrentLocalTimeHHmm(),
      volume: vol,
      namaKendaraan: ritVehicle.trim() || (isSemen ? 'Pompa / Pipa Semen' : '-'),
      namaSopir: ritDriver.trim() || '-',
      keterangan: ritKet.trim(),
      ...(isSemen
        ? {
            dariTangki: ritDariTangki,
            targetType: ritTargetType,
            targetBp: ritTargetType === 'BP' ? ritTargetBp.trim() || 'BP#1' : undefined,
            targetNomor: ritTargetNomor.trim(),
          }
        : {}),
      createdAt: new Date().toISOString(),
      createdBy: currentUser.fullName,
    };

    const next = shipments.map((s) => {
      if (s.id !== activeShipment.id) return s;
      const nextRits = editingRitId
        ? s.rits.map((r) => (r.id === editingRitId ? ritData : r))
        : [ritData, ...s.rits];
      return { ...s, rits: nextRits };
    });
    onShipmentsChange(next);
    onNotify(
      'success',
      editingRitId
        ? 'Catatan rit bongkar berhasil diperbarui.'
        : `Rit bongkar ${formatLogistikNumber(vol)} ${activeShipment.satuan} berhasil dicatat.`
    );
    resetRitForm();
  };

  const handleEditRit = (rit: ProsesBongkarRit) => {
    setEditingRitId(rit.id);
    setRitDate(rit.date);
    setRitTime(rit.time);
    setRitVehicle(rit.namaKendaraan);
    setRitDriver(rit.namaSopir);
    setRitVol(String(rit.volume));
    setRitKet(rit.keterangan);
    if (rit.dariTangki) setRitDariTangki(rit.dariTangki);
    if (rit.targetType) setRitTargetType(rit.targetType);
    if (rit.targetBp) setRitTargetBp(rit.targetBp);
    if (rit.targetNomor) setRitTargetNomor(rit.targetNomor);
  };

  const requestDeleteRit = (rit: ProsesBongkarRit, ritIndex: number) => {
    if (!activeShipment) return;
    setPendingDelete({
      title: 'Konfirmasi Hapus Rit Bongkar',
      description: `Apakah Anda yakin ingin menghapus catatan bongkar Rit #${ritIndex + 1} dari pengiriman "${activeShipment.namaKapalAtauAngkutan}"?`,
      details: [
        { label: 'Kendaraan', value: rit.namaKendaraan },
        { label: 'Sopir', value: rit.namaSopir },
        { label: 'Volume', value: `${formatLogistikNumber(rit.volume)} ${activeShipment.satuan}` },
        ...(activeShipment.material === 'SEMEN' && rit.targetType
          ? [
              {
                label: 'Tujuan',
                value: formatSemenTargetLabel(rit),
              },
            ]
          : []),
      ],
      confirmLabel: 'Ya, Hapus Rit',
      onConfirm: () => {
        const next = shipments.map((s) =>
          s.id === activeShipment.id ? { ...s, rits: s.rits.filter((r) => r.id !== rit.id) } : s
        );
        onShipmentsChange(next);
        if (editingRitId === rit.id) resetRitForm();
        onNotify('success', 'Catatan rit bongkar berhasil dihapus.');
      },
    });
  };

  const handleToggleShipmentStatus = () => {
    if (!activeShipment) return;
    const nextStatus = activeShipment.status === 'SELESAI' ? 'BERLANGSUNG' : 'SELESAI';
    const next = shipments.map((s) =>
      s.id === activeShipment.id ? { ...s, status: nextStatus } : s
    );
    onShipmentsChange(next);
    onNotify(
      'success',
      nextStatus === 'SELESAI'
        ? 'Proses bongkar ditandai SELESAI.'
        : 'Proses bongkar dibuka kembali.'
    );
  };

  const requestDeleteShipment = (shipment: ProsesBongkarShipment) => {
    const isSemen = shipment.material === 'SEMEN';
    setPendingDelete({
      title: 'Konfirmasi Hapus Pengiriman Bongkar',
      description: isSemen
        ? 'Apakah Anda yakin ingin menghapus pengiriman bongkar semen ini beserta seluruh catatan 6 tangkinya?'
        : `Apakah Anda yakin ingin menghapus pengiriman bongkar ini beserta ${shipment.rits.length} catatan rit di dalamnya?`,
      details: [
        { label: 'Material', value: getLogistikMaterialLabel(shipment.material) },
        { label: 'Kapal / Angkutan', value: shipment.namaKapalAtauAngkutan },
        { label: 'Suplier', value: shipment.namaSupplier },
        { label: 'Total Muatan', value: `${formatLogistikNumber(shipment.totalVolume)} ${shipment.satuan}` },
      ],
      confirmLabel: 'Ya, Hapus Pengiriman',
      onConfirm: () => {
        const next = shipments.filter((s) => s.id !== shipment.id);
        onShipmentsChange(next);
        if (activeShipment?.id === shipment.id) {
          onSelectShipment(next[0]?.id || '');
          resetRitForm();
        }
        onNotify('success', 'Data pengiriman bongkar berhasil dihapus.');
      },
    });
  };

  const handlePrintActiveShipment = () => {
    if (!activeShipment) return;
    const isSemen = activeShipment.material === 'SEMEN';
    if (isSemen) {
      const sessions = ensureSixTankSessions(activeShipment);
      const now = Date.now();
      printLogistikReport({
        companyProfile,
        title: 'Laporan Rangkuman Bongkar Semen (6 Tangki)',
        subtitle: `${activeShipment.namaKapalAtauAngkutan} • Suplier: ${activeShipment.namaSupplier}${
          activeShipment.nomorSpb ? ` • SPB: ${activeShipment.nomorSpb}` : ''
        } • Mulai: ${formatIsoDateId(activeShipment.date)} • Status Perintah: ${getCommandStatusLabel(
          activeShipment.commandStatus
        )}`,
        printedBy: currentUser.fullName,
        kpis: [
          {
            label: 'Total Muatan Kapal',
            value: `${formatLogistikNumber(activeShipment.totalVolume)} kg`,
          },
          {
            label: 'Sudah Dibongkar (Selesai)',
            value: `${formatLogistikNumber(stats.unloaded)} kg`,
          },
          {
            label: 'Sisa Belum Selesai',
            value: `${formatLogistikNumber(stats.remaining)} kg`,
          },
          {
            label: 'Tangki Selesai',
            value: `${stats.doneTanks} / 6 tangki (${stats.pct.toFixed(1)}%)`,
          },
        ],
        headers: [
          'Tangki',
          'Status',
          'Tujuan (1 Tujuan)',
          'Volume (kg)',
          'Petugas',
          'Mulai',
          'Selesai',
          'Durasi Kotor',
          'Jeda (menit)',
          'Waktu Efektif',
        ],
        rows: sessions.map((s) => {
          const t = computeTankTiming(s, now);
          const dest =
            s.targetType && s.targetNomor
              ? formatSemenTargetLabel({
                  targetType: s.targetType,
                  targetBp: s.targetBp,
                  targetNomor: s.targetNomor,
                })
              : '-';
          const pauseNote = (s.pauseLogs || []).length
            ? `Kendala/Jeda: ${s.pauseLogs
                .map((p) => {
                  const pEnd = p.resumedAtMillis || (s.status === 'JEDA' ? now : p.pausedAtMillis);
                  const mins = Math.round(Math.max(0, pEnd - p.pausedAtMillis) / 60000);
                  return `${formatTimeHHmmFromMs(p.pausedAtMillis)}–${
                    p.resumedAtMillis ? formatTimeHHmmFromMs(p.resumedAtMillis) : 'berjalan'
                  } (${mins} mnt): ${p.reason}`;
                })
                .join('  |  ')}`
            : undefined;
          return {
            cells: [
              `Tangki ${s.tankNumber}`,
              getTankStatusLabel(s.status),
              dest,
              formatLogistikNumber(s.volumeKg),
              s.workerName || '-',
              formatTimeHHmmFromMs(s.startedAtMillis),
              formatTimeHHmmFromMs(s.finishedAtMillis),
              s.startedAtMillis ? formatDurationCompact(t.grossDurationMillis) : '-',
              s.startedAtMillis ? formatMinutesRounded(t.totalPauseMillis) : '-',
              s.startedAtMillis ? formatDurationCompact(t.effectiveDurationMillis) : '-',
            ],
            aligns: ['center', 'center', 'left', 'right', 'left', 'center', 'center', 'center', 'center', 'center'],
            subNote: pauseNote,
          };
        }),
        extraSectionsHtml: (() => {
          const totalVol = sessions.reduce((a, s) => a + (Number(s.volumeKg) || 0), 0);
          const totalPauseMs = sessions.reduce((a, s) => a + computeTankTiming(s, now).totalPauseMillis, 0);
          const totalEffMs = sessions.reduce((a, s) => a + computeTankTiming(s, now).effectiveDurationMillis, 0);
          const totalGrossMs = sessions.reduce((a, s) => a + computeTankTiming(s, now).grossDurationMillis, 0);
          return `<div class="extra-box">
            <div class="extra-title">Total Keseluruhan 6 Tangki (1 Tangki = 1 Tujuan)</div>
            <div style="display:flex;flex-wrap:wrap;gap:18px;font-family:monospace;font-size:11px;">
              <span><strong>Total Volume:</strong> ${formatLogistikNumber(totalVol)} kg</span>
              <span><strong>Total Durasi Kotor:</strong> ${formatDurationCompact(totalGrossMs)}</span>
              <span><strong>Total Waktu Jeda:</strong> ${formatMinutesRounded(totalPauseMs)}</span>
              <span><strong>Total Waktu Efektif:</strong> ${formatDurationCompact(totalEffMs)}</span>
            </div>
          </div>`;
        })(),
      });
      return;
    }

    printLogistikReport({
      companyProfile,
      title: `Laporan Proses Bongkar ${getLogistikMaterialLabel(activeShipment.material)}`,
      subtitle: `${activeShipment.namaKapalAtauAngkutan} • Suplier: ${activeShipment.namaSupplier}${
        activeShipment.nomorSpb ? ` • SPB: ${activeShipment.nomorSpb}` : ''
      } • Mulai: ${formatIsoDateId(activeShipment.date)}`,
      printedBy: currentUser.fullName,
      kpis: [
        {
          label: 'Total Muatan Kapal',
          value: `${formatLogistikNumber(activeShipment.totalVolume)} ${activeShipment.satuan}`,
        },
        {
          label: 'Sudah Dibongkar',
          value: `${formatLogistikNumber(stats.unloaded)} ${activeShipment.satuan}`,
        },
        {
          label: 'Sisa di Kapal',
          value: `${formatLogistikNumber(stats.remaining)} ${activeShipment.satuan}`,
        },
        {
          label: 'Progress / Total Rit',
          value: `${stats.pct.toFixed(1)}% (${activeShipment.rits.length} rit)`,
        },
      ],
      headers: [
        'No',
        'Tanggal / Jam',
        'No. Dump Truck / Kendaraan',
        'Nama Sopir',
        `Muatan (${activeShipment.satuan})`,
        'Keterangan',
      ],
      rows: activeShipment.rits.map((r, idx) => ({
        cells: [
          String(idx + 1),
          `${formatIsoDateId(r.date)} ${r.time || ''}`.trim(),
          r.namaKendaraan,
          r.namaSopir,
          formatLogistikNumber(r.volume),
          r.keterangan || '-',
        ],
        aligns: ['center', 'left', 'left', 'left', 'right', 'left'],
      })),
    });
  };

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <Ship className="w-5 h-5 text-cyan-400" />
          <div>
            <h2 className="text-sm font-black uppercase tracking-wider text-white">
              Proses Bongkar Kapal / Tongkang &amp; Dump Truck
            </h2>
            <p className="text-[11px] text-slate-400">
              Catat bongkar per rit (misal batu 23 m³/rit) atau bongkar semen per tangki ke BP/Silo, Buffer Silo, atau Kapsul Duduk (satuan kg).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowNewForm((v) => !v)}
            className="h-9 px-3.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 border border-cyan-400/60 text-slate-950 text-xs font-black uppercase inline-flex items-center gap-1.5 cursor-pointer"
          >
            {showNewForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{showNewForm ? 'Tutup Form Baru' : 'Buka Bongkar Baru'}</span>
          </button>
        </div>
      </div>

      {/* Form Buka Pengiriman Bongkar Baru */}
      {showNewForm && (
        <section className="rounded-xl bg-[#0b1222] border border-cyan-500/40 overflow-hidden">
          <div className="px-5 py-3 bg-slate-900/80 border-b border-slate-800 text-xs font-black uppercase tracking-wider text-cyan-200">
            Data Kapal / Pengiriman yang Akan Dibongkar
          </div>
          <form onSubmit={handleCreateShipment} className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="space-y-1">
              <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300">
                Material <span className="text-rose-400">*</span>
              </label>
              <select
                value={nMaterial}
                onChange={(e) => setNMaterial(e.target.value as LogistikMaterialType)}
                className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 focus:border-cyan-400 px-3 text-xs font-bold text-white outline-none cursor-pointer"
              >
                {LOGISTIK_MATERIAL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label} ({opt.unit})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300">
                Nama Kapal / Tongkang / Angkutan <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                value={nKapal}
                onChange={(e) => setNKapal(e.target.value)}
                placeholder="Contoh: KM / Tongkang Sinar 01"
                className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 focus:border-cyan-400 px-3 text-xs text-white placeholder:text-slate-600 outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300">
                Suplier <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                value={nSupplier}
                onChange={(e) => setNSupplier(e.target.value)}
                placeholder="Nama suplier"
                className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 focus:border-cyan-400 px-3 text-xs text-white placeholder:text-slate-600 outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300">
                Nomor SPB
              </label>
              <input
                type="text"
                value={nSpb}
                onChange={(e) => setNSpb(e.target.value)}
                placeholder="Nomor Surat Pengiriman Barang"
                className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 focus:border-cyan-400 px-3 text-xs font-mono text-white placeholder:text-slate-600 outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300">
                Kapten / Sopir Utama
              </label>
              <input
                type="text"
                value={nKapten}
                onChange={(e) => setNKapten(e.target.value)}
                placeholder="Nama kapten / sopir"
                className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 focus:border-cyan-400 px-3 text-xs text-white placeholder:text-slate-600 outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300">
                Total Muatan Kapal ({nUnit}) <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                inputMode="decimal"
                readOnly={nMaterial === 'SEMEN' && nUseTankKg}
                value={nTotalVol}
                onChange={(e) => setNTotalVol(e.target.value)}
                placeholder={`Contoh: ${nMaterial === 'SEMEN' ? '200000' : nMaterial === 'OBAT_BETON' ? '5000' : '3000'}`}
                className={`w-full h-10 rounded-lg border px-3 text-xs font-mono text-white placeholder:text-slate-600 outline-none ${
                  nMaterial === 'SEMEN' && nUseTankKg
                    ? 'bg-slate-900 border-cyan-500/50 text-cyan-200 font-bold'
                    : 'bg-slate-950 border-slate-700 focus:border-cyan-400'
                }`}
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300">
                Keterangan
              </label>
              <input
                type="text"
                value={nKet}
                onChange={(e) => setNKet(e.target.value)}
                placeholder="Catatan tambahan (dermaga, lokasi, dll.)"
                className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 focus:border-cyan-400 px-3 text-xs text-white placeholder:text-slate-600 outline-none"
              />
            </div>

            {nMaterial === 'SEMEN' && (
              <div className="sm:col-span-2 lg:col-span-4 rounded-xl bg-cyan-950/25 border border-cyan-500/35 p-4 space-y-3">
                <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={nUseTankKg}
                    onChange={(e) => setNUseTankKg(e.target.checked)}
                    className="w-4 h-4 accent-cyan-400 cursor-pointer"
                  />
                  <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-cyan-200">
                    <Layers className="w-4 h-4 text-cyan-400" />
                    Isi Muatan Awal 6 Tangki Tongkang / Kapal (kg)
                  </span>
                </label>

                {nUseTankKg && (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                      {nTankKg.map((val, idx) => (
                        <div key={idx} className="space-y-1">
                          <label className="block text-[10.5px] font-black uppercase text-cyan-200">
                            Tangki {idx + 1} (kg)
                          </label>
                          <div className="relative">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={val}
                              onChange={(e) => handleNewTankChange(idx, e.target.value)}
                              placeholder="0"
                              className="w-full h-9 rounded-lg bg-slate-950 border border-cyan-500/40 focus:border-cyan-300 pl-2.5 pr-8 text-xs font-mono font-bold text-white outline-none"
                            />
                            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-cyan-400">
                              kg
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="text-xs font-mono text-cyan-200 font-bold">
                      Total 6 Tangki: {formatLogistikNumber(Math.round(nTankSumKg))} kg
                    </div>
                  </>
                )}
              </div>
            )}

            <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
              <button
                type="submit"
                className="h-10 px-5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-slate-950 text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Simpan &amp; Mulai Proses Bongkar</span>
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Daftar Card Pengiriman yang sedang / sudah dibongkar */}
      {shipments.length === 0 ? (
        <div className="rounded-xl bg-[#0b1222] border border-slate-800 px-6 py-12 text-center text-slate-400 text-sm">
          Belum ada data proses bongkar. Klik <strong className="text-cyan-300">Buka Bongkar Baru</strong> atau tombol <strong className="text-cyan-300">Bongkar</strong> dari tab Rencana Pemasukan Material.
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2.5">
            {shipments.map((s) => {
              const isSemenCard = s.material === 'SEMEN';
              const sSessions = isSemenCard ? ensureSixTankSessions(s) : [];
              const unloaded = isSemenCard
                ? sSessions
                    .filter((ts) => ts.status === 'SELESAI')
                    .reduce((sum, ts) => sum + (Number(ts.volumeKg) || 0), 0)
                : s.rits.reduce((sum, r) => sum + (Number(r.volume) || 0), 0);
              const doneTanks = isSemenCard
                ? sSessions.filter((ts) => ts.status === 'SELESAI').length
                : 0;
              const pct = s.totalVolume > 0 ? Math.min(100, (unloaded / s.totalVolume) * 100) : 0;
              const isSelected = activeShipment?.id === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    onSelectShipment(s.id);
                    resetRitForm();
                  }}
                  className={`min-w-[230px] text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-cyan-950/35 border-cyan-400 shadow-[0_0_16px_rgba(34,211,238,0.18)]'
                      : 'bg-[#0b1222] border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded-full text-[9.5px] font-black uppercase border ${getMaterialBadgeStyle(
                        s.material
                      )}`}
                    >
                      {getLogistikMaterialLabel(s.material)}
                    </span>
                    <span
                      className={`text-[9.5px] font-mono font-black uppercase px-2 py-0.5 rounded ${
                        s.status === 'SELESAI'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : isSemenCard && s.commandStatus === 'TERKIRIM'
                          ? 'bg-cyan-500/20 text-cyan-200'
                          : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {isSemenCard && s.status !== 'SELESAI'
                        ? getCommandStatusLabel(s.commandStatus)
                        : s.status}
                    </span>
                  </div>
                  <div className="mt-2 font-bold text-xs text-white truncate">
                    {s.namaKapalAtauAngkutan}
                  </div>
                  <div className="mt-0.5 text-[10.5px] font-mono text-slate-400">
                    {formatLogistikNumber(unloaded)} / {formatLogistikNumber(s.totalVolume)} {s.satuan}{' '}
                    {isSemenCard ? `(${doneTanks}/6 tangki)` : `(${s.rits.length} rit)`}
                  </div>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        s.status === 'SELESAI' ? 'bg-emerald-400' : 'bg-cyan-400'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {activeShipment && (() => {
            const isAlreadySent =
              Boolean(activeShipment.sentToPemasukanId) ||
              Boolean(sentBongkarIds?.has(activeShipment.id));
            return (
            <div className="space-y-4">
              {/* Header Info + Action Buttons */}
              <div className="rounded-xl bg-[#0b1222] border border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm md:text-base font-black text-white">
                      {activeShipment.namaKapalAtauAngkutan}
                    </h3>
                    <span
                      className={`inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border ${getMaterialBadgeStyle(
                        activeShipment.material
                      )}`}
                    >
                      {getLogistikMaterialLabel(activeShipment.material)}
                    </span>
                    {isAlreadySent && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/50 text-[10px] font-bold text-emerald-200">
                        <CheckCircle2 className="w-3 h-3" /> Sudah masuk ke Pemasukan Hari Ini
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-[11.5px] text-slate-400 font-mono">
                    Suplier: <strong className="text-slate-200">{activeShipment.namaSupplier}</strong>
                    {activeShipment.nomorSpb ? ` • SPB: ${activeShipment.nomorSpb}` : ''}
                    {activeShipment.namaKaptenAtauSopir ? ` • Kapten/Sopir: ${activeShipment.namaKaptenAtauSopir}` : ''}
                    {` • Mulai: ${formatIsoDateId(activeShipment.date)}`}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePrintActiveShipment}
                    className="h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Cetak / Print
                  </button>
                  <button
                    type="button"
                    disabled={isAlreadySent}
                    title={
                      isAlreadySent
                        ? 'Sudah dikirim ke Pemasukan Hari Ini (tidak dapat dikirim ulang)'
                        : 'Kirim hasil bongkar ke Pemasukan Hari Ini'
                    }
                    onClick={() => {
                      if (isAlreadySent) {
                        onNotify(
                          'error',
                          'Data bongkar ini sudah pernah dikirim ke Pemasukan Hari Ini dan tidak dapat dikirim ulang.'
                        );
                        return;
                      }
                      onSendToPemasukan(
                        activeShipment,
                        stats.unloaded > 0 ? stats.unloaded : activeShipment.totalVolume,
                        activeShipment.material === 'SEMEN'
                          ? ensureSixTankSessions(activeShipment).map((s) => Number(s.volumeKg) || 0)
                          : undefined
                      );
                    }}
                    className={`h-9 px-3 rounded-lg border text-xs font-black uppercase inline-flex items-center gap-1.5 transition-colors ${
                      isAlreadySent
                        ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300/80 cursor-not-allowed'
                        : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-400/60 text-white cursor-pointer'
                    }`}
                  >
                    {isAlreadySent ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Sudah Terkirim
                      </>
                    ) : (
                      <>
                        <ArrowRightCircle className="w-3.5 h-3.5" />
                        Kirim ke Pemasukan
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleShipmentStatus}
                    className="h-9 px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 text-xs font-bold cursor-pointer"
                  >
                    {activeShipment.status === 'SELESAI' ? 'Buka Kembali' : 'Tandai Selesai'}
                  </button>
                  <button
                    type="button"
                    onClick={() => requestDeleteShipment(activeShipment)}
                    title="Hapus pengiriman bongkar"
                    className="h-9 px-2.5 rounded-lg bg-rose-950/70 hover:bg-rose-800/80 border border-rose-500/50 text-rose-200 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* 4 Progress KPI */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-xl bg-[#0b1222] border border-slate-800 px-4 py-3.5">
                  <div className="text-[11px] font-bold uppercase text-slate-400">Total Muatan Kapal</div>
                  <div className="mt-1 font-mono text-2xl font-black text-white">
                    {formatLogistikNumber(activeShipment.totalVolume)}{' '}
                    <span className="text-xs text-slate-400">{activeShipment.satuan}</span>
                  </div>
                </div>
                <div className="rounded-xl bg-[#0b1222] border border-emerald-500/30 px-4 py-3.5">
                  <div className="text-[11px] font-bold uppercase text-emerald-300">Sudah Dibongkar</div>
                  <div className="mt-1 font-mono text-2xl font-black text-emerald-200">
                    {formatLogistikNumber(stats.unloaded)}{' '}
                    <span className="text-xs text-slate-400">{activeShipment.satuan}</span>
                  </div>
                </div>
                <div className="rounded-xl bg-[#0b1222] border border-amber-500/30 px-4 py-3.5">
                  <div className="text-[11px] font-bold uppercase text-amber-300">Sisa di Kapal</div>
                  <div className="mt-1 font-mono text-2xl font-black text-amber-200">
                    {formatLogistikNumber(stats.remaining)}{' '}
                    <span className="text-xs text-slate-400">{activeShipment.satuan}</span>
                  </div>
                </div>
                <div className="rounded-xl bg-[#0b1222] border border-cyan-500/30 px-4 py-3.5">
                  <div className="text-[11px] font-bold uppercase text-cyan-300">Progress Bongkar</div>
                  <div className="mt-1 font-mono text-2xl font-black text-cyan-200">
                    {stats.pct.toFixed(1)}%{' '}
                    <span className="text-xs text-slate-400">
                      {activeShipment.material === 'SEMEN'
                        ? `(${stats.doneTanks}/${stats.totalActiveTanks} tangki)`
                        : `(${activeShipment.rits.length} rit)`}
                    </span>
                  </div>
                </div>
              </div>

              {/* Khusus SEMEN: Terhubung ke Aplikasi Android Petugas Bongkar Semen (1 Tangki = 1 Tujuan + Timer Pause/Lanjut/Selesai) */}
              {activeShipment.material === 'SEMEN' ? (
                <SemenTankUnloadingSection
                  currentUser={currentUser}
                  shipment={activeShipment}
                  allShipments={shipments}
                  onShipmentsChange={onShipmentsChange}
                  onNotify={onNotify}
                />
              ) : (
                <>
              {/* Form Input Rit / Sesi Bongkar (Pasir, Batu, Obat Beton) */}
              <section className="rounded-xl bg-[#0b1222] border border-slate-800 overflow-hidden">
                <div className="px-5 py-3 bg-slate-900/80 border-b border-slate-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Truck className="w-4 h-4 text-emerald-400" />
                    <h4 className="text-xs font-black uppercase tracking-wider text-white">
                      {editingRitId
                        ? 'Edit Catatan Rit Bongkar'
                        : activeShipment.material === 'SEMEN'
                        ? 'Input Bongkar Semen (Tangki → BP/Silo, Buffer Silo, atau Kapsul Duduk)'
                        : `Input Rit Dump Truck (${activeShipment.satuan} per Rit)`}
                    </h4>
                  </div>
                  {editingRitId && (
                    <button
                      type="button"
                      onClick={resetRitForm}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold cursor-pointer"
                    >
                      Batal Edit
                    </button>
                  )}
                </div>

                <form
                  onSubmit={handleSubmitRit}
                  className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5"
                >
                  <div className="space-y-1">
                    <label className="block text-[11px] font-black uppercase text-slate-300">Tanggal</label>
                    <input
                      type="date"
                      value={ritDate}
                      onChange={(e) => setRitDate(e.target.value)}
                      className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 focus:border-emerald-400 px-3 text-xs font-mono text-white outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-black uppercase text-slate-300">Jam</label>
                    <input
                      type="time"
                      value={ritTime}
                      onChange={(e) => setRitTime(e.target.value)}
                      className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 focus:border-emerald-400 px-3 text-xs font-mono text-white outline-none"
                    />
                  </div>

                  {activeShipment.material === 'SEMEN' && (
                    <>
                      <div className="space-y-1">
                        <label className="block text-[11px] font-black uppercase text-cyan-200">
                          Dari Tangki Kapal <span className="text-rose-400">*</span>
                        </label>
                        <select
                          value={ritDariTangki}
                          onChange={(e) => setRitDariTangki(Number(e.target.value))}
                          className="w-full h-10 rounded-lg bg-slate-950 border border-cyan-500/50 focus:border-cyan-300 px-3 text-xs font-bold text-white outline-none cursor-pointer"
                        >
                          {[1, 2, 3, 4, 5, 6].map((no) => (
                            <option key={no} value={no}>
                              Tangki {no}
                              {activeShipment.tankInitialKg
                                ? ` (Sisa: ${formatLogistikNumber(stats.tankRemainingKg[no - 1])} kg)`
                                : ''}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="block text-[11px] font-black uppercase text-cyan-200">
                          Tujuan Bongkar <span className="text-rose-400">*</span>
                        </label>
                        <select
                          value={ritTargetType}
                          onChange={(e) => setRitTargetType(e.target.value as SemenBongkarTargetType)}
                          className="w-full h-10 rounded-lg bg-slate-950 border border-cyan-500/50 focus:border-cyan-300 px-3 text-xs font-bold text-white outline-none cursor-pointer"
                        >
                          {SEMEN_TARGET_TYPE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {ritTargetType === 'BP' && (
                        <div className="space-y-1">
                          <label className="block text-[11px] font-black uppercase text-cyan-200">
                            Dibongkar ke BP <span className="text-rose-400">*</span>
                          </label>
                          <input
                            type="text"
                            value={ritTargetBp}
                            onChange={(e) => setRitTargetBp(e.target.value)}
                            placeholder="Contoh: BP#1, BP#2, BP#3"
                            className="w-full h-10 rounded-lg bg-slate-950 border border-cyan-500/50 focus:border-cyan-300 px-3 text-xs font-bold text-white outline-none"
                          />
                        </div>
                      )}

                      <div className="space-y-1">
                        <label className="block text-[11px] font-black uppercase text-cyan-200">
                          {ritTargetType === 'BP'
                            ? 'Nomor Silo BP'
                            : ritTargetType === 'BUFFER_SILO'
                            ? 'Nomor Buffer Silo'
                            : 'Nomor Kapsul Duduk'}{' '}
                          <span className="text-rose-400">*</span>
                        </label>
                        <input
                          type="text"
                          value={ritTargetNomor}
                          onChange={(e) => setRitTargetNomor(e.target.value)}
                          placeholder="Contoh: 1, 2, 3"
                          className="w-full h-10 rounded-lg bg-slate-950 border border-cyan-500/50 focus:border-cyan-300 px-3 text-xs font-mono font-bold text-white outline-none"
                        />
                      </div>
                    </>
                  )}

                  <div className="space-y-1">
                    <label className="block text-[11px] font-black uppercase text-slate-300">
                      {activeShipment.material === 'SEMEN'
                        ? 'No. Kendaraan / Alat Bongkar'
                        : 'No. Dump Truck / Kendaraan'}{' '}
                      {activeShipment.material !== 'SEMEN' && <span className="text-rose-400">*</span>}
                    </label>
                    <input
                      type="text"
                      value={ritVehicle}
                      onChange={(e) => setRitVehicle(e.target.value)}
                      placeholder={activeShipment.material === 'SEMEN' ? 'Opsional / DT / Pompa' : 'Contoh: DT 01 / BM 1234 XX'}
                      className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 focus:border-emerald-400 px-3 text-xs text-white placeholder:text-slate-600 outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-black uppercase text-slate-300">
                      {activeShipment.material === 'SEMEN'
                        ? 'Nama Sopir / Operator Bongkar'
                        : 'Nama Sopir Dump Truck'}{' '}
                      {activeShipment.material !== 'SEMEN' && <span className="text-rose-400">*</span>}
                    </label>
                    <input
                      type="text"
                      value={ritDriver}
                      onChange={(e) => setRitDriver(e.target.value)}
                      placeholder="Nama sopir / operator"
                      className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 focus:border-emerald-400 px-3 text-xs text-white placeholder:text-slate-600 outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-black uppercase text-slate-300">
                      Muatan Rit ({activeShipment.satuan}) <span className="text-rose-400">*</span>
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={ritVol}
                        onChange={(e) => setRitVol(e.target.value)}
                        placeholder={
                          activeShipment.material === 'SEMEN'
                            ? 'Contoh: 25000'
                            : activeShipment.material === 'OBAT_BETON'
                            ? 'Contoh: 500'
                            : 'Contoh: 23'
                        }
                        className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 focus:border-emerald-400 pl-3 pr-12 text-xs font-mono font-bold text-white outline-none"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-mono text-emerald-300 font-bold">
                        {activeShipment.satuan}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1 sm:col-span-2 lg:col-span-2">
                    <label className="block text-[11px] font-black uppercase text-slate-300">Keterangan</label>
                    <input
                      type="text"
                      value={ritKet}
                      onChange={(e) => setRitKet(e.target.value)}
                      placeholder="Catatan tambahan (opsional)"
                      className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 focus:border-emerald-400 px-3 text-xs text-white placeholder:text-slate-600 outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
                    <button
                      type="submit"
                      className="h-10 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-500 border border-emerald-400/60 text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{editingRitId ? 'Simpan Perubahan Rit' : 'Tambah Rit Bongkar'}</span>
                    </button>
                  </div>
                </form>
              </section>

              {/* Tabel Rincian Rit Bongkar */}
              <section className="rounded-xl bg-[#0b1222] border border-slate-800 overflow-hidden">
                <div className="px-5 py-3 bg-slate-900/80 border-b border-slate-800 flex items-center justify-between gap-2">
                  <h4 className="text-xs font-black uppercase tracking-wider text-white">
                    Riwayat Rit Bongkar — {activeShipment.namaKapalAtauAngkutan}
                  </h4>
                  <span className="font-mono text-[11px] text-slate-400">
                    {activeShipment.rits.length} rit tercatat
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#0f1a30] text-[10.5px] font-black uppercase tracking-wider text-slate-300 border-b border-slate-700/90">
                        <th className="px-3 py-2.5 text-center w-10">No</th>
                        <th className="px-3 py-2.5 text-left">Tanggal / Jam</th>
                        {activeShipment.material === 'SEMEN' && (
                          <>
                            <th className="px-3 py-2.5 text-center">Dari Tangki</th>
                            <th className="px-3 py-2.5 text-left">Tujuan Bongkar</th>
                          </>
                        )}
                        <th className="px-3 py-2.5 text-left">
                          {activeShipment.material === 'SEMEN' ? 'Kendaraan / Alat' : 'No. Dump Truck'}
                        </th>
                        <th className="px-3 py-2.5 text-left">Sopir / Operator</th>
                        <th className="px-3 py-2.5 text-right">Muatan ({activeShipment.satuan})</th>
                        <th className="px-3 py-2.5 text-left">Keterangan</th>
                        <th className="px-3 py-2.5 text-center w-24">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {activeShipment.rits.length === 0 ? (
                        <tr>
                          <td
                            colSpan={activeShipment.material === 'SEMEN' ? 9 : 7}
                            className="px-4 py-10 text-center text-slate-400"
                          >
                            Belum ada catatan rit bongkar. Silakan isi form di atas untuk menambahkan.
                          </td>
                        </tr>
                      ) : (
                        activeShipment.rits.map((r, idx) => (
                          <tr key={r.id} className="hover:bg-slate-900/50 transition-colors">
                            <td className="px-3 py-2.5 text-center font-mono text-slate-400">{idx + 1}</td>
                            <td className="px-3 py-2.5 font-mono text-slate-300 whitespace-nowrap">
                              {formatIsoDateId(r.date)} {r.time}
                            </td>
                            {activeShipment.material === 'SEMEN' && (
                              <>
                                <td className="px-3 py-2.5 text-center font-mono font-bold text-cyan-300 whitespace-nowrap">
                                  {r.dariTangki ? `Tangki ${r.dariTangki}` : '-'}
                                </td>
                                <td className="px-3 py-2.5 font-bold text-emerald-200 whitespace-nowrap">
                                  {formatSemenTargetLabel(r)}
                                </td>
                              </>
                            )}
                            <td className="px-3 py-2.5 font-bold text-white whitespace-nowrap">
                              {r.namaKendaraan}
                            </td>
                            <td className="px-3 py-2.5 text-slate-200 whitespace-nowrap">{r.namaSopir}</td>
                            <td className="px-3 py-2.5 text-right font-mono font-bold text-white whitespace-nowrap">
                              {formatLogistikNumber(r.volume)}
                            </td>
                            <td className="px-3 py-2.5 text-slate-300 max-w-[220px] truncate">
                              {r.keterangan || '-'}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleEditRit(r)}
                                  title="Edit"
                                  className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => requestDeleteRit(r, idx)}
                                  title="Hapus"
                                  className="p-1.5 rounded bg-rose-950/70 hover:bg-rose-800/80 border border-rose-500/50 text-rose-200 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
                </>
              )}
            </div>
            );
          })()}
        </>
      )}

      <LogistikDeleteConfirmModal
        target={pendingDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
};
