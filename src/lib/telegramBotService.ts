// Service & Command Parser untuk Bot Telegram Terintegrasi di Electron HMI
import { IS_DEMO_MODE } from './demoMode';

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
  requirePressureSensor: boolean;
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
  | { kind: 'MOISTURE_CONTROL'; airPercent: number }
  | { kind: 'SILO_STOCK'; siloNumber: number | null }
  | { kind: 'PRODUCTION_SUMMARY'; targetDate: 'TODAY' | 'YESTERDAY' | string }
  | {
      kind: 'LOADING';
      recipeQuery: string;
      slump: string; // e.g. "10" or "12"
      volume: number; // e.g. 5 or 3.5
      siloNumber: number | null; // null => pakai silo terakhir yang digunakan
      dumpSemen: 1 | 2 | null; // D1 => 1, D2 => 2, null => pakai yang sedang aktif
      moistureAirPercent: number | null; // mc 10 => +10%, mc -5 => -5% (khusus air)
      projectName: string; // opsional: nama proyek / pelanggan
      projectLocation: string; // opsional: lokasi proyek
    }
  | {
      kind: 'MASS_LOADING';
      recipeQuery: string;
      slump: string;
      totalVolume: number; // e.g. 30 atau 100
      volumePerTruck: number; // e.g. 6
      truckVolumes: number[]; // e.g. [6, 6, 6, 6, 6] atau [6, ..., 6, 4]
      siloNumber: number | null;
      dumpSemen: 1 | 2 | null;
      moistureAirPercent: number | null;
      projectName: string; // opsional: nama proyek / pelanggan
      projectLocation: string; // opsional: lokasi proyek
    }
  | { kind: 'INVALID'; error: string };

/**
 * Membagi total volume produksi masal ke antrean volume per truk.
 * Contoh: (30, 6) => [6, 6, 6, 6, 6]; (100, 6) => [6 x 16, 4].
 */
export function splitMassProductionVolumes(totalVolume: number, volumePerTruck: number): number[] {
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const total = round2(totalVolume);
  const perTruck = round2(volumePerTruck);
  if (!Number.isFinite(total) || !Number.isFinite(perTruck) || total <= 0 || perTruck <= 0) {
    return [];
  }
  const trucks: number[] = [];
  let remaining = total;
  while (remaining > 0.009) {
    if (remaining >= perTruck - 0.009) {
      trucks.push(perTruck);
      remaining = round2(remaining - perTruck);
    } else {
      trucks.push(round2(remaining));
      remaining = 0;
    }
    if (trucks.length >= 500) break;
  }
  return trucks;
}

