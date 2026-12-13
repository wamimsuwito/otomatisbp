/**
 * FIRMWARE KONTROLER RELAI & PANEL FISIK ARDUINO MEGA 2560 - BATCHING PLANT HMI
 * 
 * Deskripsi:
 * Sketch ini berfungsi sebagai jembatan kontrol full-stack antara panel operator fisik
 * dengan aplikasi Web HMI. Program ini menangani:
 * 1. Output Relai: Mengontrol 27 relai digital melalui perintah "RELAY:..." dari HMI.
 * 2. Input Tombol Fisik: Membaca panel tombol manual operator berkabel di lapangan,
 *    mengunggah status tombol ke HMI untuk sinkronisasi tombol layar.
 * 3. Sensor analog: Membaca analog CT Ampere sensor (A0) dan analog Pressure Transducer (A1).
 * 4. Sistem Darurat: Membaca tombol fisik Emergency Stop (Pin 2). Jika ditekan, semua output
 *    dimatikan seketika pada tingkat hardware, serta mengirimkan bendera estop ke HMI.
 * 5. Watchdog Keselamatan: Mematikan seluruh mesin secara mandiri jika terputus dari komputer selama 5 detik.
 * 
 * Wiring & Hubungan Kabel Panel:
 * Seluruh tombol input dikonfigurasi sebagai INPUT_PULLUP. Hubungkan salah satu kaki tombol 
 * ke terminal GROUND (GND) dan kaki yang lainnya langsung ke Pin input Arduino di bawah ini.
 * Saat tombol tertutup (ditekan), pin akan berada pada level LOW (aktif).
 * 
 * --- DAFTAR ALOKASI PIN ARDUINO MEGA 2560 ---
 * 
 * A. INPUT DARURAT (EMERGENCY STOP)
 * - Pin 2  : Saklar Emergency Stop (Aktif LOW / Terhubung ke GND saat ditekan)
 * 
 * B. INPUT TOMBOL FISIK MANUAL (PANEL BYPASS OPERATOR)
 * - Pin 3  : Pasir 1
 * - Pin 4  : Pasir 2
 * - Pin 5  : Batu 1
 * - Pin 6  : Batu 2
 * - Pin 7  : Silo Semen (Sekrup Semen)
 * - Pin 8  : Valve Air Timbang
 * - Pin 9  : Pintu Buang Pasir
 * - Pin 10 : Pintu Buang Batu
 * - Pin 11 : Pintu Buang Semen
 * - Pin 12 : Valve Buang Air Timbang
 * - Pin 14 : Feeder Conveyor Bawah
 * - Pin 15 : Inclined Conveyor Atas
 * - Pin 16 : Motor Mixer Shaft
 * - Pin 17 : Vibrator Hopper
 * - Pin 18 : Kompressor Komersial
 * - Pin 19 : Klakson Warning
 * - Pin 20 : Waiting Hopper Gate
 * - Pin 21 : Admix In Valve
 * - Pin A2 (Pin digital 56) : Pintu Mixer Buka
 * - Pin A3 (Pin digital 57) : Pintu Mixer Tutup
 * 
 * C. INPUT SENSOR ANALOG
 * - Pin A0 : Non-invasive AC Current Transformer (CT) - Ampere Mixer (Skala Linear)
 * - Pin A1 : Air Compressor Pressure Transducer (0-1.2 MPa / Skala 0.5V-4.5V = 0-150 PSI)
 *
 * C2. RFID READER OUTDOOR ZKTECO KR500E (WIEGAND 26-BIT / 34-BIT)
 * - Pin A8 (D62 / PCINT16) : Kabel HIJAU  (DATA 0 / D0) dari KR500E
 * - Pin A9 (D63 / PCINT17) : Kabel PUTIH  (DATA 1 / D1) dari KR500E
 * - Pin A10 (D64)          : Kabel COKELAT/KUNING (External LED Control - Aktif LOW) [Opsional]
 * - Pin A11 (D65)          : Kabel BIRU   (External Buzzer Control - Aktif LOW) [Opsional]
 * - Power KR500E           : Kabel MERAH ke +12V DC, Kabel HITAM ke GND 12V & GND Arduino Mega!
 * 
 * D. OUTPUT MODUL RELAY (LOW-LEVEL TRIGGER / AKTIF LOW: ON = LOW, OFF = HIGH)
 * - Pin 22 : Relay 5  (Pintu Pasir 1 Gate)
 * - Pin 24 : Relay 6  (Pintu Pasir 2 Gate)
 * - Pin 26 : Relay 7  (Pintu Batu 1 Gate)
 * - Pin 28 : Relay 8  (Pintu Batu 2 Gate)
 * - Pin 30 : Relay 9  (Dump Material Pasir gate 1)
 * - Pin 32 : Relay 25 (Dump Material Pasir gate 2 - hanya pada system 1)
 * - Pin 34 : Relay 10 (Dump Material Batu gate 1)
 * - Pin 36 : Relay 26 (Dump Material Batu gate 2 - hanya pada system 1)
 * - Pin 38 : Relay 13 (Katup timbang air / tank -> timbangan air)
 * - Pin 40 : Relay 12 (Tuang Air Timbang Valve -> ke mixer twin shaft)
 * - Pin 42 : Relay 23 (Dump semen -> dari timbangan semen ke mixer twin shaft)
 * - Pin 44 : Relay 17 (Katup Silo Semen 1)
 * - Pin 31 : Relay 18 (Katup Silo Semen 2)
 * - Pin 33 : Relay 19 (Katup Silo Semen 3)
 * - Pin 35 : Relay 20 (Katup Silo Semen 4)
 * - Pin 37 : Relay 21 (Katup Silo Semen 5)
 * - Pin 39 : Relay 22 (Katup Silo Semen 6)
 * - Pin 46 : Relay 11 (Vibrator Hopper)
 * - Pin 48 : Relay 14 (Pintu Mixer Buka)
 * - Pin 50 : Relay 15 (Pintu Mixer Tutup)
 * - Pin 52 : Relay 16 (Klakson Sirene)
 * - Pin 41 : Relay 1  (Mixer Shaft Motor)
 * - Pin 43 : Relay 2  (Konveyor Atas / Main Feeder)
 * - Pin 45 : Relay 3  (Konveyor Bawah / Bottom Conveyor)
 * - Pin 47 : Relay 4  (Kompressor Angin)
 * - Pin 49 : Relay 24 (Pintu Waiting Hopper Gate)
 * - Pin 51 : Relay 27 (Spare 5 / Gate Semen 2)
 * - Pin 53 : Relay Alarm Pre-Start Bot Telegram (Pola 2 dtk ON / 2 dtk OFF via perintah TG_ALARM:ON/OFF)
 *
 * E. INPUT KONFIRMASI TRUK SIAP & TOMBOL PAUSE FISIK (BOT TELEGRAM & KESELAMATAN)
 * - Pin A4 (D58) : Sensor Keberadaan Truk (INPUT_PULLUP, aktif LOW)
 * - Pin A5 (D59) : Tombol Fisik Konfirmasi Truk Siap (INPUT_PULLUP, tekan ke GND = LOW, dilengkapi latch cepat)
 * - Pin A6 (D60) : Tombol Fisik PAUSE / RESUME (INPUT_PULLUP, tekan ke GND = LOW; tekan 1x = Pause & tutup pintu mixer 5 dtk, tekan lagi = Resume; bisa diparalel di panel operator & area sopir)
 * - Pin A7 (D61) : Output Relay Lampu Indikator PAUSE / NORMAL (Low-Level Trigger / Aktif LOW: ON=LOW, OFF=HIGH; Normal = Nyala Terus / SOLID ON; Selama Pause = Berkedip-kedip 400ms)
 */

