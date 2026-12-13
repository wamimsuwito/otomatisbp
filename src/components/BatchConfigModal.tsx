import React, { useState, useEffect, useRef, useMemo } from "react";
import { X, AlertTriangle, ChevronDown, Radio } from "lucide-react";
import {
  DriverArmadaItem,
  loadDriverArmadaList,
} from "./admin/DriverArmadaManagement";
import {
  CustomerItem,
  loadCustomerList,
} from "./admin/CustomerManagement";

export interface Recipe {
  id: string;
  name: string;
  targets: Record<string, number>;
}

export interface StandbyRfidArmada {
  rfidTag: string;
  noTm: string;
  noPolisi: string;
  namaDriver: string;
  noKendaraan: string;
  scannedAt: string;
}

interface BatchConfigModalProps {
  recipes: Recipe[];
  onClose: () => void;
  siloWeights?: number[];
  jumlahSilo?: number;
  maxMixingCapacity?: number;
  standbyRfidArmada?: StandbyRfidArmada | null;
  onConfirm: (config: {
    recipe: Recipe;
    volume: number;
    topupVolume?: number;
    mixingCycles: number;
    slump: string;
    siloSemen: string;
    mixingTime: number;
    pelanggan: string;
    lokasi: string;
    noKendaraan: string;
    sopir: string;
  }) => void;
}

interface DropdownOption<T = unknown> {
  value: string;
  label: string;
  sublabel?: string;
  raw?: T;
}

interface SearchableDropdownProps<T> {
  value: string;
  onChange: (val: string) => void;
  options: DropdownOption<T>[];
  onSelectOption: (option: DropdownOption<T>) => void;
  placeholder: string;
  emptyText?: string;
}

