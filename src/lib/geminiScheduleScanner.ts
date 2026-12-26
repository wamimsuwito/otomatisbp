import { MediaCorType, normalizeHmiMutuBeton } from './ticketingStore';

export type GeminiScannerModel =
  | 'gemini-2.5-flash-lite'
  | 'gemini-2.5-flash'
  | 'gemini-3.5-flash-lite'
  | 'gemini-2.0-flash';

export const DEFAULT_SCANNER_MODEL: GeminiScannerModel = 'gemini-2.5-flash-lite';

const FALLBACK_MODELS: GeminiScannerModel[] = [
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-3.5-flash-lite',
];

export interface GeminiScannerConfig {
  apiKey: string;
  model: GeminiScannerModel;
}

export interface PreparedScannerFile {
  base64Data: string;
  mimeType: string;
  previewUrl: string;
  kind: 'image' | 'pdf';
  sizeKb: number;
}

export interface ScannedJadwalItem {
  pelanggan: string;
  lokasi: string;
  mutuBeton: string;
  slump: string;
  volume: string;
  picLapangan: string;
  mediaCor: MediaCorType;
  catatan: string;
}

const STORAGE_KEY_GEMINI_CONFIG = 'lisa_ticketing_gemini_config_v1';

const getEnvFallbackApiKey = (): string => {
  try {
    const raw = typeof process !== 'undefined' ? process.env?.GEMINI_API_KEY : '';
    const trimmed = (raw || '').trim();
    if (!trimmed || trimmed === 'MY_GEMINI_API_KEY' || trimmed === 'undefined') {
      return '';
    }
    return trimmed;
  } catch {
    return '';
  }
};

export function loadGeminiScannerConfig(): GeminiScannerConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_GEMINI_CONFIG);
    if (raw) {
      const parsed = JSON.parse(raw);
      const savedModel = String(parsed?.model || '');
      const model: GeminiScannerModel =
        savedModel === 'gemini-2.5-flash-lite' ||
        savedModel === 'gemini-2.5-flash' ||
        savedModel === 'gemini-2.0-flash'
          ? (savedModel as GeminiScannerModel)
          : DEFAULT_SCANNER_MODEL;
      return {
        apiKey: typeof parsed?.apiKey === 'string' ? parsed.apiKey.trim() : '',
        model,
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    apiKey: '',
    model: DEFAULT_SCANNER_MODEL,
  };
}

export function saveGeminiScannerConfig(config: GeminiScannerConfig): void {
  try {
    localStorage.setItem(
      STORAGE_KEY_GEMINI_CONFIG,
      JSON.stringify({
        apiKey: config.apiKey.trim(),
        model: config.model,
      })
    );
  } catch {
    // ignore storage errors
  }
}

export function getEffectiveGeminiApiKey(config?: GeminiScannerConfig): {
  apiKey: string;
  source: 'local' | 'env' | 'none';
} {
  const cfg = config ?? loadGeminiScannerConfig();
  if (cfg.apiKey.trim()) {
    return { apiKey: cfg.apiKey.trim(), source: 'local' };
  }
  const envKey = getEnvFallbackApiKey();
  if (envKey) {
    return { apiKey: envKey, source: 'env' };
  }
  return { apiKey: '', source: 'none' };
}

/**
 * Menyiapkan file gambar (JPG/PNG/WEBP) atau dokumen PDF untuk dibaca AI.
 * - Gambar besar otomatis dikecilkan ke maks 1920px agar ringan namun tulisan tetap tajam.
 * - PDF dibaca langsung dalam format base64 application/pdf (maks 18 MB).
 */
