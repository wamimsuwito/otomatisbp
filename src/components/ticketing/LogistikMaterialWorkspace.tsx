import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightCircle,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  Edit3,
  Layers,
  LogOut,
  Package,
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
  LogistikDeleteConfirmModal,
  LogistikDeleteConfirmTarget,
} from './LogistikDeleteConfirmModal';
import {
  LOGISTIK_MATERIAL_OPTIONS,
  LogistikMaterialType,
  PemasukanMaterialHariIni,
  ProsesBongkarShipment,
  RENCANA_STATUS_OPTIONS,
  RencanaMaterialStatus,
  RencanaPemasukanMaterial,
  createPemasukanRecord,
  createProsesBongkarShipment,
  createRencanaRecord,
  formatEstimasiSampai,
  formatIsoDateId,
  formatLogistikNumber,
  getLogistikMaterialLabel,
  getLogistikMaterialUnit,
  getRencanaStatusLabel,
  getTodayLocalIsoDate,
  loadPemasukanHariIni,
  loadProsesBongkar,
  loadRencanaPemasukan,
  mergeIncomingTankSessions,
  sanitizeIncomingTankSession,
  savePemasukanHariIni,
  saveProsesBongkar,
  saveRencanaPemasukan,
} from '../../lib/logistikMaterialStore';
import {
  isMaterialSyncElectronSupported,
  pullCementTankSessions,
  subscribeIncomingCementTankSession,
} from '../../lib/siteMaterialSyncService';
import { printLogistikReport } from '../../lib/logistikPrintHelper';
import { ProsesBongkarPanel } from './ProsesBongkarPanel';

type LogistikTab = 'rencana' | 'proses_bongkar' | 'pemasukan_hari_ini';

interface LogistikMaterialWorkspaceProps {
  currentUser: TicketingUser;
  companyProfile: RealisasiSheetHeaderConfig;
  onLogout: () => void;
}

const getMaterialBadgeStyle = (material: LogistikMaterialType): string => {
  if (material === 'PASIR') return 'bg-amber-500/15 border-amber-400/50 text-amber-200';
  if (material === 'BATU') return 'bg-slate-500/20 border-slate-400/50 text-slate-200';
  if (material === 'SEMEN') return 'bg-cyan-500/15 border-cyan-400/50 text-cyan-200';
  return 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200';
};

