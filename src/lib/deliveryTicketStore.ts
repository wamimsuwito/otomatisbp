// Model data, tata letak koordinat (mm), riwayat ritasi & generator cetak
// Blangko Delivery Tiket / Surat Jalan (FM-FRP-42-00, Setengah A4 = 210mm x 139.7mm)
import { MediaCorType, formatDateIdShort, formatNumberId } from './ticketingStore';

export type DeliveryTicketFieldKey =
  | 'namaCustomer'
  | 'alamatProyek'
  | 'tanggal'
  | 'noPolisi'
  | 'klasMutu'
  | 'volume'
  | 'mediaCor'
  | 'note'
  | 'noRitase'
  | 'supir'
  | 'slump'
  | 'remarks'
  | 'jamKirim'
  | 'namaPengirim';

export interface DeliveryTicketFieldLayout {
  key: DeliveryTicketFieldKey;
  label: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  fontSizePt: number;
  bold: boolean;
  align: 'left' | 'center' | 'right';
  visible: boolean;
}

export interface DeliveryTicketLayoutConfig {
  paperWidthMm: number;
  paperHeightMm: number;
  globalOffsetXMm: number;
  globalOffsetYMm: number;
  fontFamily: 'monospace' | 'sans' | 'serif';
  fields: Record<DeliveryTicketFieldKey, DeliveryTicketFieldLayout>;
}

export interface DeliveryTicketData {
  id: string;
  sourceBatchId: string;
  jalurId?: string;
  bpId: string;
  bpLabel: string;
  operationalDate: string; // YYYY-MM-DD
  tanggalProduksi: string; // DD/MM/YYYY
  proyek: string; // dari kolom Proyek (Jadwal 1 / OKI 3 / dll.)
  pelanggan: string; // dari kolom Pelanggan / Kontraktor
  alamatProyek: string; // dari kolom Lokasi
  noPolisi: string; // dari HMI (editable)
  supir: string; // dari HMI / admin ticketing (editable)
  klasMutu: string; // Mutu Beton (misal K300)
  slump: string; // nilai slump dari HMI
  volume: string; // volume per truck (1 siklus)
  noRitase: number; // nomor ritasi urut per lokasi
  remarksKumulatif: string; // volume kumulatif (terkirim sebelumnya + volume saat ini)
  mediaCor: MediaCorType; // 'CP' | 'M'
  jamKirim: string; // HH:mm saat cetak surat jalan
  namaPengirim: string; // nama admin ticketing yang sedang login
  note: string; // opsional
  status: 'PENDING' | 'PRINTED' | 'SKIPPED';
  createdAt: string;
  printedAt: string | null;
}

const STORAGE_KEY_TICKET_LAYOUT = 'frp_ticketing_blangko_layout_v1';
const STORAGE_KEY_TICKET_HISTORY = 'frp_ticketing_delivery_tickets_v1';
const STORAGE_KEY_SEEN_BATCH_IDS = 'frp_ticketing_seen_hmi_batch_ids_v1';

export const DELIVERY_TICKET_FIELD_ORDER: DeliveryTicketFieldKey[] = [
  'namaCustomer',
  'alamatProyek',
  'tanggal',
  'noPolisi',
  'klasMutu',
  'volume',
  'mediaCor',
  'note',
  'noRitase',
  'supir',
  'slump',
  'remarks',
  'jamKirim',
  'namaPengirim',
];