// Konfigurasi Jenis Modul Relai (true = Low-Level Trigger / Active LOW: ON=LOW / OFF=HIGH)
const bool ACTIVE_LOW_RELAYS = true; 

// Output Relays Pin Mapping
const int NUM_RELAYS = 27;
const int MIXER_RELAY_INDEX = 21; // Pin 41 = Mixer Shaft Motor
const int relayPins[NUM_RELAYS] = {
  22, 24, 26, 28, 30, 32, 34, 36, 38, 40, 42, 44, 31, 33, 35, 37, 39, 46, 48, 50, 52, 41, 43, 45, 47, 49, 51
};

// Input Emergency Stop Pin
const int ESTOP_PIN = 2;

// Input Manual Panel Buttons Setup
const int NUM_BUTTONS = 20;
const int buttonPins[NUM_BUTTONS] = {
  3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, A2, A3
};

// Keys corresponding to buttons for telemetry mapping
const char* buttonKeys[NUM_BUTTONS] = {
  "pasir1", "pasir2", "batu1", "batu2", "semen", "air", 
  "dump_pasir", "dump_batu", "dump_semen", "dump_air",
  "conveyor_bawah", "conveyor_atas", "mixer", "vibrator", "compressor", "klakson",
  "waiting_hopper", "admix", "mixer_buka", "mixer_tutup"
};

// Status penyimpanan relai
bool currentStates[NUM_RELAYS] = {false};

