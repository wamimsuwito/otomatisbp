// Jembatan sinkronisasi real-time antara aplikasi HMI utama (.exe Electron maupun browser web)
// & Animasi Presentasi Manajemen (dist-presentasi/index.html maupun ?mode=presentasi).
// Mendukung 3 jalur otomatis:
// 1. BroadcastChannel + localStorage (instan antar tab/jendela browser yang sama)
// 2. Electron IPC -> Express + WebSocket Hub Port 3001 (langsung dari HMI .exe ke dist-presentasi/index.html & LAN)
// 3. HTTP Snapshot GET /api/presentation/live (fallback cepat saat baru konek)

export type PresentationPlantSlot = 'BP#1' | 'BP#2' | 'BP#3';

export type PresentationLivePhase =
  | 'IDLE'
  | 'PRE_START'
  | 'MIXING'
  | 'WAITING_RFID'
  | 'LOADING'
  | 'TICKET_PRINT';

export interface HmiPresentationLivePayload {
  plantSlot: PresentationPlantSlot;
  plantCodeRaw: string;
  phase: PresentationLivePhase;
  isRunning: boolean;
  isPaused: boolean;
  conveyorActive: boolean;
  mixProgress: number; // 0..1
  loadProgress: number; // 0..1
  mixerDoorPercent: number; // 0..100
  currentCycle: number;
  totalCycles: number;
  recipeName: string;
  volume: number;
  slump: string;
  pelanggan: string;
  lokasi: string;
  driverName: string;
  truckPlate: string;
  rfidVerified: boolean;
  rfidSource: 'RFID' | 'BUTTON' | 'HMI' | null;
  orderSource: 'TELEGRAM' | 'HMI';
  massInfo: {
    truckIndex: number; // 0-based
    totalTrucks: number;
    totalVolume: number;
    completedVolume: number;
  } | null;
  lastCompletedLogId: string | null;
  siloWeights: number[]; // kg
  updatedAt: number;
}

interface ElectronPresentationBridge {
  publishPresentationLive?: (payload: HmiPresentationLivePayload) => void;
  onPresentationSyncRequest?: (cb: () => void) => () => void;
  onPresentationConfirmRfid?: (
    cb: (payload: PresentationRfidConfirmPayload) => void
  ) => () => void;
}

export interface PresentationRfidConfirmPayload {
  plantSlot: PresentationPlantSlot;
  driverName?: string;
  truckPlate?: string;
  sentAt: number;
}

const CHANNEL_NAME = 'lisa_hmi_presentation_live_v1';
const STORAGE_KEY_PREFIX = 'lisa_hmi_presentation_snapshot_v1__';
const HMI_HOST_STORAGE_KEY = 'lisa_presentation_hmi_host_v1';
const DEFAULT_HUB_PORT = 3001;

function getElectronPresentationApi(): ElectronPresentationBridge | null {
  if (typeof window === 'undefined') return null;
  const api = (window as unknown as { electronAPI?: ElectronPresentationBridge }).electronAPI;
  return api || null;
}

export function resolvePlantSlotFromCode(rawCode?: string | null): PresentationPlantSlot {
  const s = String(rawCode || '').toUpperCase();
  if (/BP\s*#?\s*2\b/.test(s) || /PLANT\s*#?\s*2\b/.test(s)) return 'BP#2';
  if (/BP\s*#?\s*3\b/.test(s) || /PLANT\s*#?\s*3\b/.test(s)) return 'BP#3';
  return 'BP#1';
}

function getStorageKey(slot: PresentationPlantSlot): string {
  return `${STORAGE_KEY_PREFIX}${slot}`;
}

export function normalizeHmiHubHost(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '127.0.0.1';
  const stripped = trimmed.replace(/^https?:\/\//i, '').replace(/^wss?:\/\//i, '').split('/')[0];
  const hostOnly = stripped.split(':')[0]?.trim();
  return hostOnly || '127.0.0.1';
}

export function getPreferredHmiHubHost(): string {
  if (typeof window === 'undefined') return '127.0.0.1';
  try {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get('hmiHost') || params.get('host');
    if (fromQuery && fromQuery.trim()) {
      return normalizeHmiHubHost(fromQuery);
    }
  } catch {
    // ignore
  }
  try {
    const saved = window.localStorage.getItem(HMI_HOST_STORAGE_KEY);
    if (saved && saved.trim()) {
      return normalizeHmiHubHost(saved);
    }
  } catch {
    // ignore
  }
  if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
    if (window.location.port === String(DEFAULT_HUB_PORT) && window.location.hostname) {
      return window.location.hostname;
    }
  }
  return '127.0.0.1';
}

export function savePreferredHmiHubHost(host: string): string {
  const normalized = normalizeHmiHubHost(host);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(HMI_HOST_STORAGE_KEY, normalized);
    } catch {
      // ignore
    }
  }
  return normalized;
}

