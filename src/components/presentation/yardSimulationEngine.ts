// Engine simulasi real-time untuk Presentasi Animasi Lapangan Batching Plant
// Koordinat logis kanvas: 1920 x 1080 (Full HD 16:9) — siap direkam langsung ke video
import type {
  HmiPresentationLivePayload,
  PresentationPlantSlot,
} from '../../lib/presentationLiveBridge';

export const WORLD_W = 1920;
export const WORLD_H = 1080;

// Jeda minimal truk setelah keluar dari area loading sebelum boleh masuk kembali ke area parkir (kondisi nyata lapangan)
export const MIN_TRUCK_RETURN_DELAY_SEC = 120;

export type PlantPhase =
  | 'IDLE'
  | 'PRE_START'
  | 'WAITING_TRUCK'
  | 'WAITING_RFID'
  | 'LOADING'
  | 'TICKET_PRINT'
  | 'COOLDOWN';

export interface Point2D {
  x: number;
  y: number;
}

export interface BatchingPlantSim {
  id: 'BP#1' | 'BP#2' | 'BP#3';
  index: number;
  x: number; // Center X of plant pad
  y: number; // Top anchor Y of silo deck
  bayX: number; // Stop X of truck hopper directly under chute
  bayY: number; // Lane Y for truck loading
  kioskX: number; // RFID Reader pedestal X (driver cab side)
  kioskY: number; // RFID Reader pedestal Y
  siloLevels: number[]; // 6 silos (0..1)
  phase: PlantPhase;
  phaseElapsed: number;
  phaseDuration: number;
  mixProgress: number; // 0..1
  loadProgress: number; // 0..1
  conveyorOffset: number;
  drumAngle: number;
  orderCode: string;
  recipeName: string;
  orderVolume: number;
  orderSlump: string;
  orderSource: 'TELEGRAM' | 'TICKETING' | 'HMI';
  assignedTruckId: number | null;
  rfidVerified: boolean;
  rfidPulse: number; // 0..1 ring animation
  ticketPopupProgress: number; // 0..1
  hornPulse: number; // 0..1
  driverVisible: boolean;
  driverProgress: number; // 0 = inside cab, 1 = tapping reader
  driverTapping: boolean;
  tripsCompleted: number;
  volumeCompleted: number;
  lastDriverName: string;
  lastTruckPlate: string;
  massLabel?: string; // e.g. "TRUK 1/9 • 50 m³"
  liveConnected?: boolean;
  liveLastLogId?: string | null;
  liveRfidWasVerified?: boolean;
  liveCurrentTruckKey?: string;
  liveTicketReleased?: boolean;
  lastManualTapMs?: number;
}

export type TruckState =
  | 'PARKED'
  | 'TO_BAY'
  | 'AT_BAY'
  | 'EXITING'
  | 'ON_DELIVERY'
  | 'RETURNING';

export interface TruckSim {
  id: number;
  slotIndex: number; // 0..14
  plate: string;
  driverName: string;
  cabColor: string;
  drumStripeColor: string;
  state: TruckState;
  assignedPlantId: 'BP#1' | 'BP#2' | 'BP#3' | null;
  x: number;
  y: number;
  angle: number; // radians
  speed: number;
  drumAngle: number;
  drumSpinning: boolean;
  fillLevel: number; // 0..1
  path: Point2D[];
  pathDist: number;
  headlightsOn: boolean;
  rfidHighlight: number; // 0..1 glow
  orderVolume: number;
  recipeName: string;
  awayRemainingSec: number; // Sisa waktu truk di luar proyek sebelum kembali ke parkiran (>= 120 dtk)
}

export interface ParticleSim {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  kind: 'concrete' | 'dust' | 'spark';
}

export interface SimEventLog {
  id: number;
  timeText: string;
  plantId: string;
  text: string;
  accent: 'cyan' | 'amber' | 'emerald' | 'sky';
}

export interface WheelLoaderSim {
  x: number;
  y: number;
  angle: number;
  t: number; // animation cycle
  bucketLoad: number; // 0..1
  targetYard: 'PASIR' | 'BATU';
}

export interface YardSimulationState {
  simTime: number;
  speedMultiplier: 1 | 2 | 3;
  plants: BatchingPlantSim[];
  trucks: TruckSim[];
  particles: ParticleSim[];
  loader: WheelLoaderSim;
  events: SimEventLog[];
  nextEventId: number;
  totalTrips: number;
  totalVolumeM3: number;
  sandStockM3: number;
  stoneStockM3: number;
  activeCaption: string;
  activeCaptionAccent: 'cyan' | 'amber' | 'emerald' | 'sky';
  nextSlotCursor: number; // round-robin queue dispatch
  focusMode: 'ALL' | 'RFID';
  controlMode: 'DEMO' | 'LIVE_HMI';
  liveSnapshots: Partial<Record<PresentationPlantSlot, HmiPresentationLivePayload>>;
  liveLastSeenMs: Partial<Record<PresentationPlantSlot, number>>;
}

// Koordinat 15 slot parkir antrean truck mixer (1 baris miring rapi seperti lapangan nyata)
export const PARKING_SLOTS: Array<{ x: number; y: number; angle: number }> = (() => {
  const slots: Array<{ x: number; y: number; angle: number }> = [];
  const startX = 768;
  const pitchX = 72;
  const baseY = 776;
  const angle = -Math.PI * 0.34; // Miring menghadap atas-kanan menuju jalur loading
  for (let i = 0; i < 15; i++) {
    slots.push({
      x: startX + i * pitchX,
      y: baseY,
      angle,
    });
  }
  return slots;
})();

// Jalur utama:
// - Loading Bay Lane: y = 414 (truk melaju maju di bawah corong terbuka sehingga seluruh badan & drum truk terlihat jelas)
// - Approach Lane: y = 492 (truk dari parkiran menuju sisi kiri loading bay)
// - Exit Lane: y = 548 (truk keluar lurus ke kanan menuju proyek)
// - Bottom Perimeter Road: y = 1018 (truk kembali dari gerbang kiri / melaju ke gerbang kanan)
export const LOADING_BAY_Y = 414;
export const APPROACH_LANE_Y = 492;
export const EXIT_LANE_Y = 548;
export const QUEUE_AISLE_Y = 640;
export const PERIMETER_ROAD_Y = 1018;

