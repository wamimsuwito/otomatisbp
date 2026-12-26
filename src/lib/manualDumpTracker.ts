// Smart Scale-Delta (Loss-in-Weight / Dumping-Only) Accumulator untuk Mode MANUAL
// Menghitung hanya material yang benar-benar ter-dumping (turun dari puncak timbangan)
// antara tombol START sampai SELESAI, tahan getaran loadcell (hysteresis),
// mendukung penimbangan berkali-kali untuk material yang sama,
// dan mendukung atribusi 4-sinyal (Pasir 1, Pasir 2, Batu 1, Batu 2) khusus SYSTEM 2 (1 hopper aggregate).

export type ManualScaleKey = "pasir" | "batu" | "semen" | "air";
export type ManualScalePhase = "STANDBY" | "FILLING" | "DUMPING";
export type ManualAggSignalKey = "pasir1" | "pasir2" | "batu1" | "batu2";

export interface ManualAggSignals {
  pasir1: boolean;
  pasir2: boolean;
  batu1: boolean;
  batu2: boolean;
}

export interface ManualAgg4Targets {
  pasir1: number;
  pasir2: number;
  batu1: number;
  batu2: number;
}

export interface ManualAgg4Buckets {
  pasir1: number;
  pasir2: number;
  batu1: number;
  batu2: number;
  unattributed: number;
}

export interface ManualAgg4TrackerState {
  enabled: boolean;
  used: boolean;
  phase: ManualScalePhase;
  peak: number;
  trough: number;
  dumpCycles: number;
  lastWeight: number;
  highWaterWeight: number;
  inHopper: ManualAgg4Buckets;
  dumpStartInHopper: ManualAgg4Buckets;
  dumpStartPeak: number;
  committed: ManualAgg4Buckets;
  activeSignals: ManualAggSignals;
  lastSignalKey: ManualAggSignalKey | null;
  lastSignalOffAt: number | null;
}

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
  agg4: ManualAgg4TrackerState;
}

export interface ManualDumpChannelLive {
  dumpedKg: number;
  cumulativeKg: number;
  cycles: number;
  phase: ManualScalePhase;
  currentWeight: number;
  peakWeight: number;
}

export interface ManualAgg4Summary {
  enabled: boolean;
  used: boolean;
  pasir1: number;
  pasir2: number;
  batu1: number;
  batu2: number;
  unattributed: number;
  inHopperPasir1: number;
  inHopperPasir2: number;
  inHopperBatu1: number;
  inHopperBatu2: number;
  activeSignals: ManualAggSignals;
  lastSignalKey: ManualAggSignalKey | null;
}

export interface ManualDumpSummary {
  pasir: ManualDumpChannelLive;
  batu: ManualDumpChannelLive;
  semen: ManualDumpChannelLive;
  air: ManualDumpChannelLive;
  agg4: ManualAgg4Summary;
}

export interface ManualDumpTrackerOptions {
  isSystem2?: boolean;
  signals?: ManualAggSignals;
  jmfTargets?: ManualAgg4Targets;
  nowMs?: number;
}

// Ambang hysteresis anti-getaran loadcell/vibrator:
// Perubahan naik/turun kecil (±2-5 kg) tidak dianggap siklus isi/buang baru.
export const MANUAL_DUMP_HYSTERESIS_KG: Record<ManualScaleKey, number> = {
  pasir: 15,
  batu: 15,
  semen: 5,
  air: 5,
};

// Jendela settle (ms) setelah tombol fisik dilepas agar material yang masih jatuh di udara
// (free-fall + waktu tutup silinder pneumatik + filter loadcell) tetap terhitung ke material yang baru dilepas.
export const MANUAL_AGG4_SETTLE_WINDOW_MS = 1800;
export const MANUAL_AGG4_DRIP_SETTLE_MS = 3500;
export const MANUAL_AGG4_DRIP_MAX_DELTA_KG = 25;

const SCALE_KEYS: ManualScaleKey[] = ["pasir", "batu", "semen", "air"];
const AGG4_KEYS: ManualAggSignalKey[] = ["pasir1", "pasir2", "batu1", "batu2"];

function emptyBuckets(): ManualAgg4Buckets {
  return { pasir1: 0, pasir2: 0, batu1: 0, batu2: 0, unattributed: 0 };
}

