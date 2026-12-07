import React, { useState, useEffect, useMemo } from "react";
import {
  Truck,
  Search,
  Trash2,
  Edit2,
  Save,
  Undo,
  Check,
  AlertTriangle,
  Plus,
  UserCheck,
  Hash
} from "lucide-react";

export interface DriverArmadaItem {
  id: string;
  noTm: string;
  noPolisi: string;
  namaDriver: string;
  createdAt?: string;
  updatedAt?: string;
}

export const DRIVER_ARMADA_STORAGE_KEY = "batching_plant_driver_armada_list";

export const loadDriverArmadaList = (): DriverArmadaItem[] => {
  try {
    const saved = localStorage.getItem(DRIVER_ARMADA_STORAGE_KEY);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const DriverArmadaManagement: React.FC = () => {
  const [items, setItems] = useState<DriverArmadaItem[]>(() => loadDriverArmadaList());

  useEffect(() => {
    localStorage.setItem(DRIVER_ARMADA_STORAGE_KEY, JSON.stringify(items));
    window.dispatchEvent(new Event("driver_armada_updated"));
  }, [items]);

  const [noTm, setNoTm] = useState("");
  const [noPolisi, setNoPolisi] = useState("");
  const [namaDriver, setNamaDriver] = useState("");

  const [editId, setEditId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [deleteConfId, setDeleteConfId] = useState<string | null>(null);

  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (successMsg) {
      const t = setTimeout(() => setSuccessMsg(null), 3000);
      return () => clearTimeout(t);
    }
  }, [successMsg]);

  useEffect(() => {
    if (errorMsg) {
      const t = setTimeout(() => setErrorMsg(null), 3500);
      return () => clearTimeout(t);
    }
  }, [errorMsg]);

  const resetForm = () => {
    setNoTm("");
    setNoPolisi("");
    setNamaDriver("");
    setEditId(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTm = noTm.trim();
    const cleanPol = noPolisi.trim();
    const cleanDriver = namaDriver.trim();

    if (!cleanTm || !cleanPol || !cleanDriver) {
      setErrorMsg("Semua kolom (No TM, No Polisi, Nama Driver) wajib diisi.");
      return;
    }

    const nowStr = new Date().toLocaleString("id-ID");

    if (editId) {
      const duplicateTm = items.some(
        (it) => it.id !== editId && it.noTm.trim().toLowerCase() === cleanTm.toLowerCase()
      );
      if (duplicateTm) {
        setErrorMsg(`No TM "${cleanTm}" sudah terdaftar pada data lain.`);
        return;
      }

      setItems((prev) =>
        prev.map((it) =>
          it.id === editId
            ? { ...it, noTm: cleanTm, noPolisi: cleanPol, namaDriver: cleanDriver, updatedAt: nowStr }
            : it
        )
      );
      setSuccessMsg(`Data ${cleanTm} (${cleanPol}) berhasil diperbarui.`);
      resetForm();
      return;
    }

    const duplicateTm = items.some(
      (it) => it.noTm.trim().toLowerCase() === cleanTm.toLowerCase()
    );
    if (duplicateTm) {
      setErrorMsg(`No TM "${cleanTm}" sudah terdaftar.`);
      return;
    }

    const newItem: DriverArmadaItem = {
      id: `ARM-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      noTm: cleanTm,
      noPolisi: cleanPol,
      namaDriver: cleanDriver,
      createdAt: nowStr,
      updatedAt: nowStr,
    };

    setItems((prev) => [newItem, ...prev]);
    setSuccessMsg(`Armada ${cleanTm} - ${cleanPol} (${cleanDriver}) berhasil ditambahkan.`);
    resetForm();
  };

  const handleEdit = (item: DriverArmadaItem) => {
    setNoTm(item.noTm);
    setNoPolisi(item.noPolisi);
    setNamaDriver(item.namaDriver);
    setEditId(item.id);
    setDeleteConfId(null);
    setErrorMsg(null);
  };

  const handleDelete = (id: string) => {
    const target = items.find((i) => i.id === id);
    setItems((prev) => prev.filter((i) => i.id !== id));
    setDeleteConfId(null);
    if (editId === id) resetForm();
    if (target) {
      setSuccessMsg(`Data ${target.noTm} (${target.noPolisi}) telah dihapus.`);
    }
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        it.noTm.toLowerCase().includes(q) ||
        it.noPolisi.toLowerCase().includes(q) ||
        it.namaDriver.toLowerCase().includes(q)
    );
  }, [items, searchQuery]);

  return (
    <div className="flex-1 flex flex-col gap-3 min-h-0 overflow-hidden select-none">
      {/* Header Banner */}
      <div className="bg-[#0b1329]/90 border border-[#1e293b]/80 rounded-[6px] p-4 flex flex-wrap items-center justify-between gap-3 shrink-0 shadow-md">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-cyan-950/50 border border-cyan-700/40 rounded-[6px] text-[#00ffd0]">
            <Truck size={20} />
          </div>
          <div>
            <h3 className="text-sm font-sans font-black text-white uppercase tracking-wider">
              DRIVER DAN ARMADA (TRUCK MIXER)
            </h3>
            <p className="text-[9.5px] font-mono text-cyan-400 uppercase tracking-wide mt-0.5">
              Master Data No TM, No Polisi, dan Nama Driver untuk auto-isi di Konfigurasi Batch
            </p>
          </div>
        </div>
        <div className="px-3 py-1.5 rounded bg-[#05080e] border border-slate-800 text-[10px] font-mono font-bold text-slate-300 uppercase">
          TOTAL ARMADA: <span className="text-[#00ffd0] font-black">{items.length}</span> UNIT
        </div>
      </div>

      {/* Main Content Split */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-3 min-h-0 overflow-hidden">
        {/* Left: Input Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-4 bg-[#0b1329]/85 border border-[#1e293b]/80 rounded-[6px] p-4 flex flex-col justify-between gap-4 overflow-y-auto scrollbar-thin"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2 text-[#00ffd0]">
                {editId ? <Edit2 size={14} /> : <Plus size={14} />}
                <span className="text-[11px] font-sans font-black uppercase tracking-wider">
                  {editId ? "EDIT DATA ARMADA" : "TAMBAH DRIVER & ARMADA"}
                </span>
              </div>
              {editId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-[9px] font-mono font-bold text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer uppercase"
                >
                  <Undo size={11} />
                  <span>Batal</span>
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-[10px] font-sans font-black text-slate-300 uppercase tracking-wider">
                NO TM <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Hash size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={noTm}
                  onChange={(e) => setNoTm(e.target.value)}
                  placeholder="Contoh: TM 01"
                  className="w-full h-9 bg-[#05080e] border border-slate-800 focus:border-cyan-400 rounded-[4px] pl-8 pr-3 text-xs font-mono font-bold text-white outline-none transition-colors placeholder:text-slate-600"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[10px] font-sans font-black text-slate-300 uppercase tracking-wider">
                NO POLISI <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Truck size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={noPolisi}
                  onChange={(e) => setNoPolisi(e.target.value)}
                  placeholder="Contoh: BM 1234 XX"
                  className="w-full h-9 bg-[#05080e] border border-slate-800 focus:border-cyan-400 rounded-[4px] pl-8 pr-3 text-xs font-mono font-bold text-white uppercase outline-none transition-colors placeholder:text-slate-600 placeholder:normal-case"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[10px] font-sans font-black text-slate-300 uppercase tracking-wider">
                NAMA DRIVER <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <UserCheck size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={namaDriver}
                  onChange={(e) => setNamaDriver(e.target.value)}
                  placeholder="Masukkan nama driver"
                  className="w-full h-9 bg-[#05080e] border border-slate-800 focus:border-cyan-400 rounded-[4px] pl-8 pr-3 text-xs font-sans font-bold text-white outline-none transition-colors placeholder:text-slate-600"
                />
              </div>
            </div>

            {errorMsg && (
              <div className="p-2.5 bg-rose-950/60 border border-rose-500/40 rounded text-[10px] font-mono text-rose-300 flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0 text-rose-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            {successMsg && (
              <div className="p-2.5 bg-emerald-950/60 border border-emerald-500/40 rounded text-[10px] font-mono text-emerald-300 flex items-center gap-2">
                <Check size={14} className="shrink-0 text-emerald-400" />
                <span>{successMsg}</span>
              </div>
            )}
          </div>

          <button
            type="submit"
            className="w-full h-10 bg-[#00ffd0] hover:bg-[#33ffd9] text-[#05080e] font-sans font-black text-[11px] uppercase tracking-wider rounded-[4px] flex items-center justify-center gap-2 transition-all cursor-pointer shadow-[0_0_15px_rgba(0,255,208,0.2)]"
          >
            <Save size={14} />
            <span>{editId ? "SIMPAN PERUBAHAN" : "TAMBAH DRIVER & ARMADA"}</span>
          </button>
        </form>

        {/* Right: Data Table */}
        <div className="lg:col-span-8 bg-[#0b1329]/85 border border-[#1e293b]/80 rounded-[6px] p-4 flex flex-col min-h-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3 mb-3 shrink-0">
            <span className="text-[11px] font-sans font-black text-slate-200 uppercase tracking-wider">
              DAFTAR ARMADA &amp; DRIVER TERDAFTAR
            </span>
            <div className="relative w-full sm:w-64">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari No TM / No Polisi / Driver..."
                className="w-full h-8 bg-[#05080e] border border-slate-800 focus:border-cyan-400 rounded-[4px] pl-8 pr-3 text-[11px] font-mono text-white outline-none placeholder:text-slate-600"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto scrollbar-thin">
            {filteredItems.length === 0 ? (
              <div className="h-full min-h-[200px] flex flex-col items-center justify-center text-center p-6 text-slate-500">
                <Truck size={32} className="opacity-30 mb-2" />
                <span className="text-xs font-sans font-bold uppercase text-slate-400">
                  {items.length === 0
                    ? "Belum ada data Driver dan Armada"
                    : "Tidak ada data yang sesuai pencarian"}
                </span>
                <span className="text-[10px] font-mono text-slate-600 mt-1">
                  Tambahkan No TM, No Polisi, dan Nama Driver melalui form di sebelah kiri.
                </span>
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-[#080e1d] z-10">
                  <tr className="border-b border-slate-800 text-[9.5px] font-mono font-black text-slate-400 uppercase">
                    <th className="py-2.5 px-3 w-12">No</th>
                    <th className="py-2.5 px-3">No TM</th>
                    <th className="py-2.5 px-3">No Polisi</th>
                    <th className="py-2.5 px-3">Nama Driver</th>
                    <th className="py-2.5 px-3 text-right w-32">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-xs">
                  {filteredItems.map((item, idx) => (
                    <tr
                      key={item.id}
                      className={`hover:bg-slate-900/50 transition-colors ${
                        editId === item.id ? "bg-cyan-950/25" : ""
                      }`}
                    >
                      <td className="py-2.5 px-3 font-mono text-slate-500">{idx + 1}</td>
                      <td className="py-2.5 px-3 font-mono font-black text-[#00ffd0]">
                        {item.noTm}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-amber-300 uppercase">
                        {item.noPolisi}
                      </td>
                      <td className="py-2.5 px-3 font-sans font-semibold text-white">
                        {item.namaDriver}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {deleteConfId === item.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDelete(item.id)}
                              className="px-2 py-1 bg-rose-600 hover:bg-rose-500 text-white text-[9px] font-mono font-bold rounded cursor-pointer"
                            >
                              HAPUS
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteConfId(null)}
                              className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[9px] font-mono rounded cursor-pointer"
                            >
                              BATAL
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleEdit(item)}
                              title="Edit"
                              className="p-1.5 bg-slate-900 hover:bg-cyan-950 border border-slate-700 hover:border-cyan-500 text-cyan-400 rounded cursor-pointer transition-colors"
                            >
                              <Edit2 size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteConfId(item.id)}
                              title="Hapus"
                              className="p-1.5 bg-slate-900 hover:bg-rose-950 border border-slate-700 hover:border-rose-500 text-rose-400 rounded cursor-pointer transition-colors"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