const DRIVER_PROFILES: Array<{ plate: string; driverName: string; cab: string; stripe: string }> = [
  { plate: 'BM 8421 FRP', driverName: 'Budi Santoso', cab: '#f8fafc', stripe: '#0284c7' },
  { plate: 'BM 8814 FRP', driverName: 'Andi Saputra', cab: '#f1f5f9', stripe: '#0d9488' },
  { plate: 'BM 9032 FRP', driverName: 'Hendra Wijaya', cab: '#ffffff', stripe: '#2563eb' },
  { plate: 'BM 8765 FRP', driverName: 'Slamet Riyadi', cab: '#fef3c7', stripe: '#d97706' },
  { plate: 'BM 9120 FRP', driverName: 'Dedi Kurniawan', cab: '#f8fafc', stripe: '#0284c7' },
  { plate: 'BM 8540 FRP', driverName: 'Rizal Pratama', cab: '#e2e8f0', stripe: '#1d4ed8' },
  { plate: 'BM 9204 FRP', driverName: 'Agus Setiawan', cab: '#f8fafc', stripe: '#059669' },
  { plate: 'BM 8639 FRP', driverName: 'Eko Prasetyo', cab: '#fef9c3', stripe: '#ca8a04' },
  { plate: 'BM 9348 FRP', driverName: 'Wawan Hidayat', cab: '#f8fafc', stripe: '#0284c7' },
  { plate: 'BM 8911 FRP', driverName: 'Yudi Hartono', cab: '#f1f5f9', stripe: '#0f766e' },
  { plate: 'BM 9415 FRP', driverName: 'Fajar Nugroho', cab: '#ffffff', stripe: '#2563eb' },
  { plate: 'BM 8722 FRP', driverName: 'Taufik Rahman', cab: '#f8fafc', stripe: '#0284c7' },
  { plate: 'BM 9507 FRP', driverName: 'Irfan Hakim', cab: '#e2e8f0', stripe: '#4f46e5' },
  { plate: 'BM 8695 FRP', driverName: 'Riko Gunawan', cab: '#f8fafc', stripe: '#059669' },
  { plate: 'BM 9682 FRP', driverName: 'Joko Susilo', cab: '#f8fafc', stripe: '#0284c7' },
];

const SAMPLE_ORDERS: Array<{ recipe: string; vol: number; slump: string; source: 'TELEGRAM' | 'TICKETING' }> = [
  { recipe: 'K-225', vol: 6, slump: '10 ± 2', source: 'TELEGRAM' },
  { recipe: 'K-300', vol: 7, slump: '12 ± 2', source: 'TICKETING' },
  { recipe: 'K-250', vol: 6, slump: '12 ± 2', source: 'TELEGRAM' },
  { recipe: 'K-350', vol: 5.5, slump: '10 ± 2', source: 'TICKETING' },
  { recipe: 'FC-25', vol: 6, slump: '12 ± 2', source: 'TELEGRAM' },
  { recipe: 'K-175', vol: 7, slump: '10 ± 2', source: 'TICKETING' },
];

