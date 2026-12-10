// Service & Command Parser untuk Bot Telegram Terintegrasi di Electron HMI

export interface TelegramWhitelistEntry {
  chatId: string;
  name: string;
  username?: string;
  addedAt: string;
}

export interface TelegramBotConfig {
  enabled: boolean;
  botToken: string;
  botUsername: string;
  whitelist: TelegramWhitelistEntry[];
  minPressurePsi: number;
  preWarningSec: number;
  compressorTimeoutMin: number;
  dumpWaitBeforeHornSec: number;
  hornRepeatIntervalSec: number;
  dumpAlertTelegramMin: number;
}

export interface TelegramBotStatus {
  state: 'OFF' | 'CONNECTING' | 'CONNECTED' | 'ERROR';
  botUsername: string;
  botFirstName: string;
  lastError: string | null;
  lastPollAt: number | null;
}

export interface TelegramDiscoveredSender {
  chatId: string;
  name: string;
  username: string;
  lastText: string;
  seenAt: string;
}

export interface TelegramActivityLog {
  id: string;
  timestamp: string;
  direction: 'IN' | 'OUT' | 'SYSTEM';
  chatId: string;
  senderName: string;
  text: string;
  status: 'OK' | 'REJECTED' | 'ERROR' | 'INFO';
}

export interface TelegramIncomingCommand {
  chatId: string;
  fromId?: string;
  senderName: string;
  username?: string;
  text: string;
  messageId?: number;
  receivedAt: string;
  isLocalSimulation?: boolean;
}

export type ParsedTelegramCommand =
  | { kind: 'STATUS' }
  | { kind: 'CANCEL' }
  | { kind: 'WARMUP' }
  | { kind: 'CLEANING' }
  | { kind: 'BELL' }
  | { kind: 'PAUSE' }
  | { kind: 'RESUME' }
  | {
      kind: 'LOADING';
      recipeQuery: string;
      slump: string; // e.g. "10" or "12"
      volume: number; // e.g. 5 or 3.5
      siloNumber: number | null; // null => pakai silo terakhir yang digunakan
      dumpSemen: 1 | 2 | null; // D1 => 1, D2 => 2, null => pakai yang sedang aktif
    }
  | { kind: 'INVALID'; error: string };

export const DEFAULT_TELEGRAM_BOT_CONFIG: TelegramBotConfig = {
  enabled: false,
  botToken: '',
  botUsername: '',
  whitelist: [],
  minPressurePsi: 60,
  preWarningSec: 8,
  compressorTimeoutMin: 5,
  dumpWaitBeforeHornSec: 20,
  hornRepeatIntervalSec: 15,
  dumpAlertTelegramMin: 3,
};

const LOCAL_STORAGE_KEY = 'lisa_telegram_bot_config_v1';
const LOCAL_SIM_EVENT = 'lisa-telegram-sim-command';
const LOCAL_LOG_EVENT = 'lisa-telegram-local-log';

function getElectronApi(): any {
  return typeof window !== 'undefined' ? (window as any).electronAPI : null;
}

export function isTelegramElectronAvailable(): boolean {
  const api = getElectronApi();
  return Boolean(api && typeof api.telegramGetConfig === 'function');
}

export async function loadTelegramBotConfig(): Promise<{
  config: TelegramBotConfig;
  status: TelegramBotStatus;
  discoveredSenders: TelegramDiscoveredSender[];
  activityLogs: TelegramActivityLog[];
}> {
  const api = getElectronApi();
  if (api && typeof api.telegramGetConfig === 'function') {
    try {
      const res = await api.telegramGetConfig();
      return {
        config: { ...DEFAULT_TELEGRAM_BOT_CONFIG, ...(res?.config || {}) },
        status: res?.status || {
          state: 'OFF',
          botUsername: '',
          botFirstName: '',
          lastError: null,
          lastPollAt: null,
        },
        discoveredSenders: Array.isArray(res?.discoveredSenders) ? res.discoveredSenders : [],
        activityLogs: Array.isArray(res?.activityLogs) ? res.activityLogs : [],
      };
    } catch {
      // fallback ke localStorage
    }
  }

  let saved = DEFAULT_TELEGRAM_BOT_CONFIG;
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      saved = { ...DEFAULT_TELEGRAM_BOT_CONFIG, ...JSON.parse(raw) };
    }
  } catch {}
  return {
    config: saved,
    status: {
      state: saved.enabled ? 'CONNECTED' : 'OFF',
      botUsername: saved.botUsername || '',
      botFirstName: '',
      lastError: null,
      lastPollAt: null,
    },
    discoveredSenders: [],
    activityLogs: [],
  };
}

