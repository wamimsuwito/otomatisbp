export type AutoMaterialCycleStatus =
  | 'IDLE'
  | 'WEIGHING'
  | 'WEIGHT_REACHED'
  | 'DUMPING'
  | 'WAITING_DOOR_CLOSED'
  | 'WAITING_SCALE_ZERO'
  | 'CHECKING_REMAINING_TARGET'
  | 'COMPLETED'
  | 'ERROR';

export interface MaterialCycleState {
  material: 'pasir' | 'batu';
  status: AutoMaterialCycleStatus;
  totalTarget: number;
  totalSub1Target: number;
  totalSub2Target: number;
  scaleCapacity: number;
  accumulatedDumped: number;
  accumulatedSub1: number;
  accumulatedSub2: number;
  remainingTarget: number;
  currentStageTarget: number;
  currentStageSub1Target: number;
  currentStageSub2Target: number;
  stageIndex: number;
  stageTotalEstimate: number;
  hasDumpedCurrentWeigh: boolean;
  hasCountedCurrentDump: boolean;
  weightBeforeDump: number;
  sub1BeforeDump: number;
  sub2BeforeDump: number;
  lastWeightAfterDump: number;
  dumpElapsedMs: number;
  doorCloseElapsedMs: number;
  doorCloseSettleMs: number;
  scaleZeroElapsedMs: number;
  scaleZeroSettleMs: number;
  zeroTolerance: number;
  weighTolerance: number;
  maxStages: number;
  errorReason: string | null;
}