export function shouldAutoConnectLocalHub(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.location.protocol === 'http:' && window.location.port === String(DEFAULT_HUB_PORT)) {
    return true;
  }
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('hmiHost') || params.get('host')) return true;
  } catch {
    // ignore
  }
  return false;
}

export function publishHmiLiveToPresentation(payload: HmiPresentationLivePayload): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getStorageKey(payload.plantSlot), JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.postMessage({ type: 'HMI_LIVE_UPDATE', payload });
      ch.close();
    }
  } catch {
    // ignore BroadcastChannel errors
  }
  // Jalur langsung dari aplikasi HMI .exe (Electron) ke Server WebSocket/HTTP Port 3001
  try {
    const api = getElectronPresentationApi();
    if (api && typeof api.publishPresentationLive === 'function') {
      api.publishPresentationLive(payload);
    }
  } catch {
    // ignore IPC errors
  }
}

export function loadCachedPresentationLiveSnapshots(): Partial<
  Record<PresentationPlantSlot, HmiPresentationLivePayload>
> {
  const result: Partial<Record<PresentationPlantSlot, HmiPresentationLivePayload>> = {};
  if (typeof window === 'undefined') return result;
  for (const slot of ['BP#1', 'BP#2', 'BP#3'] as PresentationPlantSlot[]) {
    try {
      const raw = window.localStorage.getItem(getStorageKey(slot));
      if (!raw) continue;
      const parsed = JSON.parse(raw) as HmiPresentationLivePayload;
      if (parsed && parsed.plantSlot === slot && typeof parsed.updatedAt === 'number') {
        result[slot] = parsed;
      }
    } catch {
      // ignore invalid JSON
    }
  }
  return result;
}

export function subscribeHmiLiveForPresentation(
  onUpdate: (payload: HmiPresentationLivePayload) => void
): () => void {
  if (typeof window === 'undefined') return () => {};

  let ch: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      ch = new BroadcastChannel(CHANNEL_NAME);
      ch.onmessage = (ev) => {
        if (ev?.data?.type === 'HMI_LIVE_UPDATE' && ev.data.payload) {
          onUpdate(ev.data.payload as HmiPresentationLivePayload);
        }
      };
      ch.postMessage({ type: 'REQUEST_HMI_LIVE_SYNC' });
    } catch {
      ch = null;
    }
  }

  const onStorage = (ev: StorageEvent) => {
    if (!ev.key || !ev.key.startsWith(STORAGE_KEY_PREFIX) || !ev.newValue) return;
    try {
      const parsed = JSON.parse(ev.newValue) as HmiPresentationLivePayload;
      if (parsed && parsed.plantSlot) {
        onUpdate(parsed);
      }
    } catch {
      // ignore
    }
  };
  window.addEventListener('storage', onStorage);

  return () => {
    window.removeEventListener('storage', onStorage);
    if (ch) {
      try {
        ch.close();
      } catch {
        // ignore
      }
    }
  };
}

