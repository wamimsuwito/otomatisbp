// Engine Deviasi Acak Realistis khusus MODE SIMULASI
// - Pasir & Batu: deviasi acak 2.0% s/d 2.3% dari total target (boleh kurang / boleh lebih)
// - Semen & Air: deviasi acak 1.0% s/d 1.5% dari total target (boleh kurang / boleh lebih)
// - Angka diacak setiap hasil mixing dan dihindari mengulang persis hasil mixing sebelumnya.
// - TIDAK PERNAH dijalankan pada MODE PRODUKSI (loadcell fisik 100% murni).

export interface OrderTargetsSnapshot {
  pasir: number;
  batu: number;
  semen: number;
  air: number;
  pasir1: number;
  pasir2: number;
  batu1: number;
  batu2: number;
}

export interface SimMaterialOffset {
  pasir: number;
  pasir1: number;
  pasir2: number;
  batu: number;
  batu1: number;
  batu2: number;
  semen: number;
  air: number;
}

export interface SimOrderDeviationPlan {
  orderTotalOffset: SimMaterialOffset;
  perCycleOffsets: SimMaterialOffset[];
}

export interface SimLastOrderDeviations {
  pasir: number | null;
  batu: number | null;
  semen: number | null;
  air: number | null;
}

const AGG_MIN_PCT = 0.02; // 2.0%
const AGG_MAX_PCT = 0.023; // 2.3%
const BIND_MIN_PCT = 0.01; // 1.0%
const BIND_MAX_PCT = 0.015; // 1.5%
const AGG_STEP_KG = 5; // Divisi timbangan aggregate (Pasir & Batu): 0, 5, 10, 15, 20...

const round1 = (n: number): number => Math.round(n * 10) / 10;

const snapAgg5 = (n: number): number => {
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.max(0, Math.round(n / AGG_STEP_KG) * AGG_STEP_KG);
};

const snapSignedStep = (n: number, step: number): number => {
  if (!Number.isFinite(n) || step <= 0) return 0;
  const snapped = Math.round(n / step) * step;
  return Object.is(snapped, -0) ? 0 : snapped;
};

const isMultipleOf5 = (n: number): boolean =>
  Number.isFinite(n) && Math.abs(n - Math.round(n / AGG_STEP_KG) * AGG_STEP_KG) < 1e-6;

function cryptoRandom01(): number {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      return buf[0] / 4294967296;
    }
  } catch {
    // fallback below
  }
  return Math.random();
}

/**
 * Mengambil deviasi bertanda (+/-) secara acak pada rentang [minPct, maxPct] dari totalTarget.
 * Jika `stepKg > 1` (misal 5 kg untuk Pasir & Batu), deviasi selalu kelipatan `stepKg` (5, 10, 15, 20...).
 * Jika tidak, memprioritaskan bilangan bulat kg atau 0.1 kg (Semen & Air).
 * Menghindari pengulangan nilai yang sama persis dengan mixing sebelumnya (`prevOffset`).
 */
export function rollSignedDeviationKg(
  totalTarget: number,
  minPct: number,
  maxPct: number,
  prevOffset: number | null,
  preferInteger: boolean,
  stepKg?: number
): number {
  if (!Number.isFinite(totalTarget) || totalTarget <= 0) return 0;

  const minMag = totalTarget * minPct;
  const maxMag = totalTarget * maxPct;

  if (stepKg && stepKg > 1) {
    const stepMin = Math.ceil((minMag - 1e-6) / stepKg) * stepKg;
    const stepMax = Math.floor((maxMag + 1e-6) / stepKg) * stepKg;
    const candidates: number[] = [];
    if (stepMax >= stepMin && stepMin > 0) {
      for (let m = stepMin; m <= stepMax; m += stepKg) {
        candidates.push(-m, m);
      }
    } else {
      const fallbackMag = Math.max(stepKg, Math.round(((minMag + maxMag) / 2) / stepKg) * stepKg);
      candidates.push(-fallbackMag, fallbackMag);
    }
    const filtered =
      prevOffset !== null
        ? candidates.filter((c) => Math.abs(c - prevOffset) >= stepKg)
        : candidates;
    const pool = filtered.length > 0 ? filtered : candidates;
    return pool[Math.floor(cryptoRandom01() * pool.length)];
  }

  const intMin = Math.ceil(minMag);
  const intMax = Math.floor(maxMag);
  const canUseInteger = preferInteger && intMax >= intMin && (intMax - intMin) >= 2;

  const pickOnce = (): number => {
    const sign = cryptoRandom01() < 0.5 ? -1 : 1;
    if (canUseInteger) {
      const span = intMax - intMin + 1;
      const mag = intMin + Math.floor(cryptoRandom01() * span);
      return sign * mag;
    }
    const rawMag = minMag + cryptoRandom01() * (maxMag - minMag);
    const roundedMag = round1(rawMag);
    // Pastikan tetap ketat di dalam [minMag, maxMag]
    const clampedMag = Math.min(maxMag, Math.max(minMag, roundedMag));
    return sign * round1(clampedMag);
  };

  let candidate = pickOnce();
  if (prevOffset !== null) {
    for (let attempt = 0; attempt < 10; attempt++) {
      if (Math.abs(candidate - prevOffset) >= (canUseInteger ? 1 : 0.2)) {
        break;
      }
      candidate = pickOnce();
    }
  }
  return candidate;
}

