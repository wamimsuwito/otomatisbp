import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Anchor,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FilePlus2,
  FlaskConical,
  Lock,
  Printer,
  Save,
  Search,
  Ship,
  Trash2,
  Truck,
  XCircle,
} from 'lucide-react';
import {
  QcRfiRecord,
  RFI_GRADASI_OPTIONS,
  RFI_KADAR_ORGANIK_OPTIONS,
  RFI_KEBERSIHAN_OPTIONS,
  RFI_MATERIAL_OPTIONS,
  RFI_ZONA_PASIR_OPTIONS,
  RfiResultStatus,
  RfiTransportType,
  createEmptyQcRfiRecord,
  loadQcRfiRecords,
  saveQcRfiRecords,
} from '../../lib/qcStore';
import {
  RealisasiSheetHeaderConfig,
  formatDateIdLong,
  formatDateIdShort,
  formatNumberId,
  getTodayOperationalDate,
} from '../../lib/ticketingStore';

interface PengajuanRfiPanelProps {
  headerConfig: RealisasiSheetHeaderConfig;
  currentUserFullName: string;
  onNotify: (type: 'success' | 'warning' | 'error', text: string) => void;
}

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const parseVolumeNum = (raw: string): number => {
  const n = parseFloat(String(raw || '').trim().replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const STATUS_BADGE_MAP: Record<
  RfiResultStatus,
  { label: string; badgeClass: string; printColor: string; printBg: string }
> = {
  MENUNGGU: {
    label: 'MENUNGGU INSPEKSI',
    badgeClass: 'bg-amber-500/20 text-amber-200 border-amber-400/50',
    printColor: '#92400e',
    printBg: '#fef3c7',
  },
  DITERIMA: {
    label: 'DITERIMA (LULUS)',
    badgeClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50',
    printColor: '#065f46',
    printBg: '#d1fae5',
  },
  DITOLAK: {
    label: 'DITOLAK',
    badgeClass: 'bg-rose-500/20 text-rose-200 border-rose-400/50',
    printColor: '#9f1239',
    printBg: '#ffe4e6',
  },
};

type RequiredRfiTestKey =
  | 'kadarLumpurPersen'
  | 'kadarOrganik'
  | 'zonaPasir'
  | 'kadarAirPersen'
  | 'beratJenisSsd'
  | 'penyerapanAirPersen'
  | 'keausanLosAngelesPersen'
  | 'gradasiUkuranButir'
  | 'kebersihanVisual';

const REQUIRED_RFI_TEST_PARAMS: { key: RequiredRfiTestKey; label: string }[] = [
  { key: 'kadarLumpurPersen', label: 'Kadar Lumpur (%)' },
  { key: 'kadarOrganik', label: 'Kadar Organik' },
  { key: 'zonaPasir', label: 'Zona Pasir' },
  { key: 'kadarAirPersen', label: 'Kadar Air / Moisture (%)' },
  { key: 'beratJenisSsd', label: 'Berat Jenis SSD' },
  { key: 'penyerapanAirPersen', label: 'Penyerapan Air (%)' },
  { key: 'keausanLosAngelesPersen', label: 'Keausan Los Angeles (%)' },
  { key: 'gradasiUkuranButir', label: 'Gradasi / Ukuran Butir' },
  { key: 'kebersihanVisual', label: 'Visual & Kebersihan Material' },
];

export const PengajuanRfiPanel: React.FC<PengajuanRfiPanelProps> = ({
  headerConfig,
  currentUserFullName,
  onNotify,
}) => {
  const todayIso = getTodayOperationalDate();
  const [records, setRecords] = useState<QcRfiRecord[]>(() => loadQcRfiRecords());
  const [draft, setDraft] = useState<QcRfiRecord>(() => {
    const loaded = loadQcRfiRecords();
    return loaded[0] ? { ...loaded[0], hasilRfi: { ...loaded[0].hasilRfi } } : createEmptyQcRfiRecord(loaded, todayIso, currentUserFullName);
  });
  const [isEditingExisting, setIsEditingExisting] = useState<boolean>(() => loadQcRfiRecords().length > 0);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | RfiResultStatus>('ALL');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showMissingParamErrors, setShowMissingParamErrors] = useState<boolean>(false);

  const missingTestParams = useMemo(
    () => REQUIRED_RFI_TEST_PARAMS.filter((p) => !String(draft.hasilRfi[p.key] ?? '').trim()),
    [draft.hasilRfi]
  );
  const allTestParamsFilled = missingTestParams.length === 0;
  const filledTestParamCount = REQUIRED_RFI_TEST_PARAMS.length - missingTestParams.length;
  const isMissingParam = (key: RequiredRfiTestKey): boolean =>
    showMissingParamErrors && !String(draft.hasilRfi[key] ?? '').trim();

  const summary = useMemo(() => {
    let menunggu = 0;
    let diterima = 0;
    let ditolak = 0;
    let totalVolM3 = 0;
    for (const r of records) {
      if (r.hasilRfi.status === 'DITERIMA') diterima += 1;
      else if (r.hasilRfi.status === 'DITOLAK') ditolak += 1;
      else menunggu += 1;
      totalVolM3 += parseVolumeNum(r.estimasiVolumeM3);
    }
    return {
      total: records.length,
      menunggu,
      diterima,
      ditolak,
      totalVolM3: Math.round(totalVolM3 * 100) / 100,
    };
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (statusFilter !== 'ALL' && r.hasilRfi.status !== statusFilter) return false;
      if (!q) return true;
      const haystack = [
        r.noRfi,
        r.namaMaterial,
        r.namaSupplier,
        r.kepadaOwner,
        r.nomorMobil,
        r.namaKapalTugboat,
        r.namaTongkangBarge,
        r.namaSopirAtauKapten,
        r.lokasiSandarBongkar,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [records, searchQuery, statusFilter]);

  const handleStartNewRfi = () => {
    const next = createEmptyQcRfiRecord(records, getTodayOperationalDate(), currentUserFullName);
    setDraft(next);
    setIsEditingExisting(false);
    setConfirmDeleteId(null);
    setShowMissingParamErrors(false);
  };

  const handleSelectRecord = (rec: QcRfiRecord) => {
    setDraft({
      ...rec,
      hasilRfi: { ...rec.hasilRfi },
    });
    setIsEditingExisting(true);
    setConfirmDeleteId(null);
    setShowMissingParamErrors(false);
  };

  const updateDraftField = <K extends keyof QcRfiRecord>(key: K, value: QcRfiRecord[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const updateHasilField = <K extends keyof QcRfiRecord['hasilRfi']>(
    key: K,
    value: QcRfiRecord['hasilRfi'][K]
  ) => {
    setDraft((prev) => ({
      ...prev,
      hasilRfi: {
        ...prev.hasilRfi,
        [key]: value,
      },
    }));
  };

  const handleSelectRfiStatus = (nextStatus: RfiResultStatus) => {
    if (nextStatus === 'MENUNGGU') {
      setShowMissingParamErrors(false);
      updateHasilField('status', 'MENUNGGU');
      return;
    }

    if (missingTestParams.length > 0) {
      setShowMissingParamErrors(true);
      const missingLabels = missingTestParams.map((p) => p.label).join(', ');
      onNotify(
        'warning',
        `Semua parameter tes RFI wajib diisi terlebih dahulu sebelum memilih ${
          nextStatus === 'DITERIMA' ? 'Diterima' : 'Ditolak'
        }. Belum diisi (${missingTestParams.length}): ${missingLabels}`
      );
      return;
    }

    setShowMissingParamErrors(false);
    updateHasilField('status', nextStatus);
  };

  const handleTransportChange = (type: RfiTransportType) => {
    setDraft((prev) => ({
      ...prev,
      jenisAngkutan: type,
    }));
  };

  const handleSaveRfi = () => {
    if (!draft.namaMaterial.trim()) {
      onNotify('warning', 'Nama Material wajib diisi sebelum menyimpan RFI.');
      return;
    }
    if (draft.jenisAngkutan === 'TRUK' && !draft.nomorMobil.trim()) {
      onNotify('warning', 'Nomor Mobil / No. Polisi wajib diisi untuk angkutan Truk.');
      return;
    }
    if (draft.jenisAngkutan === 'KAPAL' && !draft.namaKapalTugboat.trim()) {
      onNotify('warning', 'Nama Kapal / Tugboat wajib diisi untuk angkutan Kapal.');
      return;
    }
    if (
      (draft.hasilRfi.status === 'DITERIMA' || draft.hasilRfi.status === 'DITOLAK') &&
      missingTestParams.length > 0
    ) {
      setShowMissingParamErrors(true);
      const missingLabels = missingTestParams.map((p) => p.label).join(', ');
      onNotify(
        'warning',
        `Status ${draft.hasilRfi.status} tidak dapat disimpan sebelum semua parameter tes diisi (${missingTestParams.length} belum diisi): ${missingLabels}`
      );
      return;
    }
    setShowMissingParamErrors(false);

    const nowIso = new Date().toISOString();
    const recordToSave: QcRfiRecord = {
      ...draft,
      noRfi: draft.noRfi.trim() || createEmptyQcRfiRecord(records, draft.tanggalPengajuan || todayIso, currentUserFullName).noRfi,
      updatedAt: nowIso,
      createdAt: isEditingExisting ? draft.createdAt : nowIso,
    };

    const exists = records.some((r) => r.id === recordToSave.id);
    const nextRecords = exists
      ? records.map((r) => (r.id === recordToSave.id ? recordToSave : r))
      : [recordToSave, ...records];

    setRecords(nextRecords);
    saveQcRfiRecords(nextRecords);
    setDraft({ ...recordToSave, hasilRfi: { ...recordToSave.hasilRfi } });
    setIsEditingExisting(true);
    onNotify(
      'success',
      exists
        ? `Data Pengajuan & Hasil RFI ${recordToSave.noRfi} berhasil diperbarui.`
        : `Pengajuan RFI ${recordToSave.noRfi} berhasil disimpan.`
    );
  };

  const handleDeleteRecord = (id: string) => {
    const target = records.find((r) => r.id === id);
    const nextRecords = records.filter((r) => r.id !== id);
    setRecords(nextRecords);
    saveQcRfiRecords(nextRecords);
    setConfirmDeleteId(null);

    if (draft.id === id) {
      if (nextRecords[0]) {
        setDraft({ ...nextRecords[0], hasilRfi: { ...nextRecords[0].hasilRfi } });
        setIsEditingExisting(true);
      } else {
        setDraft(createEmptyQcRfiRecord(nextRecords, getTodayOperationalDate(), currentUserFullName));
        setIsEditingExisting(false);
      }
    }
    if (target) {
      onNotify('warning', `Pengajuan RFI ${target.noRfi} dihapus.`);
    }
  };

  const handlePrintRfi = (rec: QcRfiRecord) => {
    const st = STATUS_BADGE_MAP[rec.hasilRfi.status];
    const transportDetailsHtml =
      rec.jenisAngkutan === 'KAPAL'
        ? `
          <tr>
            <td class="lbl">Jenis Angkutan</td>
            <td class="sep">:</td>
            <td class="val bold">KAPAL / TONGKANG</td>
          </tr>
          <tr>
            <td class="lbl">Nama Kapal / Tugboat</td>
            <td class="sep">:</td>
            <td class="val">${escapeHtml(rec.namaKapalTugboat || '-')}</td>
          </tr>
          <tr>
            <td class="lbl">Nama Tongkang / Barge</td>
            <td class="sep">:</td>
            <td class="val">${escapeHtml(rec.namaTongkangBarge || '-')}</td>
          </tr>
          <tr>
            <td class="lbl">Nama Kapten / Nahkoda</td>
            <td class="sep">:</td>
            <td class="val">${escapeHtml(rec.namaSopirAtauKapten || '-')}</td>
          </tr>
        `
        : `
          <tr>
            <td class="lbl">Jenis Angkutan</td>
            <td class="sep">:</td>
            <td class="val bold">TRUK / DUMP TRUCK</td>
          </tr>
          <tr>
            <td class="lbl">Nomor Mobil / No. Polisi</td>
            <td class="sep">:</td>
            <td class="val bold">${escapeHtml(rec.nomorMobil || '-')}</td>
          </tr>
          <tr>
            <td class="lbl">Nama Sopir</td>
            <td class="sep">:</td>
            <td class="val">${escapeHtml(rec.namaSopirAtauKapten || '-')}</td>
          </tr>
        `;

    const html = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>Formulir RFI - ${escapeHtml(rec.noRfi)}</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  body { font-family: Calibri, 'Segoe UI', Arial, sans-serif; color: #111827; background: #fff; margin: 0; padding: 12px; font-size: 10.5pt; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2.5px solid #000; padding-bottom: 8px; margin-bottom: 12px; }
  .company { font-size: 13pt; font-weight: 800; text-transform: uppercase; }
  .site { font-size: 10pt; font-style: italic; color: #374151; }
  .doc-box { text-align: right; font-size: 9.5pt; }
  .doc-no { font-weight: 800; font-size: 11pt; }
  .title { text-align: center; font-size: 13pt; font-weight: 800; text-transform: uppercase; letter-spacing: 0.6px; margin: 8px 0 2px 0; }
  .subtitle { text-align: center; font-size: 9.5pt; color: #4b5563; margin-bottom: 12px; }
  .section-hdr { background: #e2e8f0; border: 1px solid #000; padding: 5px 8px; font-weight: 800; font-size: 10pt; text-transform: uppercase; margin-top: 10px; }
  table.info { width: 100%; border-collapse: collapse; }
  table.info td { border: 1px solid #475569; padding: 5px 8px; vertical-align: top; }
  table.info td.lbl { width: 32%; background: #f8fafc; font-weight: 600; }
  table.info td.sep { width: 3%; text-align: center; font-weight: 700; }
  table.info td.val { width: 65%; }
  .bold { font-weight: 700; }
  .status-banner { margin-top: 12px; border: 2px solid ${st.printColor}; background: ${st.printBg}; color: ${st.printColor}; padding: 10px 14px; text-align: center; font-weight: 800; font-size: 12pt; letter-spacing: 0.8px; }
  table.sign { width: 100%; border-collapse: collapse; margin-top: 22px; }
  table.sign td { width: 33.3%; text-align: center; vertical-align: top; padding: 6px; border: 1px solid #94a3b8; }
  .sign-space { height: 58px; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="company">${escapeHtml(headerConfig.companyName || 'PT FARIKA RIAU PERKASA')}</div>
      <div class="site">${escapeHtml(headerConfig.siteName || 'Site Batching Plant')}</div>
    </div>
    <div class="doc-box">
      <div class="doc-no">${escapeHtml(rec.noRfi)}</div>
      <div>Tgl Pengajuan: ${escapeHtml(formatDateIdShort(rec.tanggalPengajuan))} • ${escapeHtml(rec.jamPengajuan || '-')} WIB</div>
    </div>
  </div>

  <div class="title">REQUEST FOR INSPECTION (RFI) MATERIAL MASUK</div>
  <div class="subtitle">Permohonan Inspeksi &amp; Hasil Pemeriksaan Kualitas Material Sebelum Pembongkaran</div>

  <div class="section-hdr">I. DATA PENGAJUAN INSPEKSI MATERIAL</div>
  <table class="info">
    <tbody>
      <tr>
        <td class="lbl">Kepada (Pemilik Proyek / Pengawas)</td>
        <td class="sep">:</td>
        <td class="val bold">${escapeHtml(rec.kepadaOwner || '-')}</td>
      </tr>
      <tr>
        <td class="lbl">Hari / Tanggal Pengajuan</td>
        <td class="sep">:</td>
        <td class="val">${escapeHtml(formatDateIdLong(rec.tanggalPengajuan))} (Jam ${escapeHtml(rec.jamPengajuan || '-')} WIB)</td>
      </tr>
      <tr>
        <td class="lbl">Nama Material</td>
        <td class="sep">:</td>
        <td class="val bold">${escapeHtml(rec.namaMaterial || '-')}</td>
      </tr>
      <tr>
        <td class="lbl">Supplier / Quarry</td>
        <td class="sep">:</td>
        <td class="val">${escapeHtml(rec.namaSupplier || '-')}</td>
      </tr>
      <tr>
        <td class="lbl">Lokasi Sandar / Area Bongkar</td>
        <td class="sep">:</td>
        <td class="val">${escapeHtml(rec.lokasiSandarBongkar || '-')}</td>
      </tr>
      ${transportDetailsHtml}
      <tr>
        <td class="lbl">Estimasi Volume</td>
        <td class="sep">:</td>
        <td class="val bold">${rec.estimasiVolumeM3 ? `${formatNumberId(parseVolumeNum(rec.estimasiVolumeM3))} m³` : '-'}</td>
      </tr>
      <tr>
        <td class="lbl">Catatan Pengajuan</td>
        <td class="sep">:</td>
        <td class="val">${escapeHtml(rec.catatanPengajuan || '-')}</td>
      </tr>
    </tbody>
  </table>

  <div class="section-hdr">II. HASIL INSPEKSI &amp; PENGUJIAN QC (HASIL RFI)</div>
  <table class="info">
    <tbody>
      <tr>
        <td class="lbl">Tanggal &amp; Jam Inspeksi</td>
        <td class="sep">:</td>
        <td class="val">${escapeHtml(rec.hasilRfi.tanggalInspeksi ? formatDateIdShort(rec.hasilRfi.tanggalInspeksi) : '-')} • ${escapeHtml(rec.hasilRfi.jamInspeksi || '-')} WIB</td>
      </tr>
      <tr>
        <td class="lbl">Kadar Lumpur (%)</td>
        <td class="sep">:</td>
        <td class="val bold">${rec.hasilRfi.kadarLumpurPersen ? `${escapeHtml(rec.hasilRfi.kadarLumpurPersen)} %` : '-'}</td>
      </tr>
      <tr>
        <td class="lbl">Kadar Organik</td>
        <td class="sep">:</td>
        <td class="val">${escapeHtml(rec.hasilRfi.kadarOrganik || '-')}</td>
      </tr>
      <tr>
        <td class="lbl">Zona Pasir</td>
        <td class="sep">:</td>
        <td class="val">${escapeHtml(rec.hasilRfi.zonaPasir || '-')}</td>
      </tr>
      <tr>
        <td class="lbl">Kadar Air / Moisture (%)</td>
        <td class="sep">:</td>
        <td class="val">${rec.hasilRfi.kadarAirPersen ? `${escapeHtml(rec.hasilRfi.kadarAirPersen)} %` : '-'}</td>
      </tr>
      <tr>
        <td class="lbl">Berat Jenis SSD / Penyerapan Air</td>
        <td class="sep">:</td>
        <td class="val">BJ SSD: ${escapeHtml(rec.hasilRfi.beratJenisSsd || '-')} | Penyerapan: ${rec.hasilRfi.penyerapanAirPersen ? `${escapeHtml(rec.hasilRfi.penyerapanAirPersen)} %` : '-'}</td>
      </tr>
      <tr>
        <td class="lbl">Gradasi / Ukuran Butir</td>
        <td class="sep">:</td>
        <td class="val">${escapeHtml(rec.hasilRfi.gradasiUkuranButir || '-')}</td>
      </tr>
      <tr>
        <td class="lbl">Keausan Los Angeles (%)</td>
        <td class="sep">:</td>
        <td class="val">${rec.hasilRfi.keausanLosAngelesPersen ? `${escapeHtml(rec.hasilRfi.keausanLosAngelesPersen)} %` : '-'}</td>
      </tr>
      <tr>
        <td class="lbl">Visual &amp; Kebersihan Material</td>
        <td class="sep">:</td>
        <td class="val">${escapeHtml(rec.hasilRfi.kebersihanVisual || '-')}</td>
      </tr>
      <tr>
        <td class="lbl">Catatan / Rekomendasi Hasil RFI</td>
        <td class="sep">:</td>
        <td class="val">${escapeHtml(rec.hasilRfi.catatanHasil || '-')}</td>
      </tr>
    </tbody>
  </table>

  <div class="status-banner">
    STATUS HASIL RFI : ${st.label}
  </div>

  <table class="sign">
    <tbody>
      <tr>
        <td>
          <div class="bold">Diajukan &amp; Diperiksa Oleh (QC)</div>
          <div class="sign-space"></div>
          <div class="bold">(${escapeHtml(rec.hasilRfi.pemeriksaQc || rec.dibuatOleh || 'Kepala QC')})</div>
          <div>Quality Control</div>
        </td>
        <td>
          <div class="bold">Disaksikan / Disetujui Oleh</div>
          <div class="sign-space"></div>
          <div class="bold">(${escapeHtml(rec.hasilRfi.perwakilanOwner || '..............................')})</div>
          <div>Pemilik Proyek / Konsultan</div>
        </td>
        <td>
          <div class="bold">${rec.jenisAngkutan === 'KAPAL' ? 'Nahkoda / Kapten Kapal' : 'Sopir / Perwakilan Supplier'}</div>
          <div class="sign-space"></div>
          <div class="bold">(${escapeHtml(rec.namaSopirAtauKapten || '..............................')})</div>
          <div>${escapeHtml(rec.namaSupplier || 'Angkutan Material')}</div>
        </td>
      </tr>
    </tbody>
  </table>
</body>
</html>`;

    const printWin = window.open('', '_blank', 'width=920,height=840');
    if (!printWin) {
      window.print();
      return;
    }
    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
    printWin.focus();
    window.setTimeout(() => {
      printWin.print();
    }, 250);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
      {/* DATALISTS FOR QUICK QC INPUT */}
      <datalist id="rfi-material-list">
        {RFI_MATERIAL_OPTIONS.map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>
      <datalist id="rfi-organik-list">
        {RFI_KADAR_ORGANIK_OPTIONS.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
      <datalist id="rfi-gradasi-list">
        {RFI_GRADASI_OPTIONS.map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>
      <datalist id="rfi-kebersihan-list">
        {RFI_KEBERSIHAN_OPTIONS.map((k) => (
          <option key={k} value={k} />
        ))}
      </datalist>

      {/* TOP SUMMARY & ACTION BAR */}
      <div className="bg-[#0b1222] border border-slate-800 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={handleStartNewRfi}
            className="px-3.5 py-2 rounded-md bg-teal-600 hover:bg-teal-500 text-white text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 border border-teal-400/60 cursor-pointer transition-colors shadow-md shadow-teal-950/60"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>Buat Pengajuan RFI Baru</span>
          </button>

          <div className="hidden md:flex items-center gap-1.5 text-xs text-slate-400">
            <ClipboardCheck className="w-4 h-4 text-teal-400" />
            <span>
              Request For Inspection (RFI) inspeksi material masuk di atas truk / kapal sebelum bongkar
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap font-mono text-[11px]">
          <span className="px-2.5 py-1 rounded bg-slate-950 border border-slate-800 text-slate-300">
            TOTAL RFI: <strong className="text-white">{summary.total}</strong>
          </span>
          <span className="px-2.5 py-1 rounded bg-amber-950/50 border border-amber-500/40 text-amber-200">
            MENUNGGU: <strong>{summary.menunggu}</strong>
          </span>
          <span className="px-2.5 py-1 rounded bg-emerald-950/50 border border-emerald-500/40 text-emerald-200">
            DITERIMA: <strong>{summary.diterima}</strong>
          </span>
          <span className="px-2.5 py-1 rounded bg-rose-950/50 border border-rose-500/40 text-rose-200">
            DITOLAK: <strong>{summary.ditolak}</strong>
          </span>
          <span className="px-2.5 py-1 rounded bg-cyan-950/50 border border-cyan-500/40 text-cyan-200">
            EST. VOL: <strong>{formatNumberId(summary.totalVolM3)} m³</strong>
          </span>
        </div>
      </div>

      {/* MAIN SPLIT WORKSPACE: LIST (LEFT) + FORM PENGAJUAN & HASIL RFI (RIGHT) */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 overflow-hidden">
        {/* LEFT COLUMN: DAFTAR RIWAYAT PENGAJUAN RFI */}
        <section className="lg:col-span-4 xl:col-span-4 bg-[#0b1222] border border-slate-800 rounded-lg flex flex-col min-h-0 overflow-hidden">
          <div className="px-3.5 py-2.5 bg-[#0f1a30] border-b border-slate-800 space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-white">
                Daftar Pengajuan RFI ({filteredRecords.length})
              </span>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | RfiResultStatus)}
                className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-[11px] font-bold text-slate-200 outline-none cursor-pointer"
              >
                <option value="ALL">Semua Status</option>
                <option value="MENUNGGU">Menunggu</option>
                <option value="DITERIMA">Diterima</option>
                <option value="DITOLAK">Ditolak</option>
              </select>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari No. RFI, material, kapal, tongkang, no. mobil..."
                className="w-full bg-slate-950 border border-slate-700 focus:border-teal-400 rounded-md pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-slate-500 outline-none"
              />
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2">
            {filteredRecords.length === 0 ? (
              <div className="py-12 px-4 text-center text-slate-400 space-y-2">
                <ClipboardCheck className="w-9 h-9 text-teal-500/50 mx-auto" />
                <div className="text-xs font-bold text-slate-300">
                  {records.length === 0
                    ? 'Belum ada pengajuan RFI tersimpan'
                    : 'Tidak ada RFI yang cocok dengan filter'}
                </div>
                <p className="text-[11px] text-slate-500">
                  Isi formulir di sebelah kanan lalu klik <strong>Simpan RFI</strong> untuk mencatat pengajuan inspeksi material.
                </p>
              </div>
            ) : (
              filteredRecords.map((rec) => {
                const isSelected = isEditingExisting && draft.id === rec.id;
                const st = STATUS_BADGE_MAP[rec.hasilRfi.status];
                const isKapal = rec.jenisAngkutan === 'KAPAL';
                return (
                  <div
                    key={rec.id}
                    onClick={() => handleSelectRecord(rec)}
                    className={`rounded-lg border p-3 transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-teal-950/35 border-teal-400 shadow-[0_0_14px_rgba(20,184,166,0.2)]'
                        : 'bg-slate-950/80 border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-black text-teal-300 truncate">
                          {rec.noRfi}
                        </div>
                        <div className="text-[10.5px] font-mono text-slate-400">
                          {formatDateIdShort(rec.tanggalPengajuan)} • {rec.jamPengajuan || '-'} WIB
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[9.5px] font-black uppercase border shrink-0 ${st.badgeClass}`}
                      >
                        {rec.hasilRfi.status}
                      </span>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <div className="text-xs font-bold text-white truncate">{rec.namaMaterial}</div>
                      {rec.estimasiVolumeM3 && (
                        <span className="text-[11px] font-mono font-black text-cyan-300 shrink-0">
                          {formatNumberId(parseVolumeNum(rec.estimasiVolumeM3))} m³
                        </span>
                      )}
                    </div>

                    <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-300 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                          isKapal
                            ? 'bg-sky-950/70 border-sky-500/40 text-sky-300'
                            : 'bg-amber-950/60 border-amber-500/40 text-amber-300'
                        }`}
                      >
                        {isKapal ? <Ship className="w-3 h-3" /> : <Truck className="w-3 h-3" />}
                        {isKapal ? 'KAPAL' : 'TRUK'}
                      </span>
                      <span className="truncate text-slate-300">
                        {isKapal
                          ? `${rec.namaKapalTugboat || '-'}${rec.namaTongkangBarge ? ` / ${rec.namaTongkangBarge}` : ''}`
                          : rec.nomorMobil || '-'}
                      </span>
                    </div>

                    {rec.namaSopirAtauKapten && (
                      <div className="mt-1 text-[10.5px] text-slate-400 truncate">
                        {isKapal ? 'Kapten:' : 'Sopir:'} <span className="text-slate-200">{rec.namaSopirAtauKapten}</span>
                      </div>
                    )}

                    <div
                      className="mt-2 pt-2 border-t border-slate-800/90 flex items-center justify-between gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className="text-[10px] font-mono text-slate-500 truncate">
                        {rec.hasilRfi.kadarLumpurPersen
                          ? `Lumpur: ${rec.hasilRfi.kadarLumpurPersen}%`
                          : 'Belum input hasil uji'}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handlePrintRfi(rec)}
                          className="p-1 rounded bg-slate-900 hover:bg-cyan-950 border border-slate-700 hover:border-cyan-400/60 text-cyan-300 cursor-pointer"
                          title="Cetak Formulir RFI"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        {confirmDeleteId === rec.id ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteRecord(rec.id)}
                            className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-black uppercase cursor-pointer"
                          >
                            Ya, Hapus
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(rec.id)}
                            className="p-1 rounded bg-slate-900 hover:bg-rose-950 border border-slate-700 hover:border-rose-500/60 text-slate-400 hover:text-rose-300 cursor-pointer"
                            title="Hapus RFI"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* RIGHT COLUMN: FORM PENGAJUAN RFI (ATAS) & HASIL RFI (BAWAH) */}
        <section className="lg:col-span-8 xl:col-span-8 bg-[#0b1222] border border-slate-800 rounded-lg flex flex-col min-h-0 overflow-hidden">
          {/* FORM HEADER BAR */}
          <div className="px-4 py-2.5 bg-[#0f1a30] border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <FlaskConical className="w-4 h-4 text-teal-400 shrink-0" />
              <h2 className="text-xs md:text-sm font-black uppercase tracking-wider text-white truncate">
                {isEditingExisting ? `Edit Pengajuan & Hasil RFI — ${draft.noRfi}` : 'Formulir Pengajuan RFI Baru'}
              </h2>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                  STATUS_BADGE_MAP[draft.hasilRfi.status].badgeClass
                }`}
              >
                {STATUS_BADGE_MAP[draft.hasilRfi.status].label}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSaveRfi}
                className="px-3.5 py-1.5 rounded-md bg-teal-600 hover:bg-teal-500 text-white text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 border border-teal-400/60 cursor-pointer transition-colors"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan RFI</span>
              </button>
              <button
                type="button"
                onClick={() => handlePrintRfi(draft)}
                className="px-3.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold uppercase inline-flex items-center gap-1.5 border border-slate-600 cursor-pointer transition-colors"
                title="Cetak Formulir Pengajuan & Hasil RFI"
              >
                <Printer className="w-3.5 h-3.5 text-cyan-300" />
                <span>Cetak RFI</span>
              </button>
            </div>
          </div>

          {/* SCROLLABLE FORM BODY */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-5">
            {/* ===============================================================
                BAGIAN 1: DATA PENGAJUAN RFI (MATERIAL & ANGKUTAN TRUK / KAPAL)
            =============================================================== */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-md bg-teal-500/20 border border-teal-400/40 text-teal-300 text-xs font-black flex items-center justify-center">
                    1
                  </span>
                  <div>
                    <h3 className="text-xs font-black uppercase tracking-wider text-teal-200">
                      Pengajuan RFI (Request For Inspection)
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Data material masuk &amp; identitas angkutan yang diajukan ke pemilik proyek sebelum dibongkar
                    </p>
                  </div>
                </div>
              </div>

              {/* Row 1: No RFI, Tanggal, Jam */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block text-[10.5px] font-black uppercase tracking-wider text-slate-300">
                    Nomor RFI
                  </label>
                  <input
                    type="text"
                    value={draft.noRfi}
                    onChange={(e) => updateDraftField('noRfi', e.target.value)}
                    placeholder="RFI-QC/20261223/001"
                    className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-teal-400 rounded-md px-2.5 text-xs font-mono font-bold text-teal-200 outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[10.5px] font-black uppercase tracking-wider text-slate-300">
                    Tanggal Pengajuan
                  </label>
                  <input
                    type="date"
                    value={draft.tanggalPengajuan}
                    onChange={(e) => updateDraftField('tanggalPengajuan', e.target.value)}
                    className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-teal-400 rounded-md px-2.5 text-xs font-mono text-white outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[10.5px] font-black uppercase tracking-wider text-slate-300">
                    Jam Pengajuan (WIB)
                  </label>
                  <input
                    type="time"
                    value={draft.jamPengajuan}
                    onChange={(e) => updateDraftField('jamPengajuan', e.target.value)}
                    className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-teal-400 rounded-md px-2.5 text-xs font-mono text-white outline-none"
                  />
                </div>
              </div>

              {/* Row 2: Kepada Owner, Supplier, Lokasi Sandar/Bongkar */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block text-[10.5px] font-black uppercase tracking-wider text-slate-300">
                    Kepada (Pemilik Proyek / Pengawas)
                  </label>
                  <input
                    type="text"
                    value={draft.kepadaOwner}
                    onChange={(e) => updateDraftField('kepadaOwner', e.target.value)}
                    placeholder="Contoh: PT OKI Pulp / Konsultan MK"
                    className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-teal-400 rounded-md px-2.5 text-xs text-white placeholder:text-slate-500 outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[10.5px] font-black uppercase tracking-wider text-slate-300">
                    Nama Supplier / Quarry
                  </label>
                  <input
                    type="text"
                    value={draft.namaSupplier}
                    onChange={(e) => updateDraftField('namaSupplier', e.target.value)}
                    placeholder="Contoh: CV Sumber Agregat"
                    className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-teal-400 rounded-md px-2.5 text-xs text-white placeholder:text-slate-500 outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[10.5px] font-black uppercase tracking-wider text-slate-300">
                    Lokasi Sandar / Area Bongkar
                  </label>
                  <input
                    type="text"
                    value={draft.lokasiSandarBongkar}
                    onChange={(e) => updateDraftField('lokasiSandarBongkar', e.target.value)}
                    placeholder="Contoh: Jetty Baung / Stockpile BP 1"
                    className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-teal-400 rounded-md px-2.5 text-xs text-white placeholder:text-slate-500 outline-none"
                  />
                </div>
              </div>

              {/* Row 3: Nama Material & Estimasi Volume M3 */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-8 space-y-1">
                  <label className="block text-[10.5px] font-black uppercase tracking-wider text-slate-300">
                    Nama Material <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    list="rfi-material-list"
                    value={draft.namaMaterial}
                    onChange={(e) => updateDraftField('namaMaterial', e.target.value)}
                    placeholder="Pilih atau ketik nama material (misal Pasir Cor, Batu Split 1-2)..."
                    className="w-full h-9 bg-slate-900 border border-teal-500/50 focus:border-teal-400 rounded-md px-2.5 text-xs font-bold text-white placeholder:text-slate-500 outline-none"
                  />
                </div>
                <div className="sm:col-span-4 space-y-1">
                  <label className="block text-[10.5px] font-black uppercase tracking-wider text-slate-300">
                    Estimasi Volume (m³) <span className="text-rose-400">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={draft.estimasiVolumeM3}
                      onChange={(e) => updateDraftField('estimasiVolumeM3', e.target.value)}
                      placeholder="Contoh: 1500"
                      className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-teal-400 rounded-md pl-2.5 pr-10 text-xs font-mono font-black text-cyan-200 placeholder:text-slate-500 outline-none"
                    />
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono font-bold text-slate-400 pointer-events-none">
                      m³
                    </span>
                  </div>
                </div>
              </div>

              {/* Row 4: Pilihan Angkutan Truk / Kapal + Dynamic Transport Fields */}
              <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[10.5px] font-black uppercase tracking-wider text-slate-200">
                    Jenis Angkutan (Truk / Kapal) <span className="text-rose-400">*</span>
                  </label>
                  <div className="inline-flex rounded-lg bg-slate-950 p-1 border border-slate-700 gap-1">
                    <button
                      type="button"
                      onClick={() => handleTransportChange('TRUK')}
                      className={`px-3 py-1.5 rounded-md text-xs font-black uppercase inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                        draft.jenisAngkutan === 'TRUK'
                          ? 'bg-amber-600 text-white shadow'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Truck className="w-3.5 h-3.5" />
                      <span>Truk / Mobil</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTransportChange('KAPAL')}
                      className={`px-3 py-1.5 rounded-md text-xs font-black uppercase inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                        draft.jenisAngkutan === 'KAPAL'
                          ? 'bg-sky-600 text-white shadow'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Ship className="w-3.5 h-3.5" />
                      <span>Kapal / Tongkang</span>
                    </button>
                  </div>
                </div>

                {draft.jenisAngkutan === 'TRUK' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-[10.5px] font-bold uppercase tracking-wider text-amber-200">
                        Nomor Mobil / No. Polisi <span className="text-rose-400">*</span>
                      </label>
                      <input
                        type="text"
                        value={draft.nomorMobil}
                        onChange={(e) => updateDraftField('nomorMobil', e.target.value.toUpperCase())}
                        placeholder="Contoh: BG 8421 UB"
                        className="w-full h-9 bg-slate-950 border border-amber-500/40 focus:border-amber-400 rounded-md px-2.5 text-xs font-mono font-bold text-white placeholder:text-slate-500 outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10.5px] font-bold uppercase tracking-wider text-amber-200">
                        Nama Sopir
                      </label>
                      <input
                        type="text"
                        value={draft.namaSopirAtauKapten}
                        onChange={(e) => updateDraftField('namaSopirAtauKapten', e.target.value)}
                        placeholder="Contoh: Hendra Wijaya"
                        className="w-full h-9 bg-slate-950 border border-slate-700 focus:border-amber-400 rounded-md px-2.5 text-xs text-white placeholder:text-slate-500 outline-none"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="block text-[10.5px] font-bold uppercase tracking-wider text-sky-200 flex items-center gap-1">
                        <Ship className="w-3 h-3" />
                        <span>Nama Kapal / Tugboat</span>
                        <span className="text-rose-400">*</span>
                      </label>
                      <input
                        type="text"
                        value={draft.namaKapalTugboat}
                        onChange={(e) => updateDraftField('namaKapalTugboat', e.target.value)}
                        placeholder="Contoh: TB. Karya Bahari 02"
                        className="w-full h-9 bg-slate-950 border border-sky-500/40 focus:border-sky-400 rounded-md px-2.5 text-xs font-bold text-white placeholder:text-slate-500 outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10.5px] font-bold uppercase tracking-wider text-sky-200 flex items-center gap-1">
                        <Anchor className="w-3 h-3" />
                        <span>Nama Tongkang / Barge</span>
                      </label>
                      <input
                        type="text"
                        value={draft.namaTongkangBarge}
                        onChange={(e) => updateDraftField('namaTongkangBarge', e.target.value)}
                        placeholder="Contoh: BG. Nusantara 300"
                        className="w-full h-9 bg-slate-950 border border-sky-500/40 focus:border-sky-400 rounded-md px-2.5 text-xs font-bold text-white placeholder:text-slate-500 outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10.5px] font-bold uppercase tracking-wider text-sky-200">
                        Nama Kapten / Nahkoda
                      </label>
                      <input
                        type="text"
                        value={draft.namaSopirAtauKapten}
                        onChange={(e) => updateDraftField('namaSopirAtauKapten', e.target.value)}
                        placeholder="Contoh: Capt. Arman"
                        className="w-full h-9 bg-slate-950 border border-slate-700 focus:border-sky-400 rounded-md px-2.5 text-xs text-white placeholder:text-slate-500 outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Catatan Pengajuan */}
              <div className="space-y-1">
                <label className="block text-[10.5px] font-black uppercase tracking-wider text-slate-300">
                  Catatan Pengajuan (Opsional)
                </label>
                <input
                  type="text"
                  value={draft.catatanPengajuan}
                  onChange={(e) => updateDraftField('catatanPengajuan', e.target.value)}
                  placeholder="Contoh: Kapal sudah sandar di Jetty, mohon inspeksi bersama sebelum bongkar..."
                  className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-teal-400 rounded-md px-2.5 text-xs text-white placeholder:text-slate-500 outline-none"
                />
              </div>
            </div>

            {/* ===============================================================
                BAGIAN 2 (BAWAH): HASIL RFI (INSPEKSI LAB / LAPANGAN & STATUS)
            =============================================================== */}
            <div className="bg-slate-950/70 border border-teal-500/35 rounded-xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-black flex items-center justify-center">
                    2
                  </span>
                  <div>
                    <h3 className="text-xs font-black uppercase tracking-wider text-emerald-200">
                      Hasil RFI (Pemeriksaan Kualitas Material)
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Seluruh parameter pengujian wajib diisi sebelum memilih status Diterima / Ditolak
                    </p>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[10.5px] font-mono font-black border shrink-0 ${
                    allTestParamsFilled
                      ? 'bg-emerald-950/70 border-emerald-400/60 text-emerald-200'
                      : showMissingParamErrors
                      ? 'bg-rose-950/70 border-rose-400/60 text-rose-200'
                      : 'bg-amber-950/60 border-amber-400/50 text-amber-200'
                  }`}
                >
                  {filledTestParamCount}/{REQUIRED_RFI_TEST_PARAMS.length} PARAMETER TES TERISI
                </span>
              </div>

              {/* Core Requested Parameters: Kadar Lumpur, Kadar Organik, Zona Pasir */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block text-[10.5px] font-black uppercase tracking-wider text-teal-200">
                    Kadar Lumpur (%) <span className="text-rose-400">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="decimal"
                      value={draft.hasilRfi.kadarLumpurPersen}
                      onChange={(e) => updateHasilField('kadarLumpurPersen', e.target.value)}
                      placeholder="Contoh: 2.5"
                      className={`w-full h-9 rounded-md pl-2.5 pr-8 text-xs font-mono font-bold text-white placeholder:text-slate-500 outline-none border ${
                        isMissingParam('kadarLumpurPersen')
                          ? 'bg-rose-950/30 border-rose-500 ring-1 ring-rose-500/40'
                          : 'bg-slate-900 border-teal-500/40 focus:border-teal-400'
                      }`}
                    />
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-slate-400">
                      %
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-500">Acuan SNI: Pasir ≤ 5%, Batu Split ≤ 1%</p>
                </div>

                <div className="space-y-1">
                  <label className="block text-[10.5px] font-black uppercase tracking-wider text-teal-200">
                    Kadar Organik <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    list="rfi-organik-list"
                    value={draft.hasilRfi.kadarOrganik}
                    onChange={(e) => updateHasilField('kadarOrganik', e.target.value)}
                    placeholder="No. 1 (Jernih) s/d No. 5..."
                    className={`w-full h-9 rounded-md px-2.5 text-xs text-white placeholder:text-slate-500 outline-none border ${
                      isMissingParam('kadarOrganik')
                        ? 'bg-rose-950/30 border-rose-500 ring-1 ring-rose-500/40'
                        : 'bg-slate-900 border-teal-500/40 focus:border-teal-400'
                    }`}
                  />
                  <p className="text-[10px] text-slate-500">Skala warna larutan NaOH (Gardner No. 1–3 lulus)</p>
                </div>

                <div className="space-y-1">
                  <label className="block text-[10.5px] font-black uppercase tracking-wider text-teal-200">
                    Zona Pasir <span className="text-rose-400">*</span>
                  </label>
                  <select
                    value={draft.hasilRfi.zonaPasir}
                    onChange={(e) => updateHasilField('zonaPasir', e.target.value)}
                    className={`w-full h-9 rounded-md px-2.5 text-xs text-white outline-none cursor-pointer border ${
                      isMissingParam('zonaPasir')
                        ? 'bg-rose-950/30 border-rose-500 ring-1 ring-rose-500/40'
                        : 'bg-slate-900 border-teal-500/40 focus:border-teal-400'
                    }`}
                  >
                    <option value="">-- Pilih Zona Pasir --</option>
                    {RFI_ZONA_PASIR_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                  <p className="text-[10px] text-slate-500">Gradasi agregat halus (Zona 1–4 / N/A untuk batu)</p>
                </div>
              </div>

              {/* Parameter Tambahan QC Ready-Mix */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-300">
                    Kadar Air / Moisture (%) <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={draft.hasilRfi.kadarAirPersen}
                    onChange={(e) => updateHasilField('kadarAirPersen', e.target.value)}
                    placeholder="Contoh: 4.2"
                    className={`w-full h-9 rounded-md px-2.5 text-xs font-mono text-white placeholder:text-slate-500 outline-none border ${
                      isMissingParam('kadarAirPersen')
                        ? 'bg-rose-950/30 border-rose-500 ring-1 ring-rose-500/40'
                        : 'bg-slate-900 border-slate-700 focus:border-teal-400'
                    }`}
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-300">
                    Berat Jenis SSD (gr/cm³) <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={draft.hasilRfi.beratJenisSsd}
                    onChange={(e) => updateHasilField('beratJenisSsd', e.target.value)}
                    placeholder="Contoh: 2.63"
                    className={`w-full h-9 rounded-md px-2.5 text-xs font-mono text-white placeholder:text-slate-500 outline-none border ${
                      isMissingParam('beratJenisSsd')
                        ? 'bg-rose-950/30 border-rose-500 ring-1 ring-rose-500/40'
                        : 'bg-slate-900 border-slate-700 focus:border-teal-400'
                    }`}
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-300">
                    Penyerapan Air (%) <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={draft.hasilRfi.penyerapanAirPersen}
                    onChange={(e) => updateHasilField('penyerapanAirPersen', e.target.value)}
                    placeholder="Contoh: 1.8"
                    className={`w-full h-9 rounded-md px-2.5 text-xs font-mono text-white placeholder:text-slate-500 outline-none border ${
                      isMissingParam('penyerapanAirPersen')
                        ? 'bg-rose-950/30 border-rose-500 ring-1 ring-rose-500/40'
                        : 'bg-slate-900 border-slate-700 focus:border-teal-400'
                    }`}
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-300">
                    Keausan Los Angeles (%) <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    value={draft.hasilRfi.keausanLosAngelesPersen}
                    onChange={(e) => updateHasilField('keausanLosAngelesPersen', e.target.value)}
                    placeholder="Batu split ≤ 40% / N/A"
                    className={`w-full h-9 rounded-md px-2.5 text-xs font-mono text-white placeholder:text-slate-500 outline-none border ${
                      isMissingParam('keausanLosAngelesPersen')
                        ? 'bg-rose-950/30 border-rose-500 ring-1 ring-rose-500/40'
                        : 'bg-slate-900 border-slate-700 focus:border-teal-400'
                    }`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-300">
                    Gradasi / Ukuran Butir <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    list="rfi-gradasi-list"
                    value={draft.hasilRfi.gradasiUkuranButir}
                    onChange={(e) => updateHasilField('gradasiUkuranButir', e.target.value)}
                    placeholder="Pilih atau ketik hasil uji ayakan / gradasi..."
                    className={`w-full h-9 rounded-md px-2.5 text-xs text-white placeholder:text-slate-500 outline-none border ${
                      isMissingParam('gradasiUkuranButir')
                        ? 'bg-rose-950/30 border-rose-500 ring-1 ring-rose-500/40'
                        : 'bg-slate-900 border-slate-700 focus:border-teal-400'
                    }`}
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-300">
                    Visual &amp; Kebersihan Material <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    list="rfi-kebersihan-list"
                    value={draft.hasilRfi.kebersihanVisual}
                    onChange={(e) => updateHasilField('kebersihanVisual', e.target.value)}
                    placeholder="Contoh: Bersih, bebas tanah liat, sampah & cangkang"
                    className={`w-full h-9 rounded-md px-2.5 text-xs text-white placeholder:text-slate-500 outline-none border ${
                      isMissingParam('kebersihanVisual')
                        ? 'bg-rose-950/30 border-rose-500 ring-1 ring-rose-500/40'
                        : 'bg-slate-900 border-slate-700 focus:border-teal-400'
                    }`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-300">
                    Tgl Inspeksi
                  </label>
                  <input
                    type="date"
                    value={draft.hasilRfi.tanggalInspeksi}
                    onChange={(e) => updateHasilField('tanggalInspeksi', e.target.value)}
                    className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-teal-400 rounded-md px-2.5 text-xs font-mono text-white outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-300">
                    Jam Inspeksi
                  </label>
                  <input
                    type="time"
                    value={draft.hasilRfi.jamInspeksi}
                    onChange={(e) => updateHasilField('jamInspeksi', e.target.value)}
                    className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-teal-400 rounded-md px-2.5 text-xs font-mono text-white outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-300">
                    Pemeriksa QC
                  </label>
                  <input
                    type="text"
                    value={draft.hasilRfi.pemeriksaQc}
                    onChange={(e) => updateHasilField('pemeriksaQc', e.target.value)}
                    placeholder="Nama petugas QC"
                    className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-teal-400 rounded-md px-2.5 text-xs text-white placeholder:text-slate-500 outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-300">
                    Perwakilan Owner / MK
                  </label>
                  <input
                    type="text"
                    value={draft.hasilRfi.perwakilanOwner}
                    onChange={(e) => updateHasilField('perwakilanOwner', e.target.value)}
                    placeholder="Nama saksi pemilik proyek"
                    className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-teal-400 rounded-md px-2.5 text-xs text-white placeholder:text-slate-500 outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-300">
                  Catatan / Rekomendasi Hasil RFI
                </label>
                <textarea
                  rows={2}
                  value={draft.hasilRfi.catatanHasil}
                  onChange={(e) => updateHasilField('catatanHasil', e.target.value)}
                  placeholder="Contoh: Material memenuhi spesifikasi teknis beton struktural, diizinkan bongkar ke stockpile..."
                  className="w-full bg-slate-900 border border-slate-700 focus:border-teal-400 rounded-md px-2.5 py-2 text-xs text-white placeholder:text-slate-500 outline-none resize-y"
                />
              </div>

              {/* STATUS HASIL RFI: MENUNGGU / DITERIMA / DITOLAK */}
              <div className="pt-2 border-t border-slate-800 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-[11px] font-black uppercase tracking-wider text-slate-200">
                    Status Keputusan Hasil RFI <span className="text-rose-400">*</span>
                  </label>
                  {!allTestParamsFilled && (
                    <span className="text-[10.5px] text-amber-300/90 inline-flex items-center gap-1">
                      <Lock className="w-3 h-3 shrink-0" />
                      <span>
                        Lengkapi semua {REQUIRED_RFI_TEST_PARAMS.length} parameter tes untuk memilih Diterima / Ditolak
                      </span>
                    </span>
                  )}
                </div>

                {showMissingParamErrors && !allTestParamsFilled && (
                  <div className="rounded-lg bg-rose-950/50 border border-rose-500/60 px-3 py-2 text-xs text-rose-200 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-rose-100">
                        Parameter tes belum lengkap ({missingTestParams.length} field wajib diisi):
                      </div>
                      <div className="text-[11px] text-rose-200/90 mt-0.5">
                        {missingTestParams.map((p) => p.label).join(' • ')}
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleSelectRfiStatus('MENUNGGU')}
                    className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                      draft.hasilRfi.status === 'MENUNGGU'
                        ? 'bg-amber-500/20 border-amber-400 text-white shadow-[0_0_14px_rgba(245,158,11,0.2)]'
                        : 'bg-slate-900/70 border-slate-700 text-slate-400 hover:border-slate-500'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-black uppercase text-amber-300">
                      <Clock className="w-4 h-4 shrink-0" />
                      <span>Menunggu Inspeksi</span>
                    </div>
                    <p className="text-[10.5px] text-slate-400 mt-1">
                      RFI sudah diajukan, menunggu pemeriksaan bersama.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectRfiStatus('DITERIMA')}
                    className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                      draft.hasilRfi.status === 'DITERIMA'
                        ? 'bg-emerald-500/20 border-emerald-400 text-white shadow-[0_0_16px_rgba(16,185,129,0.25)]'
                        : allTestParamsFilled
                        ? 'bg-slate-900/70 border-slate-700 text-slate-400 hover:border-emerald-500/60'
                        : 'bg-slate-900/40 border-slate-800 text-slate-500 opacity-75 hover:opacity-100 hover:border-amber-500/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 text-xs font-black uppercase text-emerald-300">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>Diterima (Lulus)</span>
                      </div>
                      {!allTestParamsFilled && draft.hasilRfi.status !== 'DITERIMA' && (
                        <Lock className="w-3.5 h-3.5 text-amber-400/80 shrink-0" />
                      )}
                    </div>
                    <p className="text-[10.5px] text-slate-400 mt-1">
                      Material memenuhi syarat spesifikasi, boleh dibongkar.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectRfiStatus('DITOLAK')}
                    className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                      draft.hasilRfi.status === 'DITOLAK'
                        ? 'bg-rose-500/20 border-rose-400 text-white shadow-[0_0_16px_rgba(244,63,94,0.25)]'
                        : allTestParamsFilled
                        ? 'bg-slate-900/70 border-slate-700 text-slate-400 hover:border-rose-500/60'
                        : 'bg-slate-900/40 border-slate-800 text-slate-500 opacity-75 hover:opacity-100 hover:border-amber-500/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 text-xs font-black uppercase text-rose-300">
                        <XCircle className="w-4 h-4 shrink-0" />
                        <span>Ditolak</span>
                      </div>
                      {!allTestParamsFilled && draft.hasilRfi.status !== 'DITOLAK' && (
                        <Lock className="w-3.5 h-3.5 text-amber-400/80 shrink-0" />
                      )}
                    </div>
                    <p className="text-[10.5px] text-slate-400 mt-1">
                      Tidak memenuhi syarat mutu, material ditolak bongkar.
                    </p>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