export const LogistikMaterialWorkspace: React.FC<LogistikMaterialWorkspaceProps> = ({
  currentUser,
  companyProfile,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<LogistikTab>('rencana');
  const [now, setNow] = useState(() => new Date());
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [rencanaItems, setRencanaItems] = useState<RencanaPemasukanMaterial[]>(() => loadRencanaPemasukan());
  const [bongkarShipments, setBongkarShipments] = useState<ProsesBongkarShipment[]>(() => loadProsesBongkar());
  const [selectedBongkarId, setSelectedBongkarId] = useState<string>(() => {
    const loaded = loadProsesBongkar();
    return loaded[0]?.id || '';
  });
  const [pemasukanItems, setPemasukanItems] = useState<PemasukanMaterialHariIni[]>(() => loadPemasukanHariIni());

  // --- Form state: Rencana Pemasukan Material ---
  const [editingRencanaId, setEditingRencanaId] = useState<string | null>(null);
  const [rMaterial, setRMaterial] = useState<LogistikMaterialType>('PASIR');
  const [rNamaAngkutan, setRNamaAngkutan] = useState('');
  const [rNamaSopir, setRNamaSopir] = useState('');
  const [rNamaSupplier, setRNamaSupplier] = useState('');
  const [rVolumeEstimasi, setRVolumeEstimasi] = useState('');
  const [rStatus, setRStatus] = useState<RencanaMaterialStatus>('SEDANG_MUAT');
  const [rEstimasiSampai, setREstimasiSampai] = useState('');
  const [rKeterangan, setRKeterangan] = useState('');
  const [rStatusFilter, setRStatusFilter] = useState<'ALL' | RencanaMaterialStatus>('ALL');
  const estimasiDatePickerRef = useRef<HTMLInputElement | null>(null);

  // --- Form state: Pemasukan Hari Ini ---
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayLocalIsoDate());
  const [editingPemasukanId, setEditingPemasukanId] = useState<string | null>(null);
  const [pMaterial, setPMaterial] = useState<LogistikMaterialType>('PASIR');
  const [pNamaSupplier, setPNamaSupplier] = useState('');
  const [pNomorSpb, setPNomorSpb] = useState('');
  const [pNamaKendaraan, setPNamaKendaraan] = useState('');
  const [pNamaSopir, setPNamaSopir] = useState('');
  const [pVolume, setPVolume] = useState('');
  const [pKeterangan, setPKeterangan] = useState('');
  const [pSourceRencanaId, setPSourceRencanaId] = useState<string | undefined>(undefined);
  const [pSourceBongkarId, setPSourceBongkarId] = useState<string | undefined>(undefined);
  const [pUseTankBreakdown, setPUseTankBreakdown] = useState(false);
  const [pTankKg, setPTankKg] = useState<string[]>(['', '', '', '', '', '']);
  const [expandedTankRowIds, setExpandedTankRowIds] = useState<Record<string, boolean>>({});
  const [pendingDelete, setPendingDelete] = useState<LogistikDeleteConfirmTarget | null>(null);

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Sinkronisasi otomatis update tangki dari Android "Petugas Bongkar Semen" (LAN push + polling Cloud/LAN 15 detik)
  useEffect(() => {
    if (!isMaterialSyncElectronSupported()) return;

    const applyIncoming = (rawList: Record<string, unknown>[], notifyUser: boolean) => {
      const parsed = rawList
        .map((raw) => sanitizeIncomingTankSession(raw))
        .filter((s): s is NonNullable<typeof s> => s !== null);
      if (!parsed.length) return;
      setBongkarShipments((prev) => {
        const { nextShipments, updatedCount } = mergeIncomingTankSessions(prev, parsed);
        if (updatedCount > 0) {
          saveProsesBongkar(nextShipments);
          if (notifyUser) {
            const first = parsed[0];
            setToast({
              type: 'success',
              text: `Update otomatis: Tangki ${first.tankNumber} → ${first.status} (${first.workerName || 'Petugas Bongkar'}).`,
            });
          }
          return nextShipments;
        }
        return prev;
      });
    };

    const unsub = subscribeIncomingCementTankSession((raw) => {
      applyIncoming([raw], true);
    });

    const pullOnce = async () => {
      const res = await pullCementTankSessions();
      if (res.ok && res.sessions.length > 0) {
        applyIncoming(res.sessions, false);
      }
    };
    void pullOnce();
    const timer = window.setInterval(() => {
      void pullOnce();
    }, 15000);

    return () => {
      unsub();
      window.clearInterval(timer);
    };
  }, []);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
  };

  const resetRencanaForm = () => {
    setEditingRencanaId(null);
    setRMaterial('PASIR');
    setRNamaAngkutan('');
    setRNamaSopir('');
    setRNamaSupplier('');
    setRVolumeEstimasi('');
    setRStatus('SEDANG_MUAT');
    setREstimasiSampai('');
    setRKeterangan('');
  };

  const resetPemasukanForm = () => {
    setEditingPemasukanId(null);
    setPMaterial('PASIR');
    setPNamaSupplier('');
    setPNomorSpb('');
    setPNamaKendaraan('');
    setPNamaSopir('');
    setPVolume('');
    setPKeterangan('');
    setPSourceRencanaId(undefined);
    setPSourceBongkarId(undefined);
    setPUseTankBreakdown(false);
    setPTankKg(['', '', '', '', '', '']);
  };

  const handleShipmentsChange = (next: ProsesBongkarShipment[]) => {
    setBongkarShipments(next);
    saveProsesBongkar(next);
  };

  const handleTankKgChange = (index: number, raw: string) => {
    const next = [...pTankKg];
    next[index] = raw;
    setPTankKg(next);
    const totalKg = next.reduce((sum, val) => {
      const n = parseFloat(val.trim().replace(',', '.'));
      return sum + (Number.isFinite(n) && n > 0 ? n : 0);
    }, 0);
    if (totalKg > 0) {
      setPVolume(String(Math.round(totalKg)));
    } else {
      setPVolume('');
    }
  };

  const pTankParsedKg = pTankKg.map((val) => {
    const n = parseFloat(val.trim().replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? n : 0;
  });
  const pTankTotalKg = pTankParsedKg.reduce((a, b) => a + b, 0);

  const handleSubmitRencana = (e: React.FormEvent) => {
    e.preventDefault();
    const vol = parseFloat(rVolumeEstimasi.trim().replace(',', '.'));
    if (!rNamaAngkutan.trim()) {
      showToast('error', 'Nama angkutan wajib diisi.');
      return;
    }
    if (!rNamaSopir.trim()) {
      showToast('error', 'Nama sopir / kapten wajib diisi.');
      return;
    }
    if (!rNamaSupplier.trim()) {
      showToast('error', 'Nama suplier wajib diisi.');
      return;
    }
    if (!Number.isFinite(vol) || vol <= 0) {
      showToast('error', 'Volume estimasi harus lebih besar dari 0.');
      return;
    }

    if (editingRencanaId) {
      const next = rencanaItems.map((item) =>
        item.id === editingRencanaId
          ? {
              ...item,
              material: rMaterial,
              satuan: getLogistikMaterialUnit(rMaterial),
              namaAngkutan: rNamaAngkutan.trim(),
              namaSopir: rNamaSopir.trim(),
              namaSupplier: rNamaSupplier.trim(),
              volumeEstimasi: vol,
              status: rStatus,
              estimasiSampai: rEstimasiSampai.trim(),
              keterangan: rKeterangan.trim(),
            }
          : item
      );
      setRencanaItems(next);
      saveRencanaPemasukan(next);
      showToast('success', 'Rencana pemasukan material berhasil diperbarui.');
    } else {
      const created = createRencanaRecord({
        date: getTodayLocalIsoDate(),
        material: rMaterial,
        namaAngkutan: rNamaAngkutan.trim(),
        namaSopir: rNamaSopir.trim(),
        namaSupplier: rNamaSupplier.trim(),
        volumeEstimasi: vol,
        status: rStatus,
        estimasiSampai: rEstimasiSampai.trim(),
        keterangan: rKeterangan.trim(),
        createdBy: currentUser.fullName,
      });
      const next = [created, ...rencanaItems];
      setRencanaItems(next);
      saveRencanaPemasukan(next);
      showToast('success', `Rencana pemasukan ${getLogistikMaterialLabel(rMaterial)} berhasil ditambahkan.`);
    }
    resetRencanaForm();
  };

  const handleEditRencana = (item: RencanaPemasukanMaterial) => {
    setEditingRencanaId(item.id);
    setRMaterial(item.material);
    setRNamaAngkutan(item.namaAngkutan);
    setRNamaSopir(item.namaSopir);
    setRNamaSupplier(item.namaSupplier);
    setRVolumeEstimasi(String(item.volumeEstimasi));
    setRStatus(item.status);
    setREstimasiSampai(item.estimasiSampai ? formatEstimasiSampai(item.estimasiSampai) : '');
    setRKeterangan(item.keterangan);
  };

  const handleToggleRencanaStatus = (item: RencanaPemasukanMaterial) => {
    const nextStatus: RencanaMaterialStatus =
      item.status === 'SEDANG_MUAT' ? 'DALAM_PERJALANAN' : 'SEDANG_MUAT';
    const next = rencanaItems.map((r) => (r.id === item.id ? { ...r, status: nextStatus } : r));
    setRencanaItems(next);
    saveRencanaPemasukan(next);
    showToast('success', `Status diubah menjadi "${getRencanaStatusLabel(nextStatus)}".`);
  };

  const requestDeleteRencana = (item: RencanaPemasukanMaterial) => {
    setPendingDelete({
      title: 'Konfirmasi Hapus Rencana',
      description: 'Apakah Anda yakin ingin menghapus data rencana pemasukan material ini?',
      details: [
        { label: 'Material', value: getLogistikMaterialLabel(item.material) },
        { label: 'Angkutan', value: item.namaAngkutan },
        { label: 'Suplier', value: item.namaSupplier },
        { label: 'Volume Estimasi', value: `${formatLogistikNumber(item.volumeEstimasi)} ${item.satuan}` },
      ],
      confirmLabel: 'Ya, Hapus Rencana',
      onConfirm: () => {
        const next = rencanaItems.filter((r) => r.id !== item.id);
        setRencanaItems(next);
        saveRencanaPemasukan(next);
        if (editingRencanaId === item.id) resetRencanaForm();
        showToast('success', 'Rencana pemasukan material berhasil dihapus.');
      },
    });
  };

  const handleStartBongkarFromRencana = (item: RencanaPemasukanMaterial) => {
    const created = createProsesBongkarShipment({
      date: getTodayLocalIsoDate(),
      material: item.material,
      namaKapalAtauAngkutan: item.namaAngkutan,
      namaSupplier: item.namaSupplier,
      nomorSpb: '',
      namaKaptenAtauSopir: item.namaSopir,
      totalVolume: item.volumeEstimasi,
      tankInitialKg: item.material === 'SEMEN' ? [0, 0, 0, 0, 0, 0] : undefined,
      status: 'BERLANGSUNG',
      keterangan: item.keterangan,
      createdBy: currentUser.fullName,
      sourceRencanaId: item.id,
    });
    const nextShipments = [created, ...bongkarShipments];
    handleShipmentsChange(nextShipments);
    setSelectedBongkarId(created.id);
    setActiveTab('proses_bongkar');
    showToast(
      'success',
      `Sesi bongkar ${getLogistikMaterialLabel(item.material)} (${item.namaAngkutan}) dibuka. ${
        item.material === 'SEMEN'
          ? 'Lengkapi rincian tangki (kg) bila diperlukan dan catat rit bongkar.'
          : 'Silakan catat setiap rit bongkar Dump Truck.'
      }`
    );
  };

  const sentBongkarIds = useMemo(() => {
    const ids = new Set<string>();
    for (const p of pemasukanItems) {
      if (p.sourceBongkarId) ids.add(p.sourceBongkarId);
    }
    for (const s of bongkarShipments) {
      if (s.sentToPemasukanId) ids.add(s.id);
    }
    return ids;
  }, [pemasukanItems, bongkarShipments]);

  const handleSendBongkarToPemasukan = (
    shipment: ProsesBongkarShipment,
    unloadedTotal: number,
    tankUnloadedKg?: number[]
  ) => {
    if (sentBongkarIds.has(shipment.id) || Boolean(shipment.sentToPemasukanId)) {
      showToast(
        'error',
        'Data bongkar ini sudah pernah dikirim ke Pemasukan Hari Ini dan tidak dapat dikirim ulang.'
      );
      return;
    }
    const volToUse = unloadedTotal > 0 ? unloadedTotal : shipment.totalVolume;
    setSelectedDate(getTodayLocalIsoDate());
    setEditingPemasukanId(null);
    setPMaterial(shipment.material);
    setPNamaSupplier(shipment.namaSupplier);
    setPNomorSpb(shipment.nomorSpb || '');
    setPNamaKendaraan(shipment.namaKapalAtauAngkutan);
    setPNamaSopir(shipment.namaKaptenAtauSopir);
    setPVolume(String(volToUse));
    setPKeterangan(
      shipment.keterangan
        ? `${shipment.keterangan} (dari bongkar ${shipment.rits.length} rit)`
        : `Dari proses bongkar (${shipment.rits.length} rit)`
    );
    setPSourceRencanaId(shipment.sourceRencanaId);
    setPSourceBongkarId(shipment.id);

    if (shipment.material === 'SEMEN') {
      const tankSource =
        tankUnloadedKg && tankUnloadedKg.some((v) => v > 0)
          ? tankUnloadedKg
          : shipment.tankInitialKg && shipment.tankInitialKg.some((v) => v > 0)
          ? shipment.tankInitialKg
          : null;
      if (tankSource && tankSource.length === 6) {
        setPUseTankBreakdown(true);
        setPTankKg(tankSource.map((v) => (v > 0 ? String(Math.round(v)) : '')));
        setPVolume(String(Math.round(tankSource.reduce((a, b) => a + b, 0))));
      } else {
        setPUseTankBreakdown(false);
        setPTankKg(['', '', '', '', '', '']);
      }
    } else {
      setPUseTankBreakdown(false);
      setPTankKg(['', '', '', '', '', '']);
    }

    setActiveTab('pemasukan_hari_ini');
    showToast(
      'success',
      `Hasil bongkar ${getLogistikMaterialLabel(shipment.material)} (${formatLogistikNumber(volToUse)} ${
        shipment.satuan
      }) disiapkan di form Pemasukan Hari Ini. Periksa Nomor SPB lalu klik Simpan.`
    );
  };

  const handleCatatMasukFromRencana = (item: RencanaPemasukanMaterial) => {
    setSelectedDate(getTodayLocalIsoDate());
    setEditingPemasukanId(null);
    setPMaterial(item.material);
    setPNamaSupplier(item.namaSupplier);
    setPNomorSpb('');
    setPNamaKendaraan(item.namaAngkutan);
    setPNamaSopir(item.namaSopir);
    setPVolume(String(item.volumeEstimasi));
    setPKeterangan(item.keterangan);
    setPSourceRencanaId(item.id);
    setPSourceBongkarId(undefined);
    setPUseTankBreakdown(false);
    setPTankKg(['', '', '', '', '', '']);
    setActiveTab('pemasukan_hari_ini');
    showToast(
      'success',
      `Data ${getLogistikMaterialLabel(item.material)} disiapkan di form Pemasukan Hari Ini. Sesuaikan volume aktual lalu klik Simpan.`
    );
  };

  const handleSubmitPemasukan = (e: React.FormEvent) => {
    e.preventDefault();
    const isUsingTanks = pMaterial === 'SEMEN' && pUseTankBreakdown;
    const vol = isUsingTanks
      ? Math.round(pTankTotalKg)
      : parseFloat(pVolume.trim().replace(',', '.'));
    if (!pNamaSupplier.trim()) {
      showToast('error', 'Nama suplier wajib diisi.');
      return;
    }
    if (!pNamaKendaraan.trim()) {
      showToast('error', 'Nama kendaraan wajib diisi.');
      return;
    }
    if (!pNamaSopir.trim()) {
      showToast('error', 'Nama sopir / kapten wajib diisi.');
      return;
    }
    if (isUsingTanks && pTankTotalKg <= 0) {
      showToast('error', 'Isi minimal satu tangki semen tongkang (kg) lebih dari 0.');
      return;
    }
    if (!Number.isFinite(vol) || vol <= 0) {
      showToast('error', 'Volume harus lebih besar dari 0.');
      return;
    }

    const tankPayload = isUsingTanks ? pTankParsedKg : undefined;

    if (editingPemasukanId) {
      const next = pemasukanItems.map((item) =>
        item.id === editingPemasukanId
          ? {
              ...item,
              date: selectedDate,
              material: pMaterial,
              satuan: getLogistikMaterialUnit(pMaterial),
              namaSupplier: pNamaSupplier.trim(),
              nomorSpb: pNomorSpb.trim(),
              namaKendaraan: pNamaKendaraan.trim(),
              namaSopir: pNamaSopir.trim(),
              volume: vol,
              keterangan: pKeterangan.trim(),
              tankBreakdownKg: tankPayload,
            }
          : item
      );
      setPemasukanItems(next);
      savePemasukanHariIni(next);
      showToast('success', 'Data pemasukan material berhasil diperbarui.');
    } else {
      if (pSourceBongkarId && sentBongkarIds.has(pSourceBongkarId)) {
        showToast(
          'error',
          'Data bongkar ini sudah pernah dicatat di Pemasukan Hari Ini dan tidak dapat dikirim ulang.'
        );
        resetPemasukanForm();
        return;
      }
      const created = createPemasukanRecord({
        date: selectedDate,
        material: pMaterial,
        namaSupplier: pNamaSupplier.trim(),
        nomorSpb: pNomorSpb.trim(),
        namaKendaraan: pNamaKendaraan.trim(),
        namaSopir: pNamaSopir.trim(),
        volume: vol,
        keterangan: pKeterangan.trim(),
        tankBreakdownKg: tankPayload,
        createdBy: currentUser.fullName,
        sourceRencanaId: pSourceRencanaId,
        sourceBongkarId: pSourceBongkarId,
      });
      const nextPemasukan = [created, ...pemasukanItems];
      setPemasukanItems(nextPemasukan);
      savePemasukanHariIni(nextPemasukan);

      // Jika berasal dari rencana pemasukan, keluarkan dari daftar rencana aktif
      if (pSourceRencanaId) {
        const nextRencana = rencanaItems.filter((r) => r.id !== pSourceRencanaId);
        setRencanaItems(nextRencana);
        saveRencanaPemasukan(nextRencana);
      }

      // Jika berasal dari proses bongkar, tandai shipment sudah dikirim ke Pemasukan Hari Ini
      if (pSourceBongkarId) {
        const nextShipments = bongkarShipments.map((s) =>
          s.id === pSourceBongkarId ? { ...s, sentToPemasukanId: created.id } : s
        );
        handleShipmentsChange(nextShipments);
      }

      showToast(
        'success',
        `Pemasukan ${getLogistikMaterialLabel(pMaterial)} (${formatLogistikNumber(vol)} ${getLogistikMaterialUnit(
          pMaterial
        )}${isUsingTanks ? ` • 6 tangki` : ''}) berhasil dicatat.`
      );
    }
    resetPemasukanForm();
  };

  const handleEditPemasukan = (item: PemasukanMaterialHariIni) => {
    setEditingPemasukanId(item.id);
    setSelectedDate(item.date);
    setPMaterial(item.material);
    setPNamaSupplier(item.namaSupplier);
    setPNomorSpb(item.nomorSpb || '');
    setPNamaKendaraan(item.namaKendaraan);
    setPNamaSopir(item.namaSopir);
    setPVolume(String(item.volume));
    setPKeterangan(item.keterangan);
    setPSourceRencanaId(undefined);
    setPSourceBongkarId(item.sourceBongkarId);
    if (item.material === 'SEMEN' && Array.isArray(item.tankBreakdownKg) && item.tankBreakdownKg.length === 6) {
      setPUseTankBreakdown(true);
      setPTankKg(item.tankBreakdownKg.map((v) => (v > 0 ? String(v) : '')));
    } else {
      setPUseTankBreakdown(false);
      setPTankKg(['', '', '', '', '', '']);
    }
  };

  const requestDeletePemasukan = (item: PemasukanMaterialHariIni) => {
    setPendingDelete({
      title: 'Konfirmasi Hapus Pemasukan',
      description: 'Apakah Anda yakin ingin menghapus data pemasukan hari ini berikut?',
      details: [
        { label: 'Material', value: getLogistikMaterialLabel(item.material) },
        { label: 'Suplier', value: item.namaSupplier },
        { label: 'Nomor SPB', value: item.nomorSpb || '-' },
        { label: 'Kendaraan', value: item.namaKendaraan },
        { label: 'Volume', value: `${formatLogistikNumber(item.volume)} ${item.satuan}` },
      ],
      confirmLabel: 'Ya, Hapus Data',
      onConfirm: () => {
        const next = pemasukanItems.filter((p) => p.id !== item.id);
        setPemasukanItems(next);
        savePemasukanHariIni(next);
        if (editingPemasukanId === item.id) resetPemasukanForm();
        showToast('success', 'Data pemasukan material berhasil dihapus.');
      },
    });
  };

  const rencanaCounts = useMemo(() => {
    let sedangMuat = 0;
    let dalamPerjalanan = 0;
    for (const r of rencanaItems) {
      if (r.status === 'DALAM_PERJALANAN') dalamPerjalanan += 1;
      else sedangMuat += 1;
    }
    return { total: rencanaItems.length, sedangMuat, dalamPerjalanan };
  }, [rencanaItems]);

  const filteredRencana = useMemo(
    () =>
      rencanaItems.filter((r) => rStatusFilter === 'ALL' || r.status === rStatusFilter),
    [rencanaItems, rStatusFilter]
  );

  const pemasukanForDate = useMemo(
    () => pemasukanItems.filter((p) => p.date === selectedDate),
    [pemasukanItems, selectedDate]
  );

  const dailyTotals = useMemo(() => {
    const totals: Record<LogistikMaterialType, number> = {
      PASIR: 0,
      BATU: 0,
      SEMEN: 0,
      OBAT_BETON: 0,
    };
    for (const p of pemasukanForDate) {
      totals[p.material] = (totals[p.material] || 0) + p.volume;
    }
    return totals;
  }, [pemasukanForDate]);

  const activeBongkarCount = useMemo(
    () => bongkarShipments.filter((s) => s.status === 'BERLANGSUNG').length,
    [bongkarShipments]
  );

  const handlePrintRencana = () => {
    const filterLabel =
      rStatusFilter === 'ALL' ? 'Semua Status' : getRencanaStatusLabel(rStatusFilter);
    printLogistikReport({
      companyProfile,
      title: 'Laporan Rencana Pemasukan Material',
      subtitle: `Filter: ${filterLabel} • Tanggal Cetak: ${formatIsoDateId(getTodayLocalIsoDate())}`,
      printedBy: currentUser.fullName,
      kpis: [
        { label: 'Total Rencana', value: `${rencanaCounts.total} pengiriman` },
        { label: 'Sedang Muat', value: `${rencanaCounts.sedangMuat} unit` },
        { label: 'Dalam Perjalanan', value: `${rencanaCounts.dalamPerjalanan} unit` },
      ],
      headers: [
        'No',
        'Material',
        'Nama Angkutan',
        'Sopir / Kapten',
        'Nama Suplier',
        'Volume Estimasi',
        'Status',
        'Estimasi Sampai',
        'Keterangan',
      ],
      rows: filteredRencana.map((item, idx) => ({
        cells: [
          String(idx + 1),
          getLogistikMaterialLabel(item.material),
          item.namaAngkutan,
          item.namaSopir,
          item.namaSupplier,
          `${formatLogistikNumber(item.volumeEstimasi)} ${item.satuan}`,
          getRencanaStatusLabel(item.status),
          formatEstimasiSampai(item.estimasiSampai),
          item.keterangan || '-',
        ],
        aligns: ['center', 'left', 'left', 'left', 'left', 'right', 'center', 'center', 'left'],
      })),
    });
  };

  const handlePrintPemasukan = () => {
    printLogistikReport({
      companyProfile,
      title: 'Laporan Pemasukan Material Hari Ini',
      subtitle: `Tanggal: ${formatIsoDateId(selectedDate)} (${pemasukanForDate.length} transaksi)`,
      printedBy: currentUser.fullName,
      kpis: LOGISTIK_MATERIAL_OPTIONS.map((opt) => ({
        label: `Total ${opt.label}`,
        value: `${formatLogistikNumber(dailyTotals[opt.value] || 0)} ${opt.unit}`,
      })),
      headers: [
        'No',
        'Material',
        'Suplier',
        'Nomor SPB',
        'Nama Kendaraan',
        'Sopir / Kapten',
        'Volume',
        'Satuan',
        'Keterangan',
      ],
      rows: pemasukanForDate.map((item, idx) => {
        const hasTanks =
          item.material === 'SEMEN' &&
          Array.isArray(item.tankBreakdownKg) &&
          item.tankBreakdownKg.length === 6;
        const subNote = hasTanks
          ? `Rincian 6 Tangki (kg): ${item
              .tankBreakdownKg!.map((v, tIdx) => `T${tIdx + 1}: ${formatLogistikNumber(v)} kg`)
              .join('  |  ')}  •  Total: ${formatLogistikNumber(
              item.tankBreakdownKg!.reduce((a, b) => a + (Number(b) || 0), 0)
            )} kg`
          : undefined;
        return {
          cells: [
            String(idx + 1),
            getLogistikMaterialLabel(item.material),
            item.namaSupplier,
            item.nomorSpb || '-',
            item.namaKendaraan,
            item.namaSopir,
            formatLogistikNumber(item.volume),
            item.satuan,
            item.keterangan || '-',
          ],
          aligns: ['center', 'left', 'left', 'left', 'left', 'left', 'right', 'center', 'left'],
          subNote,
        };
      }),
    });
  };

  const rUnit = getLogistikMaterialUnit(rMaterial);
  const pUnit = getLogistikMaterialUnit(pMaterial);

  return (
    <div className="min-h-screen h-screen w-screen bg-[#070b13] text-slate-100 flex flex-col overflow-hidden">
      {/* TOP HEADER BAR */}
      <header className="bg-[#0b1222] border-b border-slate-800/90 px-5 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0 shadow-lg">
        <div className="flex items-center gap-3.5 min-w-0">
          {companyProfile.logoDataUrl ? (
            <div className="w-11 h-11 rounded-lg bg-white p-1 border border-slate-600/80 flex items-center justify-center shrink-0 shadow-md overflow-hidden">
              <img
                src={companyProfile.logoDataUrl}
                alt="Logo Perusahaan"
                className="max-w-full max-h-full object-contain"
              />
            </div>
          ) : (
            <div className="w-11 h-11 rounded-lg bg-orange-500/15 border border-orange-400/50 flex items-center justify-center shrink-0">
              <Package className="w-5 h-5 text-orange-300" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-sm md:text-base font-black tracking-wide text-white uppercase leading-none truncate">
                {companyProfile.companyName || 'PT FARIKA RIAU PERKASA'}
              </h1>
              <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded bg-orange-500/20 text-orange-200 border border-orange-400/50 uppercase shrink-0">
                FRP ADMIN TICKETING • LOGISTIK MATERIAL &amp; BBM
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1 truncate">
              {companyProfile.siteName || 'Site Batching Plant'} • User: <strong className="text-slate-200">{currentUser.fullName}</strong> (@{currentUser.username})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-[11px] font-mono text-slate-300">
            <Clock className="w-3.5 h-3.5 text-orange-400" />
            <span>
              {now.toLocaleDateString('id-ID', {
                weekday: 'short',
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              })}{' '}
              •{' '}
              {now.toLocaleTimeString('id-ID', {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })}
            </span>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="h-9 px-3.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 text-rose-200 text-xs font-black uppercase inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </header>

      {/* NAVIGATION TABS */}
      <nav className="bg-[#09101d] border-b border-slate-800 px-5 py-2 flex items-center gap-2 shrink-0 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('rencana')}
          className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 transition-all cursor-pointer shrink-0 ${
            activeTab === 'rencana'
              ? 'bg-orange-500/20 border border-orange-400/70 text-orange-100 shadow-[0_0_16px_rgba(249,115,22,0.18)]'
              : 'bg-slate-900/70 border border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
          }`}
        >
          <CalendarClock className="w-4 h-4" />
          <span>Rencana Pemasukan Material</span>
          <span className="px-1.5 py-0.5 rounded-full bg-slate-950 text-[10px] font-mono text-orange-300 border border-slate-700">
            {rencanaCounts.total}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('proses_bongkar')}
          className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 transition-all cursor-pointer shrink-0 ${
            activeTab === 'proses_bongkar'
              ? 'bg-cyan-500/20 border border-cyan-400/70 text-cyan-100 shadow-[0_0_16px_rgba(34,211,238,0.18)]'
              : 'bg-slate-900/70 border border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
          }`}
        >
          <Ship className="w-4 h-4" />
          <span>Proses Bongkar</span>
          <span className="px-1.5 py-0.5 rounded-full bg-slate-950 text-[10px] font-mono text-cyan-300 border border-slate-700">
            {activeBongkarCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('pemasukan_hari_ini')}
          className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 transition-all cursor-pointer shrink-0 ${
            activeTab === 'pemasukan_hari_ini'
              ? 'bg-emerald-500/20 border border-emerald-400/70 text-emerald-100 shadow-[0_0_16px_rgba(16,185,129,0.18)]'
              : 'bg-slate-900/70 border border-slate-800 text-slate-400 hover:text-white hover:border-slate-700'
          }`}
        >
          <ClipboardList className="w-4 h-4" />
          <span>Pemasukan Hari Ini</span>
          <span className="px-1.5 py-0.5 rounded-full bg-slate-950 text-[10px] font-mono text-emerald-300 border border-slate-700">
            {pemasukanForDate.length}
          </span>
        </button>
      </nav>

      {/* TOAST */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md px-4 py-3 rounded-xl border shadow-2xl flex items-center gap-2.5 text-xs font-bold bg-[#0b1222] border-slate-700">
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <X className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span className={toast.type === 'success' ? 'text-emerald-200' : 'text-rose-200'}>
            {toast.text}
          </span>
        </div>
      )}

      {/* MAIN CONTENT */}
      <main className="flex-1 overflow-y-auto p-4 md:p-5">
        <div className="max-w-7xl mx-auto space-y-5">
          {activeTab === 'rencana' ? (
            <>
              {/* SUMMARY KPI CARDS */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl bg-[#0b1222] border border-slate-800 px-4 py-3.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Total Rencana Aktif
                  </div>
                  <div className="mt-1.5 font-mono text-2xl font-black text-white">
                    {rencanaCounts.total} <span className="text-xs font-bold text-slate-400">pengiriman</span>
                  </div>
                </div>
                <div className="rounded-xl bg-[#0b1222] border border-amber-500/30 px-4 py-3.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    Sedang Muat
                  </div>
                  <div className="mt-1.5 font-mono text-2xl font-black text-amber-200">
                    {rencanaCounts.sedangMuat} <span className="text-xs font-bold text-slate-400">unit</span>
                  </div>
                </div>
                <div className="rounded-xl bg-[#0b1222] border border-cyan-500/30 px-4 py-3.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                    Dalam Perjalanan
                  </div>
                  <div className="mt-1.5 font-mono text-2xl font-black text-cyan-200">
                    {rencanaCounts.dalamPerjalanan} <span className="text-xs font-bold text-slate-400">unit</span>
                  </div>
                </div>
              </div>

              {/* FORM RENCANA PEMASUKAN MATERIAL */}
              <section className="rounded-xl bg-[#0b1222] border border-slate-800 overflow-hidden">
                <div className="px-5 py-3.5 bg-slate-900/80 border-b border-slate-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Truck className="w-4 h-4 text-orange-400" />
                    <h2 className="text-xs md:text-sm font-black uppercase tracking-wider text-white">
                      {editingRencanaId ? 'Edit Rencana Pemasukan Material' : 'Input Rencana Pemasukan Material'}
                    </h2>
                  </div>
                  {editingRencanaId && (
                    <button
                      type="button"
                      onClick={resetRencanaForm}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold cursor-pointer"
                    >
                      Batal Edit
                    </button>
                  )}
                </div>

                <form onSubmit={handleSubmitRencana} className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300">
                      Nama Material <span className="text-rose-400">*</span>
                    </label>
                    <select
                      value={rMaterial}
                      onChange={(e) => setRMaterial(e.target.value as LogistikMaterialType)}
                      className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 focus:border-orange-400 px-3 text-xs font-bold text-white outline-none cursor-pointer"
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
                      Nama Angkutan <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={rNamaAngkutan}
                      onChange={(e) => setRNamaAngkutan(e.target.value)}
                      placeholder="Contoh: DT BM 1234 XX / Tongkang"
                      className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 focus:border-orange-400 px-3 text-xs text-white placeholder:text-slate-600 outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300">
                      Nama Sopir / Kapten <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={rNamaSopir}
                      onChange={(e) => setRNamaSopir(e.target.value)}
                      placeholder="Nama sopir atau kapten"
                      className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 focus:border-orange-400 px-3 text-xs text-white placeholder:text-slate-600 outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300">
                      Nama Suplier <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={rNamaSupplier}
                      onChange={(e) => setRNamaSupplier(e.target.value)}
                      placeholder="Nama perusahaan / suplier"
                      className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 focus:border-orange-400 px-3 text-xs text-white placeholder:text-slate-600 outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300">
                      Volume Estimasi ({rUnit}) <span className="text-rose-400">*</span>
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={rVolumeEstimasi}
                        onChange={(e) => setRVolumeEstimasi(e.target.value)}
                        placeholder={`Contoh: ${rMaterial === 'SEMEN' ? '30000' : rMaterial === 'OBAT_BETON' ? '1000' : '24'}`}
                        className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 focus:border-orange-400 pl-3 pr-14 text-xs font-mono text-white placeholder:text-slate-600 outline-none"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-mono font-bold text-orange-300">
                        {rUnit}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300">
                      Status <span className="text-rose-400">*</span>
                    </label>
                    <select
                      value={rStatus}
                      onChange={(e) => setRStatus(e.target.value as RencanaMaterialStatus)}
                      className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 focus:border-orange-400 px-3 text-xs font-bold text-white outline-none cursor-pointer"
                    >
                      {RENCANA_STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300">
                      Estimasi Sampai Lokasi
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value={rEstimasiSampai}
                        onChange={(e) => setREstimasiSampai(e.target.value)}
                        placeholder="dd/mm/yyyy"
                        className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 focus:border-orange-400 pl-3 pr-10 text-xs font-mono text-white placeholder:text-slate-600 outline-none"
                      />
                      <input
                        ref={estimasiDatePickerRef}
                        type="date"
                        tabIndex={-1}
                        aria-hidden="true"
                        onChange={(e) => {
                          const iso = e.target.value;
                          if (!iso) return;
                          const [y, m, d] = iso.split('-');
                          if (y && m && d) {
                            setREstimasiSampai(`${d}/${m}/${y}`);
                          }
                          e.target.value = '';
                        }}
                        className="sr-only"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const el = estimasiDatePickerRef.current;
                          if (!el) return;
                          if (typeof el.showPicker === 'function') {
                            try {
                              el.showPicker();
                              return;
                            } catch {
                              // fallback click
                            }
                          }
                          el.click();
                        }}
                        title="Pilih tanggal (dd/mm/yyyy)"
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-orange-300 cursor-pointer"
                      >
                        <Calendar className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300">
                      Keterangan
                    </label>
                    <input
                      type="text"
                      value={rKeterangan}
                      onChange={(e) => setRKeterangan(e.target.value)}
                      placeholder="Catatan tambahan (opsional)"
                      className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 focus:border-orange-400 px-3 text-xs text-white placeholder:text-slate-600 outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2 lg:col-span-4 flex justify-end pt-1">
                    <button
                      type="submit"
                      className="h-10 px-5 rounded-lg bg-orange-600 hover:bg-orange-500 border border-orange-400/60 text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{editingRencanaId ? 'Simpan Perubahan' : 'Simpan Rencana'}</span>
                    </button>
                  </div>
                </form>
              </section>

              {/* TABEL DAFTAR RENCANA PEMASUKAN MATERIAL */}
              <section className="rounded-xl bg-[#0b1222] border border-slate-800 overflow-hidden">
                <div className="px-5 py-3.5 bg-slate-900/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs md:text-sm font-black uppercase tracking-wider text-white">
                    Daftar Rencana Pemasukan Material
                  </h3>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['ALL', 'SEDANG_MUAT', 'DALAM_PERJALANAN'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setRStatusFilter(st)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer border transition-colors ${
                          rStatusFilter === st
                            ? 'bg-orange-500/20 border-orange-400/60 text-orange-100'
                            : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-white'
                        }`}
                      >
                        {st === 'ALL' ? 'Semua' : getRencanaStatusLabel(st)}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={handlePrintRencana}
                      className="ml-1 px-3 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Cetak / Print</span>
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#0f1a30] text-[10.5px] font-black uppercase tracking-wider text-slate-300 border-b border-slate-700/90">
                        <th className="px-3 py-2.5 text-center w-10">No</th>
                        <th className="px-3 py-2.5 text-left">Nama Material</th>
                        <th className="px-3 py-2.5 text-left">Nama Angkutan</th>
                        <th className="px-3 py-2.5 text-left">Sopir / Kapten</th>
                        <th className="px-3 py-2.5 text-left">Nama Suplier</th>
                        <th className="px-3 py-2.5 text-right">Volume Estimasi</th>
                        <th className="px-3 py-2.5 text-center">Status</th>
                        <th className="px-3 py-2.5 text-left">Estimasi Sampai</th>
                        <th className="px-3 py-2.5 text-left">Keterangan</th>
                        <th className="px-3 py-2.5 text-center w-64">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {filteredRencana.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="px-4 py-12 text-center text-slate-400">
                            Belum ada rencana pemasukan material. Silakan isi form di atas untuk menambahkan.
                          </td>
                        </tr>
                      ) : (
                        filteredRencana.map((item, idx) => (
                          <tr key={item.id} className="hover:bg-slate-900/50 transition-colors">
                            <td className="px-3 py-3 text-center font-mono text-slate-400">{idx + 1}</td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              <span
                                className={`inline-flex px-2.5 py-0.5 rounded-full text-[10.5px] font-black uppercase border ${getMaterialBadgeStyle(
                                  item.material
                                )}`}
                              >
                                {getLogistikMaterialLabel(item.material)}
                              </span>
                            </td>
                            <td className="px-3 py-3 font-bold text-white whitespace-nowrap">{item.namaAngkutan}</td>
                            <td className="px-3 py-3 text-slate-200 whitespace-nowrap">{item.namaSopir}</td>
                            <td className="px-3 py-3 text-slate-200 whitespace-nowrap">{item.namaSupplier}</td>
                            <td className="px-3 py-3 text-right font-mono font-bold text-white whitespace-nowrap">
                              {formatLogistikNumber(item.volumeEstimasi)}{' '}
                              <span className="text-slate-400 text-[11px]">{item.satuan}</span>
                            </td>
                            <td className="px-3 py-3 text-center whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleToggleRencanaStatus(item)}
                                title="Klik untuk mengganti status"
                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-black uppercase border cursor-pointer ${
                                  item.status === 'DALAM_PERJALANAN'
                                    ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-200 hover:bg-cyan-500/25'
                                    : 'bg-amber-500/15 border-amber-400/50 text-amber-200 hover:bg-amber-500/25'
                                }`}
                              >
                                {getRencanaStatusLabel(item.status)}
                              </button>
                            </td>
                            <td className="px-3 py-3 font-mono text-[11px] text-slate-300 whitespace-nowrap">
                              {formatEstimasiSampai(item.estimasiSampai)}
                            </td>
                            <td className="px-3 py-3 text-slate-300 max-w-[200px] truncate">
                              {item.keterangan || '-'}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleStartBongkarFromRencana(item)}
                                  title="Mulai Proses Bongkar"
                                  className="px-2 py-1 rounded bg-cyan-950/70 hover:bg-cyan-800/70 border border-cyan-500/50 text-cyan-200 text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Ship className="w-3.5 h-3.5" />
                                  Bongkar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleCatatMasukFromRencana(item)}
                                  title="Catat sebagai Pemasukan Hari Ini"
                                  className="px-2 py-1 rounded bg-emerald-950/70 hover:bg-emerald-800/70 border border-emerald-500/50 text-emerald-200 text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <ArrowRightCircle className="w-3.5 h-3.5" />
                                  Masuk
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleEditRencana(item)}
                                  title="Edit"
                                  className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => requestDeleteRencana(item)}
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
          ) : activeTab === 'proses_bongkar' ? (
            <ProsesBongkarPanel
              currentUser={currentUser}
              companyProfile={companyProfile}
              shipments={bongkarShipments}
              selectedShipmentId={selectedBongkarId}
              sentBongkarIds={sentBongkarIds}
              onSelectShipment={setSelectedBongkarId}
              onShipmentsChange={handleShipmentsChange}
              onSendToPemasukan={handleSendBongkarToPemasukan}
              onNotify={showToast}
            />
          ) : (
            <>
              {/* DAILY TOTAL KPI CARDS */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {LOGISTIK_MATERIAL_OPTIONS.map((opt) => (
                  <div key={opt.value} className="rounded-xl bg-[#0b1222] border border-slate-800 px-4 py-3.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Total {opt.label}
                    </div>
                    <div className="mt-1.5 font-mono text-2xl font-black text-white">
                      {formatLogistikNumber(dailyTotals[opt.value] || 0)}{' '}
                      <span className="text-xs font-bold text-cyan-300">{opt.unit}</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* FORM PEMASUKAN HARI INI */}
              <section className="rounded-xl bg-[#0b1222] border border-slate-800 overflow-hidden">
                <div className="px-5 py-3.5 bg-slate-900/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ClipboardList className="w-4 h-4 text-emerald-400" />
                    <h2 className="text-xs md:text-sm font-black uppercase tracking-wider text-white">
                      {editingPemasukanId
                        ? 'Edit Data Pemasukan Hari Ini'
                        : pSourceBongkarId
                        ? 'Konfirmasi Material Masuk (dari Proses Bongkar)'
                        : pSourceRencanaId
                        ? 'Konfirmasi Material Masuk (dari Rencana)'
                        : 'Input Pemasukan Hari Ini'}
                    </h2>
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="text-[11px] font-bold text-slate-400">Tanggal:</label>
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      className="h-8 rounded-lg bg-slate-950 border border-slate-700 focus:border-emerald-400 px-2.5 text-xs font-mono text-white outline-none"
                    />
                    {(editingPemasukanId || pSourceRencanaId || pSourceBongkarId) && (
                      <button
                        type="button"
                        onClick={resetPemasukanForm}
                        className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold cursor-pointer"
                      >
                        Batal
                      </button>
                    )}
                  </div>
                </div>

                <form
                  onSubmit={handleSubmitPemasukan}
                  className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5"
                >
                  <div className="space-y-1">
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300">
                      Nama Material <span className="text-rose-400">*</span>
                    </label>
                    <select
                      value={pMaterial}
                      onChange={(e) => {
                        const nextMat = e.target.value as LogistikMaterialType;
                        setPMaterial(nextMat);
                        if (nextMat !== 'SEMEN') {
                          setPUseTankBreakdown(false);
                        }
                      }}
                      className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 focus:border-emerald-400 px-3 text-xs font-bold text-white outline-none cursor-pointer"
                    >
                      {LOGISTIK_MATERIAL_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300">
                      Suplier <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={pNamaSupplier}
                      onChange={(e) => setPNamaSupplier(e.target.value)}
                      placeholder="Nama perusahaan / suplier"
                      className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 focus:border-emerald-400 px-3 text-xs text-white placeholder:text-slate-600 outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300">
                      Nomor SPB
                    </label>
                    <input
                      type="text"
                      value={pNomorSpb}
                      onChange={(e) => setPNomorSpb(e.target.value)}
                      placeholder="Nomor Surat Pengiriman Barang"
                      className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 focus:border-emerald-400 px-3 text-xs font-mono text-white placeholder:text-slate-600 outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300">
                      Nama Kendaraan <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={pNamaKendaraan}
                      onChange={(e) => setPNamaKendaraan(e.target.value)}
                      placeholder="Contoh: DT BM 1234 XX / Tongkang"
                      className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 focus:border-emerald-400 px-3 text-xs text-white placeholder:text-slate-600 outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300">
                      Sopir / Kapten <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={pNamaSopir}
                      onChange={(e) => setPNamaSopir(e.target.value)}
                      placeholder="Nama sopir atau kapten"
                      className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 focus:border-emerald-400 px-3 text-xs text-white placeholder:text-slate-600 outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300">
                      Volume {pMaterial === 'SEMEN' && pUseTankBreakdown ? '(Otomatis dari 6 Tangki)' : ''}{' '}
                      <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      readOnly={pMaterial === 'SEMEN' && pUseTankBreakdown}
                      value={pVolume}
                      onChange={(e) => setPVolume(e.target.value)}
                      placeholder={`Contoh: ${pMaterial === 'SEMEN' ? '200000' : pMaterial === 'OBAT_BETON' ? '1000' : '24'}`}
                      className={`w-full h-10 rounded-lg border px-3 text-xs font-mono text-white placeholder:text-slate-600 outline-none ${
                        pMaterial === 'SEMEN' && pUseTankBreakdown
                          ? 'bg-slate-900 border-cyan-500/50 text-cyan-200 font-bold'
                          : 'bg-slate-950 border-slate-700 focus:border-emerald-400'
                      }`}
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300">
                      Satuan (Otomatis)
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={pUnit}
                      className="w-full h-10 rounded-lg bg-slate-900 border border-slate-700 px-3 text-xs font-mono font-bold text-cyan-300 outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300">
                      Keterangan
                    </label>
                    <input
                      type="text"
                      value={pKeterangan}
                      onChange={(e) => setPKeterangan(e.target.value)}
                      placeholder="Catatan tambahan (opsional)"
                      className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 focus:border-emerald-400 px-3 text-xs text-white placeholder:text-slate-600 outline-none"
                    />
                  </div>

                  {/* PANEL KHUSUS SEMEN: RINCIAN 6 TANGKI TONGKANG / KAPAL (SATUAN KG) */}
                  {pMaterial === 'SEMEN' && (
                    <div className="sm:col-span-2 lg:col-span-4 rounded-xl bg-cyan-950/25 border border-cyan-500/35 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={pUseTankBreakdown}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setPUseTankBreakdown(checked);
                              if (checked && pTankTotalKg > 0) {
                                setPVolume(String(Math.round(pTankTotalKg)));
                              }
                            }}
                            className="w-4 h-4 accent-cyan-400 cursor-pointer"
                          />
                          <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-cyan-200">
                            <Layers className="w-4 h-4 text-cyan-400" />
                            Rincian 6 Tangki Tongkang / Kapal (kg)
                          </span>
                          <span className="text-[11px] text-slate-400 font-medium">
                            Khusus pengiriman semen kapal (misal BP Baung OKI / Palembang)
                          </span>
                        </label>

                        {pUseTankBreakdown && (
                          <button
                            type="button"
                            onClick={() => {
                              setPTankKg(['', '', '', '', '', '']);
                              setPVolume('');
                            }}
                            className="px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-300 cursor-pointer"
                          >
                            Reset Tangki
                          </button>
                        )}
                      </div>

                      {pUseTankBreakdown && (
                        <>
                          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                            {pTankKg.map((val, idx) => (
                              <div key={idx} className="space-y-1">
                                <label className="block text-[10.5px] font-black uppercase tracking-wider text-cyan-200">
                                  Tangki {idx + 1} (kg)
                                </label>
                                <div className="relative">
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    value={val}
                                    onChange={(e) => handleTankKgChange(idx, e.target.value)}
                                    placeholder="0"
                                    className="w-full h-9 rounded-lg bg-slate-950 border border-cyan-500/40 focus:border-cyan-300 pl-2.5 pr-9 text-xs font-mono font-bold text-white placeholder:text-slate-600 outline-none"
                                  />
                                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono font-bold text-cyan-400">
                                    kg
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-cyan-500/20 text-xs font-mono">
                            <span className="text-slate-300">
                              Total 6 Tangki:{' '}
                              <strong className="text-cyan-300">
                                {formatLogistikNumber(pTankTotalKg)} kg
                              </strong>
                            </span>
                            <span className="text-emerald-300 font-bold">
                              Otomatis masuk ke Volume (kg)
                            </span>
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  <div className="sm:col-span-2 lg:col-span-4 flex justify-end pt-1">
                    <button
                      type="submit"
                      className="h-10 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-500 border border-emerald-400/60 text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{editingPemasukanId ? 'Simpan Perubahan' : 'Simpan Pemasukan'}</span>
                    </button>
                  </div>
                </form>
              </section>

              {/* TABEL PEMASUKAN HARI INI */}
              <section className="rounded-xl bg-[#0b1222] border border-slate-800 overflow-hidden">
                <div className="px-5 py-3.5 bg-slate-900/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs md:text-sm font-black uppercase tracking-wider text-white">
                    Daftar Pemasukan Material ({formatIsoDateId(selectedDate)})
                  </h3>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-slate-400">
                      {pemasukanForDate.length} transaksi
                    </span>
                    <button
                      type="button"
                      onClick={handlePrintPemasukan}
                      className="px-3 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Cetak / Print</span>
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#0f1a30] text-[10.5px] font-black uppercase tracking-wider text-slate-300 border-b border-slate-700/90">
                        <th className="px-3 py-2.5 text-center w-10">No</th>
                        <th className="px-3 py-2.5 text-left">Nama Material</th>
                        <th className="px-3 py-2.5 text-left">Suplier</th>
                        <th className="px-3 py-2.5 text-left">Nomor SPB</th>
                        <th className="px-3 py-2.5 text-left">Nama Kendaraan</th>
                        <th className="px-3 py-2.5 text-left">Sopir / Kapten</th>
                        <th className="px-3 py-2.5 text-right">Volume</th>
                        <th className="px-3 py-2.5 text-center">Satuan</th>
                        <th className="px-3 py-2.5 text-left">Keterangan</th>
                        <th className="px-3 py-2.5 text-center w-24">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {pemasukanForDate.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="px-4 py-12 text-center text-slate-400">
                            Belum ada catatan pemasukan material pada tanggal {selectedDate}.
                          </td>
                        </tr>
                      ) : (
                        pemasukanForDate.map((item, idx) => {
                          const hasTanks =
                            item.material === 'SEMEN' &&
                            Array.isArray(item.tankBreakdownKg) &&
                            item.tankBreakdownKg.length === 6;
                          const isExpanded = Boolean(expandedTankRowIds[item.id]);
                          const totalTankKg = hasTanks
                            ? item.tankBreakdownKg!.reduce((a, b) => a + (Number(b) || 0), 0)
                            : 0;
                          return (
                            <React.Fragment key={item.id}>
                              <tr className="hover:bg-slate-900/50 transition-colors">
                                <td className="px-3 py-3 text-center font-mono text-slate-400">{idx + 1}</td>
                                <td className="px-3 py-3 whitespace-nowrap">
                                  <div className="flex flex-col items-start gap-1">
                                    <span
                                      className={`inline-flex px-2.5 py-0.5 rounded-full text-[10.5px] font-black uppercase border ${getMaterialBadgeStyle(
                                        item.material
                                      )}`}
                                    >
                                      {getLogistikMaterialLabel(item.material)}
                                    </span>
                                    {hasTanks && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedTankRowIds((prev) => ({
                                            ...prev,
                                            [item.id]: !prev[item.id],
                                          }))
                                        }
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-950/70 hover:bg-cyan-900/70 border border-cyan-500/40 text-[10px] font-mono font-bold text-cyan-200 cursor-pointer"
                                      >
                                        <Layers className="w-3 h-3" />
                                        <span>6 Tangki ({formatLogistikNumber(totalTankKg)} kg)</span>
                                        {isExpanded ? (
                                          <ChevronUp className="w-3 h-3" />
                                        ) : (
                                          <ChevronDown className="w-3 h-3" />
                                        )}
                                      </button>
                                    )}
                                  </div>
                                </td>
                                <td className="px-3 py-3 font-semibold text-white whitespace-nowrap">
                                  {item.namaSupplier}
                                </td>
                                <td className="px-3 py-3 font-mono font-bold text-amber-200 whitespace-nowrap">
                                  {item.nomorSpb || '-'}
                                </td>
                                <td className="px-3 py-3 font-bold text-slate-100 whitespace-nowrap">
                                  {item.namaKendaraan}
                                </td>
                                <td className="px-3 py-3 text-slate-200 whitespace-nowrap">{item.namaSopir}</td>
                                <td className="px-3 py-3 text-right font-mono font-bold text-white whitespace-nowrap">
                                  {formatLogistikNumber(item.volume)}
                                </td>
                                <td className="px-3 py-3 text-center font-mono font-bold text-cyan-300 whitespace-nowrap">
                                  {item.satuan}
                                </td>
                                <td className="px-3 py-3 text-slate-300 max-w-[240px] truncate">
                                  {item.keterangan || '-'}
                                </td>
                                <td className="px-3 py-3 whitespace-nowrap">
                                  <div className="flex items-center justify-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleEditPemasukan(item)}
                                      title="Edit"
                                      className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 cursor-pointer"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => requestDeletePemasukan(item)}
                                      title="Hapus"
                                      className="p-1.5 rounded bg-rose-950/70 hover:bg-rose-800/80 border border-rose-500/50 text-rose-200 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                              {hasTanks && isExpanded && (
                                <tr className="bg-cyan-950/15">
                                  <td colSpan={10} className="px-4 py-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                      <span className="text-[11px] font-black uppercase tracking-wider text-cyan-300">
                                        Rincian Muatan Semen 6 Tangki Tongkang / Kapal — {item.namaKendaraan}
                                        {item.nomorSpb ? ` (SPB: ${item.nomorSpb})` : ''}
                                      </span>
                                      <span className="font-mono text-[11px] font-bold text-emerald-300">
                                        Total 6 Tangki: {formatLogistikNumber(totalTankKg)} kg
                                      </span>
                                    </div>
                                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                                      {item.tankBreakdownKg!.map((tVal, tIdx) => (
                                        <div
                                          key={tIdx}
                                          className="rounded-lg bg-slate-950/90 border border-cyan-500/30 px-3 py-2 flex items-center justify-between font-mono text-[11.5px]"
                                        >
                                          <span className="text-slate-400">Tangki {tIdx + 1}</span>
                                          <span className="font-bold text-white">
                                            {formatLogistikNumber(tVal)}{' '}
                                            <span className="text-cyan-400 text-[10px]">kg</span>
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </div>
      </main>

      <LogistikDeleteConfirmModal
        target={pendingDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
};