// LED Indikator Onboard
const int LED_INDICATOR = 13;

// --- RFID READER ZKTECO KR500E (WIEGAND 26/34-BIT VIA PIN CHANGE INTERRUPT PORTK) ---
const int RFID_D0_PIN = A8;      // PK0 (PCINT16) -> Kabel Hijau KR500E
const int RFID_D1_PIN = A9;      // PK1 (PCINT17) -> Kabel Putih KR500E
const int RFID_LED_PIN = A10;    // External LED Hijau KR500E (Aktif LOW)
const int RFID_BUZZER_PIN = A11; // External Buzzer KR500E (Aktif LOW)

volatile uint64_t wgRawBits = 0;
volatile uint8_t wgBitCount = 0;
volatile unsigned long wgLastPulseMs = 0;
volatile uint8_t wgPrevPortK = 0xFF;

unsigned long rfidLastCardCode = 0;
unsigned long rfidLastSentMs = 0;
const unsigned long RFID_DEBOUNCE_MS = 1800; // Cegah dobel baca dalam 1.8 detik

// Feedback non-blocking LED & Buzzer KR500E saat menerima perintah RFID_ACK:OK / RFID_ACK:ERR
const unsigned long RFID_LED_OK_DURATION_MS = 10000UL; // LED Hijau menyala 10 detik saat kartu sukses terbaca
bool rfidLedActive = false;
unsigned long rfidLedOnAtMs = 0;
uint8_t rfidBeepPulsesLeft = 0;
bool rfidBeepStateOn = false;
unsigned long rfidBeepNextToggleMs = 0;
unsigned int rfidBeepStepMs = 90;

// --- RELAY ALARM PRE-START BOT TELEGRAM (PIN 53: BLINK 2s/2s ATAU SOLID ON) ---
const int TELEGRAM_ALARM_PIN = 53;
const unsigned long TG_ALARM_INTERVAL_MS = 2000UL;
bool tgAlarmEnabled = false;
bool tgAlarmBlinkMode = true;
bool tgAlarmPinOn = false;
unsigned long tgAlarmLastToggleMs = 0;

// --- LATCH CEPAT TOMBOL FISIK KONFIRMASI TRUK SIAP (PIN A5) ---
bool driverBtnLatched = false;
unsigned long driverBtnLastLatchMs = 0;
const unsigned long DRIVER_BTN_DEBOUNCE_MS = 120UL;

// --- TOMBOL FISIK PAUSE / RESUME (PIN A6 / D60 -> GND, TEKAN 1x = PAUSE, TEKAN LAGI = RESUME) ---
const int PAUSE_BTN_PIN = A6;
bool pauseBtnLastRaw = HIGH;
bool pauseBtnStable = HIGH;
unsigned long pauseBtnLastDebounceMs = 0;
unsigned long pauseBtnLastTriggerMs = 0;
const unsigned long PAUSE_BTN_DEBOUNCE_MS = 50UL;
const unsigned long PAUSE_BTN_LOCKOUT_MS = 450UL;

// --- OUTPUT RELAY LAMPU INDIKATOR PAUSE / NORMAL (PIN A7 / D61) ---
// Normal = Nyala Terus (SOLID ON), Selama Pause = Berkedip-kedip (400ms ON / 400ms OFF)
// Menggunakan Modul Relay Low-Level Trigger (Aktif LOW: ON=LOW, OFF=HIGH, mengikuti ACTIVE_LOW_RELAYS)
const int PAUSE_LED_PIN = A7;
const bool PAUSE_LED_ACTIVE_LOW = ACTIVE_LOW_RELAYS;
const unsigned long PAUSE_LED_BLINK_INTERVAL_MS = 400UL;
bool pauseLedBlinkMode = false;
bool pauseLedCurrentOn = true;
unsigned long pauseLedLastToggleMs = 0;

// Safety Watchdog (Otomatis MATI jika koneksi terputus total selama 8 detik)
unsigned long lastHeartbeatTime = 0;
const unsigned long TIMEOUT_THRESHOLD_MS = 8000; // 8 Detik (selaras dengan heartbeat 800ms HMI)

// Non-blocking Telemetry Interval
unsigned long lastTelemetryTime = 0;
const unsigned long TELEMETRY_INTERVAL_MS = 200; // Transmisi data 5 kali per detik (5 Hz)

