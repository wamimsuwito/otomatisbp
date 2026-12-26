// Protokol Perintah Jarak Jauh & Kunci Keselamatan (LOCAL / REMOTE + Exclusive Lock + TTL)
// Menghubungkan FRP Command Center (Kantor Pusat) <-> PC HMI Cabang melalui Firebase Firestore.

export const REMOTE_AGENT_CONFIG_KEY = 'frp_hmi_remote_agent_config_v1';
export const REMOTE_AGENT_CONFIG_EVENT = 'frp_hmi_remote_agent_config_updated';

export const REMOTE_COMMAND_DEFAULT_TTL_MS = 45_000; // Perintah > 45 detik otomatis kedaluwarsa (anti-eksekusi terlambat saat jaringan lag)
export const REMOTE_CONTROL_LOCK_TTL_MS = 10 * 60_000; // Lock operator pusat berlaku 10 menit (diperpanjang otomatis tiap heartbeat/aksi)

export interface HmiRemoteAllowedActions {
  allowStartStop: boolean;      // Start Mixing, Pause, Resume, Stop Normal
  allowMixerDoor: boolean;      // Buka / Tutup Pintu Mixer (tetap patuh interlock posisi truk)
  allowMoisture: boolean;       // Koreksi Air / Moisture Control (%)
  allowSiloSwitch: boolean;     // Pindah Silo Semen aktif (Silo 1..8)
  allowManualOutput: boolean;   // Kontrol manual perangkat (Kompresor, Klakson, Vibrator, dll.)
}

export interface HmiRemoteAgentConfig {
  remoteControlEnabled: boolean; // SAKLAR UTAMA: FALSE = LOCAL ONLY (AMAN), TRUE = IZINKAN KENDALI KANTOR PUSAT
  requireTruckConfirmForDoor: boolean; // Interlock: Pintu mixer tidak bisa dibuka remote sebelum posisi truk dikonfirmasi
  pollIntervalSec: 1.5 | 2 | 3;
  allowedActions: HmiRemoteAllowedActions;
  assignedBranchNote?: string;
}

export const DEFAULT_HMI_REMOTE_AGENT_CONFIG: HmiRemoteAgentConfig = {
  remoteControlEnabled: false,
  requireTruckConfirmForDoor: true,
  pollIntervalSec: 2,
  allowedActions: {
    allowStartStop: true,
    allowMixerDoor: true,
    allowMoisture: true,
    allowSiloSwitch: true,
    allowManualOutput: false,
  },
};

export function loadHmiRemoteAgentConfig(): HmiRemoteAgentConfig {
  try {
    const raw = localStorage.getItem(REMOTE_AGENT_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_HMI_REMOTE_AGENT_CONFIG, allowedActions: { ...DEFAULT_HMI_REMOTE_AGENT_CONFIG.allowedActions } };
    const parsed = JSON.parse(raw);
    const iv = Number(parsed?.pollIntervalSec);
    const pollIntervalSec: 1.5 | 2 | 3 = iv === 1.5 ? 1.5 : iv === 3 ? 3 : 2;
    const acts = parsed?.allowedActions && typeof parsed.allowedActions === 'object' ? parsed.allowedActions : {};
    return {
      remoteControlEnabled: Boolean(parsed?.remoteControlEnabled === true),
      requireTruckConfirmForDoor: parsed?.requireTruckConfirmForDoor !== false,
      pollIntervalSec,
      allowedActions: {
        allowStartStop: acts.allowStartStop !== false,
        allowMixerDoor: acts.allowMixerDoor !== false,
        allowMoisture: acts.allowMoisture !== false,
        allowSiloSwitch: acts.allowSiloSwitch !== false,
        allowManualOutput: Boolean(acts.allowManualOutput === true),
      },
      assignedBranchNote: typeof parsed?.assignedBranchNote === 'string' ? parsed.assignedBranchNote.slice(0, 120) : '',
    };
  } catch {
    return { ...DEFAULT_HMI_REMOTE_AGENT_CONFIG, allowedActions: { ...DEFAULT_HMI_REMOTE_AGENT_CONFIG.allowedActions } };
  }
}

