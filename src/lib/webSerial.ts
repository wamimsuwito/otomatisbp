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

  // Serialized write mutex agar TX RELAY dan PING_HB tidak pernah bentrok
  private writeQueue: Promise<void> = Promise.resolve();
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

  // Pemetaan label Pin 22 - 53 Arduino Mega 2560 (27 Relai)
  public static RELAY_LABELS = [
    "Mixer Shaft (Pin 22)",
    "Konveyor Atas (Pin 24)",
    "Konveyor Bawah (Pin 26)",
    "Kompresor Angin (Pin 28)",
    "Pintu Pasir 1 (Pin 30)",
    "Pintu Pasir 2 (Pin 32)",
    "Pintu Batu 1 (Pin 34)",
    "Pintu Batu 2 (Pin 36)",
    "Dump Pasir (Pin 38)",
    "Dump Batu (Pin 40)",
    "Vibrator Hopper (Pin 42)",
    "Tuang Air (Pin 44)",
    "Air Timbang / Aditif In (Pin 48)",
    "Pintu Mixer Buka (Pin 50)",
    "Pintu Mixer Tutup (Pin 52)",
    "Klakson Warning (Pin 33)",
    "Silo Semen 1 (Pin 31)",
    "Silo Semen 2 (Pin 35)",
    "Silo Semen 3 (Pin 37)",
    "Silo Semen 4 (Pin 39)",
    "Silo Semen 5 (Pin 41)",
    "Silo Semen 6 (Pin 43)",
    "Dump Semen (Pin 45)",
    "Pintu Waiting Hopper (Pin 47)",
    "Spare 3 / Admix In (Pin 49)",
    "Spare 4 / Admix Out (Pin 51)",
    "Spare 5 (Pin 53)",
  ];

  constructor() {
    this.registerPhysicalUSBListeners();
    this.triggerAutoReconnectBackground();
  }

  private registerPhysicalUSBListeners() {
    if (!this.isSupported() || this.hasRegisteredListeners) return;

    try {
      (navigator as any).serial.addEventListener("connect", () => {
        this.addLog("Kabel USB Arduino Mega 2560 terpasang kembali!", "info");
        this.triggerAutoReconnectBackground();
      });

      (navigator as any).serial.addEventListener("disconnect", () => {
        this.addLog("Kabel USB Arduino Mega 2560 terlepas secara fisik!", "warning");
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
        this.addLog("Mendeteksi sesi USB Arduino Mega 2560 sebelumnya, memindai COM Port...", "info");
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
      this.addLog("Sambungan USB Arduino Mega 2560 sudah aktif.", "warning");
      return true;
    }

    this.isAttemptingConnection = true;

    try {
      this.setStatus("CONNECTING");
      this.addLog("Menunggu pemilihan Port USB Arduino Mega 2560...", "info");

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
      this.addLog(`Port USB dipilih. Membuka koneksi Arduino Mega 2560 (${baudRate} bps)...`, "info");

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
      this.addLog("USB SERIAL TERHUBUNG KE ARDUINO MEGA 2560 (27 RELAY SIAP)!", "success");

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
      this.addLog(`Gagal menghubungkan USB Arduino Mega 2560: ${err.message || err}`, "error");
      this.setStatus(this.status === "CONNECTING" ? "DISCONNECTED" : "ERROR");
      this.isAttemptingConnection = false;
      return false;
    }
  }

  public async disconnect(): Promise<void> {
    this.addLog("Memutus koneksi USB Arduino Mega 2560 atas permintaan operator...", "info");
    localStorage.setItem("arduino_last_used", "false");
    this.setStatus("DISCONNECTED");

    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }

    await this.cleanup();
    this.addLog("Port USB Arduino Mega 2560 berhasil diputus.", "warning");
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
    this.hasBootSynced = false;

    if (this.bootFlushTimer) {
      clearTimeout(this.bootFlushTimer);
      this.bootFlushTimer = null;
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
    this.addLog("Koneksi USB Arduino Mega 2560 terputus. Memulai auto-reconnect...", "warning");
    await this.cleanup();
    this.scheduleReconnect();
  }

  private scheduleReconnect() {
    if (this.reconnectTimeout) return;
    if (this.status === "DISCONNECTED") return;

    this.setStatus("RECONNECTING");
    this.addLog("Menjadwalkan reconnect USB Arduino Mega 2560 dalam 2 detik...", "info");

    this.reconnectTimeout = setTimeout(async () => {
      this.reconnectTimeout = null;
      if (this.status === "DISCONNECTED") return;

      this.addLog("Mencoba auto-reconnect USB Arduino Mega 2560...", "info");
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
        this.addLog("Auto Scan USB: Arduino Mega 2560 belum terdeteksi.", "warning");
        this.isAttemptingConnection = false;
        return false;
      }

      this.port = matchedPort;
      this.addLog(`Auto Scan USB: Membuka koneksi Arduino Mega 2560 (${baudRate} bps)...`, "info");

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
      this.addLog("USB SERIAL TERHUBUNG KEMBALI KE ARDUINO MEGA 2560!", "success");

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
   * Serialized write helper agar tidak pernah terjadi WritableStream lock conflict
   */
  private enqueueWrite(payloadText: string): Promise<boolean> {
    const task = this.writeQueue.then(async () => {
      if (this.status !== "CONNECTED" || !this.port || !this.port.writable) {
        return false;
      }
      const outputStream = this.port.writable;
      if (outputStream.locked) {
        return false;
      }
      const tempWriter = outputStream.getWriter();
      try {
        const encoder = new TextEncoder();
        await tempWriter.write(encoder.encode(payloadText));
        return true;
      } finally {
        try {
          tempWriter.releaseLock();
        } catch {}
      }
    });

    this.writeQueue = task.then(() => undefined, () => undefined);
    return task;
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
        this.addLog("HEARTBEAT TIMEOUT (>4.5 detik tanpa respon USB Mega 2560). Reconnecting...", "warning");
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
   * Mengirim vektor status 27 relai (Pin 22 - 53) secara nyata ke Arduino Mega 2560 via kabel USB
   */
  public async sendRelaysState(states: boolean[]): Promise<void> {
    this.lastRelaysState = [...states];

    if (this.status !== "CONNECTED" || !this.port) {
      return;
    }

    const commandPayload = states.map(b => (b ? "1" : "0")).join(",");
    const dataToSend = `RELAY:${commandPayload}\n`;

    if (dataToSend === this.lastSentFrame) return;

    try {
      const ok = await this.enqueueWrite(dataToSend);
      if (ok) {
        this.lastSentFrame = dataToSend;
        this.addLog(`TX USB Mega 2560 -> RELAY (${states.length} Ch): [${commandPayload}]`, "tx");
      }
    } catch (err: any) {
      console.error("Write error:", err);
      this.addLog(`Kesalahan pengiriman USB Serial: ${err.message || err}`, "error");
      this.handleDisconnectTransition();
    }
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
      this.addLog(`USB Mega 2560 Offline. Antre perintah [${formatted.trim()}]...`, "warning");
      return;
    }

    try {
      const ok = await this.enqueueWrite(formatted);
      if (ok && !formatted.startsWith("PING_HB")) {
        this.addLog(`TX USB Mega 2560 -> ${formatted.trim()}`, "tx");
      }
    } catch (err: any) {
      console.error("SendCommand error:", err);
      this.commandQueue.push(formatted);
      this.handleDisconnectTransition();
    }
  }

  private flushCommandQueue() {
    if (this.commandQueue.length > 0) {
      this.addLog(`Mengirim ${this.commandQueue.length} perintah tertunda ke Arduino Mega 2560...`, "info");
      while (this.commandQueue.length > 0) {
        const cmd = this.commandQueue.shift();
        if (cmd) {
          this.sendCommand(cmd);
        }
      }
    }

    if (this.lastRelaysState) {
      this.addLog("Menyelaraskan 27 kanal Relay HMI saat ini ke Arduino Mega 2560...", "info");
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
                      this.addLog(`RX Mega 2560 Telemetry: ${cleaned}`, "rx");
                    }
                    continue;
                  } catch {
                    // fallback to raw log
                  }
                }

                this.addLog(`RX Mega 2560: ${cleaned}`, "rx");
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