export async function prepareDocumentForScanner(
  file: Blob,
  fileName = ''
): Promise<PreparedScannerFile> {
  const isPdf =
    file.type === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf');
  const sizeKb = Math.max(1, Math.round(file.size / 1024));

  if (isPdf) {
    if (file.size > 18 * 1024 * 1024) {
      throw new Error('Ukuran file PDF terlalu besar (maksimal 18 MB).');
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Gagal membaca file PDF.'));
      reader.readAsDataURL(file);
    });
    const commaIdx = dataUrl.indexOf(',');
    const base64Data = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
    const previewUrl = URL.createObjectURL(file);
    return {
      base64Data,
      mimeType: 'application/pdf',
      previewUrl,
      kind: 'pdf',
      sizeKb,
    };
  }

  // Image handling
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });

  return await new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxSide = 1920;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          const ratio = Math.min(maxSide / width, maxSide / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          const commaIdx = dataUrl.indexOf(',');
          resolve({
            base64Data: commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl,
            mimeType: file.type || 'image/jpeg',
            previewUrl: dataUrl,
            kind: 'image',
            sizeKb,
          });
          return;
        }

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const outMime = 'image/jpeg';
        const outDataUrl = canvas.toDataURL(outMime, 0.88);
        const commaIdx = outDataUrl.indexOf(',');
        resolve({
          base64Data: commaIdx >= 0 ? outDataUrl.slice(commaIdx + 1) : outDataUrl,
          mimeType: outMime,
          previewUrl: outDataUrl,
          kind: 'image',
          sizeKb,
        });
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Gagal memproses gambar.'));
      }
    };
    img.onerror = () => reject(new Error('Format file gambar tidak valid atau rusak.'));
    img.src = dataUrl;
  });
}

function normalizeMutuBeton(raw: unknown): string {
  return normalizeHmiMutuBeton(raw);
}

function normalizeSlump(raw: unknown): string {
  const text = String(raw ?? '').trim();
  if (!text || text === '-' || text.toLowerCase() === 'n/a') return '';
  const normalized = text
    .replace(/\+\s*\/?\s*-/g, '±')
    .replace(/\s*±\s*/g, ' ± ')
    .replace(/\s*cm$/i, '')
    .trim();
  if (/^\d{1,2}$/.test(normalized)) {
    return `${normalized} ± 2`;
  }
  return normalized;
}

function normalizeVolume(raw: unknown): string {
  const text = String(raw ?? '')
    .trim()
    .replace(/,/g, '.')
    .replace(/[^0-9.]/g, '');
  const num = parseFloat(text);
  if (!Number.isFinite(num) || num <= 0) return '';
  return String(Math.round(num * 100) / 100);
}

function normalizeMediaCor(raw: unknown): MediaCorType {
  const text = String(raw ?? '')
    .trim()
    .toUpperCase();
  if (
    text === 'CP' ||
    text.includes('PUMP') ||
    text.includes('POMPA') ||
    text.includes('BOOM') ||
    text.includes('KODOK')
  ) {
    return 'CP';
  }
  return 'M';
}