export async function saveTelegramBotConfig(config: TelegramBotConfig): Promise<{
  ok: boolean;
  error?: string;
  config: TelegramBotConfig;
  status: TelegramBotStatus;
}> {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(config));
  } catch {}

  const api = getElectronApi();
  if (api && typeof api.telegramSaveConfig === 'function') {
    const res = await api.telegramSaveConfig(config);
    window.dispatchEvent(new CustomEvent('lisa-telegram-config-changed', { detail: res?.config || config }));
    return {
      ok: Boolean(res?.ok),
      error: res?.error,
      config: { ...DEFAULT_TELEGRAM_BOT_CONFIG, ...(res?.config || config) },
      status: res?.status || {
        state: config.enabled ? 'CONNECTING' : 'OFF',
        botUsername: config.botUsername,
        botFirstName: '',
        lastError: null,
        lastPollAt: null,
      },
    };
  }

  window.dispatchEvent(new CustomEvent('lisa-telegram-config-changed', { detail: config }));
  return {
    ok: true,
    config,
    status: {
      state: config.enabled ? 'CONNECTED' : 'OFF',
      botUsername: config.botUsername,
      botFirstName: '',
      lastError: null,
      lastPollAt: null,
    },
  };
}

export async function testTelegramBotConnection(token: string): Promise<{
  ok: boolean;
  botUsername?: string;
  botFirstName?: string;
  error?: string | null;
}> {
  const api = getElectronApi();
  if (api && typeof api.telegramTestConnection === 'function') {
    return api.telegramTestConnection(token);
  }
  return {
    ok: false,
    error: 'Tes koneksi langsung ke server Telegram hanya tersedia di aplikasi desktop Electron (.exe). Gunakan tombol Simulasi Uji Perintah di bawah untuk mengetes alur produksi.',
  };
}

export async function sendTelegramReply(chatId: string, text: string, isLocalSimulation?: boolean): Promise<boolean> {
  if (isLocalSimulation || !chatId || chatId === 'SIM_LOCAL') {
    window.dispatchEvent(
      new CustomEvent(LOCAL_LOG_EVENT, {
        detail: {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: new Date().toISOString(),
          direction: 'OUT',
          chatId: chatId || 'SIM_LOCAL',
          senderName: 'Bot HMI (Simulasi)',
          text,
          status: 'OK',
        } as TelegramActivityLog,
      })
    );
    return true;
  }

  const api = getElectronApi();
  if (api && typeof api.telegramSendMessage === 'function') {
    try {
      const res = await api.telegramSendMessage(chatId, text);
      return Boolean(res?.ok);
    } catch {
      return false;
    }
  }
  return false;
}

export async function clearTelegramLogs(): Promise<void> {
  const api = getElectronApi();
  if (api && typeof api.telegramClearLogs === 'function') {
    try {
      await api.telegramClearLogs();
    } catch {}
  }
}

/**
 * Trigger perintah simulasi lokal dari menu Admin → Bot Telegram agar bisa dites 1-klik
 * di mode SIMULASI maupun PRODUKSI tanpa harus menunggu pesan dari HP.
 */
export function dispatchSimulatedTelegramCommand(text: string, senderName = 'Admin Uji Coba'): void {
  const payload: TelegramIncomingCommand = {
    chatId: 'SIM_LOCAL',
    fromId: 'SIM_LOCAL',
    senderName,
    text: text.trim(),
    receivedAt: new Date().toISOString(),
    isLocalSimulation: true,
  };
  window.dispatchEvent(
    new CustomEvent(LOCAL_LOG_EVENT, {
      detail: {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: payload.receivedAt,
        direction: 'IN',
        chatId: 'SIM_LOCAL',
        senderName,
        text: payload.text,
        status: 'OK',
      } as TelegramActivityLog,
    })
  );
  window.dispatchEvent(new CustomEvent(LOCAL_SIM_EVENT, { detail: payload }));
}

