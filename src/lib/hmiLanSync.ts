// LAN synchronization client between Lisa Admin Ticketing and HMI Produksi PCs (BP#1, BP#2, BP#3...)
import {
  BpEndpointConfig,
  MaterialUsageRow,
  normalizeHmiMutuBeton,
} from './ticketingStore';

export interface HmiMaterialWeights {
  pasir: number;
  batu: number;
  semen: number;
  air: number;
}

export interface HmiMutuSummaryItem {
  mutuBeton: string;
  volume: number;
  batchCount: number;
  jobMix: HmiMaterialWeights;
  actual: HmiMaterialWeights;
}

export interface HmiOperatorSummaryItem {
  operatorName: string;
  batchCount: number;
  totalVolume: number;
  jobMix: HmiMaterialWeights;
  actual: HmiMaterialWeights;
  deviasiPasirPct: number | null;
  deviasiBatuPct: number | null;
  deviasiSemenPct: number | null;
  deviasiNonAirPct: number | null;
}

export interface HmiCustomerLocationSummaryItem {
  pelanggan: string;
  lokasi: string;
  mutuBeton: string;
  volume: number;
  batchCount: number;
}

export interface HmiDispatchStatusEvent {
  dispatchId: string;
  jalurId: string;
  status: 'PENDING_HMI' | 'ACCEPTED' | 'REJECTED' | 'COMPLETED';
  volume: number;
  reason: string;
  updatedAt: string;
  bpId: string;
  bpLabel: string;
}

export interface HmiActiveRunningBatch {
  bpId: string;
  bpLabel: string;
  plantCode: string;
  batchId: string;
  dispatchId: string;
  jalurId: string;
  namaJalur: string;
  pelanggan: string;
  lokasi: string;
  mutuBeton: string;
  volume: number;
  topupVolume: number;
  isIndependent: boolean;
  startedAt: string;
  updatedAt: string;
}

export interface HmiPlantDailySummary {
  ok: boolean;
  date: string;
  plantCode: string;
  plantName: string;
  plantSlot: string;
  activeOperator: string;
  isRunning: boolean;
  startLoading: string | null;
  finishLoading: string | null;
  totalBatches: number;
  totalVolume: number;
  byMutu: HmiMutuSummaryItem[];
  byOperator: HmiOperatorSummaryItem[];
  byCustomerLocation: HmiCustomerLocationSummaryItem[];
  byJalurId?: Record<string, number>;
  dispatchStatuses?: Array<{
    dispatchId: string;
    jalurId?: string;
    status: string;
    volume?: number;
    reason?: string;
    updatedAt?: string;
  }>;
}

export interface HmiConsolidatedOperatorDeviation {
  operatorName: string;
  bpIds: string[];
  bpLabels: string[];
  batchCount: number;
  totalVolume: number;
  jobMix: HmiMaterialWeights;
  actual: HmiMaterialWeights;
  deviasiPasirPct: number | null;
  deviasiBatuPct: number | null;
  deviasiSemenPct: number | null;
  deviasiNonAirPct: number | null;
}

export interface HmiSyncedDayAggregate {
  date: string;
  syncedAt: string;
  onlineBpIds: string[];
  offlineBpIds: string[];
  runningBpIds: string[];
  totalBatches: number;
  totalVolume: number;
  startLoadingIso: string | null;
  finishLoadingIso: string | null;
  activeOperatorByBpId: Record<string, string>;
  bpMutuVolumes: Record<string, Record<string, number>>; // [mutu][bpId] = m3
  byJalurIdTotals: Record<string, number>; // [jalurId] = m3 (matching 100% akurat lintas mutu)
  customerLocationTotals: Array<{
    pelanggan: string;
    lokasi: string;
    mutuBeton: string;
    volume: number;
  }>;
  customerLocationSimpleTotals: Record<string, number>; // [pelanggan||lokasi] = m3 fallback
  usageRowsByBpId: Record<string, MaterialUsageRow[]>;
  consolidatedOperators: HmiConsolidatedOperatorDeviation[];
  dispatchStatuses: HmiDispatchStatusEvent[];
}

const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;

const calcDevPct = (jobMix: number, actual: number): number | null => {
  if (!(jobMix > 0)) return null;
  return Math.round(((actual - jobMix) / jobMix) * 1000) / 10;
};