export async function scanSchedulePhotoWithGemini(params: {
  base64Data: string;
  mimeType: string;
  apiKey: string;
  model: GeminiScannerModel;
  extraInstruction?: string;
}): Promise<ScannedJadwalItem[]> {
  const { base64Data, mimeType, apiKey, model, extraInstruction } = params;
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    throw new Error('Kunci akses belum diisi. Silakan masukkan kunci akses di menu pengaturan terlebih dahulu.');
  }

  const promptLines = [
    'Anda adalah asisten admin ticketing batching plant beton ready-mix di Indonesia (misal format "REQUEST CONCRETE" / daftar permintaan pengecoran dari kontraktor).',
    'Tugas Anda: baca gambar foto atau dokumen PDF tabel / catatan request pengecoran ini dan AMBIL HANYA kolom yang diperlukan untuk tabel "Jadwal Hari Ini".',
    '',
    'ATURAN PEMETAAN KOLOM YANG WAJIB DIIKUTI:',
    '1. pelanggan: ambil dari kolom "Contractor" / "Kontraktor" / "Pelanggan" / "Customer" (contoh: "CSK", "MSM", "MCC 19"). JANGAN mengambil judul dokumen (misal "PT. FARIKA") atau kolom "Project Name" (misal "OKI #3 Paper") sebagai pelanggan jika sudah ada kolom Contractor.',
    '2. lokasi: ambil dari kolom "Description" / "Lokasi" / "Area" / "Pekerjaan" (contoh: "Pipe Bridge (Pierhead PH13a Layout 8)", "PM#2 Building (Tank T-1020)"). Jangan menggabungkan Project Name ke sini kecuali memang tidak ada kolom Description/Lokasi.',
    '3. mutuBeton: ambil dari kolom "Design Strength" / "Design Strengh" / "Mutu" / "Grade" dan TULIS TANPA TANDA STRIP "-" agar langsung cocok dengan standar HMI Operator (contoh: jika tertulis "K-350" tulis "K350", "K-300" tulis "K300", "K-125" tulis "K125", "FC-25" tulis "FC25", "B-0" tulis "B0"). Jika tidak ada di dokumen, kosongkan "".',
    '4. slump: ambil HANYA jika memang tertulis di dokumen (misal "12 ± 2" atau "10"). JIKA TIDAK ADA kolom/tulisan Slump di dokumen, WAJIB isi string kosong "" (JANGAN mengarang nilai sendiri).',
    '5. volume: ambil angka dari kolom "Volume Request" / "Volume" saja (dalam m³, tanpa satuan; ubah koma desimal seperti "10,5" menjadi "10.5"). ABAIKAN kolom "Actual" dan ABAIKAN baris "TOTAL".',
    '6. picLapangan: ambil dari kolom "PIC/Supervisor" / "PIC" / "Supervisor" / "Pengawas" (contoh: "Agus D", "Isna S", "Yohanes B", "Nani S"). Jika kosong, isi "".',
    '7. mediaCor: ambil dari kolom "Remarks" / "Media Cor" / "Metode". Isi WAJIB "CP" jika tertulis CP / Concrete Pump / Pompa / Long Boom / Mini Pump; isi "M" jika tertulis Manual / M / Talang / Bucket / Crane / tidak memakai pompa.',
    '8. catatan: kosongkan "" jika data terbaca jelas. Isi catatan singkat bahasa Indonesia hanya jika ada teks yang buram/meragukan.',
    '',
    'YANG WAJIB DIABAIKAN (JANGAN DIMASUKKAN):',
    '- Abaikan baris "TOTAL" / "JUMLAH" / subtotal di bagian bawah tabel.',
    '- Abaikan baris kosong pemisah di antara nomor urut.',
    '- Abaikan kolom yang tidak diperlukan seperti "Project Name", "Request Date" / Tanggal, dan kolom "Actual".',
    '- Pertahankan urutan baris sesuai nomor urut (No 1, 2, 3, dst.) dari atas ke bawah.',
  ];

  if (extraInstruction && extraInstruction.trim()) {
    promptLines.push(`Catatan tambahan dari Admin: ${extraInstruction.trim()}`);
  }

  const requestBody = {
    contents: [
      {
        role: 'user',
        parts: [
          { text: promptLines.join('\n') },
          {
            inline_data: {
              mime_type: mimeType,
              data: base64Data,
            },
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.05,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          items: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                pelanggan: { type: 'STRING' },
                lokasi: { type: 'STRING' },
                mutuBeton: { type: 'STRING' },
                slump: { type: 'STRING' },
                volume: { type: 'STRING' },
                picLapangan: { type: 'STRING' },
                mediaCor: { type: 'STRING', enum: ['CP', 'M'] },
                catatan: { type: 'STRING' },
              },
              required: [
                'pelanggan',
                'lokasi',
                'mutuBeton',
                'slump',
                'volume',
                'picLapangan',
                'mediaCor',
                'catatan',
              ],
            },
          },
        },
        required: ['items'],
      },
    },
  };

  // Susun daftar jalur pembacaan otomatis (utama + cadangan) jika terjadi 503/5xx/429/404
  const candidateModels: GeminiScannerModel[] = [
    model,
    ...FALLBACK_MODELS.filter((m) => m !== model),
  ];

  const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

  interface CallAttemptResult {
    ok: boolean;
    json?: Record<string, unknown>;
    status: number;
    retryable: boolean;
    message: string;
  }

  const tryCallModel = async (
    targetModel: GeminiScannerModel
  ): Promise<CallAttemptResult> => {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      targetModel
    )}:generateContent?key=${encodeURIComponent(cleanKey)}`;

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 45000);
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });
    } catch (err) {
      window.clearTimeout(timeoutId);
      const isAbort = err instanceof Error && err.name === 'AbortError';
      return {
        ok: false,
        status: isAbort ? 504 : 0,
        retryable: true,
        message: isAbort
          ? 'Waktu tunggu server habis. Coba baca ulang beberapa detik lagi.'
          : 'Tidak bisa terhubung ke server pembacaan. Pastikan komputer Admin Ticketing sedang terhubung ke internet.',
      };
    }
    window.clearTimeout(timeoutId);

    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (res.ok && json) {
      return { ok: true, json, status: res.status, retryable: false, message: '' };
    }

    if (res.status === 400 || res.status === 401 || res.status === 403) {
      return {
        ok: false,
        status: res.status,
        retryable: false,
        message: `Kunci akses tidak valid atau ditolak (Kode ${res.status}). Periksa kembali kunci akses Anda di pengaturan.`,
      };
    }

    if (res.status === 404) {
      return {
        ok: false,
        status: 404,
        retryable: true,
        message: 'Layanan pembacaan sementara tidak tersedia. Silakan coba kembali.',
      };
    }

    if (res.status === 429) {
      return {
        ok: false,
        status: 429,
        retryable: true,
        message: 'Batas pemakaian sementara penuh (Kode 429). Tunggu beberapa detik lalu coba baca ulang.',
      };
    }

    if (res.status === 500 || res.status === 502 || res.status === 503 || res.status === 504) {
      return {
        ok: false,
        status: res.status,
        retryable: true,
        message: `Server pembacaan sedang padat/sibuk sementara (Kode ${res.status}) — bukan kendala koneksi internet Anda. Tunggu beberapa detik lalu klik baca ulang.`,
      };
    }

    return {
      ok: false,
      status: res.status,
      retryable: false,
      message: `Gagal memproses file (Kode ${res.status}). Silakan coba ulang atau cek file yang diunggah.`,
    };
  };

  let finalJson: Record<string, unknown> | null = null;
  let lastErrorMessage = 'Gagal memproses file.';
  let sawNetworkErrorOnly = true;

  // Pass 1: coba seluruh jalur model (utama → cadangan 1 → cadangan 2 → dst.) secara otomatis
  for (let i = 0; i < candidateModels.length; i++) {
    const attempt = await tryCallModel(candidateModels[i]);
    if (attempt.ok && attempt.json) {
      finalJson = attempt.json;
      break;
    }
    if (attempt.status !== 0) sawNetworkErrorOnly = false;
    lastErrorMessage = attempt.message;
    if (!attempt.retryable) {
      throw new Error(attempt.message);
    }
    // Jika benar-benar tidak ada koneksi internet (status 0), hentikan segera tanpa buang waktu
    if (attempt.status === 0) {
      break;
    }
    if (i < candidateModels.length - 1) {
      await sleep(350);
    }
  }

  // Pass 2: jika semua jalur sempat sibuk (503/5xx/429), tunggu sebentar lalu coba ulang 1x di 2 jalur paling stabil
  if (!finalJson && !sawNetworkErrorOnly) {
    await sleep(1400);
    const retryModels = candidateModels.slice(0, 2);
    for (let i = 0; i < retryModels.length; i++) {
      const attempt = await tryCallModel(retryModels[i]);
      if (attempt.ok && attempt.json) {
        finalJson = attempt.json;
        break;
      }
      lastErrorMessage = attempt.message;
      if (!attempt.retryable) {
        throw new Error(attempt.message);
      }
      if (i < retryModels.length - 1) {
        await sleep(500);
      }
    }
  }

  if (!finalJson) {
    throw new Error(lastErrorMessage);
  }

  const candidates = finalJson?.candidates as Array<{
    content?: { parts?: Array<{ text?: string }> };
  }> | undefined;
  const rawText = candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error('Tidak ada teks yang berhasil dibaca dari file tersebut. Coba foto/PDF yang lebih jelas.');
  }

  let parsed: { items?: unknown[] };
  try {
    const cleaned = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('Format hasil pembacaan tidak terbaca. Silakan coba baca ulang.');
  }

  const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];

  const filtered = rawItems
    .map((entry) => {
      const obj = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
      return {
        pelanggan: String(obj.pelanggan ?? '').trim(),
        lokasi: String(obj.lokasi ?? '').trim(),
        mutuBeton: normalizeMutuBeton(obj.mutuBeton),
        slump: normalizeSlump(obj.slump),
        volume: normalizeVolume(obj.volume),
        picLapangan: String(obj.picLapangan ?? '').trim(),
        mediaCor: normalizeMediaCor(obj.mediaCor),
        catatan: String(obj.catatan ?? '').trim(),
      };
    })
    .filter((item) => {
      const upperLokasi = item.lokasi.toUpperCase();
      const upperPelanggan = item.pelanggan.toUpperCase();
      if (upperLokasi === 'TOTAL' || upperPelanggan === 'TOTAL' || upperLokasi === 'JUMLAH') {
        return false;
      }
      return Boolean(item.pelanggan || item.lokasi || item.mutuBeton || item.volume);
    });

  if (filtered.length === 0) {
    throw new Error(
      'Tidak ditemukan daftar request pengecoran pada file tersebut. Pastikan tulisan terlihat jelas dan tidak terpotong.'
    );
  }

  return filtered;
}
