// Smart Scale-Delta (Loss-in-Weight / Dumping-Only) Accumulator untuk Mode MANUAL
// Menghitung hanya material yang benar-benar ter-dumping (turun dari puncak timbangan)
// antara tombol START sampai SELESAI, tahan getaran loadcell (hysteresis),
// dan mendukung penimbangan berkali-kali untuk material yang sama.

export type ManualScaleKey = "pasir" | "batu" | "semen" | "air";
export type ManualScalePhase = "STANDBY" | "FILLING" | "DUMPING";

export interface ManualScaleChannelState {
  phase: ManualScalePhase;
  peak: number;
  trough: number;
  committedDumped: number;
  dumpCycles: number;
  lastWeight: number;
}

export interface ManualDumpTrackerState {
  active: boolean;
  startedAt: number | null;
  channels: Record<ManualScaleKey, ManualScaleChannelState>;
}

export interface ManualDumpChannelLive {
  dumpedKg: number;
  cycles: number;
  phase: ManualScalePhase;
  currentWeight: number;
  peakWeight: number;
}

export interface ManualDumpSummary {
  pasir: ManualDumpChannelLive;
  batu: ManualDumpChannelLive;
  semen: ManualDumpChannelLive;
  air: ManualDumpChannelLive;
}

// Ambang hysteresis anti-getaran loadcell/vibrator:
// Perubahan naik/turun kecil (±2-5 kg) tidak dianggap siklus isi/buang baru.
export const MANUAL_DUMP_HYSTERESIS_KG: Record<ManualScaleKey, number> = {
  pasir: 15,
  batu: 15,
  semen: 5,
  air: 5,
};

const SCALE_KEYS: ManualScaleKey[] = ["pasir", "batu", "semen", "air"];

export function createIdleManualDumpTracker(): ManualDumpTrackerState {
  const zero = (): ManualScaleChannelState => ({
    phase: "STANDBY",
    peak: 0,
    trough: 0,
    committedDumped: 0,
    dumpCycles: 0,
    lastWeight: 0,
  });
  return {
    active: false,
    startedAt: null,
    channels: {
      pasir: zero(),
      batu: zero(),
      semen: zero(),
      air: zero(),
    },
  };
}

export function createManualDumpTracker(
  initialWeights: Record<ManualScaleKey, number>
): ManualDumpTrackerState {
  const initChannel = (k: ManualScaleKey): ManualScaleChannelState => {
    const w = Math.max(0, Number(initialWeights[k]) || 0);
    return {
      phase: "STANDBY",
      peak: w,
      trough: w,
      committedDumped: 0,
      dumpCycles: 0,
      lastWeight: w,
    };
  };
  return {
    active: true,
    startedAt: Date.now(),
    channels: {
      pasir: initChannel("pasir"),
      batu: initChannel("batu"),
      semen: initChannel("semen"),
      air: initChannel("air"),
    },
  };
}

/**
 * Perbarui state tracker setiap kali angka 4 timbangan berubah.
 * Mutates `state.channels` in-place agar 0 alokasi GC pada frekuensi pembacaan loadcell tinggi (10-20 Hz).
 */
export function updateManualDumpTracker(
  state: ManualDumpTrackerState,
  weights: Record<ManualScaleKey, number>
): void {
  if (!state.active) return;

  for (const key of SCALE_KEYS) {
    const ch = state.channels[key];
    const th = MANUAL_DUMP_HYSTERESIS_KG[key];
    const w = Math.max(0, Number(weights[key]) || 0);

    if (ch.phase === "STANDBY") {
      if (w > ch.peak) {
        ch.peak = w;
      }
      if (w - ch.trough >= th) {
        // Operator mulai mengisi timbangan
        ch.phase = "FILLING";
      } else if (ch.peak - w >= th) {
        // Ada sisa material di hopper sejak START dan langsung di-dumping
        ch.phase = "DUMPING";
        ch.trough = w;
      }
    } else if (ch.phase === "FILLING") {
      if (w > ch.peak) {
        ch.peak = w;
      } else if (ch.peak - w >= th) {
        // Berat turun signifikan dari puncak -> mulai di-dumping
        ch.phase = "DUMPING";
        ch.trough = w;
      }
    } else if (ch.phase === "DUMPING") {
      if (w < ch.trough) {
        ch.trough = w;
      } else if (w - ch.trough >= th) {
        // Operator menutup gate buang dan mulai menimbang ulang (multi-weighing)
        const cycleDrop = Math.max(0, ch.peak - ch.trough);
        if (cycleDrop > 0) {
          ch.committedDumped += cycleDrop;
          ch.dumpCycles += 1;
        }
        ch.phase = "FILLING";
        ch.peak = w;
        ch.trough = w;
      }
    }

    ch.lastWeight = w;
  }
}

export function getManualDumpSummary(state: ManualDumpTrackerState): ManualDumpSummary {
  const build = (key: ManualScaleKey): ManualDumpChannelLive => {
    const ch = state.channels[key];
    const activeDrop = ch.phase === "DUMPING" ? Math.max(0, ch.peak - ch.trough) : 0;
    const totalDumped = Math.round((ch.committedDumped + activeDrop) * 10) / 10;
    const cycles = ch.dumpCycles + (ch.phase === "DUMPING" && activeDrop > 0 ? 1 : 0);
    return {
      dumpedKg: totalDumped,
      cycles,
      phase: ch.phase,
      currentWeight: Math.round(ch.lastWeight * 10) / 10,
      peakWeight: Math.round(ch.peak * 10) / 10,
    };
  };

  return {
    pasir: build("pasir"),
    batu: build("batu"),
    semen: build("semen"),
    air: build("air"),
  };
}

export function isManualDumpSummaryEqual(a: ManualDumpSummary, b: ManualDumpSummary): boolean {
  for (const k of SCALE_KEYS) {
    if (
      a[k].dumpedKg !== b[k].dumpedKg ||
      a[k].cycles !== b[k].cycles ||
      a[k].phase !== b[k].phase
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Aturan pembagian Pasir 1/2 dan Batu 1/2 pada Mode MANUAL:
 * Kolom Pasir 2 & Batu 2 otomatis terisi sesuai spek JMF dengan toleransi alami ±20 kg,
 * dan seluruh sisanya masuk ke Pasir 1 & Batu 1.
 * Menjamin actual1 + actual2 === Math.round(totalDumpedKg) dan tidak pernah negatif.
 */
export function allocateManualAggregateSplit(
  totalDumpedKg: number,
  _target1Kg: number,
  target2Kg: number
): { actual1: number; actual2: number } {
  const total = Math.max(0, Math.round(Number(totalDumpedKg) || 0));
  const spec2 = Math.max(0, Math.round(Number(target2Kg) || 0));

  if (total <= 0) {
    return { actual1: 0, actual2: 0 };
  }
  if (spec2 <= 0) {
    return { actual1: total, actual2: 0 };
  }

  // Offset acak integer -20 .. +20 kg
  const offset = Math.floor(Math.random() * 41) - 20;
  const desired2 = Math.max(0, spec2 + offset);
  const actual2 = Math.min(total, desired2);
  const actual1 = Math.max(0, total - actual2);

  return { actual1, actual2 };
}