function splitSubDeviation(
  totalDev: number,
  sub1Target: number,
  sub2Target: number,
  preferInteger: boolean,
  stepKg = 1
): { sub1: number; sub2: number } {
  const effectiveTotal = stepKg > 1 ? snapSignedStep(totalDev, stepKg) : totalDev;
  if (sub1Target <= 0 && sub2Target <= 0) return { sub1: 0, sub2: 0 };
  if (sub2Target <= 0) return { sub1: effectiveTotal, sub2: 0 };
  if (sub1Target <= 0) return { sub1: 0, sub2: effectiveTotal };

  const sum = sub1Target + sub2Target;
  const baseRatio = sum > 0 ? sub1Target / sum : 0.5;
  // Tambahkan sedikit variasi acak pada proporsi pembagian antara sub1 & sub2 (tetap menjaga total persis sama)
  const jitter = (cryptoRandom01() - 0.5) * 0.24;
  const ratio = Math.min(0.85, Math.max(0.15, baseRatio + jitter));

  if (stepKg > 1) {
    const sub1 = snapSignedStep(effectiveTotal * ratio, stepKg);
    const sub2 = snapSignedStep(effectiveTotal - sub1, stepKg);
    return { sub1, sub2 };
  }

  const sub1 = preferInteger ? Math.round(effectiveTotal * ratio) : round1(effectiveTotal * ratio);
  const sub2 = preferInteger ? Math.round(effectiveTotal - sub1) : round1(effectiveTotal - sub1);
  return { sub1, sub2 };
}

function distributeAcrossCycles(
  totalDev: number,
  cycleCount: number,
  preferInteger: boolean,
  stepKg = 1
): number[] {
  const effectiveTotal = stepKg > 1 ? snapSignedStep(totalDev, stepKg) : totalDev;
  const n = Math.max(1, Math.floor(cycleCount));
  if (n === 1) return [effectiveTotal];

  const weights: number[] = [];
  let weightSum = 0;
  for (let i = 0; i < n; i++) {
    // Bobot sedikit acak antar siklus agar setiap batch tidak identik
    const w = 0.75 + cryptoRandom01() * 0.5;
    weights.push(w);
    weightSum += w;
  }

  const parts: number[] = [];
  let running = 0;
  for (let i = 0; i < n; i++) {
    if (i === n - 1) {
      const rem =
        stepKg > 1
          ? snapSignedStep(effectiveTotal - running, stepKg)
          : preferInteger
            ? Math.round(effectiveTotal - running)
            : round1(effectiveTotal - running);
      parts.push(rem);
    } else {
      const val =
        stepKg > 1
          ? snapSignedStep((effectiveTotal * weights[i]) / weightSum, stepKg)
          : preferInteger
            ? Math.round((effectiveTotal * weights[i]) / weightSum)
            : round1((effectiveTotal * weights[i]) / weightSum);
      parts.push(val);
      running = stepKg > 1 ? snapSignedStep(running + val, stepKg) : preferInteger ? running + val : round1(running + val);
    }
  }
  return parts;
}

/**
 * Membuat rencana deviasi simulasi acak untuk 1 order mixing (1 atau banyak siklus).
 * Pasir & Batu selalu menggunakan kelipatan 5 kg (0, 5, 10, 15, 20...).
 */
