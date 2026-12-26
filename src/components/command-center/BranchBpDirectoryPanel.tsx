import React, { useMemo, useState } from 'react';
import {
  Building2,
  Camera,
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Edit3,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  FRP_BRANCH_CATALOG,
  RegisteredBpUnit,
  buildDefaultFrpRegistry,
  buildPlantDocId,
  buildStandardBpNaming,
  createEmptyCameras,
  resolveBranchPrefix,
} from '../../lib/commandCenterRegistry';
import { formatShortBpLabel } from '../../lib/cloudMonitoring';

interface BranchBpDirectoryPanelProps {
  units: RegisteredBpUnit[];
  onSaveUnits: (next: RegisteredBpUnit[]) => void;
  onSyncToCloud: (unitsToSave: RegisteredBpUnit[]) => Promise<{ ok: boolean; error?: string }>;
  onPullFromCloud: () => Promise<{ ok: boolean; count?: number; error?: string }>;
  cloudConfigured: boolean;
}

export const BranchBpDirectoryPanel: React.FC<BranchBpDirectoryPanelProps> = ({
  units,
  onSaveUnits,
  onSyncToCloud,
  onPullFromCloud,
  cloudConfigured,
}) => {
  const [selectedBranchFilter, setSelectedBranchFilter] = useState<string>('ALL');
  const [editingUnit, setEditingUnit] = useState<RegisteredBpUnit | null>(null);
  const [isAddingNew, setIsAddingNew] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [cloudBusy, setCloudBusy] = useState<boolean>(false);

  // Form fields for Add / Edit Unit
  const [branchInput, setBranchInput] = useState<string>('BAUNG - OKI');
  const [bpNumberInput, setBpNumberInput] = useState<number>(1);
  const [bpCodeInput, setBpCodeInput] = useState<string>('BNG-BP#1');
  const [bpFullNameInput, setBpFullNameInput] = useState<string>('BATCHING PLANT BP-01 BNG');
  const [mixerCapInput, setMixerCapInput] = useState<number>(3.5);
  const [siloCountInput, setSiloCountInput] = useState<number>(4);
  const [camCorong, setCamCorong] = useState<string>('');
  const [camBin, setCamBin] = useState<string>('');
  const [camKonveyor, setCamKonveyor] = useState<string>('');
  const [camMixer, setCamMixer] = useState<string>('');
  const [notesInput, setNotesInput] = useState<string>('');

  const branches = useMemo(() => {
    const map = new Map<string, RegisteredBpUnit[]>();
    for (const u of units) {
      const list = map.get(u.branchName) || [];
      list.push(u);
      map.set(u.branchName, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0], 'id'));
  }, [units]);

  const filteredUnits = useMemo(() => {
    if (selectedBranchFilter === 'ALL') return units;
    return units.filter((u) => u.branchName === selectedBranchFilter);
  }, [units, selectedBranchFilter]);

  const applyAutoNaming = (branch: string, num: number) => {
    const std = buildStandardBpNaming(branch, num);
    setBranchInput(std.branchName);
    setBpNumberInput(num);
    setBpCodeInput(std.bpCodeFull);
    setBpFullNameInput(std.bpFullName);
  };

  const openAddForm = (presetBranch?: string) => {
    const targetBranch = presetBranch || (selectedBranchFilter !== 'ALL' ? selectedBranchFilter : 'BAUNG - OKI');
    const existingNums = units
      .filter((u) => u.branchName === targetBranch)
      .map((u) => u.bpNumber);
    const nextNum = existingNums.length > 0 ? Math.max(...existingNums) + 1 : 1;
    applyAutoNaming(targetBranch, nextNum);
    setMixerCapInput(3.5);
    setSiloCountInput(4);
    setCamCorong('');
    setCamBin('');
    setCamKonveyor('');
    setCamMixer('');
    setNotesInput('');
    setEditingUnit(null);
    setIsAddingNew(true);
  };

  const openEditForm = (unit: RegisteredBpUnit) => {
    setEditingUnit(unit);
    setIsAddingNew(false);
    setBranchInput(unit.branchName);
    setBpNumberInput(unit.bpNumber);
    setBpCodeInput(unit.bpCodeFull);
    setBpFullNameInput(unit.bpFullName);
    setMixerCapInput(unit.mixerCapacityM3);
    setSiloCountInput(unit.siloCount);
    setCamCorong(unit.cameras.corongTruk || '');
    setCamBin(unit.cameras.binAgregat || '');
    setCamKonveyor(unit.cameras.konveyor || '');
    setCamMixer(unit.cameras.mixerPanel || '');
    setNotesInput(unit.notes || '');
  };

  const closeForm = () => {
    setEditingUnit(null);
    setIsAddingNew(false);
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanBranch = branchInput.trim().replace(/\s+/g, ' ').toUpperCase();
    const cleanCode = bpCodeInput.trim().toUpperCase();
    if (!cleanBranch || !cleanCode) {
      setFeedback({ ok: false, text: 'Nama Cabang dan Kode Unit BP wajib diisi.' });
      return;
    }

    const prefix = resolveBranchPrefix(cleanBranch);
    const nextDocId = buildPlantDocId(cleanBranch, cleanCode);
    const nextUnit: RegisteredBpUnit = {
      docId: nextDocId,
      branchName: cleanBranch,
      branchPrefix: prefix,
      bpNumber: Math.max(1, Math.min(99, Math.floor(Number(bpNumberInput) || 1))),
      bpCodeFull: cleanCode,
      bpLabel: formatShortBpLabel(cleanCode),
      bpFullName: bpFullNameInput.trim().toUpperCase() || `BATCHING PLANT ${cleanCode}`,
      mixerCapacityM3: Math.max(0.5, Math.min(12, Number(mixerCapInput) || 3.5)),
      siloCount: Math.max(1, Math.min(8, Math.round(Number(siloCountInput) || 4))),
      cameras: {
        corongTruk: camCorong.trim(),
        binAgregat: camBin.trim(),
        konveyor: camKonveyor.trim(),
        mixerPanel: camMixer.trim(),
      },
      notes: notesInput.trim(),
      autoDiscovered: false,
      updatedAtMs: Date.now(),
    };

    const filtered = units.filter((u) => {
      if (editingUnit && u.docId === editingUnit.docId) return false;
      if (u.docId === nextUnit.docId) return false;
      return true;
    });
    const updated = [...filtered, nextUnit];
    onSaveUnits(updated);
    setFeedback({
      ok: true,
      text: `Unit ${nextUnit.branchName} • ${nextUnit.bpCodeFull} (ID Cloud: ${nextUnit.docId}) berhasil disimpan.`,
    });
    closeForm();
  };

  const handleDeleteUnit = (docId: string, label: string) => {
    if (!window.confirm(`Hapus unit ${label} dari direktori Command Center?`)) return;
    const updated = units.filter((u) => u.docId !== docId);
    onSaveUnits(updated);
    setFeedback({ ok: true, text: `Unit ${label} dihapus dari direktori lokal.` });
  };

  const handleResetPresets = () => {
    if (!window.confirm('Pulihkan seluruh daftar cabang standar PT Farika Riau Perkasa (Pekanbaru, Baung-OKI, Palembang, Dumai, Duri, Jambi, Medan, Padang, Batam)?')) {
      return;
    }
    const defaults = buildDefaultFrpRegistry();
    onSaveUnits(defaults);
    setFeedback({ ok: true, text: `Direktori dipulihkan ke ${defaults.length} unit BP standar seluruh cabang.` });
  };

  const handleCloudUpload = async () => {
    setCloudBusy(true);
    const res = await onSyncToCloud(units);
    setCloudBusy(false);
    setFeedback(
      res.ok
        ? { ok: true, text: `Direktori (${units.length} unit BP & konfigurasi CCTV) tersimpan ke Cloud Firestore.` }
        : { ok: false, text: res.error || 'Gagal menyimpan direktori ke Cloud.' }
    );
  };

  const handleCloudDownload = async () => {
    setCloudBusy(true);
    const res = await onPullFromCloud();
    setCloudBusy(false);
    setFeedback(
      res.ok
        ? { ok: true, text: `Berhasil menarik ${res.count ?? 0} unit BP dari Direktori Cloud.` }
        : { ok: false, text: res.error || 'Gagal menarik direktori dari Cloud.' }
    );
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
      {/* Header Toolbar */}
      <div className="bg-[#0b1329]/95 border border-cyan-500/30 rounded-[6px] p-4 flex items-center justify-between gap-3 flex-wrap shrink-0">
        <div>
          <div className="flex items-center gap-2">
            <Building2 size={18} className="text-[#00ffd0]" />
            <h2 className="text-sm font-sans font-black tracking-widest uppercase text-white">
              DIREKTORI CABANG, PENAMAAN BP &amp; KAMERA CCTV
            </h2>
          </div>
          <p className="text-[10px] font-mono text-slate-400 mt-1">
            Pastikan <strong>Nama Cabang</strong> &amp; <strong>Kode Unit BP</strong> cocok dengan menu <em>Penamaan BP</em> di PC HMI cabang agar kendali jarak jauh &amp; telemetri langsung terhubung otomatis.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => openAddForm()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-[#00ffd0] hover:bg-cyan-300 text-slate-950 font-mono font-black text-[10px] uppercase cursor-pointer"
          >
            <Plus size={13} />
            TAMBAH CABANG / UNIT BP
          </button>

          <button
            type="button"
            disabled={!cloudConfigured || cloudBusy}
            onClick={() => void handleCloudUpload()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/50 text-emerald-300 font-mono font-bold text-[10px] uppercase cursor-pointer disabled:opacity-40"
          >
            <CloudUpload size={13} />
            SIMPAN KE CLOUD
          </button>

          <button
            type="button"
            disabled={!cloudConfigured || cloudBusy}
            onClick={() => void handleCloudDownload()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/50 text-cyan-300 font-mono font-bold text-[10px] uppercase cursor-pointer disabled:opacity-40"
          >
            <CloudDownload size={13} />
            TARIK DARI CLOUD
          </button>

          <button
            type="button"
            onClick={handleResetPresets}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 font-mono font-bold text-[10px] uppercase cursor-pointer"
          >
            <RotateCcw size={12} />
            PRESET STANDAR FRP
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`shrink-0 rounded-[5px] px-3.5 py-2 border text-[10px] font-mono flex items-center justify-between gap-2 ${
            feedback.ok
              ? 'bg-emerald-950/60 border-emerald-500/45 text-emerald-200'
              : 'bg-rose-950/60 border-rose-500/45 text-rose-200'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 size={14} />
            {feedback.text}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="text-slate-400 hover:text-white cursor-pointer">
            <X size={13} />
          </button>
        </div>
      )}

      {/* Branch Filter Pills */}
      <div className="flex items-center gap-1.5 flex-wrap shrink-0">
        <button
          type="button"
          onClick={() => setSelectedBranchFilter('ALL')}
          className={`px-2.5 py-1 rounded text-[10px] font-mono font-black uppercase border cursor-pointer ${
            selectedBranchFilter === 'ALL'
              ? 'bg-cyan-500/20 border-cyan-400 text-[#00ffd0]'
              : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
          }`}
        >
          SEMUA CABANG ({units.length} BP)
        </button>
        {branches.map(([bName, list]) => (
          <button
            key={bName}
            type="button"
            onClick={() => setSelectedBranchFilter(bName)}
            className={`px-2.5 py-1 rounded text-[10px] font-mono font-bold uppercase border cursor-pointer ${
              selectedBranchFilter === bName
                ? 'bg-cyan-500/20 border-cyan-400 text-[#00ffd0]'
                : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {bName} ({list.length})
          </button>
        ))}
      </div>

      {/* Directory Table */}
      <div className="flex-1 min-h-0 overflow-y-auto scrollbar-thin bg-[#080f20] border border-slate-800 rounded-[6px]">
        <table className="w-full text-left border-collapse">
          <thead className="sticky top-0 bg-[#0d1730] border-b border-slate-800 text-[9.5px] font-mono font-black text-slate-400 uppercase z-10">
            <tr>
              <th className="px-3 py-2.5">Cabang / Lokasi</th>
              <th className="px-3 py-2.5">Kode Unit BP</th>
              <th className="px-3 py-2.5">Nama Lengkap Header HMI</th>
              <th className="px-3 py-2.5">ID Dokumen Cloud</th>
              <th className="px-3 py-2.5">Spesifikasi</th>
              <th className="px-3 py-2.5">CCTV</th>
              <th className="px-3 py-2.5 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70 text-[10.5px] font-mono">
            {filteredUnits.map((u) => {
              const camCount = (Object.values(u.cameras) as string[]).filter((url) => Boolean(url && url.trim())).length;
              return (
                <tr key={u.docId} className="hover:bg-slate-900/60 transition-colors">
                  <td className="px-3 py-2.5 font-bold text-white uppercase">{u.branchName}</td>
                  <td className="px-3 py-2.5">
                    <span className="px-2 py-0.5 rounded bg-cyan-950 border border-cyan-500/40 text-[#00ffd0] font-black">
                      {u.bpCodeFull}
                    </span>
                    <span className="ml-1.5 text-[9px] text-slate-500">({u.bpLabel})</span>
                  </td>
                  <td className="px-3 py-2.5 text-slate-300">{u.bpFullName}</td>
                  <td className="px-3 py-2.5 text-amber-300/90 text-[9.5px]">{u.docId}</td>
                  <td className="px-3 py-2.5 text-slate-400 text-[9.5px]">
                    Mixer {u.mixerCapacityM3} m³ • {u.siloCount} Silo
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[9px] font-bold border ${
                        camCount > 0
                          ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                          : 'bg-slate-900 border-slate-700 text-slate-500'
                      }`}
                    >
                      <Camera size={10} />
                      {camCount}/4 Cam
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditForm(u)}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-cyan-900/60 border border-slate-700 hover:border-cyan-500/50 text-cyan-300 text-[9.5px] font-bold uppercase cursor-pointer inline-flex items-center gap-1"
                      >
                        <Edit3 size={11} />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteUnit(u.docId, `${u.branchName} ${u.bpCodeFull}`)}
                        className="px-2 py-1 rounded bg-slate-900 hover:bg-rose-950 border border-slate-700 hover:border-rose-500/50 text-rose-400 text-[9.5px] font-bold uppercase cursor-pointer"
                        title="Hapus Unit BP"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Add / Edit Modal */}
      {(isAddingNew || editingUnit) && (
        <div className="fixed inset-0 z-[260] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitForm}
            className="w-full max-w-2xl bg-[#0a1224] border border-cyan-500/45 rounded-[8px] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
          >
            <div className="px-5 py-3.5 bg-[#0e1933] border-b border-slate-800 flex items-center justify-between">
              <div className="text-xs font-sans font-black tracking-widest uppercase text-[#00ffd0]">
                {editingUnit ? `EDIT UNIT BP — ${editingUnit.bpCodeFull}` : 'TAMBAH UNIT BATCHING PLANT BARU'}
              </div>
              <button type="button" onClick={closeForm} className="text-slate-400 hover:text-white cursor-pointer">
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto scrollbar-thin">
              {/* Quick Preset Branch Chips */}
              <div>
                <label className="text-[9px] font-mono font-bold text-slate-400 uppercase block mb-1.5">
                  Pilih Cepat Cabang FRP (atau ketik bebas di bawah):
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {FRP_BRANCH_CATALOG.map((preset) => (
                    <button
                      key={preset.branchName}
                      type="button"
                      onClick={() => applyAutoNaming(preset.branchName, bpNumberInput)}
                      className={`px-2 py-1 rounded text-[9.5px] font-mono font-bold uppercase border cursor-pointer ${
                        branchInput.toUpperCase() === preset.branchName
                          ? 'bg-cyan-500/25 border-cyan-400 text-[#00ffd0]'
                          : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-cyan-500/40'
                      }`}
                    >
                      {preset.branchName} ({preset.prefix})
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="text-[9.5px] font-mono font-bold text-slate-300 uppercase block mb-1">
                    Nama Cabang / Site (Sama dengan HMI)
                  </label>
                  <input
                    type="text"
                    required
                    value={branchInput}
                    onChange={(e) => setBranchInput(e.target.value)}
                    placeholder="CONTOH: BAUNG - OKI"
                    className="w-full bg-[#050811] border border-slate-700 focus:border-[#00ffd0] rounded px-3 py-2 text-xs font-mono font-bold text-white uppercase outline-none"
                  />
                </div>
                <div>
                  <label className="text-[9.5px] font-mono font-bold text-amber-300 uppercase block mb-1">
                    Nomor Unit BP
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={bpNumberInput}
                      onChange={(e) => applyAutoNaming(branchInput, Number(e.target.value) || 1)}
                      className="w-full bg-[#050811] border border-slate-700 focus:border-amber-400 rounded px-3 py-2 text-xs font-mono font-black text-amber-300 outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[9.5px] font-mono font-bold text-amber-400 uppercase block mb-1">
                    Kode Unit BP (Badge &amp; Tiket HMI)
                  </label>
                  <input
                    type="text"
                    required
                    value={bpCodeInput}
                    onChange={(e) => setBpCodeInput(e.target.value)}
                    placeholder="CONTOH: BNG-BP#1"
                    className="w-full bg-[#050811] border border-slate-700 focus:border-amber-400 rounded px-3 py-2 text-xs font-mono font-black text-amber-300 uppercase outline-none"
                  />
                </div>
                <div>
                  <label className="text-[9.5px] font-mono font-bold text-cyan-300 uppercase block mb-1">
                    Nama Lengkap Unit BP
                  </label>
                  <input
                    type="text"
                    value={bpFullNameInput}
                    onChange={(e) => setBpFullNameInput(e.target.value)}
                    placeholder="BATCHING PLANT BP-01 BNG"
                    className="w-full bg-[#050811] border border-slate-700 focus:border-[#00ffd0] rounded px-3 py-2 text-xs font-mono font-bold text-[#00ffd0] uppercase outline-none"
                  />
                </div>
              </div>

              <div className="bg-cyan-950/35 border border-cyan-500/30 rounded px-3 py-2 text-[10px] font-mono text-cyan-200 flex items-center justify-between flex-wrap gap-2">
                <span>ID Sinkron Cloud Otomatis:</span>
                <strong className="text-[#00ffd0]">{buildPlantDocId(branchInput, bpCodeInput)}</strong>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[9.5px] font-mono font-bold text-slate-300 uppercase block mb-1">
                    Kapasitas Maks. Mixer (m³)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={0.5}
                    max={12}
                    value={mixerCapInput}
                    onChange={(e) => setMixerCapInput(Number(e.target.value) || 3.5)}
                    className="w-full bg-[#050811] border border-slate-700 rounded px-3 py-2 text-xs font-mono font-bold text-white outline-none"
                  />
                </div>
                <div>
                  <label className="text-[9.5px] font-mono font-bold text-slate-300 uppercase block mb-1">
                    Jumlah Silo Semen
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={8}
                    value={siloCountInput}
                    onChange={(e) => setSiloCountInput(Number(e.target.value) || 4)}
                    className="w-full bg-[#050811] border border-slate-700 rounded px-3 py-2 text-xs font-mono font-bold text-white outline-none"
                  />
                </div>
              </div>

              {/* CCTV URLs */}
              <div className="border-t border-slate-800 pt-3 space-y-2.5">
                <div className="flex items-center gap-2 text-[10px] font-mono font-black text-emerald-300 uppercase">
                  <Camera size={13} />
                  URL STREAMING CCTV PLANT (HTTP MJPEG / SNAPSHOT / WEB RELAY)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[9px] font-mono text-slate-400 uppercase block mb-1">Cam 1 — Corong Loading Truk (Utama)</label>
                    <input
                      type="text"
                      value={camCorong}
                      onChange={(e) => setCamCorong(e.target.value)}
                      placeholder="https://... atau http://ip-cctv/mjpeg"
                      className="w-full bg-[#050811] border border-slate-700 rounded px-2.5 py-1.5 text-[11px] font-mono text-slate-200 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[9px] font-mono text-slate-400 uppercase block mb-1">Cam 2 — Bin Agregat &amp; Loader</label>
                    <input
                      type="text"
                      value={camBin}
                      onChange={(e) => setCamBin(e.target.value)}
                      placeholder="https://..."
                      className="w-full bg-[#050811] border border-slate-700 rounded px-2.5 py-1.5 text-[11px] font-mono text-slate-200 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[9px] font-mono text-slate-400 uppercase block mb-1">Cam 3 — Konveyor &amp; Timbangan</label>
                    <input
                      type="text"
                      value={camKonveyor}
                      onChange={(e) => setCamKonveyor(e.target.value)}
                      placeholder="https://..."
                      className="w-full bg-[#050811] border border-slate-700 rounded px-2.5 py-1.5 text-[11px] font-mono text-slate-200 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[9px] font-mono text-slate-400 uppercase block mb-1">Cam 4 — Area Mixer &amp; Panel</label>
                    <input
                      type="text"
                      value={camMixer}
                      onChange={(e) => setCamMixer(e.target.value)}
                      placeholder="https://..."
                      className="w-full bg-[#050811] border border-slate-700 rounded px-2.5 py-1.5 text-[11px] font-mono text-slate-200 outline-none"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="text-[9px] font-mono text-slate-400 uppercase block mb-1">Catatan Unit (Opsional)</label>
                <input
                  type="text"
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  placeholder="Contoh: Jalur proyek jalan tol / kapasitas 120 m3/jam"
                  className="w-full bg-[#050811] border border-slate-700 rounded px-3 py-1.5 text-[11px] font-mono text-slate-200 outline-none"
                />
              </div>
            </div>

            <div className="px-5 py-3 bg-[#0e1933] border-t border-slate-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={closeForm}
                className="px-4 py-2 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-mono font-bold uppercase cursor-pointer"
              >
                BATAL
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[#00ffd0] hover:bg-cyan-300 text-slate-950 text-[10px] font-mono font-black uppercase cursor-pointer"
              >
                <Save size={13} />
                SIMPAN UNIT BP
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
