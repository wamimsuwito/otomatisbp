/**
 * Serial Manager untuk Batching Plant HMI
 * Komunikasi langsung kabel USB ke Arduino Mega 2560 (115200 bps).
 * - Di Electron Desktop: Menggunakan Native Node serialport langsung ke COM Port (default COM50),
 *   sehingga setiap kali aplikasi dibuka/restart langsung otomatis menyambung ke COM50 tanpa dialog popup.
 * - Di Browser (Chrome/Edge): Fallback otomatis ke Web Serial API.
 * Mengontrol 27 kanal relai fisik (Pin 22 - 53) secara nyata di mode SIMULASI maupun PRODUKSI,
 * serta membaca telemetri sensor & tombol fisik panel operator secara real-time.
 */

import { IS_DEMO_MODE } from "./demoMode";

export type SerialStatus = "DISCONNECTED" | "CONNECTING" | "CONNECTED" | "ERROR" | "RECONNECTING";
export type TelemetryCallback = (data: any) => void;

export interface LogCallback {
  (message: string, type: "info" | "success" | "warning" | "error" | "rx" | "tx"): void;
}

export interface StatusCallback {
  (status: SerialStatus): void;
}

export const DEFAULT_ARDUINO_COM_PORT = "COM50";
export const DEFAULT_ARDUINO_BAUD_RATE = 115200;

const COM_SETTINGS_STORAGE_KEY = "batching_plant_com_settings";
const COM50_MIGRATION_FLAG_KEY = "arduino_port_migrated_com50_v1";

/**
 * Membaca konfigurasi COM Port & Baud Rate Arduino tersimpan.
 * Melakukan migrasi 1 kali dari default lama (COM7 / kosong) ke COM50 agar langsung aktif saat restart.
 */
export function getSavedArduinoSerialConfig(): { port: string; baudRate: number } {
  let port = DEFAULT_ARDUINO_COM_PORT;
  let baudRate = DEFAULT_ARDUINO_BAUD_RATE;

  if (typeof window === "undefined" || typeof localStorage === "undefined") {
    return { port, baudRate };
  }

  try {
    const raw = localStorage.getItem(COM_SETTINGS_STORAGE_KEY);
    const alreadyMigrated = localStorage.getItem(COM50_MIGRATION_FLAG_KEY) === "1";

    if (raw) {
      const parsed = JSON.parse(raw);
      const savedPort = typeof parsed?.arduino?.port === "string" ? parsed.arduino.port.trim() : "";
      const savedBaud = parseInt(String(parsed?.arduino?.baudRate || DEFAULT_ARDUINO_BAUD_RATE), 10);

      if (!alreadyMigrated && (!savedPort || savedPort.toUpperCase() === "COM7")) {
        port = DEFAULT_ARDUINO_COM_PORT;
        if (parsed && typeof parsed === "object") {
          parsed.arduino = {
            port: DEFAULT_ARDUINO_COM_PORT,
            baudRate: String(Number.isFinite(savedBaud) && savedBaud > 0 ? savedBaud : DEFAULT_ARDUINO_BAUD_RATE),
            dataBits: parsed.arduino?.dataBits || "8",
            parity: parsed.arduino?.parity || "None",
            stopBits: parsed.arduino?.stopBits || "1",
          };
          localStorage.setItem(COM_SETTINGS_STORAGE_KEY, JSON.stringify(parsed));
        }
        localStorage.setItem(COM50_MIGRATION_FLAG_KEY, "1");
      } else if (savedPort) {
        port = savedPort;
        if (!alreadyMigrated) {
          localStorage.setItem(COM50_MIGRATION_FLAG_KEY, "1");
        }
      }

      if (Number.isFinite(savedBaud) && savedBaud > 0) {
        baudRate = savedBaud;
      }
    } else if (!alreadyMigrated) {
      localStorage.setItem(COM50_MIGRATION_FLAG_KEY, "1");
    }
  } catch {
    port = DEFAULT_ARDUINO_COM_PORT;
    baudRate = DEFAULT_ARDUINO_BAUD_RATE;
  }

  return { port, baudRate };
}

function isSecondarySlaveWindow(): boolean {
  if (typeof window === "undefined") return false;
  const loc = `${window.location.pathname} ${window.location.hash} ${window.location.search}`.toLowerCase();
  return loc.includes("mimic");
}

function getElectronApi(): any {
  return typeof window !== "undefined" ? (window as any).electronAPI : null;
}

class WebSerialManager {
  private port: any | null = null;
  private reader: any | null = null;
  private status: SerialStatus = "DISCONNECTED";
  private logCallbacks: Set<LogCallback> = new Set();
  private statusCallbacks: Set<StatusCallback> = new Set();
  private telemetryCallbacks: Set<TelemetryCallback> = new Set();
  private isReading: boolean = false;
  private lastSentFrame: string = "";

  // Native Electron serialport bridge state
  private useNativeElectron: boolean = false;
  private nativeCheckDone: boolean = false;
  private nativeListenersAttached: boolean = false;
  private activePortName: string = DEFAULT_ARDUINO_COM_PORT;
  private activeBaudRate: number = DEFAULT_ARDUINO_BAUD_RATE;

