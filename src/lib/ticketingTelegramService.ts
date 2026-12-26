// src/lib/ticketingTelegramService.ts
// Client-side IPC bridge & parser perintah Telegram khusus FRP Admin Ticketing.
// Terpisah 100% dari Bot Telegram HMI (src/lib/telegramBotService.ts).

export interface TicketingTelegramWhitelistEntry {
  chatId: string;
  name: string;
  username?: string;
  addedAt: string;
}

export interface TicketingTelegramConfig {
  enabled: boolean;
  botToken: string;
  botUsername: string;
  botAddress: string;
  whitelist: TicketingTelegramWhitelistEntry[];
  autoNotify: boolean;
  requireExplicitBpWhenMultiBp: boolean;
}

export interface TicketingTelegramStatus {
  state: 'OFF' | 'CONNECTING' | 'CONNECTED' | 'ERROR';
  botUsername: string;
  botFirstName: string;
  botAddress: string;
  lastError: string | null;
  lastPollAt: number | null;
}

export interface TicketingTelegramDiscoveredSender {
  chatId: string;
  name: string;
  username?: string;
  lastText: string;
  seenAt: string;
}

export interface TicketingTelegramLogEntry {
  id: string;
  timestamp: string;
  direction: 'IN' | 'OUT' | 'SYSTEM';
  chatId: string;
  senderName: string;
  text: string;
  status: 'OK' | 'REJECTED' | 'ERROR' | 'INFO';
}

export interface TicketingTelegramAttachment {
  kind: 'image' | 'pdf';
  mimeType: string;
  base64Data: string;
  fileName: string;
  sizeKb: number;
}

export interface TicketingTelegramIncomingCommand {
  chatId: string;
  fromId: string;
  senderName: string;
  username?: string;
  text: string;
  messageId: number;
  receivedAt: string;
  attachment?: TicketingTelegramAttachment;
}

export interface TicketingTelegramStatusBundle {
  status: TicketingTelegramStatus;
  discoveredSenders: TicketingTelegramDiscoveredSender[];
  activityLogs: TicketingTelegramLogEntry[];
}

export const DEFAULT_TICKETING_TELEGRAM_CONFIG: TicketingTelegramConfig = {
  enabled: false,
  botToken: '',
  botUsername: '',
  botAddress: '',
  whitelist: [],
  autoNotify: true,
  requireExplicitBpWhenMultiBp: false,
};

export const DEFAULT_TICKETING_TELEGRAM_STATUS: TicketingTelegramStatus = {
  state: 'OFF',
  botUsername: '',
  botFirstName: '',
  botAddress: '',
  lastError: null,
  lastPollAt: null,
};

const BROWSER_FALLBACK_KEY = 'frp_ticketing_telegram_config_fallback_v1';

interface ElectronTicketingTelegramApi {
  ticketingTelegramGetConfig?: () => Promise<{
    ok: boolean;
    config?: TicketingTelegramConfig;
    status?: TicketingTelegramStatus;
    discoveredSenders?: TicketingTelegramDiscoveredSender[];
    activityLogs?: TicketingTelegramLogEntry[];
    error?: string;
  }>;
  ticketingTelegramSaveConfig?: (config: TicketingTelegramConfig) => Promise<{
    ok: boolean;
    config?: TicketingTelegramConfig;
    status?: TicketingTelegramStatus;
    discoveredSenders?: TicketingTelegramDiscoveredSender[];
    activityLogs?: TicketingTelegramLogEntry[];
    error?: string;
  }>;
  ticketingTelegramTestConnection?: (token?: string) => Promise<{
    ok: boolean;
    botUsername?: string;
    botFirstName?: string;
    botAddress?: string;
    botId?: number | null;
    error?: string | null;
  }>;
  ticketingTelegramSendMessage?: (
    chatId: string,
    text: string
  ) => Promise<{ ok: boolean; error?: string | null }>;
  ticketingTelegramBroadcastWhitelist?: (
    text: string
  ) => Promise<{ ok: boolean; sentCount?: number; skipped?: boolean }>;
  ticketingTelegramGetStatus?: () => Promise<TicketingTelegramStatusBundle>;
  ticketingTelegramClearLogs?: () => Promise<{ ok: boolean }>;
  ticketingTelegramAppendLog?: (entry: {
    direction: 'IN' | 'OUT' | 'SYSTEM';
    chatId: string;
    senderName: string;
    text: string;
    status: 'OK' | 'REJECTED' | 'ERROR' | 'INFO';
  }) => Promise<{ ok: boolean }>;
  onTicketingTelegramCommand?: (
    cb: (cmd: TicketingTelegramIncomingCommand) => void
  ) => () => void;
  onTicketingTelegramStatusUpdate?: (
    cb: (bundle: TicketingTelegramStatusBundle) => void
  ) => () => void;
  onTicketingTelegramDiscoveredSender?: (
    cb: (senders: TicketingTelegramDiscoveredSender[]) => void
  ) => () => void;
}