function cloneBuckets(b: ManualAgg4Buckets): ManualAgg4Buckets {
  return {
    pasir1: b.pasir1,
    pasir2: b.pasir2,
    batu1: b.batu1,
    batu2: b.batu2,
    unattributed: b.unattributed,
  };
}

function emptySignals(): ManualAggSignals {
  return { pasir1: false, pasir2: false, batu1: false, batu2: false };
}

function createIdleAgg4State(enabled = false): ManualAgg4TrackerState {
  return {
    enabled,
    used: false,
    phase: "STANDBY",
    peak: 0,
    trough: 0,
    dumpCycles: 0,
    lastWeight: 0,
    highWaterWeight: 0,
    inHopper: emptyBuckets(),
    dumpStartInHopper: emptyBuckets(),
    dumpStartPeak: 0,
    committed: emptyBuckets(),
    activeSignals: emptySignals(),
    lastSignalKey: null,
    lastSignalOffAt: null,
  };
}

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
    agg4: createIdleAgg4State(false),
  };
}

export function createManualDumpTracker(
  initialWeights: Record<ManualScaleKey, number>,
  options?: ManualDumpTrackerOptions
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

  const isSystem2 = !!options?.isSystem2;
  const initAggW = Math.max(
    0,
    (Number(initialWeights.pasir) || 0) + (Number(initialWeights.batu) || 0)
  );
  const agg4 = createIdleAgg4State(isSystem2);
  agg4.peak = initAggW;
  agg4.trough = initAggW;
  agg4.lastWeight = initAggW;
  agg4.highWaterWeight = initAggW;
  if (initAggW > 0) {
    agg4.inHopper.unattributed = initAggW;
  }

  if (isSystem2 && options?.signals) {
    const sig = options.signals;
    agg4.activeSignals = {
      pasir1: !!sig.pasir1,
      pasir2: !!sig.pasir2,
      batu1: !!sig.batu1,
      batu2: !!sig.batu2,
    };
    const activeKeys = AGG4_KEYS.filter((k) => agg4.activeSignals[k]);
    if (activeKeys.length > 0) {
      agg4.used = true;
      agg4.lastSignalKey = activeKeys[activeKeys.length - 1];
      agg4.lastSignalOffAt = null;
    }
  }

  return {
    active: true,
    startedAt: options?.nowMs ?? Date.now(),
    channels: {
      pasir: initChannel("pasir"),
      batu: initChannel("batu"),
      semen: initChannel("semen"),
      air: initChannel("air"),
    },
    agg4,
  };
}

function attributePositiveAggDelta(
  agg4: ManualAgg4TrackerState,
  delta: number,
  nowMs: number,
  jmfTargets?: ManualAgg4Targets
): void {
  if (delta <= 0) return;

  const activeKeys = AGG4_KEYS.filter((k) => agg4.activeSignals[k]);
  if (activeKeys.length === 1) {
    agg4.inHopper[activeKeys[0]] += delta;
    agg4.used = true;
    return;
  }

  if (activeKeys.length > 1) {
    // Lebih dari 1 tombol ditekan bersamaan -> bagi proporsional sesuai target JMF (atau rata jika target 0)
    const targetSum = activeKeys.reduce(
      (sum, k) => sum + Math.max(0, Number(jmfTargets?.[k]) || 0),
      0
    );
    for (const k of activeKeys) {
      const share =
        targetSum > 0
          ? Math.max(0, Number(jmfTargets?.[k]) || 0) / targetSum
          : 1 / activeKeys.length;
      agg4.inHopper[k] += delta * share;
    }
    agg4.used = true;
    return;
  }

  // Tidak ada tombol yang sedang ditekan sekarang -> cek jendela settle setelah tombol dilepas
  if (agg4.lastSignalKey && agg4.lastSignalOffAt !== null) {
    const elapsed = nowMs - agg4.lastSignalOffAt;
    if (
      elapsed >= 0 &&
      (elapsed <= MANUAL_AGG4_SETTLE_WINDOW_MS ||
        (elapsed <= MANUAL_AGG4_DRIP_SETTLE_MS && delta <= MANUAL_AGG4_DRIP_MAX_DELTA_KG))
    ) {
      agg4.inHopper[agg4.lastSignalKey] += delta;
      agg4.used = true;
      return;
    }
  }

  agg4.inHopper.unattributed += delta;
}