export function saveHmiRemoteAgentConfig(next: HmiRemoteAgentConfig): HmiRemoteAgentConfig {
  const clean: HmiRemoteAgentConfig = {
    remoteControlEnabled: Boolean(next.remoteControlEnabled),
    requireTruckConfirmForDoor: next.requireTruckConfirmForDoor !== false,
    pollIntervalSec: next.pollIntervalSec === 1.5 ? 1.5 : next.pollIntervalSec === 3 ? 3 : 2,
    allowedActions: {
      allowStartStop: next.allowedActions?.allowStartStop !== false,
      allowMixerDoor: next.allowedActions?.allowMixerDoor !== false,
      allowMoisture: next.allowedActions?.allowMoisture !== false,
      allowSiloSwitch: next.allowedActions?.allowSiloSwitch !== false,
      allowManualOutput: Boolean(next.allowedActions?.allowManualOutput === true),
    },
    assignedBranchNote: typeof next.assignedBranchNote === 'string' ? next.assignedBranchNote.slice(0, 120) : '',
  };
  try {
    localStorage.setItem(REMOTE_AGENT_CONFIG_KEY, JSON.stringify(clean));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(REMOTE_AGENT_CONFIG_EVENT));
    }
  } catch {
    // ignore storage quota errors
  }
  return clean;
}

export interface RemoteControlLockInfo {
  operatorName: string;
  stationId: string;
  claimedAtMs: number;
  expiresAtMs: number;
}

export interface RemoteCommandAckSummary {
  commandId: string;
  type: RemoteCommandType;
  status: 'ACK_OK' | 'REJECTED' | 'ERROR';
  message: string;
  issuedBy: string;
  executedAtMs: number;
}

export interface LiveMirrorRemoteMeta {
  remoteControlEnabled: boolean;
  requireTruckConfirmForDoor: boolean;
  truckReadyConfirmed: boolean;
  allowedActions: HmiRemoteAllowedActions;
  activeLock: RemoteControlLockInfo | null;
  alarmMessage: string;
  pendingTicketingCount: number;
  moisture: {
    enabled: boolean;
    pasir: number;
    batu: number;
    air: number;
  };
  mixerCapacityM3: number;
  availableRecipes: Array<{ id: string; name: string }>;
  lastAck: RemoteCommandAckSummary | null;
}

export type RemoteCommandType =
  | 'CLAIM_CONTROL'
  | 'RELEASE_CONTROL'
  | 'START_BATCH'
  | 'PAUSE_BATCH'
  | 'RESUME_BATCH'
  | 'STOP_BATCH'
  | 'EMERGENCY_STOP'
  | 'SET_BATCHING_MODE'
  | 'SET_ACTIVE_SILO'
  | 'SET_MOISTURE_WATER'
  | 'CONFIRM_TRUCK_READY'
  | 'MIXER_DOOR_OPEN'
  | 'MIXER_DOOR_CLOSE'
  | 'TOGGLE_DEVICE'
  | 'SOUND_HORN'
  | 'PING_HEARTBEAT';

export type RemoteCommandStatus =
  | 'PENDING'
  | 'ACK_OK'
  | 'REJECTED'
  | 'EXPIRED'
  | 'ERROR';

export interface CloudRemoteCommandDoc {
  commandId: string;
  targetDocId: string;
  targetBranch: string;
  targetBpCode: string;
  type: RemoteCommandType;
  payload: Record<string, any>;
  issuedBy: string;
  stationId: string;
  createdAtMs: number;
  expiresAtMs: number;
  status: RemoteCommandStatus;
  resultMessage: string;
  executedAtMs: number | null;
}

export interface SendRemoteCommandInput {
  targetDocId: string;
  targetBranch: string;
  targetBpCode: string;
  type: RemoteCommandType;
  payload?: Record<string, any>;
  issuedBy: string;
  stationId: string;
  ttlMs?: number;
}