function SearchableDropdown<T>({
  value,
  onChange,
  options,
  onSelectOption,
  placeholder,
  emptyText = "Tidak ada data cocok",
}: SearchableDropdownProps<T>) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filteredOptions = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.value.toLowerCase().includes(q) ||
        (opt.sublabel && opt.sublabel.toLowerCase().includes(q))
    );
  }, [options, value]);

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <input
          type="text"
          value={value}
          placeholder={placeholder}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setIsOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setIsOpen(false);
            } else if (e.key === "Enter" && isOpen && filteredOptions.length > 0) {
              e.preventDefault();
              onSelectOption(filteredOptions[0]);
              setIsOpen(false);
            }
          }}
          className="w-full h-[38px] bg-[#070b13] border border-slate-800 hover:border-slate-700 focus:border-cyan-400 focus:shadow-[0_0_8px_rgba(34,211,238,0.25)] text-white text-[12px] font-sans rounded-[4px] pl-3 pr-14 outline-hidden transition-all placeholder:text-slate-650"
        />
        {value && (
          <button
            type="button"
            tabIndex={-1}
            onClick={() => {
              onChange("");
              setIsOpen(true);
            }}
            title="Hapus"
            className="absolute right-8 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200 p-1 cursor-pointer"
          >
            <X size={12} />
          </button>
        )}
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setIsOpen((prev) => !prev)}
          title="Tampilkan daftar"
          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-cyan-400 p-1 cursor-pointer"
        >
          <ChevronDown
            size={14}
            className={`transition-transform ${isOpen ? "rotate-180 text-cyan-400" : ""}`}
          />
        </button>
      </div>

      {isOpen && (
        <div className="absolute left-0 right-0 mt-1 z-50 max-h-44 overflow-y-auto bg-[#0b1329] border border-cyan-500/40 rounded-[4px] shadow-[0_12px_28px_rgba(0,0,0,0.85)] scrollbar-thin">
          {filteredOptions.length === 0 ? (
            <div className="px-3 py-2 text-[11px] font-mono text-slate-500">
              {options.length === 0
                ? "Belum ada data di menu Admin"
                : emptyText}
            </div>
          ) : (
            filteredOptions.map((opt, idx) => (
              <button
                key={`${opt.value}-${opt.sublabel || ""}-${idx}`}
                type="button"
                onMouseDown={(e) => {
                  // Use onMouseDown so selection executes cleanly before input blur/outside handlers
                  e.preventDefault();
                  onSelectOption(opt);
                  setIsOpen(false);
                }}
                className="w-full text-left px-3 py-2 hover:bg-cyan-950/70 border-b border-slate-800/60 last:border-b-0 transition-colors cursor-pointer flex items-center justify-between gap-2"
              >
                <span className="text-[12px] font-sans font-bold text-white truncate">
                  {opt.label}
                </span>
                {opt.sublabel && (
                  <span className="text-[10px] font-mono text-cyan-300/80 shrink-0 truncate max-w-[55%]">
                    {opt.sublabel}
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

export const BatchConfigModal: React.FC<BatchConfigModalProps> = ({
  recipes,
  onClose,
  siloWeights,
  jumlahSilo = 6,
  maxMixingCapacity = 3.5,
  standbyRfidArmada = null,
  onConfirm,
}) => {
  // State variables for fields
  const [selectedRecipeId, setSelectedRecipeId] = useState<string>("");
  const [volume, setVolume] = useState<string>("");
  const [topupVolume, setTopupVolume] = useState<string>("");
  const [jumlahMixing, setJumlahMixing] = useState<string>("");
  const [slump, setSlump] = useState<string>("12 cm");
  const [siloSemen, setSiloSemen] = useState<string>(() => {
    return localStorage.getItem('active_silo_semen') || "Silo 3 - 28.290 kg";
  });

  useEffect(() => {
    const match = siloSemen.match(/Silo\s*(\d+)/i);
    if (match && siloWeights) {
      const idx = parseInt(match[1], 10) - 1;
      if (idx >= 0 && idx < jumlahSilo) {
        const currentWeight = siloWeights[idx];
        setSiloSemen(`Silo ${idx + 1} - ${currentWeight.toLocaleString('id-ID')} kg`);
      }
    }
  }, [siloWeights]);

  const [mixingTime, setMixingTime] = useState<string>(() => {
    return localStorage.getItem('active_mixing_time') || "10";
  });

  // Save mixingTime to localStorage when changed
  useEffect(() => {
    if (mixingTime) {
      localStorage.setItem('active_mixing_time', mixingTime);
    }
  }, [mixingTime]);

  const [pelanggan, setPelanggan] = useState<string>("");
  const [lokasi, setLokasi] = useState<string>("");
  const [noTm, setNoTm] = useState<string>(() => standbyRfidArmada?.noTm || "");
  const [noPolisi, setNoPolisi] = useState<string>(() => standbyRfidArmada?.noPolisi || "");
  const [sopir, setSopir] = useState<string>(() => standbyRfidArmada?.namaDriver || "");
  const [rfidFilledSource, setRfidFilledSource] = useState<StandbyRfidArmada | null>(
    () => standbyRfidArmada || null
  );

  // Jika kartu RFID baru ditempel saat modal Konfigurasi Batch sedang terbuka, auto-isi bila masih kosong / sebelumnya dari RFID
  useEffect(() => {
    if (!standbyRfidArmada) return;
    if ((!noTm.trim() && !noPolisi.trim() && !sopir.trim()) || rfidFilledSource) {
      setNoTm(standbyRfidArmada.noTm);
      setNoPolisi(standbyRfidArmada.noPolisi);
      setSopir(standbyRfidArmada.namaDriver);
      setRfidFilledSource(standbyRfidArmada);
    }
  }, [standbyRfidArmada]);

  // Master data synced from Admin
  const [customerList, setCustomerList] = useState<CustomerItem[]>(() => loadCustomerList());
  const [driverArmadaList, setDriverArmadaList] = useState<DriverArmadaItem[]>(() =>
    loadDriverArmadaList()
  );

  useEffect(() => {
    const reloadCustomers = () => setCustomerList(loadCustomerList());
    const reloadArmada = () => setDriverArmadaList(loadDriverArmadaList());
    const handleStorage = () => {
      reloadCustomers();
      reloadArmada();
    };

    window.addEventListener("customer_list_updated", reloadCustomers);
    window.addEventListener("driver_armada_updated", reloadArmada);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("customer_list_updated", reloadCustomers);
      window.removeEventListener("driver_armada_updated", reloadArmada);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const customerOptions = useMemo<DropdownOption<CustomerItem>[]>(
    () =>
      customerList.map((c) => ({
        value: c.namaPelanggan,
        label: c.namaPelanggan,
        sublabel: c.lokasi,
        raw: c,
      })),
    [customerList]
  );

  const locationOptions = useMemo<DropdownOption<CustomerItem>[]>(() => {
    const seen = new Set<string>();
    const opts: DropdownOption<CustomerItem>[] = [];
    customerList.forEach((c) => {
      const key = `${c.lokasi.trim().toLowerCase()}`;
      if (c.lokasi.trim() && !seen.has(key)) {
        seen.add(key);
        opts.push({
          value: c.lokasi,
          label: c.lokasi,
          sublabel: c.namaPelanggan,
          raw: c,
        });
      }
    });
    return opts;
  }, [customerList]);

  const noTmOptions = useMemo<DropdownOption<DriverArmadaItem>[]>(
    () =>
      driverArmadaList.map((d) => ({
        value: d.noTm,
        label: d.noTm,
        sublabel: `${d.noPolisi} • ${d.namaDriver}`,
        raw: d,
      })),
    [driverArmadaList]
  );

  const noPolisiOptions = useMemo<DropdownOption<DriverArmadaItem>[]>(
    () =>
      driverArmadaList.map((d) => ({
        value: d.noPolisi,
        label: d.noPolisi,
        sublabel: `${d.noTm} • ${d.namaDriver}`,
        raw: d,
      })),
    [driverArmadaList]
  );

  const sopirOptions = useMemo<DropdownOption<DriverArmadaItem>[]>(() => {
    const seen = new Set<string>();
    const opts: DropdownOption<DriverArmadaItem>[] = [];
    driverArmadaList.forEach((d) => {
      const key = d.namaDriver.trim().toLowerCase();
      if (d.namaDriver.trim() && !seen.has(key)) {
        seen.add(key);
        opts.push({
          value: d.namaDriver,
          label: d.namaDriver,
          sublabel: `${d.noTm} • ${d.noPolisi}`,
          raw: d,
        });
      }
    });
    return opts;
  }, [driverArmadaList]);

  // Manage whether volume-to-mixing auto-calculation has been manually overridden
  const [isMixingOverridden, setIsMixingOverridden] = useState(false);

  const parsedVolume = parseFloat(volume);
  const hasValidVolume = !isNaN(parsedVolume) && parsedVolume > 0;
  const parsedTopup = topupVolume.trim() === "" ? 0 : parseFloat(topupVolume);
  const isTopupInvalid =
    topupVolume.trim() !== "" &&
    (isNaN(parsedTopup) || parsedTopup < 0 || (hasValidVolume && parsedTopup >= parsedVolume));
  const validTopupNum =
    !isTopupInvalid && !isNaN(parsedTopup) && parsedTopup > 0
      ? parseFloat(parsedTopup.toFixed(2))
      : 0;
  const effectiveMixVolume =
    hasValidVolume && !isTopupInvalid
      ? parseFloat(Math.max(0, parsedVolume - validTopupNum).toFixed(2))
      : 0;

  // Auto calculate "Jumlah Mixing" from physical mixing volume (Volume - Topup) unless overridden
  useEffect(() => {
    if (!isMixingOverridden) {
      if (effectiveMixVolume > 0) {
        const capMix = maxMixingCapacity > 0 ? maxMixingCapacity : 3.5;
        const autoMixing = Math.ceil(effectiveMixVolume / capMix);
        setJumlahMixing(autoMixing.toString());
      } else {
        setJumlahMixing("");
      }
    }
  }, [effectiveMixVolume, isMixingOverridden, maxMixingCapacity]);

  // Validation
  const missingFields: string[] = [];
  if (!selectedRecipeId) missingFields.push("Mutu Beton");
  if (!volume || !hasValidVolume) missingFields.push("Volume");
  if (isTopupInvalid) missingFields.push("Topup harus < Volume");
  if (!jumlahMixing || isNaN(parseInt(jumlahMixing)) || parseInt(jumlahMixing) <= 0) missingFields.push("Jumlah Mixing");
  if (!slump) missingFields.push("Slump");
  if (!siloSemen) missingFields.push("Pilih Silo Semen");
  if (!mixingTime || isNaN(parseInt(mixingTime)) || parseInt(mixingTime) <= 0) missingFields.push("Waktu Mixing");

  const isFormComplete = missingFields.length === 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFormComplete) return;

    const recipe = recipes.find((r) => r.id === selectedRecipeId);
    if (!recipe) return;

    const combinedNoKendaraan = [noTm.trim(), noPolisi.trim()]
      .filter(Boolean)
      .join(" - ");

    onConfirm({
      recipe,
      volume: parseFloat(volume),
      topupVolume: validTopupNum,
      mixingCycles: parseInt(jumlahMixing),
      slump,
      siloSemen,
      mixingTime: parseInt(mixingTime),
      pelanggan: pelanggan.trim(),
      lokasi: lokasi.trim(),
      noKendaraan: combinedNoKendaraan,
      sopir: sopir.trim(),
    });
  };

  return (
    <div className="fixed inset-0 z-[1300] flex items-center justify-center p-4 bg-black/75 select-none">
      <div
        className="relative w-full max-w-[430px] h-[92vh] max-h-[820px] bg-[#0c111e] border border-slate-800 rounded-[8px] shadow-[0_20px_50px_rgba(0,0,0,0.8)] flex flex-col overflow-hidden text-left"
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-slate-800/80 sticky top-0 bg-[#0c111e] z-10 shrink-0">
          <h2 className="text-white font-sans font-black text-[15px] tracking-wide uppercase select-none">
            Konfigurasi Batch
          </h2>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white transition-colors cursor-pointer p-0.5"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Container Form */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-4 space-y-4 scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-slate-900/60"
        >
          {/* Mutu Beton Dropdown */}
          <div className="space-y-1.5">
            <label className="block text-slate-350 text-[11.5px] font-bold font-sans">
              Mutu Beton <span className="text-red-500 font-black">*</span>
            </label>
            <div className="relative">
              <select
                value={selectedRecipeId}
                onChange={(e) => setSelectedRecipeId(e.target.value)}
                className="w-full h-[38px] bg-[#070b13] border border-slate-800 hover:border-slate-700 focus:border-cyan-400 focus:shadow-[0_0_8px_rgba(34,211,238,0.25)] text-white text-[12px] font-sans rounded-[4px] px-3.5 pr-10 outline-hidden appearance-none transition-all cursor-pointer"
              >
                <option value="" disabled className="text-slate-500 italic bg-[#0c111e]">Pilih mutu beton</option>
                {recipes.map((r) => (
                  <option key={r.id} value={r.id} className="text-white bg-[#0c111e] py-1.5">
                    {r.name}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={14}
                className="absolute right-3.5 top-[12px] text-slate-500 pointer-events-none"
              />
            </div>
          </div>

          {/* Volume Target, Topup, and Jumlah Mixing Row */}
          <div className="space-y-2">
            <div className="grid grid-cols-12 gap-2.5">
              {/* Volume Target */}
              <div className="col-span-5 space-y-1.5">
                <label className="block text-slate-350 text-[11.5px] font-bold font-sans">
                  Volume (m³) <span className="text-red-500 font-black">*</span>
                </label>
                <input
                  type="text"
                  placeholder="Target m³"
                  value={volume}
                  onChange={(e) => {
                    const cleaned = e.target.value
                      .replace(/[^0-9.]/g, "")
                      .replace(/(\..*)\./g, "$1");
                    setVolume(cleaned);
                  }}
                  className="w-full h-[38px] bg-[#070b13] border border-slate-800 hover:border-slate-700 focus:border-cyan-400 focus:shadow-[0_0_8px_rgba(34,211,238,0.25)] text-white text-[12px] font-mono rounded-[4px] px-2.5 outline-hidden transition-all placeholder:text-slate-600 placeholder:italic placeholder:font-sans"
                />
              </div>

              {/* Topup (m³) */}
              <div className="col-span-3 space-y-1.5">
                <label
                  className="block text-amber-300/90 text-[11.5px] font-bold font-sans truncate"
                  title="Volume topup (sudah ada di mobil / dihitung 100% JMF)"
                >
                  Topup (m³)
                </label>
                <input
                  type="text"
                  placeholder="0"
                  value={topupVolume}
                  onChange={(e) => {
                    const cleaned = e.target.value
                      .replace(/[^0-9.]/g, "")
                      .replace(/(\..*)\./g, "$1");
                    setTopupVolume(cleaned);
                  }}
                  className={`w-full h-[38px] bg-[#070b13] border ${
                    isTopupInvalid
                      ? "border-rose-500 focus:border-rose-400"
                      : validTopupNum > 0
                        ? "border-amber-500/70 focus:border-amber-400 shadow-[0_0_6px_rgba(245,158,11,0.2)]"
                        : "border-slate-800 hover:border-slate-700 focus:border-amber-400"
                  } text-white text-[12px] font-mono rounded-[4px] px-2.5 outline-hidden transition-all placeholder:text-slate-600`}
                />
              </div>

              {/* Jumlah Mixing */}
              <div className="col-span-4 space-y-1.5">
                <label className="block text-slate-350 text-[11.5px] font-bold font-sans truncate">
                  Jml Mixing <span className="text-red-500 font-black">*</span>
                </label>
                <input
                  type="text"
                  value={jumlahMixing}
                  onChange={(e) => {
                    const cleaned = e.target.value.replace(/[^0-9]/g, "");
                    setJumlahMixing(cleaned);
                    setIsMixingOverridden(true);
                  }}
                  className="w-full h-[38px] bg-[#070b13] border border-slate-800 hover:border-slate-700 focus:border-cyan-400 focus:shadow-[0_0_8px_rgba(34,211,238,0.25)] text-white text-[12px] font-mono rounded-[4px] px-2.5 outline-hidden transition-all"
                />
                <span className="block text-[9px] font-sans text-slate-500 mt-0.5 select-none font-medium italic truncate">
                  {validTopupNum > 0 ? `↑ auto dari ${effectiveMixVolume} m³` : "↑ auto dari volume"}
                </span>
              </div>
            </div>

            {validTopupNum > 0 && hasValidVolume && (
              <div className="bg-amber-950/35 border border-amber-500/40 rounded-[4px] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10.5px] font-mono">
                <span className="text-amber-300">
                  Mixing nyata: <strong className="text-white">{effectiveMixVolume} m³</strong>
                </span>
                <span className="text-cyan-300">
                  DB & Tiket: <strong className="text-white">{parsedVolume} m³</strong> (+{validTopupNum} JMF)
                </span>
              </div>
            )}

            {isTopupInvalid && (
              <div className="bg-rose-950/40 border border-rose-500/50 rounded-[4px] px-2.5 py-1 text-[10px] font-sans font-bold text-rose-300">
                Nilai Topup harus lebih kecil dari Volume Target.
              </div>
            )}
          </div>

          {/* Slump Dropdown */}
          <div className="space-y-1.5">
            <label className="block text-slate-350 text-[11.5px] font-bold font-sans">
              Slump <span className="text-red-500 font-black">*</span>
            </label>
            <div className="relative">
              <select
                value={slump}
                onChange={(e) => setSlump(e.target.value)}
                className="w-full h-[38px] bg-[#070b13] border border-slate-800 hover:border-slate-700 focus:border-cyan-400 focus:shadow-[0_0_8px_rgba(34,211,238,0.25)] text-white text-[12px] font-sans rounded-[4px] px-3.5 pr-10 outline-hidden appearance-none transition-all cursor-pointer"
              >
                <option value="8 cm" className="bg-[#0c111e]">8 cm</option>
                <option value="10 cm" className="bg-[#0c111e]">10 cm</option>
                <option value="12 cm" className="bg-[#0c111e]">12 cm</option>
                <option value="14 cm" className="bg-[#0c111e]">14 cm</option>
                <option value="16 cm" className="bg-[#0c111e]">16 cm</option>
                <option value="18 cm" className="bg-[#0c111e]">18 cm</option>
              </select>
              <ChevronDown
                size={14}
                className="absolute right-3.5 top-[12px] text-slate-500 pointer-events-none"
              />
            </div>
          </div>

          {/* Pilih Silo Semen Dropdown */}
          <div className="space-y-1.5">
            <label className="block text-slate-350 text-[11.5px] font-bold font-sans">
              Pilih Silo Semen <span className="text-red-500 font-black">*</span>
            </label>
            <div className="relative">
              <select
                value={siloSemen}
                onChange={(e) => setSiloSemen(e.target.value)}
                className="w-full h-[38px] bg-[#070b13] border border-slate-800 hover:border-slate-700 focus:border-cyan-400 focus:shadow-[0_0_8px_rgba(34,211,238,0.25)] text-white text-[12px] font-sans rounded-[4px] px-3.5 pr-10 outline-hidden appearance-none transition-all cursor-pointer"
              >
                {[...Array(jumlahSilo)].map((_, idx) => {
                  const weightVal = siloWeights && siloWeights[idx] !== undefined ? siloWeights[idx] : [85000, 110000, 45000, 95000, 60000, 30000, 50000, 40000][idx];
                  const valStr = `Silo ${idx + 1} - ${weightVal.toLocaleString('id-ID')} kg`;
                  return (
                    <option key={idx} value={valStr} className="bg-[#0c111e]">
                      {valStr}
                    </option>
                  );
                })}
              </select>
              <ChevronDown
                size={14}
                className="absolute right-3.5 top-[12px] text-slate-500 pointer-events-none"
              />
            </div>
          </div>

          {/* Waktu Mixing (detik) */}
          <div className="space-y-1.5">
            <label className="block text-slate-350 text-[11.5px] font-bold font-sans">
              Waktu Mixing (detik) <span className="text-red-500 font-black">*</span>
            </label>
            <input
              type="text"
              value={mixingTime}
              onChange={(e) => {
                const cleaned = e.target.value.replace(/[^0-9]/g, "");
                setMixingTime(cleaned);
              }}
              className="w-full h-[38px] bg-[#070b13] border border-slate-800 hover:border-slate-700 focus:border-cyan-400 focus:shadow-[0_0_8px_rgba(34,211,238,0.25)] text-white text-[12px] font-mono rounded-[4px] px-3 outline-hidden transition-all"
            />
          </div>

          {/* Divider line before extra fields */}
          <div className="border-t border-slate-800/60 my-5 pt-3">
            <h3 className="text-slate-400 text-[10px] font-black uppercase tracking-widest mb-3.5">
              Data Transaksi / Pengiriman
            </h3>
          </div>

          {/* Pelanggan (Searchable Dropdown from Daftar Pelanggan) */}
          <div className="space-y-1.5">
            <label className="block text-slate-350 text-[11.5px] font-bold font-sans">
              Pelanggan
            </label>
            <SearchableDropdown<CustomerItem>
              value={pelanggan}
              onChange={(val) => {
                setPelanggan(val);
                const exact = customerList.find(
                  (c) => c.namaPelanggan.trim().toLowerCase() === val.trim().toLowerCase()
                );
                if (exact && !lokasi.trim()) {
                  setLokasi(exact.lokasi);
                }
              }}
              options={customerOptions}
              onSelectOption={(opt) => {
                setPelanggan(opt.raw?.namaPelanggan || opt.value);
                if (opt.raw?.lokasi) {
                  setLokasi(opt.raw.lokasi);
                }
              }}
              placeholder="Pilih atau ketik nama pelanggan"
            />
          </div>

          {/* Lokasi (Searchable Dropdown from Daftar Pelanggan) */}
          <div className="space-y-1.5">
            <label className="block text-slate-350 text-[11.5px] font-bold font-sans">
              Lokasi
            </label>
            <SearchableDropdown<CustomerItem>
              value={lokasi}
              onChange={(val) => setLokasi(val)}
              options={locationOptions}
              onSelectOption={(opt) => {
                setLokasi(opt.raw?.lokasi || opt.value);
              }}
              placeholder="Pilih atau ketik lokasi"
            />
          </div>

          {/* RFID Standby Auto-Fill Indicator */}
          {rfidFilledSource && (
            <div className="bg-emerald-950/50 border border-emerald-500/45 rounded-[5px] px-3 py-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Radio size={14} className="text-[#00ffd0] shrink-0 animate-pulse" />
                <div className="min-w-0">
                  <div className="text-[9px] font-mono font-black text-[#00ffd0] uppercase tracking-wider">
                    AUTO-ISI DARI KARTU RFID ({rfidFilledSource.rfidTag})
                  </div>
                  <div className="text-[10.5px] font-mono text-emerald-100 truncate">
                    {rfidFilledSource.noKendaraan} • {rfidFilledSource.namaDriver}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setNoTm("");
                  setNoPolisi("");
                  setSopir("");
                  setRfidFilledSource(null);
                }}
                title="Kosongkan isian RFID"
                className="shrink-0 text-[9px] font-mono font-bold text-slate-400 hover:text-rose-300 px-1.5 py-0.5 rounded border border-slate-700 hover:border-rose-500/50 cursor-pointer uppercase"
              >
                Reset
              </button>
            </div>
          )}

          {/* Kendaraan: 2 columns side-by-side (No TM & No Polisi) */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-slate-350 text-[11.5px] font-bold font-sans">
                No TM
              </label>
              <SearchableDropdown<DriverArmadaItem>
                value={noTm}
                onChange={(val) => {
                  setNoTm(val);
                  setRfidFilledSource(null);
                  const exact = driverArmadaList.find(
                    (d) => d.noTm.trim().toLowerCase() === val.trim().toLowerCase()
                  );
                  if (exact) {
                    setNoPolisi(exact.noPolisi);
                    setSopir(exact.namaDriver);
                  }
                }}
                options={noTmOptions}
                onSelectOption={(opt) => {
                  setRfidFilledSource(null);
                  if (opt.raw) {
                    setNoTm(opt.raw.noTm);
                    setNoPolisi(opt.raw.noPolisi);
                    setSopir(opt.raw.namaDriver);
                  } else {
                    setNoTm(opt.value);
                  }
                }}
                placeholder="Pilih / ketik No TM"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-slate-350 text-[11.5px] font-bold font-sans">
                No Polisi
              </label>
              <SearchableDropdown<DriverArmadaItem>
                value={noPolisi}
                onChange={(val) => {
                  setNoPolisi(val);
                  setRfidFilledSource(null);
                  const exact = driverArmadaList.find(
                    (d) => d.noPolisi.trim().toLowerCase() === val.trim().toLowerCase()
                  );
                  if (exact) {
                    setNoTm(exact.noTm);
                    setSopir(exact.namaDriver);
                  }
                }}
                options={noPolisiOptions}
                onSelectOption={(opt) => {
                  setRfidFilledSource(null);
                  if (opt.raw) {
                    setNoPolisi(opt.raw.noPolisi);
                    setNoTm(opt.raw.noTm);
                    setSopir(opt.raw.namaDriver);
                  } else {
                    setNoPolisi(opt.value);
                  }
                }}
                placeholder="Pilih / ketik No Polisi"
              />
            </div>
          </div>

          {/* Sopir (Searchable Dropdown from Driver dan Armada) */}
          <div className="space-y-1.5">
            <label className="block text-slate-350 text-[11.5px] font-bold font-sans">
              Sopir
            </label>
            <SearchableDropdown<DriverArmadaItem>
              value={sopir}
              onChange={(val) => {
                setSopir(val);
                setRfidFilledSource(null);
              }}
              options={sopirOptions}
              onSelectOption={(opt) => {
                setRfidFilledSource(null);
                setSopir(opt.raw?.namaDriver || opt.value);
                if (opt.raw && !noTm.trim() && !noPolisi.trim()) {
                  setNoTm(opt.raw.noTm);
                  setNoPolisi(opt.raw.noPolisi);
                }
              }}
              placeholder="Pilih atau ketik nama sopir"
            />
          </div>

          {/* Bottom spacer for scroll room */}
          <div className="h-4" />
        </form>

        {/* Action Button & Incomplete Alert sticky at bottom */}
        <div className="p-4 bg-[#0c111e] border-t border-slate-800/80 sticky bottom-0 z-10 space-y-3.5 shrink-0 select-none">
          {/* Missing Validation Box */}
          {!isFormComplete && (
            <div className="bg-[#241315] border border-[#521c25] rounded-[4px] p-2.5 flex items-start gap-2 text-[#f43f5e] animate-pulse">
              <AlertTriangle size={15} className="mt-0.5 shrink-0 text-[#f43f5e]" />
              <p className="text-[10.5px] font-sans font-bold leading-relaxed text-left text-rose-300">
                Lengkapi field berikut:{" "}
                <span className="font-extrabold text-rose-100">{missingFields.join(", ")}</span>
              </p>
            </div>
          )}

          {/* Confirm Button */}
          {isFormComplete ? (
            <button
              type="button"
              onClick={handleSubmit}
              className="w-full h-[40px] bg-[#00ffd0] hover:bg-[#00e5ff] text-slate-950 font-sans font-black text-[12px] uppercase tracking-wider rounded-[4px] flex items-center justify-center gap-1.5 transition-all shadow-[0_4px_15px_rgba(0,255,208,0.3)] hover:shadow-[0_4px_22px_rgba(0,229,255,0.45)] active:scale-98 cursor-pointer"
            >
              Mulai Batching
            </button>
          ) : (
            <button
              type="button"
              disabled
              className="w-full h-[40px] bg-[#082a35] text-cyan-400/50 font-sans font-black text-[12px] uppercase tracking-wider rounded-[4px] flex items-center justify-center transition-colors border border-cyan-950 opacity-90 cursor-not-allowed"
            >
              Lengkapi Form ({missingFields.length} field)
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