// Interrupt Service Routine untuk Pin Change PORTK (A8 = bit 0 / D0, A9 = bit 1 / D1)
ISR(PCINT2_vect) {
  uint8_t curPortK = PINK;
  uint8_t falling = wgPrevPortK & (~curPortK);
  wgPrevPortK = curPortK;

  if (falling & (1 << 0)) {
    // D0 falling edge -> bit 0
    if (wgBitCount < 64) {
      wgRawBits = (wgRawBits << 1);
      wgBitCount++;
    }
    wgLastPulseMs = millis();
  } else if (falling & (1 << 1)) {
    // D1 falling edge -> bit 1
    if (wgBitCount < 64) {
      wgRawBits = (wgRawBits << 1) | 1ULL;
      wgBitCount++;
    }
    wgLastPulseMs = millis();
  }
}

void triggerRfidFeedback(bool isOk) {
  unsigned long now = millis();
  if (isOk) {
    // Nyalakan LED Hijau selama 10 detik penuh (non-blocking) + 2x beep konfirmasi singkat
    digitalWrite(RFID_LED_PIN, LOW);
    rfidLedActive = true;
    rfidLedOnAtMs = now;
    rfidBeepStepMs = 90;
    rfidBeepPulsesLeft = 2;
  } else {
    // Kartu belum terdaftar: matikan LED hijau + 3x beep cepat
    digitalWrite(RFID_LED_PIN, HIGH);
    rfidLedActive = false;
    rfidBeepStepMs = 70;
    rfidBeepPulsesLeft = 3;
  }
  digitalWrite(RFID_BUZZER_PIN, LOW);
  rfidBeepStateOn = true;
  rfidBeepNextToggleMs = now + rfidBeepStepMs;
}

void stepRfidFeedback() {
  unsigned long now = millis();
  if (rfidLedActive && (now - rfidLedOnAtMs >= RFID_LED_OK_DURATION_MS)) {
    digitalWrite(RFID_LED_PIN, HIGH);
    rfidLedActive = false;
  }
  if (rfidBeepPulsesLeft > 0 && (long)(now - rfidBeepNextToggleMs) >= 0) {
    if (rfidBeepStateOn) {
      digitalWrite(RFID_BUZZER_PIN, HIGH);
      rfidBeepStateOn = false;
      rfidBeepPulsesLeft--;
      if (rfidBeepPulsesLeft > 0) {
        rfidBeepNextToggleMs = now + rfidBeepStepMs;
      }
    } else {
      digitalWrite(RFID_BUZZER_PIN, LOW);
      rfidBeepStateOn = true;
      rfidBeepNextToggleMs = now + rfidBeepStepMs;
    }
  }
}

void checkAndProcessWiegandRfid() {
  uint8_t bits = 0;
  uint64_t raw = 0;
  unsigned long lastPulse = 0;

  noInterrupts();
  bits = wgBitCount;
  lastPulse = wgLastPulseMs;
  if (bits > 0 && (millis() - lastPulse) > 25) {
    raw = wgRawBits;
    wgBitCount = 0;
    wgRawBits = 0;
  } else {
    bits = 0;
  }
  interrupts();

  if (bits == 0) return;

  unsigned long cardCode = 0;
  unsigned int facilityCode = 0;
  unsigned int cardNumber = 0;
  bool validFrame = false;

  if (bits == 26) {
    // Standar Wiegand 26-bit (ZKTeco KR500E 125 kHz): [1 parity genap][8-bit FC][16-bit Card][1 parity ganjil]
    unsigned long data24 = (unsigned long)((raw >> 1) & 0xFFFFFFUL);
    facilityCode = (unsigned int)((data24 >> 16) & 0xFF);
    cardNumber = (unsigned int)(data24 & 0xFFFF);
    cardCode = data24;
    validFrame = (cardCode > 0);
  } else if (bits == 34) {
    // Standar Wiegand 34-bit (opsional jika memakai KR500M 13.56 MHz)
    unsigned long data32 = (unsigned long)((raw >> 1) & 0xFFFFFFFFUL);
    facilityCode = (unsigned int)((data32 >> 16) & 0xFFFF);
    cardNumber = (unsigned int)(data32 & 0xFFFF);
    cardCode = data32;
    validFrame = (cardCode > 0);
  }

  if (!validFrame) return;

  unsigned long now = millis();
  if (cardCode == rfidLastCardCode && (now - rfidLastSentMs) < RFID_DEBOUNCE_MS) {
    return;
  }
  rfidLastCardCode = cardCode;
  rfidLastSentMs = now;

  // Format 10 digit nol-di-depan (standar nomor cetak kartu 125 kHz EM4100/TK4100)
  char rfidBuf[16];
  snprintf(rfidBuf, sizeof(rfidBuf), "%010lu", cardCode);

  Serial.print("{\"rfid\":\"");
  Serial.print(rfidBuf);
  Serial.print("\",\"rfid_bits\":");
  Serial.print(bits);
  Serial.print(",\"rfid_fc\":");
  Serial.print(facilityCode);
  Serial.print(",\"rfid_num\":");
  Serial.print(cardNumber);
  Serial.println("}");
}