// Koordinat default terukur langsung dari blangko FM-FRP-42-00 (Setengah A4: 210mm x 139.7mm)
export const DEFAULT_DELIVERY_TICKET_LAYOUT: DeliveryTicketLayoutConfig = {
  paperWidthMm: 210,
  paperHeightMm: 139.7,
  globalOffsetXMm: 0,
  globalOffsetYMm: 0,
  fontFamily: 'monospace',
  fields: {
    namaCustomer: {
      key: 'namaCustomer',
      label: 'Nama Customer (Proyek - Pelanggan)',
      xMm: 36,
      yMm: 53.5,
      widthMm: 63,
      fontSizePt: 10,
      bold: true,
      align: 'left',
      visible: true,
    },
    alamatProyek: {
      key: 'alamatProyek',
      label: 'Alamat Proyek (Lokasi)',
      xMm: 36,
      yMm: 60.5,
      widthMm: 63,
      fontSizePt: 9.5,
      bold: false,
      align: 'left',
      visible: true,
    },
    tanggal: {
      key: 'tanggal',
      label: 'Tanggal Produksi',
      xMm: 25.5,
      yMm: 78.5,
      widthMm: 23,
      fontSizePt: 9.5,
      bold: true,
      align: 'left',
      visible: true,
    },
    noPolisi: {
      key: 'noPolisi',
      label: 'No Polisi',
      xMm: 25.5,
      yMm: 86,
      widthMm: 23,
      fontSizePt: 9.5,
      bold: true,
      align: 'left',
      visible: true,
    },
    klasMutu: {
      key: 'klasMutu',
      label: 'Klas Mutu',
      xMm: 25.5,
      yMm: 93.5,
      widthMm: 23,
      fontSizePt: 10,
      bold: true,
      align: 'left',
      visible: true,
    },
    volume: {
      key: 'volume',
      label: 'Volume Truk (sebelum m³)',
      xMm: 25.5,
      yMm: 101.5,
      widthMm: 16.5,
      fontSizePt: 10,
      bold: true,
      align: 'right',
      visible: true,
    },
    mediaCor: {
      key: 'mediaCor',
      label: 'Media Cor (CP / M)',
      xMm: 28,
      yMm: 109.5,
      widthMm: 68,
      fontSizePt: 10,
      bold: true,
      align: 'left',
      visible: true,
    },
    note: {
      key: 'note',
      label: 'Note (Opsional)',
      xMm: 21,
      yMm: 117.5,
      widthMm: 76,
      fontSizePt: 9,
      bold: false,
      align: 'left',
      visible: true,
    },
    noRitase: {
      key: 'noRitase',
      label: 'No. Ritase',
      xMm: 71.5,
      yMm: 78.5,
      widthMm: 26,
      fontSizePt: 10,
      bold: true,
      align: 'left',
      visible: true,
    },
    supir: {
      key: 'supir',
      label: 'Supir',
      xMm: 71.5,
      yMm: 86,
      widthMm: 26,
      fontSizePt: 9.5,
      bold: false,
      align: 'left',
      visible: true,
    },
    slump: {
      key: 'slump',
      label: 'Slump (sebelum cm)',
      xMm: 71.5,
      yMm: 93.5,
      widthMm: 19,
      fontSizePt: 9.5,
      bold: true,
      align: 'right',
      visible: true,
    },
    remarks: {
      key: 'remarks',
      label: 'Remarks / Kumulatif (sebelum m³)',
      xMm: 71.5,
      yMm: 101.5,
      widthMm: 19,
      fontSizePt: 10,
      bold: true,
      align: 'right',
      visible: true,
    },
    jamKirim: {
      key: 'jamKirim',
      label: 'Jam Kirim (A)',
      xMm: 118,
      yMm: 102,
      widthMm: 18,
      fontSizePt: 9.5,
      bold: true,
      align: 'left',
      visible: true,
    },
    namaPengirim: {
      key: 'namaPengirim',
      label: 'Nama & Ttd Pengirim (Admin Login)',
      xMm: 102.5,
      yMm: 124.5,
      widthMm: 33,
      fontSizePt: 9,
      bold: true,
      align: 'center',
      visible: true,
    },
  },
};

