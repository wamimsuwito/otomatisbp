import { parseSgw3015sFrame, splitSgw3015sFrames } from './sgw3015sParser';
import { IS_DEMO_MODE } from './demoMode';

export type ScaleChannel = 'pasir' | 'batu' | 'semen' | 'air';
export type ScaleConnectionStatus = 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'ERROR';

export interface ScaleSerialConfig {
  port: string;
  baudRate: string;
  dataBits: string;
  parity: string;
  stopBits: string;
}

export interface ScaleChannelState {
  channel: ScaleChannel;
  status: ScaleConnectionStatus;
  port: string;
  baudRate: string;
  weight: number;
  rawWeightKg: number;
  stable: boolean | null;
  overload: boolean;
  rawFrame: string;
  error: string | null;
  lastUpdated: number;
}

export interface ScaleTelemetryEvent {
  channel: ScaleChannel;
  weight: number;
  rawWeightKg: number;
  stable: boolean | null;
  overload: boolean;
  rawFrame: string;
  port: string;
  timestamp: number;
}

export interface DetectedComPort {
  path: string;
  friendlyName: string;
  manufacturer?: string;
}

type StatusListener = (snapshot: Record<ScaleChannel, ScaleChannelState>) => void;
type TelemetryListener = (event: ScaleTelemetryEvent) => void;
type LogListener = (message: string, type: string, channel?: ScaleChannel) => void;

const CHANNELS: ScaleChannel[] = ['pasir', 'batu', 'semen', 'air'];

const createInitialChannelState = (channel: ScaleChannel): ScaleChannelState => ({
  channel,
  status: 'DISCONNECTED',
  port: 'DISCONNECTED',
  baudRate: '9600',
  weight: 0,
  rawWeightKg: 0,
  stable: null,
  overload: false,
  rawFrame: '',
  error: null,
  lastUpdated: 0,
});

export const AGGREGATE_SCALE_STEP_KG = 5;

/**
 * Kelipatan 5 kg (0, 5, 10, 15, 20, ...) sesuai divisi indikator fisik timbangan aggregate (Pasir & Batu).
 */
export function snapAggregateWeightKg(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.max(0, Math.round(value / AGGREGATE_SCALE_STEP_KG) * AGGREGATE_SCALE_STEP_KG);
}

/**
 * Kelipatan 5 kg ke atas (>= value) untuk batas akhir target simulasi agar kondisi tercapai tidak macet.
 */
export function ceilAggregateWeightKg(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.max(0, Math.ceil(value / AGGREGATE_SCALE_STEP_KG) * AGGREGATE_SCALE_STEP_KG);
}

/**
 * Terapkan resolusi 5 kg khusus channel aggregate (Pasir & Batu); Semen & Air tetap normal.
 */
export function quantizeScaleWeight(channel: ScaleChannel, value: number): number {
  if (channel === 'pasir' || channel === 'batu') {
    return snapAggregateWeightKg(value);
  }
  return value;
}

export function normalizeScaleChannelKey(key: string): ScaleChannel | null {
  if (key === 'pasir') return 'pasir';
  if (key === 'batu') return 'batu';
  if (key === 'semen') return 'semen';
  if (key === 'air' || key === 'airAditif' || key === 'air_aditif') return 'air';
  return null;
}

class ScaleIndicatorManager {
  private states: Record<ScaleChannel, ScaleChannelState> = {
    pasir: createInitialChannelState('pasir'),
    batu: createInitialChannelState('batu'),
    semen: createInitialChannelState('semen'),
    air: createInitialChannelState('air'),
  };

  private statusListeners = new Set<StatusListener>();
  private telemetryListeners = new Set<TelemetryListener>();
  private logListeners = new Set<LogListener>();

  // Browser Web Serial fallback handles (ketika tidak berjalan di Electron)
  private webPorts = new Map<ScaleChannel, { port: any; reader: any; reading: boolean; lastLogTime: number }>();
  private lastStatusEmitByChannel: Record<ScaleChannel, number> = { pasir: 0, batu: 0, semen: 0, air: 0 };
  private electronListenersBound = false;
  private hasTriggeredInitialAutoConnect = false;