export function subscribeSimulatedTelegramCommands(
  handler: (cmd: TelegramIncomingCommand) => void
): () => void {
  const listener = (e: Event) => {
    const custom = e as CustomEvent<TelegramIncomingCommand>;
    if (custom.detail) handler(custom.detail);
  };
  window.addEventListener(LOCAL_SIM_EVENT, listener);
  return () => window.removeEventListener(LOCAL_SIM_EVENT, listener);
}

export function subscribeLocalTelegramLogs(
  handler: (entry: TelegramActivityLog) => void
): () => void {
  const listener = (e: Event) => {
    const custom = e as CustomEvent<TelegramActivityLog>;
    if (custom.detail) handler(custom.detail);
  };
  window.addEventListener(LOCAL_LOG_EVENT, listener);
  return () => window.removeEventListener(LOCAL_LOG_EVENT, listener);
}

/**
 * Mem-parse perintah teks Telegram secara fleksibel.
 * Contoh valid:
 *  - "loading k225 slump 10 volume 5m3 silo 2 d1"
 *  - "loading k225 slump 10 volume 5m3 d2"
 *  - "k225 5 slump 10"
 *  - "k225 5 slump 10 d2"
 *  - "k300 3.5 slump 12 silo 1 d1"
 *  - "bel" (klakson ON 2 detik)
 *  - "pause" / "lanjut"
 *  - "pemanasan" / "warm up"
 *  - "cuci mixer" / "cleaning"
 *  - "status" / "stop" / "batal"
 */