export const DEFAULT_TELEGRAM_BOT_CONFIG: TelegramBotConfig = {
  enabled: false,
  botToken: '',
  botUsername: '',
  whitelist: [],
  requirePressureSensor: false,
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
  if (IS_DEMO_MODE) return false;
  if (isLocalSimulation || !chatId || chatId === 'SIM_LOCAL') {
    window.dispatchEvent(
      new CustomEvent(LOCAL_LOG_EVENT, {
        detail: {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: new Date().toISOString(),
          direction: 'OUT',
          chatId: chatId || 'SIM_LOCAL',
          senderName: 'Bot HMI',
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
    lower === 'batal masal' ||
    lower === 'batal massal' ||
    lower === 'stop masal' ||
    lower === 'stop massal' ||
    lower === 'cancel masal' ||
    lower === 'cancel massal' ||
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

  // Perintah Cek Produksi Saat Ini / Hari Ini / Kemarin / Tanggal Tertentu:
  // Contoh: "produksi saat ini", "produksi hari ini", "produksi kemarin", "produksi?", "laporan harian", "produksi 10-12-2026"
  const prodSummaryMatch = cleaned.match(
    /^\/?(?:(?:cek|info|total|rekap|laporan|berapa)\s+)?(?:produksi|laporan(?:\s+harian|\s+produksi)?)(?:\s+(saat\s+ini|hari\s+ini|sekarang|now|today|kemarin|yesterday|harian|\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4}))?\s*\??$/i
  );
  if (prodSummaryMatch) {
    const rawArg = (prodSummaryMatch[1] || '').trim().toLowerCase();
    if (!rawArg || rawArg === 'saat ini' || rawArg === 'hari ini' || rawArg === 'sekarang' || rawArg === 'now' || rawArg === 'today' || rawArg === 'harian') {
      return { kind: 'PRODUCTION_SUMMARY', targetDate: 'TODAY' };
    }
    if (rawArg === 'kemarin' || rawArg === 'yesterday') {
      return { kind: 'PRODUCTION_SUMMARY', targetDate: 'YESTERDAY' };
    }
    // Format YYYY-MM-DD atau YYYY/MM/DD
    const isoMatch = rawArg.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
    if (isoMatch) {
      const y = isoMatch[1];
      const m = isoMatch[2].padStart(2, '0');
      const d = isoMatch[3].padStart(2, '0');
      return { kind: 'PRODUCTION_SUMMARY', targetDate: `${y}-${m}-${d}` };
    }
    // Format DD-MM-YYYY atau DD/MM/YYYY
    const dmyMatch = rawArg.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (dmyMatch) {
      const d = dmyMatch[1].padStart(2, '0');
      const m = dmyMatch[2].padStart(2, '0');
      const y = dmyMatch[3];
      return { kind: 'PRODUCTION_SUMMARY', targetDate: `${y}-${m}-${d}` };
    }
    return { kind: 'PRODUCTION_SUMMARY', targetDate: 'TODAY' };
  }

  // Perintah Cek Stok Semen dalam Silo:
  // Contoh: "stok silo 1?", "stok silo 2", "cek stok silo 1", "stok semen?", "stok silo", "silo 1?"
  const siloStockMatch = cleaned.match(
    /^\/?(?:(?:cek\s+)?(?:stok|stock|isi|sisa)(?:\s+semen)?(?:\s+di)?(?:\s+dalam)?(?:\s+silo)?|cek\s+silo|silo)(?:\s*(?:semen\s*)?[:=#-]?\s*(\d+))?\s*\??$/i
  );
  if (siloStockMatch) {
    const rawNum = siloStockMatch[1];
    const siloNum = rawNum ? parseInt(rawNum, 10) : null;
    return { kind: 'SILO_STOCK', siloNumber: siloNum };
  }

  // Perintah Moisture Control khusus Air:
  // Contoh: "mc 10", "mc +10", "mc -5", "mc -5%", "mc 0", "mc off", "moisture control -5"
  const standaloneMcMatch = cleaned.match(
    /^\/?(?:mc|moisture(?:\s+control)?)\s*[:=]?\s*(off|reset|normal|[+-]?\s*\d+(?:[.,]\d+)?)\s*%?$/i
  );
  if (standaloneMcMatch) {
    const rawToken = standaloneMcMatch[1].trim().toLowerCase();
    let airPercent = 0;
    if (rawToken !== 'off' && rawToken !== 'reset' && rawToken !== 'normal') {
      airPercent = parseFloat(rawToken.replace(/\s+/g, '').replace(',', '.'));
      if (!Number.isFinite(airPercent)) {
        return {
          kind: 'INVALID',
          error:
            'Nilai Moisture Control tidak valid.\nContoh: mc 10 (air +10%), mc -5 (air -5%), mc 0 (normal).',
        };
      }
      if (airPercent < -50 || airPercent > 50) {
        return {
          kind: 'INVALID',
          error: `Nilai Moisture Control Air "${airPercent}%" di luar batas aman (-50% s/d +50%).\nContoh: mc 10 atau mc -5.`,
        };
      }
    }
    return { kind: 'MOISTURE_CONTROL', airPercent };
  }

  if (/^\/?(?:mc|moisture(?:\s+control)?)$/i.test(cleaned)) {
    return {
      kind: 'INVALID',
      error:
        'Masukkan angka persen untuk Moisture Control Air.\nContoh:\n• mc 10 (tambah air 10%)\n• mc -5 (kurangi air 5%)\n• mc 0 (reset normal)',
    };
  }

  // Deteksi perintah Produksi Masal:
  // Contoh: "Masal k225 vol 30m3 slump 12 @6", "masal k225 100m3 slump 12 @6 silo 2 d1"
  const hasMassPrefix = /^\/?(?:(?:produksi|loading)\s+)?mass?al\b/i.test(cleaned);
  const perTruckRegex =
    /(?:@\s*(\d+(?:[.,]\d+)?)\s*(?:m3|m³|kubik|kbk)?|\bper\s*(?:truk|truck|mobil|tm)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(?:m3|m³|kubik|kbk)?)(?=\s|$)/i;
  const hasPerTruckToken = perTruckRegex.test(cleaned);
  const isMassCommand = hasMassPrefix || hasPerTruckToken;

  // Izinkan perintah loading baik DENGAN kata "loading"/"masal" maupun TANPA kata tersebut
  // selama mengandung indikator order beton (slump / volume / m3 / @perTruk).
  const hasLoadingPrefix = /^\/?loading\b/i.test(cleaned);
  const hasSlumpToken = /\b(?:slump|sl)\s*[:=]?\s*\d+(?:[.,]\d+)?\s*(?:cm)?\b/i.test(cleaned);
  const hasExplicitVolToken =
    /\b(?:volume|vol)\s*[:=]?\s*\d+(?:[.,]\d+)?\s*(?:m3|m³|kubik|kbk)?\b/i.test(cleaned) ||
    /\b\d+(?:[.,]\d+)?\s*(?:m3|m³|kubik|kbk)\b/i.test(cleaned);

  if (!isMassCommand && !hasLoadingPrefix && !hasSlumpToken && !hasExplicitVolToken) {
    return {
      kind: 'INVALID',
      error:
        'Format tidak dikenali.\nGunakan:\n• loading k225 slump 10 volume 5m3 silo 2 d1 proyek Jembatan Musi lokasi Palembang\n• k225 5 slump 10 (tambah proyek ... lokasi ... jika perlu)\n• masal k225 vol 30m3 slump 12 @6 proyek Tol Baung lokasi KM 12\n• produksi saat ini / produksi kemarin (rekap produksi semua plant cabang)\n• stok silo 1? / stok semen (cek stok semen silo)\n• mc 10 / mc -5 / mc 0 (koreksi air +10% / -5% / normal)\n• bel (klakson 2 dtk)\n• pause / lanjut\n• pemanasan / warm up\n• cuci mixer / cleaning\n• status / stop / batal',
    };
  }

  // Ambil segmen setelah kata "loading" / "masal" / "produksi masal" (jika ada)
  const rawBody = cleaned
    .replace(/^\/?(?:(?:produksi|loading)\s+)?mass?al\b[:\s-]*/i, '')
    .replace(/^\/?loading\b[:\s-]*/i, '')
    .trim();

  // Ekstrak Nama Proyek / Pelanggan & Lokasi Proyek lebih dulu (opsional)
  // agar angka di dalam nama/lokasi proyek (mis. "KM 12", "No 5", "Gedung 2") tidak mengganggu parsing volume/slump.
  const fieldStopBoundary =
    '(?=\\s*(?:\\||;|(?:\\s+(?:(?:nama\\s+)?proyek|projek|pelanggan|customer|lokasi(?:\\s+proyek)?|lok|alamat|site|slump|sl|volume|vol|silo|mc|moisture|dump(?:ing)?|d\\s*[12]\\b|@|per\\s*(?:truk|truck|mobil|tm)\\b|\\d+(?:[.,]\\d+)?\\s*(?:m3|m³|kubik|kbk)\\b))|$))';
  const cleanMetaValue = (v: string) =>
    v
      .replace(/^[\s:|;=-]+/, '')
      .replace(/[\s|;=-]+$/, '')
      .replace(/\s+/g, ' ')
      .trim();

  let body = rawBody;
  let projectName = '';
  let projectLocation = '';

  const projectRegex = new RegExp(
    `(?:^|[\\s|;])(?:nama\\s+)?(?:proyek|projek|pelanggan|customer)\\s*[:=]?\\s*(.+?)${fieldStopBoundary}`,
    'i'
  );
  const projectMatch = body.match(projectRegex);
  if (projectMatch) {
    projectName = cleanMetaValue(projectMatch[1] || '');
    body = body.replace(projectMatch[0], ' ').replace(/\s+/g, ' ').trim();
  }

  const locationRegex = new RegExp(
    `(?:^|[\\s|;])(?:lokasi(?:\\s+proyek)?|lok|alamat|site)\\s*[:=]?\\s*(.+?)${fieldStopBoundary}`,
    'i'
  );
  const locationMatch = body.match(locationRegex);
  if (locationMatch) {
    projectLocation = cleanMetaValue(locationMatch[1] || '');
    body = body.replace(locationMatch[0], ' ').replace(/\s+/g, ' ').trim();
  }

  // Bersihkan separator "|" / ";" yang tersisa setelah ekstraksi proyek/lokasi
  body = body.replace(/[|;]+/g, ' ').replace(/\s+/g, ' ').trim();

  // Ekstrak Volume Per Truk untuk Produksi Masal (misal "@6", "@ 6m3", "per truk 6")
  let volumePerTruck: number | null = null;
  if (isMassCommand) {
    const perTruckMatch = body.match(perTruckRegex);
    if (!perTruckMatch) {
      return {
        kind: 'INVALID',
        error:
          'Volume per truk (@...) tidak ditemukan pada perintah Produksi Masal.\nContoh: Masal k225 vol 30m3 slump 12 @6',
      };
    }
    const rawPerTruck = (perTruckMatch[1] || perTruckMatch[2] || '').replace(',', '.');
    volumePerTruck = parseFloat(rawPerTruck);
    if (!Number.isFinite(volumePerTruck) || volumePerTruck <= 0 || volumePerTruck > 25) {
      return {
        kind: 'INVALID',
        error: `Volume per truk "@${rawPerTruck}" tidak valid. Masukkan antara 0.5 sampai 25 m³ per truk.`,
      };
    }
  }

  // Ekstrak Slump (mendukung "slump 10", "slump 10cm", "sl 12")
  const slumpRegex = /\b(?:slump|sl)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(?:cm)?\b/i;
  const slumpMatch = body.match(slumpRegex);
  if (!slumpMatch) {
    return {
      kind: 'INVALID',
      error: isMassCommand
        ? 'Parameter SLUMP tidak ditemukan.\nContoh: Masal k225 vol 30m3 slump 12 @6'
        : 'Parameter SLUMP tidak ditemukan.\nContoh: k225 5 slump 10  atau  loading k225 slump 10 volume 5m3 silo 2 d1',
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

  // Ekstrak Moisture Control Air opsional di dalam perintah loading (misal: "k225 5 slump 10 mc -5")
  const mcInlineRegex = /\b(?:mc|moisture(?:\s+control)?)\s*[:=]?\s*(off|reset|normal|[+-]?\s*\d+(?:[.,]\d+)?)\s*%?(?=\s|$)/i;
  const mcInlineMatch = body.match(mcInlineRegex);
  let moistureAirPercent: number | null = null;
  if (mcInlineMatch) {
    const rawMc = mcInlineMatch[1].trim().toLowerCase();
    if (rawMc === 'off' || rawMc === 'reset' || rawMc === 'normal') {
      moistureAirPercent = 0;
    } else {
      const parsedMc = parseFloat(rawMc.replace(/\s+/g, '').replace(',', '.'));
      if (!Number.isFinite(parsedMc) || parsedMc < -50 || parsedMc > 50) {
        return {
          kind: 'INVALID',
          error: `Nilai Moisture Control Air "${mcInlineMatch[1]}" tidak valid (batas aman -50% s/d +50%).`,
        };
      }
      moistureAirPercent = parsedMc;
    }
  }

  // Buang fragmen slump, silo, D1/D2, mc, dan @perTruk terlebih dahulu agar ekstraksi volume & mutu bersih
  let remainder = body
    .replace(new RegExp(slumpRegex.source, 'gi'), ' ')
    .replace(new RegExp(siloRegex.source, 'gi'), ' ')
    .replace(new RegExp(dumpSemenRegex.source, 'gi'), ' ')
    .replace(new RegExp(mcInlineRegex.source, 'gi'), ' ')
    .replace(new RegExp(perTruckRegex.source, 'gi'), ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Ekstrak Volume:
  // 1) Format eksplisit: "volume 5m3", "vol 30m3", "vol 3.5", "volume 4,5 kubik"
  // 2) Format satuan tanpa kata volume: "30m3", "5m3", "3.5 m³", "4 kubik"
  // 3) Format singkat tanpa kata volume/m3: misal "k225 5" atau "masal k225 30"
  const maxVolumeLimit = isMassCommand ? 2000 : 25;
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
      // Cari angka berdiri sendiri sebagai volume (prioritas token angka terakhir yang <= maxVolumeLimit,
      // sehingga nama mutu seperti "k 225 5" atau "fc 25 30" tetap memisahkan mutu & volume dengan akurat)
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
        if (!looksLikeGradeNumber && Number.isFinite(val) && val > 0 && val <= maxVolumeLimit) {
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
      error: isMassCommand
        ? 'Parameter TOTAL VOLUME tidak ditemukan.\nContoh: Masal k225 vol 30m3 slump 12 @6'
        : 'Parameter VOLUME tidak ditemukan.\nContoh: k225 5 slump 10  atau  loading k225 slump 10 volume 5m3 silo 2',
    };
  }
  if (volume <= 0 || volume > maxVolumeLimit) {
    return {
      kind: 'INVALID',
      error: isMassCommand
        ? `Total volume "${rawVolStr}" tidak valid. Masukkan total volume antara 0.5 sampai 2000 m³.`
        : `Volume "${rawVolStr}" tidak valid. Masukkan volume antara 0.25 sampai 25 m³.`,
    };
  }

  const recipeQuery = remainder.replace(/\s+/g, ' ').trim();
  if (!recipeQuery) {
    return {
      kind: 'INVALID',
      error: isMassCommand
        ? 'Nama Mutu / JMF tidak ditemukan.\nContoh: Masal k225 vol 30m3 slump 12 @6'
        : 'Nama Mutu / JMF tidak ditemukan.\nContoh: k225 5 slump 10  atau  loading k225 slump 10 volume 5m3 silo 2',
    };
  }

  if (isMassCommand && volumePerTruck !== null) {
    const truckVolumes = splitMassProductionVolumes(volume, volumePerTruck);
    if (truckVolumes.length === 0) {
      return {
        kind: 'INVALID',
        error: 'Gagal menghitung pembagian truk produksi masal. Periksa total volume dan @volumePerTruk.',
      };
    }
    return {
      kind: 'MASS_LOADING',
      recipeQuery,
      slump: slumpVal,
      totalVolume: Math.round(volume * 100) / 100,
      volumePerTruck: Math.round(volumePerTruck * 100) / 100,
      truckVolumes,
      siloNumber,
      dumpSemen,
      moistureAirPercent,
      projectName,
      projectLocation,
    };
  }

  return {
    kind: 'LOADING',
    recipeQuery,
    slump: slumpVal,
    volume,
    siloNumber,
    dumpSemen,
    moistureAirPercent,
    projectName,
    projectLocation,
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