export function connectLocalHubForPresentation(
  host: string,
  callbacks: {
    onUpdate: (payload: HmiPresentationLivePayload) => void;
    onStatusChange?: (status: 'connecting' | 'connected' | 'disconnected') => void;
  }
): () => void {
  if (typeof window === 'undefined') return () => {};
  const cleanHost = normalizeHmiHubHost(host);
  const wsUrl = `ws://${cleanHost}:${DEFAULT_HUB_PORT}`;
  const httpUrl = `http://${cleanHost}:${DEFAULT_HUB_PORT}/api/presentation/live`;

  let disposed = false;
  let ws: WebSocket | null = null;
  let reconnectTimer: number | null = null;
  let pingTimer: number | null = null;

  const deliverSnapshots = (snapshots: unknown) => {
    if (!snapshots || typeof snapshots !== 'object') return;
    Object.values(snapshots as Record<string, HmiPresentationLivePayload>).forEach((snap) => {
      if (snap && snap.plantSlot && typeof snap.updatedAt === 'number') {
        callbacks.onUpdate(snap);
      }
    });
  };

  const fetchSnapshotOnce = () => {
    try {
      fetch(httpUrl, { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!disposed && data?.ok && data.snapshots) {
            deliverSnapshots(data.snapshots);
          }
        })
        .catch(() => {
          // ignore network errors when HMI .exe is offline
        });
    } catch {
      // ignore
    }
  };

  const connect = () => {
    if (disposed) return;
    callbacks.onStatusChange?.('connecting');
    try {
      ws = new WebSocket(wsUrl);
    } catch {
      callbacks.onStatusChange?.('disconnected');
      reconnectTimer = window.setTimeout(connect, 2500);
      return;
    }

    ws.onopen = () => {
      if (disposed || !ws) return;
      callbacks.onStatusChange?.('connected');
      try {
        ws.send(JSON.stringify({ type: 'REQUEST_PRESENTATION_LIVE' }));
      } catch {
        // ignore
      }
      fetchSnapshotOnce();
      pingTimer = window.setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          try {
            ws.send(JSON.stringify({ type: 'PING' }));
          } catch {
            // ignore
          }
        }
      }, 10000);
    };

    ws.onmessage = (ev) => {
      if (disposed) return;
      try {
        const msg = JSON.parse(String(ev.data || '{}'));
        if (msg.type === 'PRESENTATION_LIVE_UPDATE' && msg.payload?.plantSlot) {
          callbacks.onUpdate(msg.payload as HmiPresentationLivePayload);
        } else if (msg.type === 'PRESENTATION_LIVE_SNAPSHOT' && msg.snapshots) {
          deliverSnapshots(msg.snapshots);
        }
      } catch {
        // ignore malformed packets
      }
    };

    ws.onerror = () => {
      // onclose will handle reconnect cleanly
    };

    ws.onclose = () => {
      if (pingTimer !== null) {
        window.clearInterval(pingTimer);
        pingTimer = null;
      }
      ws = null;
      if (!disposed) {
        callbacks.onStatusChange?.('disconnected');
        reconnectTimer = window.setTimeout(connect, 2500);
      }
    };
  };

  fetchSnapshotOnce();
  connect();

  return () => {
    disposed = true;
    if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
    if (pingTimer !== null) window.clearInterval(pingTimer);
    if (ws) {
      try {
        ws.close();
      } catch {
        // ignore
      }
    }
  };
}

export function subscribePresentationSyncRequests(onRequest: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const cleanups: Array<() => void> = [];

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.onmessage = (ev) => {
        if (ev?.data?.type === 'REQUEST_HMI_LIVE_SYNC') {
          onRequest();
        }
      };
      cleanups.push(() => {
        try {
          ch.close();
        } catch {
          // ignore
        }
      });
    } catch {
      // ignore
    }
  }

  try {
    const api = getElectronPresentationApi();
    if (api && typeof api.onPresentationSyncRequest === 'function') {
      cleanups.push(api.onPresentationSyncRequest(onRequest));
    }
  } catch {
    // ignore
  }

  return () => {
    cleanups.forEach((fn) => fn());
  };
}

export function sendRfidConfirmFromPresentation(
  payload: Omit<PresentationRfidConfirmPayload, 'sentAt'>,
  hubHost?: string
): void {
  if (typeof window === 'undefined') return;
  const fullPayload: PresentationRfidConfirmPayload = {
    ...payload,
    sentAt: Date.now(),
  };

  // 1. Kirim instan lewat BroadcastChannel (untuk HMI tab browser yang sama)
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.postMessage({ type: 'PRESENTATION_CONFIRM_RFID', payload: fullPayload });
      ch.close();
    } catch {
      // ignore
    }
  }

  // 2. Kirim ke HMI .exe melalui HTTP endpoint port 3001 (jalan dari file:// maupun LAN WiFi)
  const cleanHost = normalizeHmiHubHost(hubHost || getPreferredHmiHubHost());
  const url = `http://${cleanHost}:${DEFAULT_HUB_PORT}/api/presentation/confirm-rfid`;
  try {
    void fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload: fullPayload }),
    }).catch(() => {
      // ignore network errors in offline demo mode
    });
  } catch {
    // ignore
  }
}

export function subscribePresentationRfidConfirm(
  onConfirm: (payload: PresentationRfidConfirmPayload) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const cleanups: Array<() => void> = [];

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.onmessage = (ev) => {
        if (ev?.data?.type === 'PRESENTATION_CONFIRM_RFID' && ev.data.payload) {
          onConfirm(ev.data.payload as PresentationRfidConfirmPayload);
        }
      };
      cleanups.push(() => {
        try {
          ch.close();
        } catch {
          // ignore
        }
      });
    } catch {
      // ignore
    }
  }

  try {
    const api = getElectronPresentationApi();
    if (api && typeof api.onPresentationConfirmRfid === 'function') {
      cleanups.push(api.onPresentationConfirmRfid(onConfirm));
    }
  } catch {
    // ignore
  }

  return () => {
    cleanups.forEach((fn) => fn());
  };
}