function updateAgg4SignalsState(
  agg4: ManualAgg4TrackerState,
  signals: ManualAggSignals | undefined,
  nowMs: number
): void {
  if (!signals) return;

  const prev = agg4.activeSignals;
  const next: ManualAggSignals = {
    pasir1: !!signals.pasir1,
    pasir2: !!signals.pasir2,
    batu1: !!signals.batu1,
    batu2: !!signals.batu2,
  };

  let newlyPressed: ManualAggSignalKey | null = null;
  let newlyReleased: ManualAggSignalKey | null = null;
  for (const k of AGG4_KEYS) {
    if (next[k] && !prev[k]) newlyPressed = k;
    if (!next[k] && prev[k]) newlyReleased = k;
  }

  agg4.activeSignals = next;

  const activeKeys = AGG4_KEYS.filter((k) => next[k]);
  if (activeKeys.length > 0) {
    agg4.used = true;
    agg4.lastSignalKey = newlyPressed ?? activeKeys[activeKeys.length - 1];
    agg4.lastSignalOffAt = null;
  } else if (newlyReleased !== null) {
    agg4.lastSignalKey = newlyReleased;
    agg4.lastSignalOffAt = nowMs;
  }
}

function updateAgg4SharedHopper(
  agg4: ManualAgg4TrackerState,
  totalAggWeight: number,
  options?: ManualDumpTrackerOptions
): void {
  if (!agg4.enabled) return;

  const nowMs = options?.nowMs ?? Date.now();
  updateAgg4SignalsState(agg4, options?.signals, nowMs);

  const th = MANUAL_DUMP_HYSTERESIS_KG.pasir;
  const w = Math.max(0, Number(totalAggWeight) || 0);

  if (agg4.phase === "STANDBY") {
    if (w > agg4.highWaterWeight) {
      const delta = w - agg4.highWaterWeight;
      attributePositiveAggDelta(agg4, delta, nowMs, options?.jmfTargets);
      agg4.highWaterWeight = w;
    }
    if (w > agg4.peak) {
      agg4.peak = w;
    }

    if (w - agg4.trough >= th) {
      agg4.phase = "FILLING";
    } else if (agg4.peak - w >= th) {
      agg4.phase = "DUMPING";
      agg4.dumpStartInHopper = cloneBuckets(agg4.inHopper);
      agg4.dumpStartPeak = agg4.peak;
      agg4.trough = w;
    }
  } else if (agg4.phase === "FILLING") {
    if (w > agg4.highWaterWeight) {
      const delta = w - agg4.highWaterWeight;
      attributePositiveAggDelta(agg4, delta, nowMs, options?.jmfTargets);
      agg4.highWaterWeight = w;
    }
    if (w > agg4.peak) {
      agg4.peak = w;
    } else if (agg4.peak - w >= th) {
      agg4.phase = "DUMPING";
      agg4.dumpStartInHopper = cloneBuckets(agg4.inHopper);
      agg4.dumpStartPeak = agg4.peak;
      agg4.trough = w;
    }
  } else if (agg4.phase === "DUMPING") {
    if (w < agg4.trough) {
      agg4.trough = w;
    } else if (w - agg4.trough >= th) {
      // Selesai buang (atau buang sebagian) dan mulai menimbang siklus berikutnya
      const cycleDrop = Math.max(0, agg4.dumpStartPeak - agg4.trough);
      const ratio =
        agg4.dumpStartPeak > 0 ? Math.min(1, cycleDrop / agg4.dumpStartPeak) : 0;

      if (cycleDrop > 0 && ratio > 0) {
        const startSum =
          agg4.dumpStartInHopper.pasir1 +
          agg4.dumpStartInHopper.pasir2 +
          agg4.dumpStartInHopper.batu1 +
          agg4.dumpStartInHopper.batu2 +
          agg4.dumpStartInHopper.unattributed;

        const scaleFactor =
          startSum > 0 ? (agg4.dumpStartPeak / startSum) * ratio : 0;

        if (startSum > 0) {
          agg4.committed.pasir1 += agg4.dumpStartInHopper.pasir1 * scaleFactor;
          agg4.committed.pasir2 += agg4.dumpStartInHopper.pasir2 * scaleFactor;
          agg4.committed.batu1 += agg4.dumpStartInHopper.batu1 * scaleFactor;
          agg4.committed.batu2 += agg4.dumpStartInHopper.batu2 * scaleFactor;
          agg4.committed.unattributed += agg4.dumpStartInHopper.unattributed * scaleFactor;

          const remScale = (agg4.dumpStartPeak / startSum) * (1 - ratio);
          agg4.inHopper = {
            pasir1: agg4.dumpStartInHopper.pasir1 * remScale,
            pasir2: agg4.dumpStartInHopper.pasir2 * remScale,
            batu1: agg4.dumpStartInHopper.batu1 * remScale,
            batu2: agg4.dumpStartInHopper.batu2 * remScale,
            unattributed: agg4.dumpStartInHopper.unattributed * remScale,
          };
        } else {
          agg4.committed.unattributed += cycleDrop;
          agg4.inHopper = emptyBuckets();
          if (agg4.trough > 0) {
            agg4.inHopper.unattributed = agg4.trough;
          }
        }
        agg4.dumpCycles += 1;
      }

      // Mulai fase FILLING baru dari titik trough dan langsung atributkan kenaikan pertama (w - trough)
      agg4.phase = "FILLING";
      agg4.highWaterWeight = agg4.trough;
      const refillDelta = Math.max(0, w - agg4.highWaterWeight);
      if (refillDelta > 0) {
        attributePositiveAggDelta(agg4, refillDelta, nowMs, options?.jmfTargets);
        agg4.highWaterWeight = w;
      }
      agg4.peak = w;
      agg4.trough = w;
    }
  }

  agg4.lastWeight = w;
}

