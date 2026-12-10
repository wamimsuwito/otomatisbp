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
  | {
      kind: 'LOADING';
      recipeQuery: string;
      slump: string; // e.g. "10" or "12"
      volume: number; // e.g. 5 or 3.5
      siloNumber: number | null; // null => pakai silo terakhir yang digunakan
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
 *  - "loading k225 slump 10 volume 5m3 silo 2"
 *  - "loading k225 slump 10 volume 5m3"
 *  - "loading K-300 slump 12cm vol 3.5 m3 silo 1"
 *  - "loading fc 25 slump 10 volume 4,5m3"
 *  - "status"
 *  - "batal"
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

  if (!/^\/?loading\b/i.test(cleaned)) {
    return {
      kind: 'INVALID',
      error:
        'Format tidak dikenali.\nGunakan:\n• loading k225 slump 10 volume 5m3 silo 2\n• loading k225 slump 10 volume 5m3\n• pemanasan / warm up\n• cuci mixer / cleaning\n• status\n• stop / batal',
    };
  }

  // Ambil segmen setelah kata "loading"
  const body = cleaned.replace(/^\/?loading\b[:\s-]*/i, '').trim();

  // Ekstrak Slump (opsional "cm")
  const slumpMatch = body.match(/\bslump\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(?:cm)?\b/i);
  if (!slumpMatch) {
    return {
      kind: 'INVALID',
      error: 'Parameter SLUMP tidak ditemukan.\nContoh: loading k225 slump 10 volume 5m3 silo 2',
    };
  }
  const slumpVal = slumpMatch[1].replace(',', '.');

  // Ekstrak Volume (mendukung "volume 5m3", "volume 5 m3", "vol 3.5", "volume 4,5m³")
  const volMatch = body.match(/\b(?:volume|vol)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(?:m3|m³|kubik)?\b/i);
  if (!volMatch) {
    return {
      kind: 'INVALID',
      error: 'Parameter VOLUME tidak ditemukan.\nContoh: loading k225 slump 10 volume 5m3 silo 2',
    };
  }
  const volume = parseFloat(volMatch[1].replace(',', '.'));
  if (!Number.isFinite(volume) || volume <= 0 || volume > 25) {
    return {
      kind: 'INVALID',
      error: `Volume "${volMatch[1]}" tidak valid. Masukkan volume antara 0.25 sampai 25 m³.`,
    };
  }

  // Ekstrak Silo Semen (OPSIONAL — jika tidak ditulis, gunakan silo terakhir dipakai)
  const siloMatch = body.match(/\bsilo\s*(?:semen\s*)?[:=#-]?\s*(\d+)\b/i);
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

  // Ekstrak Nama Mutu / JMF dengan membuang fragmen slump, volume, dan silo
  const recipeQuery = body
    .replace(/\bslump\s*[:=]?\s*\d+(?:[.,]\d+)?\s*(?:cm)?\b/gi, '')
    .replace(/\b(?:volume|vol)\s*[:=]?\s*\d+(?:[.,]\d+)?\s*(?:m3|m³|kubik)?\b/gi, '')
    .replace(/\bsilo\s*(?:semen\s*)?[:=#-]?\s*\d+\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!recipeQuery) {
    return {
      kind: 'INVALID',
      error: 'Nama Mutu / JMF tidak ditemukan.\nContoh: loading k225 slump 10 volume 5m3 silo 2',
    };
  }

  return {
    kind: 'LOADING',
    recipeQuery,
    slump: slumpVal,
    volume,
    siloNumber,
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
