import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  FileSpreadsheet,
  Printer,
  Copy,
  Check,
  Calendar,
  Plus,
  Upload,
  Download,
  CloudDownload,
  Trash2,
  Pencil,
  Building2,
  Layers,
  Factory,
  Package,
  X,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { loadArchivedMonthLogs } from "../../lib/archiveStorage";
import {
  fetchBranchDailyReportsFromCloud,
  formatShortBpLabel,
  getWibDateString,
} from "../../lib/cloudMonitoring";
import {
  DailyGradeSummary,
  DailySiloStockEntry,
  ExportablePlantReportPackage,
  PlantDailyReportSection,
  RawBatchLogLike,
  buildCombinedGradeSummary,
  buildDailyReportWhatsAppText,
  buildLocalPlantDailyReport,
  computeDurationMinutes,
  downloadDailyReportExcel,
  exportPlantReportPackageJson,
  formatIdNumber,
  formatIndonesianDateUpper,
  formatPlantOperatingHeader,
  formatVolumeId,
  printDailyReportDocument,
  recalculatePlantSectionTotals,
} from "../../lib/dailyProductionReport";

interface LaporanHarianProps {
  logs: RawBatchLogLike[];
  companyName: string;
  companyTagline?: string;
  companyLogo?: string;
  branchName: string;
  batchingPlantCode: string;
  batchingPlantName?: string;
  siloWeights: number[];
  jumlahSilo: number;
}

const EXTRA_PLANTS_STORAGE_PREFIX = "farika_daily_extra_plants_v1__";

function getExtraPlantsStorageKey(branch: string, date: string): string {
  const b = (branch || "CABANG").trim().toUpperCase().replace(/[^A-Z0-9_-]+/g, "_");
  return `${EXTRA_PLANTS_STORAGE_PREFIX}${b}__${date}`;
}

function loadSavedExtraPlants(branch: string, date: string): PlantDailyReportSection[] {
  try {
    const raw = localStorage.getItem(getExtraPlantsStorageKey(branch, date));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((p) => recalculatePlantSectionTotals(p));
  } catch {
    return [];
  }
}

function saveExtraPlants(branch: string, date: string, plants: PlantDailyReportSection[]): void {
  try {
    localStorage.setItem(getExtraPlantsStorageKey(branch, date), JSON.stringify(plants));
  } catch {
    // Ignore quota errors
  }
}

function getYesterdayWibDateString(): string {
  const now = new Date();
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  return getWibDateString(yesterday);
}

interface PlantEditorModalState {
  editingId: string | null;
  bpLabel: string;
  startTime: string;
  endTime: string;
  grades: { grade: string; volumeM3: string; cementKg: string; batchCount: string }[];
  silos: { label: string; stockKg: string }[];
}

