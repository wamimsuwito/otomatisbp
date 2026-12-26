import type { CloudLivePlantDoc, LiveMirrorPayload } from '../../lib/cloudMonitoring';
import type { PlantCctvCameras, RegisteredBpUnit } from '../../lib/commandCenterRegistry';
import type { LiveMirrorRemoteMeta } from '../../lib/remoteCommandProtocol';

export type CommandCenterPlantStatus =
  | 'ALARM'
  | 'PRODUKSI'
  | 'PAUSE'
  | 'STANDBY'
  | 'OFFLINE';

export interface CommandCenterPlantView {
  docId: string;
  branchName: string;
  branchPrefix: string;
  bpNumber: number;
  bpCodeFull: string;
  bpLabel: string;
  bpFullName: string;
  mixerCapacityM3: number;
  siloCount: number;
  cameras: PlantCctvCameras;
  notes: string;
  isRegistered: boolean;
  isLiveConnected: boolean;
  isSimulated?: boolean;
  visualStatus: CommandCenterPlantStatus;
  todayVolumeM3: number;
  currentMixingVolumeM3: number;
  todayBatchCount: number;
  currentConcreteGrade: string;
  activeOperatorName: string;
  lastUpdatedMillis: number;
  live: LiveMirrorPayload | null;
  remote: LiveMirrorRemoteMeta | null;
  remoteControlEnabled: boolean;
  remoteLockOperator: string;
  siloTotalKg: number;
  siloDetails: Array<{ siloNumber: number; stockKg: number }>;
  alarmMessage: string;
}

export function parseLiveMirrorSafe(raw?: string): LiveMirrorPayload | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.scales || !parsed.devices) {
      return null;
    }
    return parsed as LiveMirrorPayload;
  } catch {
    return null;
  }
}

export function parseSilosFromDailyJson(raw?: string): Array<{ siloNumber: number; stockKg: number }> {
  if (!raw || typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.silos)) {
      return parsed.silos.map((s: any, idx: number) => ({
        siloNumber: Number(s?.siloNumber) || idx + 1,
        stockKg: Math.max(0, Math.round(Number(s?.stockKg) || 0)),
      }));
    }
  } catch {
    // ignore
  }
  return [];
}

export function resolveVisualStatus(
  cloudDoc: CloudLivePlantDoc | null,
  live: LiveMirrorPayload | null,
  nowMs: number
): CommandCenterPlantStatus {
  if (!cloudDoc) return 'OFFLINE';
  if (cloudDoc.lastUpdatedMillis > 0 && nowMs - cloudDoc.lastUpdatedMillis > 120_000) {
    return 'OFFLINE';
  }
  const alarmMsg = String(live?.remote?.alarmMessage || '').trim();
  if (alarmMsg) return 'ALARM';
  if (live) {
    if (live.isRunning && live.isPaused) return 'PAUSE';
    if (live.isRunning) return 'PRODUKSI';
    return 'STANDBY';
  }
  return cloudDoc.status === 'ACTIVE' ? 'PRODUKSI' : 'STANDBY';
}