export function generateRemoteCommandId(targetDocId: string): string {
  const seg = String(targetDocId || 'PLANT').replace(/[^A-Z0-9_-]/gi, '').slice(0, 24);
  const rand = Math.random().toString(36).substring(2, 8).toUpperCase();
  return `CMD_${Date.now()}_${seg}_${rand}`;
}

function getElectronApi(): any {
  if (typeof window === 'undefined') return null;
  return (window as any).electronAPI || null;
}

export async function sendCloudRemoteCommand(
  input: SendRemoteCommandInput
): Promise<{ ok: boolean; command?: CloudRemoteCommandDoc; error?: string }> {
  const api = getElectronApi();
  if (!api || typeof api.cloudRemoteSendCommand !== 'function') {
    return {
      ok: false,
      error: 'Pengiriman perintah Cloud tersedia pada aplikasi Desktop Electron FRP Command Center.',
    };
  }
  const now = Date.now();
  const ttlMs = Math.max(10_000, Math.min(120_000, Number(input.ttlMs) || REMOTE_COMMAND_DEFAULT_TTL_MS));
  const commandId = generateRemoteCommandId(input.targetDocId);
  return api.cloudRemoteSendCommand({
    commandId,
    targetDocId: input.targetDocId,
    targetBranch: input.targetBranch,
    targetBpCode: input.targetBpCode,
    type: input.type,
    payload: input.payload || {},
    issuedBy: input.issuedBy,
    stationId: input.stationId,
    createdAtMs: now,
    expiresAtMs: now + ttlMs,
  });
}

export async function pollPendingRemoteCommandsForPlant(
  targetDocId: string
): Promise<{ ok: boolean; items: CloudRemoteCommandDoc[]; error?: string }> {
  const api = getElectronApi();
  if (!api || typeof api.cloudRemotePollCommands !== 'function') {
    return { ok: false, items: [], error: 'Non-Electron runtime' };
  }
  return api.cloudRemotePollCommands(targetDocId);
}

export async function ackRemoteCommandOnCloud(params: {
  commandId: string;
  status: 'ACK_OK' | 'REJECTED' | 'EXPIRED' | 'ERROR';
  resultMessage: string;
}): Promise<{ ok: boolean; error?: string }> {
  const api = getElectronApi();
  if (!api || typeof api.cloudRemoteAckCommand !== 'function') {
    return { ok: false, error: 'Non-Electron runtime' };
  }
  return api.cloudRemoteAckCommand({
    commandId: params.commandId,
    status: params.status,
    resultMessage: params.resultMessage,
    executedAtMs: Date.now(),
  });
}

export async function listRecentRemoteCommandsFromCloud(
  targetDocId?: string,
  limit = 60
): Promise<{ ok: boolean; items: CloudRemoteCommandDoc[]; error?: string }> {
  const api = getElectronApi();
  if (!api || typeof api.cloudRemoteListCommands !== 'function') {
    return { ok: false, items: [], error: 'Non-Electron runtime' };
  }
  return api.cloudRemoteListCommands({ targetDocId: targetDocId || '', limit });
}

export async function saveCommandCenterRegistryToCloud(
  units: any[]
): Promise<{ ok: boolean; error?: string }> {
  const api = getElectronApi();
  if (!api || typeof api.cloudRemoteSaveRegistry !== 'function') {
    return { ok: false, error: 'Sinkronisasi direktori Cloud tersedia di Desktop Electron.' };
  }
  return api.cloudRemoteSaveRegistry(units);
}

export async function fetchCommandCenterRegistryFromCloud(): Promise<{
  ok: boolean;
  items: any[];
  error?: string;
}> {
  const api = getElectronApi();
  if (!api || typeof api.cloudRemoteFetchRegistry !== 'function') {
    return { ok: false, items: [], error: 'Non-Electron runtime' };
  }
  return api.cloudRemoteFetchRegistry();
}
