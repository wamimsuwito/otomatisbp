import React, { useState, useEffect, useCallback } from "react";
import {
  Search,
  TrendingUp,
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  Scale,
  AlertCircle,
  Truck,
  User,
  MapPin,
  Flame,
  Activity,
  FolderOpen,
  HardDrive,
  Archive,
  ShieldCheck,
  ExternalLink,
  RefreshCw,
  FileSpreadsheet
} from "lucide-react";
import {
  ArchiveStorageStatus,
  ArchiveMonthInfo,
  getArchiveStatus,
  pickArchiveFolder,
  openArchiveFolderInExplorer,
  loadArchivedMonthLogs,
  exportBatchLogsToExcel,
  exportBatchLogsToCsv,
  formatYearMonthLabel,
  formatBytes,
  archiveCompletedBatches
} from "../../lib/archiveStorage";

interface BatchLog {
  id: string;
  recipeName: string;
  volume: number;
  timestamp: string;
  targets?: {
    pasir1: number;
    pasir2: number;
    batu1: number;
    batu2: number;
    semen: number;
    air: number;
  };
  actuals?: {
    pasir1: number;
    pasir2: number;
    batu1: number;
    batu2: number;
    semen: number;
    air: number;
  };
  mixingCycles?: number;
  slump?: string;
  siloSemen?: string;
  pelanggan?: string;
  lokasi?: string;
  noKendaraan?: string;
  sopir?: string;
  productionMode?: string;
  startTime?: string;
  endTime?: string;
  operatorName?: string;
  quarryPasir1?: string;
  quarryPasir2?: string;
  quarryBatu1?: string;
  quarryBatu2?: string;
}

interface DatabaseProduksiProps {
  logs: BatchLog[];
}

function formatReadableTimestamp(ts: string): string {
  if (!ts) return "-";
  if (ts.includes("T") || /^\d{4}-\d{2}-\d{2}/.test(ts)) {
    const parsed = new Date(ts);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleString("id-ID");
    }
  }
  return ts;
}