function makeTimeText(simTime: number): string {
  const baseSec = 8 * 3600 + Math.floor(simTime * 3);
  const h = String(Math.floor(baseSec / 3600) % 24).padStart(2, '0');
  const m = String(Math.floor((baseSec % 3600) / 60)).padStart(2, '0');
  const s = String(baseSec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function pushEvent(
  state: YardSimulationState,
  plantId: string,
  text: string,
  accent: SimEventLog['accent']
): void {
  state.events.unshift({
    id: state.nextEventId++,
    timeText: makeTimeText(state.simTime),
    plantId,
    text,
    accent,
  });
  if (state.events.length > 5) {
    state.events.length = 5;
  }
}

function computePathLength(pts: Point2D[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  return len;
}

function samplePath(pts: Point2D[], dist: number): { x: number; y: number; angle: number; done: boolean } {
  if (pts.length === 0) return { x: 0, y: 0, angle: 0, done: true };
  if (pts.length === 1) return { x: pts[0].x, y: pts[0].y, angle: 0, done: true };
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const segLen = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (acc + segLen >= dist || i === pts.length - 1) {
      const t = segLen > 0.001 ? Math.min(1, Math.max(0, (dist - acc) / segLen)) : 1;
      const x = pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t;
      const y = pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t;
      const angle = Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x);
      return { x, y, angle, done: dist >= computePathLength(pts) };
    }
    acc += segLen;
  }
  const last = pts[pts.length - 1];
  const prev = pts[pts.length - 2];
  return {
    x: last.x,
    y: last.y,
    angle: Math.atan2(last.y - prev.y, last.x - prev.x),
    done: true,
  };
}

function smoothAngle(current: number, target: number, alpha: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.min(1, alpha);
}

function buildApproachPath(slotIndex: number, plant: BatchingPlantSim): Point2D[] {
  const slot = PARKING_SLOTS[slotIndex];
  const pullOutX = slot.x + Math.cos(slot.angle) * 68;
  const pullOutY = QUEUE_AISLE_Y;
  const entryX = Math.max(76, plant.bayX - 155);

  // Truk keluar maju dari slot parkir, menyusuri jalur masuk, lalu masuk maju ke bawah corong loading bay
  return [
    { x: slot.x, y: slot.y },
    { x: pullOutX, y: pullOutY },
    { x: Math.min(pullOutX, entryX + 20), y: pullOutY },
    { x: entryX, y: APPROACH_LANE_Y },
    { x: entryX + 24, y: LOADING_BAY_Y },
    { x: plant.bayX, y: LOADING_BAY_Y },
  ];
}

function buildExitPath(plant: BatchingPlantSim): Point2D[] {
  // Truk langsung maju lurus keluar dari bawah corong lalu menyatu ke jalur keluar kanan
  const mergeX = Math.min(WORLD_W - 60, plant.bayX + 165);
  return [
    { x: plant.bayX, y: LOADING_BAY_Y },
    { x: mergeX - 45, y: LOADING_BAY_Y },
    { x: mergeX, y: EXIT_LANE_Y },
    { x: WORLD_W + 130, y: EXIT_LANE_Y },
  ];
}

function buildReturnPath(slotIndex: number): Point2D[] {
  const slot = PARKING_SLOTS[slotIndex];
  const approachX = Math.max(710, slot.x - 105);
  const backY = slot.y + 115;
  return [
    { x: -130, y: PERIMETER_ROAD_Y },
    { x: approachX, y: PERIMETER_ROAD_Y },
    { x: approachX, y: backY },
    { x: slot.x - 24, y: slot.y + 52 },
    { x: slot.x, y: slot.y },
  ];
}

export function createInitialYardState(): YardSimulationState {
  const plants: BatchingPlantSim[] = [
    {
      id: 'BP#1',
      index: 0,
      x: 340,
      y: 120,
      bayX: 382,
      bayY: LOADING_BAY_Y,
      kioskX: 434,
      kioskY: 456,
      siloLevels: [0.84, 0.72, 0.91, 0.65, 0.78, 0.88],
      phase: 'IDLE',
      phaseElapsed: 0,
      phaseDuration: 1.1,
      mixProgress: 0,
      loadProgress: 0,
      conveyorOffset: 0,
      drumAngle: 0,
      orderCode: 'ORD-101',
      recipeName: 'K-225',
      orderVolume: 6,
      orderSlump: '10 ± 2',
      orderSource: 'TELEGRAM',
      assignedTruckId: null,
      rfidVerified: false,
      rfidPulse: 0,
      ticketPopupProgress: 0,
      hornPulse: 0,
      driverVisible: false,
      driverProgress: 0,
      driverTapping: false,
      tripsCompleted: 14,
      volumeCompleted: 86,
      lastDriverName: 'Budi Santoso',
      lastTruckPlate: 'BM 8421 FRP',
    },
    {
      id: 'BP#2',
      index: 1,
      x: 960,
      y: 120,
      bayX: 1002,
      bayY: LOADING_BAY_Y,
      kioskX: 1054,
      kioskY: 456,
      siloLevels: [0.76, 0.89, 0.61, 0.82, 0.94, 0.7],
      phase: 'IDLE',
      phaseElapsed: 0,
      phaseDuration: 3.6,
      mixProgress: 0,
      loadProgress: 0,
      conveyorOffset: 0,
      drumAngle: 0,
      orderCode: 'ORD-202',
      recipeName: 'K-300',
      orderVolume: 7,
      orderSlump: '12 ± 2',
      orderSource: 'TICKETING',
      assignedTruckId: null,
      rfidVerified: false,
      rfidPulse: 0,
      ticketPopupProgress: 0,
      hornPulse: 0,
      driverVisible: false,
      driverProgress: 0,
      driverTapping: false,
      tripsCompleted: 11,
      volumeCompleted: 71,
      lastDriverName: 'Andi Saputra',
      lastTruckPlate: 'BM 8814 FRP',
    },
    {
      id: 'BP#3',
      index: 2,
      x: 1580,
      y: 120,
      bayX: 1622,
      bayY: LOADING_BAY_Y,
      kioskX: 1674,
      kioskY: 456,
      siloLevels: [0.9, 0.58, 0.81, 0.74, 0.68, 0.86],
      phase: 'IDLE',
      phaseElapsed: 0,
      phaseDuration: 6.2,
      mixProgress: 0,
      loadProgress: 0,
      conveyorOffset: 0,
      drumAngle: 0,
      orderCode: 'ORD-303',
      recipeName: 'K-250',
      orderVolume: 6,
      orderSlump: '12 ± 2',
      orderSource: 'TELEGRAM',
      assignedTruckId: null,
      rfidVerified: false,
      rfidPulse: 0,
      ticketPopupProgress: 0,
      hornPulse: 0,
      driverVisible: false,
      driverProgress: 0,
      driverTapping: false,
      tripsCompleted: 12,
      volumeCompleted: 74,
      lastDriverName: 'Hendra Wijaya',
      lastTruckPlate: 'BM 9032 FRP',
    },
  ];

  const trucks: TruckSim[] = PARKING_SLOTS.map((slot, idx) => {
    const profile = DRIVER_PROFILES[idx % DRIVER_PROFILES.length];
    return {
      id: idx + 1,
      slotIndex: idx,
      plate: profile.plate,
      driverName: profile.driverName,
      cabColor: profile.cab,
      drumStripeColor: profile.stripe,
      state: 'PARKED',
      assignedPlantId: null,
      x: slot.x,
      y: slot.y,
      angle: slot.angle,
      speed: 0,
      drumAngle: idx * 0.7,
      drumSpinning: false,
      fillLevel: 0,
      path: [],
      pathDist: 0,
      headlightsOn: false,
      rfidHighlight: 0,
      orderVolume: 6,
      recipeName: 'K-225',
      awayRemainingSec: 0,
    };
  });

  const state: YardSimulationState = {
    simTime: 0,
    speedMultiplier: 1,
    plants,
    trucks,
    particles: [],
    loader: {
      x: 240,
      y: 805,
      angle: -Math.PI * 0.45,
      t: 0,
      bucketLoad: 0.7,
      targetYard: 'PASIR',
    },
    events: [],
    nextEventId: 1,
    totalTrips: 37,
    totalVolumeM3: 231,
    sandStockM3: 1420,
    stoneStockM3: 1680,
    activeCaption: 'Tampak atas 3 unit Batching Plant (BP#1, BP#2, BP#3) beroperasi otomatis tanpa operator lokal dengan antrean 15 truck mixer.',
    activeCaptionAccent: 'cyan',
    nextSlotCursor: 0,
    focusMode: 'ALL',
    controlMode: 'DEMO',
    liveSnapshots: {},
    liveLastSeenMs: {},
  };

  pushEvent(state, 'SISTEM', 'Mode otomatis tanpa operator aktif di BP#1, BP#2, BP#3', 'cyan');
  pushEvent(state, 'ANTREAN', '15 Truck Mixer siaga di area parkir antrean', 'sky');
  return state;
}

/**
 * Reset seluruh plant ke status SIAGA bersih saat beralih ke Mode Live HMI
 */
export function resetYardForLiveMode(state: YardSimulationState): YardSimulationState {
  const fresh = createInitialYardState();
  fresh.controlMode = 'LIVE_HMI';
  fresh.speedMultiplier = state.speedMultiplier;
  fresh.totalTrips = 0;
  fresh.totalVolumeM3 = 0;
  fresh.events = [];
  fresh.activeCaption = 'Mode Live HMI aktif — menunggu perintah produksi dari HMI (mis. Produksi Masal 50 m³ di BP#1).';
  fresh.activeCaptionAccent = 'cyan';
  fresh.plants.forEach((p) => {
    p.phase = 'IDLE';
    p.phaseElapsed = 0;
    p.phaseDuration = 999999;
    p.tripsCompleted = 0;
    p.volumeCompleted = 0;
    p.liveConnected = false;
    p.liveLastLogId = null;
    p.liveRfidWasVerified = false;
    p.liveCurrentTruckKey = '';
    p.liveTicketReleased = false;
    p.massLabel = '';
  });
  pushEvent(fresh, 'LIVE', 'Menunggu sinyal real-time dari aplikasi HMI…', 'cyan');
  return fresh;
}

function dispatchTruckForLivePlant(state: YardSimulationState, plant: BatchingPlantSim): TruckSim | null {
  let truck = plant.assignedTruckId
    ? state.trucks.find((t) => t.id === plant.assignedTruckId) || null
    : null;
  if (truck && (truck.state === 'TO_BAY' || truck.state === 'AT_BAY')) {
    return truck;
  }

  truck = pickNextParkedTruck(state);
  if (!truck) {
    // Hanya izinkan truk yang sudah selesai kembali (bukan yang masih dalam jeda minimal 2 menit di proyek)
    truck = state.trucks.find((t) => t.state === 'RETURNING') || null;
  }
  if (!truck) return null;

  plant.assignedTruckId = truck.id;
  truck.state = 'TO_BAY';
  truck.assignedPlantId = plant.id;
  truck.path = buildApproachPath(truck.slotIndex, plant);
  truck.pathDist = 0;
  truck.speed = 260;
  truck.headlightsOn = true;
  truck.fillLevel = 0;
  truck.drumSpinning = true;
  truck.rfidHighlight = 0;
  return truck;
}

function releaseTruckFromLivePlant(plant: BatchingPlantSim, state: YardSimulationState): void {
  if (!plant.assignedTruckId) return;
  const truck = state.trucks.find((t) => t.id === plant.assignedTruckId);
  if (truck && truck.state === 'AT_BAY') {
    truck.state = 'EXITING';
    truck.path = buildExitPath(plant);
    truck.pathDist = 0;
    truck.speed = 230;
    truck.assignedPlantId = null;
    truck.rfidHighlight = 0;
  } else if (truck && truck.state === 'TO_BAY') {
    // Jika dibatalkan saat masih di jalan menuju bay, keluar halus dari posisi sekarang tanpa melompat melintasi loading bay
    truck.state = 'EXITING';
    truck.path = [
      { x: truck.x, y: truck.y },
      { x: truck.x + 60, y: EXIT_LANE_Y },
      { x: WORLD_W + 130, y: EXIT_LANE_Y },
    ];
    truck.pathDist = 0;
    truck.speed = 230;
    truck.assignedPlantId = null;
    truck.rfidHighlight = 0;
  }
  plant.assignedTruckId = null;
  // Reset status RFID agar truk ke-2, ke-3, dst. langsung bisa tap RFID begitu masuk!
  plant.rfidVerified = false;
  plant.liveRfidWasVerified = false;
  plant.driverVisible = false;
  plant.driverTapping = false;
  plant.lastManualTapMs = 0;
}

/**
 * Terapkan telemetry real-time dari HMI ke BP#1 / BP#2 / BP#3 pada animasi lapangan.
 * Mendukung alur penuh produksi masal: truk 1 masuk -> tap RFID -> loading -> tiket tercetak -> truk 1 keluar -> truk 2 masuk otomatis!
 */
export function applyHmiLivePayloadToYard(
  state: YardSimulationState,
  payload: HmiPresentationLivePayload
): void {
  const plant = state.plants.find((p) => p.id === payload.plantSlot);
  if (!plant) return;

  state.liveSnapshots[payload.plantSlot] = payload;
  state.liveLastSeenMs[payload.plantSlot] = Date.now();
  plant.liveConnected = true;

  // Update visual silo level dari berat asli silo HMI (asumsi kapasitas 120.000 kg / silo)
  if (Array.isArray(payload.siloWeights) && payload.siloWeights.length > 0) {
    for (let i = 0; i < Math.min(6, payload.siloWeights.length); i++) {
      const kg = Number(payload.siloWeights[i]) || 0;
      plant.siloLevels[i] = Math.min(1, Math.max(0.05, kg / 120000));
    }
  }

  if (state.controlMode !== 'LIVE_HMI') return;

  const isActiveOrder =
    payload.phase === 'PRE_START' ||
    payload.phase === 'MIXING' ||
    payload.phase === 'WAITING_RFID' ||
    payload.phase === 'LOADING' ||
    payload.phase === 'TICKET_PRINT';

  // Deteksi pergantian truk pada Produksi Masal (mis. Truk 1 -> Truk 2)
  const incomingTruckKey = payload.massInfo
    ? `MASS-${payload.massInfo.truckIndex}-${payload.massInfo.totalTrucks}-${payload.massInfo.totalVolume}`
    : isActiveOrder
    ? `SINGLE-${payload.recipeName}-${payload.volume}`
    : '';

  if (
    incomingTruckKey &&
    plant.liveCurrentTruckKey &&
    incomingTruckKey !== plant.liveCurrentTruckKey &&
    plant.assignedTruckId !== null &&
    payload.phase !== 'TICKET_PRINT'
  ) {
    // Truk sebelumnya sudah selesai dan produksi masal lanjut ke truk berikutnya -> berangkatkan truk lama & panggil truk baru!
    releaseTruckFromLivePlant(plant, state);
    plant.rfidVerified = false;
    plant.liveRfidWasVerified = false;
    plant.driverVisible = false;
    plant.driverTapping = false;
    plant.lastManualTapMs = 0;
  }
  plant.liveCurrentTruckKey = incomingTruckKey;

  plant.recipeName = payload.recipeName || plant.recipeName || 'K-225';
  plant.orderVolume = payload.volume > 0 ? payload.volume : plant.orderVolume;
  plant.orderSlump = payload.slump || plant.orderSlump || '10 ± 2';
  plant.orderSource = payload.orderSource;
  plant.massLabel = payload.massInfo
    ? `TRUK ${payload.massInfo.truckIndex + 1}/${payload.massInfo.totalTrucks} • TOTAL ${payload.massInfo.totalVolume} m³`
    : '';

  if (payload.driverName) plant.lastDriverName = payload.driverName;
  if (payload.truckPlate) plant.lastTruckPlate = payload.truckPlate;

  if (payload.phase === 'IDLE') {
    if (plant.phase === 'TICKET_PRINT' && plant.phaseElapsed < 2.4 && plant.assignedTruckId !== null) {
      // Beri waktu klakson selesai & pop-up tiket terlihat sebelum truk keluar
      return;
    }
    if (plant.assignedTruckId !== null) {
      releaseTruckFromLivePlant(plant, state);
    }
    plant.phase = 'IDLE';
    plant.driverVisible = false;
    plant.driverTapping = false;
    plant.hornPulse = 0;
    plant.rfidVerified = false;
    plant.liveRfidWasVerified = false;
    plant.liveTicketReleased = false;
    plant.ticketPopupProgress = 0;
    plant.mixProgress = 0;
    plant.loadProgress = 0;
    return;
  }

  // Jangan kirim truk baru selama masih berada di sisa waktu broadcast TICKET_PRINT truk sebelumnya!
  // (Mencegah bug truk B langsung dipanggil lalu seketika disuruh keluar 16ms kemudian sebelum order B benar-benar mulai)
  if (payload.phase === 'TICKET_PRINT' && plant.liveTicketReleased) {
    return;
  }
  if (payload.phase !== 'TICKET_PRINT') {
    plant.liveTicketReleased = false;
  }

  // Pastikan truk selalu dikirim ke bay saat ada order aktif dari HMI
  const truck =
    payload.phase === 'TICKET_PRINT' && !plant.assignedTruckId
      ? null
      : dispatchTruckForLivePlant(state, plant);
  if (truck) {
    if (payload.truckPlate) truck.plate = payload.truckPlate;
    if (payload.driverName) truck.driverName = payload.driverName;
    truck.orderVolume = plant.orderVolume;
    truck.recipeName = plant.recipeName;
  }

  // Deteksi event tiket baru tercetak
  if (
    payload.lastCompletedLogId &&
    plant.liveLastLogId !== null &&
    payload.lastCompletedLogId !== plant.liveLastLogId
  ) {
    plant.tripsCompleted += 1;
    plant.volumeCompleted = Math.round((plant.volumeCompleted + plant.orderVolume) * 10) / 10;
    state.totalTrips += 1;
    state.totalVolumeM3 = Math.round((state.totalVolumeM3 + plant.orderVolume) * 10) / 10;
    state.sandStockM3 = Math.max(200, Math.round((state.sandStockM3 - plant.orderVolume * 0.52) * 10) / 10);
    state.stoneStockM3 = Math.max(200, Math.round((state.stoneStockM3 - plant.orderVolume * 0.68) * 10) / 10);
    pushEvent(
      state,
      plant.id,
      `LIVE: Selesai & cetak tiket (${plant.lastTruckPlate || 'Truk'} • ${plant.orderVolume} m³)`,
      'emerald'
    );
  }
  plant.liveLastLogId = payload.lastCompletedLogId;

  // Sinkronkan status tap RFID nyata dari HMI (baik true maupun reset false untuk truk berikutnya)
  if (payload.rfidVerified && !plant.liveRfidWasVerified) {
    plant.liveRfidWasVerified = true;
    plant.rfidVerified = true;
    plant.rfidPulse = 1;
    plant.driverVisible = true;
    plant.driverProgress = 1;
    plant.driverTapping = true;
    if (truck) truck.rfidHighlight = 1;
    pushEvent(
      state,
      plant.id,
      `LIVE RFID VALID ✓ ${plant.lastTruckPlate || 'Armada'} (${plant.lastDriverName || 'Sopir'})`,
      'emerald'
    );
    state.activeCaption = `[LIVE HMI] Kartu RFID terverifikasi di ${plant.id}! (${plant.lastTruckPlate || 'Truk'} — ${plant.lastDriverName || 'Sopir'}).`;
    state.activeCaptionAccent = 'emerald';
  } else if (!payload.rfidVerified) {
    const msSinceManualTap = Date.now() - (plant.lastManualTapMs || 0);
    if (msSinceManualTap > 1500) {
      plant.rfidVerified = false;
      plant.liveRfidWasVerified = false;
    }
  }

  if (payload.phase === 'PRE_START') {
    if (plant.phase !== 'PRE_START') {
      pushEvent(
        state,
        plant.id,
        `LIVE: Order ${payload.orderSource} ${plant.recipeName} (${plant.massLabel || `${plant.orderVolume} m³`})`,
        'amber'
      );
      state.activeCaption = `[LIVE HMI] ${plant.id} menerima order ${plant.massLabel || `${plant.orderVolume} m³`} (${plant.recipeName}) — truk keluar dari antrean.`;
      state.activeCaptionAccent = 'amber';
    }
    plant.phase = 'PRE_START';
    plant.mixProgress = payload.mixProgress;
    plant.driverVisible = false;
  } else if (payload.phase === 'MIXING') {
    plant.phase = truck && truck.state !== 'AT_BAY' ? 'WAITING_TRUCK' : 'PRE_START';
    plant.mixProgress = payload.mixProgress;
    if (payload.rfidVerified) {
      plant.phase = 'LOADING';
      plant.driverVisible = false;
      plant.loadProgress = Math.max(0.05, payload.loadProgress);
      plant.mixProgress = Math.max(0.65, payload.mixProgress);
      state.activeCaption = `[LIVE HMI] ${plant.id} sedang mixing ${plant.recipeName} ${plant.massLabel ? `(${plant.massLabel})` : `(${plant.orderVolume} m³)`} — RFID sudah terverifikasi.`;
      state.activeCaptionAccent = 'cyan';
    } else if (truck?.state === 'AT_BAY') {
      // Tetap di PRE_START (bukan WAITING_RFID) selama proses mixing belum selesai supaya alarm panggilan tidak bunyi prematur,
      // namun tombol Konfirmasi Tap RFID tetap aktif & bisa diklik kapan saja untuk pra-konfirmasi!
      plant.phase = 'PRE_START';
      plant.driverVisible = true;
      plant.driverProgress = Math.min(1, plant.driverProgress + 0.15);
      state.activeCaption = `[LIVE HMI] ${truck.plate} sudah tiba di ${plant.id} — silakan Tap Kartu RFID sekarang agar otomatis discharge saat mixing selesai.`;
      state.activeCaptionAccent = 'amber';
    }
  } else if (payload.phase === 'WAITING_RFID') {
    if (plant.phase !== 'WAITING_RFID') {
      pushEvent(state, plant.id, `LIVE: ${plant.id} menunggu sopir tap kartu RFID`, 'amber');
      state.activeCaption = `[LIVE HMI] ${plant.id} menunggu sopir menempelkan kartu RFID di tiang reader (Dumping-1 tertahan aman).`;
      state.activeCaptionAccent = 'amber';
    }
    plant.phase = 'WAITING_RFID';
    plant.mixProgress = payload.mixProgress;
    plant.driverVisible = true;
    plant.rfidVerified = false;
    plant.driverTapping = false;
  } else if (payload.phase === 'LOADING') {
    if (plant.phase !== 'LOADING') {
      pushEvent(state, plant.id, `LIVE: Corong ${plant.id} menuang beton ke ${truck?.plate || 'truk'}`, 'cyan');
      state.activeCaption = `[LIVE HMI] Corong ${plant.id} membuka! Beton tercurah ke drum mixer ${truck?.plate || ''} ${plant.massLabel ? `(${plant.massLabel})` : ''}.`;
      state.activeCaptionAccent = 'cyan';
    }
    plant.phase = 'LOADING';
    plant.mixProgress = 1;
    plant.loadProgress = Math.max(0.1, payload.loadProgress);
    plant.driverVisible = false;
    plant.driverTapping = false;
    if (truck) {
      truck.fillLevel = plant.loadProgress;
      truck.drumSpinning = true;
      truck.rfidHighlight = 0.85;
    }
  } else if (payload.phase === 'TICKET_PRINT') {
    const enteringTicket = plant.phase !== 'TICKET_PRINT';
    plant.phase = 'TICKET_PRINT';
    if (enteringTicket) {
      plant.phaseElapsed = 0;
      plant.hornPulse = 0.05;
      pushEvent(
        state,
        plant.id,
        `KLAKSON SELESAI! ${truck?.plate || 'Truk'} keluar & jeda kembali min. 2 menit`,
        'emerald'
      );
    }
    plant.ticketPopupProgress = 1;
    plant.loadProgress = 1;
    plant.mixProgress = 1;
    plant.driverVisible = false;
    if (truck) truck.fillLevel = 1;
    state.activeCaption = `[LIVE HMI] Siklus mixing selesai & klakson berbunyi! ${truck?.plate || 'Truk'} keluar dari ${plant.id}, antrean berikutnya siap masuk.`;
    state.activeCaptionAccent = 'emerald';
  }
}

export function triggerManualRfidTap(
  state: YardSimulationState,
  plantId: 'BP#1' | 'BP#2' | 'BP#3'
): { driverName: string; truckPlate: string } | null {
  const plant = state.plants.find((p) => p.id === plantId);
  if (!plant) return null;

  const truck = plant.assignedTruckId
    ? state.trucks.find((t) => t.id === plant.assignedTruckId) || null
    : null;

  const driverName = truck?.driverName || plant.lastDriverName || 'Sopir Armada';
  const truckPlate = truck?.plate || plant.lastTruckPlate || 'ARMADA';

  plant.driverVisible = true;
  plant.driverProgress = 1;
  plant.driverTapping = true;
  plant.rfidVerified = true;
  plant.rfidPulse = 1;
  plant.hornPulse = 0;
  plant.lastManualTapMs = Date.now();
  if (truck) {
    truck.rfidHighlight = 1;
  }

  if (state.controlMode === 'LIVE_HMI') {
    pushEvent(
      state,
      plant.id,
      `TAP RFID (Presentasi) → kirim konfirmasi ke HMI ${plant.id}`,
      'emerald'
    );
    state.activeCaption = `[LIVE HMI] Kartu RFID ditap dari layar presentasi! Sinyal konfirmasi dikirim ke HMI ${plant.id} (${truckPlate} — ${driverName}).`;
    state.activeCaptionAccent = 'emerald';
  } else {
    if (plant.phase === 'WAITING_RFID') {
      plant.phaseElapsed = Math.max(plant.phaseElapsed, 4.95);
    } else if (plant.phase === 'WAITING_TRUCK' || plant.phase === 'PRE_START') {
      if (truck && truck.state === 'AT_BAY') {
        plant.phase = 'WAITING_RFID';
        plant.phaseElapsed = 4.95;
      }
      // Jika truk masih berjalan menuju loading bay, tetap lanjut jalan & otomatis langsung LOADING begitu tiba (tanpa alarm panggilan!)
    }
    pushEvent(state, plant.id, `RFID DITERIMA ✓ ${truckPlate} (${driverName})`, 'emerald');
    state.activeCaption = `Kartu RFID ${truckPlate} ditap! Lampu hijau menyala, corong ${plant.id} langsung otomatis discharge saat siap.`;
    state.activeCaptionAccent = 'emerald';
  }

  return { driverName, truckPlate };
}

function pickNextParkedTruck(state: YardSimulationState): TruckSim | null {
  for (let offset = 0; offset < state.trucks.length; offset++) {
    const idx = (state.nextSlotCursor + offset) % state.trucks.length;
    const t = state.trucks[idx];
    if (t.state === 'PARKED') {
      state.nextSlotCursor = (idx + 1) % state.trucks.length;
      return t;
    }
  }
  return null;
}

function assignOrderToPlant(state: YardSimulationState, plant: BatchingPlantSim): void {
  const truck = pickNextParkedTruck(state);
  if (!truck) {
    plant.phaseElapsed = 0;
    plant.phaseDuration = 1.0;
    return;
  }

  const orderIdx = (state.totalTrips + plant.index * 2) % SAMPLE_ORDERS.length;
  const order = SAMPLE_ORDERS[orderIdx];

  plant.orderCode = `${order.source === 'TELEGRAM' ? 'TG' : 'TK'}-${100 + ((state.nextEventId * 7) % 899)}`;
  plant.recipeName = order.recipe;
  plant.orderVolume = order.vol;
  plant.orderSlump = order.slump;
  plant.orderSource = order.source;
  plant.assignedTruckId = truck.id;
  plant.phase = 'PRE_START';
  plant.phaseElapsed = 0;
  plant.phaseDuration = 2.6;
  plant.mixProgress = 0;
  plant.loadProgress = 0;
  plant.rfidVerified = false;
  plant.rfidPulse = 0;
  plant.ticketPopupProgress = 0;
  plant.driverVisible = false;
  plant.driverProgress = 0;
  plant.driverTapping = false;
  plant.lastDriverName = truck.driverName;
  plant.lastTruckPlate = truck.plate;

  truck.state = 'TO_BAY';
  truck.assignedPlantId = plant.id;
  truck.path = buildApproachPath(truck.slotIndex, plant);
  truck.pathDist = 0;
  truck.speed = 190;
  truck.headlightsOn = true;
  truck.fillLevel = 0;
  truck.drumSpinning = true;
  truck.orderVolume = order.vol;
  truck.recipeName = order.recipe;

  pushEvent(
    state,
    plant.id,
    `Order ${order.source}: ${order.recipe} (${order.vol} m³) → Panggil ${truck.plate}`,
    'amber'
  );
  state.activeCaption = `${plant.id} menerima order ${order.source} (${order.recipe} • ${order.vol} m³) → alarm pre-start aktif & ${truck.plate} keluar dari antrean.`;
  state.activeCaptionAccent = 'amber';
}

export function stepYardSimulation(state: YardSimulationState, rawDt: number): void {
  const dt = Math.min(0.05, Math.max(0, rawDt)) * state.speedMultiplier;
  if (dt <= 0) return;

  state.simTime += dt;

  // Gerak Wheel Loader halus di area Stock Yard Pasir & Batu Split
  state.loader.t += dt * 0.42;
  const loaderCycle = state.loader.t % 10;
  if (loaderCycle < 5) {
    state.loader.targetYard = 'PASIR';
    const p = loaderCycle / 5;
    state.loader.x = 225 + Math.sin(p * Math.PI * 2) * 34;
    state.loader.y = 852 + Math.cos(p * Math.PI * 2) * 26;
    state.loader.angle = Math.atan2(
      -Math.sin(p * Math.PI * 2) * 26,
      Math.cos(p * Math.PI * 2) * 34
    );
    state.loader.bucketLoad = 0.35 + 0.65 * Math.abs(Math.sin(p * Math.PI));
  } else {
    state.loader.targetYard = 'BATU';
    const p = (loaderCycle - 5) / 5;
    state.loader.x = 538 + Math.sin(p * Math.PI * 2) * 36;
    state.loader.y = 852 + Math.cos(p * Math.PI * 2) * 26;
    state.loader.angle = Math.atan2(
      -Math.sin(p * Math.PI * 2) * 26,
      Math.cos(p * Math.PI * 2) * 36
    );
    state.loader.bucketLoad = 0.35 + 0.65 * Math.abs(Math.sin(p * Math.PI));
  }

  // Update 3 Batching Plants
  for (const plant of state.plants) {
    plant.phaseElapsed += dt;

    if (plant.phase === 'PRE_START' || plant.phase === 'WAITING_TRUCK' || plant.phase === 'WAITING_RFID' || plant.phase === 'LOADING') {
      plant.conveyorOffset = (plant.conveyorOffset + dt * 62) % 24;
      plant.drumAngle += dt * 3.8;
    } else {
      plant.conveyorOffset = (plant.conveyorOffset + dt * 4) % 24;
    }

    if (plant.rfidPulse > 0) {
      plant.rfidPulse = Math.max(0, plant.rfidPulse - dt * 0.9);
    }

    // Dalam Mode Live HMI, transisi fase dikendalikan langsung oleh HMI — hanya jalankan animasi halus (sopir berjalan, klakson, partikel beton)
    if (state.controlMode === 'LIVE_HMI') {
      const liveTruck = plant.assignedTruckId
        ? state.trucks.find((t) => t.id === plant.assignedTruckId) || null
        : null;

      if (
        plant.phase === 'PRE_START' ||
        plant.phase === 'WAITING_TRUCK' ||
        plant.phase === 'TICKET_PRINT'
      ) {
        plant.hornPulse = (plant.phaseElapsed * 2.2) % 1;
      } else {
        plant.hornPulse = 0;
      }

      // Setelah klakson selesai & tiket tercetak di mode Live HMI, truk otomatis langsung keluar dari loading bay
      // Tandai liveTicketReleased=true agar sisa waktu TICKET_PRINT tidak memanggil truk berikutnya secara prematur
      if (plant.phase === 'TICKET_PRINT' && plant.phaseElapsed >= 2.4 && liveTruck && !plant.liveTicketReleased) {
        plant.liveTicketReleased = true;
        releaseTruckFromLivePlant(plant, state);
      }

      if (plant.phase === 'WAITING_RFID') {
        plant.driverVisible = true;
        if (!plant.rfidVerified) {
          plant.driverProgress = Math.min(1, plant.driverProgress + dt * 1.1);
        }
      } else if (plant.driverTapping && plant.rfidPulse > 0.15) {
        plant.driverVisible = true;
      } else {
        plant.driverVisible = false;
        plant.driverProgress = 0;
      }

      if (plant.phase === 'LOADING' && liveTruck && liveTruck.state === 'AT_BAY') {
        if (Math.random() < 0.65) {
          state.particles.push({
            x: plant.x + (Math.random() - 0.5) * 14,
            y: LOADING_BAY_Y + (Math.random() - 0.5) * 10,
            vx: (Math.random() - 0.5) * 28,
            vy: (Math.random() - 0.5) * 22,
            life: 0,
            maxLife: 0.48 + Math.random() * 0.25,
            size: 3.5 + Math.random() * 3.5,
            color: Math.random() < 0.55 ? 'rgba(148,163,184,0.85)' : 'rgba(226,232,240,0.6)',
            kind: 'concrete',
          });
        }
      }
      continue;
    }

    if (plant.phase === 'IDLE') {
      if (plant.phaseElapsed >= plant.phaseDuration) {
        assignOrderToPlant(state, plant);
      }
      continue;
    }

    const truck = plant.assignedTruckId
      ? state.trucks.find((t) => t.id === plant.assignedTruckId) || null
      : null;

    if (plant.phase === 'PRE_START') {
      plant.hornPulse = (plant.phaseElapsed * 2.2) % 1;
      plant.mixProgress = Math.min(0.45, (plant.phaseElapsed / plant.phaseDuration) * 0.45);
      if (plant.phaseElapsed >= plant.phaseDuration) {
        if (truck && truck.state === 'AT_BAY' && plant.rfidVerified) {
          plant.phase = 'LOADING';
          plant.phaseElapsed = 0;
          plant.phaseDuration = 5.4;
          plant.loadProgress = 0;
          plant.driverVisible = false;
          plant.driverTapping = false;
        } else {
          plant.phase = truck && truck.state === 'AT_BAY' ? 'WAITING_RFID' : 'WAITING_TRUCK';
          plant.phaseElapsed = 0;
        }
        plant.hornPulse = 0;
      }
      continue;
    }

    if (plant.phase === 'WAITING_TRUCK') {
      plant.mixProgress = Math.min(0.88, plant.mixProgress + dt * 0.14);
      plant.hornPulse = (plant.phaseElapsed * 1.4) % 1;
      if (truck && truck.state === 'AT_BAY') {
        plant.hornPulse = 0;
        if (plant.rfidVerified) {
          plant.phase = 'LOADING';
          plant.phaseElapsed = 0;
          plant.phaseDuration = 5.4;
          plant.loadProgress = 0;
          plant.driverVisible = false;
          plant.driverTapping = false;
          pushEvent(state, plant.id, `${truck.plate} tiba (RFID sudah siap) — otomatis loading`, 'cyan');
          state.activeCaption = `${truck.plate} tiba di ${plant.id} dan RFID sudah terverifikasi — langsung menuang beton otomatis!`;
          state.activeCaptionAccent = 'cyan';
        } else {
          plant.phase = 'WAITING_RFID';
          plant.phaseElapsed = 0;
          plant.driverVisible = true;
          plant.driverProgress = 0;
          plant.driverTapping = false;
          pushEvent(state, plant.id, `${truck.plate} tiba di bawah corong — menunggu tap RFID`, 'amber');
          state.activeCaption = `Sopir (${truck.driverName}) turun menghampiri tiang RFID ${plant.id} untuk verifikasi tanpa operator.`;
          state.activeCaptionAccent = 'amber';
        }
      }
      continue;
    }

    if (plant.phase === 'WAITING_RFID') {
      plant.mixProgress = Math.min(1, plant.mixProgress + dt * 0.12);
      plant.driverVisible = true;

      // Sopir berjalan ke tiang RFID -> menunggu panggilan PA -> menempelkan kartu -> verifikasi hijau -> kembali ke kabin
      if (plant.phaseElapsed < 3.6) {
        plant.driverProgress = Math.min(1, plant.phaseElapsed / 1.4);
      } else if (plant.phaseElapsed < 5.3) {
        plant.driverProgress = 1;
        if (!plant.driverTapping) {
          plant.driverTapping = true;
          plant.rfidPulse = 1;
          plant.rfidVerified = true;
          if (truck) truck.rfidHighlight = 1;
          const driverName = truck?.driverName || plant.lastDriverName;
          const plate = truck?.plate || plant.lastTruckPlate;
          pushEvent(state, plant.id, `RFID VALID ✓ ${plate} (${driverName})`, 'emerald');
          state.activeCaption = `Kartu RFID ${truck?.plate || ''} terverifikasi otomatis! Lampu hijau menyala, corong ${plant.id} bersiap menuang beton.`;
          state.activeCaptionAccent = 'emerald';
        } else if (plant.rfidPulse <= 0.15) {
          plant.rfidPulse = 1;
        }
      } else {
        plant.driverProgress = Math.max(0, 1 - (plant.phaseElapsed - 5.3) / 0.9);
        if (plant.phaseElapsed >= 6.25) {
          plant.driverVisible = false;
          plant.driverTapping = false;
          plant.phase = 'LOADING';
          plant.phaseElapsed = 0;
          plant.phaseDuration = 5.4;
          plant.loadProgress = 0;
          pushEvent(state, plant.id, `Mulai loading ${plant.orderVolume} m³ ${plant.recipeName} ke ${truck?.plate || ''}`, 'cyan');
          state.activeCaption = `Loading otomatis berlangsung di ${plant.id}: beton tercurah ke drum mixer ${truck?.plate || ''} sesuai target ${plant.orderVolume} m³.`;
          state.activeCaptionAccent = 'cyan';
        }
      }
      continue;
    }

    if (plant.phase === 'LOADING') {
      plant.mixProgress = 1;
      plant.loadProgress = Math.min(1, plant.phaseElapsed / plant.phaseDuration);
      if (truck) {
        truck.fillLevel = plant.loadProgress;
        truck.drumSpinning = true;
        truck.rfidHighlight = Math.max(0.25, truck.rfidHighlight - dt * 0.2);
      }

      // Kurangi sedikit indikator silo & stok agregat (direset halus bila rendah)
      const activeSiloIdx = plant.index * 2 % 6;
      plant.siloLevels[activeSiloIdx] =
        plant.siloLevels[activeSiloIdx] < 0.28 ? 0.94 : plant.siloLevels[activeSiloIdx] - dt * 0.008;

      // Percikan curahan beton segar langsung di corong masuk hopper drum truk
      if (Math.random() < 0.65 && truck) {
        state.particles.push({
          x: plant.x + (Math.random() - 0.5) * 14,
          y: LOADING_BAY_Y + (Math.random() - 0.5) * 10,
          vx: (Math.random() - 0.5) * 28,
          vy: (Math.random() - 0.5) * 22,
          life: 0,
          maxLife: 0.5 + Math.random() * 0.25,
          size: 3.5 + Math.random() * 3.5,
          color: Math.random() < 0.55 ? 'rgba(148,163,184,0.85)' : 'rgba(226,232,240,0.6)',
          kind: 'concrete',
        });
      }

      if (plant.loadProgress >= 1) {
        plant.phase = 'TICKET_PRINT';
        plant.phaseElapsed = 0;
        plant.phaseDuration = 2.6;
        plant.ticketPopupProgress = 0;
        plant.tripsCompleted += 1;
        plant.volumeCompleted += plant.orderVolume;
        state.totalTrips += 1;
        state.totalVolumeM3 = Math.round((state.totalVolumeM3 + plant.orderVolume) * 10) / 10;
        state.sandStockM3 = state.sandStockM3 < 950 ? 1520 : Math.round((state.sandStockM3 - plant.orderVolume * 0.52) * 10) / 10;
        state.stoneStockM3 = state.stoneStockM3 < 1050 ? 1740 : Math.round((state.stoneStockM3 - plant.orderVolume * 0.68) * 10) / 10;

        pushEvent(
          state,
          plant.id,
          `KLAKSON SELESAI! Bukti Timbang (${truck?.plate || ''} • ${plant.orderVolume} m³)`,
          'emerald'
        );
        state.activeCaption = `Siklus mixing selesai & klakson berbunyi di ${plant.id}! Bukti timbang tercetak, ${truck?.plate || ''} segera keluar menuju proyek.`;
        state.activeCaptionAccent = 'emerald';
      }
      continue;
    }

    if (plant.phase === 'TICKET_PRINT') {
      plant.ticketPopupProgress = Math.min(1, plant.phaseElapsed / 0.65);
      // Bunyikan klakson visual selesai mixing sebelum truk keluar
      plant.hornPulse = (plant.phaseElapsed * 2.4) % 1;
      if (plant.phaseElapsed >= plant.phaseDuration) {
        plant.hornPulse = 0;
        if (truck) {
          truck.state = 'EXITING';
          truck.path = buildExitPath(plant);
          truck.pathDist = 0;
          truck.speed = 215;
          truck.assignedPlantId = null;
          truck.rfidHighlight = 0;
          pushEvent(
            state,
            plant.id,
            `${truck.plate} keluar dari loading (kembali ke parkir min. 2 menit)`,
            'sky'
          );
        }
        plant.assignedTruckId = null;
        plant.phase = 'COOLDOWN';
        plant.phaseElapsed = 0;
        plant.phaseDuration = 1.6;
        plant.rfidVerified = false;
      }
      continue;
    }

    if (plant.phase === 'COOLDOWN') {
      plant.ticketPopupProgress = Math.max(0, 1 - plant.phaseElapsed / 0.8);
      if (plant.phaseElapsed >= plant.phaseDuration) {
        plant.phase = 'IDLE';
        plant.phaseElapsed = 0;
        plant.phaseDuration = 0.8 + Math.random() * 0.9;
      }
    }
  }

  // Update pergerakan 15 Truck Mixer
  for (const truck of state.trucks) {
    if (truck.drumSpinning) {
      truck.drumAngle += dt * (truck.state === 'AT_BAY' ? 3.2 : 2.1);
    }

    if (truck.state === 'PARKED' || truck.state === 'AT_BAY') {
      truck.speed = 0;
      continue;
    }

    // Truk berada di luar area pabrik (mengantar beton ke proyek) minimal 2 menit (120 detik) sebelum masuk kembali ke area parkir
    if (truck.state === 'ON_DELIVERY') {
      truck.speed = 0;
      truck.awayRemainingSec = Math.max(0, truck.awayRemainingSec - dt);
      if (truck.awayRemainingSec <= 0) {
        truck.state = 'RETURNING';
        truck.path = buildReturnPath(truck.slotIndex);
        truck.pathDist = 0;
        truck.speed = 210;
        truck.fillLevel = 0;
        truck.drumSpinning = false;
        truck.headlightsOn = true;
        pushEvent(state, 'YARD', `${truck.plate} kembali dari proyek menuju area parkir`, 'sky');
      }
      continue;
    }

    if (truck.path.length >= 2) {
      truck.pathDist += truck.speed * dt;
      const sample = samplePath(truck.path, truck.pathDist);
      truck.x = sample.x;
      truck.y = sample.y;
      truck.angle = smoothAngle(truck.angle, sample.angle, dt * 8);

      if (sample.done) {
        if (truck.state === 'TO_BAY') {
          truck.state = 'AT_BAY';
          truck.angle = 0; // Menghadap kanan lurus di bawah corong terbuka loading bay
          truck.speed = 0;
        } else if (truck.state === 'EXITING') {
          // Keluar penuh dari area pabrik (pengiriman proyek) — minimal 2 menit kemudian baru kembali masuk parkir
          truck.state = 'ON_DELIVERY';
          truck.awayRemainingSec = MIN_TRUCK_RETURN_DELAY_SEC + (truck.slotIndex % 3) * 15;
          truck.path = [];
          truck.pathDist = 0;
          truck.speed = 0;
          truck.fillLevel = 0;
          truck.drumSpinning = false;
          truck.headlightsOn = false;
        } else if (truck.state === 'RETURNING') {
          const slot = PARKING_SLOTS[truck.slotIndex];
          truck.state = 'PARKED';
          truck.x = slot.x;
          truck.y = slot.y;
          truck.angle = slot.angle;
          truck.speed = 0;
          truck.headlightsOn = false;
        }
      }
    }
  }

  // Update partikel beton & debu halus
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.life >= p.maxLife) {
      state.particles.splice(i, 1);
    }
  }
}