export const LaporanHarian: React.FC<LaporanHarianProps> = ({
  logs,
  companyName,
  companyTagline = "",
  companyLogo = "",
  branchName,
  batchingPlantCode,
  batchingPlantName = "",
  siloWeights,
  jumlahSilo,
}) => {
  const normalizedBranch = (branchName || "PEKANBARU").trim().toUpperCase();
  const localBpCode = (batchingPlantCode || "PKU-BP#1").trim().toUpperCase();
  const localBpLabel = formatShortBpLabel(localBpCode);

  const [selectedDate, setSelectedDate] = useState<string>(() => getWibDateString(new Date()));
  const [archivedMonthLogs, setArchivedMonthLogs] = useState<RawBatchLogLike[]>([]);
  const [isLoadingMonth, setIsLoadingMonth] = useState(false);

  // Additional plants in the same branch (cloud-fetched, JSON-imported, or manually entered)
  const [extraPlants, setExtraPlants] = useState<PlantDailyReportSection[]>(() =>
    loadSavedExtraPlants(normalizedBranch, getWibDateString(new Date()))
  );
  const [isFetchingCloud, setIsFetchingCloud] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);
  const [copiedWa, setCopiedWa] = useState(false);
  const [editorModal, setEditorModal] = useState<PlantEditorModalState | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedYearMonth = selectedDate.slice(0, 7);

  // Load permanent archive for selected month so historical daily reports work accurately
  useEffect(() => {
    let cancelled = false;
    setIsLoadingMonth(true);
    loadArchivedMonthLogs(selectedYearMonth)
      .then((records) => {
        if (cancelled) return;
        setArchivedMonthLogs(Array.isArray(records) ? records : []);
      })
      .catch(() => {
        if (!cancelled) setArchivedMonthLogs([]);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingMonth(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedYearMonth]);

  // Reload saved extra plants whenever branch or date changes
  useEffect(() => {
    setExtraPlants(loadSavedExtraPlants(normalizedBranch, selectedDate));
  }, [normalizedBranch, selectedDate]);

  useEffect(() => {
    if (!statusBanner) return;
    const t = setTimeout(() => setStatusBanner(null), 6500);
    return () => clearTimeout(t);
  }, [statusBanner]);

  // Build local plant daily report from combined live logs + monthly archive
  const localPlantSection = useMemo<PlantDailyReportSection>(() => {
    const combinedLogs: RawBatchLogLike[] = [...(logs || []), ...(archivedMonthLogs || [])];
    return buildLocalPlantDailyReport({
      logs: combinedLogs,
      productionDate: selectedDate,
      branchName: normalizedBranch,
      bpCodeFull: localBpCode,
      bpFullName: batchingPlantName || localBpCode,
      siloWeights: Array.isArray(siloWeights) ? siloWeights : [],
      jumlahSilo: jumlahSilo || 4,
    });
  }, [
    logs,
    archivedMonthLogs,
    selectedDate,
    normalizedBranch,
    localBpCode,
    batchingPlantName,
    siloWeights,
    jumlahSilo,
  ]);

  // Merge local plant + extra plants in this branch (sorted naturally: BP#1, BP#2, BP#3...)
  const allBranchPlants = useMemo<PlantDailyReportSection[]>(() => {
    const filteredExtras = extraPlants.filter(
      (p) => p.bpLabel.trim().toUpperCase() !== localBpLabel.trim().toUpperCase()
    );
    const list = [localPlantSection, ...filteredExtras];
    return list.sort((a, b) => a.bpLabel.localeCompare(b.bpLabel, "id", { numeric: true }));
  }, [localPlantSection, extraPlants, localBpLabel]);

  // Grand Totals across all plants in this branch
  const grandTotalVolume = useMemo(
    () => Math.round(allBranchPlants.reduce((s, p) => s + p.totalVolumeM3, 0) * 100) / 100,
    [allBranchPlants]
  );
  const grandTotalCement = useMemo(
    () => Math.round(allBranchPlants.reduce((s, p) => s + p.totalCementKg, 0) * 10) / 10,
    [allBranchPlants]
  );
  const grandTotalSiloStock = useMemo(
    () => Math.round(allBranchPlants.reduce((s, p) => s + p.totalSiloStockKg, 0)),
    [allBranchPlants]
  );
  const grandTotalBatches = useMemo(
    () => allBranchPlants.reduce((s, p) => s + p.totalBatchCount, 0),
    [allBranchPlants]
  );
  const grandTotalPasir = useMemo(
    () => Math.round(allBranchPlants.reduce((s, p) => s + p.totalPasirKg, 0)),
    [allBranchPlants]
  );
  const grandTotalBatu = useMemo(
    () => Math.round(allBranchPlants.reduce((s, p) => s + p.totalBatuKg, 0)),
    [allBranchPlants]
  );
  const grandTotalAir = useMemo(
    () => Math.round(allBranchPlants.reduce((s, p) => s + p.totalAirKg, 0)),
    [allBranchPlants]
  );

  const combinedGrades = useMemo(
    () => (allBranchPlants.length > 1 ? buildCombinedGradeSummary(allBranchPlants) : []),
    [allBranchPlants]
  );

  const upsertExtraPlants = useCallback(
    (incoming: PlantDailyReportSection[]) => {
      setExtraPlants((prev) => {
        const map = new Map<string, PlantDailyReportSection>();
        for (const p of prev) {
          map.set(p.bpLabel.trim().toUpperCase(), p);
        }
        for (const p of incoming) {
          const key = p.bpLabel.trim().toUpperCase();
          if (key === localBpLabel.trim().toUpperCase()) continue;
          map.set(key, recalculatePlantSectionTotals(p));
        }
        const next = Array.from(map.values()).sort((a, b) =>
          a.bpLabel.localeCompare(b.bpLabel, "id", { numeric: true })
        );
        saveExtraPlants(normalizedBranch, selectedDate, next);
        return next;
      });
    },
    [localBpLabel, normalizedBranch, selectedDate]
  );

  const handleRemoveExtraPlant = (bpLabel: string) => {
    setExtraPlants((prev) => {
      const next = prev.filter((p) => p.bpLabel.trim().toUpperCase() !== bpLabel.trim().toUpperCase());
      saveExtraPlants(normalizedBranch, selectedDate, next);
      return next;
    });
    setStatusBanner({ type: "info", text: `Unit ${bpLabel} dihapus dari laporan tanggal ${selectedDate}.` });
  };

  // Pull other plants in the same branch from Firestore Cloud Sync
  const handleFetchCloudBranchPlants = async () => {
    setIsFetchingCloud(true);
    setStatusBanner(null);
    try {
      const res = await fetchBranchDailyReportsFromCloud(normalizedBranch, selectedDate);
      if (!res.ok) {
        setStatusBanner({
          type: "error",
          text: res.error || "Gagal menarik data multi-plant dari Cloud.",
        });
        return;
      }

      const otherDocs = (res.items || []).filter(
        (doc) => formatShortBpLabel(doc.bpLabel || doc.bpCodeFull) !== localBpLabel
      );

      if (otherDocs.length === 0) {
        setStatusBanner({
          type: "info",
          text: `Tidak ada plant tambahan lain di Cabang ${normalizedBranch} pada Cloud tanggal ${formatIndonesianDateUpper(selectedDate)}. Anda bisa menggunakan "Gabung Plant (.json)" atau "+ Tambah Plant".`,
        });
        return;
      }

      const parsedPlants: PlantDailyReportSection[] = otherDocs.map((doc) => {
        const bpLbl = formatShortBpLabel(doc.bpLabel || doc.bpCodeFull);
        let parsedDetail: any = null;
        if (doc.dailyReportJson) {
          try {
            parsedDetail = JSON.parse(doc.dailyReportJson);
          } catch {
            parsedDetail = null;
          }
        }

        const grades: DailyGradeSummary[] = Array.isArray(parsedDetail?.grades)
          ? parsedDetail.grades
          : doc.totalVolumeM3 > 0
            ? [
                {
                  grade: "TOTAL PRODUKSI (CLOUD)",
                  volumeM3: doc.totalVolumeM3,
                  cementKg: 0,
                  batchCount: doc.totalBatchCount,
                  pasirKg: 0,
                  batuKg: 0,
                  airKg: 0,
                },
              ]
            : [];

        const silos: DailySiloStockEntry[] = Array.isArray(parsedDetail?.silos) ? parsedDetail.silos : [];

        return recalculatePlantSectionTotals({
          id: `cloud__${doc.docId}`,
          bpCodeFull: doc.bpCodeFull || bpLbl,
          bpLabel: bpLbl,
          branchName: doc.branchName || normalizedBranch,
          productionDate: selectedDate,
          startTime: parsedDetail?.startTime || null,
          endTime: parsedDetail?.endTime || null,
          durationMinutes: parsedDetail?.durationMinutes ?? null,
          grades,
          silos,
          totalVolumeM3: doc.totalVolumeM3,
          totalCementKg: 0,
          totalSiloStockKg: 0,
          totalBatchCount: doc.totalBatchCount,
          totalPasirKg: 0,
          totalBatuKg: 0,
          totalAirKg: 0,
          source: "cloud",
          updatedAt: doc.lastUpdatedMillis || Date.now(),
        });
      });

      upsertExtraPlants(parsedPlants);
      setStatusBanner({
        type: "success",
        text: `Berhasil menggabungkan ${parsedPlants.length} plant tambahan (${parsedPlants.map((p) => p.bpLabel).join(", ")}) dari Cloud Cabang ${normalizedBranch}.`,
      });
    } finally {
      setIsFetchingCloud(false);
    }
  };

  // Import JSON daily report files from other plants in the same branch (offline / LAN workflow)
  const handleImportPlantFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const imported: PlantDailyReportSection[] = [];
    const errors: string[] = [];

    const fileList: File[] = Array.from(files);
    for (const file of fileList) {
      try {
        const text = await file.text();
        const json = JSON.parse(text) as Partial<ExportablePlantReportPackage>;
        if (json?.format !== "FARIKA_DAILY_PLANT_REPORT_V1" || !json.plant) {
          errors.push(`${file.name}: format file bukan Paket Laporan Plant.`);
          continue;
        }
        const plantData = recalculatePlantSectionTotals({
          ...json.plant,
          id: `import__${json.plant.bpLabel}__${Date.now()}`,
          productionDate: selectedDate,
          source: "import",
        });
        if (plantData.bpLabel.trim().toUpperCase() === localBpLabel) {
          errors.push(`${file.name}: kode ${plantData.bpLabel} sama dengan plant lokal ini.`);
          continue;
        }
        imported.push(plantData);
      } catch {
        errors.push(`${file.name}: file JSON tidak valid.`);
      }
    }

    e.target.value = "";
    if (imported.length > 0) {
      upsertExtraPlants(imported);
      setStatusBanner({
        type: "success",
        text: `Berhasil menggabungkan ${imported.length} plant (${imported.map((p) => p.bpLabel).join(", ")}) ke laporan Cabang ${normalizedBranch}.`,
      });
    } else if (errors.length > 0) {
      setStatusBanner({ type: "error", text: errors.join(" | ") });
    }
  };

  const openAddPlantModal = () => {
    const nextNum = allBranchPlants.length + 1;
    setEditorModal({
      editingId: null,
      bpLabel: `BP#${nextNum}`,
      startTime: "07.15",
      endTime: "17.00",
      grades: [{ grade: "K225", volumeM3: "", cementKg: "", batchCount: "" }],
      silos: Array.from({ length: Math.max(2, Math.min(6, jumlahSilo || 4)) }, (_, i) => ({
        label: `silo ${i + 1}`,
        stockKg: "",
      })),
    });
  };

  const openEditExtraPlantModal = (plant: PlantDailyReportSection) => {
    setEditorModal({
      editingId: plant.bpLabel,
      bpLabel: plant.bpLabel,
      startTime: plant.startTime || "07.15",
      endTime: plant.endTime || "17.00",
      grades:
        plant.grades.length > 0
          ? plant.grades.map((g) => ({
              grade: g.grade,
              volumeM3: String(g.volumeM3),
              cementKg: String(g.cementKg),
              batchCount: String(g.batchCount || ""),
            }))
          : [{ grade: "K225", volumeM3: "", cementKg: "", batchCount: "" }],
      silos:
        plant.silos.length > 0
          ? plant.silos.map((s) => ({
              label: s.label,
              stockKg: String(s.stockKg),
            }))
          : [
              { label: "silo 1", stockKg: "" },
              { label: "silo 2", stockKg: "" },
            ],
    });
  };

  const handleSaveEditorModal = () => {
    if (!editorModal) return;
    const cleanBp = editorModal.bpLabel.trim().toUpperCase();
    if (!cleanBp) {
      setStatusBanner({ type: "error", text: "Nama/Kode Plant wajib diisi (misal BP#2)." });
      return;
    }
    if (cleanBp === localBpLabel) {
      setStatusBanner({
        type: "error",
        text: `Kode ${cleanBp} sudah digunakan oleh plant lokal ini. Gunakan kode plant lain seperti BP#2 atau BP#3.`,
      });
      return;
    }

    const grades: DailyGradeSummary[] = editorModal.grades
      .filter((r) => r.grade.trim() !== "")
      .map((r) => ({
        grade: r.grade.trim().toUpperCase(),
        volumeM3: parseFloat(r.volumeM3.replace(",", ".")) || 0,
        cementKg: parseFloat(r.cementKg.replace(",", ".")) || 0,
        batchCount: parseInt(r.batchCount, 10) || 0,
        pasirKg: 0,
        batuKg: 0,
        airKg: 0,
      }));

    const silos: DailySiloStockEntry[] = editorModal.silos
      .filter((s) => s.label.trim() !== "")
      .map((s, idx) => ({
        siloNumber: idx + 1,
        label: s.label.trim().toLowerCase(),
        stockKg: Math.max(0, Math.round(parseFloat(s.stockKg.replace(",", ".")) || 0)),
      }));

    const startClean = editorModal.startTime.trim().replace(":", ".") || null;
    const endClean = editorModal.endTime.trim().replace(":", ".") || null;

    const newSection = recalculatePlantSectionTotals({
      id: `manual__${cleanBp}__${Date.now()}`,
      bpCodeFull: cleanBp,
      bpLabel: cleanBp,
      branchName: normalizedBranch,
      productionDate: selectedDate,
      startTime: startClean,
      endTime: endClean,
      durationMinutes: computeDurationMinutes(startClean, endClean),
      grades,
      silos,
      totalVolumeM3: 0,
      totalCementKg: 0,
      totalSiloStockKg: 0,
      totalBatchCount: 0,
      totalPasirKg: 0,
      totalBatuKg: 0,
      totalAirKg: 0,
      source: "manual",
      updatedAt: Date.now(),
    });

    if (editorModal.editingId && editorModal.editingId.toUpperCase() !== cleanBp) {
      setExtraPlants((prev) => {
        const withoutOld = prev.filter(
          (p) => p.bpLabel.trim().toUpperCase() !== editorModal.editingId!.trim().toUpperCase()
        );
        const next = [...withoutOld, newSection].sort((a, b) =>
          a.bpLabel.localeCompare(b.bpLabel, "id", { numeric: true })
        );
        saveExtraPlants(normalizedBranch, selectedDate, next);
        return next;
      });
    } else {
      upsertExtraPlants([newSection]);
    }

    setEditorModal(null);
    setStatusBanner({
      type: "success",
      text: `Data ${cleanBp} berhasil disimpan dan ditambahkan ke Laporan Harian Cabang ${normalizedBranch}.`,
    });
  };

  const handleCopyWhatsApp = async () => {
    const txt = buildDailyReportWhatsAppText({
      companyName,
      branchName: normalizedBranch,
      productionDate: selectedDate,
      plants: allBranchPlants,
    });
    try {
      await navigator.clipboard.writeText(txt);
      setCopiedWa(true);
      setTimeout(() => setCopiedWa(false), 2500);
    } catch {
      setStatusBanner({ type: "error", text: "Gagal menyalin ke clipboard." });
    }
  };

  const getSourceBadge = (source: PlantDailyReportSection["source"]) => {
    if (source === "local") {
      return (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-emerald-100 text-emerald-800 border border-emerald-300">
          Lokal (Live)
        </span>
      );
    }
    if (source === "cloud") {
      return (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-sky-100 text-sky-800 border border-sky-300">
          Cloud Sync
        </span>
      );
    }
    if (source === "import") {
      return (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-indigo-100 text-indigo-800 border border-indigo-300">
          Import JSON
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-amber-100 text-amber-800 border border-amber-300">
        Input Manual
      </span>
    );
  };

  return (
    <div className="flex-1 bg-[#0b1329]/95 border border-slate-800 rounded-[6px] p-4 flex flex-col h-full overflow-hidden">
      {/* Hidden JSON File Input for Multi-Plant Merging */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        multiple
        onChange={handleImportPlantFiles}
        className="hidden"
      />

      {/* TOP HEADER & EXPORT ACTIONS */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-800/80 shrink-0">
        <div>
          <h2 className="text-sm font-sans font-black tracking-wider text-[#00e5ff] uppercase flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-cyan-400 shrink-0" />
            LAPORAN HARIAN PRODUKSI &amp; PEMAKAIAN BAHAN
          </h2>
          <p className="text-[10px] font-mono text-slate-400 mt-0.5 uppercase">
            CABANG {normalizedBranch} • MULTI-PLANT KONSOLIDASI OTOMATIS • FORMAT EKSEKUTIF SIAP CETAK &amp; EXCEL
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Date Picker + Quick Presets */}
          <div className="flex items-center gap-1 bg-slate-900 border border-slate-700 rounded px-2 py-1">
            <Calendar className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <input
              type="date"
              data-testid="daily_report_date_input"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) setSelectedDate(e.target.value);
              }}
              className="bg-transparent text-[11px] font-mono font-bold text-slate-100 outline-none cursor-pointer"
            />
            <button
              type="button"
              onClick={() => setSelectedDate(getWibDateString(new Date()))}
              className="ml-1 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[9px] font-mono font-bold text-cyan-300 cursor-pointer"
            >
              Hari Ini
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(getYesterdayWibDateString())}
              className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[9px] font-mono font-bold text-slate-300 cursor-pointer"
            >
              Kemarin
            </button>
          </div>

          <button
            type="button"
            data-testid="daily_report_excel_btn"
            onClick={() =>
              downloadDailyReportExcel({
                companyName,
                companyTagline,
                branchName: normalizedBranch,
                productionDate: selectedDate,
                plants: allBranchPlants,
              })
            }
            className="h-[32px] px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-sans font-bold text-[10.5px] uppercase rounded flex items-center gap-1.5 shadow transition cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Download Excel
          </button>

          <button
            type="button"
            data-testid="daily_report_print_btn"
            onClick={() =>
              printDailyReportDocument({
                companyName,
                companyTagline,
                companyLogo,
                branchName: normalizedBranch,
                productionDate: selectedDate,
                plants: allBranchPlants,
              })
            }
            className="h-[32px] px-3 bg-cyan-600 hover:bg-cyan-500 text-white font-sans font-bold text-[10.5px] uppercase rounded flex items-center gap-1.5 shadow transition cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak / PDF
          </button>

          <button
            type="button"
            data-testid="daily_report_copy_wa_btn"
            onClick={handleCopyWhatsApp}
            className="h-[32px] px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-sans font-bold text-[10.5px] uppercase rounded flex items-center gap-1.5 transition cursor-pointer"
          >
            {copiedWa ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-slate-300" />}
            {copiedWa ? "Tersalin!" : "Salin WA"}
          </button>
        </div>
      </div>

      {/* MULTI-PLANT CONSOLIDATION BAR */}
      <div className="flex flex-wrap items-center justify-between gap-2 py-2.5 border-b border-slate-800/70 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-mono uppercase text-slate-400 mr-1 flex items-center gap-1">
            <Factory className="w-3.5 h-3.5 text-amber-400" />
            Plant Cabang {normalizedBranch} ({allBranchPlants.length}):
          </span>
          {allBranchPlants.map((p) => (
            <span
              key={p.bpLabel}
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                p.source === "local"
                  ? "bg-emerald-950/70 border-emerald-600/50 text-emerald-300"
                  : "bg-sky-950/70 border-sky-600/50 text-sky-300"
              }`}
            >
              <span>{p.bpLabel}</span>
              <span className="text-slate-400">•</span>
              <span>{formatVolumeId(p.totalVolumeM3)} m³</span>
            </span>
          ))}
          {isLoadingMonth && (
            <span className="text-[10px] font-mono text-cyan-400 flex items-center gap-1 ml-1">
              <RefreshCw className="w-3 h-3 animate-spin" /> Memuat arsip...
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="daily_report_fetch_cloud_btn"
            disabled={isFetchingCloud}
            onClick={handleFetchCloudBranchPlants}
            className="h-[28px] px-2.5 bg-sky-950/80 hover:bg-sky-900 border border-sky-700/70 text-sky-200 font-sans font-bold text-[10px] uppercase rounded flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
          >
            <CloudDownload className={`w-3.5 h-3.5 text-sky-400 ${isFetchingCloud ? "animate-bounce" : ""}`} />
            {isFetchingCloud ? "Menarik Cloud..." : "Tarik Plant Cabang (Cloud)"}
          </button>

          <button
            type="button"
            data-testid="daily_report_import_plant_btn"
            onClick={() => fileInputRef.current?.click()}
            className="h-[28px] px-2.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-sans font-bold text-[10px] uppercase rounded flex items-center gap-1.5 transition cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-indigo-400" />
            Gabung Plant (.json)
          </button>

          <button
            type="button"
            data-testid="daily_report_export_local_json_btn"
            onClick={() => {
              exportPlantReportPackageJson(localPlantSection, companyName);
              setStatusBanner({
                type: "success",
                text: `Paket data ${localBpLabel} (${selectedDate}) berhasil diekspor ke .json untuk digabungkan di komputer utama cabang.`,
              });
            }}
            className="h-[28px] px-2.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-sans font-bold text-[10px] uppercase rounded flex items-center gap-1.5 transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            Ekspor {localBpLabel} (.json)
          </button>

          <button
            type="button"
            data-testid="daily_report_add_plant_btn"
            onClick={openAddPlantModal}
            className="h-[28px] px-2.5 bg-amber-600/90 hover:bg-amber-500 text-slate-950 font-sans font-black text-[10px] uppercase rounded flex items-center gap-1 transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Plant Cabang
          </button>
        </div>
      </div>

      {/* STATUS FEEDBACK BANNER */}
      {statusBanner && (
        <div
          className={`mt-2 px-3 py-2 rounded border text-[11px] font-sans flex items-center justify-between gap-2 shrink-0 ${
            statusBanner.type === "success"
              ? "bg-emerald-950/70 border-emerald-700/70 text-emerald-200"
              : statusBanner.type === "error"
                ? "bg-rose-950/70 border-rose-700/70 text-rose-200"
                : "bg-sky-950/70 border-sky-700/70 text-sky-200"
          }`}
        >
          <div className="flex items-center gap-2">
            {statusBanner.type === "error" ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{statusBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* MAIN SCROLLABLE WORKSPACE */}
      <div className="flex-1 overflow-y-auto scrollbar-thin pt-3 pr-1 space-y-4">
        {/* EXECUTIVE KPI CARDS */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="bg-slate-900/90 border border-cyan-500/30 rounded-lg p-3">
            <div className="flex items-center justify-between text-[10px] font-mono uppercase text-slate-400">
              <span>Total Produksi Semua Plant</span>
              <Layers className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="mt-1 text-xl font-mono font-black text-cyan-300">
              {formatVolumeId(grandTotalVolume)} <span className="text-xs font-bold text-cyan-500">M³</span>
            </div>
            <div className="text-[10px] font-mono text-slate-400 mt-0.5">
              {grandTotalBatches} rit/batch • {allBranchPlants.length} plant cabang {normalizedBranch}
            </div>
          </div>

          <div className="bg-slate-900/90 border border-amber-500/30 rounded-lg p-3">
            <div className="flex items-center justify-between text-[10px] font-mono uppercase text-slate-400">
              <span>Total Pemakaian Semen</span>
              <Package className="w-4 h-4 text-amber-400" />
            </div>
            <div className="mt-1 text-xl font-mono font-black text-amber-300">
              {formatIdNumber(grandTotalCement, 1)} <span className="text-xs font-bold text-amber-500">kg</span>
            </div>
            <div className="text-[10px] font-mono text-slate-400 mt-0.5">
              Setara {formatIdNumber(grandTotalCement / 1000, 2)} ton semen terpakai
            </div>
          </div>

          <div className="bg-slate-900/90 border border-emerald-500/30 rounded-lg p-3">
            <div className="flex items-center justify-between text-[10px] font-mono uppercase text-slate-400">
              <span>Total Stok Semen Silo</span>
              <Building2 className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="mt-1 text-xl font-mono font-black text-emerald-300">
              {grandTotalSiloStock.toLocaleString("id-ID")}{" "}
              <span className="text-xs font-bold text-emerald-500">kg</span>
            </div>
            <div className="text-[10px] font-mono text-slate-400 mt-0.5">
              Setara {formatIdNumber(grandTotalSiloStock / 1000, 2)} ton stok tersedia
            </div>
          </div>

          <div className="bg-slate-900/90 border border-indigo-500/30 rounded-lg p-3">
            <div className="flex items-center justify-between text-[10px] font-mono uppercase text-slate-400">
              <span>Distribusi Unit Plant</span>
              <Factory className="w-4 h-4 text-indigo-400" />
            </div>
            <div className="mt-1 text-xl font-mono font-black text-indigo-300">
              {allBranchPlants.length} <span className="text-xs font-bold text-indigo-400">UNIT PLANT</span>
            </div>
            <div className="text-[10px] font-mono text-slate-400 mt-0.5 truncate">
              {allBranchPlants.map((p) => `${p.bpLabel}: ${formatVolumeId(p.totalVolumeM3)}m³`).join(" • ")}
            </div>
          </div>
        </div>

        {/* FORMAL A4 PAPER DOCUMENT PREVIEW */}
        <div className="bg-white text-slate-900 rounded-md shadow-2xl border border-slate-300 p-6 sm:p-8 max-w-[1040px] mx-auto">
          {/* Corporate Letterhead */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b-[3px] border-slate-900 pb-3 mb-4">
            <div className="flex items-center gap-3">
              {companyLogo ? (
                <img
                  src={companyLogo}
                  alt="Logo Perusahaan"
                  className="h-11 max-w-[110px] object-contain"
                />
              ) : (
                <div className="w-10 h-10 rounded bg-slate-900 text-white flex items-center justify-center font-black text-sm">
                  BP
                </div>
              )}
              <div>
                <div className="text-base font-black tracking-wide uppercase text-slate-900 leading-tight">
                  {companyName || "PT. FARIKA BETON"}
                </div>
                {companyTagline && (
                  <div className="text-[11px] text-slate-500 font-medium">{companyTagline}</div>
                )}
              </div>
            </div>
            <div className="text-left sm:text-right text-[11px] text-slate-600">
              <div className="font-extrabold text-slate-900 uppercase">
                CABANG / LOKASI: {normalizedBranch}
              </div>
              <div>Periode Laporan: {formatIndonesianDateUpper(selectedDate)}</div>
            </div>
          </div>

          {/* Formal Report Title */}
          <div className="text-center mb-4">
            <h3 className="text-base sm:text-lg font-black tracking-wider uppercase text-slate-900">
              LAPORAN HARIAN PRODUKSI DAN PEMAKAIAN BAHAN
            </h3>
          </div>

          {/* Top Metadata Summary Block (Matching Reference Image Layout) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-xs sm:text-[13px] mb-3 bg-slate-50 border border-slate-300 rounded px-3.5 py-2.5">
            <div className="flex items-baseline gap-2">
              <span className="font-bold text-slate-700 w-36 shrink-0">TANGGAL</span>
              <span className="font-extrabold text-slate-900">: {formatIndonesianDateUpper(selectedDate)}</span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="font-bold text-slate-700 w-36 shrink-0">LOKASI CABANG</span>
              <span className="font-extrabold text-slate-900">: {normalizedBranch} ({allBranchPlants.length} Plant)</span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="font-bold text-slate-700 w-36 shrink-0">TOTAL PRODUKSI</span>
              <span className="font-black text-sky-800 text-sm">
                : {formatVolumeId(grandTotalVolume)} M³
              </span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="font-bold text-slate-700 w-36 shrink-0">TOTAL SEMEN</span>
              <span className="font-extrabold text-slate-900">
                : {formatIdNumber(grandTotalCement, 1)} kg
              </span>
            </div>
          </div>

          {/* MAIN STRUCTURED REPORT TABLE */}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs sm:text-[13px]">
              <thead>
                <tr className="bg-slate-900 text-white">
                  <th className="w-[18%] border border-slate-900 px-3 py-2.5 text-center font-bold uppercase">
                    MUTU BETON
                  </th>
                  <th className="w-[16%] border border-slate-900 px-3 py-2.5 text-center font-bold uppercase">
                    VOLUME (M³)
                  </th>
                  <th className="w-[26%] border border-slate-900 px-3 py-2.5 text-center font-bold uppercase">
                    PEMAKAIAN SEMEN ( kg )
                  </th>
                  <th colSpan={2} className="w-[40%] border border-slate-900 px-3 py-2.5 text-center font-bold uppercase">
                    STOK SEMEN DALAM SILO ( kg )
                  </th>
                </tr>
              </thead>

              <tbody>
                {allBranchPlants.map((plant) => {
                  const rowCount = Math.max(plant.grades.length, plant.silos.length, 1);
                  return (
                    <React.Fragment key={plant.bpLabel}>
                      {/* Plant Header Banner Row */}
                      <tr className="bg-slate-200/90">
                        <td
                          colSpan={3}
                          className="border border-slate-700 px-3 py-2 font-extrabold text-slate-900"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[13px]">{formatPlantOperatingHeader(plant)}</span>
                            <div className="flex items-center gap-1.5">
                              {getSourceBadge(plant.source)}
                              {plant.source !== "local" && (
                                <>
                                  <button
                                    type="button"
                                    title={`Edit ${plant.bpLabel}`}
                                    onClick={() => openEditExtraPlantModal(plant)}
                                    className="p-1 rounded bg-white hover:bg-amber-50 border border-slate-300 text-slate-700 hover:text-amber-700 cursor-pointer"
                                  >
                                    <Pencil className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    title={`Hapus ${plant.bpLabel}`}
                                    onClick={() => handleRemoveExtraPlant(plant.bpLabel)}
                                    className="p-1 rounded bg-white hover:bg-rose-50 border border-slate-300 text-slate-700 hover:text-rose-700 cursor-pointer"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="border border-slate-700 px-2.5 py-2 text-center text-[10px] font-bold uppercase text-slate-600 w-[16%]">
                          SILO
                        </td>
                        <td className="border border-slate-700 px-3 py-2 text-right text-[10px] font-bold uppercase text-slate-600 w-[24%]">
                          BERAT (kg)
                        </td>
                      </tr>

                      {/* Grade & Silo Parallel Rows */}
                      {Array.from({ length: rowCount }).map((_, idx) => {
                        const g = plant.grades[idx];
                        const s = plant.silos[idx];
                        const isNoProdPlaceholder = !g && idx === 0 && plant.grades.length === 0;
                        return (
                          <tr
                            key={`${plant.bpLabel}-row-${idx}`}
                            className={idx % 2 === 1 ? "bg-slate-50/70" : "bg-white"}
                          >
                            <td className="border border-slate-500 px-3 py-1.5 font-semibold text-slate-900">
                              {g ? (
                                g.grade
                              ) : isNoProdPlaceholder ? (
                                <span className="text-slate-400 italic font-normal">Belum ada produksi</span>
                              ) : (
                                ""
                              )}
                            </td>
                            <td className="border border-slate-500 px-3 py-1.5 text-right font-mono tabular-nums text-slate-900">
                              {g ? formatVolumeId(g.volumeM3) : isNoProdPlaceholder ? "0" : ""}
                            </td>
                            <td className="border border-slate-500 px-3 py-1.5 text-right font-mono tabular-nums text-slate-900">
                              {g ? formatIdNumber(g.cementKg, 1) : isNoProdPlaceholder ? "0,0" : ""}
                            </td>
                            <td className="border border-slate-500 px-3 py-1.5 text-slate-800 font-medium">
                              {s ? s.label : ""}
                            </td>
                            <td className="border border-slate-500 px-3 py-1.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                              {s ? Math.round(s.stockKg).toLocaleString("id-ID") : ""}
                            </td>
                          </tr>
                        );
                      })}

                      {/* Plant Subtotal Row */}
                      <tr className="bg-slate-100 font-bold">
                        <td className="border border-slate-700 px-3 py-2 text-slate-900 uppercase">
                          TOTAL {plant.bpLabel}
                        </td>
                        <td className="border border-slate-700 px-3 py-2 text-right font-mono tabular-nums font-black text-slate-900">
                          {formatVolumeId(plant.totalVolumeM3)} M³
                        </td>
                        <td className="border border-slate-700 px-3 py-2 text-right font-mono tabular-nums font-extrabold text-slate-900">
                          {formatIdNumber(plant.totalCementKg, 1)} kg
                        </td>
                        <td className="border border-slate-700 px-3 py-2 text-slate-700 font-bold">
                          Total Silo
                        </td>
                        <td className="border border-slate-700 px-3 py-2 text-right font-mono tabular-nums font-extrabold text-slate-900">
                          {Math.round(plant.totalSiloStockKg).toLocaleString("id-ID")} kg
                        </td>
                      </tr>
                    </React.Fragment>
                  );
                })}

                {/* GRAND TOTAL ALL PLANTS ROW */}
                <tr className="bg-slate-900 text-white">
                  <td className="border-2 border-slate-900 px-3 py-2.5 font-black uppercase text-xs">
                    GRAND TOTAL ({allBranchPlants.length} PLANT)
                  </td>
                  <td className="border-2 border-slate-900 px-3 py-2.5 text-right font-mono tabular-nums font-black text-sky-300 text-sm">
                    {formatVolumeId(grandTotalVolume)} M³
                  </td>
                  <td className="border-2 border-slate-900 px-3 py-2.5 text-right font-mono tabular-nums font-extrabold text-white">
                    {formatIdNumber(grandTotalCement, 1)} kg
                  </td>
                  <td className="border-2 border-slate-900 px-3 py-2.5 font-bold text-slate-300 text-xs">
                    Total Stok
                  </td>
                  <td className="border-2 border-slate-900 px-3 py-2.5 text-right font-mono tabular-nums font-black text-emerald-300">
                    {grandTotalSiloStock.toLocaleString("id-ID")} kg
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* COMBINED GRADE RECAP (WHEN BRANCH HAS >1 PLANT) */}
          {combinedGrades.length > 0 && (
            <div className="mt-5">
              <div className="text-[11px] font-black uppercase tracking-wider text-slate-800 mb-1.5">
                REKAPITULASI GABUNGAN PER MUTU BETON (CABANG {normalizedBranch})
              </div>
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-800">
                    <th className="border border-slate-500 px-3 py-1.5 text-left font-bold">MUTU BETON</th>
                    <th className="border border-slate-500 px-3 py-1.5 text-right font-bold">RITASE</th>
                    <th className="border border-slate-500 px-3 py-1.5 text-right font-bold">TOTAL VOLUME (M³)</th>
                    <th className="border border-slate-500 px-3 py-1.5 text-right font-bold">TOTAL SEMEN (kg)</th>
                  </tr>
                </thead>
                <tbody>
                  {combinedGrades.map((g) => (
                    <tr key={g.grade}>
                      <td className="border border-slate-400 px-3 py-1.5 font-bold text-slate-900">{g.grade}</td>
                      <td className="border border-slate-400 px-3 py-1.5 text-right font-mono">{g.batchCount}</td>
                      <td className="border border-slate-400 px-3 py-1.5 text-right font-mono font-bold">
                        {formatVolumeId(g.volumeM3)}
                      </td>
                      <td className="border border-slate-400 px-3 py-1.5 text-right font-mono">
                        {formatIdNumber(g.cementKg, 1)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* OTHER MATERIALS SUMMARY (IF AVAILABLE) */}
          {(grandTotalPasir > 0 || grandTotalBatu > 0 || grandTotalAir > 0) && (
            <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] bg-slate-50 border border-slate-300 rounded p-2.5">
              <div>
                <div className="text-slate-500 font-semibold uppercase text-[10px]">Total Ritase / Batch</div>
                <div className="font-mono font-bold text-slate-900">{grandTotalBatches} rit</div>
              </div>
              <div>
                <div className="text-slate-500 font-semibold uppercase text-[10px]">Pemakaian Pasir</div>
                <div className="font-mono font-bold text-slate-900">
                  {grandTotalPasir.toLocaleString("id-ID")} kg
                </div>
              </div>
              <div>
                <div className="text-slate-500 font-semibold uppercase text-[10px]">Pemakaian Batu Split</div>
                <div className="font-mono font-bold text-slate-900">
                  {grandTotalBatu.toLocaleString("id-ID")} kg
                </div>
              </div>
              <div>
                <div className="text-slate-500 font-semibold uppercase text-[10px]">Pemakaian Air</div>
                <div className="font-mono font-bold text-slate-900">
                  {grandTotalAir.toLocaleString("id-ID")} liter
                </div>
              </div>
            </div>
          )}

          {/* FORMAL SIGNATURE FOOTER */}
          <div className="mt-8 pt-4 border-t border-slate-200 grid grid-cols-3 gap-4 text-center text-xs text-slate-700">
            <div>
              <div>Dibuat Oleh,</div>
              <div className="h-14" />
              <div className="font-bold text-slate-900">( Operator Batching Plant )</div>
            </div>
            <div>
              <div>Diperiksa Oleh,</div>
              <div className="h-14" />
              <div className="font-bold text-slate-900">( Kepala Plant / QC )</div>
            </div>
            <div>
              <div>Diketahui Oleh,</div>
              <div className="h-14" />
              <div className="font-bold text-slate-900">( Pimpinan Cabang )</div>
            </div>
          </div>
        </div>
      </div>

      {/* ADD / EDIT ADDITIONAL PLANT MODAL */}
      {editorModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[90vh] bg-[#0f172a] border border-slate-700 rounded-lg shadow-2xl flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-cyan-300 uppercase">
                  {editorModal.editingId ? `Edit Data ${editorModal.editingId}` : "Tambah Plant di Cabang"} — {normalizedBranch}
                </h3>
                <p className="text-[10px] font-mono text-slate-400">
                  Tanggal: {formatIndonesianDateUpper(selectedDate)} • Otomatis dijumlah ke Total Produksi Cabang
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditorModal(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                    Kode Unit Plant
                  </label>
                  <input
                    type="text"
                    value={editorModal.bpLabel}
                    onChange={(e) => setEditorModal({ ...editorModal, bpLabel: e.target.value })}
                    placeholder="BP#2"
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white font-mono font-bold outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                    Jam Mulai (Start)
                  </label>
                  <input
                    type="text"
                    value={editorModal.startTime}
                    onChange={(e) => setEditorModal({ ...editorModal, startTime: e.target.value })}
                    placeholder="07.15"
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white font-mono outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                    Jam Selesai
                  </label>
                  <input
                    type="text"
                    value={editorModal.endTime}
                    onChange={(e) => setEditorModal({ ...editorModal, endTime: e.target.value })}
                    placeholder="19.10"
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white font-mono outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              {/* Concrete Grades Input */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-bold uppercase text-cyan-300">
                    Daftar Mutu Beton &amp; Pemakaian Semen
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditorModal({
                        ...editorModal,
                        grades: [
                          ...editorModal.grades,
                          { grade: "", volumeM3: "", cementKg: "", batchCount: "" },
                        ],
                      })
                    }
                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-cyan-300 text-[10px] font-bold cursor-pointer"
                  >
                    + Tambah Mutu
                  </button>
                </div>
                <div className="space-y-1.5">
                  {editorModal.grades.map((row, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        placeholder="Mutu (K225)"
                        value={row.grade}
                        onChange={(e) => {
                          const next = [...editorModal.grades];
                          next[idx] = { ...next[idx], grade: e.target.value };
                          setEditorModal({ ...editorModal, grades: next });
                        }}
                        className="col-span-3 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white font-mono"
                      />
                      <input
                        type="text"
                        placeholder="Volume (m³)"
                        value={row.volumeM3}
                        onChange={(e) => {
                          const next = [...editorModal.grades];
                          next[idx] = { ...next[idx], volumeM3: e.target.value };
                          setEditorModal({ ...editorModal, grades: next });
                        }}
                        className="col-span-3 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white font-mono text-right"
                      />
                      <input
                        type="text"
                        placeholder="Semen (kg)"
                        value={row.cementKg}
                        onChange={(e) => {
                          const next = [...editorModal.grades];
                          next[idx] = { ...next[idx], cementKg: e.target.value };
                          setEditorModal({ ...editorModal, grades: next });
                        }}
                        className="col-span-4 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white font-mono text-right"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = editorModal.grades.filter((_, i) => i !== idx);
                          setEditorModal({
                            ...editorModal,
                            grades: next.length > 0 ? next : [{ grade: "", volumeM3: "", cementKg: "", batchCount: "" }],
                          });
                        }}
                        className="col-span-2 px-2 py-1 rounded bg-rose-950/70 hover:bg-rose-900 text-rose-300 text-[10px] font-bold cursor-pointer"
                      >
                        Hapus
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Silo Stock Input */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-bold uppercase text-emerald-300">
                    Stok Semen Dalam Silo (kg)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditorModal({
                        ...editorModal,
                        silos: [
                          ...editorModal.silos,
                          { label: `silo ${editorModal.silos.length + 1}`, stockKg: "" },
                        ],
                      })
                    }
                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-emerald-300 text-[10px] font-bold cursor-pointer"
                  >
                    + Tambah Silo
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {editorModal.silos.map((silo, idx) => (
                    <div key={idx} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={silo.label}
                        onChange={(e) => {
                          const next = [...editorModal.silos];
                          next[idx] = { ...next[idx], label: e.target.value };
                          setEditorModal({ ...editorModal, silos: next });
                        }}
                        className="w-24 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-200 font-mono"
                      />
                      <input
                        type="text"
                        placeholder="Stok (kg)"
                        value={silo.stockKg}
                        onChange={(e) => {
                          const next = [...editorModal.silos];
                          next[idx] = { ...next[idx], stockKg: e.target.value };
                          setEditorModal({ ...editorModal, silos: next });
                        }}
                        className="flex-1 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white font-mono text-right"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = editorModal.silos.filter((_, i) => i !== idx);
                          setEditorModal({ ...editorModal, silos: next });
                        }}
                        className="p-1.5 rounded bg-rose-950/70 hover:bg-rose-900 text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-4 py-3 border-t border-slate-800 flex items-center justify-end gap-2 bg-slate-950/60">
              <button
                type="button"
                onClick={() => setEditorModal(null)}
                className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                data-testid="daily_report_save_modal_btn"
                onClick={handleSaveEditorModal}
                className="px-4 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase cursor-pointer"
              >
                Simpan ke Laporan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