/**
 * Perbarui state tracker setiap kali angka 4 timbangan (atau sinyal 4 tombol) berubah.
 * Mutates `state` in-place agar minim alokasi GC pada frekuensi pembacaan loadcell tinggi (10-20 Hz).
 */
export function updateManualDumpTracker(
  state: ManualDumpTrackerState,
  weights: Record<ManualScaleKey, number>,
  options?: ManualDumpTrackerOptions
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

  // Khusus SYSTEM 2 (1 hopper timbangan aggregate bersama): jalankan pelacakan atribusi 4-sinyal
  if (state.agg4.enabled) {
    const totalAggWeight =
      Math.max(0, Number(weights.pasir) || 0) + Math.max(0, Number(weights.batu) || 0);
    updateAgg4SharedHopper(state.agg4, totalAggWeight, options);
  }
}

export function getManualDumpSummary(state: ManualDumpTrackerState): ManualDumpSummary {
  const build = (key: ManualScaleKey): ManualDumpChannelLive => {
    const ch = state.channels[key];
    const activeDrop = ch.phase === "DUMPING" ? Math.max(0, ch.peak - ch.trough) : 0;
    const totalDumped = Math.round((ch.committedDumped + activeDrop) * 10) / 10;
    // Total akumulasi real-time (yang sudah di-dump + yang sedang di hopper saat ini) tanpa double-count saat dumping
    const activeCycleWeight =
      ch.phase === "DUMPING" ? Math.max(ch.peak, ch.lastWeight) : ch.lastWeight;
    const cumulativeKg = Math.round((ch.committedDumped + activeCycleWeight) * 10) / 10;
    const cycles = ch.dumpCycles + (ch.phase === "DUMPING" && activeDrop > 0 ? 1 : 0);
    return {
      dumpedKg: totalDumped,
      cumulativeKg,
      cycles,
      phase: ch.phase,
      currentWeight: Math.round(ch.lastWeight * 10) / 10,
      peakWeight: Math.round(ch.peak * 10) / 10,
    };
  };

  const agg4 = state.agg4;
  let liveP1 = agg4.committed.pasir1;
  let liveP2 = agg4.committed.pasir2;
  let liveB1 = agg4.committed.batu1;
  let liveB2 = agg4.committed.batu2;
  let liveUnattr = agg4.committed.unattributed;
  let aggActiveDrop = 0;

  let cumP1 = agg4.committed.pasir1 + agg4.inHopper.pasir1;
  let cumP2 = agg4.committed.pasir2 + agg4.inHopper.pasir2;
  let cumB1 = agg4.committed.batu1 + agg4.inHopper.batu1;
  let cumB2 = agg4.committed.batu2 + agg4.inHopper.batu2;

  if (agg4.enabled && agg4.phase === "DUMPING") {
    aggActiveDrop = Math.max(0, agg4.dumpStartPeak - agg4.trough);
    const startSum =
      agg4.dumpStartInHopper.pasir1 +
      agg4.dumpStartInHopper.pasir2 +
      agg4.dumpStartInHopper.batu1 +
      agg4.dumpStartInHopper.batu2 +
      agg4.dumpStartInHopper.unattributed;

    if (startSum > 0 && agg4.dumpStartPeak > 0) {
      const fullFactor = agg4.dumpStartPeak / startSum;
      cumP1 = agg4.committed.pasir1 + agg4.dumpStartInHopper.pasir1 * fullFactor;
      cumP2 = agg4.committed.pasir2 + agg4.dumpStartInHopper.pasir2 * fullFactor;
      cumB1 = agg4.committed.batu1 + agg4.dumpStartInHopper.batu1 * fullFactor;
      cumB2 = agg4.committed.batu2 + agg4.dumpStartInHopper.batu2 * fullFactor;
    } else {
      cumP1 = agg4.committed.pasir1 + agg4.dumpStartInHopper.pasir1;
      cumP2 = agg4.committed.pasir2 + agg4.dumpStartInHopper.pasir2;
      cumB1 = agg4.committed.batu1 + agg4.dumpStartInHopper.batu1;
      cumB2 = agg4.committed.batu2 + agg4.dumpStartInHopper.batu2;
    }

    if (aggActiveDrop > 0 && agg4.dumpStartPeak > 0) {
      const ratio = Math.min(1, aggActiveDrop / agg4.dumpStartPeak);

      if (startSum > 0) {
        const scaleFactor = (agg4.dumpStartPeak / startSum) * ratio;
        liveP1 += agg4.dumpStartInHopper.pasir1 * scaleFactor;
        liveP2 += agg4.dumpStartInHopper.pasir2 * scaleFactor;
        liveB1 += agg4.dumpStartInHopper.batu1 * scaleFactor;
        liveB2 += agg4.dumpStartInHopper.batu2 * scaleFactor;
        liveUnattr += agg4.dumpStartInHopper.unattributed * scaleFactor;
      } else {
        liveUnattr += aggActiveDrop;
      }
    }
  }

  const r1 = (v: number) => Math.round(Math.max(0, v) * 10) / 10;
  const agg4Summary: ManualAgg4Summary = {
    enabled: agg4.enabled,
    used: agg4.used,
    pasir1: r1(liveP1),
    pasir2: r1(liveP2),
    batu1: r1(liveB1),
    batu2: r1(liveB2),
    unattributed: r1(liveUnattr),
    inHopperPasir1: r1(agg4.inHopper.pasir1),
    inHopperPasir2: r1(agg4.inHopper.pasir2),
    inHopperBatu1: r1(agg4.inHopper.batu1),
    inHopperBatu2: r1(agg4.inHopper.batu2),
    activeSignals: { ...agg4.activeSignals },
    lastSignalKey: agg4.lastSignalKey,
  };

  let pasirLive = build("pasir");
  let batuLive = build("batu");

  // Pada SYSTEM 2 saat 4-sinyal aktif dipakai, tampilkan total Pasir (P1+P2) dan Batu (B1+B2)
  // yang sesungguhnya sudah ter-dumping serta akumulasi kumulatif (dumped + isi hopper).
  if (agg4.enabled && agg4.used) {
    const aggCycles =
      agg4.dumpCycles + (agg4.phase === "DUMPING" && aggActiveDrop > 0 ? 1 : 0);
    pasirLive = {
      dumpedKg: r1(agg4Summary.pasir1 + agg4Summary.pasir2),
      cumulativeKg: r1(cumP1 + cumP2),
      cycles: aggCycles,
      phase: agg4.phase,
      currentWeight: r1(agg4Summary.inHopperPasir1 + agg4Summary.inHopperPasir2),
      peakWeight: r1(agg4.peak),
    };
    batuLive = {
      dumpedKg: r1(agg4Summary.batu1 + agg4Summary.batu2),
      cumulativeKg: r1(cumB1 + cumB2),
      cycles: aggCycles,
      phase: agg4.phase,
      currentWeight: r1(agg4Summary.inHopperBatu1 + agg4Summary.inHopperBatu2),
      peakWeight: r1(agg4.peak),
    };
  }

  return {
    pasir: pasirLive,
    batu: batuLive,
    semen: build("semen"),
    air: build("air"),
    agg4: agg4Summary,
  };
}