void setTelegramAlarmEnabled(bool enable, bool blinkMode = true) {
  tgAlarmEnabled = enable;
  tgAlarmBlinkMode = blinkMode;
  if (enable) {
    tgAlarmPinOn = true;
    tgAlarmLastToggleMs = millis();
    digitalWrite(TELEGRAM_ALARM_PIN, ACTIVE_LOW_RELAYS ? LOW : HIGH);
  } else {
    tgAlarmPinOn = false;
    digitalWrite(TELEGRAM_ALARM_PIN, ACTIVE_LOW_RELAYS ? HIGH : LOW);
  }
}

void stepTelegramAlarm() {
  if (!tgAlarmEnabled || !tgAlarmBlinkMode) return;
  unsigned long now = millis();
  if (now - tgAlarmLastToggleMs >= TG_ALARM_INTERVAL_MS) {
    tgAlarmLastToggleMs = now;
    tgAlarmPinOn = !tgAlarmPinOn;
    if (ACTIVE_LOW_RELAYS) {
      digitalWrite(TELEGRAM_ALARM_PIN, tgAlarmPinOn ? LOW : HIGH);
    } else {
      digitalWrite(TELEGRAM_ALARM_PIN, tgAlarmPinOn ? HIGH : LOW);
    }
  }
}

void pollDriverConfirmButton() {
  if (digitalRead(A5) == LOW) {
    unsigned long now = millis();
    if (!driverBtnLatched && (now - driverBtnLastLatchMs >= DRIVER_BTN_DEBOUNCE_MS)) {
      driverBtnLatched = true;
      driverBtnLastLatchMs = now;
    }
  }
}

void pollPauseResumeButton() {
  bool raw = digitalRead(PAUSE_BTN_PIN);
  unsigned long now = millis();
  if (raw != pauseBtnLastRaw) {
    pauseBtnLastDebounceMs = now;
    pauseBtnLastRaw = raw;
  }
  if ((now - pauseBtnLastDebounceMs) >= PAUSE_BTN_DEBOUNCE_MS) {
    if (raw != pauseBtnStable) {
      pauseBtnStable = raw;
      // Trigger hanya pada tepi tekan (HIGH -> LOW) agar tahan lama tidak berkedip Pause/Resume
      if (pauseBtnStable == LOW && (now - pauseBtnLastTriggerMs) >= PAUSE_BTN_LOCKOUT_MS) {
        pauseBtnLastTriggerMs = now;
        // Kirim sinyal instan (0ms tunggu telemetri) agar pintu mixer langsung menutup saat truk belum pas
        Serial.println("{\"pause_edge\":1}");
      }
    }
  }
}

void writePauseLed(bool on) {
  pauseLedCurrentOn = on;
  if (PAUSE_LED_ACTIVE_LOW) {
    digitalWrite(PAUSE_LED_PIN, on ? LOW : HIGH);
  } else {
    digitalWrite(PAUSE_LED_PIN, on ? HIGH : LOW);
  }
}

void setPauseLedBlink(bool shouldBlink) {
  pauseLedBlinkMode = shouldBlink;
  pauseLedLastToggleMs = millis();
  // Saat masuk mode blink mulai dari ON; saat normal nyala terus (SOLID ON)
  writePauseLed(true);
}

void stepPauseLed() {
  if (!pauseLedBlinkMode) return;
  unsigned long now = millis();
  if (now - pauseLedLastToggleMs >= PAUSE_LED_BLINK_INTERVAL_MS) {
    pauseLedLastToggleMs = now;
    writePauseLed(!pauseLedCurrentOn);
  }
}

