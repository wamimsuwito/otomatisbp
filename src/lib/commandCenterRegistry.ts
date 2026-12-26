// Master Registry Cabang & Penamaan Unit Batching Plant (BP) untuk FRP Command Center
// Menjaga konsistensi identitas antara HMI Cabang ("Penamaan BP"), Ticketing, Android QC, dan Command Center Kantor Pusat.

import { formatShortBpLabel, sanitizeDocIdSegment } from './cloudMonitoring';

export interface PlantCctvCameras {
  corongTruk: string;   // Kamera 1: Corong loading truk mixer (wajib untuk safety buka pintu mixer)
  binAgregat: string;   // Kamera 2: Bin agregat & area wheel loader
  konveyor: string;     // Kamera 3: Belt konveyor & timbangan
  mixerPanel: string;   // Kamera 4: Area mixer / panel utama
}

export interface RegisteredBpUnit {
  docId: string;            // Kunci unik Firestore: "${BRANCH_SEG}__${BPCODE_SEG}"
  branchName: string;       // Contoh: "BAUNG - OKI", "PEKANBARU"
  branchPrefix: string;     // Contoh: "BNG", "PKU", "PLG"
  bpNumber: number;         // 1, 2, 3, ...
  bpCodeFull: string;       // Contoh: "BNG-BP#1", "PKU-BP#2"
  bpLabel: string;          // 4 karakter terakhir: "BP#1", "BP#2"
  bpFullName: string;       // Contoh: "BATCHING PLANT BP-01 BAUNG - OKI"
  mixerCapacityM3: number;  // Kapasitas maksimal mixer (default 3.5 m3)
  siloCount: number;        // Jumlah silo semen (default 4)
  cameras: PlantCctvCameras;
  notes?: string;
  autoDiscovered?: boolean; // True jika otomatis ditemukan dari Cloud plant_live_status
  updatedAtMs: number;
}

export interface BranchPresetDefinition {
  branchName: string;
  prefix: string;
  region: string;
  defaultBpCount: number;
  aliases: string[];
}

export const FRP_BRANCH_CATALOG: BranchPresetDefinition[] = [
  {
    branchName: 'PEKANBARU',
    prefix: 'PKU',
    region: 'Riau',
    defaultBpCount: 2,
    aliases: ['PKU', 'PEKANBARU', 'PEKANBARU HQ', 'RIAU'],
  },
  {
    branchName: 'BAUNG - OKI',
    prefix: 'BNG',
    region: 'Sumatera Selatan',
    defaultBpCount: 3,
    aliases: ['BAUNG', 'BAUNG OKI', 'BAUNG - OKI', 'BAUNG-OKI', 'BNG', 'OKI'],
  },
  {
    branchName: 'PALEMBANG',
    prefix: 'PLG',
    region: 'Sumatera Selatan',
    defaultBpCount: 2,
    aliases: ['PALEMBANG', 'PLG', 'PLB'],
  },
  {
    branchName: 'DUMAI',
    prefix: 'DMI',
    region: 'Riau',
    defaultBpCount: 2,
    aliases: ['DUMAI', 'DMI'],
  },
  {
    branchName: 'DURI',
    prefix: 'DRI',
    region: 'Riau',
    defaultBpCount: 2,
    aliases: ['DURI', 'DRI'],
  },
  {
    branchName: 'JAMBI',
    prefix: 'JMB',
    region: 'Jambi',
    defaultBpCount: 2,
    aliases: ['JAMBI', 'JMB'],
  },
  {
    branchName: 'MEDAN',
    prefix: 'MDN',
    region: 'Sumatera Utara',
    defaultBpCount: 2,
    aliases: ['MEDAN', 'MDN'],
  },
  {
    branchName: 'PADANG',
    prefix: 'PDG',
    region: 'Sumatera Barat',
    defaultBpCount: 1,
    aliases: ['PADANG', 'PDG'],
  },
  {
    branchName: 'BATAM',
    prefix: 'BTM',
    region: 'Kepulauan Riau',
    defaultBpCount: 1,
    aliases: ['BATAM', 'BTM'],
  },
];

