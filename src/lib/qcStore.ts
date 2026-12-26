// Persistent store for Kepala QC workspace:
// 1. Sample QC entries (Jumlah Sample pcs & Pembuat Sample) linked to Jadwal dan Realisasi rows
// 2. Pengajuan RFI (Request For Inspection) & Hasil Inspeksi Material Masuk

export interface QcRealisasiSampleEntry {
  jumlahSamplePcs: string; // angka pcs (disimpan sebagai string agar input halus)
  pembuatSample: string;   // boleh lebih dari 1 nama (dipisahkan koma, misal: "Budi, Andi, Roni")
  updatedAt?: string;
}

// Keyed by operationalDate (YYYY-MM-DD) -> ConsolidatedSheetRow.key -> QcRealisasiSampleEntry
export type QcRealisasiSamplesMap = Record<string, Record<string, QcRealisasiSampleEntry>>;

export type RfiTransportType = 'TRUK' | 'KAPAL';
export type RfiResultStatus = 'MENUNGGU' | 'DITERIMA' | 'DITOLAK';

export interface RfiInspectionResult {
  kadarLumpurPersen: string;       // % kadar lumpur (SNI pasir <= 5%, batu split <= 1%)
  kadarOrganik: string;            // Skala Gardner No. 1 - No. 5 / status visual
  zonaPasir: string;               // Zona 1 - 4 atau N/A untuk batu split
  kadarAirPersen: string;          // % kadar air / moisture content
  beratJenisSsd: string;           // Specific Gravity SSD (gr/cm³)
  penyerapanAirPersen: string;     // % penyerapan air / absorption
  gradasiUkuranButir: string;      // Gradasi / ukuran butir maksimum
  keausanLosAngelesPersen: string; // % keausan Los Angeles (khusus batu split)
  kebersihanVisual: string;        // Bebas tanah liat, sampah, cangkang, minyak, dll.
  tanggalInspeksi: string;         // YYYY-MM-DD
  jamInspeksi: string;             // HH:mm
  pemeriksaQc: string;             // Nama petugas / tim QC pemeriksa
  perwakilanOwner: string;         // Nama pengawas / pemilik proyek yang menyaksikan
  catatanHasil: string;            // Catatan teknis / alasan diterima atau ditolak
  status: RfiResultStatus;         // 'MENUNGGU' | 'DITERIMA' | 'DITOLAK'
}

export interface QcRfiRecord {
  id: string;
  noRfi: string;
  tanggalPengajuan: string;        // YYYY-MM-DD
  jamPengajuan: string;            // HH:mm
  kepadaOwner: string;             // Pemilik Proyek / Konsultan Pengawas
  namaSupplier: string;            // Nama Supplier / Quarry
  lokasiSandarBongkar: string;     // Jetty / Dermaga / Stockpile / Area Bongkar
  namaMaterial: string;            // Pasir Cor, Batu Split 1-2, Batu Split 2-3, dll.
  jenisAngkutan: RfiTransportType; // 'TRUK' | 'KAPAL'
  nomorMobil: string;              // Jika TRUK: Nomor Polisi / No. Mobil
  namaKapalTugboat: string;        // Jika KAPAL: Nama Kapal / Tugboat
  namaTongkangBarge: string;       // Jika KAPAL: Nama Tongkang / Barge
  namaSopirAtauKapten: string;     // Nama Sopir (Truk) atau Nama Kapten / Nahkoda (Kapal)
  estimasiVolumeM3: string;        // Estimasi Volume (m³)
  catatanPengajuan: string;
  dibuatOleh: string;
  hasilRfi: RfiInspectionResult;
  createdAt: string;
  updatedAt: string;
}

export const RFI_MATERIAL_OPTIONS: string[] = [
  'Pasir Cor / Pasir Sungai',
  'Pasir Pasang / Pasir Halus',
  'Batu Split 1-2 (10-20 mm)',
  'Batu Split 2-3 (20-30 mm)',
  'Batu Split 3-5 (30-50 mm)',
  'Batu Screening / Abu Batu (0-5 mm)',
  'Semen Curah (OPC / PCC)',
  'Admixture / Bahan Tambah',
];

export const RFI_KADAR_ORGANIK_OPTIONS: string[] = [
  'No. 1 — Jernih (Lulus / Bebas Organik)',
  'No. 2 — Kuning Muda (Lulus)',
  'No. 3 — Kuning Tua / Batas Standar (Lulus Bersyarat)',
  'No. 4 — Coklat Muda (Tidak Lulus)',
  'No. 5 — Coklat Tua / Pekat (Tidak Lulus)',
  'N/A (Agregat Kasar / Non-Pasir)',
];