export function cloneDefaultDeliveryTicketLayout(): DeliveryTicketLayoutConfig {
  const fields = {} as Record<DeliveryTicketFieldKey, DeliveryTicketFieldLayout>;
  for (const key of DELIVERY_TICKET_FIELD_ORDER) {
    fields[key] = { ...DEFAULT_DELIVERY_TICKET_LAYOUT.fields[key] };
  }
  return {
    ...DEFAULT_DELIVERY_TICKET_LAYOUT,
    fields,
  };
}

export function loadDeliveryTicketLayout(): DeliveryTicketLayoutConfig {
  const fallback = cloneDefaultDeliveryTicketLayout();
  try {
    const raw = localStorage.getItem(STORAGE_KEY_TICKET_LAYOUT);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    const fields = {} as Record<DeliveryTicketFieldKey, DeliveryTicketFieldLayout>;
    for (const key of DELIVERY_TICKET_FIELD_ORDER) {
      const def = fallback.fields[key];
      const saved = parsed?.fields?.[key];
      fields[key] = {
        ...def,
        xMm: Number.isFinite(Number(saved?.xMm)) ? Number(saved.xMm) : def.xMm,
        yMm: Number.isFinite(Number(saved?.yMm)) ? Number(saved.yMm) : def.yMm,
        widthMm: Number.isFinite(Number(saved?.widthMm)) ? Number(saved.widthMm) : def.widthMm,
        fontSizePt: Number.isFinite(Number(saved?.fontSizePt))
          ? Number(saved.fontSizePt)
          : def.fontSizePt,
        bold: typeof saved?.bold === 'boolean' ? saved.bold : def.bold,
        align:
          saved?.align === 'left' || saved?.align === 'center' || saved?.align === 'right'
            ? saved.align
            : def.align,
        visible: typeof saved?.visible === 'boolean' ? saved.visible : def.visible,
      };
    }
    return {
      paperWidthMm:
        Number(parsed?.paperWidthMm) >= 100 && Number(parsed?.paperWidthMm) <= 300
          ? Number(parsed.paperWidthMm)
          : fallback.paperWidthMm,
      paperHeightMm:
        Number(parsed?.paperHeightMm) >= 80 && Number(parsed?.paperHeightMm) <= 300
          ? Number(parsed.paperHeightMm)
          : fallback.paperHeightMm,
      globalOffsetXMm: Number.isFinite(Number(parsed?.globalOffsetXMm))
        ? Number(parsed.globalOffsetXMm)
        : 0,
      globalOffsetYMm: Number.isFinite(Number(parsed?.globalOffsetYMm))
        ? Number(parsed.globalOffsetYMm)
        : 0,
      fontFamily:
        parsed?.fontFamily === 'sans' ||
        parsed?.fontFamily === 'serif' ||
        parsed?.fontFamily === 'monospace'
          ? parsed.fontFamily
          : fallback.fontFamily,
      fields,
    };
  } catch {
    return fallback;
  }
}

export function saveDeliveryTicketLayout(layout: DeliveryTicketLayoutConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY_TICKET_LAYOUT, JSON.stringify(layout));
  } catch {
    // ignore storage quota errors
  }
}

export function loadDeliveryTicketHistory(): DeliveryTicketData[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_TICKET_HISTORY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveDeliveryTicketHistory(records: DeliveryTicketData[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_TICKET_HISTORY, JSON.stringify(records.slice(0, 500)));
  } catch {
    // ignore storage quota errors
  }
}

