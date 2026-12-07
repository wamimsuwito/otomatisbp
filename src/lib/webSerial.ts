/**
 * Web Serial API Manager untuk Batching Plant HMI
 * Komunikasi langsung kabel USB ke Arduino Mega 2560 (115200 bps).
 * Mengontrol 27 kanal relai fisik (Pin 22 - 53) secara nyata di mode SIMULASI maupun PRODUKSI,
 * serta membaca telemetri sensor & tombol fisik panel operator secara real-time.
 */

export type SerialStatus = "DISCONNECTED" | "CONNECTING" | "CONNECTED" | "ERROR" | "RECONNECTING";
export type TelemetryCallback = (data: any) => void;

export interface LogCallback {
  (message: string, type: "info" | "success" | "warning" | "error" | "rx" | "tx"): void;
}

export interface StatusCallback {
  (status: SerialStatus): void;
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

  // Serialized write state agar TX RELAY dan PING_HB tidak pernah bentrok & respon pulse 0.1s tetap instan
  private textEncoder = new TextEncoder();
  private pendingRelayFrame: string | null = null;
  private pendingControlWrites: Array<{ text: string; resolve: (ok: boolean) => void }> = [];
  private isWritingLoopActive: boolean = false;
  private activeWriter: any | null = null;
  private hasBootSynced: boolean = false;
  private bootFlushTimer: any = null;
  private lastTelemetryLogTime: number = 0;