export function buildCustomerMatchKey(
  pelanggan: string,
  lokasi: string,
  mutuBeton: string
): string {
  const p = String(pelanggan || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const l = String(lokasi || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const m = normalizeHmiMutuBeton(mutuBeton);
  return `${p}||${l}||${m}`;
}

export function buildCustomerLocationSimpleKey(pelanggan: string, lokasi: string): string {
  const p = String(pelanggan || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const l = String(lokasi || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return `${p}||${l}`;
}

const normalizeDispatchStatusValue = (
  raw: unknown
): 'PENDING_HMI' | 'ACCEPTED' | 'REJECTED' | 'COMPLETED' => {
  const up = String(raw || '').trim().toUpperCase();
  if (up === 'ACCEPTED') return 'ACCEPTED';
  if (up === 'REJECTED') return 'REJECTED';
  if (up === 'COMPLETED') return 'COMPLETED';
  return 'PENDING_HMI';
};

export async function fetchAllPlantsDailySummary(
  endpoints: BpEndpointConfig[],
  isoDate: string,
  timeoutMs = 2400
): Promise<HmiSyncedDayAggregate> {
  const onlineBpIds: string[] = [];
  const offlineBpIds: string[] = [];
  const runningBpIds: string[] = [];
  const activeOperatorByBpId: Record<string, string> = {};
  const bpMutuVolumes: Record<string, Record<string, number>> = {};
  const byJalurIdTotals: Record<string, number> = {};
  const customerLocationSimpleTotals: Record<string, number> = {};
  const usageRowsByBpId: Record<string, MaterialUsageRow[]> = {};
  const dispatchStatuses: HmiDispatchStatusEvent[] = [];

  const customerMap = new Map<
    string,
    { pelanggan: string; lokasi: string; mutuBeton: string; volume: number }
  >();

  const operatorMap = new Map<
    string,
    {
      operatorName: string;
      bpIdSet: Set<string>;
      bpLabelSet: Set<string>;
      batchCount: number;
      totalVolume: number;
      jobMix: HmiMaterialWeights;
      actual: HmiMaterialWeights;
    }
  >();

  let totalBatches = 0;
  let totalVolume = 0;
  let minTsMs: number | null = null;
  let maxTsMs: number | null = null;

  const results = await Promise.all(
    endpoints.map(async (bp) => {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), timeoutMs);
      try {
        const url = `http://${bp.host}:${bp.port}/api/ticketing/daily-summary?date=${encodeURIComponent(
          isoDate
        )}`;
        const res = await fetch(url, {
          method: 'GET',
          signal: controller.signal,
        });
        if (!res.ok) return { bp, data: null as HmiPlantDailySummary | null };
        const json = (await res.json()) as HmiPlantDailySummary;
        if (!json || !json.ok) return { bp, data: null as HmiPlantDailySummary | null };
        return { bp, data: json };
      } catch {
        return { bp, data: null as HmiPlantDailySummary | null };
      } finally {
        window.clearTimeout(timer);
      }
    })
  );

  for (const { bp, data } of results) {
    if (!data) {
      offlineBpIds.push(bp.id);
      continue;
    }
    onlineBpIds.push(bp.id);
    if (data.isRunning) {
      runningBpIds.push(bp.id);
    }
    if (data.activeOperator) {
      activeOperatorByBpId[bp.id] = data.activeOperator;
    }

    totalBatches += Number(data.totalBatches) || 0;
    totalVolume += Number(data.totalVolume) || 0;

    if (data.startLoading) {
      const ms = new Date(data.startLoading).getTime();
      if (Number.isFinite(ms) && (minTsMs === null || ms < minTsMs)) minTsMs = ms;
    }
    if (data.finishLoading) {
      const ms = new Date(data.finishLoading).getTime();
      if (Number.isFinite(ms) && (maxTsMs === null || ms > maxTsMs)) maxTsMs = ms;
    }

    // 1. Per-Mutu volume & material weights for this BP
    const bpRows: MaterialUsageRow[] = [];
    for (const m of data.byMutu || []) {
      const mutu = normalizeHmiMutuBeton(m.mutuBeton);
      if (!mutu) continue;
      const vol = Number(m.volume) || 0;
      if (!bpMutuVolumes[mutu]) bpMutuVolumes[mutu] = {};
      bpMutuVolumes[mutu][bp.id] = r2((bpMutuVolumes[mutu][bp.id] || 0) + vol);

      bpRows.push({
        id: `HMI-${bp.id}-${mutu}`,
        bpId: bp.id,
        mutuBeton: mutu,
        volume: vol > 0 ? String(r2(vol)) : '',
        jobMixPasir: m.jobMix?.pasir > 0 ? String(r1(m.jobMix.pasir)) : '',
        jobMixBatu: m.jobMix?.batu > 0 ? String(r1(m.jobMix.batu)) : '',
        jobMixSemen: m.jobMix?.semen > 0 ? String(r1(m.jobMix.semen)) : '',
        jobMixAir: m.jobMix?.air > 0 ? String(r1(m.jobMix.air)) : '',
        aktualPasir: m.actual?.pasir > 0 ? String(r1(m.actual.pasir)) : '',
        aktualBatu: m.actual?.batu > 0 ? String(r1(m.actual.batu)) : '',
        aktualSemen: m.actual?.semen > 0 ? String(r1(m.actual.semen)) : '',
        aktualAir: m.actual?.air > 0 ? String(r1(m.actual.air)) : '',
      });
    }
    usageRowsByBpId[bp.id] = bpRows;

    // 2. Per-Customer + Location + Mutu realized volume across all BPs + jalurId exact match + fallback pelanggan||lokasi
    for (const c of data.byCustomerLocation || []) {
      const volNum = Number(c.volume) || 0;
      const key = buildCustomerMatchKey(c.pelanggan, c.lokasi, c.mutuBeton);
      const prev = customerMap.get(key);
      if (prev) {
        prev.volume = r2(prev.volume + volNum);
      } else {
        customerMap.set(key, {
          pelanggan: c.pelanggan,
          lokasi: c.lokasi,
          mutuBeton: normalizeHmiMutuBeton(c.mutuBeton),
          volume: r2(volNum),
        });
      }
      const simpleKey = buildCustomerLocationSimpleKey(c.pelanggan, c.lokasi);
      if (simpleKey !== '||') {
        customerLocationSimpleTotals[simpleKey] = r2(
          (customerLocationSimpleTotals[simpleKey] || 0) + volNum
        );
      }
    }

    if (data.byJalurId && typeof data.byJalurId === 'object') {
      for (const [jId, vol] of Object.entries(data.byJalurId)) {
        if (!jId) continue;
        byJalurIdTotals[jId] = r2((byJalurIdTotals[jId] || 0) + (Number(vol) || 0));
      }
    }

    if (Array.isArray(data.dispatchStatuses)) {
      for (const st of data.dispatchStatuses) {
        if (!st || !st.dispatchId) continue;
        dispatchStatuses.push({
          dispatchId: String(st.dispatchId).trim(),
          jalurId: String(st.jalurId || '').trim(),
          status: normalizeDispatchStatusValue(st.status),
          volume: r2(Number(st.volume) || 0),
          reason: String(st.reason || '').trim(),
          updatedAt: String(st.updatedAt || new Date().toISOString()),
          bpId: bp.id,
          bpLabel: bp.label,
        });
      }
    }

    // 3. Per-Operator deviation across all BPs (merges same operator even if switching shifts/BPs!)
    for (const op of data.byOperator || []) {
      const cleanName = String(op.operatorName || '').trim();
      if (!cleanName) continue;
      const opKey = cleanName.toUpperCase();
      if (!operatorMap.has(opKey)) {
        operatorMap.set(opKey, {
          operatorName: cleanName.toUpperCase(),
          bpIdSet: new Set<string>(),
          bpLabelSet: new Set<string>(),
          batchCount: 0,
          totalVolume: 0,
          jobMix: { pasir: 0, batu: 0, semen: 0, air: 0 },
          actual: { pasir: 0, batu: 0, semen: 0, air: 0 },
        });
      }
      const agg = operatorMap.get(opKey)!;
      agg.bpIdSet.add(bp.id);
      agg.bpLabelSet.add(bp.label);
      agg.batchCount += Number(op.batchCount) || 0;
      agg.totalVolume += Number(op.totalVolume) || 0;
      agg.jobMix.pasir += Number(op.jobMix?.pasir) || 0;
      agg.jobMix.batu += Number(op.jobMix?.batu) || 0;
      agg.jobMix.semen += Number(op.jobMix?.semen) || 0;
      agg.jobMix.air += Number(op.jobMix?.air) || 0;
      agg.actual.pasir += Number(op.actual?.pasir) || 0;
      agg.actual.batu += Number(op.actual?.batu) || 0;
      agg.actual.semen += Number(op.actual?.semen) || 0;
      agg.actual.air += Number(op.actual?.air) || 0;
    }
  }

  const consolidatedOperators: HmiConsolidatedOperatorDeviation[] = Array.from(
    operatorMap.values()
  )
    .map((agg) => {
      const devP = calcDevPct(agg.jobMix.pasir, agg.actual.pasir);
      const devB = calcDevPct(agg.jobMix.batu, agg.actual.batu);
      const devS = calcDevPct(agg.jobMix.semen, agg.actual.semen);
      const validNonAir = [devP, devB, devS].filter((v): v is number => v !== null);
      const devNonAir =
        validNonAir.length > 0
          ? Math.round((validNonAir.reduce((s, v) => s + v, 0) / validNonAir.length) * 10) / 10
          : null;

      return {
        operatorName: agg.operatorName,
        bpIds: Array.from(agg.bpIdSet),
        bpLabels: Array.from(agg.bpLabelSet),
        batchCount: agg.batchCount,
        totalVolume: r2(agg.totalVolume),
        jobMix: {
          pasir: r1(agg.jobMix.pasir),
          batu: r1(agg.jobMix.batu),
          semen: r1(agg.jobMix.semen),
          air: r1(agg.jobMix.air),
        },
        actual: {
          pasir: r1(agg.actual.pasir),
          batu: r1(agg.actual.batu),
          semen: r1(agg.actual.semen),
          air: r1(agg.actual.air),
        },
        deviasiPasirPct: devP,
        deviasiBatuPct: devB,
        deviasiSemenPct: devS,
        deviasiNonAirPct: devNonAir,
      };
    })
    .sort((a, b) => b.totalVolume - a.totalVolume);

  return {
    date: isoDate,
    syncedAt: new Date().toISOString(),
    onlineBpIds,
    offlineBpIds,
    runningBpIds,
    totalBatches,
    totalVolume: r2(totalVolume),
    startLoadingIso: minTsMs !== null ? new Date(minTsMs).toISOString() : null,
    finishLoadingIso: maxTsMs !== null ? new Date(maxTsMs).toISOString() : null,
    activeOperatorByBpId,
    bpMutuVolumes,
    byJalurIdTotals,
    customerLocationTotals: Array.from(customerMap.values()),
    customerLocationSimpleTotals,
    usageRowsByBpId,
    consolidatedOperators,
    dispatchStatuses,
  };
}

export interface HmiCompletedLoadEvent {
  seq: number;
  id: string;
  bpId: string;
  bpLabel: string;
  plantCode: string;
  completedAtMs: number;
  timestamp: string;
  operationalDate: string;
  mutuBeton: string;
  volume: number;
  slump: string;
  pelanggan: string;
  lokasi: string;
  noKendaraan: string;
  sopir: string;
  operatorName: string;
  productionMode: string;
  ticketingDispatchId: string;
  ticketingJalurId: string;
  ticketingNamaJalur: string;
}

export async function fetchCompletedLoadsFromPlants(
  endpoints: BpEndpointConfig[],
  sinceSeqByBpId: Record<string, number>,
  isoDate?: string,
  timeoutMs = 2000
): Promise<{
  liveLoads: HmiCompletedLoadEvent[];
  todayLoads: HmiCompletedLoadEvent[];
  latestSeqByBpId: Record<string, number>;
  dispatchStatuses: HmiDispatchStatusEvent[];
  activeRunningBatches: HmiActiveRunningBatch[];
  onlineBpIds: string[];
  runningBpIds: string[];
}> {
  const liveLoads: HmiCompletedLoadEvent[] = [];
  const todayLoads: HmiCompletedLoadEvent[] = [];
  const latestSeqByBpId: Record<string, number> = { ...sinceSeqByBpId };
  const dispatchStatuses: HmiDispatchStatusEvent[] = [];
  const activeRunningBatches: HmiActiveRunningBatch[] = [];
  const onlineBpIds: string[] = [];
  const runningBpIds: string[] = [];

  const active = endpoints.filter((e) => e.enabled && e.host.trim());
  if (active.length === 0) {
    return {
      liveLoads,
      todayLoads,
      latestSeqByBpId,
      dispatchStatuses,
      activeRunningBatches,
      onlineBpIds,
      runningBpIds,
    };
  }

  const results = await Promise.all(
    active.map(async (bp) => {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), timeoutMs);
      try {
        const qs = new URLSearchParams();
        if (sinceSeqByBpId[bp.id] !== undefined) {
          qs.set('sinceSeq', String(Math.max(0, Math.floor(sinceSeqByBpId[bp.id]))));
        }
        if (isoDate) qs.set('date', isoDate);
        const url = `http://${bp.host.trim()}:${bp.port}/api/ticketing/completed-loads?${qs.toString()}`;
        const res = await fetch(url, { method: 'GET', signal: controller.signal });
        if (!res.ok) return null;
        const json = (await res.json()) as {
          ok?: boolean;
          plantCode?: string;
          latestSeq?: number;
          isRunning?: boolean;
          liveLoads?: Array<Record<string, unknown>>;
          todayLoads?: Array<Record<string, unknown>>;
          dispatchStatuses?: Array<Record<string, unknown>>;
          activeRunningBatch?: Record<string, unknown> | null;
        };
        if (!json?.ok) return null;
        return { bp, json };
      } catch {
        return null;
      } finally {
        window.clearTimeout(timer);
      }
    })
  );

  const normalizeRow = (
    bp: BpEndpointConfig,
    plantCodeFallback: string,
    raw: Record<string, unknown>
  ): HmiCompletedLoadEvent | null => {
    const id = String(raw.id || '').trim();
    if (!id) return null;
    return {
      seq: Number(raw.seq) || 0,
      id,
      bpId: bp.id,
      bpLabel: bp.label,
      plantCode: String(raw.plantCode || plantCodeFallback || bp.label),
      completedAtMs: Number(raw.completedAtMs) || Date.now(),
      timestamp: String(raw.timestamp || new Date().toISOString()),
      operationalDate: String(raw.operationalDate || isoDate || ''),
      mutuBeton: normalizeHmiMutuBeton(raw.mutuBeton),
      volume: r2(Number(raw.volume) || 0),
      slump: String(raw.slump || '').trim(),
      pelanggan: String(raw.pelanggan || '').trim(),
      lokasi: String(raw.lokasi || '').trim(),
      noKendaraan: String(raw.noKendaraan || '').trim(),
      sopir: String(raw.sopir || '').trim(),
      operatorName: String(raw.operatorName || '').trim() || 'Operator',
      productionMode: String(raw.productionMode || 'AUTO').trim(),
      ticketingDispatchId: String(raw.ticketingDispatchId || '').trim(),
      ticketingJalurId: String(raw.ticketingJalurId || '').trim(),
      ticketingNamaJalur: String(raw.ticketingNamaJalur || '').trim(),
    };
  };

  for (const item of results) {
    if (!item) continue;
    const { bp, json } = item;
    onlineBpIds.push(bp.id);
    if (Boolean(json.isRunning) || Boolean(json.activeRunningBatch)) {
      runningBpIds.push(bp.id);
    }
    if (typeof json.latestSeq === 'number' && Number.isFinite(json.latestSeq)) {
      latestSeqByBpId[bp.id] = Math.max(latestSeqByBpId[bp.id] || 0, json.latestSeq);
    }
    const plantCodeFallback = String(json.plantCode || bp.label);
    if (Array.isArray(json.liveLoads)) {
      for (const raw of json.liveLoads) {
        const norm = normalizeRow(bp, plantCodeFallback, raw);
        if (norm) {
          if (norm.seq > (latestSeqByBpId[bp.id] || 0)) {
            latestSeqByBpId[bp.id] = norm.seq;
          }
          liveLoads.push(norm);
        }
      }
    }
    if (Array.isArray(json.todayLoads)) {
      for (const raw of json.todayLoads) {
        const norm = normalizeRow(bp, plantCodeFallback, raw);
        if (norm) todayLoads.push(norm);
      }
    }
    if (Array.isArray(json.dispatchStatuses)) {
      for (const raw of json.dispatchStatuses) {
        const dispatchId = String(raw.dispatchId || '').trim();
        if (!dispatchId) continue;
        dispatchStatuses.push({
          dispatchId,
          jalurId: String(raw.jalurId || '').trim(),
          status: normalizeDispatchStatusValue(raw.status),
          volume: r2(Number(raw.volume) || 0),
          reason: String(raw.reason || '').trim(),
          updatedAt: String(raw.updatedAt || new Date().toISOString()),
          bpId: bp.id,
          bpLabel: bp.label,
        });
      }
    }
    if (json.activeRunningBatch && typeof json.activeRunningBatch === 'object') {
      const rawRun = json.activeRunningBatch;
      const runVol = r2(Number(rawRun.volume) || 0);
      if (runVol > 0 || rawRun.jalurId || rawRun.pelanggan || rawRun.lokasi) {
        activeRunningBatches.push({
          bpId: bp.id,
          bpLabel: bp.label,
          plantCode: String(rawRun.plantCode || plantCodeFallback || bp.label),
          batchId: String(rawRun.batchId || '').trim(),
          dispatchId: String(rawRun.dispatchId || '').trim(),
          jalurId: String(rawRun.jalurId || '').trim(),
          namaJalur: String(rawRun.namaJalur || '').trim(),
          pelanggan: String(rawRun.pelanggan || '').trim(),
          lokasi: String(rawRun.lokasi || '').trim(),
          mutuBeton: normalizeHmiMutuBeton(rawRun.mutuBeton),
          volume: runVol,
          topupVolume: r2(Number(rawRun.topupVolume) || 0),
          isIndependent: Boolean(rawRun.isIndependent !== undefined ? rawRun.isIndependent : !rawRun.dispatchId),
          startedAt: String(rawRun.startedAt || new Date().toISOString()),
          updatedAt: String(rawRun.updatedAt || new Date().toISOString()),
        });
      }
    }
  }

  liveLoads.sort((a, b) => a.seq - b.seq || a.completedAtMs - b.completedAtMs);
  todayLoads.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  return {
    liveLoads,
    todayLoads,
    latestSeqByBpId,
    dispatchStatuses,
    activeRunningBatches,
    onlineBpIds,
    runningBpIds,
  };
}

