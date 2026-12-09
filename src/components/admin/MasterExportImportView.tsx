import React, { useState, useRef, useEffect } from "react";
import {
  Download,
  Upload,
  FlaskConical,
  Truck,
  Building2,
  Users,
  Gauge,
  Building,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  FileJson,
  RefreshCw,
  ArrowLeftRight,
  X,
} from "lucide-react";
import {
  MasterExportCategories,
  MasterExportBundle,
  ImportMergeMode,
  getMasterDataCounts,
  buildMasterExportBundle,
  downloadMasterJsonFile,
  parseMasterImportJson,
  applyMasterBundleImport,
} from "../../lib/masterDataTransfer";

const DEFAULT_EXPORT_SELECTION: MasterExportCategories = {
  jmf: true,
  driverArmada: true,
  customers: true,
  users: false,
  slumpCalibration: false,
  companyProfile: false,
};

export const MasterExportImportView: React.FC = () => {
  const [counts, setCounts] = useState(() => getMasterDataCounts());
  const [exportSelection, setExportSelection] = useState<MasterExportCategories>(DEFAULT_EXPORT_SELECTION);

  // Import states
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingBundle, setPendingBundle] = useState<MasterExportBundle | null>(null);
  const [pendingFileName, setPendingFileName] = useState<string>("");
  const [importSelection, setImportSelection] = useState<MasterExportCategories>({
    jmf: false,
    driverArmada: false,
    customers: false,
    users: false,
    slumpCalibration: false,
    companyProfile: false,
  });
  const [importMode, setImportMode] = useState<ImportMergeMode>("replace");

  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const refreshCounts = () => setCounts(getMasterDataCounts());

  useEffect(() => {
    const events = [
      "jmf_database_updated",
      "driver_armada_updated",
      "customer_list_updated",
      "user_database_updated",
      "company_settings_updated",
    ];
    events.forEach((ev) => window.addEventListener(ev, refreshCounts));
    return () => {
      events.forEach((ev) => window.removeEventListener(ev, refreshCounts));
    };
  }, []);

  useEffect(() => {
    if (successMsg) {
      const t = setTimeout(() => setSuccessMsg(null), 5000);
      return () => clearTimeout(t);
    }
  }, [successMsg]);

  useEffect(() => {
    if (errorMsg) {
      const t = setTimeout(() => setErrorMsg(null), 5000);
      return () => clearTimeout(t);
    }
  }, [errorMsg]);

  const toggleExportCat = (key: keyof MasterExportCategories) => {
    setExportSelection((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const selectAllExport = (checked: boolean) => {
    setExportSelection({
      jmf: checked,
      driverArmada: checked,
      customers: checked,
      users: checked,
      slumpCalibration: checked,
      companyProfile: checked,
    });
  };

  const handleExportMaster = () => {
    setErrorMsg(null);
    const anyChecked = Object.values(exportSelection).some(Boolean);
    if (!anyChecked) {
      setErrorMsg("Pilih minimal satu kategori data untuk di-export.");
      return;
    }

    const bundle = buildMasterExportBundle(exportSelection);
    const bpSlug = (bundle.sourcePlantCode || "BP").replace(/[^a-zA-Z0-9_-]/g, "_");
    const dateSlug = new Date().toISOString().slice(0, 10);
    const filename = `Master_Data_${bpSlug}_${dateSlug}.json`;

    downloadMasterJsonFile(filename, bundle);
    setSuccessMsg(
      `File "${filename}" berhasil dibuat! Salin file ini ke komputer BP lain lalu gunakan menu Import.`
    );
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const { bundle, error } = parseMasterImportJson(text);
      if (!bundle) {
        setErrorMsg(error || "File tidak valid.");
        setPendingBundle(null);
        setPendingFileName("");
        return;
      }

      setPendingBundle(bundle);
      setPendingFileName(file.name);
      setImportSelection({
        jmf: Array.isArray(bundle.data.jmfList),
        driverArmada: Array.isArray(bundle.data.driverArmadaList),
        customers: Array.isArray(bundle.data.customerList),
        users: Array.isArray(bundle.data.users),
        slumpCalibration: Array.isArray(bundle.data.slumpCalibrations),
        companyProfile: Boolean(bundle.data.companyProfile),
      });
    } catch {
      setErrorMsg("Gagal membaca file. Pastikan file berformat .json.");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleConfirmImport = () => {
    if (!pendingBundle) return;
    setErrorMsg(null);

    const anySelected =
      (importSelection.jmf && Array.isArray(pendingBundle.data.jmfList)) ||
      (importSelection.driverArmada && Array.isArray(pendingBundle.data.driverArmadaList)) ||
      (importSelection.customers && Array.isArray(pendingBundle.data.customerList)) ||
      (importSelection.users && Array.isArray(pendingBundle.data.users)) ||
      (importSelection.slumpCalibration && Array.isArray(pendingBundle.data.slumpCalibrations)) ||
      (importSelection.companyProfile && Boolean(pendingBundle.data.companyProfile));

    if (!anySelected) {
      setErrorMsg("Centang minimal satu kategori data yang ada di file untuk di-import.");
      return;
    }

    const res = applyMasterBundleImport(pendingBundle, importSelection, importMode);
    refreshCounts();

    const parts: string[] = [];
    if (importSelection.jmf && pendingBundle.data.jmfList) parts.push(`${res.jmf} Resep JMF`);
    if (importSelection.driverArmada && pendingBundle.data.driverArmadaList)
      parts.push(`${res.driverArmada} Driver & Armada`);
    if (importSelection.customers && pendingBundle.data.customerList) parts.push(`${res.customers} Pelanggan`);
    if (importSelection.users && pendingBundle.data.users) parts.push(`${res.users} User`);
    if (importSelection.slumpCalibration && pendingBundle.data.slumpCalibrations)
      parts.push(`${res.slumpCalibration} Kalibrasi Slump`);
    if (res.companyProfile) parts.push("Profil Perusahaan");

    setSuccessMsg(
      `Import selesai (${importMode === "replace" ? "Samakan Persis" : "Gabungkan"}): ${parts.join(", ")} berhasil diterapkan!`
    );
    setPendingBundle(null);
    setPendingFileName("");
  };

  const categoryRows: Array<{
    key: keyof MasterExportCategories;
    label: string;
    desc: string;
    icon: React.ReactNode;
    currentText: string;
  }> = [
    {
      key: "jmf",
      label: "Job Mix Formula (JMF)",
      desc: "Mutu beton & komposisi Pasir 1/2, Batu 1/2, Semen, Air, Aditif",
      icon: <FlaskConical size={15} className="text-cyan-400" />,
      currentText: `${counts.jmf} Resep`,
    },
    {
      key: "driverArmada",
      label: "Driver dan Armada (TM)",
      desc: "Nomor TM, Nomor Polisi, dan Nama Sopir Truck Mixer",
      icon: <Truck size={15} className="text-emerald-400" />,
      currentText: `${counts.driverArmada} Unit`,
    },
    {
      key: "customers",
      label: "Daftar Pelanggan & Proyek",
      desc: "Nama Pelanggan dan Lokasi Proyek untuk pilihan cepat di Konfigurasi Batch",
      icon: <Building2 size={15} className="text-amber-400" />,
      currentText: `${counts.customers} Data`,
    },
    {
      key: "users",
      label: "Manajemen User & Operator",
      desc: "Akun login Operator, Admin, Logistik, Supervisor, Direktur",
      icon: <Users size={15} className="text-indigo-400" />,
      currentText: `${counts.users} Akun`,
    },
    {
      key: "slumpCalibration",
      label: "Kalibrasi Slump",
      desc: "Titik kalibrasi ampere mixer terhadap estimasi slump",
      icon: <Gauge size={15} className="text-purple-400" />,
      currentText: `${counts.slumpCalibration} Titik`,
    },
    {
      key: "companyProfile",
      label: "Profil Perusahaan (Header Tiket)",
      desc: "Nama perusahaan, tagline, dan logo untuk cetak bukti timbang",
      icon: <Building size={15} className="text-sky-400" />,
      currentText: counts.companyProfile ? "Tersedia" : "Default",
    },
  ];

  const getFileCountBadge = (key: keyof MasterExportCategories): string | null => {
    if (!pendingBundle) return null;
    const d = pendingBundle.data;
    switch (key) {
      case "jmf":
        return Array.isArray(d.jmfList) ? `${d.jmfList.length} Resep` : null;
      case "driverArmada":
        return Array.isArray(d.driverArmadaList) ? `${d.driverArmadaList.length} Unit` : null;
      case "customers":
        return Array.isArray(d.customerList) ? `${d.customerList.length} Data` : null;
      case "users":
        return Array.isArray(d.users) ? `${d.users.length} Akun` : null;
      case "slumpCalibration":
        return Array.isArray(d.slumpCalibrations) ? `${d.slumpCalibrations.length} Titik` : null;
      case "companyProfile":
        return d.companyProfile ? "Ada di File" : null;
    }
  };

  return (
    <div className="flex-1 flex flex-col gap-3 min-h-0 overflow-y-auto pr-1 select-none">
      {/* Header Banner */}
      <div className="bg-[#0b1329]/90 border border-[#1e293b]/80 rounded-[6px] p-4 flex flex-wrap items-center justify-between gap-3 shrink-0 shadow-md">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-cyan-950/50 border border-cyan-700/40 rounded-[6px] text-[#00ffd0]">
            <ArrowLeftRight size={20} />
          </div>
          <div>
            <h3 className="text-sm font-sans font-black text-white uppercase tracking-wider">
              EXPORT &amp; IMPORT DATA MASTER ANTAR BATCHING PLANT
            </h3>
            <p className="text-[9.5px] font-mono text-cyan-400 uppercase tracking-wide mt-0.5">
              Salin 100% Data Sopir, Nomor TM, JMF, dan Pelanggan dari 1 Komputer ke BP Lain dalam Sekali Klik
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 px-3 py-1.5 rounded bg-emerald-950/40 border border-emerald-500/35 text-[9.5px] font-mono font-bold text-emerald-300">
          <ShieldCheck size={14} className="shrink-0" />
          <span>AMAN: KODE BP, COM PORT, RELAY &amp; LOG PRODUKSI TIDAK TERTIMPA</span>
        </div>
      </div>

      {/* Feedback Banner */}
      {(successMsg || errorMsg) && (
        <div
          className={`px-4 py-2.5 rounded-[6px] border flex items-center gap-2 text-xs font-mono font-bold shrink-0 ${
            successMsg
              ? "bg-emerald-950/70 border-emerald-500/50 text-emerald-300"
              : "bg-rose-950/70 border-rose-500/50 text-rose-300"
          }`}
        >
          {successMsg ? <CheckCircle2 size={16} className="shrink-0" /> : <AlertTriangle size={16} className="shrink-0" />}
          <span>{successMsg || errorMsg}</span>
        </div>
      )}

      {/* Two Column Layout: Export & Import */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 gap-4 min-h-0">
        {/* LEFT CARD: EXPORT */}
        <div className="bg-[#0b1329]/85 border border-[#1e293b]/80 rounded-[6px] p-4 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <Download size={16} className="text-[#00ffd0]" />
                <div>
                  <h4 className="text-xs font-sans font-black text-white uppercase tracking-wider">
                    1. EXPORT DATA MASTER (.JSON)
                  </h4>
                  <p className="text-[9px] font-mono text-slate-400">
                    Unduh data dari komputer BP sumber untuk dipindahkan ke komputer BP lain
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => selectAllExport(true)}
                  className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[9px] font-mono font-bold text-cyan-300 cursor-pointer"
                >
                  PILIH SEMUA
                </button>
                <button
                  type="button"
                  onClick={() => setExportSelection(DEFAULT_EXPORT_SELECTION)}
                  className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[9px] font-mono font-bold text-slate-400 cursor-pointer"
                >
                  UTAMA SAJA
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {categoryRows.map((cat) => {
                const checked = exportSelection[cat.key];
                return (
                  <label
                    key={cat.key}
                    className={`flex items-center justify-between gap-3 p-2.5 rounded-[5px] border cursor-pointer transition-colors ${
                      checked
                        ? "bg-[#0d1c36] border-cyan-500/45"
                        : "bg-[#060a14] border-slate-800/80 opacity-75 hover:opacity-100"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleExportCat(cat.key)}
                        className="w-4 h-4 accent-[#00ffd0] cursor-pointer shrink-0"
                      />
                      <div className="shrink-0">{cat.icon}</div>
                      <div className="min-w-0">
                        <div className="text-[11px] font-sans font-black text-white uppercase truncate">
                          {cat.label}
                        </div>
                        <div className="text-[9px] font-mono text-slate-400 truncate">{cat.desc}</div>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-[#05080e] border border-slate-700 text-[9.5px] font-mono font-bold text-cyan-300 shrink-0">
                      {cat.currentText}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="pt-2 border-t border-slate-800/80 space-y-2">
            <button
              type="button"
              onClick={handleExportMaster}
              className="w-full h-10 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-sans font-black text-xs uppercase tracking-wider rounded-[5px] flex items-center justify-center gap-2 cursor-pointer shadow-[0_0_16px_rgba(6,182,212,0.3)] transition-colors"
            >
              <Download size={15} />
              <span>EXPORT FILE MASTER (.JSON) SEKARANG</span>
            </button>
            <p className="text-[9px] font-mono text-slate-400 text-center">
              Setelah terunduh, kirim file .json ke Komputer BP#2 / BP#3 via Flashdisk, WA Web, atau Jaringan Lokal.
            </p>
          </div>
        </div>

        {/* RIGHT CARD: IMPORT */}
        <div className="bg-[#0b1329]/85 border border-[#1e293b]/80 rounded-[6px] p-4 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <Upload size={16} className="text-amber-400" />
                <div>
                  <h4 className="text-xs font-sans font-black text-white uppercase tracking-wider">
                    2. IMPORT DATA MASTER (.JSON)
                  </h4>
                  <p className="text-[9px] font-mono text-slate-400">
                    Muat file hasil Export dari komputer BP lain ke komputer ini
                  </p>
                </div>
              </div>
              {pendingBundle && (
                <button
                  type="button"
                  onClick={() => {
                    setPendingBundle(null);
                    setPendingFileName("");
                  }}
                  className="px-2 py-1 rounded bg-slate-900 hover:bg-rose-950 border border-slate-700 text-[9px] font-mono font-bold text-rose-300 flex items-center gap-1 cursor-pointer"
                >
                  <X size={11} /> BATAL
                </button>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileSelected}
              className="hidden"
            />

            {!pendingBundle ? (
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-slate-700 hover:border-amber-400/70 bg-[#060a14] hover:bg-[#0b1426] rounded-[6px] p-8 flex flex-col items-center justify-center text-center gap-3 cursor-pointer transition-colors"
              >
                <div className="p-3 rounded-full bg-amber-950/40 border border-amber-500/40 text-amber-300">
                  <FileJson size={28} />
                </div>
                <div>
                  <div className="text-xs font-sans font-black text-white uppercase tracking-wider">
                    KLIK UNTUK PILIH FILE BACKUP (.JSON)
                  </div>
                  <div className="text-[9.5px] font-mono text-slate-400 mt-1">
                    Mendukung file Master Gabungan maupun Export per-menu (JMF / Armada / Pelanggan)
                  </div>
                </div>
                <span className="px-4 py-1.5 rounded bg-amber-500/20 border border-amber-400/50 text-[10px] font-mono font-black text-amber-300 uppercase">
                  PILIH FILE .JSON
                </span>
              </div>
            ) : (
              <div className="space-y-3">
                {/* File metadata */}
                <div className="bg-[#060a14] border border-amber-500/40 rounded-[5px] p-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10.5px] font-mono font-black text-amber-300 truncate">
                      FILE: {pendingFileName}
                    </div>
                    <div className="text-[9px] font-mono text-slate-400">
                      Sumber: <span className="text-white font-bold">{pendingBundle.sourcePlantCode}</span> (
                      {pendingBundle.sourcePlantName}) •{" "}
                      {new Date(pendingBundle.exportedAt).toLocaleString("id-ID")}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[9px] font-mono font-bold text-slate-200 cursor-pointer shrink-0"
                  >
                    GANTI FILE
                  </button>
                </div>

                {/* Categories present in file */}
                <div className="space-y-1.5">
                  <div className="text-[9.5px] font-mono font-black text-slate-300 uppercase">
                    CENTANG DATA YANG AKAN DITERAPKAN:
                  </div>
                  {categoryRows.map((cat) => {
                    const badge = getFileCountBadge(cat.key);
                    const available = badge !== null;
                    const checked = available && importSelection[cat.key];
                    return (
                      <label
                        key={cat.key}
                        className={`flex items-center justify-between gap-2 p-2 rounded-[5px] border transition-colors ${
                          !available
                            ? "bg-[#05080e] border-slate-900 opacity-40 cursor-not-allowed"
                            : checked
                            ? "bg-[#1a160a] border-amber-500/45 cursor-pointer"
                            : "bg-[#060a14] border-slate-800 cursor-pointer"
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            disabled={!available}
                            checked={checked}
                            onChange={() =>
                              available &&
                              setImportSelection((prev) => ({ ...prev, [cat.key]: !prev[cat.key] }))
                            }
                            className="w-4 h-4 accent-amber-400 cursor-pointer shrink-0"
                          />
                          <div className="shrink-0">{cat.icon}</div>
                          <span className="text-[10.5px] font-sans font-bold text-white uppercase truncate">
                            {cat.label}
                          </span>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[9px] font-mono font-black shrink-0 ${
                            available
                              ? "bg-amber-950/60 border border-amber-500/40 text-amber-300"
                              : "bg-slate-900 text-slate-500"
                          }`}
                        >
                          {available ? badge : "Tidak Ada"}
                        </span>
                      </label>
                    );
                  })}
                </div>

                {/* Merge Mode selector */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setImportMode("replace")}
                    className={`p-2 rounded-[5px] border text-left cursor-pointer transition-colors ${
                      importMode === "replace"
                        ? "bg-amber-950/60 border-amber-400 text-white"
                        : "bg-[#060a14] border-slate-800 text-slate-400 hover:border-slate-700"
                    }`}
                  >
                    <div className="text-[10px] font-sans font-black uppercase text-amber-300">
                      SAMAKAN PERSIS (REPLACE)
                    </div>
                    <div className="text-[8.5px] font-mono text-slate-300 mt-0.5">
                      Isi kategori dicentang diganti 100% sama persis dengan file.
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setImportMode("merge")}
                    className={`p-2 rounded-[5px] border text-left cursor-pointer transition-colors ${
                      importMode === "merge"
                        ? "bg-cyan-950/60 border-cyan-400 text-white"
                        : "bg-[#060a14] border-slate-800 text-slate-400 hover:border-slate-700"
                    }`}
                  >
                    <div className="text-[10px] font-sans font-black uppercase text-cyan-300">
                      GABUNGKAN (MERGE)
                    </div>
                    <div className="text-[8.5px] font-mono text-slate-300 mt-0.5">
                      Tambah data baru &amp; update yang cocok tanpa menghapus data lama.
                    </div>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-slate-800/80 space-y-2">
            <button
              type="button"
              disabled={!pendingBundle}
              onClick={handleConfirmImport}
              className={`w-full h-10 font-sans font-black text-xs uppercase tracking-wider rounded-[5px] flex items-center justify-center gap-2 transition-colors ${
                pendingBundle
                  ? "bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer shadow-[0_0_16px_rgba(245,158,11,0.3)]"
                  : "bg-slate-800 text-slate-500 cursor-not-allowed"
              }`}
            >
              <RefreshCw size={15} />
              <span>TERAPKAN IMPORT KE KOMPUTER INI</span>
            </button>
            <p className="text-[9px] font-mono text-slate-400 text-center">
              Data langsung aktif di Layar Produksi &amp; Menu Admin tanpa perlu restart komputer.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
