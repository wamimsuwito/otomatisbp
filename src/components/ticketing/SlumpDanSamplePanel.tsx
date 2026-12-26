import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Cloud,
  Copy,
  FlaskConical,
  Image as ImageIcon,
  Layers,
  MapPin,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Smartphone,
  Thermometer,
  Trash2,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import {
  QC_SPECIMEN_TYPE_LABELS,
  QcPhotoAttachment,
  QcSlumpEvaluation,
  QcSlumpSampleReport,
  aggregateQcSamplesForLocation,
} from '../../lib/qcStore';
import {
  BukaJalurRow,
  JadwalGroup,
  JadwalHariIniRow,
  RealisasiSheetHeaderConfig,
  formatDateIdLong,
  formatDateIdShort,
  formatNumberId,
  getTodayOperationalDate,
  normalizeHmiMutuBeton,
  shiftIsoDate,
} from '../../lib/ticketingStore';
import { HmiActiveRunningBatch } from '../../lib/hmiLanSync';
import { QcSyncStatus } from '../../lib/qcAndroidSyncService';
import { QcAndroidSyncModal } from './QcAndroidSyncModal';
import {
  QcCastingLocationOption,
  SlumpSampleMobileFormModal,
} from './SlumpSampleMobileFormModal';

interface SlumpDanSamplePanelProps {
  selectedDate: string;
  onSelectDate: (isoDate: string) => void;
  groups: JadwalGroup[];
  jadwalRows: JadwalHariIniRow[];
  bukaJalurRows: BukaJalurRow[];
  realisasiByBukaJalurId: Record<string, number>;
  activeHmiBatches: HmiActiveRunningBatch[];
  headerConfig: RealisasiSheetHeaderConfig;
  currentUserFullName: string;
  reports: QcSlumpSampleReport[];
  qcSyncStatus: QcSyncStatus;
  isSyncingAndroid: boolean;
  onQcSyncStatusChange: (next: QcSyncStatus) => void;
  onManualSyncAndroid: () => void;
  onAddReport: (report: QcSlumpSampleReport) => void;
  onDeleteReport: (reportId: string) => void;
  onImportReports: (imported: QcSlumpSampleReport[]) => void;
  onNotify: (type: 'success' | 'warning' | 'error', text: string) => void;
}

interface LightboxPhotoItem {
  photo: QcPhotoAttachment;
  category: 'SAMPLE' | 'SLUMP';
  report: QcSlumpSampleReport;
}

type LocationFilterMode = 'ALL' | 'BERJALAN' | 'SELESAI' | 'SUDAH_LAPOR' | 'BELUM_SAMPLE';

