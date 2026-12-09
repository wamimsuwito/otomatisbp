export interface RelayRow {
  name: string;
  relay: number;
  modbusCoil: string;
  arduinoPin: string;
  timer1: string;
  timer2: string;
  timer3: string;
  timer4: string;
  timer5: string;
  timer6: string;
}

const STORAGE_KEY = "hmi_relay_configuration";
const TIMER_UNIT_KEY = "hmi_relay_timer_unit";
const PIN_SCHEMA_VERSION_KEY = "hmi_relay_pin_schema_v2";

// Urutan 27 kanal pin fisik Arduino Mega 2560 yang dikenali firmware (index 0..26)
export const ARDUINO_PINS_ORDER: string[] = [
  "22", "24", "26", "28", "30", "32", "34", "36", "38", "40", "42", "44",
  "31", "33", "35", "37", "39", "46", "48", "50", "52", "41", "43", "45",
  "47", "49", "51"
];

export const DEFAULT_RELAY_DATA: RelayRow[] = [
  { name: "Pintu Pasir 1 Gate", relay: 5, modbusCoil: "0", arduinoPin: "22", timer1: "0", timer2: "", timer3: "", timer4: "", timer5: "", timer6: "" },
  { name: "Pintu Pasir 2 Gate", relay: 6, modbusCoil: "1", arduinoPin: "24", timer1: "0", timer2: "", timer3: "", timer4: "", timer5: "", timer6: "" },
  { name: "Pintu Batu 1 Gate", relay: 7, modbusCoil: "2", arduinoPin: "26", timer1: "0", timer2: "", timer3: "", timer4: "", timer5: "", timer6: "" },
  { name: "Pintu Batu 2 Gate", relay: 8, modbusCoil: "3", arduinoPin: "28", timer1: "0", timer2: "", timer3: "", timer4: "", timer5: "", timer6: "" },
  { name: "Dump Material Pasir gate 1", relay: 9, modbusCoil: "4", arduinoPin: "30", timer1: "3", timer2: "2", timer3: "", timer4: "", timer5: "", timer6: "" },
  { name: "Dump Material Pasir gate 2 (hanya pada system 1)", relay: 25, modbusCoil: "5", arduinoPin: "32", timer1: "3", timer2: "2", timer3: "", timer4: "", timer5: "", timer6: "" },
  { name: "Dump Material Batu gate 1", relay: 10, modbusCoil: "6", arduinoPin: "34", timer1: "3", timer2: "2", timer3: "", timer4: "", timer5: "", timer6: "" },
  { name: "Dump Material Batu gate 2 (hanya pada system 1)", relay: 26, modbusCoil: "7", arduinoPin: "36", timer1: "3", timer2: "2", timer3: "", timer4: "", timer5: "", timer6: "" },
  { name: "Katup timbang air (tank -> timbangan)", relay: 13, modbusCoil: "8", arduinoPin: "38", timer1: "0", timer2: "", timer3: "", timer4: "", timer5: "", timer6: "" },
  { name: "Tuang Air Timbang Valve", relay: 12, modbusCoil: "9", arduinoPin: "40", timer1: "0", timer2: "", timer3: "", timer4: "", timer5: "", timer6: "" },
  { name: "Dump semen 1", relay: 23, modbusCoil: "10", arduinoPin: "42", timer1: "0", timer2: "", timer3: "", timer4: "", timer5: "", timer6: "" },
  { name: "Katup Silo Semen 1", relay: 17, modbusCoil: "11", arduinoPin: "44", timer1: "0", timer2: "", timer3: "", timer4: "", timer5: "", timer6: "" },
  { name: "Katup Silo Semen 2", relay: 18, modbusCoil: "12", arduinoPin: "31", timer1: "0", timer2: "", timer3: "", timer4: "", timer5: "", timer6: "" },
  { name: "Katup Silo Semen 3", relay: 19, modbusCoil: "13", arduinoPin: "33", timer1: "0", timer2: "", timer3: "", timer4: "", timer5: "", timer6: "" },
  { name: "Katup Silo Semen 4", relay: 20, modbusCoil: "14", arduinoPin: "35", timer1: "0", timer2: "", timer3: "", timer4: "", timer5: "", timer6: "" },
  { name: "Katup Silo Semen 5", relay: 21, modbusCoil: "15", arduinoPin: "37", timer1: "0", timer2: "", timer3: "", timer4: "", timer5: "", timer6: "" },
  { name: "Katup Silo Semen 6", relay: 22, modbusCoil: "16", arduinoPin: "39", timer1: "0", timer2: "", timer3: "", timer4: "", timer5: "", timer6: "" },
  { name: "Vibrator Hopper", relay: 11, modbusCoil: "17", arduinoPin: "46", timer1: "0", timer2: "", timer3: "", timer4: "", timer5: "", timer6: "" },
  { name: "Pintu Mixer Buka 1 m³", relay: 14, modbusCoil: "18", arduinoPin: "48", timer1: "2", timer2: "5", timer3: "2", timer4: "5", timer5: "2", timer6: "5" },
  { name: "Pintu Mixer Buka 2 m³", relay: 28, modbusCoil: "18", arduinoPin: "48", timer1: "2", timer2: "5", timer3: "2", timer4: "5", timer5: "2", timer6: "5" },
  { name: "Pintu Mixer Buka 3.5 m³", relay: 29, modbusCoil: "18", arduinoPin: "48", timer1: "2", timer2: "5", timer3: "2", timer4: "5", timer5: "2", timer6: "5" },
  { name: "Pintu Mixer Tutup", relay: 15, modbusCoil: "19", arduinoPin: "50", timer1: "5", timer2: "", timer3: "", timer4: "", timer5: "", timer6: "" },
  { name: "Klakson Sirene", relay: 16, modbusCoil: "20", arduinoPin: "52", timer1: "0", timer2: "", timer3: "", timer4: "", timer5: "", timer6: "" },
  { name: "Mixer Shaft Motor", relay: 1, modbusCoil: "21", arduinoPin: "41", timer1: "0", timer2: "", timer3: "", timer4: "", timer5: "", timer6: "" },
  { name: "Konveyor Atas / Main Feeder", relay: 2, modbusCoil: "22", arduinoPin: "43", timer1: "1", timer2: "", timer3: "", timer4: "", timer5: "", timer6: "" },
  { name: "Konveyor Bawah / Bottom Conveyor", relay: 3, modbusCoil: "23", arduinoPin: "45", timer1: "1", timer2: "", timer3: "", timer4: "", timer5: "", timer6: "" },
  { name: "Kompressor Angin", relay: 4, modbusCoil: "24", arduinoPin: "47", timer1: "0", timer2: "", timer3: "", timer4: "", timer5: "", timer6: "" },
  { name: "Pintu Waiting Hopper Gate", relay: 24, modbusCoil: "25", arduinoPin: "49", timer1: "0", timer2: "", timer3: "", timer4: "", timer5: "", timer6: "" },
  { name: "Dump semen 2", relay: 27, modbusCoil: "26", arduinoPin: "51", timer1: "0", timer2: "", timer3: "", timer4: "", timer5: "", timer6: "" }
];

