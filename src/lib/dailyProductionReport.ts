import { formatShortBpLabel, getWibDateString } from "./cloudMonitoring";

export interface DailyGradeSummary {
  grade: string;
  volumeM3: number;
  cementKg: number;
  batchCount: number;
  pasirKg: number;
  batuKg: number;
  airKg: number;
}

export interface DailySiloStockEntry {
  siloNumber: number;
  label: string;
  stockKg: number;
}

export type PlantReportSource = "local" | "cloud" | "import" | "manual";

export interface PlantDailyReportSection {
  id: string;
  bpCodeFull: string;
  bpLabel: string;
  bpFullName?: string;
  branchName: string;
  productionDate: string; // YYYY-MM-DD
  startTime: string | null; // "07.15"
  endTime: string | null; // "19.10"
  durationMinutes: number | null;
  grades: DailyGradeSummary[];
  silos: DailySiloStockEntry[];
  totalVolumeM3: number;
  totalCementKg: number;
  totalSiloStockKg: number;
  totalBatchCount: number;
  totalPasirKg: number;
  totalBatuKg: number;
  totalAirKg: number;
  source: PlantReportSource;
  updatedAt?: number;
}

export interface RawBatchLogLike {
  id?: string;
  recipeName?: string;
  volume?: number;
  timestamp?: string | Date | number;
  startTime?: string;
  endTime?: string;
  status?: string;
  targets?: {
    pasir1?: number;
    pasir2?: number;
    batu1?: number;
    batu2?: number;
    semen?: number;
    air?: number;
  };
  actuals?: {
    pasir1?: number;
    pasir2?: number;
    batu1?: number;
    batu2?: number;
    semen?: number;
    air?: number;
  };
  plantId?: string;
  plantName?: string;
}

export interface ExportablePlantReportPackage {
  format: "FARIKA_DAILY_PLANT_REPORT_V1";
  exportedAt: string;
  companyName?: string;
  plant: PlantDailyReportSection;
}

const INDONESIAN_MONTHS_UPPER = [
  "JANUARI",
  "FEBRUARI",
  "MARET",
  "APRIL",
  "MEI",
  "JUNI",
  "JULI",
  "AGUSTUS",
  "SEPTEMBER",
  "OKTOBER",
  "NOVEMBER",
  "DESEMBER",
];

export function formatIndonesianDateUpper(yyyyMmDd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(yyyyMmDd || "").trim());
  if (!m) return String(yyyyMmDd || "-").toUpperCase();
  const year = m[1];
  const monthIdx = Math.max(0, Math.min(11, parseInt(m[2], 10) - 1));
  const day = parseInt(m[3], 10);
  return `${day} ${INDONESIAN_MONTHS_UPPER[monthIdx]} ${year}`;
}