export function loadSeenHmiBatchIds(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SEEN_BATCH_IDS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function saveSeenHmiBatchIds(ids: string[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_SEEN_BATCH_IDS, JSON.stringify(ids.slice(-600)));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Format wajib Nama Customer:
 * Ambil kolom "Proyek" (Jadwal 1 / OKI 3 / dll.) terlebih dahulu, diikuti " - " lalu Nama Customer.
 * Contoh: "OKI 3 - CSK"
 */
export function formatCustomerWithProyek(proyek: string, pelanggan: string): string {
  const p = String(proyek || '').trim();
  const c = String(pelanggan || '').trim();
  if (p && c) {
    if (c.toUpperCase().startsWith(`${p.toUpperCase()} -`)) {
      return c;
    }
    return `${p} - ${c}`;
  }
  return c || p;
}

export function formatCurrentClockHHmm(date: Date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function normalizeTicketDateDDMMYYYY(isoDateOrRaw: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoDateOrRaw)) {
    const [y, m, d] = isoDateOrRaw.split('-');
    return `${d}/${m}/${y}`;
  }
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(isoDateOrRaw)) {
    return isoDateOrRaw;
  }
  return formatDateIdShort(isoDateOrRaw).replace(/-/g, '/');
}

export function getDeliveryTicketFieldValueMap(
  data: DeliveryTicketData
): Record<DeliveryTicketFieldKey, string> {
  const volNum = parseFloat(String(data.volume || '').replace(',', '.'));
  const remNum = parseFloat(String(data.remarksKumulatif || '').replace(',', '.'));
  const slumpClean = String(data.slump || '')
    .replace(/\s*cm$/i, '')
    .trim();

  return {
    namaCustomer: formatCustomerWithProyek(data.proyek, data.pelanggan),
    alamatProyek: String(data.alamatProyek || '').trim(),
    tanggal: String(data.tanggalProduksi || '').trim(),
    noPolisi: String(data.noPolisi || '').trim().toUpperCase(),
    klasMutu: String(data.klasMutu || '').trim().toUpperCase(),
    volume: Number.isFinite(volNum) && volNum > 0 ? formatNumberId(volNum) : String(data.volume || '').trim(),
    mediaCor: data.mediaCor === 'CP' ? 'CP' : 'M',
    note: String(data.note || '').trim(),
    noRitase: data.noRitase > 0 ? String(data.noRitase) : '',
    supir: String(data.supir || '').trim(),
    slump: slumpClean,
    remarks:
      Number.isFinite(remNum) && remNum > 0
        ? formatNumberId(remNum)
        : String(data.remarksKumulatif || '').trim(),
    jamKirim: String(data.jamKirim || '').trim(),
    namaPengirim: String(data.namaPengirim || '').trim(),
  };
}

export function resolveTicketFontCss(fontFamily: DeliveryTicketLayoutConfig['fontFamily']): string {
  if (fontFamily === 'sans') return "Arial, 'Segoe UI', Helvetica, sans-serif";
  if (fontFamily === 'serif') return "'Times New Roman', Georgia, serif";
  return "'Courier New', Consolas, 'Lucida Console', monospace";
}

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * Menghasilkan HTML presisi milimeter untuk dicetak langsung ke blangko pra-cetak FM-FRP-42-00.
 * Secara default HANYA mencetak isi data (tanpa kop, garis tabel, maupun nomor seri blangko).
 */