function getApi(): ElectronTicketingTelegramApi | null {
  if (typeof window === 'undefined') return null;
  return ((window as unknown as { electronAPI?: ElectronTicketingTelegramApi }).electronAPI) || null;
}

export function isTicketingTelegramElectronAvailable(): boolean {
  const api = getApi();
  return Boolean(api && typeof api.ticketingTelegramGetConfig === 'function');
}

export function normalizeTelegramBotAddress(input: string): string {
  const raw = String(input || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  const cleanUser = raw.replace(/^@+/, '').replace(/^t\.me\//i, '').trim();
  return cleanUser ? `https://t.me/${cleanUser}` : '';
}

function loadFallbackConfig(): TicketingTelegramConfig {
  try {
    const raw = localStorage.getItem(BROWSER_FALLBACK_KEY);
    if (!raw) return { ...DEFAULT_TICKETING_TELEGRAM_CONFIG, whitelist: [] };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_TICKETING_TELEGRAM_CONFIG,
      ...parsed,
      whitelist: Array.isArray(parsed?.whitelist) ? parsed.whitelist : [],
    };
  } catch {
    return { ...DEFAULT_TICKETING_TELEGRAM_CONFIG, whitelist: [] };
  }
}

function saveFallbackConfig(cfg: TicketingTelegramConfig): void {
  try {
    localStorage.setItem(BROWSER_FALLBACK_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage quota errors
  }
}

export async function getTicketingTelegramState(): Promise<{
  ok: boolean;
  isElectron: boolean;
  config: TicketingTelegramConfig;
  status: TicketingTelegramStatus;
  discoveredSenders: TicketingTelegramDiscoveredSender[];
  activityLogs: TicketingTelegramLogEntry[];
  error?: string;
}> {
  const api = getApi();
  if (api && typeof api.ticketingTelegramGetConfig === 'function') {
    try {
      const res = await api.ticketingTelegramGetConfig();
      return {
        ok: Boolean(res?.ok),
        isElectron: true,
        config: {
          ...DEFAULT_TICKETING_TELEGRAM_CONFIG,
          ...(res?.config || {}),
          whitelist: Array.isArray(res?.config?.whitelist) ? res.config.whitelist : [],
        },
        status: {
          ...DEFAULT_TICKETING_TELEGRAM_STATUS,
          ...(res?.status || {}),
        },
        discoveredSenders: Array.isArray(res?.discoveredSenders) ? res.discoveredSenders : [],
        activityLogs: Array.isArray(res?.activityLogs) ? res.activityLogs : [],
        error: res?.error,
      };
    } catch (err) {
      return {
        ok: false,
        isElectron: true,
        config: loadFallbackConfig(),
        status: { ...DEFAULT_TICKETING_TELEGRAM_STATUS, state: 'ERROR', lastError: String(err) },
        discoveredSenders: [],
        activityLogs: [],
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  const localCfg = loadFallbackConfig();
  return {
    ok: true,
    isElectron: false,
    config: localCfg,
    status: {
      ...DEFAULT_TICKETING_TELEGRAM_STATUS,
      botUsername: localCfg.botUsername,
      botAddress: localCfg.botAddress || normalizeTelegramBotAddress(localCfg.botUsername),
    },
    discoveredSenders: [],
    activityLogs: [],
  };
}

export async function saveTicketingTelegramConfig(config: TicketingTelegramConfig): Promise<{
  ok: boolean;
  isElectron: boolean;
  config: TicketingTelegramConfig;
  status: TicketingTelegramStatus;
  discoveredSenders: TicketingTelegramDiscoveredSender[];
  activityLogs: TicketingTelegramLogEntry[];
  error?: string;
}> {
  const normalized: TicketingTelegramConfig = {
    ...DEFAULT_TICKETING_TELEGRAM_CONFIG,
    ...config,
    botToken: config.botToken.trim(),
    botUsername: config.botUsername.trim(),
    botAddress: config.botAddress.trim() || normalizeTelegramBotAddress(config.botUsername),
    whitelist: Array.isArray(config.whitelist) ? config.whitelist : [],
  };
  saveFallbackConfig(normalized);

  const api = getApi();
  if (api && typeof api.ticketingTelegramSaveConfig === 'function') {
    try {
      const res = await api.ticketingTelegramSaveConfig(normalized);
      return {
        ok: Boolean(res?.ok),
        isElectron: true,
        config: res?.config || normalized,
        status: res?.status || DEFAULT_TICKETING_TELEGRAM_STATUS,
        discoveredSenders: Array.isArray(res?.discoveredSenders) ? res.discoveredSenders : [],
        activityLogs: Array.isArray(res?.activityLogs) ? res.activityLogs : [],
        error: res?.error,
      };
    } catch (err) {
      return {
        ok: false,
        isElectron: true,
        config: normalized,
        status: DEFAULT_TICKETING_TELEGRAM_STATUS,
        discoveredSenders: [],
        activityLogs: [],
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  return {
    ok: true,
    isElectron: false,
    config: normalized,
    status: {
      ...DEFAULT_TICKETING_TELEGRAM_STATUS,
      botUsername: normalized.botUsername,
      botAddress: normalized.botAddress,
    },
    discoveredSenders: [],
    activityLogs: [],
  };
}

export async function testTicketingTelegramConnection(token: string): Promise<{
  ok: boolean;
  botUsername: string;
  botFirstName: string;
  botAddress: string;
  error: string | null;
}> {
  const api = getApi();
  if (api && typeof api.ticketingTelegramTestConnection === 'function') {
    const res = await api.ticketingTelegramTestConnection(token);
    return {
      ok: Boolean(res?.ok),
      botUsername: res?.botUsername || '',
      botFirstName: res?.botFirstName || '',
      botAddress: res?.botAddress || normalizeTelegramBotAddress(res?.botUsername || ''),
      error: res?.error || null,
    };
  }
  return {
    ok: false,
    botUsername: '',
    botFirstName: '',
    botAddress: '',
    error: 'Tes koneksi langsung ke server Telegram hanya tersedia pada aplikasi Desktop (Electron).',
  };
}

export async function sendTicketingTelegramMessage(
  chatId: string,
  text: string
): Promise<{ ok: boolean; error: string | null }> {
  const api = getApi();
  if (api && typeof api.ticketingTelegramSendMessage === 'function') {
    const res = await api.ticketingTelegramSendMessage(chatId, text);
    return { ok: Boolean(res?.ok), error: res?.error || null };
  }
  return { ok: false, error: 'Mode browser preview (Electron IPC tidak aktif).' };
}

export async function broadcastTicketingTelegramAlert(
  text: string
): Promise<{ ok: boolean; sentCount: number }> {
  const api = getApi();
  if (api && typeof api.ticketingTelegramBroadcastWhitelist === 'function') {
    const res = await api.ticketingTelegramBroadcastWhitelist(text);
    return { ok: Boolean(res?.ok), sentCount: res?.sentCount || 0 };
  }
  return { ok: false, sentCount: 0 };
}

export async function clearTicketingTelegramLogs(): Promise<void> {
  const api = getApi();
  if (api && typeof api.ticketingTelegramClearLogs === 'function') {
    await api.ticketingTelegramClearLogs();
  }
}

export function subscribeTicketingTelegramCommands(
  cb: (cmd: TicketingTelegramIncomingCommand) => void
): () => void {
  const api = getApi();
  if (api && typeof api.onTicketingTelegramCommand === 'function') {
    return api.onTicketingTelegramCommand(cb);
  }
  return () => {};
}

export function subscribeTicketingTelegramStatus(
  cb: (bundle: TicketingTelegramStatusBundle) => void
): () => void {
  const api = getApi();
  if (api && typeof api.onTicketingTelegramStatusUpdate === 'function') {
    return api.onTicketingTelegramStatusUpdate(cb);
  }
  return () => {};
}

// ============================================================================
// NATURAL-LANGUAGE INDONESIAN COMMAND PARSER UNTUK FRP ADMIN TICKETING
// ============================================================================

export type ParsedTicketingTelegramAction =
  | {
      type: 'MOVE_JADWAL_TO_BUKA_JALUR';
      jadwalNo: number;
      targetBpId?: string;
    }
  | {
      type: 'OPEN_BUKA_JALUR';
      rowNo: number;
      targetBpId?: string;
    }
  | {
      type: 'SET_ROW_BP';
      rowNo: number;
      targetBpId: string;
    }
  | {
      type: 'DISPATCH_PRODUCTION';
      rowNo: number;
      volume: number;
      topupVolume?: number;
      targetBpId?: string;
    }
  | {
      type: 'CANCEL_QUEUE';
      rowNo?: number;
      targetBpId?: string;
    }
  | {
      type: 'CLOSE_BUKA_JALUR_ROW';
      rowNo: number;
    }
  | {
      type: 'CHECK_JADWAL';
    }
  | {
      type: 'CHECK_BUKA_JALUR';
    }
  | {
      type: 'CHECK_STATUS';
    }
  | {
      type: 'CHECK_BHP';
    }
  | {
      type: 'HELP';
    }
  | {
      type: 'UNKNOWN';
      rawText: string;
      hint?: string;
    };

function extractBpIdAndStrip(text: string): { targetBpId?: string; stripped: string } {
  const bpRegex = /\b(?:bp|batching\s*plant|batch|plant)\s*[-:#]?\s*([1-9])\b/i;
  const match = text.match(bpRegex);
  if (!match) return { targetBpId: undefined, stripped: text };
  const bpNum = parseInt(match[1], 10);
  const stripped = text.replace(bpRegex, ' ').replace(/\s+/g, ' ').trim();
  return {
    targetBpId: Number.isFinite(bpNum) ? `BP${bpNum}` : undefined,
    stripped,
  };
}

function extractTopupAndStrip(text: string): { topupVolume?: number; stripped: string } {
  const topupRegex = /\b(?:top\s*up|topup|tu)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(?:m3|m³|kubik)?\b/i;
  const match = text.match(topupRegex);
  if (!match) return { topupVolume: undefined, stripped: text };
  const val = parseFloat(match[1].replace(',', '.'));
  const stripped = text.replace(topupRegex, ' ').replace(/\s+/g, ' ').trim();
  return {
    topupVolume: Number.isFinite(val) ? val : undefined,
    stripped,
  };
}

function extractRowNumber(text: string): number | null {
  const patterns = [
    /\b(?:jadwal|jalur|baris|order|list)\s*(?:no\.?|nomor|#)?\s*(\d+)\b/i,
    /\b(?:no\.?|nomor|#)\s*(\d+)\b/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n > 0) return n;
    }
  }
  return null;
}

export function parseTicketingTelegramCommand(rawText: string): ParsedTicketingTelegramAction {
  const cleaned = String(rawText || '')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) {
    return { type: 'UNKNOWN', rawText: '' };
  }

  const lower = cleaned.toLowerCase();

  // 1. Bantuan / Help
  if (
    lower === '/help' ||
    lower === 'help' ||
    lower === 'bantuan' ||
    lower === 'menu' ||
    lower === 'perintah' ||
    lower === 'daftar perintah'
  ) {
    return { type: 'HELP' };
  }

  // Extract optional BP & Topup before parsing row numbers & volumes
  const { targetBpId, stripped: afterBp } = extractBpIdAndStrip(lower);
  const { topupVolume, stripped: core } = extractTopupAndStrip(afterBp);

  // 2. Batal Antrian
  if (
    /\b(?:batal|batalkan|cancel|hapus)\b/.test(core) &&
    /\b(?:antrian|antrean|queue|perintah|order|loading)\b/.test(core)
  ) {
    const rowNo = extractRowNumber(core) ?? undefined;
    return {
      type: 'CANCEL_QUEUE',
      rowNo,
      targetBpId,
    };
  }
  if (/^(?:batal|batalkan|cancel)\s*$/i.test(core)) {
    return {
      type: 'CANCEL_QUEUE',
      targetBpId,
    };
  }

  // 3. Jadwal No X Masuk ke Buka Jalur
  if (
    /\b(?:masuk|masukkan|masukan|kirim|pindah|pindahkan)\b/.test(core) &&
    /\b(?:buka\s*jalur|jalur)\b/.test(core) &&
    !/\b(?:produksi|loading|m3|m³|kubik)\b/.test(core)
  ) {
    const jadwalNo = extractRowNumber(core);
    if (jadwalNo) {
      return {
        type: 'MOVE_JADWAL_TO_BUKA_JALUR',
        jadwalNo,
        targetBpId,
      };
    }
    return {
      type: 'UNKNOWN',
      rawText: cleaned,
      hint: 'Sebutkan nomor jadwalnya. Contoh: jadwal no 1 masuk ke buka jalur',
    };
  }

  // 4. Tutup Jalur per Baris
  if (/\b(?:tutup\s*jalur|nonaktifkan\s*jalur|close\s*jalur)\b/.test(core)) {
    const rowNo = extractRowNumber(core);
    if (rowNo) {
      return {
        type: 'CLOSE_BUKA_JALUR_ROW',
        rowNo,
      };
    }
    return {
      type: 'UNKNOWN',
      rawText: cleaned,
      hint: 'Sebutkan nomor baris buka jalur. Contoh: tutup jalur no 1',
    };
  }

  // 5. Kirim Perintah Produksi / Loading (e.g. "jadwal no 1 produksi 3 m3", "jadwal no 2 produksi 4 m3 bp 2 topup 1")
  if (/\b(?:produksi|loading|load|mixing|kirim\s*(?:perintah|loading|order)?|cor)\b/.test(core)) {
    const rowNo = extractRowNumber(core);
    // Remove row number phrase so we don't accidentally parse rowNo as volume
    const withoutRow = core
      .replace(/\b(?:jadwal|jalur|baris|order|list)\s*(?:no\.?|nomor|#)?\s*\d+\b/i, ' ')
      .replace(/\b(?:no\.?|nomor|#)\s*\d+\b/i, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    let vol: number | null = null;
    const volUnitMatch = withoutRow.match(/(\d+(?:[.,]\d+)?)\s*(?:m3|m³|kubik|kbk)\b/i);
    if (volUnitMatch) {
      vol = parseFloat(volUnitMatch[1].replace(',', '.'));
    } else {
      const volAfterKeyword = withoutRow.match(
        /\b(?:produksi|loading|load|mixing|kirim|cor|vol|volume)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\b/i
      );
      if (volAfterKeyword) {
        vol = parseFloat(volAfterKeyword[1].replace(',', '.'));
      }
    }

    if (rowNo && vol !== null && Number.isFinite(vol) && vol > 0) {
      return {
        type: 'DISPATCH_PRODUCTION',
        rowNo,
        volume: vol,
        topupVolume,
        targetBpId,
      };
    }
    return {
      type: 'UNKNOWN',
      rawText: cleaned,
      hint: 'Format produksi belum lengkap. Contoh: jadwal no 1 produksi 3 m3 (atau tambah bp 2 / topup 1)',
    };
  }

  // 6. Aktifkan / Buka Jalur (e.g. "jadwal no 1 buka jalur", "buka jalur no 1 bp 2")
  if (/\b(?:buka\s*jalur|aktifkan\s*jalur|aktifkan\s*buka\s*jalur|open\s*jalur)\b/.test(core)) {
    const rowNo = extractRowNumber(core);
    if (rowNo) {
      return {
        type: 'OPEN_BUKA_JALUR',
        rowNo,
        targetBpId,
      };
    }
    if (/^(?:cek|lihat|daftar|list|info)?\s*buka\s*jalur$/i.test(core)) {
      return { type: 'CHECK_BUKA_JALUR' };
    }
    return {
      type: 'UNKNOWN',
      rawText: cleaned,
      hint: 'Sebutkan nomor jalur. Contoh: jadwal no 1 buka jalur',
    };
  }

  // 7. Ubah / Set BP Tujuan pada baris Buka Jalur (e.g. "jadwal no 1 bp 2", "jadwal no 1 pindah ke bp 3")
  if (targetBpId) {
    const rowNo = extractRowNumber(core);
    if (rowNo && (core.length <= 30 || /\b(?:set|ubah|ganti|pindah|ke|tujuan|pilih)\b/.test(core))) {
      return {
        type: 'SET_ROW_BP',
        rowNo,
        targetBpId,
      };
    }
  }

  // 8. Cek Data & Status
  if (/\b(?:bhp|buku\s*harian|rekap|realisasi)\b/.test(core)) {
    return { type: 'CHECK_BHP' };
  }
  if (/\b(?:status|antrian|antrean|queue|monitor|hmi)\b/.test(core)) {
    return { type: 'CHECK_STATUS' };
  }
  if (/\b(?:buka\s*jalur|jalur\s*aktif)\b/.test(core)) {
    return { type: 'CHECK_BUKA_JALUR' };
  }
  if (/\b(?:jadwal|schedule)\b/.test(core)) {
    return { type: 'CHECK_JADWAL' };
  }

  return {
    type: 'UNKNOWN',
    rawText: cleaned,
  };
}

export function buildTicketingTelegramHelpText(activeBpLabels: string[] = ['BP 1']): string {
  const bpList = activeBpLabels.length > 0 ? activeBpLabels.join(', ') : 'BP 1';
  return (
    `📋 PANDUAN PERINTAH BOT FRP ADMIN TICKETING\n` +
    `BP Aktif: ${bpList}\n\n` +
    `📸 Scan Foto / PDF Jadwal Otomatis:\n` +
    `• Kirim langsung FOTO atau PDF daftar jadwal ke bot ini\n` +
    `  → Otomatis dibaca & langsung masuk ke Jadwal Hari Ini!\n\n` +
    `1️⃣ Masukkan Jadwal ke Buka Jalur:\n` +
    `• jadwal no 1 masuk ke buka jalur\n` +
    `• jadwal no 1 masuk ke buka jalur bp 2\n\n` +
    `2️⃣ Aktifkan Buka Jalur (Sinkron ke HMI):\n` +
    `• jadwal no 1 buka jalur\n` +
    `• jadwal no 1 buka jalur bp 2\n\n` +
    `3️⃣ Kirim Perintah Produksi / Antrian:\n` +
    `• jadwal no 1 produksi 3 m3\n` +
    `• jadwal no 2 produksi 4 m3 bp 2\n` +
    `• jadwal no 1 produksi 5 m3 bp 1 topup 1\n` +
    `  (Jika BP sedang PROSES, otomatis masuk ANTRIAN : 1)\n\n` +
    `4️⃣ Ganti BP Tujuan Baris:\n` +
    `• jadwal no 1 set bp 2\n\n` +
    `5️⃣ Batalkan Antrian (sebelum PROSES di HMI):\n` +
    `• batal antrian\n` +
    `• batal antrian no 2\n` +
    `• batal antrian bp 1\n\n` +
    `6️⃣ Tutup Jalur Baris:\n` +
    `• tutup jalur no 1\n\n` +
    `7️⃣ Cek Data & Monitoring:\n` +
    `• cek jadwal\n` +
    `• cek buka jalur\n` +
    `• cek status\n` +
    `• cek bhp`
  );
}