  constructor() {
    if (!IS_DEMO_MODE) {
      this.bindElectronListeners();
    }
  }

  private getElectronApi(): any {
    if (typeof window === 'undefined') return null;
    return (window as any).electronAPI || null;
  }

  public isElectronNativeSupported(): boolean {
    const api = this.getElectronApi();
    return Boolean(api?.connectAllScaleChannels && api?.connectScaleChannel);
  }

  public isWebSerialSupported(): boolean {
    return typeof navigator !== 'undefined' && 'serial' in navigator;
  }

  private bindElectronListeners() {
    const api = this.getElectronApi();
    if (!api || this.electronListenersBound) return;
    this.electronListenersBound = true;

    if (api.onScaleStatusUpdate) {
      api.onScaleStatusUpdate((data: any) => {
        const ch = normalizeScaleChannelKey(data?.channel);
        if (!ch) return;
        const nextWeight =
          typeof data?.weight === 'number'
            ? quantizeScaleWeight(ch, data.weight)
            : this.states[ch].weight;
        this.states[ch] = {
          ...this.states[ch],
          ...data,
          channel: ch,
          weight: nextWeight,
        };
        this.emitStatus();
      });
    }

    if (api.onScaleTelemetryUpdate) {
      api.onScaleTelemetryUpdate((data: any) => {
        const ch = normalizeScaleChannelKey(data?.channel);
        if (!ch || typeof data?.weight !== 'number') return;
        const prev = this.states[ch];
        const quantizedWeight = quantizeScaleWeight(ch, data.weight);
        const nowTs = data.timestamp || Date.now();
        const statusOrWeightChanged =
          prev.status !== 'CONNECTED' ||
          prev.weight !== quantizedWeight ||
          prev.overload !== !!data.overload ||
          prev.error !== null;
        this.states[ch] = {
          ...prev,
          channel: ch,
          status: 'CONNECTED',
          weight: quantizedWeight,
          rawWeightKg: typeof data.rawWeightKg === 'number' ? data.rawWeightKg : data.weight,
          stable: data.stable ?? null,
          overload: !!data.overload,
          rawFrame: data.rawFrame || '',
          port: data.port || prev.port,
          error: null,
          lastUpdated: nowTs,
        };
        if (statusOrWeightChanged || nowTs - this.lastStatusEmitByChannel[ch] >= 350) {
          this.lastStatusEmitByChannel[ch] = nowTs;
          this.emitStatus();
        }
        this.emitTelemetry({
          channel: ch,
          weight: quantizedWeight,
          rawWeightKg: this.states[ch].rawWeightKg,
          stable: this.states[ch].stable,
          overload: this.states[ch].overload,
          rawFrame: this.states[ch].rawFrame,
          port: this.states[ch].port,
          timestamp: this.states[ch].lastUpdated,
        });
      });
    }

    if (api.onScaleLog) {
      api.onScaleLog((entry: any) => {
        if (!entry?.message) return;
        const ch = normalizeScaleChannelKey(entry.channel) || undefined;
        this.emitLog(entry.message, entry.type || 'info', ch);
      });
    }

    if (api.getScaleStatuses) {
      api
        .getScaleStatuses()
        .then((snap: any) => {
          if (!snap || typeof snap !== 'object') return;
          for (const ch of CHANNELS) {
            if (snap[ch]) {
              const snapWeight =
                typeof snap[ch].weight === 'number'
                  ? quantizeScaleWeight(ch, snap[ch].weight)
                  : this.states[ch].weight;
              this.states[ch] = { ...this.states[ch], ...snap[ch], channel: ch, weight: snapWeight };
            }
          }
          this.emitStatus();
        })
        .catch(() => {});
    }
  }