void setup() {
  // Inisialisasi komunikasi Serial dengan Baud Rate tinggi
  Serial.begin(115200);
  
  // Konfigurasi seluruh Pin Relai sebagai OUTPUT (set HIGH lebih dulu sebelum OUTPUT agar modul Low-Level Trigger tidak berkedip saat boot)
  for (int i = 0; i < NUM_RELAYS; i++) {
    digitalWrite(relayPins[i], ACTIVE_LOW_RELAYS ? HIGH : LOW);
    pinMode(relayPins[i], OUTPUT);
  }
  
  // Konfigurasi Pin Emergency Stop dengan Resistor Pull-Up Internal
  pinMode(ESTOP_PIN, INPUT_PULLUP);

  // Konfigurasi Pin Sensor Keberadaan Truk (A4), Tombol Driver (A5) & Tombol Fisik Pause/Resume (A6) sebagai INPUT_PULLUP
  pinMode(A4, INPUT_PULLUP);
  pinMode(A5, INPUT_PULLUP);
  pinMode(PAUSE_BTN_PIN, INPUT_PULLUP);

  // Konfigurasi Pin Relay Lampu Indikator Pause/Normal (A7): kondisi normal nyala terus (SOLID ON)
  writePauseLed(true);
  pinMode(PAUSE_LED_PIN, OUTPUT);
  setPauseLedBlink(false);

  // Konfigurasi Pin RFID Reader ZKTeco KR500E (Wiegand D0=A8, D1=A9, LED=A10, Buzzer=A11)
  pinMode(RFID_D0_PIN, INPUT_PULLUP);
  pinMode(RFID_D1_PIN, INPUT_PULLUP);
  digitalWrite(RFID_LED_PIN, HIGH);
  pinMode(RFID_LED_PIN, OUTPUT);
  digitalWrite(RFID_BUZZER_PIN, HIGH);
  pinMode(RFID_BUZZER_PIN, OUTPUT);

  // Aktifkan Hardware Pin Change Interrupt PORTK (PCINT16=A8 & PCINT17=A9)
  wgPrevPortK = PINK;
  PCICR |= (1 << PCIE2);
  PCMSK2 |= (1 << PCINT16) | (1 << PCINT17);
  
  // Konfigurasi Panel Tombol Fisik berkabel dengan Resistor Pull-Up Internal
  for (int i = 0; i < NUM_BUTTONS; i++) {
    pinMode(buttonPins[i], INPUT_PULLUP);
  }
  
  // Konfigurasi Pin Alarm Pre-Start Bot Telegram (Pin 53) dalam kondisi OFF saat boot
  digitalWrite(TELEGRAM_ALARM_PIN, ACTIVE_LOW_RELAYS ? HIGH : LOW);
  pinMode(TELEGRAM_ALARM_PIN, OUTPUT);

  pinMode(LED_INDICATOR, OUTPUT);
  digitalWrite(LED_INDICATOR, LOW);
  
  lastHeartbeatTime = millis();
  
  // Kirim sinyal boot ke konsol HMI
  Serial.println("ARDUINO MEGA 2560 BATCHING PLANT CONTROLLER READY: OK");
  Serial.print("PIN CONFIGURATION: 22 TO 53. TOTAL RELAY: ");
  Serial.println(NUM_RELAYS);
  Serial.println("RFID WIEGAND KR500E READY ON PIN A8 (D0) & A9 (D1)");
  Serial.println("TELEGRAM PRE-START ALARM READY ON PIN 53 (2s ON / 2s OFF), TRUCK BTN ON A5, PAUSE BTN ON A6 & PAUSE LED ON A7");
}

// Buffer penerimaan serial non-blocking agar respon relay 0ms tanpa delay readStringUntil
char serialRxBuffer[128];
int serialRxPos = 0;

void processSerialCommand(String inputLine) {
  inputLine.trim();
  if (inputLine.length() == 0) return;

  if (inputLine.indexOf("PING_HB") >= 0 || inputLine.startsWith("PING")) {
    lastHeartbeatTime = millis(); // Segarkan watchdog timer dari heartbeat HMI
    Serial.println("PONG_HB");
    return;
  }

  if (inputLine.indexOf("RFID_ACK:OK") >= 0) {
    lastHeartbeatTime = millis();
    triggerRfidFeedback(true);
    return;
  }

  if (inputLine.indexOf("RFID_ACK:ERR") >= 0) {
    lastHeartbeatTime = millis();
    triggerRfidFeedback(false);
    return;
  }

  if (inputLine.indexOf("TG_ALARM:ON") >= 0) {
    lastHeartbeatTime = millis();
    setTelegramAlarmEnabled(true, true);
    Serial.println("ACK_TG_ALARM:ON");
    return;
  }

  if (inputLine.indexOf("TG_ALARM:SOLID") >= 0) {
    lastHeartbeatTime = millis();
    setTelegramAlarmEnabled(true, false);
    Serial.println("ACK_TG_ALARM:SOLID");
    return;
  }

  if (inputLine.indexOf("TG_ALARM:OFF") >= 0) {
    lastHeartbeatTime = millis();
    setTelegramAlarmEnabled(false, true);
    Serial.println("ACK_TG_ALARM:OFF");
    return;
  }

  if (inputLine.indexOf("PAUSE_LED:BLINK") >= 0) {
    lastHeartbeatTime = millis();
    setPauseLedBlink(true);
    Serial.println("ACK_PAUSE_LED:BLINK");
    return;
  }

  if (inputLine.indexOf("PAUSE_LED:SOLID") >= 0) {
    lastHeartbeatTime = millis();
    setPauseLedBlink(false);
    Serial.println("ACK_PAUSE_LED:SOLID");
    return;
  }

  // Protokol Frame: "RELAY:1,0,0,1,0..." (tahan terhadap karakter noise EMI di awal baris)
  int relayPos = inputLine.indexOf("RELAY:");
  if (relayPos >= 0) {
    String payload = inputLine.substring(relayPos + 6);
    payload.trim();
    if (parseAndApplyRelays(payload)) {
      lastHeartbeatTime = millis(); // Segarkan watchdog timer hanya jika frame valid
      digitalWrite(LED_INDICATOR, HIGH);
      Serial.print("ACK_OK:STATES=");
      Serial.println(payload);
      digitalWrite(LED_INDICATOR, LOW);
    }
  }
}