export function isManualDumpSummaryEqual(a: ManualDumpSummary, b: ManualDumpSummary): boolean {
  for (const k of SCALE_KEYS) {
    if (
      a[k].dumpedKg !== b[k].dumpedKg ||
      a[k].cumulativeKg !== b[k].cumulativeKg ||
      a[k].cycles !== b[k].cycles ||
      a[k].phase !== b[k].phase
    ) {
      return false;
    }
  }
  const x = a.agg4;
  const y = b.agg4;
  if (
    x.enabled !== y.enabled ||
    x.used !== y.used ||
    x.pasir1 !== y.pasir1 ||
    x.pasir2 !== y.pasir2 ||
    x.batu1 !== y.batu1 ||
    x.batu2 !== y.batu2 ||
    x.unattributed !== y.unattributed ||
    x.inHopperPasir1 !== y.inHopperPasir1 ||
    x.inHopperPasir2 !== y.inHopperPasir2 ||
    x.inHopperBatu1 !== y.inHopperBatu1 ||
    x.inHopperBatu2 !== y.inHopperBatu2 ||
    x.lastSignalKey !== y.lastSignalKey ||
    x.activeSignals.pasir1 !== y.activeSignals.pasir1 ||
    x.activeSignals.pasir2 !== y.activeSignals.pasir2 ||
    x.activeSignals.batu1 !== y.activeSignals.batu1 ||
    x.activeSignals.batu2 !== y.activeSignals.batu2
  ) {
    return false;
  }
  return true;
}