  // Heartbeat and Reconnect handles
  private heartbeatInterval: any = null;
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
    this.registerPhysicalUSBListeners();
    this.triggerAutoReconnectBackground();
  }

  private registerPhysicalUSBListeners() {
    if (!this.isSupported() || this.hasRegisteredListeners) return;

    try {
      (navigator as any).serial.addEventListener("connect", () => {
        this.addLog("Kabel USB Kontroler terpasang kembali!", "info");
        this.triggerAutoReconnectBackground();
      });

      (navigator as any).serial.addEventListener("disconnect", () => {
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
    if (!this.isSupported()) return;

    setTimeout(async () => {
      const lastUsed = localStorage.getItem("arduino_last_used");
      if (lastUsed === "true") {
        this.addLog("Mendeteksi sesi USB Kontroler sebelumnya, memindai COM Port...", "info");
        await this.attemptBackgroundReconnect();
      }
    }, 500);
  }

  public isSupported(): boolean {
    return typeof navigator !== "undefined" && "serial" in navigator;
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
   * Memilih port USB Serial & membuka koneksi ke Arduino Mega 2560
   */
  public async connect(baudRate: number = 115200, preferredPortName?: string): Promise<boolean> {
    if (!this.isSupported()) {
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
      this.addLog("Menunggu pemilihan Port USB Kontroler...", "info");

      if (this.reconnectTimeout) {
        clearTimeout(this.reconnectTimeout);
        this.reconnectTimeout = null;
      }

      const api = typeof window !== "undefined" ? (window as any).electronAPI : null;
      if (api?.setPreferredSerialPort && preferredPortName) {
        api.setPreferredSerialPort(preferredPortName);
      }

      await this.cleanup();

      const requestedPort = await (navigator as any).serial.requestPort();
      this.port = requestedPort;
      this.addLog(`Port USB dipilih. Membuka koneksi Kontroler (${baudRate} bps)...`, "info");

      try {
        await this.port.open({ baudRate });
      } catch (openErr: any) {
        if (openErr.name === "InvalidStateError" || openErr.message?.includes("already open")) {
          this.addLog("COM Port sudah terbuka sebelumnya. Melanjutkan sinkronisasi...", "info");
        } else {
          throw openErr;
        }
      }

      this.setStatus("CONNECTED");
      this.addLog("USB SERIAL TERHUBUNG KE KONTROLER (27 RELAY SIAP)!", "success");

      this.saveLastConnectedDetails(this.port, baudRate);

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
    localStorage.setItem("arduino_last_used", "false");
    this.setStatus("DISCONNECTED");

    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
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
    this.setStatus("RECONNECTING");
    this.addLog("Koneksi USB Kontroler terputus. Memulai auto-reconnect...", "warning");
    await this.cleanup();
    this.scheduleReconnect();
  }

  private scheduleReconnect() {
    if (this.reconnectTimeout) return;
    if (this.status === "DISCONNECTED") return;

    this.setStatus("RECONNECTING");
    this.addLog("Menjadwalkan reconnect USB Kontroler dalam 2 detik...", "info");

    this.reconnectTimeout = setTimeout(async () => {
      this.reconnectTimeout = null;
      if (this.status === "DISCONNECTED") return;

      this.addLog("Mencoba auto-reconnect USB Kontroler...", "info");
      const connected = await this.attemptBackgroundReconnect();
      if (!connected) {
        this.scheduleReconnect();
      }
    }, 2000);
  }

  private async attemptBackgroundReconnect(): Promise<boolean> {
    if (this.isAttemptingConnection) return false;
    this.isAttemptingConnection = true;

    try {
      await this.cleanup();

      if (!this.isSupported()) {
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
      const baudRate = savedBaudStr ? parseInt(savedBaudStr, 10) : 115200;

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
        await this.port.open({ baudRate });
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

  /**
   * Priority serial write pump: prioritizes latest relay frame (coalesced so fast 0.1s toggles never lag behind a backlog)
   */
  private async flushWriteLoop(): Promise<void> {
    if (this.isWritingLoopActive) return;
    if (this.status !== "CONNECTED" || !this.port || !this.port.writable) return;

    this.isWritingLoopActive = true;
    try {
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
        this.status === "CONNECTED" &&
        this.port?.writable &&
        (this.pendingRelayFrame !== null || this.pendingControlWrites.length > 0)
      ) {
        queueMicrotask(() => {
          void this.flushWriteLoop();
        });
      }
    }
  }

  private enqueueWrite(payloadText: string): Promise<boolean> {
    if (this.status !== "CONNECTED" || !this.port || !this.port.writable) {
      return Promise.resolve(false);
    }
    return new Promise<boolean>((resolve) => {
      this.pendingControlWrites.push({ text: payloadText, resolve });
      void this.flushWriteLoop();
    });
  }

  /**
   * Heartbeat setiap 1 detik untuk menjaga watchdog 5 detik Arduino Mega 2560
   */
  private startHeartbeat() {
    this.stopHeartbeat();
    this.lastReceivedTime = Date.now();

    this.heartbeatInterval = setInterval(async () => {
      if (this.status !== "CONNECTED" || !this.port) return;

      try {
        await this.enqueueWrite("PING_HB\n");
      } catch (err) {
        console.error("Failed to transmit heartbeat pulse:", err);
      }

      // Toleransi 4.5 detik (mengakomodasi proses reset bootloader Mega 2560 saat awal konek)
      const elapsedSinceLastMessage = Date.now() - this.lastReceivedTime;
      if (elapsedSinceLastMessage > 4500) {
        this.addLog("HEARTBEAT TIMEOUT (>4.5 detik tanpa respon USB Kontroler). Reconnecting...", "warning");
        await this.handleDisconnectTransition();
      }
    }, 1000);
  }

  private stopHeartbeat() {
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

    if (this.status !== "CONNECTED" || !this.port) {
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

    if (this.status !== "CONNECTED" || !this.port) {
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

  private async startReading() {
    if (this.isReading) return;
    this.isReading = true;

    const decoder = new TextDecoder();
    let localBuffer = "";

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

            const textChunk = decoder.decode(value);
            localBuffer += textChunk;

            const lines = localBuffer.split(/\r?\n/);
            localBuffer = lines.pop() || "";

            for (const line of lines) {
              const cleaned = line.trim();
              if (cleaned.length > 0) {
                this.lastReceivedTime = Date.now();

                // Begitu Arduino Mega selesai booting dan mengirim tanda READY atau JSON pertama, langsung sync 27 relay!
                if (!this.hasBootSynced && (cleaned.includes("READY") || cleaned.startsWith("{"))) {
                  this.hasBootSynced = true;
                  if (this.bootFlushTimer) {
                    clearTimeout(this.bootFlushTimer);
                    this.bootFlushTimer = null;
                  }
                  setTimeout(() => this.flushCommandQueue(), 50);
                }

                if (cleaned === "PONG_HB") {
                  continue; // Keepalive silent
                }

                if (cleaned.startsWith("{") && cleaned.endsWith("}")) {
                  try {
                    const parsed = JSON.parse(cleaned);
                    this.telemetryCallbacks.forEach(cb => {
                      try {
                        cb(parsed);
                      } catch (telemetryErr) {
                        console.error("Error in telemetry delivery:", telemetryErr);
                      }
                    });
                    const now = Date.now();
                    if (now - this.lastTelemetryLogTime >= 3000) {
                      this.lastTelemetryLogTime = now;
                      this.addLog(`RX Kontroler Telemetry: ${cleaned}`, "rx");
                    }
                    continue;
                  } catch {
                    // fallback to raw log
                  }
                }

                this.addLog(`RX Kontroler: ${cleaned}`, "rx");
              }
            }
          }
        } catch (err: any) {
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