  // Serialized write state agar TX RELAY dan PING_HB tidak pernah bentrok & respon pulse 0.1s tetap instan
  private textEncoder = new TextEncoder();
  private pendingRelayFrame: string | null = null;
  private pendingControlWrites: Array<{ text: string; resolve: (ok: boolean) => void }> = [];
  private isWritingLoopActive: boolean = false;
  private activeWriter: any | null = null;
  private hasBootSynced: boolean = false;
  private bootFlushTimer: any = null;
  private lastTelemetryLogTime: number = 0;
  private lastLoggedAggBtns: Record<"pasir1" | "pasir2" | "batu1" | "batu2", boolean> = {
    pasir1: false,
    pasir2: false,
    batu1: false,
    batu2: false,
  };

  // Heartbeat and Reconnect handles (pakai Web Worker timer agar kebal terhadap throttling tab/jendela)
  private heartbeatInterval: any = null;
  private heartbeatWorker: Worker | null = null;
  private reconnectTimeout: any = null;
  private lastReceivedTime: number = 0;
  private isAttemptingConnection: boolean = false;
  private commandQueue: string[] = [];
  private lastRelaysState: boolean[] | null = null;
  private hasRegisteredListeners: boolean = false;

  // Pemetaan label 27 Relai Arduino Mega 2560 sesuai alokasi Pin
  public static RELAY_LABELS = [
    "Pintu Pasir 1 Gate (Pin 22)",
    "Pintu Pasir 2 Gate (Pin 24)",
    "Pintu Batu 1 Gate (Pin 26)",
    "Pintu Batu 2 Gate (Pin 28)",
    "Dump Pasir Gate 1 (Pin 30)",
    "Dump Pasir Gate 2 (Pin 32)",
    "Dump Batu Gate 1 (Pin 34)",
    "Dump Batu Gate 2 (Pin 36)",
    "Katup Timbang Air (Pin 38)",
    "Tuang Air Timbang Valve (Pin 40)",
    "Dump Semen (Pin 42)",
    "Katup Silo Semen 1 (Pin 44)",
    "Katup Silo Semen 2 (Pin 31)",
    "Katup Silo Semen 3 (Pin 33)",
    "Katup Silo Semen 4 (Pin 35)",
    "Katup Silo Semen 5 (Pin 37)",
    "Katup Silo Semen 6 (Pin 39)",
    "Vibrator Hopper (Pin 46)",
    "Pintu Mixer Buka (Pin 48)",
    "Pintu Mixer Tutup (Pin 50)",
    "Klakson Sirene (Pin 52)",
    "Mixer Shaft Motor (Pin 41)",
    "Konveyor Atas (Pin 43)",
    "Konveyor Bawah (Pin 45)",
    "Kompresor Angin (Pin 47)",
    "Pintu Waiting Hopper Gate (Pin 49)",
    "Spare 5 (Pin 51)",
  ];

  constructor() {
    const saved = getSavedArduinoSerialConfig();
    this.activePortName = saved.port;
    this.activeBaudRate = saved.baudRate;

    if (IS_DEMO_MODE) {
      return;
    }

    this.registerPhysicalUSBListeners();
    void this.initTransportAndAutoConnect();
  }

  private async detectNativeElectronSupport(): Promise<boolean> {
    if (this.nativeCheckDone) return this.useNativeElectron;
    const api = getElectronApi();
    if (!api?.arduinoIsNativeSupported || !api?.arduinoConnect) {
      this.nativeCheckDone = true;
      this.useNativeElectron = false;
      return false;
    }

    try {
      const res = await api.arduinoIsNativeSupported();
      this.useNativeElectron = Boolean(res?.supported);
    } catch {
      this.useNativeElectron = false;
    }
    this.nativeCheckDone = true;
    return this.useNativeElectron;
  }

  private attachNativeElectronListeners() {
    if (this.nativeListenersAttached) return;
    const api = getElectronApi();
    if (!api?.onArduinoStatusUpdate || !api?.onArduinoRxLine) return;

    this.nativeListenersAttached = true;

    api.onArduinoStatusUpdate((snap: any) => {
      if (!snap || typeof snap !== "object") return;
      if (snap.portName) this.activePortName = String(snap.portName);
      if (snap.baudRate) this.activeBaudRate = Number(snap.baudRate) || DEFAULT_ARDUINO_BAUD_RATE;

      const nextStatus = (snap.status || "DISCONNECTED") as SerialStatus;
      const prevStatus = this.status;
      this.setStatus(nextStatus);

      if (nextStatus === "CONNECTED" && prevStatus !== "CONNECTED") {
        this.lastReceivedTime = Date.now();
        this.hasBootSynced = false;
        this.lastSentFrame = "";
        // Pada mode Native Electron, heartbeat PING_HB & watchdog dijalankan langsung di Main Process (Node.js)
        // agar kebal throttling browser dan tidak pernah putus palsu saat idle.
        this.stopHeartbeat();
        if (!isSecondarySlaveWindow()) {
          this.scheduleBootFlush();
        }
      } else if (nextStatus !== "CONNECTED" && prevStatus === "CONNECTED") {
        this.stopHeartbeat();
        if (this.bootFlushTimer) {
          clearTimeout(this.bootFlushTimer);
          this.bootFlushTimer = null;
        }
        this.lastSentFrame = "";
        this.hasBootSynced = false;
      }
    });

    api.onArduinoRxLine((line: string) => {
      if (typeof line === "string" && line.trim().length > 0) {
        this.processIncomingLine(line.trim());
      }
    });

    if (api.onArduinoLog) {
      api.onArduinoLog((payload: any) => {
        if (!payload?.message) return;
        const type = payload.type || "info";
        this.addLog(String(payload.message), type);
      });
    }
  }