export interface ActiveBukaJalurSyncItem {
  id: string;
  noUrut: number;
  namaJalur: string;
  mutuBeton: string;
  slump: string;
  estimasiVolume: number;
  volumeRequest: number;
  terkirimVolume: number;
  pendingAtHmiVolume: number;
  sisaRequest: number;
  sisaBisaDikirim: number;
  namaKontraktor: string;
  lokasiProyek: string;
  operationalDate: string;
  status: 'OPEN';
}

export async function pushActiveJalursToHmiPlants(
  endpoints: BpEndpointConfig[],
  jalurs: ActiveBukaJalurSyncItem[],
  timeoutMs = 2000
): Promise<{ reached: string[]; failed: string[] }> {
  const reached: string[] = [];
  const failed: string[] = [];
  const active = endpoints.filter((e) => e.enabled && e.host.trim());
  if (active.length === 0) return { reached, failed };

  const syncedAt = new Date().toISOString();
  await Promise.all(
    active.map(async (bp) => {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(`http://${bp.host.trim()}:${bp.port}/api/ticketing/jalur/sync`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jalurs, syncedAt }),
          signal: controller.signal,
        });
        if (res.ok) reached.push(bp.id);
        else failed.push(bp.id);
      } catch {
        failed.push(bp.id);
      } finally {
        window.clearTimeout(timer);
      }
    })
  );
  return { reached, failed };
}