export function formatRelativeAge(lastUpdatedMillis: number, nowMs: number): string {
  if (!lastUpdatedMillis) return 'Belum pernah terhubung';
  const diffSec = Math.max(0, Math.floor((nowMs - lastUpdatedMillis) / 1000));
  if (diffSec <= 4) return 'Live';
  if (diffSec < 60) return `${diffSec} dtk lalu`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins} mnt lalu`;
  const hrs = Math.floor(mins / 60);
  return `${hrs} jam lalu`;
}

export function buildSimulatedMultiBranchLiveDocs(registry: RegisteredBpUnit[]): CloudLivePlantDoc[] {
  const now = Date.now();
  const sampleRecipes = [
    { id: 'K175', name: 'K175' },
    { id: 'K225', name: 'K225' },
    { id: 'K250', name: 'K250' },
    { id: 'K300', name: 'K300' },
    { id: 'K350', name: 'K350' },
    { id: 'FS45', name: 'FS45' },
  ];

  // Pilih beberapa unit unggulan dari beberapa cabang agar simulasi terasa realistis lintas cabang
  const activeTargets = new Set<string>([
    'BAUNGOKI__BNG-BP1',
    'BAUNGOKI__BNG-BP2',
    'PEKANBARU__PKU-BP1',
    'PEKANBARU__PKU-BP2',
    'PALEMBANG__PLG-BP1',
    'DUMAI__DMI-BP1',
  ]);

  const docs: CloudLivePlantDoc[] = [];
  for (const unit of registry) {
    if (!activeTargets.has(unit.docId)) continue;
    const isBaung1 = unit.docId === 'BAUNGOKI__BNG-BP1';
    const isPku1 = unit.docId === 'PEKANBARU__PKU-BP1';
    const isPlg1 = unit.docId === 'PALEMBANG__PLG-BP1';
    const isRunning = isBaung1 || isPku1;
    const isLocalOnly = unit.docId === 'PEKANBARU__PKU-BP2';

    const live: LiveMirrorPayload = {
      v: 2,
      updatedAt: now,
      isRunning,
      isPaused: false,
      productionState: isBaung1 ? 'MIXING' : isPku1 ? 'WEIGHING' : 'STANDBY',
      operationMode: 'SIMULASI',
      batchingMode: 'AUTO',
      recipeName: isBaung1 ? 'K250' : isPku1 ? 'K300' : 'K225',
      volume: isBaung1 ? 3.5 : isPku1 ? 3.0 : 0,
      slump: '12±2',
      currentCycle: isRunning ? 1 : 0,
      totalCycles: isBaung1 ? 2 : isPku1 ? 2 : 0,
      mixingCountdown: isBaung1 ? 14 : 0,
      pelanggan: isBaung1 ? 'PT OKI PULP & PAPER' : isPku1 ? 'PT HUTAMA KARYA' : '',
      lokasi: isBaung1 ? 'BAUNG - OKI' : isPku1 ? 'TOL PEKANBARU-DUMAI' : '',
      noKendaraan: isBaung1 ? 'BG 8421 OK' : isPku1 ? 'BM 9102 FU' : '',
      sopir: isBaung1 ? 'HENDRA' : isPku1 ? 'RAHMAT' : '',
      operatorName: isLocalOnly ? 'ANDI SAPUTRA (LOKAL)' : 'PUSAT REMOTE',
      activeSiloSemen: isBaung1 ? 'Silo 3' : 'Silo 1',
      jumlahSilo: unit.siloCount || 4,
      siloWeights: [42100, 35800, 27600, 31400],
      airPressure: isPlg1 ? 56.4 : 86.2,
      ampere: isRunning ? 48.6 : 12.1,
      mixerDoorPercent: 0,
      mixerDoorStateText: 'CLOSED',
      scales: {
        pasir: { actual: isPku1 ? 1420 : 0, target: isPku1 ? 2100 : isBaung1 ? 2450 : 0 },
        batu: { actual: isPku1 ? 1890 : 0, target: isPku1 ? 2850 : isBaung1 ? 3325 : 0 },
        semen: { actual: isPku1 ? 780 : 0, target: isPku1 ? 1050 : isBaung1 ? 1225 : 0 },
        air: { actual: isPku1 ? 390 : 0, target: isPku1 ? 495 : isBaung1 ? 560 : 0 },
      },
      devices: {
        mixer: isRunning,
        convBottom: isPku1,
        convUpper: isPku1,
        compressor: true,
        vibrator: false,
        screwSemen: isPku1,
        valveWater: isPku1,
        gatePasirSilo: isPku1,
        gateBatuSilo: isPku1,
        gatePasirHopper: false,
        gateBatuHopper: false,
        gateSemenHopper: false,
        gateWaterHopper: false,
        waitingHopper: false,
      },
      remote: {
        remoteControlEnabled: !isLocalOnly,
        requireTruckConfirmForDoor: true,
        truckReadyConfirmed: isBaung1,
        allowedActions: {
          allowStartStop: true,
          allowMixerDoor: true,
          allowMoisture: true,
          allowSiloSwitch: true,
          allowManualOutput: true,
        },
        activeLock: null,
        alarmMessage: isPlg1 ? 'TEKANAN ANGIN KOMPRESOR < 60 PSI — PERIKSA KOMPRESOR' : '',
        pendingTicketingCount: isBaung1 ? 2 : 0,
        moisture: { enabled: false, pasir: 0, batu: 0, air: 0 },
        mixerCapacityM3: unit.mixerCapacityM3 || 3.5,
        availableRecipes: sampleRecipes,
        lastAck: null,
      },
    };

    docs.push({
      docId: unit.docId,
      branchName: unit.branchName,
      bpCodeFull: unit.bpCodeFull,
      bpLabel: unit.bpLabel,
      bpFullName: unit.bpFullName,
      productionDate: new Date(now + 7 * 3600000).toISOString().slice(0, 10),
      todayVolumeM3: isBaung1 ? 84.5 : isPku1 ? 112.0 : isPlg1 ? 45.0 : 28.0,
      currentMixingVolumeM3: isRunning ? live.volume : 0,
      todayBatchCount: isBaung1 ? 26 : isPku1 ? 34 : isPlg1 ? 14 : 9,
      currentConcreteGrade: isRunning ? live.recipeName : '',
      activeOperatorName: live.operatorName || '',
      status: isRunning ? 'ACTIVE' : 'IDLE',
      lastUpdatedMillis: now,
      liveMirrorJson: JSON.stringify(live),
      remoteControlEnabled: !isLocalOnly,
      remoteLockOperator: '',
    });
  }
  return docs;
}