const convertLegacyMsValue = (raw: string | undefined): string => {
  if (!raw || raw.trim() === "") return "";
  const normalized = raw.trim().replace(/,/g, ".");
  const num = parseFloat(normalized);
  if (Number.isNaN(num)) return "";
  if (num >= 100) {
    const sec = Math.round((num / 1000) * 100) / 100;
    return sec.toString();
  }
  return normalized;
};

export const loadRelayConfig = (): RelayRow[] => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    const isAlreadySeconds = localStorage.getItem(TIMER_UNIT_KEY) === "seconds";
    const isPinSchemaV2 = localStorage.getItem(PIN_SCHEMA_VERSION_KEY) === "true";
    if (saved) {
      const parsed = JSON.parse(saved);
      const mapped = DEFAULT_RELAY_DATA.map((def) => {
        const matching = Array.isArray(parsed) ? parsed.find((p: any) => p.relay === def.relay) : null;
        if (matching) {
          let row: RelayRow = {
            ...def,
            ...matching,
            name: def.name,
            modbusCoil: isPinSchemaV2 && matching.modbusCoil !== undefined ? matching.modbusCoil : def.modbusCoil,
            arduinoPin: isPinSchemaV2 && matching.arduinoPin !== undefined ? matching.arduinoPin : def.arduinoPin
          };
          if (!isAlreadySeconds) {
            const isDumpRelay = [9, 10, 25, 26].includes(def.relay);
            const hasUnsetDumpDefaults =
              isDumpRelay &&
              (!matching.timer1 || matching.timer1 === "0") &&
              (!matching.timer2 || matching.timer2 === "" || matching.timer2 === "0");
            if (hasUnsetDumpDefaults) {
              row.timer1 = def.timer1;
              row.timer2 = def.timer2;
            } else {
              row.timer1 = convertLegacyMsValue(row.timer1);
              row.timer2 = convertLegacyMsValue(row.timer2);
            }
            row.timer3 = convertLegacyMsValue(row.timer3);
            row.timer4 = convertLegacyMsValue(row.timer4);
            row.timer5 = convertLegacyMsValue(row.timer5);
            row.timer6 = convertLegacyMsValue(row.timer6);
          }
          return row;
        }
        return def;
      });
      if (!isAlreadySeconds || !isPinSchemaV2) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(mapped));
        localStorage.setItem(TIMER_UNIT_KEY, "seconds");
        localStorage.setItem(PIN_SCHEMA_VERSION_KEY, "true");
      }
      return mapped;
    } else {
      if (!isAlreadySeconds) localStorage.setItem(TIMER_UNIT_KEY, "seconds");
      if (!isPinSchemaV2) localStorage.setItem(PIN_SCHEMA_VERSION_KEY, "true");
    }
  } catch (e) {
    console.error("Gagal memuat konfigurasi relay dari localStorage:", e);
  }
  return DEFAULT_RELAY_DATA;
};

export const saveRelayConfig = (data: RelayRow[]): boolean => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    localStorage.setItem(TIMER_UNIT_KEY, "seconds");
    localStorage.setItem(PIN_SCHEMA_VERSION_KEY, "true");
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("relay_config_updated"));
    }
    return true;
  } catch (e) {
    console.error("Gagal mengekalkan konfigurasi relay ke dalam localStorage:", e);
    return false;
  }
};