export interface CancelQueuedDispatchResult {
  ok: boolean;
  cancelled?: boolean;
  alreadyProcessing?: boolean;
  alreadyCompleted?: boolean;
  unreachable?: boolean;
  error?: string;
}

export async function cancelQueuedDispatchOnHmi(
  endpoint: BpEndpointConfig,
  payload: {
    dispatchId: string;
    jalurId: string;
    volume: number;
    cancelledBy: string;
    reason?: string;
  },
  timeoutMs = 2500
): Promise<CancelQueuedDispatchResult> {
  if (!endpoint?.host?.trim()) {
    return {
      ok: false,
      unreachable: true,
      error: `Alamat IP LAN untuk ${endpoint?.label || 'HMI'} belum dikonfigurasi.`,
    };
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(
      `http://${endpoint.host.trim()}:${endpoint.port}/api/ticketing/cancel-dispatch`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      }
    );
    let json: Record<string, unknown> | null = null;
    try {
      json = (await res.json()) as Record<string, unknown>;
    } catch {
      json = null;
    }
    if (res.ok && json?.ok) {
      return { ok: true, cancelled: true };
    }
    return {
      ok: false,
      alreadyProcessing: Boolean(json?.alreadyProcessing),
      alreadyCompleted: Boolean(json?.alreadyCompleted),
      error:
        typeof json?.error === 'string' && json.error.trim()
          ? json.error.trim()
          : `Gagal membatalkan antrian di ${endpoint.label} (HTTP ${res.status}).`,
    };
  } catch {
    return {
      ok: false,
      unreachable: true,
      error: `PC HMI ${endpoint.label} (${endpoint.host}:${endpoint.port}) tidak merespons di LAN.`,
    };
  } finally {
    window.clearTimeout(timer);
  }
}