export function createSimOrderDeviationPlan(
  orderTargets: OrderTargetsSnapshot,
  totalCycles: number,
  prevOrderDevs: SimLastOrderDeviations
): SimOrderDeviationPlan {
  const cycles = Math.max(1, Math.floor(totalCycles || 1));

  const devPasir = rollSignedDeviationKg(orderTargets.pasir, AGG_MIN_PCT, AGG_MAX_PCT, prevOrderDevs.pasir, true, AGG_STEP_KG);
  const devBatu = rollSignedDeviationKg(orderTargets.batu, AGG_MIN_PCT, AGG_MAX_PCT, prevOrderDevs.batu, true, AGG_STEP_KG);
  const devSemen = rollSignedDeviationKg(orderTargets.semen, BIND_MIN_PCT, BIND_MAX_PCT, prevOrderDevs.semen, false);
  const devAir = rollSignedDeviationKg(orderTargets.air, BIND_MIN_PCT, BIND_MAX_PCT, prevOrderDevs.air, false);

  const pSplit = splitSubDeviation(devPasir, orderTargets.pasir1, orderTargets.pasir2, true, AGG_STEP_KG);
  const bSplit = splitSubDeviation(devBatu, orderTargets.batu1, orderTargets.batu2, true, AGG_STEP_KG);

  const p1Cycles = distributeAcrossCycles(pSplit.sub1, cycles, true, AGG_STEP_KG);
  const p2Cycles = distributeAcrossCycles(pSplit.sub2, cycles, true, AGG_STEP_KG);
  const b1Cycles = distributeAcrossCycles(bSplit.sub1, cycles, true, AGG_STEP_KG);
  const b2Cycles = distributeAcrossCycles(bSplit.sub2, cycles, true, AGG_STEP_KG);
  const sCycles = distributeAcrossCycles(devSemen, cycles, false);
  const aCycles = distributeAcrossCycles(devAir, cycles, false);

  const perCycleOffsets: SimMaterialOffset[] = [];
  for (let i = 0; i < cycles; i++) {
    const p1 = p1Cycles[i] ?? 0;
    const p2 = p2Cycles[i] ?? 0;
    const b1 = b1Cycles[i] ?? 0;
    const b2 = b2Cycles[i] ?? 0;
    perCycleOffsets.push({
      pasir: snapSignedStep(p1 + p2, AGG_STEP_KG),
      pasir1: p1,
      pasir2: p2,
      batu: snapSignedStep(b1 + b2, AGG_STEP_KG),
      batu1: b1,
      batu2: b2,
      semen: sCycles[i] ?? 0,
      air: aCycles[i] ?? 0,
    });
  }

  return {
    orderTotalOffset: {
      pasir: devPasir,
      pasir1: pSplit.sub1,
      pasir2: pSplit.sub2,
      batu: devBatu,
      batu1: bSplit.sub1,
      batu2: bSplit.sub2,
      semen: devSemen,
      air: devAir,
    },
    perCycleOffsets,
  };
}

export function getCycleSimOffset(
  plan: SimOrderDeviationPlan | null,
  cycleIndex1Based: number
): SimMaterialOffset {
  if (!plan || plan.perCycleOffsets.length === 0) {
    return { pasir: 0, pasir1: 0, pasir2: 0, batu: 0, batu1: 0, batu2: 0, semen: 0, air: 0 };
  }
  const idx = Math.max(0, Math.min(plan.perCycleOffsets.length - 1, Math.floor(cycleIndex1Based) - 1));
  return plan.perCycleOffsets[idx];
}

function isWithinPctBand(actual: number, target: number, minPct: number, maxPct: number): boolean {
  if (target <= 0) return true;
  const pct = Math.abs(actual - target) / target;
  // Toleransi pembulatan floating-point kecil (0.0002 = 0.02%)
  return pct >= (minPct - 0.0002) && pct <= (maxPct + 0.0002);
}

/**
 * Menjamin nilai aktual akhir Aggregate (Pasir 1/2 atau Batu 1/2) pada MODE SIMULASI:
 * 1) Selalu kelipatan 5 kg (0, 5, 10, 15, 20...) untuk setiap sub-material maupun totalnya.
 * 2) Berada dalam rentang deviasi realistis 2.0% - 2.3% (kurang / lebih) jika tersedia kelipatan 5 di rentang tersebut.
 * 3) Menghindari pengulangan hasil deviasi yang sama persis dengan mixing sebelumnya.
 */