/**
 * Menggabungkan hasil atribusi 4-sinyal dengan sisa unattributed (misal sisa material yang sudah
 * ada di hopper sebelum tombol START ditekan lalu langsung dibuang) secara proporsional JMF.
 */
export function resolveAgg4FinalActuals(
  agg4: ManualAgg4Summary,
  jmfTargets: ManualAgg4Targets
): ManualAgg4Targets {
  let p1 = Math.max(0, agg4.pasir1);
  let p2 = Math.max(0, agg4.pasir2);
  let b1 = Math.max(0, agg4.batu1);
  let b2 = Math.max(0, agg4.batu2);
  const unattr = Math.max(0, agg4.unattributed);

  if (unattr > 0) {
    const tP1 = Math.max(0, Number(jmfTargets.pasir1) || 0);
    const tP2 = Math.max(0, Number(jmfTargets.pasir2) || 0);
    const tB1 = Math.max(0, Number(jmfTargets.batu1) || 0);
    const tB2 = Math.max(0, Number(jmfTargets.batu2) || 0);
    const tSum = tP1 + tP2 + tB1 + tB2;

    if (tSum > 0) {
      p1 += unattr * (tP1 / tSum);
      p2 += unattr * (tP2 / tSum);
      b1 += unattr * (tB1 / tSum);
      b2 += unattr * (tB2 / tSum);
    } else {
      p1 += unattr;
    }
  }

  const r1 = (v: number) => Math.round(v * 10) / 10;
  return {
    pasir1: r1(p1),
    pasir2: r1(p2),
    batu1: r1(b1),
    batu2: r1(b2),
  };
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
  target2Kg: number,
  stepKg = 1
): { actual1: number; actual2: number } {
  const step = Number.isFinite(stepKg) && stepKg > 1 ? Math.round(stepKg) : 1;
  const snapStep = (v: number) => Math.max(0, Math.round(v / step) * step);
  const total = snapStep(Number(totalDumpedKg) || 0);
  const rawSpec2 = Math.max(0, Number(target2Kg) || 0);
  const spec2 = snapStep(rawSpec2);

  if (total <= 0) {
    return { actual1: 0, actual2: 0 };
  }
  if (rawSpec2 <= 0) {
    return { actual1: total, actual2: 0 };
  }

  // Offset acak -20 .. +20 kg sesuai divisi step (kelipatan 5 kg di Mode SIMULASI, 1 kg di Mode PRODUKSI)
  const maxStepOffset = Math.max(1, Math.floor(20 / step));
  const offsetSteps = Math.floor(Math.random() * (maxStepOffset * 2 + 1)) - maxStepOffset;
  const offset = offsetSteps * step;
  const desired2 = Math.max(0, spec2 + offset);
  const actual2 = Math.min(total, desired2);
  const actual1 = Math.max(0, total - actual2);

  return { actual1, actual2 };
}