export function formatIdNumber(val: number, decimals = 1, trimTrailingZero = false): string {
  const num = Number.isFinite(val) ? val : 0;
  if (trimTrailingZero && Math.abs(num - Math.round(num)) < 0.001) {
    return Math.round(num).toLocaleString("id-ID");
  }
  return num.toLocaleString("id-ID", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatVolumeId(val: number): string {
  const rounded = Math.round((Number(val) || 0) * 100) / 100;
  if (Math.abs(rounded - Math.round(rounded)) < 0.005) {
    return Math.round(rounded).toLocaleString("id-ID");
  }
  const oneDec = Math.round(rounded * 10) / 10;
  if (Math.abs(rounded - oneDec) < 0.005) {
    return oneDec.toLocaleString("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }
  return rounded.toLocaleString("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatDurationId(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes) || minutes < 0) {
    return "";
  }
  const totalMins = Math.round(minutes);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hrs > 0 && mins > 0) return `${hrs} jam ${mins} menit`;
  if (hrs > 0) return `${hrs} jam`;
  return `${mins} menit`;
}

export function parseClockToMinutes(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const s = String(raw).trim();
  // Match HH:mm or HH.mm (optional :ss or .ss)
  const m = s.match(/(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?/);
  if (!m) return null;
  const hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

export function formatMinutesToDotClock(mins: number): string {
  const safe = ((Math.round(mins) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(safe / 60)).padStart(2, "0");
  const mm = String(safe % 60).padStart(2, "0");
  return `${hh}.${mm}`;
}

function parseTimestampDate(ts: string | Date | number | undefined): Date | null {
  if (ts instanceof Date) {
    return Number.isNaN(ts.getTime()) ? null : ts;
  }
  if (typeof ts === "number" && Number.isFinite(ts)) {
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof ts === "string" && ts.trim()) {
    const trimmed = ts.trim();
    const direct = new Date(trimmed);
    if (!Number.isNaN(direct.getTime())) return direct;
    // Indonesian toLocaleString("id-ID") format: "11/12/2026, 07.15.20" or "11/12/2026 07:15:20"
    const idMatch = trimmed.match(
      /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[,\s]+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?)?/
    );
    if (idMatch) {
      const d = new Date(
        Number(idMatch[3]),
        Number(idMatch[2]) - 1,
        Number(idMatch[1]),
        idMatch[4] ? Number(idMatch[4]) : 0,
        idMatch[5] ? Number(idMatch[5]) : 0,
        idMatch[6] ? Number(idMatch[6]) : 0
      );
      if (!Number.isNaN(d.getTime())) return d;
    }
  }
  return null;
}

export function extractWibDateFromLog(log: RawBatchLogLike): string | null {
  const d = parseTimestampDate(log.timestamp);
  if (!d) return null;
  return getWibDateString(d);
}

function extractClockMinutesFromDateWib(d: Date): number {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Jakarta",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(d);
    const h = parseInt(parts.find((p) => p.type === "hour")?.value || "0", 10);
    const m = parseInt(parts.find((p) => p.type === "minute")?.value || "0", 10);
    return (h % 24) * 60 + m;
  } catch {
    const wib = new Date(d.getTime() + 7 * 60 * 60 * 1000);
    return wib.getUTCHours() * 60 + wib.getUTCMinutes();
  }
}

export function computeDurationMinutes(startClock: string | null, endClock: string | null): number | null {
  const s = parseClockToMinutes(startClock);
  const e = parseClockToMinutes(endClock);
  if (s === null || e === null) return null;
  let diff = e - s;
  if (diff < 0) diff += 24 * 60; // lintas tengah malam
  return diff;
}

export function recalculatePlantSectionTotals(section: PlantDailyReportSection): PlantDailyReportSection {
  const grades = (section.grades || []).map((g) => ({
    grade: String(g.grade || "LAINNYA").trim().toUpperCase(),
    volumeM3: Math.round((Number(g.volumeM3) || 0) * 100) / 100,
    cementKg: Math.round((Number(g.cementKg) || 0) * 10) / 10,
    batchCount: Math.max(0, Math.round(Number(g.batchCount) || 0)),
    pasirKg: Math.round((Number(g.pasirKg) || 0) * 10) / 10,
    batuKg: Math.round((Number(g.batuKg) || 0) * 10) / 10,
    airKg: Math.round((Number(g.airKg) || 0) * 10) / 10,
  }));

  const silos = (section.silos || []).map((s, idx) => ({
    siloNumber: s.siloNumber || idx + 1,
    label: s.label || `silo ${s.siloNumber || idx + 1}`,
    stockKg: Math.max(0, Math.round(Number(s.stockKg) || 0)),
  }));

  const totalVolumeM3 = Math.round(grades.reduce((sum, g) => sum + g.volumeM3, 0) * 100) / 100;
  const totalCementKg = Math.round(grades.reduce((sum, g) => sum + g.cementKg, 0) * 10) / 10;
  const totalSiloStockKg = Math.round(silos.reduce((sum, s) => sum + s.stockKg, 0));
  const totalBatchCount = grades.reduce((sum, g) => sum + g.batchCount, 0);
  const totalPasirKg = Math.round(grades.reduce((sum, g) => sum + g.pasirKg, 0) * 10) / 10;
  const totalBatuKg = Math.round(grades.reduce((sum, g) => sum + g.batuKg, 0) * 10) / 10;
  const totalAirKg = Math.round(grades.reduce((sum, g) => sum + g.airKg, 0) * 10) / 10;
  const durationMinutes =
    section.durationMinutes !== null && section.durationMinutes !== undefined
      ? section.durationMinutes
      : computeDurationMinutes(section.startTime, section.endTime);

  return {
    ...section,
    grades,
    silos,
    totalVolumeM3,
    totalCementKg,
    totalSiloStockKg,
    totalBatchCount,
    totalPasirKg,
    totalBatuKg,
    totalAirKg,
    durationMinutes,
  };
}

/**
 * Bangun laporan harian 1 plant dari array BatchLog (digabung aktif + arsip, dideduplikasi berdasarkan ID).
 */
export function buildLocalPlantDailyReport(params: {
  logs: RawBatchLogLike[];
  productionDate: string; // YYYY-MM-DD
  branchName: string;
  bpCodeFull: string;
  bpFullName?: string;
  siloWeights: number[];
  jumlahSilo: number;
}): PlantDailyReportSection {
  const branchClean = (params.branchName || "PEKANBARU").trim().toUpperCase();
  const bpCodeClean = (params.bpCodeFull || "PKU-BP#1").trim().toUpperCase();
  const bpLabel = formatShortBpLabel(bpCodeClean);
  const siloCount = Math.max(1, Math.min(8, Number(params.jumlahSilo) || 4));

  const seenIds = new Set<string>();
  const dayLogs: RawBatchLogLike[] = [];

  for (const item of params.logs || []) {
    if (!item) continue;
    if (String(item.status || "").toLowerCase() === "gagal") continue;
    const itemDate = extractWibDateFromLog(item);
    if (itemDate !== params.productionDate) continue;
    const dedupKey = item.id ? String(item.id) : `${String(item.timestamp)}_${item.recipeName}_${item.volume}`;
    if (seenIds.has(dedupKey)) continue;
    seenIds.add(dedupKey);
    dayLogs.push(item);
  }

  const gradeMap = new Map<string, DailyGradeSummary>();
  let minStartMins: number | null = null;
  let maxEndMins: number | null = null;

  for (const log of dayLogs) {
    const rawGrade = String(log.recipeName || "LAINNYA").trim().toUpperCase();
    const vol = Math.max(0, Number(log.volume) || 0);
    const cementActual = Number(log.actuals?.semen);
    const cementTarget = Number(log.targets?.semen);
    const cementKg =
      Number.isFinite(cementActual) && cementActual > 0
        ? cementActual
        : Number.isFinite(cementTarget) && cementTarget > 0
          ? cementTarget
          : 0;

    const pasirKg =
      (Number(log.actuals?.pasir1) || Number(log.targets?.pasir1) || 0) +
      (Number(log.actuals?.pasir2) || Number(log.targets?.pasir2) || 0);
    const batuKg =
      (Number(log.actuals?.batu1) || Number(log.targets?.batu1) || 0) +
      (Number(log.actuals?.batu2) || Number(log.targets?.batu2) || 0);
    const airKg = Number(log.actuals?.air) || Number(log.targets?.air) || 0;

    const existing = gradeMap.get(rawGrade) || {
      grade: rawGrade,
      volumeM3: 0,
      cementKg: 0,
      batchCount: 0,
      pasirKg: 0,
      batuKg: 0,
      airKg: 0,
    };
    existing.volumeM3 += vol;
    existing.cementKg += cementKg;
    existing.batchCount += 1;
    existing.pasirKg += pasirKg;
    existing.batuKg += batuKg;
    existing.airKg += airKg;
    gradeMap.set(rawGrade, existing);

    const parsedDate = parseTimestampDate(log.timestamp);
    const fallbackMins = parsedDate ? extractClockMinutesFromDateWib(parsedDate) : null;
    const sMins = parseClockToMinutes(log.startTime) ?? fallbackMins;
    const eMins = parseClockToMinutes(log.endTime) ?? fallbackMins;

    if (sMins !== null && (minStartMins === null || sMins < minStartMins)) {
      minStartMins = sMins;
    }
    if (eMins !== null && (maxEndMins === null || eMins > maxEndMins)) {
      maxEndMins = eMins;
    }
  }

  const startTime = minStartMins !== null ? formatMinutesToDotClock(minStartMins) : null;
  const endTime = maxEndMins !== null ? formatMinutesToDotClock(maxEndMins) : null;
  const durationMinutes =
    minStartMins !== null && maxEndMins !== null ? Math.max(0, maxEndMins - minStartMins) : null;

  const grades = Array.from(gradeMap.values()).sort((a, b) => b.volumeM3 - a.volumeM3);

  const silos: DailySiloStockEntry[] = Array.from({ length: siloCount }, (_, i) => ({
    siloNumber: i + 1,
    label: `silo ${i + 1}`,
    stockKg: Math.max(0, Math.round(Number(params.siloWeights?.[i]) || 0)),
  }));

  return recalculatePlantSectionTotals({
    id: `local__${branchClean}__${bpCodeClean}`,
    bpCodeFull: bpCodeClean,
    bpLabel,
    bpFullName: params.bpFullName || bpCodeClean,
    branchName: branchClean,
    productionDate: params.productionDate,
    startTime,
    endTime,
    durationMinutes,
    grades,
    silos,
    totalVolumeM3: 0,
    totalCementKg: 0,
    totalSiloStockKg: 0,
    totalBatchCount: 0,
    totalPasirKg: 0,
    totalBatuKg: 0,
    totalAirKg: 0,
    source: "local",
    updatedAt: Date.now(),
  });
}

export function formatPlantOperatingHeader(plant: PlantDailyReportSection): string {
  if (plant.startTime && plant.endTime) {
    const dur = formatDurationId(plant.durationMinutes ?? computeDurationMinutes(plant.startTime, plant.endTime));
    return dur
      ? `${plant.bpLabel} Start ${plant.startTime} - ${plant.endTime} (${dur})`
      : `${plant.bpLabel} Start ${plant.startTime} - ${plant.endTime}`;
  }
  if (plant.totalVolumeM3 > 0) {
    return `${plant.bpLabel} (Aktif — ${plant.totalBatchCount} rit)`;
  }
  return `${plant.bpLabel} (Standby / Belum Ada Produksi)`;
}

export function buildCombinedGradeSummary(plants: PlantDailyReportSection[]): DailyGradeSummary[] {
  const map = new Map<string, DailyGradeSummary>();
  for (const p of plants) {
    for (const g of p.grades) {
      const key = g.grade.trim().toUpperCase();
      const cur = map.get(key) || {
        grade: key,
        volumeM3: 0,
        cementKg: 0,
        batchCount: 0,
        pasirKg: 0,
        batuKg: 0,
        airKg: 0,
      };
      cur.volumeM3 += g.volumeM3;
      cur.cementKg += g.cementKg;
      cur.batchCount += g.batchCount;
      cur.pasirKg += g.pasirKg;
      cur.batuKg += g.batuKg;
      cur.airKg += g.airKg;
      map.set(key, cur);
    }
  }
  return Array.from(map.values())
    .map((g) => ({
      ...g,
      volumeM3: Math.round(g.volumeM3 * 100) / 100,
      cementKg: Math.round(g.cementKg * 10) / 10,
      pasirKg: Math.round(g.pasirKg * 10) / 10,
      batuKg: Math.round(g.batuKg * 10) / 10,
      airKg: Math.round(g.airKg * 10) / 10,
    }))
    .sort((a, b) => b.volumeM3 - a.volumeM3);
}

function escapeHtml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Bangun HTML dokumen laporan formal A4 (dipakai baik untuk Cetak/PDF maupun Download Excel .xls).
 */
export function buildDailyReportDocumentHtml(params: {
  companyName: string;
  companyTagline?: string;
  companyLogo?: string;
  branchName: string;
  productionDate: string;
  plants: PlantDailyReportSection[];
  forExcel?: boolean;
}): string {
  const {
    companyName,
    companyTagline = "",
    companyLogo = "",
    branchName,
    productionDate,
    plants,
    forExcel = false,
  } = params;

  const grandTotalVolume = Math.round(plants.reduce((s, p) => s + p.totalVolumeM3, 0) * 100) / 100;
  const grandTotalCement = Math.round(plants.reduce((s, p) => s + p.totalCementKg, 0) * 10) / 10;
  const grandTotalSilo = Math.round(plants.reduce((s, p) => s + p.totalSiloStockKg, 0));
  const grandTotalBatches = plants.reduce((s, p) => s + p.totalBatchCount, 0);
  const grandTotalPasir = Math.round(plants.reduce((s, p) => s + p.totalPasirKg, 0));
  const grandTotalBatu = Math.round(plants.reduce((s, p) => s + p.totalBatuKg, 0));
  const grandTotalAir = Math.round(plants.reduce((s, p) => s + p.totalAirKg, 0));
  const dateUpper = formatIndonesianDateUpper(productionDate);
  const printedAt = new Date().toLocaleString("id-ID");

  const plantRowsHtml = plants
    .map((plant) => {
      const headerText = formatPlantOperatingHeader(plant);
      const grades = plant.grades;
      const silos = plant.silos;
      const rowCount = Math.max(grades.length, silos.length, 1);

      let rows = `
        <tr class="plant-banner">
          <td colspan="3" style="font-weight:700;background:#e2e8f0;color:#0f172a;padding:7px 10px;border:1px solid #1e293b;text-align:left;">
            ${escapeHtml(headerText)}
          </td>
          <td style="font-weight:700;background:#e2e8f0;color:#475569;padding:7px 8px;border:1px solid #1e293b;text-align:center;font-size:10px;">
            SILO
          </td>
          <td style="font-weight:700;background:#e2e8f0;color:#475569;padding:7px 10px;border:1px solid #1e293b;text-align:right;font-size:10px;">
            BERAT (kg)
          </td>
        </tr>
      `;

      for (let i = 0; i < rowCount; i++) {
        const g = grades[i];
        const s = silos[i];
        const isEmptyPlaceholder = !g && i === 0 && grades.length === 0;
        rows += `
          <tr>
            <td style="padding:6px 10px;border:1px solid #334155;font-weight:${g ? 600 : 400};color:${isEmptyPlaceholder ? "#64748b" : "#0f172a"};">
              ${g ? escapeHtml(g.grade) : isEmptyPlaceholder ? "Belum ada produksi" : ""}
            </td>
            <td style="padding:6px 10px;border:1px solid #334155;text-align:right;font-variant-numeric:tabular-nums;">
              ${g ? escapeHtml(formatVolumeId(g.volumeM3)) : isEmptyPlaceholder ? "0" : ""}
            </td>
            <td style="padding:6px 10px;border:1px solid #334155;text-align:right;font-variant-numeric:tabular-nums;">
              ${g ? escapeHtml(formatIdNumber(g.cementKg, 1)) : isEmptyPlaceholder ? "0,0" : ""}
            </td>
            <td style="padding:6px 10px;border:1px solid #334155;color:#1e293b;">
              ${s ? escapeHtml(s.label) : ""}
            </td>
            <td style="padding:6px 10px;border:1px solid #334155;text-align:right;font-variant-numeric:tabular-nums;font-weight:600;">
              ${s ? escapeHtml(Math.round(s.stockKg).toLocaleString("id-ID")) : ""}
            </td>
          </tr>
        `;
      }

      // Subtotal row for this plant
      rows += `
        <tr class="plant-subtotal">
          <td style="padding:7px 10px;border:1px solid #1e293b;background:#f8fafc;font-weight:700;text-align:left;">
            TOTAL ${escapeHtml(plant.bpLabel)}
          </td>
          <td style="padding:7px 10px;border:1px solid #1e293b;background:#f8fafc;font-weight:800;text-align:right;color:#0f172a;">
            ${escapeHtml(formatVolumeId(plant.totalVolumeM3))} M³
          </td>
          <td style="padding:7px 10px;border:1px solid #1e293b;background:#f8fafc;font-weight:700;text-align:right;color:#0f172a;">
            ${escapeHtml(formatIdNumber(plant.totalCementKg, 1))} kg
          </td>
          <td style="padding:7px 10px;border:1px solid #1e293b;background:#f8fafc;font-weight:700;color:#334155;">
            Total Silo
          </td>
          <td style="padding:7px 10px;border:1px solid #1e293b;background:#f8fafc;font-weight:800;text-align:right;color:#0f172a;">
            ${escapeHtml(Math.round(plant.totalSiloStockKg).toLocaleString("id-ID"))} kg
          </td>
        </tr>
      `;

      return rows;
    })
    .join("");

  const grandTotalRowHtml = `
    <tr class="grand-total">
      <td style="padding:9px 10px;border:2px solid #0f172a;background:#0f172a;color:#ffffff;font-weight:800;text-transform:uppercase;">
        GRAND TOTAL SEMUA PLANT (${plants.length} PLANT)
      </td>
      <td style="padding:9px 10px;border:2px solid #0f172a;background:#0f172a;color:#38bdf8;font-weight:900;text-align:right;font-size:13px;">
        ${escapeHtml(formatVolumeId(grandTotalVolume))} M³
      </td>
      <td style="padding:9px 10px;border:2px solid #0f172a;background:#0f172a;color:#ffffff;font-weight:800;text-align:right;">
        ${escapeHtml(formatIdNumber(grandTotalCement, 1))} kg
      </td>
      <td style="padding:9px 10px;border:2px solid #0f172a;background:#0f172a;color:#cbd5e1;font-weight:700;">
        Total Stok
      </td>
      <td style="padding:9px 10px;border:2px solid #0f172a;background:#0f172a;color:#4ade80;font-weight:900;text-align:right;">
        ${escapeHtml(Math.round(grandTotalSilo).toLocaleString("id-ID"))} kg
      </td>
    </tr>
  `;

  const combinedGrades = plants.length > 1 ? buildCombinedGradeSummary(plants) : [];
  const combinedGradesHtml =
    combinedGrades.length > 0
      ? `
      <div style="margin-top:16px;">
        <div style="font-weight:700;font-size:11px;color:#0f172a;text-transform:uppercase;margin-bottom:6px;letter-spacing:0.5px;">
          REKAPITULASI GABUNGAN PER MUTU BETON (CABANG ${escapeHtml(branchName.toUpperCase())})
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:11px;">
          <thead>
            <tr>
              <th style="border:1px solid #1e293b;background:#f1f5f9;padding:6px 10px;text-align:left;">MUTU BETON</th>
              <th style="border:1px solid #1e293b;background:#f1f5f9;padding:6px 10px;text-align:right;">RITASE / BATCH</th>
              <th style="border:1px solid #1e293b;background:#f1f5f9;padding:6px 10px;text-align:right;">TOTAL VOLUME (M³)</th>
              <th style="border:1px solid #1e293b;background:#f1f5f9;padding:6px 10px;text-align:right;">TOTAL SEMEN (kg)</th>
            </tr>
          </thead>
          <tbody>
            ${combinedGrades
              .map(
                (g) => `
              <tr>
                <td style="border:1px solid #334155;padding:5px 10px;font-weight:600;">${escapeHtml(g.grade)}</td>
                <td style="border:1px solid #334155;padding:5px 10px;text-align:right;">${g.batchCount}</td>
                <td style="border:1px solid #334155;padding:5px 10px;text-align:right;font-weight:700;">${escapeHtml(formatVolumeId(g.volumeM3))}</td>
                <td style="border:1px solid #334155;padding:5px 10px;text-align:right;">${escapeHtml(formatIdNumber(g.cementKg, 1))}</td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
      `
      : "";

  const otherMaterialsHtml =
    grandTotalPasir > 0 || grandTotalBatu > 0 || grandTotalAir > 0
      ? `
      <div style="margin-top:14px;">
        <table style="width:100%;border-collapse:collapse;font-size:11px;">
          <tr>
            <td style="border:1px solid #334155;background:#f8fafc;padding:5px 10px;font-weight:700;">Total Ritase / Batch</td>
            <td style="border:1px solid #334155;padding:5px 10px;text-align:right;font-weight:700;">${grandTotalBatches} rit</td>
            <td style="border:1px solid #334155;background:#f8fafc;padding:5px 10px;font-weight:700;">Pemakaian Pasir</td>
            <td style="border:1px solid #334155;padding:5px 10px;text-align:right;">${escapeHtml(grandTotalPasir.toLocaleString("id-ID"))} kg</td>
          </tr>
          <tr>
            <td style="border:1px solid #334155;background:#f8fafc;padding:5px 10px;font-weight:700;">Pemakaian Batu Split</td>
            <td style="border:1px solid #334155;padding:5px 10px;text-align:right;">${escapeHtml(grandTotalBatu.toLocaleString("id-ID"))} kg</td>
            <td style="border:1px solid #334155;background:#f8fafc;padding:5px 10px;font-weight:700;">Pemakaian Air</td>
            <td style="border:1px solid #334155;padding:5px 10px;text-align:right;">${escapeHtml(grandTotalAir.toLocaleString("id-ID"))} liter</td>
          </tr>
        </table>
      </div>
      `
      : "";

  const logoHtml =
    !forExcel && companyLogo
      ? `<img src="${escapeHtml(companyLogo)}" alt="Logo" style="height:44px;max-width:110px;object-fit:contain;margin-right:12px;" />`
      : "";

  return `<!DOCTYPE html>
<html lang="id" ${forExcel ? 'xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40"' : ""}>
<head>
  <meta charset="UTF-8" />
  <title>Laporan Harian Produksi - ${escapeHtml(branchName)} - ${escapeHtml(productionDate)}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    body { font-family: 'Segoe UI', Calibri, Arial, sans-serif; color: #0f172a; margin: 0; padding: ${forExcel ? "8px" : "20px"}; background: #ffffff; font-size: 12px; }
    table { border-collapse: collapse; width: 100%; }
    .no-print { display: none; }
    @media print {
      body { padding: 0; }
    }
  </style>
</head>
<body>
  <div style="border-bottom:3px solid #0f172a;padding-bottom:10px;margin-bottom:14px;display:flex;align-items:center;justify-content:space-between;">
    <div style="display:flex;align-items:center;">
      ${logoHtml}
      <div>
        <div style="font-size:15px;font-weight:900;letter-spacing:0.6px;text-transform:uppercase;color:#0f172a;">
          ${escapeHtml(companyName || "PT. FARIKA BETON")}
        </div>
        ${companyTagline ? `<div style="font-size:10px;color:#475569;margin-top:2px;">${escapeHtml(companyTagline)}</div>` : ""}
      </div>
    </div>
    <div style="text-align:right;font-size:10px;color:#475569;">
      <div style="font-weight:700;color:#0f172a;">CABANG / LOKASI: ${escapeHtml(branchName.toUpperCase())}</div>
      <div>Dicetak: ${escapeHtml(printedAt)}</div>
    </div>
  </div>

  <div style="text-align:center;font-size:16px;font-weight:900;letter-spacing:0.8px;margin-bottom:12px;text-transform:uppercase;color:#0f172a;">
    LAPORAN HARIAN PRODUKSI DAN PEMAKAIAN BAHAN
  </div>

  <table style="margin-bottom:10px;font-size:12px;">
    <tr>
      <td style="width:170px;font-weight:700;padding:3px 0;">TANGGAL</td>
      <td style="font-weight:700;padding:3px 0;">: ${escapeHtml(dateUpper)}</td>
      <td style="width:150px;font-weight:700;padding:3px 0;text-align:right;">LOKASI CABANG</td>
      <td style="width:160px;font-weight:700;padding:3px 0;padding-left:6px;">: ${escapeHtml(branchName.toUpperCase())}</td>
    </tr>
    <tr>
      <td style="font-weight:800;padding:3px 0;">TOTAL PRODUKSI</td>
      <td style="font-weight:900;font-size:14px;color:#0369a1;padding:3px 0;">: ${escapeHtml(formatVolumeId(grandTotalVolume))} M³ (${plants.length} Plant)</td>
      <td style="font-weight:700;padding:3px 0;text-align:right;">TOTAL SEMEN</td>
      <td style="font-weight:800;padding:3px 0;padding-left:6px;">: ${escapeHtml(formatIdNumber(grandTotalCement, 1))} kg</td>
    </tr>
  </table>

  <table>
    <thead>
      <tr>
        <th style="width:20%;border:1.5px solid #0f172a;background:#1e293b;color:#ffffff;padding:8px 10px;text-align:center;font-size:11px;">
          MUTU BETON
        </th>
        <th style="width:16%;border:1.5px solid #0f172a;background:#1e293b;color:#ffffff;padding:8px 10px;text-align:center;font-size:11px;">
          VOLUME (M³)
        </th>
        <th style="width:26%;border:1.5px solid #0f172a;background:#1e293b;color:#ffffff;padding:8px 10px;text-align:center;font-size:11px;">
          PEMAKAIAN SEMEN ( kg )
        </th>
        <th colspan="2" style="width:38%;border:1.5px solid #0f172a;background:#1e293b;color:#ffffff;padding:8px 10px;text-align:center;font-size:11px;">
          STOK SEMEN DALAM SILO ( kg )
        </th>
      </tr>
    </thead>
    <tbody>
      ${plantRowsHtml}
      ${grandTotalRowHtml}
    </tbody>
  </table>

  ${combinedGradesHtml}
  ${otherMaterialsHtml}

  <table style="margin-top:32px;font-size:11px;text-align:center;">
    <tr>
      <td style="width:33%;padding:4px;">Dibuat Oleh,</td>
      <td style="width:33%;padding:4px;">Diperiksa Oleh,</td>
      <td style="width:33%;padding:4px;">Diketahui Oleh,</td>
    </tr>
    <tr>
      <td style="height:56px;"></td>
      <td style="height:56px;"></td>
      <td style="height:56px;"></td>
    </tr>
    <tr>
      <td style="font-weight:700;padding:2px;">( Operator Batching Plant )</td>
      <td style="font-weight:700;padding:2px;">( Kepala Plant / QC )</td>
      <td style="font-weight:700;padding:2px;">( Pimpinan Cabang )</td>
    </tr>
  </table>
</body>
</html>`;
}

export function downloadDailyReportExcel(params: {
  companyName: string;
  companyTagline?: string;
  branchName: string;
  productionDate: string;
  plants: PlantDailyReportSection[];
}): void {
  const html = buildDailyReportDocumentHtml({ ...params, forExcel: true });
  const blob = new Blob(["\uFEFF", html], {
    type: "application/vnd.ms-excel;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const safeBranch = (params.branchName || "CABANG").replace(/[^a-zA-Z0-9_-]+/g, "_").toUpperCase();
  a.href = url;
  a.download = `Laporan_Harian_${safeBranch}_${params.productionDate}.xls`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function printDailyReportDocument(params: {
  companyName: string;
  companyTagline?: string;
  companyLogo?: string;
  branchName: string;
  productionDate: string;
  plants: PlantDailyReportSection[];
}): void {
  const html = buildDailyReportDocumentHtml({ ...params, forExcel: false });
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 1500);
    }
  }, 250);
}

export function buildDailyReportWhatsAppText(params: {
  companyName: string;
  branchName: string;
  productionDate: string;
  plants: PlantDailyReportSection[];
}): string {
  const { companyName, branchName, productionDate, plants } = params;
  const grandTotalVolume = Math.round(plants.reduce((s, p) => s + p.totalVolumeM3, 0) * 100) / 100;
  const grandTotalCement = Math.round(plants.reduce((s, p) => s + p.totalCementKg, 0) * 10) / 10;
  const grandTotalSilo = Math.round(plants.reduce((s, p) => s + p.totalSiloStockKg, 0));

  const lines: string[] = [
    `*LAPORAN HARIAN PRODUKSI DAN PEMAKAIAN BAHAN*`,
    `${(companyName || "PT. FARIKA BETON").toUpperCase()} — CABANG ${branchName.toUpperCase()}`,
    `Tanggal : ${formatIndonesianDateUpper(productionDate)}`,
    `Total Produksi : *${formatVolumeId(grandTotalVolume)} m³* (${plants.length} Plant)`,
    `Total Semen : *${formatIdNumber(grandTotalCement, 1)} kg*`,
    `━━━━━━━━━━━━━━━━━━`,
  ];

  for (const p of plants) {
    lines.push(`*${formatPlantOperatingHeader(p)}*`);
    if (p.grades.length === 0) {
      lines.push(`• Belum ada produksi`);
    } else {
      for (const g of p.grades) {
        lines.push(`• ${g.grade}: ${formatVolumeId(g.volumeM3)} m³ | Semen: ${formatIdNumber(g.cementKg, 1)} kg`);
      }
    }
    lines.push(`Subtotal ${p.bpLabel}: *${formatVolumeId(p.totalVolumeM3)} m³* (Semen: ${formatIdNumber(p.totalCementKg, 1)} kg)`);
    if (p.silos.length > 0) {
      const siloText = p.silos
        .map((s) => `${s.label}: ${Math.round(s.stockKg).toLocaleString("id-ID")} kg`)
        .join(" | ");
      lines.push(`Stok Silo: ${siloText}`);
    }
    lines.push(`──────────────────`);
  }

  lines.push(`*GRAND TOTAL (${plants.length} PLANT): ${formatVolumeId(grandTotalVolume)} m³*`);
  lines.push(`Total Semen Terpakai: ${formatIdNumber(grandTotalCement, 1)} kg`);
  lines.push(`Total Stok Seluruh Silo: ${grandTotalSilo.toLocaleString("id-ID")} kg`);

  return lines.join("\n");
}

export function exportPlantReportPackageJson(plant: PlantDailyReportSection, companyName: string): void {
  const pkg: ExportablePlantReportPackage = {
    format: "FARIKA_DAILY_PLANT_REPORT_V1",
    exportedAt: new Date().toISOString(),
    companyName,
    plant: { ...plant, source: "import" },
  };
  const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const safeBranch = (plant.branchName || "CABANG").replace(/[^a-zA-Z0-9_-]+/g, "_").toUpperCase();
  const safeBp = (plant.bpLabel || "BP1").replace(/[^a-zA-Z0-9_-]+/g, "").toUpperCase();
  a.href = url;
  a.download = `Data_Harian_${safeBranch}_${safeBp}_${plant.productionDate}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Format balasan Telegram untuk pertanyaan "produksi saat ini" / "produksi kemarin" / tanggal tertentu.
 * Menampilkan total kubikasi semua plant di cabang, rincian mutu beton per plant (BP#1, BP#2, BP#3...),
 * jam operasi, status aktif/standby, pemakaian semen, rekap mutu gabungan, stok silo & peringatan stok rendah.
 */
export function buildTelegramProductionSummaryReply(params: {
  branchName: string;
  productionDate: string; // YYYY-MM-DD
  dateHeadingLabel: string; // "PRODUKSI SAAT INI" | "PRODUKSI KEMARIN" | "PRODUKSI 10 DESEMBER 2026"
  plants: PlantDailyReportSection[];
  localBpLabel: string;
  localStatus?: "ACTIVE" | "PAUSED" | "IDLE";
  activeOrderInfo?: string | null;
  cloudSyncedCount?: number;
}): string {
  const {
    branchName,
    productionDate,
    dateHeadingLabel,
    plants,
    localBpLabel,
    localStatus = "IDLE",
    activeOrderInfo = null,
    cloudSyncedCount = 0,
  } = params;

  const grandTotalVolume = Math.round(plants.reduce((s, p) => s + p.totalVolumeM3, 0) * 100) / 100;
  const grandTotalCement = Math.round(plants.reduce((s, p) => s + p.totalCementKg, 0) * 10) / 10;
  const grandTotalBatches = plants.reduce((s, p) => s + p.totalBatchCount, 0);
  const dateUpper = formatIndonesianDateUpper(productionDate);

  const lines: string[] = [
    `📊 ${dateHeadingLabel} = ${formatVolumeId(grandTotalVolume)} M³`,
    `🏢 Cabang ${branchName.toUpperCase()} • ${dateUpper}`,
    `━━━━━━━━━━━━━━━━━━━━`,
  ];

  const LOW_SILO_THRESHOLD_KG = 15000;
  const lowSiloWarnings: string[] = [];

  for (const p of plants) {
    const isLocal = p.bpLabel.trim().toUpperCase() === localBpLabel.trim().toUpperCase();
    const statusBadge = isLocal
      ? localStatus === "ACTIVE"
        ? " 🟢 AKTIF"
        : localStatus === "PAUSED"
          ? " ⏸️ PAUSE"
          : " ⚪ STANDBY"
      : p.totalVolumeM3 > 0
        ? " 🟢 OPERASI"
        : " ⚪ STANDBY";

    const timeText =
      p.startTime && p.endTime
        ? ` (${p.startTime} - ${p.endTime}${
            p.durationMinutes !== null && p.durationMinutes !== undefined
              ? ` • ${formatDurationId(p.durationMinutes)}`
              : ""
          })`
        : "";

    lines.push(`🏭 ${p.bpLabel}${timeText}:${statusBadge}`);

    if (!p.grades || p.grades.length === 0 || p.totalVolumeM3 <= 0) {
      lines.push(`• Belum ada produksi`);
    } else {
      for (const g of p.grades) {
        const ritSuffix = g.batchCount > 0 ? ` (${g.batchCount} rit)` : "";
        lines.push(`• ${g.grade} : ${formatVolumeId(g.volumeM3)} m³${ritSuffix}`);
      }
      const cementPart = p.totalCementKg > 0 ? ` | Semen: ${formatIdNumber(p.totalCementKg, 0)} kg` : "";
      lines.push(`  Subtotal ${p.bpLabel}: ${formatVolumeId(p.totalVolumeM3)} m³${cementPart}`);
    }

    // Cek stok silo rendah (< 15 ton) untuk peringatan dini
    for (const s of p.silos || []) {
      if (s.stockKg > 0 && s.stockKg < LOW_SILO_THRESHOLD_KG) {
        lowSiloWarnings.push(`${p.bpLabel} ${s.label}: ${Math.round(s.stockKg).toLocaleString("id-ID")} kg`);
      }
    }

    lines.push("");
  }

  // Hapus baris kosong terakhir sebelum garis penutup
  if (lines[lines.length - 1] === "") lines.pop();

  lines.push(`━━━━━━━━━━━━━━━━━━━━`);
  if (grandTotalCement > 0) {
    lines.push(
      `📦 Total Semen: ${formatIdNumber(grandTotalCement, 1)} kg (${formatIdNumber(grandTotalCement / 1000, 2)} ton)`
    );
  }
  lines.push(`🚚 Total Ritase: ${grandTotalBatches} rit (${plants.length} Plant)`);

  // Rekap gabungan per mutu jika lebih dari 1 plant
  if (plants.length > 1) {
    const combined = buildCombinedGradeSummary(plants);
    if (combined.length > 0) {
      const recapStr = combined.map((g) => `${g.grade}: ${formatVolumeId(g.volumeM3)} m³`).join(" | ");
      lines.push(`🧱 Rekap Mutu: ${recapStr}`);
    }
  }

  // Ringkasan stok silo plant lokal (ringkas dalam 1 baris)
  const localPlant = plants.find((p) => p.bpLabel.trim().toUpperCase() === localBpLabel.trim().toUpperCase());
  if (localPlant && localPlant.silos.length > 0) {
    const totalLocalSilo = localPlant.totalSiloStockKg;
    const siloDetail = localPlant.silos
      .map((s) => `S${s.siloNumber}: ${formatIdNumber(s.stockKg / 1000, 1, true)}t`)
      .join(" | ");
    lines.push(
      `🏗️ Stok Silo ${localPlant.bpLabel}: ${siloDetail} (Total ${formatIdNumber(totalLocalSilo / 1000, 1, true)} ton)`
    );
  }

  if (lowSiloWarnings.length > 0) {
    lines.push(`⚠️ Stok Silo Rendah (<15t): ${lowSiloWarnings.join(", ")}`);
  }

  if (activeOrderInfo) {
    lines.push(`🔄 Sedang Berjalan: ${activeOrderInfo}`);
  }

  if (cloudSyncedCount > 0) {
    lines.push(`☁️ Termasuk ${cloudSyncedCount} plant cabang dari Cloud Sync`);
  }

  return lines.join("\n");
}