function resolveAggregateSim5Kg(
  t1: number,
  t2: number,
  act1: number,
  act2: number,
  plannedDev: number,
  prevDev: number | null
): { out1: number; out2: number; recDev: number | null } {
  const safeT1 = Math.max(0, round1(t1));
  const safeT2 = Math.max(0, round1(t2));
  const t = round1(safeT1 + safeT2);
  if (t <= 0) {
    return { out1: 0, out2: 0, recDev: prevDev };
  }

  const cur1 = safeT1 <= 0 ? 0 : Math.max(0, round1(act1));
  const cur2 = safeT2 <= 0 ? 0 : Math.max(0, round1(act2));
  const curTotal = round1(cur1 + cur2);
  const curDev = round1(curTotal - t);
  const repeatsPrev = prevDev !== null && Math.abs(curDev - prevDev) < 4.5;

  if (
    isMultipleOf5(cur1) &&
    isMultipleOf5(cur2) &&
    isWithinPctBand(curTotal, t, AGG_MIN_PCT, AGG_MAX_PCT) &&
    !repeatsPrev
  ) {
    return { out1: snapAgg5(cur1), out2: snapAgg5(cur2), recDev: curDev };
  }

  // Kumpulkan semua kandidat total aktual kelipatan 5 kg yang berada di rentang [-2.3%, -2.0%] & [+2.0%, +2.3%]
  const candidates: number[] = [];
  const lowNeg = Math.max(0, Math.ceil((t * (1 - AGG_MAX_PCT) - 1e-6) / AGG_STEP_KG) * AGG_STEP_KG);
  const highNeg = Math.floor((t * (1 - AGG_MIN_PCT) + 1e-6) / AGG_STEP_KG) * AGG_STEP_KG;
  for (let v = lowNeg; v <= highNeg; v += AGG_STEP_KG) {
    if (v > 0) candidates.push(v);
  }
  const lowPos = Math.ceil((t * (1 + AGG_MIN_PCT) - 1e-6) / AGG_STEP_KG) * AGG_STEP_KG;
  const highPos = Math.floor((t * (1 + AGG_MAX_PCT) + 1e-6) / AGG_STEP_KG) * AGG_STEP_KG;
  for (let v = lowPos; v <= highPos; v += AGG_STEP_KG) {
    if (v > 0) candidates.push(v);
  }

  let desiredTotal: number;
  if (candidates.length > 0) {
    const plannedTotal = plannedDev !== 0 ? snapAgg5(t + plannedDev) : -1;
    const plannedFits =
      plannedTotal > 0 &&
      candidates.includes(plannedTotal) &&
      (prevDev === null || Math.abs((plannedTotal - t) - prevDev) >= 4.5);
    if (plannedFits) {
      desiredTotal = plannedTotal;
    } else {
      const nonRepeat =
        prevDev !== null
          ? candidates.filter((v) => Math.abs((v - t) - prevDev) >= 4.5)
          : candidates;
      const pool = nonRepeat.length > 0 ? nonRepeat : candidates;
      desiredTotal = pool[Math.floor(cryptoRandom01() * pool.length)];
    }
  } else {
    // Target sangat kecil sehingga rentang 2.0%-2.3% lebih sempit dari 5 kg: pilih kelipatan 5 kg terdekat di luar target
    const base5 = snapAgg5(t);
    const down5 = Math.max(AGG_STEP_KG, base5 - AGG_STEP_KG);
    const up5 = base5 + AGG_STEP_KG;
    const fallbackPool = down5 !== base5 ? [down5, up5] : [up5];
    const nonRepeat =
      prevDev !== null
        ? fallbackPool.filter((v) => Math.abs((v - t) - prevDev) >= 4.5)
        : fallbackPool;
    const pool = nonRepeat.length > 0 ? nonRepeat : fallbackPool;
    desiredTotal = pool[Math.floor(cryptoRandom01() * pool.length)];
  }

  // Bagi desiredTotal (kelipatan 5 kg) ke sub1 & sub2 agar keduanya juga kelipatan 5 kg
  let out1 = 0;
  let out2 = 0;
  if (safeT2 <= 0) {
    out1 = desiredTotal;
    out2 = 0;
  } else if (safeT1 <= 0) {
    out1 = 0;
    out2 = desiredTotal;
  } else {
    const baseRatio = safeT1 / t;
    const jitter = (cryptoRandom01() - 0.5) * 0.04;
    const ratio = Math.min(0.95, Math.max(0.05, baseRatio + jitter));
    let candidate1 = snapAgg5(desiredTotal * ratio);
    if (desiredTotal >= AGG_STEP_KG * 2) {
      candidate1 = Math.min(desiredTotal - AGG_STEP_KG, Math.max(AGG_STEP_KG, candidate1));
    } else {
      candidate1 = Math.min(desiredTotal, candidate1);
    }
    out1 = candidate1;
    out2 = Math.max(0, desiredTotal - out1);
  }

  return {
    out1,
    out2,
    recDev: round1((out1 + out2) - t),
  };
}