void loop() {
  // --- KESELAMATAN LEVEL PERTAMA: PANTAU TOMBOL EMERGENCY DARURAT ---
  // Karena menggunakan INPUT_PULLUP, saat ditekan maka saklar akan mengalirkan Ground, membaca LOW.
  if (digitalRead(ESTOP_PIN) == LOW) {
    emergencySafetyShutdown();
    // Kirim telemetry estop aktif instan tanpa jeda
    Serial.println("{\"estop\":1,\"pressure\":0.0,\"ampere\":0.0}");
    delay(100);
    return;
  }

  // --- PROSES PEMBACAAN KARTU RFID WIEGAND KR500E & FEEDBACK LED/BUZZER ---
  checkAndProcessWiegandRfid();
  stepRfidFeedback();
  stepTelegramAlarm();
  stepPauseLed();
  pollDriverConfirmButton();
  pollPauseResumeButton();

  // --- KOMUNIKASI SERIAL USB (NON-BLOCKING): TERIMA PERINTAH DARI HMI ---
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\n' || c == '\r') {
      if (serialRxPos > 0) {
        serialRxBuffer[serialRxPos] = '\0';
        processSerialCommand(String(serialRxBuffer));
        serialRxPos = 0;
      }
    } else if (serialRxPos < (int)sizeof(serialRxBuffer) - 1) {
      serialRxBuffer[serialRxPos++] = c;
    } else {
      // Cegah overflow jika frame rusak
      serialRxPos = 0;
    }
  }
  
  // --- TRANSMISI SENSOR & PANEL TELEMETRI (NON-BLOCKING) ---
  unsigned long currentMillis = millis();
  if (currentMillis - lastTelemetryTime >= TELEMETRY_INTERVAL_MS) {
    lastTelemetryTime = currentMillis;
    transmitTelemetry();
  }
  
  // --- HARDWARE SAFETY WATCHDOG DISCONNECT CHECKS ---
  if (millis() - lastHeartbeatTime > TIMEOUT_THRESHOLD_MS) {
    bool hasActiveOutputs = tgAlarmEnabled;
    for (int i = 0; i < NUM_RELAYS; i++) {
      if (currentStates[i]) {
        hasActiveOutputs = true;
        break;
      }
    }
    
    if (hasActiveOutputs) {
      emergencySafetyShutdown();
    }
  }
}

/**
 * Membaca sensor analog, tombol manual fisik panel, menyusun JSON, dan mentransmisikannya ke HMI
 */
