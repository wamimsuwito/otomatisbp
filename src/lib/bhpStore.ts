// Data model & persistence for Buku Harian Produksi (BHP) — FRP Admin Ticketing
import { MediaCorType } from './ticketingStore';

export interface BhpRowEditableFields {
  namaProyek?: string;
  lokasi?: string;
  mutuBeton?: string;
  mediaCor?: MediaCorType | '';
  slump?: string;
  volume?: string;
  noPolisi?: string;
  sopir?: string;
  jamKirim?: string;
  ritaseOverride?: string;
}

export interface BhpManualRow {
  id: string;
  createdAtMs: number;
  namaProyek: string;
  lokasi: string;
  mutuBeton: string;
  mediaCor: MediaCorType | '';
  slump: string;
  volume: string;
  noPolisi: string;
  sopir: string;
  jamKirim: string;
  ritaseOverride?: string;
}

export interface BhpAutoRecord {
  sourceKey: string; // e.g. "BP1::BATCH-..." or ticket id
  batchId: string;
  bpId: string;
  bpLabel: string;
  operationalDate: string; // YYYY-MM-DD
  createdAtMs: number;
  timestamp: string;
  namaProyek: string;
  proyek: string;
  pelanggan: string;
  lokasi: string;
  mutuBeton: string;
  mediaCor: MediaCorType | '';
  slump: string;
  volume: string;
  noPolisi: string;
  sopir: string;
  jamKirim: string;
  operatorName: string;
  productionMode: string;
  ticketId?: string;
  ticketStatus: 'PENDING' | 'PRINTED' | 'HMI_ONLY';
  printedAt?: string | null;
  dispatchId?: string;
  jalurId?: string;
  note?: string;
}

export interface BhpDailySheetOverride {
  date: string; // YYYY-MM-DD
  editsBySourceKey: Record<string, BhpRowEditableFields>;
  hiddenSourceKeys: string[];
  manualRows: BhpManualRow[];
  autoRecords?: BhpAutoRecord[];
  updatedAt: string;
  archivedSessionId?: string | null;
  archivedAt?: string | null;
}

export type BhpDailySheetsMap = Record<string, BhpDailySheetOverride>;

const STORAGE_KEY_BHP_SHEETS = 'frp_ticketing_bhp_daily_sheets_v1';

export function createEmptyBhpDailySheet(date: string): BhpDailySheetOverride {
  return {
    date,
    editsBySourceKey: {},
    hiddenSourceKeys: [],
    manualRows: [],
    autoRecords: [],
    updatedAt: new Date().toISOString(),
  };
}

export function upsertBhpAutoRecordsInMap(
  prevMap: BhpDailySheetsMap,
  incoming: BhpAutoRecord[]
): { nextMap: BhpDailySheetsMap; changed: boolean } {
  if (!Array.isArray(incoming) || incoming.length === 0) {
    return { nextMap: prevMap, changed: false };
  }

  let changed = false;
  const nextMap: BhpDailySheetsMap = { ...prevMap };
  const byDate = new Map<string, BhpAutoRecord[]>();

  for (const rec of incoming) {
    if (!rec || !rec.sourceKey || !rec.operationalDate) continue;
    const list = byDate.get(rec.operationalDate) || [];
    list.push(rec);
    byDate.set(rec.operationalDate, list);
  }

  const nowIso = new Date().toISOString();

  for (const [dateKey, records] of byDate.entries()) {
    const existingSheet = nextMap[dateKey] || createEmptyBhpDailySheet(dateKey);
    const existingList = Array.isArray(existingSheet.autoRecords) ? existingSheet.autoRecords : [];
    const byKey = new Map<string, BhpAutoRecord>();
    for (const item of existingList) {
      if (item && item.sourceKey) byKey.set(item.sourceKey, item);
    }

    let sheetChanged = false;
    for (const rec of records) {
      const prev = byKey.get(rec.sourceKey);
      if (!prev) {
        byKey.set(rec.sourceKey, rec);
        sheetChanged = true;
      } else {
        // Jika data sebelumnya sudah PRINTED dan data masuk bukan PRINTED, pertahankan detail hasil cetak
        // sambil melengkapi metadata HMI (operatorName, productionMode, batchId, dispatchId) jika belum ada
        let merged: BhpAutoRecord;
        if (prev.ticketStatus === 'PRINTED' && rec.ticketStatus !== 'PRINTED') {
          merged = {
            ...prev,
            batchId: prev.batchId || rec.batchId,
            operatorName: prev.operatorName || rec.operatorName,
            productionMode: prev.productionMode || rec.productionMode,
            dispatchId: prev.dispatchId || rec.dispatchId,
            jalurId: prev.jalurId || rec.jalurId,
          };
        } else {
          merged = {
            ...prev,
            ...rec,
            batchId: rec.batchId || prev.batchId,
            operatorName: rec.operatorName || prev.operatorName,
            productionMode: rec.productionMode || prev.productionMode,
            dispatchId: rec.dispatchId || prev.dispatchId,
            jalurId: rec.jalurId || prev.jalurId,
            noPolisi: rec.noPolisi || prev.noPolisi,
            sopir: rec.sopir || prev.sopir,
            jamKirim: rec.jamKirim || prev.jamKirim,
            ticketId: rec.ticketId || prev.ticketId,
            printedAt: rec.printedAt ?? prev.printedAt ?? null,
            note: rec.note !== undefined ? rec.note : prev.note,
          };
        }

        if (JSON.stringify(prev) !== JSON.stringify(merged)) {
          byKey.set(rec.sourceKey, merged);
          sheetChanged = true;
        }
      }
    }

    if (sheetChanged) {
      const sorted = Array.from(byKey.values()).sort(
        (a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0) || a.sourceKey.localeCompare(b.sourceKey)
      );
      nextMap[dateKey] = {
        ...existingSheet,
        autoRecords: sorted,
        updatedAt: nowIso,
      };
      changed = true;
    }
  }

  return { nextMap: changed ? nextMap : prevMap, changed };
}

export function createEmptyBhpManualRow(): BhpManualRow {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return {
    id: `BHP-MAN-${Date.now().toString(36).toUpperCase()}-${Math.random()
      .toString(36)
      .slice(2, 5)
      .toUpperCase()}`,
    createdAtMs: now.getTime(),
    namaProyek: '',
    lokasi: '',
    mutuBeton: '',
    mediaCor: 'M',
    slump: '12 ± 2',
    volume: '',
    noPolisi: '',
    sopir: '',
    jamKirim: `${hh}:${mm}`,
    ritaseOverride: '',
  };
}

export function loadBhpDailySheetsMap(): BhpDailySheetsMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_BHP_SHEETS);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as BhpDailySheetsMap;
  } catch {
    return {};
  }
}

export function saveBhpDailySheetsMap(map: BhpDailySheetsMap): void {
  try {
    localStorage.setItem(STORAGE_KEY_BHP_SHEETS, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export function formatIsoDateLongId(isoDate: string): string {
  const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDate || '-';
  const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return dt.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

export function formatClockHHmmFromIso(isoOrText: string | undefined): string {
  const raw = String(isoOrText || '').trim();
  if (!raw) return '';
  if (/^\d{1,2}:\d{2}/.test(raw)) return raw.slice(0, 5);
  try {
    const dt = new Date(raw);
    if (Number.isNaN(dt.getTime())) return '';
    return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
  } catch {
    return '';
  }
}