export const RFI_ZONA_PASIR_OPTIONS: string[] = [
  'Zona 1 — Pasir Kasar',
  'Zona 2 — Pasir Agak Kasar (Ideal Beton)',
  'Zona 3 — Pasir Agak Halus',
  'Zona 4 — Pasir Halus',
  'N/A — Bukan Pasir (Batu Split / Lainnya)',
];

export const RFI_GRADASI_OPTIONS: string[] = [
  'Sesuai Spesifikasi SNI (Well-Graded)',
  'Split 1-2 (10–20 mm) — Sesuai Gradasi',
  'Split 2-3 (20–30 mm) — Sesuai Gradasi',
  'Pasir 0–4.75 mm — Sesuai Gradasi',
  'Kurang Seragam / Terdapat Oversize',
  'Tidak Memenuhi Gradasi Spesifikasi',
];

export const RFI_KEBERSIHAN_OPTIONS: string[] = [
  'Bersih, bebas gumpalan tanah liat, sampah & bahan asing',
  'Cukup bersih, sedikit debu halus (masih dalam batas toleransi)',
  'Terdapat gumpalan lempung / cangkang / bahan organik',
  'Kotor / tercampur tanah & sampah (perlu pencucian / ditolak)',
];

const STORAGE_KEY_QC_REALISASI_SAMPLES = 'lisa_qc_realisasi_samples_v1';
const STORAGE_KEY_QC_RFI_RECORDS = 'lisa_qc_rfi_records_v1';

export function parseSamplePcsNumber(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.trim().replace(',', '.');
  const num = parseFloat(cleaned);
  return Number.isFinite(num) && num > 0 ? Math.round(num * 100) / 100 : 0;
}