void transmitTelemetry() {
  // 1. Membaca Ampere Mixer AC CT sensor (Analog A0)
  int rawAmpValue = analogRead(A0);
  float voltageAmp = (rawAmpValue * 5.0) / 1023.0;
  // Kalibrasi standar CT: Misalkan 0V = 0 Ampere, maks 5V = 150 Ampere
  float ampereMixer = voltageAmp * 30.0;
  // Jika mesin mixer mati (pin relay Mixer mati), amankan ampere ke nol (opsional)
  if (!currentStates[MIXER_RELAY_INDEX]) {
    ampereMixer = 0.0;
  }
  
  // 2. Membaca Sensor Tekanan Kompresor Pressure Transducer (Analog A1)
  int rawPressValue = analogRead(A1);
  float voltagePress = (rawPressValue * 5.0) / 1023.0;
  // Standar transducer industri: Output 0.5V pada 0 PSI (0 Bar) dan 4.5V pada 150 PSI (10 Bar)
  float pressureCompressor = 0.0;
  if (voltagePress >= 0.5) {
    pressureCompressor = (voltagePress - 0.5) * (150.0 / 4.0);
  }
  if (pressureCompressor < 0.0) pressureCompressor = 0.0;

  // 3. Membaca Sensor Keberadaan Truk (Pin A4) & Tombol Konfirmasi Truk/Driver (Pin A5 + latch cepat)
  bool isTruckOnLoading = (digitalRead(A4) == LOW);
  bool isDriverEdge = driverBtnLatched;
  bool isDriverReleasePressed = (digitalRead(A5) == LOW) || driverBtnLatched;
  driverBtnLatched = false;
  
  // 4. Membaca tombol-tombol fisik panel operator (Pin 3 - 21, A2, A3)
  // Bentuk JSON manual yang sangat ringan tanpa modul eksternal ArduinoJson agar hemat memori SRAM Mega
  Serial.print("{\"estop\":0,");
  Serial.print("\"pressure\":");
  Serial.print(pressureCompressor, 1);
  Serial.print(",\"ampere\":");
  Serial.print(ampereMixer, 1);
  Serial.print(",\"truck\":");
  Serial.print(isTruckOnLoading ? "1" : "0");
  Serial.print(",\"driver\":");
  Serial.print(isDriverReleasePressed ? "1" : "0");
  Serial.print(",\"driver_edge\":");
  Serial.print(isDriverEdge ? "1" : "0");
  Serial.print(",\"pause_btn\":");
  Serial.print(pauseBtnStable == LOW ? "1" : "0");
  Serial.print(",\"btn\":{");
  
  for (int i = 0; i < NUM_BUTTONS; i++) {
    // Dengan INPUT_PULLUP, ditekan terbaca LOW, dilepas terbaca HIGH
    bool isButtonPressed = (digitalRead(buttonPins[i]) == LOW);
    
    Serial.print("\"");
    Serial.print(buttonKeys[i]);
    Serial.print("\":");
    Serial.print(isButtonPressed ? "1" : "0");
    
    if (i < NUM_BUTTONS - 1) {
      Serial.print(",");
    }
  }
  Serial.println("}}");
}

/**
 * Memisahkan baris comma-delimited string dari HMI dan menerapkan output ke pin relay fisik.
 * Validasi ketat: wajib tepat 27 nilai '0'/'1' agar frame rusak akibat noise EMI tidak mematikan relay secara acak.
 */
bool parseAndApplyRelays(String data) {
  bool parsedStates[NUM_RELAYS];
  int relayIndex = 0;
  int strIndex = 0;
  
  while (relayIndex < NUM_RELAYS && strIndex < (int)data.length()) {
    int commaIndex = data.indexOf(',', strIndex);
    String bitValStr;
    
    if (commaIndex == -1) {
      bitValStr = data.substring(strIndex);
      strIndex = data.length();
    } else {
      bitValStr = data.substring(strIndex, commaIndex);
      strIndex = commaIndex + 1;
    }
    
    bitValStr.trim();
    if (bitValStr != "0" && bitValStr != "1") {
      return false; // Frame korup akibat noise EMI — abaikan agar relay tetap pada kondisi terakhir yang aman
    }
    parsedStates[relayIndex] = (bitValStr == "1");
    relayIndex++;
  }

  if (relayIndex != NUM_RELAYS) {
    return false; // Frame terpotong — jangan terapkan sebagian
  }

  for (int i = 0; i < NUM_RELAYS; i++) {
    currentStates[i] = parsedStates[i];
    if (ACTIVE_LOW_RELAYS) {
      digitalWrite(relayPins[i], parsedStates[i] ? LOW : HIGH);
    } else {
      digitalWrite(relayPins[i], parsedStates[i] ? HIGH : LOW);
    }
  }
  return true;
}

/**
 * Mematikan semua relai secara instan jika darurat ditekan atau koneksi serial terputus
 */
void emergencySafetyShutdown() {
  for (int i = 0; i < NUM_RELAYS; i++) {
    currentStates[i] = false;
    digitalWrite(relayPins[i], ACTIVE_LOW_RELAYS ? HIGH : LOW);
  }
  setTelegramAlarmEnabled(false);
  setPauseLedBlink(false);
  
  // Led berkedip ekstrim cepat tanda shutdown aktif
  digitalWrite(LED_INDICATOR, HIGH);
  delay(50);
  digitalWrite(LED_INDICATOR, LOW);
  delay(50);
  digitalWrite(LED_INDICATOR, HIGH);
  delay(50);
  digitalWrite(LED_INDICATOR, LOW);
  
  Serial.println("[WARNING] KONEKSI PUTUS ATAU EMERGENCY DARURAT AKTIF! SELURUH OUTPUT UNIT DIMATIKAN.");
  lastHeartbeatTime = millis();
}