export const COMMAND_CENTER_REGISTRY_STORAGE_KEY = 'frp_command_center_registry_v1';

export function normalizeBranchKey(raw: string | null | undefined): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '');
}

export function resolveCanonicalBranchName(raw: string | null | undefined): string {
  const trimmed = String(raw || '').trim().replace(/\s+/g, ' ').toUpperCase();
  if (!trimmed) return 'PEKANBARU';
  const key = normalizeBranchKey(trimmed);
  for (const preset of FRP_BRANCH_CATALOG) {
    if (normalizeBranchKey(preset.branchName) === key) {
      return preset.branchName;
    }
    if (preset.aliases.some((a) => normalizeBranchKey(a) === key)) {
      return preset.branchName;
    }
  }
  return trimmed;
}

export function resolveBranchPrefix(branchName: string): string {
  const canonical = resolveCanonicalBranchName(branchName);
  const matched = FRP_BRANCH_CATALOG.find(
    (b) => normalizeBranchKey(b.branchName) === normalizeBranchKey(canonical)
  );
  if (matched) return matched.prefix;

  const alpha = canonical.replace(/[^A-Z0-9]/g, '');
  if (alpha.length >= 3) return alpha.slice(0, 3);
  return (alpha || 'FRP').padEnd(3, 'X');
}

export function extractBpNumber(bpCodeOrLabel: string): number {
  const match = String(bpCodeOrLabel || '').match(/(\d+)/);
  if (!match) return 1;
  const num = parseInt(match[1], 10);
  return Number.isFinite(num) && num >= 1 ? num : 1;
}

export function buildStandardBpNaming(branchName: string, bpNumber: number): {
  branchName: string;
  branchPrefix: string;
  bpCodeFull: string;
  bpLabel: string;
  bpFullName: string;
  plantId: string;
  docId: string;
} {
  const cleanBranch = String(branchName || 'PEKANBARU').trim().replace(/\s+/g, ' ').toUpperCase();
  const safeNum = Math.max(1, Math.min(99, Math.floor(Number(bpNumber) || 1)));
  const prefix = resolveBranchPrefix(cleanBranch);
  const bpCodeFull = `${prefix}-BP#${safeNum}`;
  const bpLabel = formatShortBpLabel(bpCodeFull);
  const paddedNum = String(safeNum).padStart(2, '0');
  const bpFullName = `BATCHING PLANT BP-${paddedNum} ${prefix}`;
  const plantId = `${prefix}${paddedNum}`;
  const docId = buildPlantDocId(cleanBranch, bpCodeFull);

  return {
    branchName: cleanBranch,
    branchPrefix: prefix,
    bpCodeFull,
    bpLabel,
    bpFullName,
    plantId,
    docId,
  };
}

export function buildPlantDocId(branchName: string, bpCodeFull: string): string {
  const branchSeg = sanitizeDocIdSegment(branchName, 'CABANG');
  const codeSeg = sanitizeDocIdSegment(bpCodeFull, 'BP1');
  return `${branchSeg}__${codeSeg}`;
}

export function createEmptyCameras(): PlantCctvCameras {
  return {
    corongTruk: '',
    binAgregat: '',
    konveyor: '',
    mixerPanel: '',
  };
}

export function buildDefaultFrpRegistry(): RegisteredBpUnit[] {
  const now = Date.now();
  const units: RegisteredBpUnit[] = [];
  for (const branch of FRP_BRANCH_CATALOG) {
    for (let num = 1; num <= branch.defaultBpCount; num++) {
      const naming = buildStandardBpNaming(branch.branchName, num);
      units.push({
        docId: naming.docId,
        branchName: naming.branchName,
        branchPrefix: naming.branchPrefix,
        bpNumber: num,
        bpCodeFull: naming.bpCodeFull,
        bpLabel: naming.bpLabel,
        bpFullName: naming.bpFullName,
        mixerCapacityM3: 3.5,
        siloCount: 4,
        cameras: createEmptyCameras(),
        notes: `Wilayah ${branch.region}`,
        autoDiscovered: false,
        updatedAtMs: now,
      });
    }
  }
  return units;
}