  public autoConnectFromSavedSettingsOnce() {
    if (IS_DEMO_MODE) return;
    this.bindElectronListeners();
    if (this.hasTriggeredInitialAutoConnect) return;
    if (!this.isElectronNativeSupported()) return;
    this.hasTriggeredInitialAutoConnect = true;

    const autoEnabled = localStorage.getItem('scale_auto_connect') !== 'false';
    if (!autoEnabled) return;

    const saved = localStorage.getItem('batching_plant_com_settings');
    if (!saved) return;

    try {
      const parsed = JSON.parse(saved);
      const isSystem2 = localStorage.getItem('batching_plant_mode') === 'SYSTEM_2';
      const activeKeys = isSystem2
        ? ['pasir', 'semen', 'airAditif']
        : ['pasir', 'batu', 'semen', 'airAditif'];
      const hasAnyPort = activeKeys.some(
        (k) => parsed?.[k]?.port && parsed[k].port !== 'DISCONNECTED'
      );
      if (hasAnyPort) {
        const effectiveConfig = isSystem2
          ? { ...parsed, batu: { ...(parsed.batu || {}), port: 'DISCONNECTED' } }
          : parsed;
        setTimeout(() => {
          this.connectAll(effectiveConfig).catch(() => {});
        }, 400);
      }
    } catch {
      // ignore corrupt storage
    }
  }

  public getSnapshot(): Record<ScaleChannel, ScaleChannelState> {
    return {
      pasir: { ...this.states.pasir },
      batu: { ...this.states.batu },
      semen: { ...this.states.semen },
      air: { ...this.states.air },
    };
  }

  public async refreshSnapshotsFromMain(): Promise<Record<ScaleChannel, ScaleChannelState>> {
    this.bindElectronListeners();
    const api = this.getElectronApi();
    if (api?.getScaleStatuses) {
      try {
        const snap = await api.getScaleStatuses();
        if (snap && typeof snap === 'object') {
          for (const ch of CHANNELS) {
            if (snap[ch]) {
              const snapWeight =
                typeof snap[ch].weight === 'number'
                  ? quantizeScaleWeight(ch, snap[ch].weight)
                  : this.states[ch].weight;
              this.states[ch] = {
                ...this.states[ch],
                ...snap[ch],
                channel: ch,
                weight: snapWeight,
              };
            }
          }
          this.emitStatus();
        }
      } catch {
        // fallback ke snapshot lokal terakhir
      }
    }
    return this.getSnapshot();
  }