const parseFlexibleDecimal = (raw: string | undefined): number => {
  if (!raw) return 0;
  const n = parseFloat(String(raw).trim().replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const formatTimeHHmmFromIso = (iso: string | null): string => {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '-';
  }
};

const SLUMP_STATUS_STYLE: Record<
  QcSlumpEvaluation,
  { label: string; className: string }
> = {
  MASUK_SPEK: {
    label: 'MASUK SPEK',
    className: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50',
  },
  BATAS_TOLERANSI: {
    label: 'TOLERANSI',
    className: 'bg-amber-500/20 text-amber-200 border-amber-400/50',
  },
  TIDAK_SESUAI: {
    label: 'DI LUAR SPEK',
    className: 'bg-rose-500/20 text-rose-200 border-rose-400/50',
  },
};

export const SlumpDanSamplePanel: React.FC<SlumpDanSamplePanelProps> = ({
  selectedDate,
  onSelectDate,
  groups,
  jadwalRows,
  bukaJalurRows,
  realisasiByBukaJalurId,
  activeHmiBatches,
  headerConfig,
  currentUserFullName,
  reports,
  qcSyncStatus,
  isSyncingAndroid,
  onQcSyncStatusChange,
  onManualSyncAndroid,
  onAddReport,
  onDeleteReport,
  onImportReports,
  onNotify,
}) => {
  const todayDate = getTodayOperationalDate();
  const [filterMode, setFilterMode] = useState<LocationFilterMode>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [expandedLocationKeys, setExpandedLocationKeys] = useState<Record<string, boolean>>({});
  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [formInitialLocationKey, setFormInitialLocationKey] = useState<string | null>(null);
  const [confirmDeleteReportId, setConfirmDeleteReportId] = useState<string | null>(null);
  const [lightboxState, setLightboxState] = useState<{
    items: LightboxPhotoItem[];
    index: number;
  } | null>(null);
  const [isAndroidInfoOpen, setIsAndroidInfoOpen] = useState<boolean>(false);

  const groupNameById = useMemo(() => {
    const map: Record<string, string> = {};
    groups.forEach((g) => {
      map[g.id] = g.name;
    });
    return map;
  }, [groups]);

  const jadwalById = useMemo(() => {
    const map: Record<string, JadwalHariIniRow> = {};
    jadwalRows.forEach((j) => {
      map[j.id] = j;
    });
    return map;
  }, [jadwalRows]);

  const reportsForDate = useMemo(
    () =>
      reports
        .filter((r) => r.operationalDate === selectedDate)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [reports, selectedDate]
  );

  const knownQcMemberNames = useMemo(() => {
    const seen = new Map<string, string>();
    for (const r of reports) {
      const trimmed = r.namaAnggotaQc.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) seen.set(key, trimmed);
    }
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
  }, [reports]);

  // Bangun daftar lokasi produksi yang SEDANG BERJALAN atau SUDAH SELESAI COR di tanggal terpilih
  const productionLocations = useMemo<QcCastingLocationOption[]>(() => {
    const activeJalurIds = new Set(
      activeHmiBatches.map((b) => b.jalurId).filter(Boolean)
    );
    const byKey = new Map<string, QcCastingLocationOption>();

    // 1. Ambil seluruh baris Buka Jalur yang OPEN (berjalan) atau CLOSED (selesai) di tanggal ini
    const relevantBukaJalur = bukaJalurRows.filter((b) => {
      if (b.status !== 'OPEN' && b.status !== 'CLOSED') return false;
      if (b.operationalDate === selectedDate) return true;
      // Jika melihat hari ini dan masih ada jalur OPEN lintas tengah malam, tampilkan juga
      if (selectedDate === todayDate && b.status === 'OPEN') return true;
      return false;
    });

    for (const b of relevantBukaJalur) {
      const linkedJadwal = b.sourceJadwalId ? jadwalById[b.sourceJadwalId] : undefined;
      // Kunci konsisten dengan ConsolidatedSheetRow di Jadwal & Realisasi agar auto-sync 100% cocok
      const locationKey = linkedJadwal ? linkedJadwal.id : `BJ-${b.id}`;
      const realVol =
        typeof realisasiByBukaJalurId[b.id] === 'number'
          ? realisasiByBukaJalurId[b.id]
          : Number(b.terkirimVolume) || 0;
      const reqVol = parseFlexibleDecimal(b.estimasiVolume);
      const proyekName =
        (linkedJadwal && groupNameById[linkedJadwal.groupId]) || b.namaJalur || 'Jadwal 1';

      byKey.set(locationKey, {
        locationKey,
        bukaJalurId: b.id,
        proyek: proyekName,
        kontraktor: b.namaKontraktor || linkedJadwal?.pelanggan || '-',
        lokasiCor: b.lokasiProyek || linkedJadwal?.lokasi || '-',
        mutuBeton: normalizeHmiMutuBeton(b.mutuBeton || linkedJadwal?.mutuBeton),
        slumpTarget: b.slump || linkedJadwal?.slump || '-',
        volumeRequest: reqVol,
        volumeRealisasi: Math.round(realVol * 100) / 100,
        statusCor: b.status === 'CLOSED' ? 'SELESAI' : 'BERJALAN',
        isLiveMixing: b.status === 'OPEN' && activeJalurIds.has(b.id),
        batchingPlant: b.batchTujuan ? b.batchTujuan.replace(/^BP(\d+)/i, 'BP $1') : '-',
        mediaCor: linkedJadwal?.mediaCor,
        openedAt: b.openedAt,
        closedAt: b.closedAt,
      });
    }

    // 2. Sertakan juga Jadwal Hari Ini yang sudah memiliki realisasi > 0 atau arsip tutup jalur pada tanggal ini
    const jadwalOnDate = jadwalRows.filter((j) => (j.scheduleDate || todayDate) === selectedDate);
    for (const j of jadwalOnDate) {
      if (byKey.has(j.id)) continue;
      const realVol =
        j.bukaJalurId && typeof realisasiByBukaJalurId[j.bukaJalurId] === 'number'
          ? realisasiByBukaJalurId[j.bukaJalurId]
          : Number(j.realisasiVolume) || 0;
      if (realVol > 0 || j.archivedSessionId) {
        byKey.set(j.id, {
          locationKey: j.id,
          bukaJalurId: j.bukaJalurId,
          proyek: groupNameById[j.groupId] || 'Jadwal 1',
          kontraktor: j.pelanggan || '-',
          lokasiCor: j.lokasi || '-',
          mutuBeton: normalizeHmiMutuBeton(j.mutuBeton),
          slumpTarget: j.slump || '-',
          volumeRequest: parseFlexibleDecimal(j.volume),
          volumeRealisasi: Math.round(realVol * 100) / 100,
          statusCor: j.archivedSessionId ? 'SELESAI' : 'BERJALAN',
          isLiveMixing: false,
          batchingPlant: '-',
          mediaCor: j.mediaCor,
          openedAt: j.sentAt,
          closedAt: j.archivedAt || null,
        });
      }
    }

    // 3. Pastikan jika ada laporan QC tersimpan untuk lokasi pada tanggal ini (misal arsip / import Android), tetap muncul
    for (const rep of reportsForDate) {
      if (byKey.has(rep.locationKey)) continue;
      byKey.set(rep.locationKey, {
        locationKey: rep.locationKey,
        bukaJalurId: rep.bukaJalurId || null,
        proyek: rep.proyek || '-',
        kontraktor: rep.kontraktor || '-',
        lokasiCor: rep.lokasiCor || '-',
        mutuBeton: rep.mutuBeton || '-',
        slumpTarget: rep.slumpTarget || '-',
        volumeRequest: 0,
        volumeRealisasi: 0,
        statusCor: 'SELESAI',
        isLiveMixing: false,
        batchingPlant: rep.batchingPlant || '-',
        openedAt: null,
        closedAt: null,
      });
    }

    // Urutkan: SEDANG COR di atas, lalu SELESAI COR, kemudian berdasarkan nama lokasi
    return Array.from(byKey.values()).sort((a, b) => {
      if (a.statusCor !== b.statusCor) return a.statusCor === 'BERJALAN' ? -1 : 1;
      if (a.isLiveMixing !== b.isLiveMixing) return a.isLiveMixing ? -1 : 1;
      return a.lokasiCor.localeCompare(b.lokasiCor);
    });
  }, [
    bukaJalurRows,
    jadwalRows,
    jadwalById,
    groupNameById,
    realisasiByBukaJalurId,
    activeHmiBatches,
    selectedDate,
    todayDate,
    reportsForDate,
  ]);

  // Gabungkan tiap lokasi dengan laporan anggota QC-nya
  const enrichedLocations = useMemo(() => {
    return productionLocations.map((loc) => {
      const locReports = reportsForDate.filter((r) => r.locationKey === loc.locationKey);
      const agg = aggregateQcSamplesForLocation(reportsForDate, selectedDate, loc.locationKey);

      const slumpValues = locReports
        .map((r) => parseFloat(String(r.slumpAktualCm || '').replace(',', '.')))
        .filter((n) => Number.isFinite(n) && n > 0);
      const minSlump = slumpValues.length > 0 ? Math.min(...slumpValues) : null;
      const maxSlump = slumpValues.length > 0 ? Math.max(...slumpValues) : null;
      const avgSlump =
        slumpValues.length > 0
          ? Math.round((slumpValues.reduce((a, b) => a + b, 0) / slumpValues.length) * 10) / 10
          : null;

      let worstSlumpStatus: QcSlumpEvaluation | null = null;
      if (locReports.some((r) => r.statusSlump === 'TIDAK_SESUAI')) {
        worstSlumpStatus = 'TIDAK_SESUAI';
      } else if (locReports.some((r) => r.statusSlump === 'BATAS_TOLERANSI')) {
        worstSlumpStatus = 'BATAS_TOLERANSI';
      } else if (locReports.length > 0) {
        worstSlumpStatus = 'MASUK_SPEK';
      }

      const samplePhotos: LightboxPhotoItem[] = [];
      const slumpPhotos: LightboxPhotoItem[] = [];
      for (const rep of locReports) {
        for (const p of rep.fotoSample) {
          samplePhotos.push({ photo: p, category: 'SAMPLE', report: rep });
        }
        for (const p of rep.fotoSlump) {
          slumpPhotos.push({ photo: p, category: 'SLUMP', report: rep });
        }
      }

      return {
        ...loc,
        reports: locReports,
        totalSamplePcs: agg.totalPcs,
        pembuatNames: agg.pembuatNames,
        pembuatBreakdown: agg.pembuatBreakdown,
        minSlump,
        maxSlump,
        avgSlump,
        worstSlumpStatus,
        samplePhotos,
        slumpPhotos,
      };
    });
  }, [productionLocations, reportsForDate, selectedDate]);

  const filteredLocations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedLocations.filter((loc) => {
      if (filterMode === 'BERJALAN' && loc.statusCor !== 'BERJALAN') return false;
      if (filterMode === 'SELESAI' && loc.statusCor !== 'SELESAI') return false;
      if (filterMode === 'SUDAH_LAPOR' && loc.reports.length === 0) return false;
      if (filterMode === 'BELUM_SAMPLE' && loc.totalSamplePcs > 0) return false;
      if (!q) return true;
      const hay = [
        loc.proyek,
        loc.kontraktor,
        loc.lokasiCor,
        loc.mutuBeton,
        loc.slumpTarget,
        loc.batchingPlant,
        ...loc.pembuatNames,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [enrichedLocations, filterMode, searchQuery]);

  // RANGKUMAN HARIAN GLOBAL (Untuk Header KPI & Bagian Bawah Rangkuman)
  const dailySummary = useMemo(() => {
    const totalLokasi = enrichedLocations.length;
    const lokasiBerjalan = enrichedLocations.filter((l) => l.statusCor === 'BERJALAN').length;
    const lokasiSelesai = enrichedLocations.filter((l) => l.statusCor === 'SELESAI').length;
    const lokasiSudahSample = enrichedLocations.filter((l) => l.totalSamplePcs > 0).length;
    const lokasiBelumSample = enrichedLocations.filter((l) => l.totalSamplePcs === 0);
    const totalRealisasiM3 =
      Math.round(enrichedLocations.reduce((sum, l) => sum + l.volumeRealisasi, 0) * 100) / 100;
    const totalSampleAllLocations = enrichedLocations.reduce((sum, l) => sum + l.totalSamplePcs, 0);
    const totalReports = reportsForDate.length;
    const totalFotoSample = reportsForDate.reduce((sum, r) => sum + r.fotoSample.length, 0);
    const totalFotoSlump = reportsForDate.reduce((sum, r) => sum + r.fotoSlump.length, 0);

    // Rekap per Nama Pembuat Sample di seluruh lokasi hari itu
    const makerMap = new Map<
      string,
      {
        nama: string;
        totalPcs: number;
        reportCount: number;
        fotoSampleCount: number;
        fotoSlumpCount: number;
        locationsMap: Map<string, { lokasiCor: string; mutuBeton: string; pcs: number }>;
      }
    >();

    for (const r of reportsForDate) {
      const display = r.namaAnggotaQc.trim() || 'Tanpa Nama';
      const key = display.toLowerCase();
      let entry = makerMap.get(key);
      if (!entry) {
        entry = {
          nama: display,
          totalPcs: 0,
          reportCount: 0,
          fotoSampleCount: 0,
          fotoSlumpCount: 0,
          locationsMap: new Map(),
        };
        makerMap.set(key, entry);
      }
      entry.totalPcs += Math.max(0, Number(r.jumlahSamplePcs) || 0);
      entry.reportCount += 1;
      entry.fotoSampleCount += r.fotoSample.length;
      entry.fotoSlumpCount += r.fotoSlump.length;

      const locInfo = entry.locationsMap.get(r.locationKey);
      if (locInfo) {
        locInfo.pcs += Math.max(0, Number(r.jumlahSamplePcs) || 0);
      } else {
        entry.locationsMap.set(r.locationKey, {
          lokasiCor: r.lokasiCor || '-',
          mutuBeton: r.mutuBeton || '-',
          pcs: Math.max(0, Number(r.jumlahSamplePcs) || 0),
        });
      }
    }

    const makerSummaries = Array.from(makerMap.values())
      .map((m) => ({
        nama: m.nama,
        totalPcs: m.totalPcs,
        reportCount: m.reportCount,
        fotoSampleCount: m.fotoSampleCount,
        fotoSlumpCount: m.fotoSlumpCount,
        locations: Array.from(m.locationsMap.values()),
      }))
      .sort((a, b) => b.totalPcs - a.totalPcs || a.nama.localeCompare(b.nama));

    return {
      totalLokasi,
      lokasiBerjalan,
      lokasiSelesai,
      lokasiSudahSample,
      lokasiBelumSample,
      totalRealisasiM3,
      totalSampleAllLocations,
      totalReports,
      totalFotoSample,
      totalFotoSlump,
      makerSummaries,
    };
  }, [enrichedLocations, reportsForDate]);

  const toggleExpandLocation = (locationKey: string) => {
    setExpandedLocationKeys((prev) => ({
      ...prev,
      [locationKey]: !prev[locationKey],
    }));
  };

  const openReportFormForLocation = (locationKey: string | null) => {
    setFormInitialLocationKey(locationKey);
    setIsFormOpen(true);
  };

  const handleCopySummaryText = async () => {
    const lines: string[] = [
      `LAPORAN HARIAN SLUMP & SAMPLE QC`,
      `${headerConfig.companyName || 'PT FARIKA RIAU PERKASA'} — ${headerConfig.siteName || 'Site Batching Plant'}`,
      `Tanggal: ${formatDateIdLong(selectedDate)}`,
      `----------------------------------------`,
      `RANGKUMAN PER LOKASI COR (${dailySummary.totalLokasi} Lokasi):`,
    ];

    if (enrichedLocations.length === 0) {
      lines.push(`(Belum ada produksi berjalan atau selesai hari ini)`);
    } else {
      enrichedLocations.forEach((loc, idx) => {
        const statusText = loc.statusCor === 'BERJALAN' ? 'Sedang Cor' : 'Selesai';
        const slumpText =
          loc.avgSlump !== null
            ? loc.minSlump === loc.maxSlump
              ? `${loc.avgSlump} cm`
              : `${loc.minSlump}–${loc.maxSlump} cm`
            : 'Belum ukur';
        const makerText =
          loc.pembuatBreakdown.length > 0
            ? loc.pembuatBreakdown.map((m) => `${m.nama} (${m.pcs} pcs)`).join(', ')
            : 'Belum ada pembuat sample';
        lines.push(
          `${idx + 1}. ${loc.lokasiCor} (${loc.kontraktor}) [${loc.mutuBeton} • ${statusText} • ${formatNumberId(loc.volumeRealisasi)} m³]`
        );
        lines.push(`   Slump: ${slumpText} | Sample: ${loc.totalSamplePcs} pcs | Pembuat: ${makerText}`);
      });
    }

    lines.push(`----------------------------------------`);
    lines.push(`TOTAL SAMPLE HARI INI: ${dailySummary.totalSampleAllLocations} pcs`);
    lines.push(`TOTAL LOKASI PRODUKSI: ${dailySummary.totalLokasi} lokasi (${dailySummary.lokasiSudahSample} tersampling)`);
    lines.push(`TOTAL REALISASI COR: ${formatNumberId(dailySummary.totalRealisasiM3)} m³`);
    lines.push(`PEMBUAT SAMPLE HARI INI:`);
    if (dailySummary.makerSummaries.length === 0) {
      lines.push(`- Belum ada laporan anggota QC`);
    } else {
      dailySummary.makerSummaries.forEach((m, idx) => {
        lines.push(
          `${idx + 1}. ${m.nama} — ${m.totalPcs} pcs (${m.locations
            .map((l) => `${l.lokasiCor}: ${l.pcs}`)
            .join(', ')})`
        );
      });
    }

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      onNotify('success', 'Rangkuman harian Slump & Sample berhasil disalin ke clipboard (siap tempel ke WA/Telegram).');
    } catch {
      onNotify('warning', 'Browser membatasi akses clipboard otomatis. Gunakan tombol Cetak Laporan.');
    }
  };

  const handleExportAndroidPayloadJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      operationalDate: selectedDate,
      locations: productionLocations,
      reports: reportsForDate,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `qc-slump-sample-${selectedDate}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('success', `Payload JSON Slump & Sample (${selectedDate}) berhasil diunduh.`);
  };

  const handleImportAndroidJsonFile = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      const text = await files[0].text();
      const parsed = JSON.parse(text);
      const list: unknown[] = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.reports)
        ? parsed.reports
        : parsed && typeof parsed === 'object' && parsed.locationKey
        ? [parsed]
        : [];
      const valid: QcSlumpSampleReport[] = [];
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const r = item as Partial<QcSlumpSampleReport>;
        if (!r.locationKey || !r.namaAnggotaQc) continue;
        const fotoSample = Array.isArray(r.fotoSample) ? r.fotoSample : [];
        const fotoSlump = Array.isArray(r.fotoSlump) ? r.fotoSlump : [];
        if (fotoSample.length < 1 || fotoSlump.length < 1) continue;
        valid.push({
          id: r.id || `QC-AND-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5)}`,
          operationalDate: r.operationalDate || selectedDate,
          locationKey: r.locationKey,
          bukaJalurId: r.bukaJalurId || null,
          proyek: r.proyek || '-',
          kontraktor: r.kontraktor || '-',
          lokasiCor: r.lokasiCor || '-',
          mutuBeton: r.mutuBeton || '-',
          slumpTarget: r.slumpTarget || '-',
          batchingPlant: r.batchingPlant || '-',
          namaAnggotaQc: r.namaAnggotaQc,
          waktuPengambilan: r.waktuPengambilan || '08:00',
          noTmAtauSuratJalan: r.noTmAtauSuratJalan || '',
          slumpAktualCm: String(r.slumpAktualCm || ''),
          statusSlump: r.statusSlump || 'MASUK_SPEK',
          suhuBetonC: String(r.suhuBetonC || ''),
          jenisBendaUji: r.jenisBendaUji || 'SILINDER_15x30',
          jumlahSamplePcs: Math.max(1, Number(r.jumlahSamplePcs) || 1),
          kodeSample: r.kodeSample || '',
          rencanaUmurUji: r.rencanaUmurUji || '7, 14, 28 Hari',
          catatanLapangan: r.catatanLapangan || '',
          fotoSample,
          fotoSlump,
          source: 'ANDROID_QC',
          androidDeviceId: r.androidDeviceId,
          createdAt: r.createdAt || new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
      if (valid.length === 0) {
        onNotify(
          'warning',
          'Tidak ada laporan valid di file JSON. Pastikan tiap laporan memiliki locationKey, namaAnggotaQc, min. 1 fotoSample & 1 fotoSlump.'
        );
        return;
      }
      onImportReports(valid);
      setIsAndroidInfoOpen(false);
    } catch {
      onNotify('error', 'File JSON tidak valid atau rusak.');
    }
  };

  const handlePrintDailyReport = () => {
    const locationRowsHtml =
      enrichedLocations.length === 0
        ? `<tr><td colspan="9" style="text-align:center;color:#64748b;padding:14px;">Belum ada produksi berjalan atau selesai pada tanggal ini.</td></tr>`
        : enrichedLocations
            .map((loc, idx) => {
              const slumpDisplay =
                loc.avgSlump !== null
                  ? loc.minSlump === loc.maxSlump
                    ? `${loc.avgSlump} cm`
                    : `${loc.minSlump}–${loc.maxSlump} cm (Avg ${loc.avgSlump})`
                  : '-';
              const makersDisplay =
                loc.pembuatBreakdown.length > 0
                  ? loc.pembuatBreakdown
                      .map((m) => `${escapeHtml(m.nama)} (${m.pcs} pcs)`)
                      .join(', ')
                  : '-';
              return `
                <tr>
                  <td style="text-align:center;">${idx + 1}</td>
                  <td><strong>${escapeHtml(loc.lokasiCor)}</strong><br/><span style="font-size:8.5pt;color:#475569;">${escapeHtml(loc.kontraktor)} • ${escapeHtml(loc.proyek)}</span></td>
                  <td style="text-align:center;"><strong>${escapeHtml(loc.mutuBeton || '-')}</strong><br/><span style="font-size:8.5pt;">${escapeHtml(loc.slumpTarget || '-')}</span></td>
                  <td style="text-align:center;">${loc.statusCor === 'BERJALAN' ? 'BERJALAN' : 'SELESAI'}</td>
                  <td style="text-align:right;">${formatNumberId(loc.volumeRealisasi)} m³</td>
                  <td style="text-align:center;">${escapeHtml(slumpDisplay)}</td>
                  <td style="text-align:center;font-weight:800;">${loc.totalSamplePcs} pcs</td>
                  <td>${makersDisplay}</td>
                  <td style="text-align:center;">${loc.samplePhotos.length} Sample / ${loc.slumpPhotos.length} Slump</td>
                </tr>
              `;
            })
            .join('');

    const makerRowsHtml =
      dailySummary.makerSummaries.length === 0
        ? `<tr><td colspan="5" style="text-align:center;color:#64748b;padding:10px;">Belum ada laporan pembuat sample hari ini.</td></tr>`
        : dailySummary.makerSummaries
            .map(
              (m, idx) => `
              <tr>
                <td style="text-align:center;">${idx + 1}</td>
                <td><strong>${escapeHtml(m.nama)}</strong></td>
                <td style="text-align:center;font-weight:800;">${m.totalPcs} pcs</td>
                <td>${m.locations
                  .map((l) => `${escapeHtml(l.lokasiCor)} (${l.mutuBeton}: ${l.pcs} pcs)`)
                  .join('; ')}</td>
                <td style="text-align:center;">${m.fotoSampleCount} Sample / ${m.fotoSlumpCount} Slump</td>
              </tr>
            `
            )
            .join('');

    const html = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>Laporan Harian Slump & Sample QC - ${escapeHtml(selectedDate)}</title>
<style>
  @page { size: A4 landscape; margin: 10mm; }
  body { font-family: Calibri, 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; padding: 10px; font-size: 9.5pt; }
  .hdr { display: flex; justify-content: space-between; border-bottom: 2.5px solid #000; padding-bottom: 6px; margin-bottom: 10px; }
  .comp { font-size: 13pt; font-weight: 800; text-transform: uppercase; }
  .title { text-align: center; font-size: 12.5pt; font-weight: 800; text-transform: uppercase; margin: 4px 0 2px; }
  .sub { text-align: center; font-size: 9.5pt; color: #334155; margin-bottom: 10px; }
  .sec { background: #e2e8f0; border: 1px solid #000; padding: 4px 8px; font-weight: 800; font-size: 9.5pt; text-transform: uppercase; margin-top: 10px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #475569; padding: 4px 6px; vertical-align: top; }
  th { background: #f1f5f9; font-weight: 800; font-size: 8.5pt; text-transform: uppercase; }
  .kpi-row { display: flex; gap: 10px; margin-top: 8px; }
  .kpi { flex: 1; border: 1px solid #475569; padding: 6px 8px; background: #f8fafc; }
  .kpi .lbl { font-size: 8pt; text-transform: uppercase; color: #475569; font-weight: 700; }
  .kpi .val { font-size: 12pt; font-weight: 800; margin-top: 2px; }
  .sign { margin-top: 18px; width: 100%; }
  .sign td { width: 33.3%; text-align: center; border: 1px solid #94a3b8; padding: 6px; }
  .space { height: 48px; }
</style>
</head>
<body>
  <div class="hdr">
    <div>
      <div class="comp">${escapeHtml(headerConfig.companyName || 'PT FARIKA RIAU PERKASA')}</div>
      <div>${escapeHtml(headerConfig.siteName || 'Site Batching Plant')}</div>
    </div>
    <div style="text-align:right;">
      <div><strong>LAPORAN QC SLUMP &amp; SAMPLE</strong></div>
      <div>Tanggal: ${escapeHtml(formatDateIdLong(selectedDate))}</div>
    </div>
  </div>
  <div class="title">REKAPITULASI HARIAN SLUMP TEST &amp; PEMBUATAN SAMPLE BETON</div>
  <div class="sub">Daftar Lokasi Pengecoran Berjalan &amp; Selesai Beserta Bukti Pengujian Lapangan Tim QC</div>

  <div class="sec">I. DAFTAR LOKASI PENGECORAN, HASIL SLUMP &amp; SAMPLE HARI INI</div>
  <table>
    <thead>
      <tr>
        <th style="width:3%;">No</th>
        <th style="width:22%;">Lokasi Cor &amp; Kontraktor</th>
        <th style="width:10%;">Mutu / Target</th>
        <th style="width:8%;">Status</th>
        <th style="width:9%;">Realisasi</th>
        <th style="width:12%;">Slump Aktual</th>
        <th style="width:8%;">Sample</th>
        <th style="width:18%;">Pembuat Sample</th>
        <th style="width:10%;">Bukti Foto</th>
      </tr>
    </thead>
    <tbody>
      ${locationRowsHtml}
      <tr style="background:#f1f5f9;font-weight:800;">
        <td colspan="4" style="text-align:right;">TOTAL KESELURUHAN HARI INI (${dailySummary.totalLokasi} LOKASI)</td>
        <td style="text-align:right;">${formatNumberId(dailySummary.totalRealisasiM3)} m³</td>
        <td style="text-align:center;">${dailySummary.totalReports} Laporan QC</td>
        <td style="text-align:center;">${dailySummary.totalSampleAllLocations} pcs</td>
        <td>${dailySummary.makerSummaries.length} Pembuat Sample</td>
        <td style="text-align:center;">${dailySummary.totalFotoSample} S / ${dailySummary.totalFotoSlump} SL</td>
      </tr>
    </tbody>
  </table>

  <div class="sec">II. RANGKUMAN TOTAL SAMPLE &amp; NAMA PEMBUAT SAMPLE HARI INI</div>
  <table>
    <thead>
      <tr>
        <th style="width:4%;">No</th>
        <th style="width:20%;">Nama Pembuat Sample (Anggota QC)</th>
        <th style="width:12%;">Total Sample</th>
        <th style="width:48%;">Lokasi Pengecoran yang Ditangani</th>
        <th style="width:16%;">Bukti Foto Terlampir</th>
      </tr>
    </thead>
    <tbody>
      ${makerRowsHtml}
    </tbody>
  </table>

  <table class="sign">
    <tbody>
      <tr>
        <td><div><strong>Dibuat / Diperiksa Oleh</strong></div><div class="space"></div><div><strong>(${escapeHtml(currentUserFullName || 'Kepala QC')})</strong></div><div>Kepala QC</div></td>
        <td><div><strong>Diketahui Oleh</strong></div><div class="space"></div><div><strong>(..............................)</strong></div><div>Kepala Produksi / Kepala BP</div></td>
        <td><div><strong>Disetujui Oleh</strong></div><div class="space"></div><div><strong>(..............................)</strong></div><div>Site Manager / QA</div></td>
      </tr>
    </tbody>
  </table>
</body>
</html>`;

    const win = window.open('', '_blank', 'width=1080,height=800');
    if (!win) {
      window.print();
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    window.setTimeout(() => win.print(), 250);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto pr-0.5">
      {/* =====================================================================
          TOP ACTION & DATE BAR
      ===================================================================== */}
      <div className="bg-[#0b1222] border border-slate-800 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 flex-wrap">
          {/* Date Switcher */}
          <div className="inline-flex items-center bg-slate-950 border border-slate-700 rounded-md overflow-hidden">
            <button
              type="button"
              onClick={() => onSelectDate(shiftIsoDate(selectedDate, -1))}
              className="p-2 hover:bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
              title="Hari sebelumnya"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <div className="px-2.5 flex items-center gap-1.5 border-x border-slate-800">
              <Calendar className="w-3.5 h-3.5 text-teal-400" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => e.target.value && onSelectDate(e.target.value)}
                className="bg-transparent text-xs font-mono font-bold text-white outline-none cursor-pointer"
              />
            </div>
            <button
              type="button"
              onClick={() => onSelectDate(shiftIsoDate(selectedDate, 1))}
              className="p-2 hover:bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
              title="Hari berikutnya"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {selectedDate !== todayDate && (
            <button
              type="button"
              onClick={() => onSelectDate(todayDate)}
              className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-bold text-cyan-200 border border-slate-600 cursor-pointer"
            >
              Hari Ini
            </button>
          )}

          <button
            type="button"
            onClick={() => openReportFormForLocation(null)}
            className="px-3.5 py-2 rounded-md bg-teal-600 hover:bg-teal-500 text-white text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 border border-teal-400/60 cursor-pointer shadow-md shadow-teal-950/60 transition-colors"
          >
            <Smartphone className="w-4 h-4" />
            <span>Input Laporan Anggota QC</span>
          </button>

          <button
            type="button"
            onClick={() => setIsAndroidInfoOpen(true)}
            className={`px-3 py-2 rounded-md text-xs font-bold inline-flex items-center gap-1.5 border cursor-pointer transition-colors ${
              qcSyncStatus.cloudEnabled && qcSyncStatus.cloudConfigured
                ? 'bg-emerald-950/75 hover:bg-emerald-900/75 text-emerald-200 border-emerald-500/50'
                : qcSyncStatus.lanRunning
                ? 'bg-sky-950/75 hover:bg-sky-900/75 text-sky-200 border-sky-500/50'
                : 'bg-amber-950/60 hover:bg-amber-900/70 text-amber-200 border-amber-500/50'
            }`}
            title="Status & pengaturan sinkronisasi Hybrid Cloud Firestore + Server Wi-Fi LAN untuk Aplikasi Android FRP QC Lapangan"
          >
            {qcSyncStatus.cloudEnabled && qcSyncStatus.cloudConfigured ? (
              <Cloud className="w-3.5 h-3.5 text-emerald-400" />
            ) : qcSyncStatus.lanRunning ? (
              <Wifi className="w-3.5 h-3.5 text-sky-400" />
            ) : (
              <Smartphone className="w-3.5 h-3.5 text-amber-300" />
            )}
            <span>
              {qcSyncStatus.cloudEnabled && qcSyncStatus.cloudConfigured
                ? qcSyncStatus.lanRunning
                  ? `Cloud Aktif • LAN :${qcSyncStatus.lanPort}`
                  : 'Cloud Firestore Aktif'
                : qcSyncStatus.lanRunning
                ? `LAN Aktif :${qcSyncStatus.lanPort} (Setup Cloud)`
                : 'Setup Cloud & LAN Android'}
            </span>
          </button>

          <button
            type="button"
            disabled={isSyncingAndroid}
            onClick={onManualSyncAndroid}
            className="px-3 py-2 rounded-md bg-cyan-950/75 hover:bg-cyan-900/75 disabled:opacity-60 text-cyan-100 text-xs font-bold inline-flex items-center gap-1.5 border border-cyan-500/45 cursor-pointer transition-colors"
            title="Kirim ulang daftar lokasi cor hari ini & tarik laporan terbaru dari Android QC (Cloud Firestore + LAN)"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-cyan-300 ${isSyncingAndroid ? 'animate-spin' : ''}`}
            />
            <span>{isSyncingAndroid ? 'Menyinkronkan...' : 'Sinkron Cloud & LAN'}</span>
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => void handleCopySummaryText()}
            className="px-3 py-1.5 rounded-md bg-emerald-950/70 hover:bg-emerald-900/70 text-emerald-200 text-xs font-bold inline-flex items-center gap-1.5 border border-emerald-500/45 cursor-pointer transition-colors"
            title="Salin rangkuman harian siap kirim ke WhatsApp / Telegram"
          >
            <Copy className="w-3.5 h-3.5 text-emerald-400" />
            <span>Salin Rangkuman</span>
          </button>
          <button
            type="button"
            onClick={handlePrintDailyReport}
            className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 border border-slate-600 cursor-pointer transition-colors"
          >
            <Printer className="w-3.5 h-3.5 text-cyan-300" />
            <span>Cetak Laporan</span>
          </button>
        </div>
      </div>

      {/* =====================================================================
          KPI SUMMARY STRIP
      ===================================================================== */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 shrink-0">
        <div className="bg-[#0b1222] border border-slate-800 rounded-lg px-3 py-2.5">
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            Lokasi Produksi
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-lg font-mono font-black text-white">{dailySummary.totalLokasi}</span>
            <span className="text-[10.5px] font-mono text-emerald-300">
              {dailySummary.lokasiBerjalan} jalan
            </span>
            <span className="text-[10.5px] font-mono text-sky-300">
              {dailySummary.lokasiSelesai} selesai
            </span>
          </div>
        </div>

        <div className="bg-[#0b1222] border border-slate-800 rounded-lg px-3 py-2.5">
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            Realisasi Cor
          </div>
          <div className="mt-1 text-lg font-mono font-black text-cyan-300">
            {formatNumberId(dailySummary.totalRealisasiM3)} <span className="text-xs">m³</span>
          </div>
        </div>

        <div className="bg-[#0b1222] border border-teal-500/40 rounded-lg px-3 py-2.5">
          <div className="text-[10px] font-black uppercase tracking-wider text-teal-300">
            Total Sample Hari Ini
          </div>
          <div className="mt-1 text-lg font-mono font-black text-teal-200">
            {dailySummary.totalSampleAllLocations} <span className="text-xs">pcs</span>
          </div>
        </div>

        <div className="bg-[#0b1222] border border-slate-800 rounded-lg px-3 py-2.5">
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            Lokasi Tersampling
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-lg font-mono font-black text-emerald-300">
              {dailySummary.lokasiSudahSample}/{dailySummary.totalLokasi}
            </span>
            {dailySummary.lokasiBelumSample.length > 0 && (
              <span className="text-[10px] font-bold text-amber-300">
                ({dailySummary.lokasiBelumSample.length} belum)
              </span>
            )}
          </div>
        </div>

        <div className="bg-[#0b1222] border border-slate-800 rounded-lg px-3 py-2.5">
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            Anggota QC Melapor
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-lg font-mono font-black text-white">
              {dailySummary.makerSummaries.length}
            </span>
            <span className="text-[10.5px] text-slate-400">
              ({dailySummary.totalReports} kiriman)
            </span>
          </div>
        </div>

        <div className="bg-[#0b1222] border border-slate-800 rounded-lg px-3 py-2.5">
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            Bukti Foto QC
          </div>
          <div className="mt-1 flex items-center gap-2 text-xs font-mono font-bold">
            <span className="text-teal-300">{dailySummary.totalFotoSample} Sample</span>
            <span className="text-slate-600">•</span>
            <span className="text-cyan-300">{dailySummary.totalFotoSlump} Slump</span>
          </div>
        </div>
      </div>

      {/* =====================================================================
          BAGIAN UTAMA: TABEL LOKASI COR BERJALAN & SELESAI + LAPORAN ANGGOTA QC
      ===================================================================== */}
      <section className="bg-[#0b1222] border border-slate-800 rounded-xl overflow-hidden shrink-0">
        {/* Table Filter Toolbar */}
        <div className="px-4 py-2.5 bg-[#0f1a30] border-b border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 flex-wrap">
            <FlaskConical className="w-4 h-4 text-teal-400" />
            <h2 className="text-xs md:text-sm font-black uppercase tracking-wider text-white">
              Daftar Produksi Berjalan &amp; Selesai — {formatDateIdShort(selectedDate)}
            </h2>
            <span className="text-[11px] text-slate-400 hidden xl:inline">
              (Otomatis ditarik dari Ticketing &amp; terisi otomatis saat anggota QC mengirim laporan)
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex rounded-md bg-slate-950 border border-slate-700 p-0.5 text-[10.5px] font-bold">
              {(
                [
                  { id: 'ALL', label: `Semua (${dailySummary.totalLokasi})` },
                  { id: 'BERJALAN', label: `Sedang Cor (${dailySummary.lokasiBerjalan})` },
                  { id: 'SELESAI', label: `Selesai (${dailySummary.lokasiSelesai})` },
                  { id: 'SUDAH_LAPOR', label: `Ada Sample (${dailySummary.lokasiSudahSample})` },
                  { id: 'BELUM_SAMPLE', label: `Belum Sample (${dailySummary.lokasiBelumSample.length})` },
                ] as Array<{ id: LocationFilterMode; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterMode(tab.id)}
                  className={`px-2 py-1 rounded cursor-pointer transition-colors ${
                    filterMode === tab.id
                      ? 'bg-teal-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari lokasi, kontraktor, mutu, pembuat..."
                className="w-56 bg-slate-950 border border-slate-700 focus:border-teal-400 rounded-md pl-8 pr-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 outline-none"
              />
            </div>
          </div>
        </div>

        {/* Table Content */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[1060px]">
            <thead>
              <tr className="bg-slate-950/90 border-b border-slate-800 text-[10px] font-black uppercase tracking-wider text-slate-400">
                <th className="px-3 py-2.5 w-10 text-center">No</th>
                <th className="px-3 py-2.5 w-28">Status Cor</th>
                <th className="px-3 py-2.5">Lokasi Pengecoran &amp; Kontraktor</th>
                <th className="px-3 py-2.5 w-28">Mutu / Slump</th>
                <th className="px-3 py-2.5 w-28 text-right">Realisasi / Req</th>
                <th className="px-3 py-2.5 w-36">Hasil Slump Aktual</th>
                <th className="px-3 py-2.5 w-24 text-center">Sample (pcs)</th>
                <th className="px-3 py-2.5 w-48">Pembuat Sample (QC)</th>
                <th className="px-3 py-2.5 w-40">Bukti Foto</th>
                <th className="px-3 py-2.5 w-40 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 text-xs">
              {filteredLocations.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-6 py-12 text-center text-slate-400">
                    <FlaskConical className="w-10 h-10 text-teal-500/40 mx-auto mb-2" />
                    <div className="text-sm font-bold text-slate-200">
                      {productionLocations.length === 0
                        ? `Belum ada lokasi pengecoran berjalan atau selesai pada ${formatDateIdShort(selectedDate)}`
                        : 'Tidak ada lokasi yang cocok dengan filter pencarian'}
                    </div>
                    <p className="text-xs text-slate-500 mt-1 max-w-lg mx-auto">
                      Daftar ini otomatis menampilkan lokasi yang sudah <strong>Buka Jalur (Sedang Cor)</strong> maupun{' '}
                      <strong>Selesai Cor</strong> dari halaman Ticketing, sehingga anggota QC di aplikasi Android langsung dapat memilih lokasinya.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredLocations.map((loc, idx) => {
                  const isExpanded = Boolean(expandedLocationKeys[loc.locationKey]);
                  const hasReports = loc.reports.length > 0;
                  const allLocationPhotos = [...loc.samplePhotos, ...loc.slumpPhotos];

                  return (
                    <React.Fragment key={loc.locationKey}>
                      <tr
                        className={`transition-colors ${
                          isExpanded
                            ? 'bg-teal-950/20'
                            : hasReports
                            ? 'hover:bg-slate-900/70'
                            : 'bg-amber-950/5 hover:bg-slate-900/60'
                        }`}
                      >
                        <td className="px-3 py-3 text-center font-mono text-slate-400 font-bold">
                          {idx + 1}
                        </td>

                        {/* STATUS COR */}
                        <td className="px-3 py-3">
                          {loc.statusCor === 'BERJALAN' ? (
                            <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-[10px] font-black uppercase bg-emerald-500/20 text-emerald-200 border border-emerald-400/50">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                              {loc.isLiveMixing ? 'MIXING' : 'SEDANG COR'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-black uppercase bg-sky-500/20 text-sky-200 border border-sky-400/50">
                              <CheckCircle2 className="w-3 h-3" />
                              SELESAI COR
                            </span>
                          )}
                          <div className="text-[10px] font-mono text-slate-500 mt-1">
                            {loc.batchingPlant}
                            {loc.openedAt ? ` • ${formatTimeHHmmFromIso(loc.openedAt)}` : ''}
                          </div>
                        </td>

                        {/* LOKASI & KONTRAKTOR */}
                        <td className="px-3 py-3">
                          <div className="font-bold text-white leading-snug">{loc.lokasiCor}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                            <span className="text-cyan-300 font-semibold">{loc.kontraktor}</span>
                            <span className="text-slate-600">•</span>
                            <span className="text-slate-400">{loc.proyek}</span>
                            {loc.mediaCor && (
                              <span className="px-1.5 py-0.2 rounded bg-slate-800 border border-slate-700 text-[9.5px] font-mono text-slate-300">
                                {loc.mediaCor === 'CP' ? 'CP (Pump)' : 'Manual'}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* MUTU / TARGET SLUMP */}
                        <td className="px-3 py-3 font-mono">
                          <div className="font-black text-amber-200">{loc.mutuBeton || '-'}</div>
                          <div className="text-[10.5px] text-slate-400">
                            Slump {loc.slumpTarget || '-'}
                          </div>
                        </td>

                        {/* REALISASI / REQUEST */}
                        <td className="px-3 py-3 text-right font-mono">
                          <div className="font-black text-cyan-200">
                            {formatNumberId(loc.volumeRealisasi)} m³
                          </div>
                          <div className="text-[10.5px] text-slate-500">
                            Req {formatNumberId(loc.volumeRequest)} m³
                          </div>
                        </td>

                        {/* HASIL SLUMP AKTUAL */}
                        <td className="px-3 py-3">
                          {loc.avgSlump !== null && loc.worstSlumpStatus ? (
                            <div className="space-y-1">
                              <div className="font-mono font-black text-white">
                                {loc.minSlump === loc.maxSlump
                                  ? `${loc.avgSlump} cm`
                                  : `${loc.minSlump}–${loc.maxSlump} cm`}
                              </div>
                              <span
                                className={`inline-block px-1.5 py-0.5 rounded text-[9.5px] font-black uppercase border ${
                                  SLUMP_STATUS_STYLE[loc.worstSlumpStatus].className
                                }`}
                              >
                                {SLUMP_STATUS_STYLE[loc.worstSlumpStatus].label}
                              </span>
                            </div>
                          ) : (
                            <span className="text-[11px] italic text-slate-500">
                              Menunggu laporan QC
                            </span>
                          )}
                        </td>

                        {/* JUMLAH SAMPLE */}
                        <td className="px-3 py-3 text-center">
                          {loc.totalSamplePcs > 0 ? (
                            <div>
                              <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-md bg-teal-500/20 border border-teal-400/50 font-mono text-sm font-black text-teal-200">
                                {loc.totalSamplePcs} pcs
                              </span>
                              <div className="text-[10px] text-slate-400 mt-0.5">
                                {loc.reports.length} laporan
                              </div>
                            </div>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded bg-amber-950/60 border border-amber-500/40 text-[10px] font-bold text-amber-300">
                              0 pcs
                            </span>
                          )}
                        </td>

                        {/* PEMBUAT SAMPLE */}
                        <td className="px-3 py-3">
                          {loc.pembuatBreakdown.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {loc.pembuatBreakdown.map((maker) => (
                                <span
                                  key={maker.nama}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-900 border border-teal-500/40 text-[10.5px] text-slate-100 font-semibold"
                                >
                                  <span>{maker.nama}</span>
                                  <span className="font-mono font-black text-teal-300">
                                    ({maker.pcs})
                                  </span>
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-[11px] italic text-slate-500">
                              Belum ada pembuat
                            </span>
                          )}
                        </td>

                        {/* BUKTI FOTO */}
                        <td className="px-3 py-3">
                          {allLocationPhotos.length > 0 ? (
                            <div className="space-y-1">
                              <div className="flex items-center gap-1">
                                {allLocationPhotos.slice(0, 3).map((item, photoIdx) => (
                                  <button
                                    key={item.photo.id}
                                    type="button"
                                    onClick={() =>
                                      setLightboxState({
                                        items: allLocationPhotos,
                                        index: photoIdx,
                                      })
                                    }
                                    className="relative w-9 h-9 rounded overflow-hidden border border-slate-600 hover:border-teal-400 cursor-pointer shrink-0 bg-slate-900"
                                    title={`Klik untuk perbesar (${item.category === 'SAMPLE' ? 'Foto Sample' : 'Foto Slump'})`}
                                  >
                                    <img
                                      src={item.photo.dataUrl}
                                      alt={item.category}
                                      className="w-full h-full object-cover"
                                    />
                                    <span
                                      className={`absolute bottom-0 inset-x-0 text-[7.5px] font-black text-center text-white ${
                                        item.category === 'SAMPLE'
                                          ? 'bg-teal-700/85'
                                          : 'bg-cyan-700/85'
                                      }`}
                                    >
                                      {item.category === 'SAMPLE' ? 'SMP' : 'SLP'}
                                    </span>
                                  </button>
                                ))}
                                {allLocationPhotos.length > 3 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setLightboxState({ items: allLocationPhotos, index: 3 })
                                    }
                                    className="w-9 h-9 rounded bg-slate-900 border border-slate-700 hover:border-teal-400 text-[10px] font-mono font-black text-teal-200 cursor-pointer"
                                  >
                                    +{allLocationPhotos.length - 3}
                                  </button>
                                )}
                              </div>
                              <div className="text-[10px] font-mono text-slate-400">
                                {loc.samplePhotos.length} Sample • {loc.slumpPhotos.length} Slump
                              </div>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                              <Camera className="w-3.5 h-3.5 text-slate-600" />
                              <span>Belum ada foto</span>
                            </span>
                          )}
                        </td>

                        {/* AKSI */}
                        <td className="px-3 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openReportFormForLocation(loc.locationKey)}
                              className="px-2.5 py-1.5 rounded-md bg-teal-600/90 hover:bg-teal-500 text-white text-[11px] font-black inline-flex items-center gap-1 border border-teal-400/50 cursor-pointer transition-colors"
                              title="Tambah laporan Slump & Sample dari anggota QC untuk lokasi ini"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Lapor QC</span>
                            </button>
                            {hasReports && (
                              <button
                                type="button"
                                onClick={() => toggleExpandLocation(loc.locationKey)}
                                className="px-2 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-slate-200 text-[11px] font-bold inline-flex items-center gap-1 border border-slate-700 cursor-pointer"
                                title="Lihat rincian kiriman tiap anggota QC"
                              >
                                {isExpanded ? (
                                  <ChevronUp className="w-3.5 h-3.5 text-teal-300" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5 text-teal-300" />
                                )}
                                <span>{loc.reports.length}</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>

                      {/* EXPANDABLE DETAIL: DAFTAR KIRIMAN PER ANGGOTA QC DI LOKASI INI */}
                      {isExpanded && hasReports && (
                        <tr className="bg-[#080f1d]">
                          <td colSpan={10} className="px-4 py-3 border-t border-teal-500/25">
                            <div className="flex items-center justify-between gap-2 mb-2.5">
                              <div className="text-[11px] font-black uppercase tracking-wider text-teal-300 flex items-center gap-1.5">
                                <Users className="w-3.5 h-3.5" />
                                <span>
                                  Rincian Laporan Anggota QC — {loc.lokasiCor} ({loc.reports.length} kiriman • Total {loc.totalSamplePcs} pcs)
                                </span>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                              {loc.reports.map((rep) => {
                                const repPhotos: LightboxPhotoItem[] = [
                                  ...rep.fotoSample.map((photo) => ({
                                    photo,
                                    category: 'SAMPLE' as const,
                                    report: rep,
                                  })),
                                  ...rep.fotoSlump.map((photo) => ({
                                    photo,
                                    category: 'SLUMP' as const,
                                    report: rep,
                                  })),
                                ];

                                return (
                                  <div
                                    key={rep.id}
                                    className="rounded-xl bg-slate-950/90 border border-slate-800 p-3 space-y-2.5"
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <div>
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <span className="text-xs font-black text-white">
                                            {rep.namaAnggotaQc}
                                          </span>
                                          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-black bg-teal-500/20 text-teal-200 border border-teal-400/40">
                                            {rep.jumlahSamplePcs} pcs
                                          </span>
                                          <span
                                            className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold border ${
                                              rep.source === 'ANDROID_QC'
                                                ? 'bg-sky-950/70 text-sky-300 border-sky-500/40'
                                                : 'bg-slate-900 text-slate-300 border-slate-700'
                                            }`}
                                          >
                                            {rep.source === 'ANDROID_QC' ? 'Android QC' : 'Input QC'}
                                          </span>
                                        </div>
                                        <div className="text-[10.5px] font-mono text-slate-400 mt-0.5 flex items-center gap-2 flex-wrap">
                                          <span className="inline-flex items-center gap-1">
                                            <Clock className="w-3 h-3 text-slate-500" />
                                            {rep.waktuPengambilan || '-'} WIB
                                          </span>
                                          {rep.noTmAtauSuratJalan && (
                                            <span>• TM/SJ: {rep.noTmAtauSuratJalan}</span>
                                          )}
                                          {rep.kodeSample && <span>• Kode: {rep.kodeSample}</span>}
                                        </div>
                                      </div>

                                      <div>
                                        {confirmDeleteReportId === rep.id ? (
                                          <div className="flex items-center gap-1">
                                            <button
                                              type="button"
                                              onClick={() => {
                                                onDeleteReport(rep.id);
                                                setConfirmDeleteReportId(null);
                                              }}
                                              className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-black cursor-pointer"
                                            >
                                              Ya, Hapus
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setConfirmDeleteReportId(null)}
                                              className="px-2 py-1 rounded bg-slate-800 text-slate-300 text-[10px] font-bold cursor-pointer"
                                            >
                                              Batal
                                            </button>
                                          </div>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => setConfirmDeleteReportId(rep.id)}
                                            className="p-1.5 rounded bg-slate-900 hover:bg-rose-950 border border-slate-700 hover:border-rose-500/60 text-slate-400 hover:text-rose-300 cursor-pointer"
                                            title="Hapus laporan ini"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                      </div>
                                    </div>

                                    {/* Metrics Row */}
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                                      <div className="rounded bg-slate-900/90 border border-slate-800 px-2 py-1.5">
                                        <div className="text-[9.5px] uppercase text-slate-500 font-bold">
                                          Slump Aktual
                                        </div>
                                        <div className="font-mono font-black text-cyan-200 flex items-center gap-1">
                                          <span>{rep.slumpAktualCm} cm</span>
                                        </div>
                                        <span
                                          className={`inline-block mt-0.5 px-1.5 py-0.2 rounded text-[8.5px] font-black border ${
                                            SLUMP_STATUS_STYLE[rep.statusSlump].className
                                          }`}
                                        >
                                          {SLUMP_STATUS_STYLE[rep.statusSlump].label}
                                        </span>
                                      </div>

                                      <div className="rounded bg-slate-900/90 border border-slate-800 px-2 py-1.5">
                                        <div className="text-[9.5px] uppercase text-slate-500 font-bold">
                                          Benda Uji
                                        </div>
                                        <div className="font-bold text-slate-100 text-[10.5px]">
                                          {QC_SPECIMEN_TYPE_LABELS[rep.jenisBendaUji]}
                                        </div>
                                        <div className="text-[10px] text-teal-300 font-mono">
                                          {rep.jumlahSamplePcs} pcs
                                        </div>
                                      </div>

                                      <div className="rounded bg-slate-900/90 border border-slate-800 px-2 py-1.5">
                                        <div className="text-[9.5px] uppercase text-slate-500 font-bold">
                                          Rencana Umur Uji
                                        </div>
                                        <div className="font-bold text-slate-200 text-[10.5px]">
                                          {rep.rencanaUmurUji || '-'}
                                        </div>
                                      </div>

                                      <div className="rounded bg-slate-900/90 border border-slate-800 px-2 py-1.5">
                                        <div className="text-[9.5px] uppercase text-slate-500 font-bold flex items-center gap-1">
                                          <Thermometer className="w-2.5 h-2.5 text-amber-400" />
                                          Suhu Beton
                                        </div>
                                        <div className="font-mono font-bold text-slate-100">
                                          {rep.suhuBetonC ? `${rep.suhuBetonC} °C` : '-'}
                                        </div>
                                      </div>
                                    </div>

                                    {rep.catatanLapangan && (
                                      <div className="text-[11px] text-slate-300 bg-slate-900/60 border border-slate-800 rounded px-2.5 py-1.5">
                                        <span className="text-slate-500 font-bold">Catatan: </span>
                                        {rep.catatanLapangan}
                                      </div>
                                    )}

                                    {/* Foto Sample & Foto Slump */}
                                    <div className="grid grid-cols-2 gap-2.5 pt-1">
                                      <div>
                                        <div className="text-[10px] font-black uppercase text-teal-300 mb-1 flex items-center gap-1">
                                          <ImageIcon className="w-3 h-3" />
                                          <span>Foto Pembuatan Sample ({rep.fotoSample.length})</span>
                                        </div>
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          {rep.fotoSample.map((ph, i) => (
                                            <button
                                              key={ph.id}
                                              type="button"
                                              onClick={() =>
                                                setLightboxState({ items: repPhotos, index: i })
                                              }
                                              className="w-14 h-14 rounded-lg overflow-hidden border border-teal-500/40 hover:border-teal-300 cursor-pointer bg-slate-900"
                                            >
                                              <img
                                                src={ph.dataUrl}
                                                alt={`Sample ${i + 1}`}
                                                className="w-full h-full object-cover"
                                              />
                                            </button>
                                          ))}
                                        </div>
                                      </div>

                                      <div>
                                        <div className="text-[10px] font-black uppercase text-cyan-300 mb-1 flex items-center gap-1">
                                          <ImageIcon className="w-3 h-3" />
                                          <span>Foto Slump Test ({rep.fotoSlump.length})</span>
                                        </div>
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          {rep.fotoSlump.map((ph, i) => (
                                            <button
                                              key={ph.id}
                                              type="button"
                                              onClick={() =>
                                                setLightboxState({
                                                  items: repPhotos,
                                                  index: rep.fotoSample.length + i,
                                                })
                                              }
                                              className="w-14 h-14 rounded-lg overflow-hidden border border-cyan-500/40 hover:border-cyan-300 cursor-pointer bg-slate-900"
                                            >
                                              <img
                                                src={ph.dataUrl}
                                                alt={`Slump ${i + 1}`}
                                                className="w-full h-full object-cover"
                                              />
                                            </button>
                                          ))}
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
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

      {/* =====================================================================
          BAGIAN BAWAH: RANGKUMAN HARIAN COR, JUMLAH SAMPLE & PEMBUAT SAMPLE
      ===================================================================== */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-3 shrink-0 pb-2">
        {/* KIRI (7 KOLOM): RANGKUMAN LOKASI COR HARI INI + SAMPLE & PEMBUATNYA */}
        <div className="lg:col-span-7 bg-[#0b1222] border border-teal-500/35 rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 bg-[#0f1a30] border-b border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-teal-400" />
              <h3 className="text-xs font-black uppercase tracking-wider text-teal-100">
                Rangkuman Lokasi Cor Hari Ini, Jumlah Sample &amp; Pembuatnya
              </h3>
            </div>
            <span className="text-[11px] font-mono font-bold text-slate-400">
              {formatDateIdShort(selectedDate)}
            </span>
          </div>

          <div className="p-3.5 space-y-2.5">
            {dailySummary.lokasiBelumSample.length > 0 && (
              <div className="rounded-lg bg-amber-950/40 border border-amber-500/45 px-3 py-2 text-[11px] text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <strong>{dailySummary.lokasiBelumSample.length} lokasi pengecoran</strong> hari ini belum memiliki laporan sample QC:{' '}
                  <span className="text-amber-100 font-semibold">
                    {dailySummary.lokasiBelumSample.map((l) => l.lokasiCor).join(', ')}
                  </span>
                </div>
              </div>
            )}

            {enrichedLocations.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                Belum ada rangkuman lokasi pengecoran pada tanggal ini.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-[10px] font-black uppercase tracking-wider text-slate-400">
                      <th className="py-2 pr-2 w-7 text-center">No</th>
                      <th className="py-2 pr-2">Lokasi Pengecoran</th>
                      <th className="py-2 pr-2 w-24">Mutu / Vol</th>
                      <th className="py-2 pr-2 w-24 text-center">Slump</th>
                      <th className="py-2 pr-2 w-20 text-center">Sample</th>
                      <th className="py-2">Nama Pembuat Sample</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {enrichedLocations.map((loc, idx) => (
                      <tr key={loc.locationKey} className="hover:bg-slate-900/50">
                        <td className="py-2 pr-2 text-center font-mono text-slate-500">{idx + 1}</td>
                        <td className="py-2 pr-2">
                          <div className="font-bold text-slate-100 leading-tight">{loc.lokasiCor}</div>
                          <div className="text-[10.5px] text-slate-400">
                            {loc.kontraktor} •{' '}
                            <span
                              className={
                                loc.statusCor === 'BERJALAN'
                                  ? 'text-emerald-300 font-bold'
                                  : 'text-sky-300 font-bold'
                              }
                            >
                              {loc.statusCor === 'BERJALAN' ? 'Berjalan' : 'Selesai'}
                            </span>
                          </div>
                        </td>
                        <td className="py-2 pr-2 font-mono text-[11px]">
                          <div className="font-bold text-amber-200">{loc.mutuBeton || '-'}</div>
                          <div className="text-cyan-300">{formatNumberId(loc.volumeRealisasi)} m³</div>
                        </td>
                        <td className="py-2 pr-2 text-center font-mono text-[11px] text-slate-200">
                          {loc.avgSlump !== null
                            ? loc.minSlump === loc.maxSlump
                              ? `${loc.avgSlump} cm`
                              : `${loc.minSlump}–${loc.maxSlump} cm`
                            : '-'}
                        </td>
                        <td className="py-2 pr-2 text-center font-mono font-black">
                          <span
                            className={
                              loc.totalSamplePcs > 0 ? 'text-teal-300' : 'text-amber-400'
                            }
                          >
                            {loc.totalSamplePcs} pcs
                          </span>
                        </td>
                        <td className="py-2 text-[11px] text-slate-200">
                          {loc.pembuatBreakdown.length > 0 ? (
                            loc.pembuatBreakdown
                              .map((m) => `${m.nama} (${m.pcs} pcs)`)
                              .join(', ')
                          ) : (
                            <span className="italic text-slate-500">Belum ada sample</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-teal-500/40 bg-teal-950/25 font-black text-xs">
                      <td colSpan={2} className="py-2.5 px-2 text-teal-200 uppercase">
                        Total Semua Lokasi ({dailySummary.totalLokasi} Lokasi)
                      </td>
                      <td className="py-2.5 pr-2 font-mono text-cyan-200">
                        {formatNumberId(dailySummary.totalRealisasiM3)} m³
                      </td>
                      <td className="py-2.5 pr-2 text-center font-mono text-slate-300">
                        {dailySummary.totalReports} lap
                      </td>
                      <td className="py-2.5 pr-2 text-center font-mono text-sm text-teal-200">
                        {dailySummary.totalSampleAllLocations} pcs
                      </td>
                      <td className="py-2.5 text-teal-100">
                        {dailySummary.makerSummaries.length > 0
                          ? dailySummary.makerSummaries.map((m) => m.nama).join(', ')
                          : '-'}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* KANAN (5 KOLOM): TOTAL SAMPLE SEMUA LOKASI & REKAP NAMA PEMBUAT SAMPLE HARI INI */}
        <div className="lg:col-span-5 bg-[#0b1222] border border-cyan-500/35 rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 bg-[#0f1a30] border-b border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-cyan-400" />
              <h3 className="text-xs font-black uppercase tracking-wider text-cyan-100">
                Total Sample &amp; Rekap Nama Pembuat Sample Hari Ini
              </h3>
            </div>
          </div>

          <div className="p-3.5 space-y-3 flex-1 flex flex-col">
            {/* GRAND TOTAL BOX */}
            <div className="rounded-xl bg-gradient-to-r from-teal-950/70 via-slate-900 to-cyan-950/60 border border-teal-500/45 p-3.5 flex items-center justify-between gap-3">
              <div>
                <div className="text-[10.5px] font-black uppercase tracking-wider text-teal-300">
                  Grand Total Sample Semua Lokasi Produksi
                </div>
                <div className="text-[11px] text-slate-300 mt-0.5">
                  Dari {dailySummary.lokasiSudahSample} dari {dailySummary.totalLokasi} lokasi cor •{' '}
                  {dailySummary.makerSummaries.length} pembuat sample aktif
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-2xl font-mono font-black text-white leading-none">
                  {dailySummary.totalSampleAllLocations}
                </div>
                <div className="text-[10px] font-mono font-bold uppercase text-teal-300 mt-0.5">
                  Total PCS
                </div>
              </div>
            </div>

            {/* DAFTAR PEMBUAT SAMPLE HARI INI */}
            <div className="space-y-2 flex-1">
              <div className="text-[10.5px] font-black uppercase tracking-wider text-slate-400 flex items-center justify-between">
                <span>Rincian Per Pembuat Sample ({dailySummary.makerSummaries.length} Orang)</span>
                <span>Total Sample</span>
              </div>

              {dailySummary.makerSummaries.length === 0 ? (
                <div className="rounded-lg bg-slate-950/70 border border-slate-800 py-7 px-4 text-center text-xs text-slate-500">
                  Belum ada pembuat sample tercatat hari ini. Klik{' '}
                  <strong className="text-teal-300">Input Laporan Anggota QC</strong> atau tunggu kiriman dari aplikasi Android QC.
                </div>
              ) : (
                <div className="space-y-2">
                  {dailySummary.makerSummaries.map((maker, idx) => (
                    <div
                      key={maker.nama}
                      className="rounded-lg bg-slate-950/80 border border-slate-800 px-3 py-2.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-5 h-5 rounded-full bg-teal-500/20 border border-teal-400/50 text-teal-200 text-[10px] font-mono font-black flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <span className="text-xs font-black text-white truncate">
                            {maker.nama}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            ({maker.reportCount} lap • {maker.fotoSampleCount + maker.fotoSlumpCount} foto)
                          </span>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-teal-500/20 border border-teal-400/50 text-xs font-mono font-black text-teal-200 shrink-0">
                          {maker.totalPcs} pcs
                        </span>
                      </div>

                      <div className="pl-7 flex flex-wrap gap-1">
                        {maker.locations.map((locItem, i) => (
                          <span
                            key={`${locItem.lokasiCor}-${i}`}
                            className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700/80 text-[10px] text-slate-300"
                          >
                            {locItem.lokasiCor}{' '}
                            <span className="text-amber-300 font-mono">({locItem.mutuBeton})</span>:{' '}
                            <strong className="text-teal-300 font-mono">{locItem.pcs} pcs</strong>
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          MODAL INPUT LAPORAN ANGGOTA QC (PREVIEW & INPUT STANDAR ANDROID QC)
      ===================================================================== */}
      <SlumpSampleMobileFormModal
        isOpen={isFormOpen}
        operationalDate={selectedDate}
        locations={productionLocations}
        initialLocationKey={formInitialLocationKey}
        defaultQcMemberName=""
        knownQcMemberNames={knownQcMemberNames}
        onClose={() => setIsFormOpen(false)}
        onSubmitReport={(newReport) => {
          onAddReport(newReport);
          setExpandedLocationKeys((prev) => ({ ...prev, [newReport.locationKey]: true }));
        }}
        onNotify={onNotify}
      />

      {/* =====================================================================
          MODAL LIGHTBOX FOTO BUKTI (SAMPLE & SLUMP TEST)
      ===================================================================== */}
      {lightboxState && lightboxState.items[lightboxState.index] && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightboxState(null)}
        >
          {(() => {
            const current = lightboxState.items[lightboxState.index];
            const total = lightboxState.items.length;
            return (
              <div
                className="w-full max-w-4xl bg-[#0b1222] border border-slate-700 rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="px-4 py-3 bg-[#0f1a30] border-b border-slate-800 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                        current.category === 'SAMPLE'
                          ? 'bg-teal-500/20 text-teal-200 border-teal-400/50'
                          : 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50'
                      }`}
                    >
                      {current.category === 'SAMPLE'
                        ? 'FOTO PEMBUATAN SAMPLE'
                        : 'FOTO HASIL SLUMP TEST'}
                    </span>
                    <span className="text-xs font-black text-white truncate">
                      {current.report.lokasiCor} — {current.report.namaAnggotaQc}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      ({lightboxState.index + 1}/{total})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLightboxState(null)}
                    className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex-1 min-h-0 bg-black flex items-center justify-center relative p-3 overflow-hidden">
                  <img
                    src={current.photo.dataUrl}
                    alt={current.photo.fileName}
                    className="max-w-full max-h-[68vh] object-contain rounded"
                  />
                  {total > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxState((prev) =>
                            prev ? { ...prev, index: (prev.index - 1 + total) % total } : null
                          )
                        }
                        className="absolute left-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-slate-950/80 hover:bg-slate-800 border border-slate-600 text-white cursor-pointer"
                      >
                        <ChevronLeft className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxState((prev) =>
                            prev ? { ...prev, index: (prev.index + 1) % total } : null
                          )
                        }
                        className="absolute right-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-slate-950/80 hover:bg-slate-800 border border-slate-600 text-white cursor-pointer"
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>
                    </>
                  )}
                </div>

                <div className="px-4 py-2.5 bg-[#0f1a30] border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-3 flex-wrap font-mono text-slate-300">
                    <span>
                      Mutu: <strong className="text-amber-200">{current.report.mutuBeton}</strong>
                    </span>
                    <span>
                      Slump Aktual:{' '}
                      <strong className="text-cyan-200">{current.report.slumpAktualCm} cm</strong>
                    </span>
                    <span>
                      Sample:{' '}
                      <strong className="text-teal-200">{current.report.jumlahSamplePcs} pcs</strong>
                    </span>
                    <span>
                      Jam: <strong className="text-white">{current.report.waktuPengambilan} WIB</strong>
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400 truncate">
                    {current.photo.fileName}
                  </span>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* =====================================================================
          MODAL SINKRONISASI CLOUD FIRESTORE + SERVER WI-FI LAN ANDROID QC
      ===================================================================== */}
      <QcAndroidSyncModal
        isOpen={isAndroidInfoOpen}
        selectedDate={selectedDate}
        companyName={headerConfig.companyName}
        siteName={headerConfig.siteName}
        syncStatus={qcSyncStatus}
        isSyncing={isSyncingAndroid}
        onClose={() => setIsAndroidInfoOpen(false)}
        onStatusUpdated={onQcSyncStatusChange}
        onManualSyncNow={onManualSyncAndroid}
        onExportJson={handleExportAndroidPayloadJson}
        onImportJsonFiles={(files) => {
          void handleImportAndroidJsonFile(files);
        }}
        onNotify={onNotify}
      />
    </div>
  );
};