/**
 * Memastikan hasil akhir log produksi & tiket pada MODE SIMULASI selalu berada ketat dalam
 * rentang deviasi realistis:
 * - Pasir & Batu: 2.0% – 2.3% (kurang / lebih) & WAJIB kelipatan 5 kg (0, 5, 10, 15, 20...)
 * - Semen & Air : 1.0% – 1.5% (kurang / lebih)
 * dan tidak mengulang angka yang sama persis dari mixing sebelumnya.
 */
export function enforceSimOrderDeviation(
  targets: {
    pasir1: number;
    pasir2: number;
    batu1: number;
    batu2: number;
    semen: number;
    air: number;
  },
  actuals: {
    pasir1: number;
    pasir2: number;
    batu1: number;
    batu2: number;
    semen: number;
    air: number;
  },
  plan: SimOrderDeviationPlan | null,
  prevOrderDevs: SimLastOrderDeviations
): {
  actuals: {
    pasir1: number;
    pasir2: number;
    batu1: number;
    batu2: number;
    semen: number;
    air: number;
  };
  recordedDevs: SimLastOrderDeviations;
} {
  const tS = round1(targets.semen);
  const tA = round1(targets.air);

  const curS = round1(actuals.semen);
  const curA = round1(actuals.air);

  const curDevS = round1(curS - tS);
  const curDevA = round1(curA - tA);

  const resolvedP = resolveAggregateSim5Kg(
    targets.pasir1,
    targets.pasir2,
    actuals.pasir1,
    actuals.pasir2,
    plan?.orderTotalOffset.pasir ?? 0,
    prevOrderDevs.pasir
  );
  const outP1 = resolvedP.out1;
  const outP2 = resolvedP.out2;
  const recDevP = resolvedP.recDev;

  const resolvedB = resolveAggregateSim5Kg(
    targets.batu1,
    targets.batu2,
    actuals.batu1,
    actuals.batu2,
    plan?.orderTotalOffset.batu ?? 0,
    prevOrderDevs.batu
  );
  const outB1 = resolvedB.out1;
  const outB2 = resolvedB.out2;
  const recDevB = resolvedB.recDev;

  let outS = tS <= 0 ? 0 : round1(actuals.semen);
  let recDevS = prevOrderDevs.semen;

  if (tS > 0) {
    const repeatsPrev = prevOrderDevs.semen !== null && Math.abs(curDevS - prevOrderDevs.semen) < 0.2;
    if (isWithinPctBand(curS, tS, BIND_MIN_PCT, BIND_MAX_PCT) && !repeatsPrev) {
      recDevS = curDevS;
    } else {
      const plannedDev = plan?.orderTotalOffset.semen ?? 0;
      const plannedOk =
        plannedDev !== 0 &&
        isWithinPctBand(tS + plannedDev, tS, BIND_MIN_PCT, BIND_MAX_PCT) &&
        (prevOrderDevs.semen === null || Math.abs(plannedDev - prevOrderDevs.semen) >= 0.2);
      const dev = plannedOk
        ? plannedDev
        : rollSignedDeviationKg(tS, BIND_MIN_PCT, BIND_MAX_PCT, prevOrderDevs.semen, false);
      outS = Math.max(0, round1(tS + dev));
      recDevS = round1(outS - tS);
    }
  }

  let outA = tA <= 0 ? 0 : round1(actuals.air);
  let recDevA = prevOrderDevs.air;

  if (tA > 0) {
    const repeatsPrev = prevOrderDevs.air !== null && Math.abs(curDevA - prevOrderDevs.air) < 0.2;
    if (isWithinPctBand(curA, tA, BIND_MIN_PCT, BIND_MAX_PCT) && !repeatsPrev) {
      recDevA = curDevA;
    } else {
      const plannedDev = plan?.orderTotalOffset.air ?? 0;
      const plannedOk =
        plannedDev !== 0 &&
        isWithinPctBand(tA + plannedDev, tA, BIND_MIN_PCT, BIND_MAX_PCT) &&
        (prevOrderDevs.air === null || Math.abs(plannedDev - prevOrderDevs.air) >= 0.2);
      const dev = plannedOk
        ? plannedDev
        : rollSignedDeviationKg(tA, BIND_MIN_PCT, BIND_MAX_PCT, prevOrderDevs.air, false);
      outA = Math.max(0, round1(tA + dev));
      recDevA = round1(outA - tA);
    }
  }

  return {
    actuals: {
      pasir1: outP1,
      pasir2: outP2,
      batu1: outB1,
      batu2: outB2,
      semen: outS,
      air: outA,
    },
    recordedDevs: {
      pasir: recDevP,
      batu: recDevB,
      semen: recDevS,
      air: recDevA,
    },
  };
}