export interface CreateMaterialCycleOptions {
  material: 'pasir' | 'batu';
  totalTarget: number;
  totalSub1Target?: number;
  totalSub2Target?: number;
  scaleCapacity: number;
  zeroTolerance?: number;
  weighTolerance?: number;
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

export function calculateRemainingTarget(totalTarget: number, accumulatedDumped: number): number {
  return Math.max(0, round1(totalTarget - accumulatedDumped));
}

export function calculateNextWeighTarget(remainingTarget: number, scaleCapacity: number): number {
  if (remainingTarget <= 0) return 0;
  const safeCap = Math.max(1, scaleCapacity);
  return round1(Math.min(safeCap, remainingTarget));
}

export function createMaterialCycleState(opts: CreateMaterialCycleOptions): MaterialCycleState {
  const totalTarget = Math.max(0, round1(opts.totalTarget));
  const sub1 = Math.min(totalTarget, Math.max(0, round1(opts.totalSub1Target ?? totalTarget)));
  const sub2 = Math.max(0, round1(opts.totalSub2Target ?? (totalTarget - sub1)));
  const scaleCapacity = Math.max(1, opts.scaleCapacity);
  const zeroTolerance = Math.max(0, opts.zeroTolerance ?? 20);
  const weighTolerance = Math.max(0, opts.weighTolerance ?? 10);
  const stageTotalEstimate = totalTarget > 0 ? Math.max(1, Math.ceil(totalTarget / scaleCapacity)) : 1;
  const maxStages = stageTotalEstimate + 6;

  if (totalTarget <= 0) {
    return {
      material: opts.material,
      status: 'COMPLETED',
      totalTarget: 0,
      totalSub1Target: 0,
      totalSub2Target: 0,
      scaleCapacity,
      accumulatedDumped: 0,
      accumulatedSub1: 0,
      accumulatedSub2: 0,
      remainingTarget: 0,
      currentStageTarget: 0,
      currentStageSub1Target: 0,
      currentStageSub2Target: 0,
      stageIndex: 1,
      stageTotalEstimate: 1,
      hasDumpedCurrentWeigh: false,
      hasCountedCurrentDump: false,
      weightBeforeDump: 0,
      sub1BeforeDump: 0,
      sub2BeforeDump: 0,
      lastWeightAfterDump: 0,
      dumpElapsedMs: 0,
      doorCloseElapsedMs: 0,
      doorCloseSettleMs: 0,
      scaleZeroElapsedMs: 0,
      scaleZeroSettleMs: 0,
      zeroTolerance,
      weighTolerance,
      maxStages,
      errorReason: null,
    };
  }

  const firstStageTarget = calculateNextWeighTarget(totalTarget, scaleCapacity);
  const firstSub1 = sub2 <= 0 ? firstStageTarget : Math.min(firstStageTarget, sub1);
  const firstSub2 = sub2 <= 0 ? 0 : Math.max(0, round1(firstStageTarget - firstSub1));

  return {
    material: opts.material,
    status: 'WEIGHING',
    totalTarget,
    totalSub1Target: sub1,
    totalSub2Target: sub2,
    scaleCapacity,
    accumulatedDumped: 0,
    accumulatedSub1: 0,
    accumulatedSub2: 0,
    remainingTarget: totalTarget,
    currentStageTarget: firstStageTarget,
    currentStageSub1Target: firstSub1,
    currentStageSub2Target: firstSub2,
    stageIndex: 1,
    stageTotalEstimate,
    hasDumpedCurrentWeigh: false,
    hasCountedCurrentDump: false,
    weightBeforeDump: 0,
    sub1BeforeDump: 0,
    sub2BeforeDump: 0,
    lastWeightAfterDump: 0,
    dumpElapsedMs: 0,
    doorCloseElapsedMs: 0,
    doorCloseSettleMs: 0,
    scaleZeroElapsedMs: 0,
    scaleZeroSettleMs: 0,
    zeroTolerance,
    weighTolerance,
    maxStages,
    errorReason: null,
  };
}

export function markMaterialWeightReached(
  state: MaterialCycleState,
  actualTotal: number,
  actualSub1: number,
  actualSub2: number
): MaterialCycleState {
  if (state.status !== 'WEIGHING') return state;
  const safeActual = Math.max(0, round1(actualTotal));
  const safeSub1 = state.totalSub2Target <= 0 ? safeActual : Math.min(safeActual, Math.max(0, round1(actualSub1)));
  const safeSub2 = state.totalSub2Target <= 0 ? 0 : Math.max(0, round1(actualSub2 > 0 ? actualSub2 : safeActual - safeSub1));
  return {
    ...state,
    status: 'WEIGHT_REACHED',
    hasDumpedCurrentWeigh: false,
    hasCountedCurrentDump: false,
    weightBeforeDump: safeActual,
    sub1BeforeDump: safeSub1,
    sub2BeforeDump: safeSub2,
    dumpElapsedMs: 0,
    doorCloseElapsedMs: 0,
    doorCloseSettleMs: 0,
    scaleZeroElapsedMs: 0,
    scaleZeroSettleMs: 0,
  };
}

export function beginMaterialDumping(
  state: MaterialCycleState,
  isPlcConnected: boolean
): MaterialCycleState {
  if (!isPlcConnected) {
    return failMaterialCycle(
      state,
      `Gangguan komunikasi PLC saat akan memulai dumping ${state.material.toUpperCase()}.`
    );
  }
  if (state.status !== 'WEIGHT_REACHED' || state.hasDumpedCurrentWeigh) {
    return state;
  }
  return {
    ...state,
    status: 'DUMPING',
    hasDumpedCurrentWeigh: true,
    dumpElapsedMs: 0,
  };
}

export function finishMaterialDumping(state: MaterialCycleState): MaterialCycleState {
  if (state.status !== 'DUMPING') return state;
  return {
    ...state,
    status: 'WAITING_DOOR_CLOSED',
    doorCloseElapsedMs: 0,
    doorCloseSettleMs: 0,
  };
}

export interface DoorClosedCheckInput {
  doorRelayOpen: boolean;
  hardwareDoorClosedSensor: boolean | null;
  isPlcConnected: boolean;
  timeoutMs?: number;
  settleMs?: number;
}

export function stepWaitingDoorClosed(
  state: MaterialCycleState,
  dtMs: number,
  input: DoorClosedCheckInput
): MaterialCycleState {
  if (state.status !== 'WAITING_DOOR_CLOSED') return state;

  if (!input.isPlcConnected) {
    return failMaterialCycle(
      state,
      `Koneksi PLC terputus saat menunggu konfirmasi pintu dumping ${state.material.toUpperCase()} tertutup.`
    );
  }

  const timeoutMs = input.timeoutMs ?? 12000;
  const settleMs = input.settleMs ?? 500;
  const nextElapsed = state.doorCloseElapsedMs + dtMs;

  const isHardwareConfirmed =
    input.hardwareDoorClosedSensor === null ? true : input.hardwareDoorClosedSensor === true;
  const isDoorClosedNow = !input.doorRelayOpen && isHardwareConfirmed;

  if (isDoorClosedNow) {
    const nextSettle = state.doorCloseSettleMs + dtMs;
    if (nextSettle >= settleMs) {
      return {
        ...state,
        status: 'WAITING_SCALE_ZERO',
        doorCloseElapsedMs: nextElapsed,
        doorCloseSettleMs: nextSettle,
        scaleZeroElapsedMs: 0,
        scaleZeroSettleMs: 0,
      };
    }
    return {
      ...state,
      doorCloseElapsedMs: nextElapsed,
      doorCloseSettleMs: nextSettle,
    };
  }

  if (nextElapsed >= timeoutMs) {
    return failMaterialCycle(
      state,
      `Pintu dumping ${state.material.toUpperCase()} tidak mengonfirmasi tertutup dalam ${(timeoutMs / 1000).toFixed(0)} detik.`
    );
  }

  return {
    ...state,
    doorCloseElapsedMs: nextElapsed,
    doorCloseSettleMs: 0,
  };
}

export interface ScaleZeroCheckInput {
  liveWeight: number;
  isPlcConnected: boolean;
  timeoutMs?: number;
  settleMs?: number;
}

export function stepWaitingScaleZero(
  state: MaterialCycleState,
  dtMs: number,
  input: ScaleZeroCheckInput
): MaterialCycleState {
  if (state.status !== 'WAITING_SCALE_ZERO') return state;

  if (!input.isPlcConnected) {
    return failMaterialCycle(
      state,
      `Koneksi PLC terputus saat verifikasi berat nol timbangan ${state.material.toUpperCase()}.`
    );
  }

  const timeoutMs = input.timeoutMs ?? 15000;
  const settleMs = input.settleMs ?? 400;
  const nextElapsed = state.scaleZeroElapsedMs + dtMs;

  if (input.liveWeight <= state.zeroTolerance) {
    const nextSettle = state.scaleZeroSettleMs + dtMs;
    if (nextSettle >= settleMs) {
      return {
        ...state,
        status: 'CHECKING_REMAINING_TARGET',
        scaleZeroElapsedMs: nextElapsed,
        scaleZeroSettleMs: nextSettle,
        lastWeightAfterDump: Math.max(0, round1(input.liveWeight)),
      };
    }
    return {
      ...state,
      scaleZeroElapsedMs: nextElapsed,
      scaleZeroSettleMs: nextSettle,
    };
  }

  if (nextElapsed >= timeoutMs) {
    return failMaterialCycle(
      state,
      `Timbangan ${state.material.toUpperCase()} tidak kembali ke nol (${round1(input.liveWeight)} kg > toleransi ${state.zeroTolerance} kg) dalam ${(timeoutMs / 1000).toFixed(0)} detik.`
    );
  }

  return {
    ...state,
    scaleZeroElapsedMs: nextElapsed,
    scaleZeroSettleMs: 0,
  };
}

export function evaluateRemainingTarget(
  state: MaterialCycleState,
  isPlcConnected: boolean
): MaterialCycleState {
  if (state.status !== 'CHECKING_REMAINING_TARGET') return state;

  if (!isPlcConnected) {
    return failMaterialCycle(
      state,
      `Koneksi PLC terputus sebelum memulai penimbangan ulang ${state.material.toUpperCase()}.`
    );
  }

  if (state.hasCountedCurrentDump) {
    return state;
  }

  const dumpedTotal = Math.max(0, round1(state.weightBeforeDump - state.lastWeightAfterDump));
  if (state.currentStageTarget > 0 && dumpedTotal <= 0) {
    return failMaterialCycle(
      state,
      `Penurunan berat dumping ${state.material.toUpperCase()} terbaca 0 kg (sebelum: ${state.weightBeforeDump} kg, sesudah: ${state.lastWeightAfterDump} kg). Proses dihentikan untuk mencegah pengulangan tanpa material.`
    );
  }
  let dumpedSub1 = state.sub1BeforeDump;
  let dumpedSub2 = state.sub2BeforeDump;
  const subSum = dumpedSub1 + dumpedSub2;
  if (subSum > 0 && Math.abs(subSum - dumpedTotal) > 0.1) {
    const ratio = dumpedTotal / subSum;
    dumpedSub1 = round1(dumpedSub1 * ratio);
    dumpedSub2 = Math.max(0, round1(dumpedTotal - dumpedSub1));
  } else if (subSum <= 0) {
    dumpedSub1 = dumpedTotal;
    dumpedSub2 = 0;
  }

  const nextAccumulated = round1(state.accumulatedDumped + dumpedTotal);
  const nextAccumSub1 = round1(state.accumulatedSub1 + dumpedSub1);
  const nextAccumSub2 = round1(state.accumulatedSub2 + dumpedSub2);
  let nextRemaining = calculateRemainingTarget(state.totalTarget, nextAccumulated);

  // If this stage was ALREADY the final stage (remaining at stage start <= scaleCapacity)
  // and dumped weight satisfied stage target within weigh/zero tolerance, complete cleanly without tiny residual loop.
  const wasFinalStageAttempt = state.remainingTarget <= state.scaleCapacity;
  const toleranceMargin = Math.max(state.weighTolerance, state.zeroTolerance, 1);
  if (
    wasFinalStageAttempt &&
    dumpedTotal > 0 &&
    nextRemaining > 0 &&
    nextRemaining <= toleranceMargin
  ) {
    nextRemaining = 0;
  }

  if (nextRemaining <= 0) {
    return {
      ...state,
      status: 'COMPLETED',
      accumulatedDumped: nextAccumulated,
      accumulatedSub1: nextAccumSub1,
      accumulatedSub2: nextAccumSub2,
      remainingTarget: 0,
      currentStageTarget: 0,
      currentStageSub1Target: 0,
      currentStageSub2Target: 0,
      hasCountedCurrentDump: true,
      hasDumpedCurrentWeigh: false,
    };
  }

  if (state.stageIndex >= state.maxStages) {
    return failMaterialCycle(
      state,
      `Batas maksimum siklus penimbangan ${state.material.toUpperCase()} terlampaui (${state.maxStages} tahap). Kemungkinan gangguan penimbangan/sensor.`
    );
  }

  const nextStageTarget = calculateNextWeighTarget(nextRemaining, state.scaleCapacity);
  const remSub1 = Math.max(0, round1(state.totalSub1Target - nextAccumSub1));
  const nextSub1Target = state.totalSub2Target <= 0 ? nextStageTarget : Math.min(nextStageTarget, remSub1);
  const nextSub2Target = state.totalSub2Target <= 0 ? 0 : Math.max(0, round1(nextStageTarget - nextSub1Target));

  return {
    ...state,
    status: 'WEIGHING',
    accumulatedDumped: nextAccumulated,
    accumulatedSub1: nextAccumSub1,
    accumulatedSub2: nextAccumSub2,
    remainingTarget: nextRemaining,
    currentStageTarget: nextStageTarget,
    currentStageSub1Target: nextSub1Target,
    currentStageSub2Target: nextSub2Target,
    stageIndex: state.stageIndex + 1,
    hasCountedCurrentDump: true,
    hasDumpedCurrentWeigh: false,
    weightBeforeDump: 0,
    sub1BeforeDump: 0,
    sub2BeforeDump: 0,
    lastWeightAfterDump: 0,
    dumpElapsedMs: 0,
    doorCloseElapsedMs: 0,
    doorCloseSettleMs: 0,
    scaleZeroElapsedMs: 0,
    scaleZeroSettleMs: 0,
  };
}

export function failMaterialCycle(state: MaterialCycleState, reason: string): MaterialCycleState {
  return {
    ...state,
    status: 'ERROR',
    errorReason: reason,
  };
}