export function parseTelegramCommand(rawText: string): ParsedTelegramCommand {
  const cleaned = String(rawText || '')
    .replace(/\s+/g, ' ')
    .trim();
  const lower = cleaned.toLowerCase();

  if (!cleaned) {
    return { kind: 'INVALID', error: 'Pesan kosong.' };
  }

  if (lower === 'status' || lower === '/status' || lower === 'cek status') {
    return { kind: 'STATUS' };
  }

  if (
    lower === 'bel' ||
    lower === '/bel' ||
    lower === 'bell' ||
    lower === '/bell' ||
    lower === 'klakson' ||
    lower === '/klakson'
  ) {
    return { kind: 'BELL' };
  }

  if (
    lower === 'pause' ||
    lower === '/pause' ||
    lower === 'jeda' ||
    lower === '/jeda'
  ) {
    return { kind: 'PAUSE' };
  }

  if (
    lower === 'lanjut' ||
    lower === '/lanjut' ||
    lower === 'lanjutkan' ||
    lower === 'resume' ||
    lower === '/resume' ||
    lower === 'continue' ||
    lower === '/continue'
  ) {
    return { kind: 'RESUME' };
  }

  if (
    lower === 'batal' ||
    lower === '/batal' ||
    lower === 'cancel' ||
    lower === '/cancel' ||
    lower === 'stop' ||
    lower === '/stop' ||
    lower === 'berhenti' ||
    lower === 'stop pemanasan' ||
    lower === 'stop warm up' ||
    lower === 'stop warmup' ||
    lower === 'stop cuci' ||
    lower === 'stop cuci mixer' ||
    lower === 'stop cleaning'
  ) {
    return { kind: 'CANCEL' };
  }

  if (
    lower === 'pemanasan' ||
    lower === '/pemanasan' ||
    lower === 'warm up' ||
    lower === 'warmup' ||
    lower === '/warmup' ||
    lower === 'warm-up'
  ) {
    return { kind: 'WARMUP' };
  }

  if (
    lower === 'cuci mixer' ||
    lower === 'cucimixer' ||
    lower === '/cucimixer' ||
    lower === 'cleaning' ||
    lower === '/cleaning' ||
    lower === 'cleaning mixer'
  ) {
    return { kind: 'CLEANING' };
  }

  // Izinkan perintah loading baik DENGAN kata "loading" maupun TANPA kata "loading"
  // selama mengandung indikator order beton (slump / volume / m3).
  const hasLoadingPrefix = /^\/?loading\b/i.test(cleaned);
  const hasSlumpToken = /\b(?:slump|sl)\s*[:=]?\s*\d+(?:[.,]\d+)?\s*(?:cm)?\b/i.test(cleaned);
  const hasExplicitVolToken =
    /\b(?:volume|vol)\s*[:=]?\s*\d+(?:[.,]\d+)?\s*(?:m3|m³|kubik|kbk)?\b/i.test(cleaned) ||
    /\b\d+(?:[.,]\d+)?\s*(?:m3|m³|kubik|kbk)\b/i.test(cleaned);

  if (!hasLoadingPrefix && !hasSlumpToken && !hasExplicitVolToken) {
    return {
      kind: 'INVALID',
      error:
        'Format tidak dikenali.\nGunakan:\n• loading k225 slump 10 volume 5m3 silo 2 d1\n• k225 5 slump 10 (atau tambah d1/d2 / silo 2)\n• bel (klakson 2 dtk)\n• pause / lanjut\n• pemanasan / warm up\n• cuci mixer / cleaning\n• status / stop / batal',
    };
  }

  // Ambil segmen setelah kata "loading" (jika ada)
  const body = cleaned.replace(/^\/?loading\b[:\s-]*/i, '').trim();

  // Ekstrak Slump (mendukung "slump 10", "slump 10cm", "sl 12")
  const slumpRegex = /\b(?:slump|sl)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(?:cm)?\b/i;
  const slumpMatch = body.match(slumpRegex);
  if (!slumpMatch) {
    return {
      kind: 'INVALID',
      error: 'Parameter SLUMP tidak ditemukan.\nContoh: k225 5 slump 10  atau  loading k225 slump 10 volume 5m3 silo 2 d1',
    };
  }
  const slumpVal = slumpMatch[1].replace(',', '.');

  // Ekstrak Silo Semen (OPSIONAL — jika tidak ditulis, gunakan silo terakhir dipakai)
  const siloRegex = /\bsilo\s*(?:semen\s*)?[:=#-]?\s*(\d+)\b/i;
  const siloMatch = body.match(siloRegex);
  let siloNumber: number | null = null;
  if (siloMatch) {
    const parsedSilo = parseInt(siloMatch[1], 10);
    if (!Number.isFinite(parsedSilo) || parsedSilo < 1 || parsedSilo > 6) {
      return {
        kind: 'INVALID',
        error: `Nomor Silo "${siloMatch[1]}" tidak valid. Pilihan silo adalah 1 sampai 6.`,
      };
    }
    siloNumber = parsedSilo;
  }

  // Ekstrak Dumping Semen D1 / D2 (OPSIONAL — jika tidak ditulis, gunakan yang sedang aktif)
  const dumpSemenRegex = /\b(?:d\s*([12])|dump(?:ing)?\s*(?:semen\s*)?([12]))\b/i;
  const dumpMatch = body.match(dumpSemenRegex);
  let dumpSemen: 1 | 2 | null = null;
  if (dumpMatch) {
    const rawDump = dumpMatch[1] || dumpMatch[2];
    dumpSemen = rawDump === '2' ? 2 : 1;
  }

  // Buang fragmen slump, silo, dan D1/D2 terlebih dahulu agar ekstraksi volume & mutu bersih
  let remainder = body
    .replace(new RegExp(slumpRegex.source, 'gi'), ' ')
    .replace(new RegExp(siloRegex.source, 'gi'), ' ')
    .replace(new RegExp(dumpSemenRegex.source, 'gi'), ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Ekstrak Volume:
  // 1) Format eksplisit: "volume 5m3", "vol 3.5", "volume 4,5 kubik"
  // 2) Format satuan tanpa kata volume: "5m3", "3.5 m³", "4 kubik"
  // 3) Format singkat tanpa kata volume/m3: misal "k225 5" atau "fc 25 6"
  let volume: number | null = null;
  let rawVolStr = '';

  const volKeywordRegex = /\b(?:volume|vol)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(?:m3|m³|kubik|kbk)?\b/i;
  const volUnitRegex = /\b(\d+(?:[.,]\d+)?)\s*(?:m3|m³|kubik|kbk)\b/i;

  const volKwMatch = remainder.match(volKeywordRegex);
  if (volKwMatch) {
    rawVolStr = volKwMatch[1];
    volume = parseFloat(rawVolStr.replace(',', '.'));
    remainder = remainder.replace(volKeywordRegex, ' ').replace(/\s+/g, ' ').trim();
  } else {
    const volUnitMatch = remainder.match(volUnitRegex);
    if (volUnitMatch) {
      rawVolStr = volUnitMatch[1];
      volume = parseFloat(rawVolStr.replace(',', '.'));
      remainder = remainder.replace(volUnitRegex, ' ').replace(/\s+/g, ' ').trim();
    } else {
      // Cari angka berdiri sendiri sebagai volume (prioritas token angka terakhir yang <= 25,
      // sehingga nama mutu seperti "k 225 5" atau "fc 25 6" tetap memisahkan mutu & volume dengan akurat)
      const tokens = remainder.split(' ').filter(Boolean);
      const numericIndices: number[] = [];
      tokens.forEach((tok, idx) => {
        if (/^\d+(?:[.,]\d+)?$/.test(tok)) {
          numericIndices.push(idx);
        }
      });

      let chosenIdx = -1;
      for (let i = numericIndices.length - 1; i >= 0; i--) {
        const idx = numericIndices[i];
        const prevTok = idx > 0 ? tokens[idx - 1].toLowerCase() : '';
        const val = parseFloat(tokens[idx].replace(',', '.'));
        // Jika angka berada tepat setelah prefix mutu huruf saja (misal "fc 25" atau "k 225") DAN hanya ada 1 angka, jangan salah ambil sebagai volume
        const looksLikeGradeNumber =
          /^(?:k|fc|fs|b|mutu)$/.test(prevTok) && numericIndices.length === 1;
        if (!looksLikeGradeNumber && Number.isFinite(val) && val > 0 && val <= 25) {
          chosenIdx = idx;
          break;
        }
      }

      if (chosenIdx !== -1) {
        rawVolStr = tokens[chosenIdx];
        volume = parseFloat(rawVolStr.replace(',', '.'));
        tokens.splice(chosenIdx, 1);
        remainder = tokens.join(' ').trim();
      }
    }
  }

  if (volume === null || !Number.isFinite(volume)) {
    return {
      kind: 'INVALID',
      error: 'Parameter VOLUME tidak ditemukan.\nContoh: k225 5 slump 10  atau  loading k225 slump 10 volume 5m3 silo 2',
    };
  }
  if (volume <= 0 || volume > 25) {
    return {
      kind: 'INVALID',
      error: `Volume "${rawVolStr}" tidak valid. Masukkan volume antara 0.25 sampai 25 m³.`,
    };
  }

  const recipeQuery = remainder.replace(/\s+/g, ' ').trim();
  if (!recipeQuery) {
    return {
      kind: 'INVALID',
      error: 'Nama Mutu / JMF tidak ditemukan.\nContoh: k225 5 slump 10  atau  loading k225 slump 10 volume 5m3 silo 2',
    };
  }

  return {
    kind: 'LOADING',
    recipeQuery,
    slump: slumpVal,
    volume,
    siloNumber,
    dumpSemen,
  };
}

/**
 * Mencocokkan nama mutu dari Telegram (misal "k225", "K-225", "fc25") ke daftar JMF aktif di HMI.
 */
export function matchRecipeByTelegramQuery<T extends { name: string }>(
  query: string,
  recipes: T[]
): T | null {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const qNorm = norm(query);
  if (!qNorm || !Array.isArray(recipes) || recipes.length === 0) return null;

  // 1. Exact normalized match (misal "k225" == "K-225" atau "K225")
  const exact = recipes.find((r) => norm(r.name) === qNorm);
  if (exact) return exact;

  // 2. StartsWith match (misal "k225" cocok dengan "K-225 NFA")
  const starts = recipes.find((r) => norm(r.name).startsWith(qNorm));
  if (starts) return starts;

  // 3. Contains match
  const contains = recipes.find((r) => norm(r.name).includes(qNorm));
  return contains || null;
}