export function buildDeliveryTicketPrintHtml(
  data: DeliveryTicketData,
  layout: DeliveryTicketLayoutConfig
): string {
  const values = getDeliveryTicketFieldValueMap(data);
  const fontCss = resolveTicketFontCss(layout.fontFamily);

  const itemsHtml = DELIVERY_TICKET_FIELD_ORDER.map((key) => {
    const cfg = layout.fields[key];
    if (!cfg || !cfg.visible) return '';
    const text = values[key];
    if (!text) return '';

    const leftMm = Math.round((cfg.xMm + layout.globalOffsetXMm) * 100) / 100;
    const topMm = Math.round((cfg.yMm + layout.globalOffsetYMm) * 100) / 100;
    const isMultiLine = key === 'alamatProyek' || key === 'note';

    return `<div class="field" style="left:${leftMm}mm;top:${topMm}mm;width:${cfg.widthMm}mm;font-size:${cfg.fontSizePt}pt;font-weight:${
      cfg.bold ? 700 : 400
    };text-align:${cfg.align};white-space:${isMultiLine ? 'normal' : 'nowrap'};line-height:${
      isMultiLine ? '1.2' : '1.1'
    };">${escapeHtml(text)}</div>`;
  }).join('\n');

  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>Delivery Tiket - ${escapeHtml(values.namaCustomer || 'Surat Jalan')}</title>
<style>
  @page {
    size: ${layout.paperWidthMm}mm ${layout.paperHeightMm}mm;
    margin: 0;
  }
  * {
    box-sizing: border-box;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  html, body {
    margin: 0;
    padding: 0;
    width: ${layout.paperWidthMm}mm;
    height: ${layout.paperHeightMm}mm;
    overflow: hidden;
    background: #ffffff;
    color: #000000;
    font-family: ${fontCss};
  }
  .sheet {
    position: relative;
    width: ${layout.paperWidthMm}mm;
    height: ${layout.paperHeightMm}mm;
    overflow: hidden;
  }
  .field {
    position: absolute;
    color: #000000;
    overflow: hidden;
    word-break: break-word;
  }
</style>
</head>
<body>
  <div class="sheet">
    ${itemsHtml}
  </div>
</body>
</html>`;
}

export async function printDeliveryTicketHtml(
  htmlContent: string,
  layout: DeliveryTicketLayoutConfig
): Promise<{ ok: boolean; mode: 'electron' | 'browser'; error?: string }> {
  const electronApi = (
    window as unknown as {
      electronAPI?: {
        printTicketSilent?: (
          html: string,
          options?: { widthMm?: number; heightMm?: number; silent?: boolean }
        ) => Promise<{ ok: boolean; error?: string | null }>;
      };
    }
  ).electronAPI;

  if (electronApi && typeof electronApi.printTicketSilent === 'function') {
    try {
      const res = await electronApi.printTicketSilent(htmlContent, {
        widthMm: layout.paperWidthMm,
        heightMm: layout.paperHeightMm,
        silent: true,
      });
      if (res?.ok) {
        return { ok: true, mode: 'electron' };
      }
      return {
        ok: false,
        mode: 'electron',
        error: res?.error || 'Printer default tidak merespons.',
      };
    } catch (err) {
      return {
        ok: false,
        mode: 'electron',
        error: err instanceof Error ? err.message : 'Gagal mencetak lewat Electron.',
      };
    }
  }

  // Fallback browser print window (untuk pratinjau web / non-Electron)
  const win = window.open('', '_blank', 'width=920,height=640');
  if (!win) {
    return {
      ok: false,
      mode: 'browser',
      error: 'Popup cetak diblokir browser. Izinkan popup lalu coba cetak lagi.',
    };
  }
  win.document.open();
  win.document.write(htmlContent);
  win.document.close();
  win.focus();
  window.setTimeout(() => {
    win.print();
  }, 250);
  return { ok: true, mode: 'browser' };
}

export function createSampleDeliveryTicket(adminName = 'Admin Ticketing'): DeliveryTicketData {
  const now = new Date();
  const iso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  return {
    id: 'SAMPLE-FM-FRP-42-00',
    sourceBatchId: 'SAMPLE',
    bpId: 'BP1',
    bpLabel: 'BP 1',
    operationalDate: iso,
    tanggalProduksi: normalizeTicketDateDDMMYYYY(iso),
    proyek: 'OKI 3',
    pelanggan: 'CSK',
    alamatProyek: 'Pipe Bridge (Pierhead PH13a Layout 8)',
    noPolisi: 'BM 8842 AU',
    supir: 'Hendra',
    klasMutu: 'K300',
    slump: '12 ± 2',
    volume: '5',
    noRitase: 3,
    remarksKumulatif: '15',
    mediaCor: 'CP',
    jamKirim: formatCurrentClockHHmm(now),
    namaPengirim: adminName || 'Admin Ticketing',
    note: '',
    status: 'PENDING',
    createdAt: now.toISOString(),
    printedAt: null,
  };
}