  private async initTransportAndAutoConnect() {
    const isNative = await this.detectNativeElectronSupport();

    if (isNative) {
      this.attachNativeElectronListeners();

      const api = getElectronApi();
      // Sinkronkan status awal dari main process
      try {
        const snap = await api?.arduinoGetStatus?.();
        if (snap?.portName) this.activePortName = String(snap.portName);
        if (snap?.baudRate) this.activeBaudRate = Number(snap.baudRate) || DEFAULT_ARDUINO_BAUD_RATE;
        if (snap?.status) {
          this.setStatus(snap.status as SerialStatus);
        }
      } catch {}

      // Hanya jendela HMI utama yang memicu auto-connect saat startup/restart
      if (isSecondarySlaveWindow()) return;

      setTimeout(() => {
        const cfg = getSavedArduinoSerialConfig();
        this.activePortName = cfg.port;
        this.activeBaudRate = cfg.baudRate;

        if (!cfg.port || cfg.port.toUpperCase() === "DISCONNECTED") {
          this.addLog("Auto-Connect Startup dilewati: Port Kontroler disetel DISCONNECTED.", "info");
          return;
        }

        this.addLog(
          `Startup Auto-Connect: Membaca langsung Arduino pada ${cfg.port} (${cfg.baudRate} bps)...`,
          "info"
        );
        void this.connect(cfg.baudRate, cfg.port);
      }, 450);
      return;
    }

    // Fallback Web Serial (browser / non-native)
    if (!isSecondarySlaveWindow()) {
      this.triggerAutoReconnectBackground();
    }
  }

  private registerPhysicalUSBListeners() {
    if (!this.isWebSerialAvailable() || this.hasRegisteredListeners) return;

    try {
      (navigator as any).serial.addEventListener("connect", () => {
        if (this.useNativeElectron) return;
        this.addLog("Kabel USB Kontroler terpasang kembali!", "info");
        this.triggerAutoReconnectBackground();
      });

      (navigator as any).serial.addEventListener("disconnect", () => {
        if (this.useNativeElectron) return;
        this.addLog("Kabel USB Kontroler terlepas secara fisik!", "warning");
        if (this.status === "CONNECTED") {
          this.handleDisconnectTransition();
        }
      });

      this.hasRegisteredListeners = true;
    } catch (err) {
      console.error("Failed to register physical serial event listeners:", err);
    }
  }

  private triggerAutoReconnectBackground() {
    if (!this.isWebSerialAvailable()) return;

    setTimeout(async () => {
      if (this.useNativeElectron) return;
      const lastUsed = localStorage.getItem("arduino_last_used");
      if (lastUsed === "true") {
        this.addLog("Mendeteksi sesi USB Kontroler sebelumnya, memindai COM Port...", "info");
        await this.attemptBackgroundReconnect();
      }
    }, 500);
  }

  private isWebSerialAvailable(): boolean {
    return typeof navigator !== "undefined" && "serial" in navigator;
  }

  public isSupported(): boolean {
    const api = getElectronApi();
    return Boolean(api?.arduinoConnect) || this.isWebSerialAvailable();
  }

  public isElectronNativeActive(): boolean {
    return this.useNativeElectron;
  }

  public getActivePortName(): string {
    return this.activePortName || DEFAULT_ARDUINO_COM_PORT;
  }

  public getStatus(): SerialStatus {
    return this.status;
  }

  public getLastRelaysState(): boolean[] | null {
    return this.lastRelaysState ? [...this.lastRelaysState] : null;
  }

  private setStatus(newStatus: SerialStatus) {
    if (this.status !== newStatus) {
      this.status = newStatus;
      this.statusCallbacks.forEach(cb => {
        try {
          cb(this.status);
        } catch (e) {
          console.error("Status callback error:", e);
        }
      });
    }
  }

  public registerLogCallback(cb: LogCallback) {
    this.logCallbacks.add(cb);
  }

  public unregisterLogCallback(cb: LogCallback) {
    this.logCallbacks.delete(cb);
  }

  public registerStatusCallback(cb: StatusCallback) {
    this.statusCallbacks.add(cb);
    cb(this.status);
  }

  public unregisterStatusCallback(cb: StatusCallback) {
    this.statusCallbacks.delete(cb);
  }

  public registerTelemetryCallback(cb: TelemetryCallback) {
    this.telemetryCallbacks.add(cb);
  }

  public unregisterTelemetryCallback(cb: TelemetryCallback) {
    this.telemetryCallbacks.delete(cb);
  }