export function sanitizeRegisteredBpUnit(raw: any): RegisteredBpUnit | null {
  if (!raw || typeof raw !== 'object') return null;
  const branchName = String(raw.branchName || '').trim().replace(/\s+/g, ' ').toUpperCase();
  const bpCodeFull = String(raw.bpCodeFull || '').trim().toUpperCase();
  if (!branchName || !bpCodeFull) return null;

  const bpNumber = Math.max(1, Math.min(99, Math.floor(Number(raw.bpNumber) || extractBpNumber(bpCodeFull))));
  const branchPrefix = String(raw.branchPrefix || resolveBranchPrefix(branchName)).trim().toUpperCase().slice(0, 6);
  const bpLabel = String(raw.bpLabel || formatShortBpLabel(bpCodeFull)).trim().toUpperCase();
  const bpFullName =
    String(raw.bpFullName || '').trim().toUpperCase() ||
    `BATCHING PLANT BP-${String(bpNumber).padStart(2, '0')} ${branchPrefix}`;
  const docId = String(raw.docId || buildPlantDocId(branchName, bpCodeFull)).trim().toUpperCase();

  const cams = raw.cameras && typeof raw.cameras === 'object' ? raw.cameras : {};
  const mixerCap = Number(raw.mixerCapacityM3);
  const siloCnt = Number(raw.siloCount);

  return {
    docId,
    branchName,
    branchPrefix,
    bpNumber,
    bpCodeFull,
    bpLabel,
    bpFullName,
    mixerCapacityM3: Number.isFinite(mixerCap) && mixerCap >= 0.5 && mixerCap <= 12 ? mixerCap : 3.5,
    siloCount: Number.isFinite(siloCnt) && siloCnt >= 1 && siloCnt <= 8 ? Math.round(siloCnt) : 4,
    cameras: {
      corongTruk: String(cams.corongTruk || '').trim(),
      binAgregat: String(cams.binAgregat || '').trim(),
      konveyor: String(cams.konveyor || '').trim(),
      mixerPanel: String(cams.mixerPanel || '').trim(),
    },
    notes: typeof raw.notes === 'string' ? raw.notes.trim().slice(0, 160) : '',
    autoDiscovered: Boolean(raw.autoDiscovered),
    updatedAtMs: Number(raw.updatedAtMs) || Date.now(),
  };
}

export function loadCommandCenterRegistry(): RegisteredBpUnit[] {
  try {
    const raw = localStorage.getItem(COMMAND_CENTER_REGISTRY_STORAGE_KEY);
    if (!raw) return buildDefaultFrpRegistry();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return buildDefaultFrpRegistry();
    const clean = parsed
      .map(sanitizeRegisteredBpUnit)
      .filter((u): u is RegisteredBpUnit => u !== null);
    return clean.length > 0 ? clean : buildDefaultFrpRegistry();
  } catch {
    return buildDefaultFrpRegistry();
  }
}

export function saveCommandCenterRegistry(units: RegisteredBpUnit[]): RegisteredBpUnit[] {
  const dedup = new Map<string, RegisteredBpUnit>();
  for (const item of units) {
    const clean = sanitizeRegisteredBpUnit(item);
    if (!clean) continue;
    dedup.set(clean.docId, clean);
  }
  const sorted = Array.from(dedup.values()).sort((a, b) => {
    const c = a.branchName.localeCompare(b.branchName, 'id', { numeric: true });
    if (c !== 0) return c;
    return a.bpNumber - b.bpNumber || a.bpCodeFull.localeCompare(b.bpCodeFull, 'id', { numeric: true });
  });
  try {
    localStorage.setItem(COMMAND_CENTER_REGISTRY_STORAGE_KEY, JSON.stringify(sorted));
  } catch {
    // ignore storage quota errors
  }
  return sorted;
}