export const DatabaseProduksi: React.FC<DatabaseProduksiProps> = ({ logs }) => {
  const [searchTerm, setSearchTerm] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Archive Storage & Month Viewer States
  const [archiveStatus, setArchiveStatus] = useState<ArchiveStorageStatus | null>(null);
  const [viewMode, setViewMode] = useState<"active" | "archive">("active");
  const [selectedYearMonth, setSelectedYearMonth] = useState<string>("");
  const [archivedLogs, setArchivedLogs] = useState<BatchLog[]>([]);
  const [isLoadingArchive, setIsLoadingArchive] = useState(false);
  const [isPickingFolder, setIsPickingFolder] = useState(false);
  const [folderMessage, setFolderMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const refreshArchiveInfo = useCallback(async () => {
    try {
      const status = await getArchiveStatus();
      setArchiveStatus(status);
      if (status.months.length > 0) {
        setSelectedYearMonth((prev) =>
          prev && status.months.some((m) => m.yearMonth === prev) ? prev : status.months[0].yearMonth
        );
      }
    } catch {}
  }, []);

  useEffect(() => {
    // Pastikan batch aktif yang ada ikut tersinkron ke arsip saat panel dibuka
    archiveCompletedBatches(logs).finally(() => {
      refreshArchiveInfo();
    });

    const onUpdated = () => {
      refreshArchiveInfo();
    };
    window.addEventListener("archive_storage_updated", onUpdated);
    return () => {
      window.removeEventListener("archive_storage_updated", onUpdated);
    };
  }, [refreshArchiveInfo]);

  useEffect(() => {
    if (viewMode !== "archive" || !selectedYearMonth) return;
    let cancelled = false;
    setIsLoadingArchive(true);
    loadArchivedMonthLogs(selectedYearMonth)
      .then((records) => {
        if (cancelled) return;
        const mapped: BatchLog[] = records.map((r) => ({
          ...r,
          volume: Number(r.volume) || 0,
          timestamp: formatReadableTimestamp(
            r.timestamp instanceof Date ? r.timestamp.toISOString() : String(r.timestamp || "")
          )
        }));
        setArchivedLogs(mapped);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingArchive(false);
      });
    return () => {
      cancelled = true;
    };
  }, [viewMode, selectedYearMonth]);

  useEffect(() => {
    if (!folderMessage) return;
    const t = setTimeout(() => setFolderMessage(null), 6000);
    return () => clearTimeout(t);
  }, [folderMessage]);

  const handleSelectFolder = async () => {
    setIsPickingFolder(true);
    setFolderMessage(null);
    try {
      const res = await pickArchiveFolder(logs);
      if (res.status) setArchiveStatus(res.status);
      if (res.ok) {
        setFolderMessage({
          type: "success",
          text: `Folder arsip aktif diatur ke: ${res.status.folderPath} (Arsip tidak akan ditimpa atau dihapus).`
        });
      } else if (!res.canceled && res.error) {
        setFolderMessage({ type: "error", text: res.error });
      }
    } finally {
      setIsPickingFolder(false);
    }
  };

  const handleOpenFolder = async () => {
    const res = await openArchiveFolderInExplorer();
    if (!res.ok && res.error) {
      setFolderMessage({ type: "error", text: res.error });
    }
  };

  const sourceLogs = viewMode === "archive" ? archivedLogs : logs;

  // Filter logs based on search term
  const filteredLogs = sourceLogs.filter((l) => {
    const term = searchTerm.toLowerCase();
    return (
      (l.recipeName || "").toLowerCase().includes(term) ||
      (l.id || "").toLowerCase().includes(term) ||
      (l.pelanggan || "").toLowerCase().includes(term) ||
      (l.sopir || "").toLowerCase().includes(term) ||
      (l.lokasi || "").toLowerCase().includes(term) ||
      (l.noKendaraan || "").toLowerCase().includes(term) ||
      (l.operatorName || "").toLowerCase().includes(term)
    );
  });

  // Calculate high-level summary metrics
  const totalBatches = filteredLogs.length;
  const totalVolume = filteredLogs.reduce((acc, l) => acc + (Number(l.volume) || 0), 0);

  let totalDeviationsSum = 0;
  let devCount = 0;

  filteredLogs.forEach((l) => {
    if (l.targets && l.actuals) {
      const mats: ("pasir1" | "pasir2" | "batu1" | "batu2" | "semen" | "air")[] = [
        "pasir1",
        "pasir2",
        "batu1",
        "batu2",
        "semen",
        "air"
      ];
      mats.forEach((m) => {
        const t = l.targets?.[m] ?? 0;
        const a = l.actuals?.[m] ?? 0;
        if (t > 0) {
          const dev = Math.abs((a - t) / t) * 100;
          totalDeviationsSum += dev;
          devCount++;
        }
      });
    }
  });

  const avgDeviation = devCount > 0 ? totalDeviationsSum / devCount : 0;

  const toggleRow = (id: string) => {
    setExpandedId((prev) => (prev === id ? null : id));
  };

  const calculateDev = (actual: number, target: number) => {
    if (target === 0) return { percent: 0, text: "0.0%", isOk: true };
    const dev = ((actual - target) / target) * 100;
    const absDev = Math.abs(dev);
    const isOk = absDev <= 2.5;
    return {
      percent: dev,
      text: (dev >= 0 ? "+" : "") + dev.toFixed(1) + "%",
      isOk
    };
  };

  const monthsList: ArchiveMonthInfo[] = archiveStatus?.months || [];

  return (
    <div className="flex-1 bg-[#0b1329]/95 border border-slate-800 rounded-[6px] p-4 flex flex-col h-full overflow-hidden">
      {/* Title & Header Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-3 select-none pb-3 border-b border-slate-800/80">
        <div>
          <h2 className="text-sm font-sans font-black tracking-wider text-[#00e5ff] uppercase flex items-center gap-2">
            <Activity className="w-4 h-4 text-cyan-400 shrink-0" />
            DATABASE &amp; ARSIP PRODUKSI BATCH PLANT
          </h2>
          <p className="text-[10px] font-mono text-slate-400 mt-1 uppercase">
            Riwayat penimbangan aktual, arsip permanen per bulan/tahun (anti-timpa &amp; anti-hapus), dan monitoring deviasi
          </p>
        </div>
        <div className="flex items-center gap-2 self-start md:self-auto">
          <button
            type="button"
            data-testid="export_production_excel_button"
            onClick={() => {
              const prefix =
                viewMode === "archive" && selectedYearMonth
                  ? `Arsip_Produksi_${selectedYearMonth}`
                  : "Laporan_Produksi_Aktif";
              const subtitle =
                viewMode === "archive" && selectedYearMonth
                  ? `Arsip ${formatYearMonthLabel(selectedYearMonth)}`
                  : "Produksi Aktif";
              exportBatchLogsToExcel(filteredLogs, prefix, subtitle);
              setFolderMessage({
                type: "success",
                text: `File Excel rapi (.xls) berisi ${filteredLogs.length} batch berhasil diekspor (langsung terpisah per kolom + total).`
              });
            }}
            disabled={filteredLogs.length === 0}
            className="h-[30px] px-3 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-sans font-bold text-[10px] uppercase rounded flex items-center gap-1.5 shadow transition cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Ekspor Excel Rapi ({filteredLogs.length})
          </button>
          <button
            type="button"
            data-testid="export_production_csv_button"
            onClick={() => {
              const prefix =
                viewMode === "archive" && selectedYearMonth
                  ? `Arsip_Produksi_${selectedYearMonth}`
                  : "Laporan_Produksi_Aktif";
              exportBatchLogsToCsv(filteredLogs, prefix);
              setFolderMessage({
                type: "success",
                text: `File CSV (${filteredLogs.length} batch) berhasil diekspor dengan pemisah kolom otomatis.`
              });
            }}
            disabled={filteredLogs.length === 0}
            className="h-[30px] px-2.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 font-sans font-bold text-[10px] uppercase rounded flex items-center gap-1.5 border border-slate-700 hover:border-cyan-500/50 transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            CSV
          </button>
        </div>
      </div>

      {/* Permanent Archive Storage Location Bar */}
      <div className="bg-[#060b16] border border-cyan-900/50 rounded-[5px] p-3 mb-3 flex flex-col gap-2.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="p-2 rounded bg-cyan-950/60 border border-cyan-700/40 text-cyan-400 shrink-0">
              <HardDrive className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-sans font-black text-cyan-300 uppercase tracking-wider">
                  Lokasi Folder Arsip Permanen
                </span>
                <span className="inline-flex items-center gap-1 text-[8.5px] font-mono font-bold text-emerald-300 bg-emerald-950/60 border border-emerald-600/40 px-1.5 py-0.5 rounded uppercase">
                  <ShieldCheck className="w-3 h-3" />
                  Append-Only • Tidak Ditimpa / Tidak Dihapus
                </span>
              </div>
              <div className="mt-1 flex items-center gap-2 flex-wrap">
                <span
                  data-testid="archive_folder_path_text"
                  className="text-[11px] font-mono font-bold text-white bg-slate-900/90 border border-slate-800 px-2 py-0.5 rounded break-all"
                >
                  {archiveStatus?.folderPath || "Memuat lokasi penyimpanan..."}
                </span>
                {!archiveStatus?.isCustomFolder && (
                  <span className="text-[9px] font-mono text-amber-300 uppercase">
                    (Default sistem — disarankan pilih folder di Drive D:, E:, atau F:)
                  </span>
                )}
              </div>
              {archiveStatus?.folderMissing && (
                <div className="mt-1.5 text-[9.5px] font-mono text-amber-300 bg-amber-950/50 border border-amber-600/40 px-2 py-1 rounded">
                  Peringatan: Folder "{archiveStatus.configuredFolderPath}" sedang tidak terdeteksi (harddisk/drive belum terpasang). Arsip sementara diamankan ke penyimpanan lokal cadangan.
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <button
              type="button"
              data-testid="select_archive_folder_button"
              onClick={handleSelectFolder}
              disabled={isPickingFolder}
              className="h-[32px] px-3 bg-[#00e5ff]/15 hover:bg-[#00e5ff]/25 border border-[#00e5ff]/60 text-[#00e5ff] font-sans font-black text-[10px] uppercase rounded flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              {isPickingFolder ? "Memilih Folder..." : "Pilih Folder Penyimpanan"}
            </button>

            {archiveStatus?.mode === "electron-fs" && (
              <button
                type="button"
                data-testid="open_archive_folder_button"
                onClick={handleOpenFolder}
                className="h-[32px] px-2.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 font-sans font-bold text-[10px] uppercase rounded flex items-center gap-1.5 transition cursor-pointer"
                title="Buka folder penyimpanan di Windows Explorer"
              >
                <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                Buka Folder
              </button>
            )}
          </div>
        </div>

        {/* Mode View Tabs + Archive Stats */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 pt-2 border-t border-slate-900">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              data-testid="view_active_logs_tab"
              onClick={() => setViewMode("active")}
              className={`h-[28px] px-3 rounded text-[10px] font-mono font-bold uppercase border transition cursor-pointer ${
                viewMode === "active"
                  ? "bg-cyan-500/20 border-cyan-400 text-cyan-300"
                  : "bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200"
              }`}
            >
              Data Aktif Terbaru ({logs.length})
            </button>

            <button
              type="button"
              data-testid="view_archive_months_tab"
              onClick={() => setViewMode("archive")}
              disabled={monthsList.length === 0}
              className={`h-[28px] px-3 rounded text-[10px] font-mono font-bold uppercase border flex items-center gap-1.5 transition cursor-pointer disabled:opacity-40 ${
                viewMode === "archive"
                  ? "bg-emerald-500/20 border-emerald-400 text-emerald-300"
                  : "bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200"
              }`}
            >
              <Archive className="w-3.5 h-3.5" />
              Buka Arsip Per Bulan ({monthsList.length} Bulan)
            </button>

            {viewMode === "archive" && monthsList.length > 0 && (
              <div className="flex items-center gap-1.5">
                <select
                  data-testid="archive_month_select"
                  value={selectedYearMonth}
                  onChange={(e) => setSelectedYearMonth(e.target.value)}
                  className="h-[28px] bg-slate-950 border border-emerald-600/60 text-emerald-300 text-[10px] font-mono font-bold px-2.5 rounded focus:outline-none focus:border-emerald-400 cursor-pointer"
                >
                  {monthsList.map((m) => (
                    <option key={m.yearMonth} value={m.yearMonth}>
                      {formatYearMonthLabel(m.yearMonth)} — {m.batchCount} Batch ({formatBytes(m.fileSizeBytes)})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    refreshArchiveInfo();
                    if (selectedYearMonth) {
                      setIsLoadingArchive(true);
                      loadArchivedMonthLogs(selectedYearMonth)
                        .then((records) => {
                          setArchivedLogs(
                            records.map((r) => ({
                              ...r,
                              volume: Number(r.volume) || 0,
                              timestamp: formatReadableTimestamp(
                                r.timestamp instanceof Date ? r.timestamp.toISOString() : String(r.timestamp || "")
                              )
                            }))
                          );
                        })
                        .finally(() => setIsLoadingArchive(false));
                    }
                  }}
                  className="h-[28px] px-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 rounded cursor-pointer"
                  title="Muat ulang arsip bulan ini"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingArchive ? "animate-spin" : ""}`} />
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3 text-[9.5px] font-mono text-slate-400 uppercase">
            <span>
              Total Arsip: <strong className="text-white">{archiveStatus?.totalBatches ?? 0} Batch</strong>
            </span>
            <span>•</span>
            <span>
              Bulan Tersimpan: <strong className="text-cyan-300">{archiveStatus?.totalMonths ?? 0}</strong>
            </span>
            <span>•</span>
            <span>
              Ukuran File: <strong className="text-emerald-300">{formatBytes(archiveStatus?.totalBytes ?? 0)}</strong>
            </span>
          </div>
        </div>

        {folderMessage && (
          <div
            className={`px-2.5 py-1.5 rounded text-[10px] font-mono font-bold ${
              folderMessage.type === "success"
                ? "bg-emerald-950/70 border border-emerald-500/50 text-emerald-300"
                : "bg-rose-950/70 border border-rose-500/50 text-rose-300"
            }`}
          >
            {folderMessage.text}
          </div>
        )}
      </div>

      {/* KPI Overview Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3 select-none">
        <div className="p-2.5 bg-slate-950/80 border border-slate-900 rounded flex items-center justify-between">
          <div className="flex flex-col">
            <span className="text-[9px] font-mono text-slate-400 uppercase tracking-wider">
              {viewMode === "archive" ? `PRODUKSI (${formatYearMonthLabel(selectedYearMonth)})` : "TOTAL PRODUKSI AKTIF"}
            </span>
            <span className="text-lg font-sans font-black text-white mt-0.5">
              {totalBatches} <span className="text-xs font-mono font-medium text-slate-400">BATCHES</span>
            </span>
          </div>
          <FileText className="w-7 h-7 text-cyan-400/40" />
        </div>
        <div className="p-2.5 bg-slate-950/80 border border-slate-900 rounded flex items-center justify-between">
          <div className="flex flex-col">
            <span className="text-[9px] font-mono text-slate-400 uppercase tracking-wider">VOLUME TERKIRIM</span>
            <span className="text-lg font-sans font-black text-[#00ffd0] mt-0.5">
              {totalVolume.toFixed(2)} <span className="text-xs font-mono font-medium text-slate-400">M³</span>
            </span>
          </div>
          <TrendingUp className="w-7 h-7 text-emerald-400/40" />
        </div>
        <div className="p-2.5 bg-slate-950/80 border border-slate-900 rounded flex items-center justify-between">
          <div className="flex flex-col">
            <span className="text-[9px] font-mono text-slate-400 uppercase tracking-wider">RATA-RATA DEVIASI</span>
            <span className={`text-lg font-sans font-black mt-0.5 ${avgDeviation <= 1.5 ? "text-emerald-400" : "text-amber-400"}`}>
              {avgDeviation.toFixed(2)}%
            </span>
          </div>
          <Scale className="w-7 h-7 text-indigo-400/40" />
        </div>
      </div>

      {/* Search Input Filter */}
      <div className="mb-3 relative">
        <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none">
          <Search className="h-4 h-4 text-slate-500" />
        </div>
        <input
          type="text"
          placeholder="Cari berdasarkan Resep, ID, Nama Pelanggan, Lokasi, Operator, Driver atau Nopol..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full text-[11px] font-sans h-[32px] pl-9 pr-4 bg-slate-950 border border-slate-800 rounded placeholder-slate-500 focus:outline-none focus:border-cyan-500/80 text-white font-medium"
        />
      </div>

      {/* Main Table / Logs Container */}
      <div className="flex-1 overflow-y-auto border border-slate-800 bg-[#060b16] rounded shrink-0 min-h-0">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-950 border-b border-slate-900 text-slate-400 text-[9px] font-mono uppercase tracking-wider sticky top-0 z-[10] select-none">
              <th className="py-2.5 px-3">Waktu / ID</th>
              <th className="py-2.5 px-3">Resep (Jobmix)</th>
              <th className="py-2.5 px-3">Volume</th>
              <th className="py-2.5 px-3">Pelanggan &amp; Tujuan</th>
              <th className="py-2.5 px-3">Logistik (Sopir/Nopol)</th>
              <th className="py-2.5 px-3 text-right">Detail</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-900/60 text-[10.5px] font-sans text-slate-300 font-medium">
            {isLoadingArchive ? (
              <tr>
                <td colSpan={6} className="py-8 px-4 text-center select-none">
                  <span className="text-cyan-400 font-mono text-[10px] uppercase">
                    Memuat data arsip bulan {formatYearMonthLabel(selectedYearMonth)}...
                  </span>
                </td>
              </tr>
            ) : filteredLogs.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 px-4 text-center select-none">
                  <span className="text-slate-500 font-mono text-[10px] uppercase">
                    {viewMode === "archive"
                      ? "Tidak ada data produksi yang cocok di arsip bulan ini."
                      : "Belum ada database log produksi yang tersertifikasi. Jalankan HMI Batching untuk mengisi data."}
                  </span>
                </td>
              </tr>
            ) : (
              filteredLogs.map((l) => {
                const isExpanded = expandedId === l.id;

                const logPasir1 = l.quarryPasir1 ?? "";
                const logPasir2 = l.quarryPasir2 ?? "";
                const logBatu1 = l.quarryBatu1 ?? "";
                const logBatu2 = l.quarryBatu2 ?? "";

                const rowLabelPasir1 = logPasir1 ? `PASIR 1 / ${logPasir1.toUpperCase()}` : "PASIR 1 (SAND 1)";
                const rowLabelPasir2 = logPasir2 ? `PASIR 2 / ${logPasir2.toUpperCase()}` : "PASIR 2 (SAND 2)";
                const rowLabelBatu1 = logBatu1 ? `BATU 1 / ${logBatu1.toUpperCase()}` : "BATU 1 (STONE 1)";
                const rowLabelBatu2 = logBatu2 ? `BATU 2 / ${logBatu2.toUpperCase()}` : "BATU 2 (STONE 2)";

                return (
                  <React.Fragment key={l.id}>
                    <tr
                      onClick={() => toggleRow(l.id)}
                      className={`hover:bg-slate-900/30 transition-colors cursor-pointer ${isExpanded ? "bg-slate-900/40 border-b-0" : ""}`}
                    >
                      {/* Waktu / ID */}
                      <td className="py-3 px-3">
                        <div className="flex flex-col gap-0.5">
                          <span className="text-white font-mono font-bold text-[10px] tracking-tight">{l.timestamp}</span>
                          <span className="text-[8.5px] font-mono text-slate-500">ID: #{l.id}</span>
                          <span className="text-[8.5px] font-mono font-bold text-cyan-400 uppercase">OP: {l.operatorName || "-"}</span>
                        </div>
                      </td>
                      {/* Resep */}
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[8.5px] font-mono font-black uppercase ${
                              l.productionMode === "MANUAL"
                                ? "bg-amber-950/80 text-amber-400 border border-amber-500/10"
                                : "bg-cyan-950 text-cyan-400"
                            }`}
                          >
                            {l.productionMode === "MANUAL" ? "MANUAL" : "AUTO"}
                          </span>
                          <span className="text-slate-200 font-bold">{l.recipeName}</span>
                        </div>
                      </td>
                      {/* Volume */}
                      <td className="py-3 px-3">
                        <span className="font-mono font-extrabold text-[#00ffd0]">{(Number(l.volume) || 0).toFixed(1)} M³</span>
                      </td>
                      {/* Pelanggan */}
                      <td className="py-3 px-3">
                        <div className="flex flex-col gap-0.5 max-w-[200px] truncate">
                          <span className="text-slate-200 truncate">{l.pelanggan || "-"}</span>
                          <span className="text-[9px] text-[#00ffd0] flex items-center gap-0.5">
                            <MapPin className="w-2.5 h-2.5" />
                            {l.lokasi || "-"}
                          </span>
                        </div>
                      </td>
                      {/* Logistik */}
                      <td className="py-3 px-3">
                        <div className="flex flex-col gap-0.5">
                          <span className="text-slate-200 font-bold flex items-center gap-1">
                            <User className="w-2.5 h-2.5 text-slate-500" />
                            {l.sopir || "-"}
                          </span>
                          <span className="text-[9px] text-slate-400 flex items-center gap-1">
                            <Truck className="w-2.5 h-2.5 text-slate-500" />
                            {l.noKendaraan || "-"}
                          </span>
                        </div>
                      </td>
                      {/* Expander Trigger */}
                      <td className="py-3 px-3 text-right">
                        <button type="button" className="text-cyan-400 hover:text-cyan-200 transition">
                          {isExpanded ? <ChevronUp className="w-4 h-4 ml-auto" /> : <ChevronDown className="w-4 h-4 ml-auto" />}
                        </button>
                      </td>
                    </tr>

                    {/* Expanded Detail Panel */}
                    {isExpanded && (
                      <tr className="bg-[#04070e] border-b border-slate-900">
                        <td colSpan={6} className="py-3 px-4">
                          <div className="border border-slate-900 rounded bg-[#03050a] p-3 text-slate-300">
                            {/* Inner Info Bar */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[9.5px]/[130%] border-b border-slate-900/80 pb-2 mb-3 font-mono text-slate-400 uppercase select-none">
                              <div>
                                TOTAL SIKLUS MIXER: <span className="text-white font-bold">{l.mixingCycles || 1} KALI</span>
                              </div>
                              <div>
                                NILAI SLUMP: <span className="text-white font-bold text-[#fbcfe8]">{(() => {
                                  const raw = String(l.slump || "").trim();
                                  if (!raw) return "12 ± 2 cm";
                                  if (/[±]|(\+\s*\/?\s*[-_])/i.test(raw)) return raw.replace(/\s*\+\s*\/?\s*[-_]\s*/g, " ± ");
                                  const m = raw.match(/(\d+(?:[.,]\d+)?)/);
                                  return m ? `${m[1].replace(",", ".")} ± 2 cm` : `${raw} ± 2`;
                                })()}</span>
                              </div>
                              <div>
                                SUMBER SILO SEMEN: <span className="text-white font-bold text-[#bfdbfe]">{l.siloSemen || "SILO 1"}</span>
                              </div>
                              <div>
                                STATUS LOG:{" "}
                                {l.productionMode === "MANUAL" ? (
                                  <span className="text-amber-400 font-extrabold">MANUAL DETECT</span>
                                ) : (
                                  <span className="text-emerald-400 font-black">TERKALIBRASI PLC</span>
                                )}
                              </div>
                              {l.startTime && (
                                <div className="text-slate-400">
                                  JAM MULAI: <span className="text-white font-bold font-mono">{l.startTime}</span>
                                </div>
                              )}
                              {l.endTime && (
                                <div className="text-slate-400">
                                  JAM SELESAI: <span className="text-white font-bold font-mono">{l.endTime}</span>
                                </div>
                              )}
                              <div className="text-slate-400">
                                OPERATOR BERTUGAS: <span className="text-cyan-300 font-bold uppercase">{l.operatorName || "-"}</span>
                              </div>
                            </div>

                            {/* Aggregates Weighing Grid */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              {/* Left Side: Aggregates Scales */}
                              <div>
                                <span className="text-[10px] font-sans font-black text-cyan-400 uppercase tracking-wider mb-2 block flex items-center gap-1.5 select-none">
                                  <Scale className="w-3.5 h-3.5" />
                                  KILOGRAM MATERIAL AGGREGAT (PENIMBANGAN AKTUAL)
                                </span>
                                <div className="space-y-1.5 font-mono text-xs">
                                  {/* Pasir 1 */}
                                  <div className="flex justify-between items-center bg-slate-950 p-1.5 px-2 rounded-sm border border-slate-900/60">
                                    <span className="text-slate-400 font-bold">{rowLabelPasir1}</span>
                                    <div className="flex items-center gap-3">
                                      <span className="text-slate-500">Tgt: {l.targets?.pasir1 ?? 0} Kg</span>
                                      <span className="text-white font-extrabold">{l.actuals?.pasir1 ?? 0} Kg</span>
                                      {l.targets?.pasir1 ? (
                                        <span
                                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                            calculateDev(l.actuals?.pasir1 ?? 0, l.targets?.pasir1 ?? 0).isOk
                                              ? "text-emerald-400 bg-emerald-950/20"
                                              : "text-amber-400 bg-amber-950/20"
                                          }`}
                                        >
                                          {calculateDev(l.actuals?.pasir1 ?? 0, l.targets?.pasir1 ?? 0).text}
                                        </span>
                                      ) : (
                                        <span className="text-slate-600">-</span>
                                      )}
                                    </div>
                                  </div>

                                  {/* Pasir 2 */}
                                  <div className="flex justify-between items-center bg-slate-950 p-1.5 px-2 rounded-sm border border-slate-900/60">
                                    <span className="text-slate-400 font-bold">{rowLabelPasir2}</span>
                                    <div className="flex items-center gap-3">
                                      <span className="text-slate-500">Tgt: {l.targets?.pasir2 ?? 0} Kg</span>
                                      <span className="text-white font-extrabold">{l.actuals?.pasir2 ?? 0} Kg</span>
                                      {l.targets?.pasir2 ? (
                                        <span
                                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                            calculateDev(l.actuals?.pasir2 ?? 0, l.targets?.pasir2 ?? 0).isOk
                                              ? "text-emerald-400 bg-emerald-950/20"
                                              : "text-amber-400 bg-amber-950/20"
                                          }`}
                                        >
                                          {calculateDev(l.actuals?.pasir2 ?? 0, l.targets?.pasir2 ?? 0).text}
                                        </span>
                                      ) : (
                                        <span className="text-slate-600">-</span>
                                      )}
                                    </div>
                                  </div>

                                  {/* Batu 1 */}
                                  <div className="flex justify-between items-center bg-slate-950 p-1.5 px-2 rounded-sm border border-slate-900/60">
                                    <span className="text-slate-400 font-bold">{rowLabelBatu1}</span>
                                    <div className="flex items-center gap-3">
                                      <span className="text-slate-500">Tgt: {l.targets?.batu1 ?? 0} Kg</span>
                                      <span className="text-white font-extrabold">{l.actuals?.batu1 ?? 0} Kg</span>
                                      {l.targets?.batu1 ? (
                                        <span
                                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                            calculateDev(l.actuals?.batu1 ?? 0, l.targets?.batu1 ?? 0).isOk
                                              ? "text-emerald-400 bg-emerald-950/20"
                                              : "text-amber-400 bg-amber-950/20"
                                          }`}
                                        >
                                          {calculateDev(l.actuals?.batu1 ?? 0, l.targets?.batu1 ?? 0).text}
                                        </span>
                                      ) : (
                                        <span className="text-slate-600">-</span>
                                      )}
                                    </div>
                                  </div>

                                  {/* Batu 2 */}
                                  <div className="flex justify-between items-center bg-slate-950 p-1.5 px-2 rounded-sm border border-slate-900/60">
                                    <span className="text-slate-400 font-bold">{rowLabelBatu2}</span>
                                    <div className="flex items-center gap-3">
                                      <span className="text-slate-500">Tgt: {l.targets?.batu2 ?? 0} Kg</span>
                                      <span className="text-white font-extrabold">{l.actuals?.batu2 ?? 0} Kg</span>
                                      {l.targets?.batu2 ? (
                                        <span
                                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                            calculateDev(l.actuals?.batu2 ?? 0, l.targets?.batu2 ?? 0).isOk
                                              ? "text-emerald-400 bg-emerald-950/20"
                                              : "text-amber-400 bg-amber-950/20"
                                          }`}
                                        >
                                          {calculateDev(l.actuals?.batu2 ?? 0, l.targets?.batu2 ?? 0).text}
                                        </span>
                                      ) : (
                                        <span className="text-slate-600">-</span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </div>

                              {/* Right Side: Fluid & Cement Scales */}
                              <div>
                                <span className="text-[10px] font-sans font-black text-cyan-400 uppercase tracking-wider mb-2 block flex items-center gap-1.5 select-none">
                                  <Flame className="w-3.5 h-3.5" />
                                  FLUIDA, SEMEN &amp; ADITIF (SEMEN TIMBANGAN AKTUAL)
                                </span>
                                <div className="space-y-1.5 font-mono text-xs">
                                  {/* Semen */}
                                  <div className="flex justify-between items-center bg-slate-950 p-1.5 px-2 rounded-sm border border-slate-900/60">
                                    <span className="text-slate-400 font-bold">SEMEN (CEMENT)</span>
                                    <div className="flex items-center gap-3">
                                      <span className="text-slate-500">Tgt: {l.targets?.semen ?? 0} Kg</span>
                                      <span className="text-white font-extrabold">{l.actuals?.semen ?? 0} Kg</span>
                                      {l.targets?.semen ? (
                                        <span
                                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                            calculateDev(l.actuals?.semen ?? 0, l.targets?.semen ?? 0).isOk
                                              ? "text-emerald-400 bg-emerald-950/20"
                                              : "text-amber-400 bg-amber-950/20"
                                          }`}
                                        >
                                          {calculateDev(l.actuals?.semen ?? 0, l.targets?.semen ?? 0).text}
                                        </span>
                                      ) : (
                                        <span className="text-slate-600">-</span>
                                      )}
                                    </div>
                                  </div>

                                  {/* Air */}
                                  <div className="flex justify-between items-center bg-slate-950 p-1.5 px-2 rounded-sm border border-slate-900/60">
                                    <span className="text-slate-400 font-bold">AIR HALUS (WATER)</span>
                                    <div className="flex items-center gap-3">
                                      <span className="text-slate-500">Tgt: {l.targets?.air ?? 0} Kg</span>
                                      <span className="text-white font-extrabold">{l.actuals?.air ?? 0} Kg</span>
                                      {l.targets?.air ? (
                                        <span
                                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                            calculateDev(l.actuals?.air ?? 0, l.targets?.air ?? 0).isOk
                                              ? "text-emerald-400 bg-emerald-950/20"
                                              : "text-amber-400 bg-amber-950/20"
                                          }`}
                                        >
                                          {calculateDev(l.actuals?.air ?? 0, l.targets?.air ?? 0).text}
                                        </span>
                                      ) : (
                                        <span className="text-slate-600">-</span>
                                      )}
                                    </div>
                                  </div>

                                  {/* Error notification footer */}
                                  <div className="bg-slate-950/50 p-2 rounded flex gap-2 items-start text-[9px] text-slate-400">
                                    <AlertCircle className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                                    <span>
                                      Semua batch diproses secara real-time melalui mikrokontroler PLC deviasi timbangan. Ambang toleransi standar deviasi penimbangan aggregat diatur maksimal ±3.0%, dan semen/air maksimal ±2.0% dari target Jobmix.
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
