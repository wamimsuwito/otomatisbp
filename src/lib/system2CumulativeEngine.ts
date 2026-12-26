// Engine Penimbangan Kumulatif Khusus SYSTEM 2 (Opsi A: Isi penuh berurutan P1 -> P2 -> B1 -> B2 hingga Kapasitas Aggregate)
// Tidak pernah dipakai pada SYSTEM 1, SYSTEM 3, maupun SYSTEM 2 mode INDEPENDENT.

import {
  createMaterialCycleState,
  MaterialCycleState,
} from './multiWeighingEngine';

export interface CumulativeAggFullTargets {
  pasir: number;
  batu: number;
  pasir1: number;
  pasir2: number;
  batu1: number;
  batu2: number;
}

export interface CumulativeAggRemaining {
  pasir1: number;
  pasir2: number;
  batu1: number;
  batu2: number;
}

export interface CumulativeAggStageAllocation {
  stagePasir1: number;
  stagePasir2: number;
  stagePasir: number;
  stageBatu1: number;
  stageBatu2: number;
  stageBatu: number;
  stageTotal: number;
  remPasirAfter: number;
  remBatuAfter: number;
  hasMoreAfterThisStage: boolean;
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

export function getSystem2AggregateCapacity(caps?: { aggregate?: number; pasir?: number; batu?: number } | null): number {
  const raw = caps?.aggregate ?? caps?.pasir ?? 5000;
  return Math.max(1, Number(raw) || 5000);
}

/**
 * Opsi A (Sequential Fill-to-Capacity):
 * Mengisi jatah 1 tahap timbangan Aggregate secara berurutan:
 * Pasir 1 -> Pasir 2 -> Batu 1 -> Batu 2 sampai mencapai batas `aggregateCap` atau semua sisa habis.
 */
export function allocateSystem2CumulativeStage(
  rem: CumulativeAggRemaining,
  aggregateCap: number
): CumulativeAggStageAllocation {
  const cap = Math.max(1, round1(aggregateCap));
  const rP1 = Math.max(0, round1(rem.pasir1));
  const rP2 = Math.max(0, round1(rem.pasir2));
  const rB1 = Math.max(0, round1(rem.batu1));
  const rB2 = Math.max(0, round1(rem.batu2));

  let budget = cap;

  const stagePasir1 = Math.min(rP1, budget);
  budget = Math.max(0, round1(budget - stagePasir1));

  const stagePasir2 = Math.min(rP2, budget);
  budget = Math.max(0, round1(budget - stagePasir2));

  const stageBatu1 = Math.min(rB1, budget);
  budget = Math.max(0, round1(budget - stageBatu1));

  const stageBatu2 = Math.min(rB2, budget);

  const stagePasir = round1(stagePasir1 + stagePasir2);
  const stageBatu = round1(stageBatu1 + stageBatu2);
  const stageTotal = round1(stagePasir + stageBatu);

  const remPasirAfter = Math.max(0, round1((rP1 - stagePasir1) + (rP2 - stagePasir2)));
  const remBatuAfter = Math.max(0, round1((rB1 - stageBatu1) + (rB2 - stageBatu2)));

  return {
    stagePasir1,
    stagePasir2,
    stagePasir,
    stageBatu1,
    stageBatu2,
    stageBatu,
    stageTotal,
    remPasirAfter,
    remBatuAfter,
    hasMoreAfterThisStage: remPasirAfter > 0 || remBatuAfter > 0,
  };
}

/**
 * Inisialisasi MaterialCycleState Pasir & Batu untuk SYSTEM 2 mode KUMULATIF (Tahap 1).
 */
export function initSystem2CumulativeCycles(
  full: CumulativeAggFullTargets,
  aggregateCap: number,
  zeroTolPasir = 20,
  zeroTolBatu = 20,
  weighTolerancePasir = 15,
  weighToleranceBatu = 15
): { pasir: MaterialCycleState; batu: MaterialCycleState; allocation: CumulativeAggStageAllocation } {
  const safeCap = Math.max(1, round1(aggregateCap));
  const fullP = Math.max(0, round1(full.pasir));
  const fullB = Math.max(0, round1(full.batu));
  const fullP1 = full.pasir2 <= 0 ? fullP : Math.min(fullP, Math.max(0, round1(full.pasir1)));
  const fullP2 = full.pasir2 <= 0 ? 0 : Math.max(0, round1(fullP - fullP1));
  const fullB1 = full.batu2 <= 0 ? fullB : Math.min(fullB, Math.max(0, round1(full.batu1)));
  const fullB2 = full.batu2 <= 0 ? 0 : Math.max(0, round1(fullB - fullB1));

  const allocation = allocateSystem2CumulativeStage(
    { pasir1: fullP1, pasir2: fullP2, batu1: fullB1, batu2: fullB2 },
    safeCap
  );

  const totalAgg = round1(fullP + fullB);
  const stageTotalEstimate = totalAgg > 0 ? Math.max(1, Math.ceil(totalAgg / safeCap)) : 1;
  const maxStages = stageTotalEstimate + 6;

  const basePasir = createMaterialCycleState({
    material: 'pasir',
    totalTarget: fullP,
    totalSub1Target: fullP1,
    totalSub2Target: fullP2,
    scaleCapacity: safeCap,
    zeroTolerance: zeroTolPasir,
    weighTolerance: Math.max(15, weighTolerancePasir),
  });

  const baseBatu = createMaterialCycleState({
    material: 'batu',
    totalTarget: fullB,
    totalSub1Target: fullB1,
    totalSub2Target: fullB2,
    scaleCapacity: safeCap,
    zeroTolerance: zeroTolBatu,
    weighTolerance: Math.max(15, weighToleranceBatu),
  });

  const pasir: MaterialCycleState = {
    ...basePasir,
    stageTotalEstimate,
    maxStages,
    status: fullP <= 0 ? 'COMPLETED' : allocation.stagePasir > 0 ? 'WEIGHING' : 'IDLE',
    stageIndex: allocation.stagePasir > 0 ? 1 : 0,
    currentStageTarget: allocation.stagePasir,
    currentStageSub1Target: allocation.stagePasir1,
    currentStageSub2Target: allocation.stagePasir2,
  };

  const batu: MaterialCycleState = {
    ...baseBatu,
    stageTotalEstimate,
    maxStages,
    status: fullB <= 0 ? 'COMPLETED' : allocation.stageBatu > 0 ? 'WEIGHING' : 'IDLE',
    stageIndex: allocation.stageBatu > 0 ? 1 : 0,
    currentStageTarget: allocation.stageBatu,
    currentStageSub1Target: allocation.stageBatu1,
    currentStageSub2Target: allocation.stageBatu2,
  };

  return { pasir, batu, allocation };
}

export interface AdvanceCumulativeResult {
  pasir: MaterialCycleState;
  batu: MaterialCycleState;
  dumpedPasir1: number;
  dumpedPasir2: number;
  dumpedBatu1: number;
  dumpedBatu2: number;
  allocation: CumulativeAggStageAllocation;
  errorReason: string | null;
}

/**
 * Commit hasil dumping tahap aktif (Pasir dan/atau Batu yang ikut di-dump di hopper bersama)
 * lalu alokasikan Tahap berikutnya secara atomik dengan Opsi A (P1 -> P2 -> B1 -> B2 hingga Kapasitas Aggregate).
 */
export function advanceSystem2CumulativeCyclesAfterDump(
  cycles: { pasir: MaterialCycleState; batu: MaterialCycleState },
  dumpedMask: { pasir: boolean; batu: boolean },
  aggregateCap: number,
  isPlcConnected: boolean
): AdvanceCumulativeResult {
  const safeCap = Math.max(1, round1(aggregateCap));

  if (!isPlcConnected) {
    const err = 'Koneksi PLC terputus saat evaluasi tahap kumulatif Aggregate.';
    return {
      pasir: { ...cycles.pasir, status: 'ERROR', errorReason: err },
      batu: { ...cycles.batu, status: 'ERROR', errorReason: err },
      dumpedPasir1: 0,
      dumpedPasir2: 0,
      dumpedBatu1: 0,
      dumpedBatu2: 0,
      allocation: allocateSystem2CumulativeStage({ pasir1: 0, pasir2: 0, batu1: 0, batu2: 0 }, safeCap),
      errorReason: err,
    };
  }

  const commitOne = (c: MaterialCycleState, wasDumped: boolean) => {
    if (!wasDumped || c.hasCountedCurrentDump || c.totalTarget <= 0 || c.status === 'COMPLETED' || c.status === 'IDLE') {
      return { next: { ...c }, s1: 0, s2: 0 };
    }
    const dumpedWeight = Math.max(0, round1(c.weightBeforeDump - Math.max(0, c.lastWeightAfterDump)));
    const rawSubSum = c.sub1BeforeDump + c.sub2BeforeDump;
    let s1 = 0;
    let s2 = 0;
    if (c.totalSub2Target <= 0) {
      s1 = dumpedWeight;
      s2 = 0;
    } else if (rawSubSum > 0) {
      const ratio = dumpedWeight / rawSubSum;
      s1 = round1(c.sub1BeforeDump * ratio);
      s2 = Math.max(0, round1(dumpedWeight - s1));
    } else {
      const ratio1 = c.currentStageTarget > 0 ? c.currentStageSub1Target / c.currentStageTarget : 1;
      s1 = round1(dumpedWeight * ratio1);
      s2 = Math.max(0, round1(dumpedWeight - s1));
    }
    const accDumped = round1(c.accumulatedDumped + dumpedWeight);
    const accSub1 = round1(c.accumulatedSub1 + s1);
    const accSub2 = round1(c.accumulatedSub2 + s2);
    const remTotal = Math.max(0, round1(c.totalTarget - accDumped));

    return {
      next: {
        ...c,
        accumulatedDumped: accDumped,
        accumulatedSub1: accSub1,
        accumulatedSub2: accSub2,
        remainingTarget: remTotal,
        hasCountedCurrentDump: true,
        hasDumpedCurrentWeigh: true,
        weightBeforeDump: 0,
        sub1BeforeDump: 0,
        sub2BeforeDump: 0,
      },
      s1,
      s2,
    };
  };

  const committedP = commitOne(cycles.pasir, dumpedMask.pasir);
  const committedB = commitOne(cycles.batu, dumpedMask.batu);

  const pNextBase = committedP.next;
  const bNextBase = committedB.next;

  // Sisa masing-masing sub-material (abaikan residu <= toleransi timbang agar tidak loop mikro)
  const pDoneByTol = pNextBase.totalTarget <= 0 || pNextBase.remainingTarget <= pNextBase.weighTolerance;
  const bDoneByTol = bNextBase.totalTarget <= 0 || bNextBase.remainingTarget <= bNextBase.weighTolerance;

  const remP1 = pDoneByTol
    ? 0
    : pNextBase.totalSub2Target <= 0
      ? pNextBase.remainingTarget
      : Math.max(0, round1(pNextBase.totalSub1Target - pNextBase.accumulatedSub1));
  const remP2 = pDoneByTol || pNextBase.totalSub2Target <= 0
    ? 0
    : Math.max(0, round1(pNextBase.remainingTarget - remP1));

  const remB1 = bDoneByTol
    ? 0
    : bNextBase.totalSub2Target <= 0
      ? bNextBase.remainingTarget
      : Math.max(0, round1(bNextBase.totalSub1Target - bNextBase.accumulatedSub1));
  const remB2 = bDoneByTol || bNextBase.totalSub2Target <= 0
    ? 0
    : Math.max(0, round1(bNextBase.remainingTarget - remB1));

  const allocation = allocateSystem2CumulativeStage(
    { pasir1: remP1, pasir2: remP2, batu1: remB1, batu2: remB2 },
    safeCap
  );

  // Safety guard batas tahap maksimal
  const nextStageNum = Math.max(pNextBase.stageIndex, bNextBase.stageIndex) + 1;
  const maxAllowedStages = Math.max(pNextBase.maxStages, bNextBase.maxStages);
  if (allocation.stageTotal > 0 && nextStageNum > maxAllowedStages) {
    const err = `Batas maksimum tahap kumulatif Aggregate (${maxAllowedStages}) terlampaui. Proses dihentikan demi keselamatan.`;
    return {
      pasir: { ...pNextBase, status: 'ERROR', errorReason: err },
      batu: { ...bNextBase, status: 'ERROR', errorReason: err },
      dumpedPasir1: committedP.s1,
      dumpedPasir2: committedP.s2,
      dumpedBatu1: committedB.s1,
      dumpedBatu2: committedB.s2,
      allocation,
      errorReason: err,
    };
  }

  const finalPasir: MaterialCycleState =
    allocation.stagePasir > 0
      ? {
          ...pNextBase,
          status: 'WEIGHING',
          stageIndex: nextStageNum,
          currentStageTarget: allocation.stagePasir,
          currentStageSub1Target: allocation.stagePasir1,
          currentStageSub2Target: allocation.stagePasir2,
          hasDumpedCurrentWeigh: false,
          hasCountedCurrentDump: false,
          dumpElapsedMs: 0,
          doorCloseElapsedMs: 0,
          doorCloseSettleMs: 0,
          scaleZeroElapsedMs: 0,
          scaleZeroSettleMs: 0,
          errorReason: null,
        }
      : {
          ...pNextBase,
          status: 'COMPLETED',
          remainingTarget: 0,
          currentStageTarget: 0,
          currentStageSub1Target: 0,
          currentStageSub2Target: 0,
          errorReason: null,
        };

  const finalBatu: MaterialCycleState =
    allocation.stageBatu > 0
      ? {
          ...bNextBase,
          status: 'WEIGHING',
          stageIndex: nextStageNum,
          currentStageTarget: allocation.stageBatu,
          currentStageSub1Target: allocation.stageBatu1,
          currentStageSub2Target: allocation.stageBatu2,
          hasDumpedCurrentWeigh: false,
          hasCountedCurrentDump: false,
          dumpElapsedMs: 0,
          doorCloseElapsedMs: 0,
          doorCloseSettleMs: 0,
          scaleZeroElapsedMs: 0,
          scaleZeroSettleMs: 0,
          errorReason: null,
        }
      : bDoneByTol
        ? {
            ...bNextBase,
            status: 'COMPLETED',
            remainingTarget: 0,
            currentStageTarget: 0,
            currentStageSub1Target: 0,
            currentStageSub2Target: 0,
            errorReason: null,
          }
        : {
            ...bNextBase,
            status: 'IDLE',
            currentStageTarget: 0,
            currentStageSub1Target: 0,
            currentStageSub2Target: 0,
            errorReason: null,
          };

  return {
    pasir: finalPasir,
    batu: finalBatu,
    dumpedPasir1: committedP.s1,
    dumpedPasir2: committedP.s2,
    dumpedBatu1: committedB.s1,
    dumpedBatu2: committedB.s2,
    allocation,
    errorReason: null,
  };
}