export function parsePembuatSampleNames(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function loadQcRealisasiSamplesMap(): QcRealisasiSamplesMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_QC_REALISASI_SAMPLES);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: QcRealisasiSamplesMap = {};
    for (const [dateKey, dayMap] of Object.entries(parsed as Record<string, unknown>)) {
      if (!dayMap || typeof dayMap !== 'object' || Array.isArray(dayMap)) continue;
      const cleanDay: Record<string, QcRealisasiSampleEntry> = {};
      for (const [rowKey, entry] of Object.entries(dayMap as Record<string, unknown>)) {
        if (!entry || typeof entry !== 'object') continue;
        const e = entry as Record<string, unknown>;
        cleanDay[rowKey] = {
          jumlahSamplePcs: typeof e.jumlahSamplePcs === 'string' ? e.jumlahSamplePcs : '',
          pembuatSample: typeof e.pembuatSample === 'string' ? e.pembuatSample : '',
          updatedAt: typeof e.updatedAt === 'string' ? e.updatedAt : undefined,
        };
      }
      clean[dateKey] = cleanDay;
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveQcRealisasiSamplesMap(map: QcRealisasiSamplesMap): void {
  try {
    localStorage.setItem(STORAGE_KEY_QC_REALISASI_SAMPLES, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function createEmptyRfiInspectionResult(
  dateIso: string,
  inspectorName: string
): RfiInspectionResult {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return {
    kadarLumpurPersen: '',
    kadarOrganik: '',
    zonaPasir: '',
    kadarAirPersen: '',
    beratJenisSsd: '',
    penyerapanAirPersen: '',
    gradasiUkuranButir: '',
    keausanLosAngelesPersen: '',
    kebersihanVisual: '',
    tanggalInspeksi: dateIso,
    jamInspeksi: `${hh}:${mm}`,
    pemeriksaQc: inspectorName,
    perwakilanOwner: '',
    catatanHasil: '',
    status: 'MENUNGGU',
  };
}

export function generateNextRfiNumber(existing: QcRfiRecord[], dateIso: string): string {
  const compactDate = dateIso.replace(/-/g, '');
  const prefix = `RFI-QC/${compactDate}/`;
  let maxSeq = 0;
  for (const r of existing) {
    if (r.noRfi.startsWith(prefix)) {
      const tail = parseInt(r.noRfi.slice(prefix.length), 10);
      if (Number.isFinite(tail) && tail > maxSeq) maxSeq = tail;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

export function createEmptyQcRfiRecord(
  existing: QcRfiRecord[],
  dateIso: string,
  creatorName: string
): QcRfiRecord {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const nowIso = now.toISOString();
  return {
    id: `RFI-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
    noRfi: generateNextRfiNumber(existing, dateIso),
    tanggalPengajuan: dateIso,
    jamPengajuan: `${hh}:${mm}`,
    kepadaOwner: '',
    namaSupplier: '',
    lokasiSandarBongkar: '',
    namaMaterial: RFI_MATERIAL_OPTIONS[0],
    jenisAngkutan: 'KAPAL',
    nomorMobil: '',
    namaKapalTugboat: '',
    namaTongkangBarge: '',
    namaSopirAtauKapten: '',
    estimasiVolumeM3: '',
    catatanPengajuan: '',
    dibuatOleh: creatorName,
    hasilRfi: createEmptyRfiInspectionResult(dateIso, creatorName),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function loadQcRfiRecords(): QcRfiRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_QC_RFI_RECORDS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((r) => r && typeof r.id === 'string' && typeof r.noRfi === 'string')
      .map((r) => {
        const hasil = (r.hasilRfi && typeof r.hasilRfi === 'object' ? r.hasilRfi : {}) as Partial<RfiInspectionResult>;
        const status: RfiResultStatus =
          hasil.status === 'DITERIMA' || hasil.status === 'DITOLAK' ? hasil.status : 'MENUNGGU';
        const jenisAngkutan: RfiTransportType = r.jenisAngkutan === 'TRUK' ? 'TRUK' : 'KAPAL';
        return {
          id: r.id,
          noRfi: String(r.noRfi || ''),
          tanggalPengajuan: String(r.tanggalPengajuan || ''),
          jamPengajuan: String(r.jamPengajuan || ''),
          kepadaOwner: String(r.kepadaOwner || ''),
          namaSupplier: String(r.namaSupplier || ''),
          lokasiSandarBongkar: String(r.lokasiSandarBongkar || ''),
          namaMaterial: String(r.namaMaterial || ''),
          jenisAngkutan,
          nomorMobil: String(r.nomorMobil || ''),
          namaKapalTugboat: String(r.namaKapalTugboat || ''),
          namaTongkangBarge: String(r.namaTongkangBarge || ''),
          namaSopirAtauKapten: String(r.namaSopirAtauKapten || ''),
          estimasiVolumeM3: String(r.estimasiVolumeM3 || ''),
          catatanPengajuan: String(r.catatanPengajuan || ''),
          dibuatOleh: String(r.dibuatOleh || ''),
          hasilRfi: {
            kadarLumpurPersen: String(hasil.kadarLumpurPersen || ''),
            kadarOrganik: String(hasil.kadarOrganik || ''),
            zonaPasir: String(hasil.zonaPasir || ''),
            kadarAirPersen: String(hasil.kadarAirPersen || ''),
            beratJenisSsd: String(hasil.beratJenisSsd || ''),
            penyerapanAirPersen: String(hasil.penyerapanAirPersen || ''),
            gradasiUkuranButir: String(hasil.gradasiUkuranButir || ''),
            keausanLosAngelesPersen: String(hasil.keausanLosAngelesPersen || ''),
            kebersihanVisual: String(hasil.kebersihanVisual || ''),
            tanggalInspeksi: String(hasil.tanggalInspeksi || r.tanggalPengajuan || ''),
            jamInspeksi: String(hasil.jamInspeksi || ''),
            pemeriksaQc: String(hasil.pemeriksaQc || ''),
            perwakilanOwner: String(hasil.perwakilanOwner || ''),
            catatanHasil: String(hasil.catatanHasil || ''),
            status,
          },
          createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString(),
          updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : new Date().toISOString(),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [];
  }
}

export function saveQcRfiRecords(records: QcRfiRecord[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_QC_RFI_RECORDS, JSON.stringify(records));
  } catch {
    // ignore storage errors
  }
}

// ============================================================================
// 3. SLUMP & SAMPLE QC (TERINTEGRASI DENGAN LOKASI COR TICKETING & ANDROID QC)
// ============================================================================

export type QcSampleSpecimenType = 'SILINDER_15x30' | 'KUBUS_15x15' | 'BALOK_FLEXURAL';
export type QcSlumpEvaluation = 'MASUK_SPEK' | 'BATAS_TOLERANSI' | 'TIDAK_SESUAI';
export type QcReportSource = 'ANDROID_QC' | 'INPUT_QC_WEB';

export interface QcPhotoAttachment {
  id: string;
  dataUrl: string;
  fileName: string;
  capturedAt: string; // ISO timestamp
  caption?: string;
}

export interface QcSlumpSampleReport {
  id: string;
  operationalDate: string;          // YYYY-MM-DD
  locationKey: string;              // Cocok dengan key baris Jadwal & Realisasi / Buka Jalur
  bukaJalurId?: string | null;
  branchName?: string;              // Nama cabang (cocok dengan filter multi-cabang Android)
  proyek: string;
  kontraktor: string;
  lokasiCor: string;
  mutuBeton: string;
  slumpTarget: string;              // Misal: "12 ± 2"
  batchingPlant: string;            // Misal: "BP 1"
  namaAnggotaQc: string;            // Nama anggota QC pembuat sample (wajib)
  qcUserUid?: string;               // Firebase Auth UID dari Android QC
  qcUserEmail?: string;             // Email Google anggota QC
  waktuPengambilan: string;         // HH:mm
  noTmAtauSuratJalan: string;       // Misal: "TM-04 / BG 8421 UB"
  slumpAktualCm: string;            // Nilai slump aktual dalam cm (misal: "12.5")
  statusSlump: QcSlumpEvaluation;
  suhuBetonC: string;               // Opsional, suhu beton segar (°C, acuan SNI <= 35°C)
  jenisBendaUji: QcSampleSpecimenType;
  jumlahSamplePcs: number;          // Wajib >= 1
  kodeSample: string;               // Kode / penomoran benda uji (misal: "K300-2312-01..06")
  rencanaUmurUji: string;           // Misal: "7, 14, 28 Hari"
  catatanLapangan: string;
  fotoSample: QcPhotoAttachment[];  // Wajib minimal 1 foto hasil pembuatan sample
  fotoSlump: QcPhotoAttachment[];   // Wajib minimal 1 foto hasil pengujian slump test
  source: QcReportSource;
  androidDeviceId?: string;
  createdAt: string;
  updatedAt: string;
  createdAtMillis?: number;
}

export const QC_SPECIMEN_TYPE_LABELS: Record<QcSampleSpecimenType, string> = {
  SILINDER_15x30: 'Silinder Ø15×30 cm',
  KUBUS_15x15: 'Kubus 15×15×15 cm',
  BALOK_FLEXURAL: 'Balok Flexural 15×15×60 cm',
};

export const QC_UMUR_UJI_PRESETS: string[] = [
  '7, 14, 28 Hari',
  '3, 7, 28 Hari',
  '7, 28 Hari',
  '14, 28 Hari',
  '28 Hari',
  '3, 7, 14, 28 Hari',
];

const STORAGE_KEY_QC_SLUMP_SAMPLE_REPORTS = 'lisa_qc_slump_sample_reports_v1';

/**
 * Evaluasi otomatis nilai slump aktual (cm) terhadap spesifikasi slump target (misal "12 ± 2" atau "10-14").
 */
export function evaluateSlumpAgainstTarget(
  slumpAktualRaw: string,
  slumpTargetRaw: string
): {
  status: QcSlumpEvaluation;
  minAllowed: number | null;
  maxAllowed: number | null;
  aktualValue: number | null;
} {
  const aktualNum = parseFloat(String(slumpAktualRaw || '').trim().replace(',', '.'));
  if (!Number.isFinite(aktualNum) || aktualNum <= 0) {
    return { status: 'MASUK_SPEK', minAllowed: null, maxAllowed: null, aktualValue: null };
  }

  const targetText = String(slumpTargetRaw || '').trim().replace(',', '.');
  // Pola "12 ± 2" atau "12 +/- 2" atau "12 +- 2"
  const plusMinusMatch = targetText.match(/(\d+(?:\.\d+)?)\s*(?:±|\+\/-|\+-)\s*(\d+(?:\.\d+)?)/);
  if (plusMinusMatch) {
    const center = parseFloat(plusMinusMatch[1]);
    const tol = parseFloat(plusMinusMatch[2]);
    if (Number.isFinite(center) && Number.isFinite(tol)) {
      const minAllowed = Math.max(0, center - tol);
      const maxAllowed = center + tol;
      if (aktualNum >= minAllowed && aktualNum <= maxAllowed) {
        return { status: 'MASUK_SPEK', minAllowed, maxAllowed, aktualValue: aktualNum };
      }
      if (aktualNum >= minAllowed - 1 && aktualNum <= maxAllowed + 1) {
        return { status: 'BATAS_TOLERANSI', minAllowed, maxAllowed, aktualValue: aktualNum };
      }
      return { status: 'TIDAK_SESUAI', minAllowed, maxAllowed, aktualValue: aktualNum };
    }
  }

  // Pola rentang "10 - 14" atau "10 s/d 14"
  const rangeMatch = targetText.match(/(\d+(?:\.\d+)?)\s*(?:-|s\/d|sd|to)\s*(\d+(?:\.\d+)?)/i);
  if (rangeMatch) {
    const minAllowed = parseFloat(rangeMatch[1]);
    const maxAllowed = parseFloat(rangeMatch[2]);
    if (Number.isFinite(minAllowed) && Number.isFinite(maxAllowed) && maxAllowed >= minAllowed) {
      if (aktualNum >= minAllowed && aktualNum <= maxAllowed) {
        return { status: 'MASUK_SPEK', minAllowed, maxAllowed, aktualValue: aktualNum };
      }
      if (aktualNum >= minAllowed - 1 && aktualNum <= maxAllowed + 1) {
        return { status: 'BATAS_TOLERANSI', minAllowed, maxAllowed, aktualValue: aktualNum };
      }
      return { status: 'TIDAK_SESUAI', minAllowed, maxAllowed, aktualValue: aktualNum };
    }
  }

  // Pola angka tunggal "12" (asumsi toleransi standar ±2 cm)
  const singleMatch = targetText.match(/(\d+(?:\.\d+)?)/);
  if (singleMatch) {
    const center = parseFloat(singleMatch[1]);
    if (Number.isFinite(center)) {
      const minAllowed = Math.max(0, center - 2);
      const maxAllowed = center + 2;
      if (aktualNum >= minAllowed && aktualNum <= maxAllowed) {
        return { status: 'MASUK_SPEK', minAllowed, maxAllowed, aktualValue: aktualNum };
      }
      return { status: 'TIDAK_SESUAI', minAllowed, maxAllowed, aktualValue: aktualNum };
    }
  }

  return { status: 'MASUK_SPEK', minAllowed: null, maxAllowed: null, aktualValue: aktualNum };
}

/**
 * Kompres foto unggahan ke JPEG ringan (max sisi 960px, kualitas 0.72)
 * agar hemat ruang penyimpanan lokal & cepat dikirim via jaringan LAN/Android.
 */
export function compressImageFileToDataUrl(
  file: File,
  maxDimension = 960,
  quality = 0.72
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) {
        reject(new Error('Data gambar kosong.'));
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(rawDataUrl);
      img.onload = () => {
        try {
          const { naturalWidth: w, naturalHeight: h } = img;
          if (!w || !h) {
            resolve(rawDataUrl);
            return;
          }
          let targetW = w;
          let targetH = h;
          if (w > maxDimension || h > maxDimension) {
            if (w >= h) {
              targetW = maxDimension;
              targetH = Math.round((h * maxDimension) / w);
            } else {
              targetH = maxDimension;
              targetW = Math.round((w * maxDimension) / h);
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawDataUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, targetW, targetH);
          const compressed = canvas.toDataURL('image/jpeg', quality);
          resolve(compressed.length < rawDataUrl.length ? compressed : rawDataUrl);
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

function sanitizePhotoList(raw: unknown): QcPhotoAttachment[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && typeof item === 'object' && typeof (item as QcPhotoAttachment).dataUrl === 'string')
    .map((item, idx) => {
      const p = item as Partial<QcPhotoAttachment>;
      return {
        id: typeof p.id === 'string' && p.id ? p.id : `PH-${Date.now()}-${idx}`,
        dataUrl: String(p.dataUrl || ''),
        fileName: typeof p.fileName === 'string' ? p.fileName : `foto-${idx + 1}.jpg`,
        capturedAt: typeof p.capturedAt === 'string' ? p.capturedAt : new Date().toISOString(),
        caption: typeof p.caption === 'string' ? p.caption : undefined,
      };
    })
    .filter((p) => Boolean(p.dataUrl));
}

export function sanitizeIncomingQcSlumpSampleReport(raw: unknown): QcSlumpSampleReport | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id.trim() || typeof r.locationKey !== 'string' || !r.locationKey.trim()) {
    return null;
  }
  const specimen: QcSampleSpecimenType =
    r.jenisBendaUji === 'KUBUS_15x15' || r.jenisBendaUji === 'BALOK_FLEXURAL'
      ? r.jenisBendaUji
      : 'SILINDER_15x30';
  const statusSlump: QcSlumpEvaluation =
    r.statusSlump === 'BATAS_TOLERANSI' || r.statusSlump === 'TIDAK_SESUAI'
      ? r.statusSlump
      : 'MASUK_SPEK';
  const source: QcReportSource = r.source === 'ANDROID_QC' ? 'ANDROID_QC' : 'INPUT_QC_WEB';
  const pcs = Number(r.jumlahSamplePcs);
  const createdMs = Number(r.createdAtMillis);

  return {
    id: String(r.id),
    operationalDate: String(r.operationalDate || ''),
    locationKey: String(r.locationKey),
    bukaJalurId: typeof r.bukaJalurId === 'string' ? r.bukaJalurId : null,
    branchName: typeof r.branchName === 'string' ? r.branchName : undefined,
    proyek: String(r.proyek || ''),
    kontraktor: String(r.kontraktor || ''),
    lokasiCor: String(r.lokasiCor || ''),
    mutuBeton: String(r.mutuBeton || ''),
    slumpTarget: String(r.slumpTarget || ''),
    batchingPlant: String(r.batchingPlant || ''),
    namaAnggotaQc: String(r.namaAnggotaQc || ''),
    qcUserUid: typeof r.qcUserUid === 'string' ? r.qcUserUid : undefined,
    qcUserEmail: typeof r.qcUserEmail === 'string' ? r.qcUserEmail : undefined,
    waktuPengambilan: String(r.waktuPengambilan || ''),
    noTmAtauSuratJalan: String(r.noTmAtauSuratJalan || ''),
    slumpAktualCm: String(r.slumpAktualCm || ''),
    statusSlump,
    suhuBetonC: String(r.suhuBetonC || ''),
    jenisBendaUji: specimen,
    jumlahSamplePcs: Number.isFinite(pcs) && pcs > 0 ? Math.round(pcs) : 0,
    kodeSample: String(r.kodeSample || ''),
    rencanaUmurUji: String(r.rencanaUmurUji || '7, 14, 28 Hari'),
    catatanLapangan: String(r.catatanLapangan || ''),
    fotoSample: sanitizePhotoList(r.fotoSample),
    fotoSlump: sanitizePhotoList(r.fotoSlump),
    source,
    androidDeviceId: typeof r.androidDeviceId === 'string' ? r.androidDeviceId : undefined,
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString(),
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : new Date().toISOString(),
    createdAtMillis: Number.isFinite(createdMs) && createdMs > 0 ? Math.floor(createdMs) : undefined,
  };
}

export function loadQcSlumpSampleReports(): QcSlumpSampleReport[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_QC_SLUMP_SAMPLE_REPORTS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => sanitizeIncomingQcSlumpSampleReport(item))
      .filter((r): r is QcSlumpSampleReport => r !== null)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [];
  }
}

export function saveQcSlumpSampleReports(reports: QcSlumpSampleReport[]): boolean {
  try {
    localStorage.setItem(STORAGE_KEY_QC_SLUMP_SAMPLE_REPORTS, JSON.stringify(reports));
    return true;
  } catch {
    return false;
  }
}

/**
 * Agregasi laporan anggota QC per locationKey pada satu tanggal
 * untuk otomatis mengisi kolom Jumlah Sample (pcs) & Pembuat Sample di Jadwal & Realisasi.
 */
export function aggregateQcSamplesForLocation(
  reports: QcSlumpSampleReport[],
  operationalDate: string,
  locationKey: string
): { totalPcs: number; pembuatNames: string[]; pembuatBreakdown: Array<{ nama: string; pcs: number }> } {
  const matched = reports.filter(
    (r) => r.operationalDate === operationalDate && r.locationKey === locationKey
  );
  let totalPcs = 0;
  const byMaker = new Map<string, { displayName: string; pcs: number }>();

  for (const r of matched) {
    const pcs = Math.max(0, Number(r.jumlahSamplePcs) || 0);
    totalPcs += pcs;
    const rawName = r.namaAnggotaQc.trim();
    if (rawName) {
      const normKey = rawName.toLowerCase();
      const existing = byMaker.get(normKey);
      if (existing) {
        existing.pcs += pcs;
      } else {
        byMaker.set(normKey, { displayName: rawName, pcs });
      }
    }
  }

  const pembuatBreakdown = Array.from(byMaker.values()).map((v) => ({
    nama: v.displayName,
    pcs: v.pcs,
  }));
  const pembuatNames = pembuatBreakdown.map((b) => b.nama);

  return { totalPcs, pembuatNames, pembuatBreakdown };
}

