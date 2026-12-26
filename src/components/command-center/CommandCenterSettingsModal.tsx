import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  KeyRound,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import {
  CloudSyncStatus,
  DEFAULT_FIREBASE_DATABASE_ID,
  DEFAULT_FIREBASE_PROJECT_ID,
  clearCloudSyncCredentials,
  saveCloudSyncConfig,
} from '../../lib/cloudMonitoring';

interface CommandCenterSettingsModalProps {
  cloudStatus: CloudSyncStatus | null;
  operatorName: string;
  stationId: string;
  onSaveOperator: (name: string, stationId: string) => void;
  onCloudStatusChanged: (next: CloudSyncStatus) => void;
  onClose: () => void;
}

export const CommandCenterSettingsModal: React.FC<CommandCenterSettingsModalProps> = ({
  cloudStatus,
  operatorName,
  stationId,
  onSaveOperator,
  onCloudStatusChanged,
  onClose,
}) => {
  const [opNameInput, setOpNameInput] = useState(operatorName);
  const [stationInput, setStationInput] = useState(stationId);
  const [projectId, setProjectId] = useState(cloudStatus?.projectId || DEFAULT_FIREBASE_PROJECT_ID);
  const [databaseId, setDatabaseId] = useState(cloudStatus?.databaseId || DEFAULT_FIREBASE_DATABASE_ID);
  const [saJson, setSaJson] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setSaJson(typeof reader.result === 'string' ? reader.result : '');
      setMsg({ ok: true, text: `File "${file.name}" terbaca. Klik SIMPAN KONEKSI CLOUD untuk mengaktifkan.` });
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSaveCloud = async () => {
    setSaving(true);
    setMsg(null);
    const res = await saveCloudSyncConfig({
      projectId: projectId.trim(),
      databaseId: databaseId.trim(),
      enabled: true,
      ...(saJson.trim() ? { serviceAccountJson: saJson.trim() } : {}),
    });
    setSaving(false);
    if (res.ok && res.status) {
      onCloudStatusChanged(res.status);
      setSaJson('');
      setMsg({ ok: true, text: 'Konfigurasi Firebase Cloud Command Center tersimpan dan aktif!' });
    } else {
      setMsg({ ok: false, text: res.error || 'Gagal menyimpan konfigurasi Cloud.' });
    }
  };

  const handleClearKey = async () => {
    if (!window.confirm('Hapus kunci Service Account Firebase dari Command Center?')) return;
    const res = await clearCloudSyncCredentials();
    if (res.ok && res.status) {
      onCloudStatusChanged(res.status);
      setMsg({ ok: true, text: 'Kunci Service Account telah dihapus.' });
    }
  };

  const handleSaveIdentity = () => {
    const cleanName = opNameInput.trim().toUpperCase() || 'OPERATOR PUSAT';
    const cleanStation = stationInput.trim().toUpperCase() || 'HQ-DESK-01';
    onSaveOperator(cleanName, cleanStation);
    setMsg({ ok: true, text: `Identitas operator diperbarui: ${cleanName} (${cleanStation}).` });
  };

  return (
    <div className="fixed inset-0 z-[280] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-[#0a1224] border border-cyan-500/45 rounded-[8px] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="px-5 py-3.5 bg-[#0e1933] border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-sans font-black tracking-widest uppercase text-[#00ffd0]">
            <Cloud size={16} />
            PENGATURAN CLOUD FIREBASE &amp; IDENTITAS OPERATOR PUSAT
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X size={16} />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto scrollbar-thin">
          {msg && (
            <div
              className={`rounded px-3.5 py-2 border text-[10.5px] font-mono flex items-center gap-2 ${
                msg.ok
                  ? 'bg-emerald-950/60 border-emerald-500/45 text-emerald-200'
                  : 'bg-rose-950/60 border-rose-500/45 text-rose-200'
              }`}
            >
              <CheckCircle2 size={14} />
              <span>{msg.text}</span>
            </div>
          )}

          {/* Operator Shift Identity */}
          <div className="bg-[#060c1a] border border-slate-800 rounded-[6px] p-4 space-y-3">
            <div className="flex items-center gap-2 text-[10.5px] font-sans font-black uppercase text-cyan-300">
              <User size={14} />
              1. IDENTITAS OPERATOR PUSAT (TERCATAT DI AUDIT TRAIL SETIAP PERINTAH)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[9px] font-mono text-slate-400 uppercase block mb-1">Nama Operator Pusat</label>
                <input
                  type="text"
                  value={opNameInput}
                  onChange={(e) => setOpNameInput(e.target.value)}
                  className="w-full bg-[#0b1326] border border-slate-700 rounded px-3 py-2 text-xs font-mono font-bold text-white uppercase outline-none"
                />
              </div>
              <div>
                <label className="text-[9px] font-mono text-slate-400 uppercase block mb-1">Kode Meja / Stasiun Kerja</label>
                <input
                  type="text"
                  value={stationInput}
                  onChange={(e) => setStationInput(e.target.value)}
                  className="w-full bg-[#0b1326] border border-slate-700 rounded px-3 py-2 text-xs font-mono font-bold text-amber-300 uppercase outline-none"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={handleSaveIdentity}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-[#00ffd0] text-[10px] font-mono font-black uppercase cursor-pointer"
            >
              <Save size={12} />
              SIMPAN IDENTITAS OPERATOR
            </button>
          </div>

          {/* Firebase Connection */}
          <div className="bg-[#060c1a] border border-slate-800 rounded-[6px] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-[10.5px] font-sans font-black uppercase text-emerald-300">
                <ShieldCheck size={14} />
                2. KONEKSI FIREBASE FIRESTORE MULTI-CABANG
              </div>
              <span
                className={`px-2 py-0.5 rounded text-[9px] font-mono font-black uppercase border ${
                  cloudStatus?.configured
                    ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                    : 'bg-amber-500/15 border-amber-400/50 text-amber-300'
                }`}
              >
                {cloudStatus?.configured ? 'KUNCI TERPASANG' : 'BELUM TERPASANG'}
              </span>
            </div>

            {cloudStatus?.configured && (
              <div className="bg-emerald-950/30 border border-emerald-500/30 rounded px-3 py-2 text-[10px] font-mono text-emerald-200 space-y-0.5">
                <div>Service Account: <strong>{cloudStatus.clientEmail}</strong></div>
                <div>Project: <strong>{cloudStatus.projectId}</strong> • DB: <strong>{cloudStatus.databaseId}</strong></div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[9px] font-mono text-slate-400 uppercase block mb-1">Firebase Project ID</label>
                <input
                  type="text"
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="w-full bg-[#0b1326] border border-slate-700 rounded px-3 py-2 text-xs font-mono text-slate-200 outline-none"
                />
              </div>
              <div>
                <label className="text-[9px] font-mono text-slate-400 uppercase block mb-1">Firestore Database ID</label>
                <input
                  type="text"
                  value={databaseId}
                  onChange={(e) => setDatabaseId(e.target.value)}
                  className="w-full bg-[#0b1326] border border-slate-700 rounded px-3 py-2 text-xs font-mono text-slate-200 outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[9px] font-mono text-slate-400 uppercase flex items-center gap-1">
                  <KeyRound size={11} />
                  Kunci Firebase Service Account (.json)
                </label>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-cyan-300 text-[9.5px] font-mono font-bold uppercase cursor-pointer"
                >
                  <Upload size={11} />
                  PILIH FILE .JSON
                </button>
                <input ref={fileRef} type="file" accept=".json,application/json" onChange={handleFileChange} className="hidden" />
              </div>
              <textarea
                rows={4}
                value={saJson}
                onChange={(e) => setSaJson(e.target.value)}
                placeholder={
                  cloudStatus?.configured
                    ? 'Kunci sudah terpasang aman (terenkripsi). Kosongkan jika tidak ingin mengganti...'
                    : 'Tempel seluruh isi file firebase-service-account.json di sini...'
                }
                className="w-full bg-[#0b1326] border border-slate-700 rounded p-2.5 text-[10.5px] font-mono text-slate-200 outline-none"
              />
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveCloud()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[#00ffd0] hover:bg-cyan-300 text-slate-950 text-[10px] font-mono font-black uppercase cursor-pointer disabled:opacity-50"
              >
                <Save size={13} />
                {saving ? 'MENYIMPAN...' : 'SIMPAN KONEKSI CLOUD'}
              </button>

              {cloudStatus?.configured && (
                <button
                  type="button"
                  onClick={() => void handleClearKey()}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 text-rose-300 text-[10px] font-mono font-bold uppercase cursor-pointer"
                >
                  <Trash2 size={12} />
                  HAPUS KUNCI
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