  public subscribeStatus(cb: StatusListener): () => void {
    this.bindElectronListeners();
    this.statusListeners.add(cb);
    cb(this.getSnapshot());
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  public subscribeTelemetry(cb: TelemetryListener): () => void {
    this.bindElectronListeners();
    this.telemetryListeners.add(cb);
    return () => {
      this.telemetryListeners.delete(cb);
    };
  }

  public subscribeLog(cb: LogListener): () => void {
    this.bindElectronListeners();
    this.logListeners.add(cb);
    return () => {
      this.logListeners.delete(cb);
    };
  }

  private emitStatus() {
    const snap = this.getSnapshot();
    this.statusListeners.forEach((cb) => {
      try {
        cb(snap);
      } catch (e) {
        console.error('Scale status listener error:', e);
      }
    });
  }

  private emitTelemetry(event: ScaleTelemetryEvent) {
    this.telemetryListeners.forEach((cb) => {
      try {
        cb(event);
      } catch (e) {
        console.error('Scale telemetry listener error:', e);
      }
    });
  }

  private emitLog(message: string, type = 'info', channel?: ScaleChannel) {
    this.logListeners.forEach((cb) => {
      try {
        cb(message, type, channel);
      } catch (e) {
        console.error('Scale log listener error:', e);
      }
    });
  }

  public async listAvailablePorts(): Promise<{ supported: boolean; ports: DetectedComPort[]; error: string | null }> {
    const api = this.getElectronApi();
    if (api?.listScaleComPorts) {
      try {
        return await api.listScaleComPorts();
      } catch (err: any) {
        return { supported: false, ports: [], error: err?.message || String(err) };
      }
    }
    return { supported: false, ports: [], error: null };
  }

  public async connectAll(settingsObj: any): Promise<Record<ScaleChannel, ScaleChannelState>> {
    this.bindElectronListeners();
    const api = this.getElectronApi();
    if (api?.connectAllScaleChannels) {
      localStorage.setItem('scale_auto_connect', 'true');
      const res = await api.connectAllScaleChannels(settingsObj);
      for (const ch of CHANNELS) {
        if (res?.[ch]) {
          this.states[ch] = { ...this.states[ch], ...res[ch], channel: ch };
        }
      }
      this.emitStatus();
      return this.getSnapshot();
    }

    this.emitLog(
      `[${new Date().toLocaleTimeString()}] Mode Browser: gunakan tombol Konek di tiap baris indikator (atau jalankan Aplikasi Desktop Electron untuk auto-buka 4 COM PCIe DB9 sekaligus).`,
      'warning'
    );
    return this.getSnapshot();
  }

  public async disconnectAll(): Promise<Record<ScaleChannel, ScaleChannelState>> {
    const api = this.getElectronApi();
    if (api?.disconnectAllScaleChannels) {
      localStorage.setItem('scale_auto_connect', 'false');
      const res = await api.disconnectAllScaleChannels();
      for (const ch of CHANNELS) {
        if (res?.[ch]) {
          this.states[ch] = { ...this.states[ch], ...res[ch], channel: ch };
        }
      }
      this.emitStatus();
      return this.getSnapshot();
    }

    await Promise.all(CHANNELS.map((ch) => this.disconnectChannel(ch)));
    return this.getSnapshot();
  }

  public async connectChannel(rawChannel: string, config: ScaleSerialConfig): Promise<ScaleChannelState | null> {
    this.bindElectronListeners();
    const ch = normalizeScaleChannelKey(rawChannel);
    if (!ch) return null;

    if (!config?.port || config.port === 'DISCONNECTED') {
      return this.disconnectChannel(ch);
    }

    const api = this.getElectronApi();
    if (api?.connectScaleChannel) {
      localStorage.setItem('scale_auto_connect', 'true');
      const res = await api.connectScaleChannel(ch, config);
      if (res) {
        this.states[ch] = { ...this.states[ch], ...res, channel: ch };
        this.emitStatus();
      }
      return { ...this.states[ch] };
    }

    // Fallback Web Serial (Browser mode)
    if (!this.isWebSerialSupported()) {
      this.states[ch] = {
        ...this.states[ch],
        status: 'ERROR',
        error: 'Web Serial tidak didukung di browser ini. Gunakan Chrome/Edge atau Electron Desktop.',
      };
      this.emitStatus();
      return { ...this.states[ch] };
    }

    await this.disconnectChannel(ch);

    try {
      this.states[ch] = { ...this.states[ch], status: 'CONNECTING', port: config.port, error: null };
      this.emitStatus();

      const port = await (navigator as any).serial.requestPort();
      const baudRate = parseInt(config.baudRate, 10) || 9600;
      const dataBits = parseInt(config.dataBits, 10) === 7 ? 7 : 8;
      const stopBits = parseInt(config.stopBits, 10) === 2 ? 2 : 1;
      const parityRaw = String(config.parity || 'None').toLowerCase();
      const parity = parityRaw === 'even' ? 'even' : parityRaw === 'odd' ? 'odd' : 'none';

      await port.open({ baudRate, dataBits, parity, stopBits });

      const entry = { port, reader: null as any, reading: true, lastLogTime: 0 };
      this.webPorts.set(ch, entry);

      this.states[ch] = {
        ...this.states[ch],
        status: 'CONNECTED',
        port: config.port,
        baudRate: String(baudRate),
        error: null,
      };
      this.emitStatus();
      this.emitLog(
        `[${new Date().toLocaleTimeString()}] [SGW-3015s ${ch.toUpperCase()}] Terhubung via Web Serial (${baudRate} bps).`,
        'success',
        ch
      );

      this.readWebSerialLoop(ch, config.port, entry);
      return { ...this.states[ch] };
    } catch (err: any) {
      this.states[ch] = {
        ...this.states[ch],
        status: 'ERROR',
        error: err?.message || String(err),
      };
      this.emitStatus();
      this.emitLog(
        `[${new Date().toLocaleTimeString()}] [SGW-3015s ${ch.toUpperCase()}] Gagal konek: ${err?.message || err}`,
        'error',
        ch
      );
      return { ...this.states[ch] };
    }
  }

  public async disconnectChannel(rawChannel: string): Promise<ScaleChannelState | null> {
    const ch = normalizeScaleChannelKey(rawChannel);
    if (!ch) return null;

    const api = this.getElectronApi();
    if (api?.disconnectScaleChannel) {
      const res = await api.disconnectScaleChannel(ch);
      if (res) {
        this.states[ch] = { ...this.states[ch], ...res, channel: ch };
        this.emitStatus();
      }
      return { ...this.states[ch] };
    }

    const existing = this.webPorts.get(ch);
    if (existing) {
      existing.reading = false;
      try {
        await existing.reader?.cancel();
      } catch {}
      try {
        await existing.port?.close();
      } catch {}
      this.webPorts.delete(ch);
    }

    this.states[ch] = {
      ...this.states[ch],
      status: 'DISCONNECTED',
      error: null,
    };
    this.emitStatus();
    return { ...this.states[ch] };
  }

  private async readWebSerialLoop(
    ch: ScaleChannel,
    portLabel: string,
    entry: { port: any; reader: any; reading: boolean; lastLogTime: number }
  ) {
    const decoder = new TextDecoder();
    let buffer = '';

    try {
      while (entry.reading && entry.port?.readable) {
        const reader = entry.port.readable.getReader();
        entry.reader = reader;
        try {
          while (entry.reading) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            if (buffer.length > 2048) buffer = buffer.slice(-512);

            const { frames, remainder } = splitSgw3015sFrames(buffer);
            buffer = remainder;

            for (const frame of frames) {
              const parsed = parseSgw3015sFrame(frame);
              const now = Date.now();

              if (parsed.overload) {
                this.states[ch] = {
                  ...this.states[ch],
                  overload: true,
                  stable: parsed.stable,
                  rawFrame: parsed.rawFrame,
                  error: `OVERLOAD/ERROR (${parsed.rawFrame})`,
                  lastUpdated: now,
                };
                this.emitStatus();
                continue;
              }

              if (parsed.valid && parsed.weightKg !== null) {
                const quantizedWeight = quantizeScaleWeight(ch, parsed.weightKg);
                this.states[ch] = {
                  ...this.states[ch],
                  status: 'CONNECTED',
                  weight: quantizedWeight,
                  rawWeightKg: parsed.rawWeightKg ?? parsed.weightKg,
                  stable: parsed.stable,
                  overload: false,
                  rawFrame: parsed.rawFrame,
                  error: null,
                  lastUpdated: now,
                };
                this.emitStatus();
                this.emitTelemetry({
                  channel: ch,
                  weight: quantizedWeight,
                  rawWeightKg: this.states[ch].rawWeightKg,
                  stable: parsed.stable,
                  overload: false,
                  rawFrame: parsed.rawFrame,
                  port: portLabel,
                  timestamp: now,
                });
                if (now - entry.lastLogTime >= 3000) {
                  entry.lastLogTime = now;
                  const formattedW = ch === 'pasir' || ch === 'batu'
                    ? `${Math.round(quantizedWeight)} kg`
                    : `${quantizedWeight.toFixed(1)} kg`;
                  this.emitLog(
                    `[${new Date().toLocaleTimeString()}] [SGW-3015s ${ch.toUpperCase()}] RX ${portLabel}: ${formattedW} [${parsed.rawFrame}]`,
                    'rx',
                    ch
                  );
                }
              }
            }
          }
        } finally {
          try {
            reader.releaseLock();
          } catch {}
          entry.reader = null;
        }
      }
    } catch (err: any) {
      if (entry.reading) {
        this.states[ch] = {
          ...this.states[ch],
          status: 'ERROR',
          error: err?.message || String(err),
        };
        this.emitStatus();
      }
    }
  }
}

export const scaleIndicatorService = new ScaleIndicatorManager();