  private addLog(msg: string, type: "info" | "success" | "warning" | "error" | "rx" | "tx") {
    const timestamped = `[${new Date().toLocaleTimeString()}] ${msg}`;
    this.logCallbacks.forEach(cb => {
      try {
        cb(timestamped, type);
      } catch (e) {
        console.error("Log callback error:", e);
      }
    });
  }

  /**
   * Membuka koneksi ke Arduino Mega 2560 (Prioritas Native COM50 di Electron, fallback Web Serial di browser)
   */
  public async connect(baudRate?: number, preferredPortName?: string): Promise<boolean> {
    if (IS_DEMO_MODE) {
      return false;
    }
    const saved = getSavedArduinoSerialConfig();
    const targetPort = (preferredPortName && preferredPortName.trim()) || saved.port || DEFAULT_ARDUINO_COM_PORT;
    const targetBaud = baudRate || saved.baudRate || DEFAULT_ARDUINO_BAUD_RATE;
    this.activePortName = targetPort;
    this.activeBaudRate = targetBaud;

    const isNative = await this.detectNativeElectronSupport();
    if (isNative) {
      this.attachNativeElectronListeners();
      const api = getElectronApi();

      if (targetPort.toUpperCase() === "DISCONNECTED") {
        await this.disconnect();
        return false;
      }

      if (this.isAttemptingConnection) {
        return this.status === "CONNECTED";
      }

      this.isAttemptingConnection = true;
      try {
        localStorage.setItem("arduino_last_used", "true");
        localStorage.setItem("last_arduino_baud", String(targetBaud));
      } catch {}

      try {
        const shouldForceReopen = this.status === "RECONNECTING" || this.status === "ERROR";
        const res = await api.arduinoConnect(targetPort, targetBaud, shouldForceReopen);
        if (res?.ok && res?.status === "CONNECTED") {
          this.setStatus("CONNECTED");
          this.lastReceivedTime = Date.now();
          this.hasBootSynced = false;
          this.lastSentFrame = "";
          this.stopHeartbeat();
          if (!isSecondarySlaveWindow()) {
            this.scheduleBootFlush();
          }
          this.isAttemptingConnection = false;
          return true;
        }
        if (res?.status) {
          this.setStatus(res.status as SerialStatus);
        }
        this.isAttemptingConnection = false;
        return false;
      } catch (err: any) {
        this.addLog(`Gagal menghubungkan ${targetPort}: ${err?.message || err}`, "error");
        this.setStatus("ERROR");
        this.isAttemptingConnection = false;
        return false;
      }
    }

    // Fallback Web Serial API (Browser / non-native)
    if (!this.isWebSerialAvailable()) {
      this.addLog("Error: Environment ini tidak mendukung Web Serial API.", "error");
      this.setStatus("ERROR");
      return false;
    }

    if (this.status === "CONNECTED" || this.isAttemptingConnection) {
      this.addLog("Sambungan USB Kontroler sudah aktif.", "warning");
      return true;
    }

    this.isAttemptingConnection = true;

    try {
      this.setStatus("CONNECTING");
      this.addLog(`Menunggu pemilihan Port USB Kontroler (${targetPort})...`, "info");

      if (this.reconnectTimeout) {
        clearTimeout(this.reconnectTimeout);
        this.reconnectTimeout = null;
      }

      const api = getElectronApi();
      if (api?.setPreferredSerialPort && targetPort) {
        api.setPreferredSerialPort(targetPort);
      }

      await this.cleanup();

      const requestedPort = await (navigator as any).serial.requestPort();
      this.port = requestedPort;
      this.addLog(`Port USB dipilih. Membuka koneksi Kontroler (${targetBaud} bps)...`, "info");

      try {
        await this.port.open({
          baudRate: targetBaud,
          dataBits: 8,
          stopBits: 1,
          parity: "none",
          flowControl: "none",
          bufferSize: 4096,
        });
      } catch (openErr: any) {
        if (openErr.name === "InvalidStateError" || openErr.message?.includes("already open")) {
          this.addLog("COM Port sudah terbuka sebelumnya. Melanjutkan sinkronisasi...", "info");
        } else {
          throw openErr;
        }
      }

      this.setStatus("CONNECTED");
      this.addLog("USB SERIAL TERHUBUNG KE KONTROLER (27 RELAY SIAP)!", "success");

      this.saveLastConnectedDetails(this.port, targetBaud);

      this.lastReceivedTime = Date.now();
      this.hasBootSynced = false;
      this.startReading();
      this.startHeartbeat();
      this.scheduleBootFlush();

      this.isAttemptingConnection = false;
      return true;
    } catch (err: any) {
      console.error("Connection failed:", err);
      this.addLog(`Gagal menghubungkan USB Kontroler: ${err.message || err}`, "error");
      this.setStatus(this.status === "CONNECTING" ? "DISCONNECTED" : "ERROR");
      this.isAttemptingConnection = false;
      return false;
    }
  }

  public async disconnect(): Promise<void> {
    this.addLog("Memutus koneksi USB Kontroler atas permintaan operator...", "info");
    try {
      localStorage.setItem("arduino_last_used", "false");
    } catch {}
    this.setStatus("DISCONNECTED");

    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }

    if (this.useNativeElectron) {
      this.stopHeartbeat();
      if (this.bootFlushTimer) {
        clearTimeout(this.bootFlushTimer);
        this.bootFlushTimer = null;
      }
      this.lastSentFrame = "";
      this.pendingRelayFrame = null;
      this.hasBootSynced = false;
      while (this.pendingControlWrites.length > 0) {
        const pending = this.pendingControlWrites.shift();
        pending?.resolve(false);
      }
      const api = getElectronApi();
      try {
        await api?.arduinoDisconnect?.();
      } catch {}
      return;
    }

    await this.cleanup();
    this.addLog("Port USB Kontroler berhasil diputus.", "warning");
  }

  private saveLastConnectedDetails(port: any, baudRate: number) {
    try {
      const info = port.getInfo();
      const vid = info.usbVendorId ? info.usbVendorId.toString() : "";
      const pid = info.usbProductId ? info.usbProductId.toString() : "";
      localStorage.setItem("last_arduino_vid", vid);
      localStorage.setItem("last_arduino_pid", pid);
      localStorage.setItem("last_arduino_baud", baudRate.toString());
      localStorage.setItem("arduino_last_used", "true");
    } catch (err) {
      console.error("Could not write port details to cache:", err);
    }
  }

  private async cleanup(): Promise<void> {
    this.stopHeartbeat();
    this.isReading = false;
    this.lastSentFrame = "";
    this.pendingRelayFrame = null;
    this.hasBootSynced = false;

    while (this.pendingControlWrites.length > 0) {
      const pending = this.pendingControlWrites.shift();
      pending?.resolve(false);
    }

    if (this.bootFlushTimer) {
      clearTimeout(this.bootFlushTimer);
      this.bootFlushTimer = null;
    }

    if (this.activeWriter) {
      try {
        this.activeWriter.releaseLock();
      } catch {}
      this.activeWriter = null;
    }

    if (this.reader) {
      try {
        await this.reader.cancel();
      } catch {}
      this.reader = null;
    }

    if (this.port) {
      try {
        await this.port.close();
      } catch {}
      this.port = null;
    }
  }

  private scheduleBootFlush() {
    if (this.bootFlushTimer) {
      clearTimeout(this.bootFlushTimer);
    }
    // Arduino Mega 2560 reset otomatis ~1.5-1.8 detik saat port USB dibuka (DTR)
    this.bootFlushTimer = setTimeout(() => {
      this.bootFlushTimer = null;
      if (this.status === "CONNECTED" && !this.hasBootSynced) {
        this.hasBootSynced = true;
        this.lastSentFrame = "";
        this.flushCommandQueue();
      }
    }, 1800);
  }

  private async handleDisconnectTransition() {
    if (this.useNativeElectron) {
      this.stopHeartbeat();
      this.setStatus("RECONNECTING");
      this.addLog(
        `Koneksi ${this.activePortName} tidak merespon. Memulai ulang koneksi ke ${this.activePortName}...`,
        "warning"
      );
      const api = getElectronApi();
      try {
        const res = await api?.arduinoConnect?.(this.activePortName, this.activeBaudRate, true);
        if (res?.status) {
          this.setStatus(res.status as SerialStatus);
        }
        if (res?.ok && res?.status === "CONNECTED") {
          this.lastReceivedTime = Date.now();
          this.hasBootSynced = false;
          this.lastSentFrame = "";
          if (!isSecondarySlaveWindow()) {
            this.scheduleBootFlush();
          }
        }
      } catch {}
      return;
    }

    this.setStatus("RECONNECTING");
    this.addLog("Koneksi USB Kontroler terputus. Memulai auto-reconnect...", "warning");
    await this.cleanup();
    this.scheduleReconnect();
  }

  private scheduleReconnect() {
    if (this.useNativeElectron) return;
    if (this.reconnectTimeout) return;
    if (this.status === "DISCONNECTED") return;

    this.setStatus("RECONNECTING");
    this.addLog("Menjadwalkan reconnect USB Kontroler dalam 1 detik...", "info");

    this.reconnectTimeout = setTimeout(async () => {
      this.reconnectTimeout = null;
      if (this.status === "DISCONNECTED") return;

      this.addLog("Mencoba auto-reconnect USB Kontroler...", "info");
      const connected = await this.attemptBackgroundReconnect();
      if (!connected) {
        this.scheduleReconnect();
      }
    }, 1000);
  }

  private async attemptBackgroundReconnect(): Promise<boolean> {
    if (this.useNativeElectron) return false;
    if (this.isAttemptingConnection) return false;
    this.isAttemptingConnection = true;

    try {
      await this.cleanup();

      if (!this.isWebSerialAvailable()) {
        this.isAttemptingConnection = false;
        return false;
      }

      const authorizedPorts = await (navigator as any).serial.getPorts();
      if (authorizedPorts.length === 0) {
        this.addLog("Auto Scan USB: Belum ada COM Port yang diizinkan.", "warning");
        this.isAttemptingConnection = false;
        return false;
      }

      const savedVid = localStorage.getItem("last_arduino_vid");
      const savedPid = localStorage.getItem("last_arduino_pid");
      const savedBaudStr = localStorage.getItem("last_arduino_baud");
      const baudRate = savedBaudStr ? parseInt(savedBaudStr, 10) : DEFAULT_ARDUINO_BAUD_RATE;

      let matchedPort = null;

      if (savedVid && savedPid) {
        for (const p of authorizedPorts) {
          const info = p.getInfo();
          if (
            info.usbVendorId?.toString() === savedVid &&
            info.usbProductId?.toString() === savedPid
          ) {
            matchedPort = p;
            break;
          }
        }
      }

      if (!matchedPort && authorizedPorts.length > 0) {
        matchedPort = authorizedPorts[0];
      }

      if (!matchedPort) {
        this.addLog("Auto Scan USB: Kontroler belum terdeteksi.", "warning");
        this.isAttemptingConnection = false;
        return false;
      }

      this.port = matchedPort;
      this.addLog(`Auto Scan USB: Membuka koneksi Kontroler (${baudRate} bps)...`, "info");

      try {
        await this.port.open({
          baudRate,
          dataBits: 8,
          stopBits: 1,
          parity: "none",
          flowControl: "none",
          bufferSize: 4096,
        });
      } catch (openErr: any) {
        if (openErr.name === "InvalidStateError" || openErr.message?.includes("already open")) {
          this.addLog("Port USB sudah terbuka. Melanjutkan sesi...", "info");
        } else {
          throw openErr;
        }
      }

      this.setStatus("CONNECTED");
      this.addLog("USB SERIAL TERHUBUNG KEMBALI KE KONTROLER!", "success");

      this.lastReceivedTime = Date.now();
      this.hasBootSynced = false;
      this.startReading();
      this.startHeartbeat();
      this.scheduleBootFlush();

      this.isAttemptingConnection = false;
      return true;
    } catch (err: any) {
      console.error("Auto background reconnect attempt failed:", err);
      this.addLog(`Auto-reconnect USB gagal: ${err.message || err}`, "error");
      this.isAttemptingConnection = false;
      return false;
    }
  }

  private isTransportConnected(): boolean {
    if (this.status !== "CONNECTED") return false;
    if (this.useNativeElectron) return Boolean(getElectronApi()?.arduinoWrite);
    return Boolean(this.port && this.port.writable);
  }

  /**
   * Priority serial write pump: prioritizes latest relay frame (coalesced so fast 0.1s toggles never lag behind a backlog)
   */
  private async flushWriteLoop(): Promise<void> {
    if (this.isWritingLoopActive) return;
    if (!this.isTransportConnected()) return;

    this.isWritingLoopActive = true;
    try {
      if (this.useNativeElectron) {
        const api = getElectronApi();
        while (
          this.status === "CONNECTED" &&
          api?.arduinoWrite &&
          (this.pendingRelayFrame !== null || this.pendingControlWrites.length > 0)
        ) {
          if (this.pendingRelayFrame !== null) {
            const frameToWrite = this.pendingRelayFrame;
            this.pendingRelayFrame = null;
            const ok = await api.arduinoWrite(frameToWrite);
            if (!ok) {
              // Main Process mengelola retry/auto-reconnect jika port benar-benar putus; jangan paksa deadlock di renderer
              this.lastSentFrame = "";
              continue;
            }
            if (this.logCallbacks.size > 0) {
              this.addLog(`TX USB Kontroler (${this.activePortName}) -> ${frameToWrite.trim()}`, "tx");
            }
            continue;
          }

          const ctrl = this.pendingControlWrites.shift();
          if (ctrl) {
            const ok = await api.arduinoWrite(ctrl.text);
            ctrl.resolve(Boolean(ok));
          }
        }
        return;
      }

      while (
        this.status === "CONNECTED" &&
        this.port &&
        this.port.writable &&
        (this.pendingRelayFrame !== null || this.pendingControlWrites.length > 0)
      ) {
        if (!this.activeWriter) {
          if (this.port.writable.locked) {
            await new Promise((r) => setTimeout(r, 2));
            continue;
          }
          this.activeWriter = this.port.writable.getWriter();
        }

        if (this.pendingRelayFrame !== null) {
          const frameToWrite = this.pendingRelayFrame;
          this.pendingRelayFrame = null;
          await this.activeWriter.write(this.textEncoder.encode(frameToWrite));
          if (this.logCallbacks.size > 0) {
            this.addLog(`TX USB Kontroler -> ${frameToWrite.trim()}`, "tx");
          }
          continue;
        }

        const ctrl = this.pendingControlWrites.shift();
        if (ctrl) {
          try {
            await this.activeWriter.write(this.textEncoder.encode(ctrl.text));
            ctrl.resolve(true);
          } catch (writeErr) {
            ctrl.resolve(false);
            throw writeErr;
          }
        }
      }
    } catch (err: any) {
      console.error("Serial flushWriteLoop error:", err);
      this.addLog(`Kesalahan pengiriman USB Serial: ${err?.message || err}`, "error");
      this.lastSentFrame = "";
      while (this.pendingControlWrites.length > 0) {
        const pending = this.pendingControlWrites.shift();
        pending?.resolve(false);
      }
      if (this.status === "CONNECTED") {
        this.handleDisconnectTransition();
      }
    } finally {
      if (this.activeWriter) {
        try {
          this.activeWriter.releaseLock();
        } catch {}
        this.activeWriter = null;
      }
      this.isWritingLoopActive = false;
      if (
        this.isTransportConnected() &&
        (this.pendingRelayFrame !== null || this.pendingControlWrites.length > 0)
      ) {
        queueMicrotask(() => {
          void this.flushWriteLoop();
        });
      }
    }
  }

  private enqueueWrite(payloadText: string): Promise<boolean> {
    if (!this.isTransportConnected()) {
      return Promise.resolve(false);
    }
    // Cegah penumpukan antrean PING_HB jika ada jeda singkat di port serial CH340
    if (payloadText === "PING_HB\n" && this.pendingControlWrites.some((w) => w.text === "PING_HB\n")) {
      return Promise.resolve(true);
    }
    return new Promise<boolean>((resolve) => {
      this.pendingControlWrites.push({ text: payloadText, resolve });
      void this.flushWriteLoop();
    });
  }

  /**
   * Heartbeat setiap 800ms via Web Worker (bebas throttling jendela background)
   * untuk menjaga watchdog 8 detik Arduino Mega 2560 tanpa pernah putus palsu.
   */
  private startHeartbeat() {
    this.stopHeartbeat();
    // Pada Native Electron, heartbeat & watchdog dijalankan langsung di Main Process (electron.cjs)
    if (this.useNativeElectron) return;
    this.lastReceivedTime = Date.now();

    const onTick = async () => {
      if (!this.isTransportConnected()) return;

      try {
        await this.enqueueWrite("PING_HB\n");
      } catch (err) {
        console.error("Failed to transmit heartbeat pulse:", err);
      }

      // Toleransi 7.5 detik (selaras dengan watchdog 8 detik Arduino & jeda bootloader/cetak tiket)
      const elapsedSinceLastMessage = Date.now() - this.lastReceivedTime;
      if (elapsedSinceLastMessage > 7500) {
        this.addLog(
          `HEARTBEAT TIMEOUT (>7.5 detik tanpa respon ${this.activePortName}). Reconnecting...`,
          "warning"
        );
        await this.handleDisconnectTransition();
      }
    };

    try {
      if (typeof Worker !== "undefined" && typeof Blob !== "undefined") {
        const blob = new Blob(
          [`setInterval(function(){ postMessage('HB'); }, 800);`],
          { type: "application/javascript" }
        );
        const url = URL.createObjectURL(blob);
        const worker = new Worker(url);
        URL.revokeObjectURL(url);
        worker.onmessage = () => {
          void onTick();
        };
        this.heartbeatWorker = worker;
        return;
      }
    } catch {
      // fallback ke setInterval standar
    }

    this.heartbeatInterval = setInterval(() => {
      void onTick();
    }, 800);
  }

  private stopHeartbeat() {
    if (this.heartbeatWorker) {
      try {
        this.heartbeatWorker.terminate();
      } catch {}
      this.heartbeatWorker = null;
    }
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
  }

  /**
   * Mengirim vektor status 27 relai secara langsung & instan ke Arduino Mega 2560 via kabel USB
   */
  public async sendRelaysState(states: boolean[]): Promise<void> {
    this.lastRelaysState = [...states];

    if (!this.isTransportConnected()) {
      return;
    }

    const commandPayload = states.map(b => (b ? "1" : "0")).join(",");
    const dataToSend = `RELAY:${commandPayload}\n`;

    if (dataToSend === this.lastSentFrame) return;

    this.lastSentFrame = dataToSend;
    this.pendingRelayFrame = dataToSend;
    void this.flushWriteLoop();
  }

  /**
   * Paksa kirim ulang status relai terbaru (berguna setelah bootloader selesai atau tombol Test)
   */
  public async forceSyncRelays(): Promise<void> {
    this.lastSentFrame = "";
    if (this.lastRelaysState) {
      await this.sendRelaysState(this.lastRelaysState);
    }
  }

  public async sendCommand(command: string): Promise<void> {
    const formatted = command.endsWith("\n") ? command : `${command}\n`;

    if (!this.isTransportConnected()) {
      this.commandQueue.push(formatted);
      this.addLog(`USB Kontroler Offline. Antre perintah [${formatted.trim()}]...`, "warning");
      return;
    }

    try {
      const ok = await this.enqueueWrite(formatted);
      if (ok && !formatted.startsWith("PING_HB")) {
        this.addLog(`TX USB Kontroler -> ${formatted.trim()}`, "tx");
      }
    } catch (err: any) {
      console.error("SendCommand error:", err);
      this.commandQueue.push(formatted);
      this.handleDisconnectTransition();
    }
  }

  private flushCommandQueue() {
    if (this.commandQueue.length > 0) {
      this.addLog(`Mengirim ${this.commandQueue.length} perintah tertunda ke Kontroler...`, "info");
      while (this.commandQueue.length > 0) {
        const cmd = this.commandQueue.shift();
        if (cmd) {
          this.sendCommand(cmd);
        }
      }
    }

    if (this.lastRelaysState) {
      this.addLog("Menyelaraskan 27 kanal Relay HMI saat ini ke Kontroler...", "info");
      this.lastSentFrame = "";
      this.sendRelaysState(this.lastRelaysState);
    }
  }

  private processIncomingLine(cleaned: string) {
    if (!cleaned) return;
    this.lastReceivedTime = Date.now();

    // Begitu Arduino Mega selesai booting dan mengirim tanda READY atau JSON pertama, langsung sync 27 relay!
    if (!this.hasBootSynced && (cleaned.includes("READY") || cleaned.startsWith("{"))) {
      this.hasBootSynced = true;
      if (this.bootFlushTimer) {
        clearTimeout(this.bootFlushTimer);
        this.bootFlushTimer = null;
      }
      if (!isSecondarySlaveWindow()) {
        setTimeout(() => this.flushCommandQueue(), 50);
      }
    }

    if (cleaned === "PONG_HB" || cleaned.includes("PONG_HB")) {
      return; // Keepalive silent
    }

    const jsonStart = cleaned.indexOf("{");
    const jsonEnd = cleaned.lastIndexOf("}");
    if (jsonStart >= 0 && jsonEnd > jsonStart) {
      try {
        const parsed = JSON.parse(cleaned.slice(jsonStart, jsonEnd + 1));
        this.telemetryCallbacks.forEach(cb => {
          try {
            cb(parsed);
          } catch (telemetryErr) {
            console.error("Error in telemetry delivery:", telemetryErr);
          }
        });
        if (parsed?.btn && typeof parsed.btn === "object") {
          const aggDefs: Array<{ key: "pasir1" | "pasir2" | "batu1" | "batu2"; label: string }> = [
            { key: "pasir1", label: "PASIR 1 (Pin D3)" },
            { key: "pasir2", label: "PASIR 2 (Pin D4)" },
            { key: "batu1", label: "BATU 1 (Pin D5)" },
            { key: "batu2", label: "BATU 2 (Pin D6)" },
          ];
          for (const item of aggDefs) {
            const rawVal = parsed.btn[item.key];
            if (rawVal === undefined) continue;
            const isOn = rawVal === true || rawVal === 1 || rawVal === "1";
            if (isOn !== this.lastLoggedAggBtns[item.key]) {
              this.lastLoggedAggBtns[item.key] = isOn;
              this.addLog(
                `RX INPUT PIN -> ${item.label}: ${isOn ? "ON (AKTIF)" : "OFF"}`,
                isOn ? "success" : "info"
              );
            }
          }
        }
        const now = Date.now();
        if (now - this.lastTelemetryLogTime >= 3000) {
          this.lastTelemetryLogTime = now;
          this.addLog(`RX Kontroler Telemetry: ${cleaned.slice(jsonStart, jsonEnd + 1)}`, "rx");
        }
        return;
      } catch {
        // fallback to raw log
      }
    }

    this.addLog(`RX Kontroler: ${cleaned}`, "rx");
  }

  private async startReading() {
    if (this.useNativeElectron) return;
    if (this.isReading) return;
    this.isReading = true;

    const decoder = new TextDecoder();
    let localBuffer = "";
    let consecutiveRecoverableErrors = 0;

    try {
      while (this.isReading && this.port && this.port.readable) {
        try {
          this.reader = this.port.readable.getReader();
        } catch (lockErr) {
          console.error("Failed to acquire reading lock:", lockErr);
          break;
        }

        try {
          while (true) {
            const { value, done } = await this.reader.read();
            if (done) break;
            consecutiveRecoverableErrors = 0;

            const textChunk = decoder.decode(value, { stream: true });
            localBuffer += textChunk;
            if (localBuffer.length > 4096) {
              localBuffer = localBuffer.slice(-1024);
            }

            const lines = localBuffer.split(/\r?\n/);
            localBuffer = lines.pop() || "";

            for (const line of lines) {
              const cleaned = line.trim();
              if (cleaned.length > 0) {
                this.processIncomingLine(cleaned);
              }
            }
          }
        } catch (err: any) {
          const errName = String(err?.name || "");
          const isRecoverableNoise =
            errName === "BufferOverrunError" ||
            errName === "FramingError" ||
            errName === "ParityError" ||
            errName === "BreakError";

          // Jika hanya gangguan noise EMI sesaat pada jalur CH340, pulihkan reader TANPA tutup/reset port Arduino!
          if (isRecoverableNoise && this.isReading && this.port?.readable && consecutiveRecoverableErrors < 5) {
            consecutiveRecoverableErrors++;
            localBuffer = "";
            this.addLog(`Gangguan noise serial sementara (${errName}), memulihkan pembacaan tanpa memutus relay...`, "warning");
            await new Promise((r) => setTimeout(r, 60));
            continue;
          }
          console.error("Read cycle error:", err);
          break;
        } finally {
          if (this.reader) {
            try {
              this.reader.releaseLock();
            } catch {}
            this.reader = null;
          }
        }
      }
    } catch (majorErr: any) {
      console.error("Major reading thread error", majorErr);
      this.addLog(`Pembaca USB terputus: ${majorErr.message || majorErr}`, "error");
    } finally {
      this.isReading = false;
      if (this.status === "CONNECTED") {
        this.handleDisconnectTransition();
      }
    }
  }
}

export const webSerialService = new WebSerialManager();