/**
 * Ambang batas peringatan kelebihan berat (Over JMF) pada Mode MANUAL:
 * - Pasir & Batu: warning muncul jika kelebihan > 50 kg
 * - Semen & Air: warning muncul jika kelebihan > 5 kg
 */
export const MANUAL_OVER_JMF_THRESHOLD_KG: Record<ManualScaleKey, number> = {
  pasir: 50,
  batu: 50,
  semen: 5,
  air: 5,
};

export interface ManualOverJmfAlert {
  key: ManualScaleKey | "aggregate";
  label: string;
  totalKg: number;
  targetKg: number;
  overKg: number;
  thresholdKg: number;
  message: string;
}

const formatOverKgLabel = (val: number, isFineMaterial: boolean): string => {
  if (!isFineMaterial) {
    return `${Math.round(val)}`;
  }
  const rounded = Math.round(val * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1);
};

/**
 * Evaluasi real-time kelebihan penimbangan Mode MANUAL terhadap target JMF total order.
 * Memperhitungkan akumulasi seluruh penimbangan (yang sudah di-dump + yang sedang di hopper).
 * Pada SYSTEM 2:
 * - Jika 4-sinyal (P1/P2/B1/B2) aktif, Pasir & Batu dievaluasi masing-masing secara akurat
 *   (contoh: timbang Pasir 400 kg lalu dump, timbang Pasir lagi 300 kg -> total 700 kg vs JMF 600 kg -> Over 100 kg).
 * - Jika 4-sinyal tidak dipakai, total Aggregate dibandingkan terhadap total JMF (Pasir + Batu).
 */
export function evaluateManualOverJmfWarnings(
  summary: ManualDumpSummary,
  targets: Record<ManualScaleKey, number>,
  isSystem2: boolean
): ManualOverJmfAlert[] {
  const alerts: ManualOverJmfAlert[] = [];

  const checkChannel = (key: ManualScaleKey, label: string, isFine: boolean) => {
    const target = Math.max(0, Number(targets[key]) || 0);
    if (target <= 0) return;
    const total = Math.max(0, Number(summary[key].cumulativeKg) || 0);
    const overRaw = isFine
      ? Math.round((total - target) * 10) / 10
      : Math.round(total - target);
    const threshold = MANUAL_OVER_JMF_THRESHOLD_KG[key];
    if (overRaw > threshold) {
      const overText = formatOverKgLabel(overRaw, isFine);
      alerts.push({
        key,
        label,
        totalKg: isFine ? Math.round(total * 10) / 10 : Math.round(total),
        targetKg: isFine ? Math.round(target * 10) / 10 : Math.round(target),
        overKg: overRaw,
        thresholdKg: threshold,
        message: `${label} OVER DARI JMF ${overText} KG`,
      });
    }
  };

  if (isSystem2 && !summary.agg4.used) {
    // SYSTEM 2 tanpa sinyal P1/P2/B1/B2: bandingkan total aggregate terhadap total target (Pasir + Batu)
    const targetAgg = Math.max(0, Number(targets.pasir) || 0) + Math.max(0, Number(targets.batu) || 0);
    if (targetAgg > 0) {
      const totalAgg =
        Math.max(0, Number(summary.pasir.cumulativeKg) || 0) +
        Math.max(0, Number(summary.batu.cumulativeKg) || 0);
      const overAgg = Math.round(totalAgg - targetAgg);
      if (overAgg > MANUAL_OVER_JMF_THRESHOLD_KG.pasir) {
        alerts.push({
          key: "aggregate",
          label: "AGGREGATE",
          totalKg: Math.round(totalAgg),
          targetKg: Math.round(targetAgg),
          overKg: overAgg,
          thresholdKg: MANUAL_OVER_JMF_THRESHOLD_KG.pasir,
          message: `AGGREGATE OVER DARI JMF ${overAgg} KG`,
        });
      }
    }
  } else {
    checkChannel("pasir", "PASIR", false);
    checkChannel("batu", "BATU", false);
  }

  checkChannel("semen", "SEMEN", true);
  checkChannel("air", "AIR", true);

  return alerts;
}

