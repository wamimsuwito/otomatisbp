import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  FileKey2,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DEFAULT_HISTORY_COLLECTION,
  DEFAULT_TV_DATABASE_ID,
  DEFAULT_TV_PROJECT_ID,
  TvWallCloudStatus,
  TvWallMonitorConfig,
  getTvWallApi,
} from './tvWallTypes';

interface TvWallPengaturanTabProps {
  status: TvWallCloudStatus | null;
  config: TvWallMonitorConfig;
  isElectron: boolean;
  onStatusUpdated: (next: TvWallCloudStatus) => void;
  onConfigSaved: (next: TvWallMonitorConfig) => void;
  onTriggerRefresh: () => void;
}

export const TvWallPengaturanTab: React.FC<TvWallPengaturanTabProps> = ({
  status,
  config,
  isElectron,
  onStatusUpdated,
  onConfigSaved,
  onTriggerRefresh,
}) => {
  const [projectId, setProjectId] = useState(config.projectId);
  const [databaseId, setDatabaseId] = useState(config.databaseId);
  const [historyCollection, setHistoryCollection] = useState(config.historyCollection);
  const [refreshIntervalSec, setRefreshIntervalSec] = useState(config.refreshIntervalSec);
  const [staleThresholdSec, setStaleThresholdSec] = useState(config.staleThresholdSec);
  const [autoRotateSec, setAutoRotateSec] = useState(config.autoRotateSec);

  const [showIds, setShowIds] = useState(false);
  const [busyKey, setBusyKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [keyMessage, setKeyMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [cfgMessage, setCfgMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSelectJsonClick = async () => {
    setKeyMessage(null);
    const api = getTvWallApi();
    if (api?.tvWallSelectJsonFile) {
      setBusyKey(true);
      try {
        const res = await api.tvWallSelectJsonFile();
        if (res.canceled) return;
        if (res.ok) {
          if (res.status) {
            onStatusUpdated(res.status);
            if (res.status.projectId) setProjectId(res.status.projectId);
          }
          setKeyMessage({
            ok: true,
            text: `Kunci akses "${res.fileName || 'service-account.json'}" berhasil dipasang & terenkripsi.`,
          });
          onTriggerRefresh();
        } else {
          setKeyMessage({ ok: false, text: res.error || 'Gagal memasang file kunci .json.' });
        }
      } catch (err) {
        setKeyMessage({ ok: false, text: err instanceof Error ? err.message : String(err) });
      } finally {
        setBusyKey(false);
      }
      return;
    }

    // Fallback browser file picker
    fileInputRef.current?.click();
  };

  const handleBrowserFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const content = String(reader.result || '').trim();
      const api = getTvWallApi();
      if (!api?.cloudSyncSaveConfig) {
        setKeyMessage({
          ok: false,
          text: 'Pemasangan kunci akses terenkripsi hanya tersedia pada aplikasi Windows Portable (.exe).',
        });
        return;
      }
      setBusyKey(true);
      try {
        const res = await api.cloudSyncSaveConfig({ serviceAccountJson: content });
        if (res.ok) {
          if (res.status) {
            onStatusUpdated(res.status);
            if (res.status.projectId) setProjectId(res.status.projectId);
          }
          setKeyMessage({ ok: true, text: `File "${file.name}" berhasil disimpan & terenkripsi.` });
          onTriggerRefresh();
        } else {
          setKeyMessage({ ok: false, text: res.error || 'Format JSON tidak valid.' });
        }
      } finally {
        setBusyKey(false);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleTestConnection = async () => {
    setKeyMessage(null);
    const api = getTvWallApi();
    if (!api?.tvWallTestConnection) {
      setKeyMessage({
        ok: false,
        text: 'Uji koneksi server langsung tersedia pada aplikasi Windows Portable (.exe).',
      });
      return;
    }
    setTesting(true);
    try {
      const res = await api.tvWallTestConnection();
      if (res.ok) {
        setKeyMessage({
          ok: true,
          text: `Koneksi Read-Only berhasil! Latensi: ${res.latencyMs ?? 0} ms.`,
        });
      } else {
        setKeyMessage({ ok: false, text: res.error || 'Uji koneksi gagal.' });
      }
    } catch (err) {
      setKeyMessage({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setTesting(false);
    }
  };

  const handleDeleteCredentials = async () => {
    setKeyMessage(null);
    const api = getTvWallApi();
    if (!api?.cloudSyncClearCredentials) return;
    setBusyKey(true);
    try {
      const res = await api.cloudSyncClearCredentials();
      if (res.status) onStatusUpdated(res.status);
      setKeyMessage({ ok: true, text: 'Kunci akses server telah dihapus dari perangkat ini.' });
    } finally {
      setBusyKey(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setCfgMessage(null);
    const nextCfg: TvWallMonitorConfig = {
      projectId: projectId.trim() || DEFAULT_TV_PROJECT_ID,
      databaseId: databaseId.trim() || DEFAULT_TV_DATABASE_ID,
      historyCollection: historyCollection.trim() || DEFAULT_HISTORY_COLLECTION,
      refreshIntervalSec: Number(refreshIntervalSec) || 5,
      staleThresholdSec: Number(staleThresholdSec) || 120,
      autoRotateSec: Number(autoRotateSec) || 0,
    };

    const api = getTvWallApi();
    setSavingConfig(true);
    try {
      if (api?.cloudSyncSaveConfig) {
        const res = await api.cloudSyncSaveConfig(nextCfg);
        if (!res.ok) {
          setCfgMessage({ ok: false, text: res.error || 'Gagal menyimpan konfigurasi.' });
          return;
        }
        if (res.status) onStatusUpdated(res.status);
      }
      onConfigSaved(nextCfg);
      setCfgMessage({ ok: true, text: 'Konfigurasi koneksi data & monitor TV berhasil disimpan.' });
      onTriggerRefresh();
    } catch (err) {
      setCfgMessage({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setSavingConfig(false);
    }
  };

  const isConfigured = Boolean(status?.configured);
  const encryptionText =
    status?.encryptionAvailable === false
      ? 'Penyimpanan Lokal Aman (AppData)'
      : 'Penyimpanan Lokal Terenkripsi (Windows DPAPI)';

  return (
    <div className="max-w-4xl mx-auto space-y-5 py-2">
      {/* Card 1: Kredensial Kunci Akses Server (.json) */}
      <div className="rounded-xl bg-[#0a1320] border border-[#1a283d] p-6 space-y-4">
        <div>
          <div className="flex items-center gap-2">
            <FileKey2 size={17} className="text-[#22d3ee]" />
            <h2 className="text-[15.5px] font-bold text-white">Kredensial Kunci Akses Server (.json)</h2>
          </div>
          <p className="mt-1.5 text-[12.5px] text-slate-400">
            Kunci privat RSA ditandatangani di proses utama (RS256) untuk akses baca data pusat dan tidak pernah dikirim ke tampilan layar.
          </p>
          <div className="mt-2.5 text-[12px] font-mono text-slate-400">
            Penyimpanan: <span className="text-slate-100 font-semibold">{encryptionText}</span>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleBrowserFileChange}
          className="hidden"
        />

        {/* Credential Status Box */}
        <div className="rounded-xl bg-[#08101c] border border-[#18263b] p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="text-[11.5px] text-slate-400">Status Kredensial</div>
            {isConfigured ? (
              <div className="flex items-center gap-2 font-mono text-[13.5px] font-bold text-[#10b981]">
                <span className="w-2 h-2 rounded-full bg-[#10b981]" />
                Terpasang · Kunci Akses Terverifikasi
              </div>
            ) : (
              <div className="flex items-center gap-2 font-mono text-[13.5px] font-bold text-[#f59e0b]">
                <span className="w-2 h-2 rounded-full bg-[#f59e0b]" />
                {isElectron ? 'Belum Terpasang' : 'Mode Browser (Gunakan .exe Portable)'}
              </div>
            )}
            <div className="text-[11.5px] font-mono text-slate-400">
              {isConfigured
                ? 'Identitas akun & kunci privat disembunyikan dan tersimpan terenkripsi'
                : 'Pilih file firebase-service-account.json atau letakkan di sebelah file .exe portable'}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSelectJsonClick}
              disabled={busyKey}
              className="h-9 px-3.5 rounded-lg bg-[#0891b2] hover:bg-[#06b6d4] text-slate-950 text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Upload size={14} />
              Pilih File .json
            </button>

            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testing || !isConfigured}
              className="h-9 px-3.5 rounded-lg bg-[#0a1320] hover:bg-[#111f33] border border-[#1e2f47] text-slate-100 text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 size={14} className={isConfigured ? 'text-[#10b981]' : 'text-slate-500'} />
              {testing ? 'Menguji...' : 'Uji Koneksi Read-Only'}
            </button>

            <button
              type="button"
              onClick={handleDeleteCredentials}
              disabled={busyKey || !isConfigured}
              className="h-9 px-3.5 rounded-lg bg-[#1d1018] hover:bg-[#2c1522] border border-[#5f1e35] text-[#f87171] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Trash2 size={14} />
              Hapus
            </button>
          </div>
        </div>

        {keyMessage && (
          <div
            className={`px-3.5 py-2.5 rounded-lg border text-[12px] font-medium ${
              keyMessage.ok
                ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
                : 'bg-rose-950/50 border-rose-500/40 text-rose-200'
            }`}
          >
            {keyMessage.text}
          </div>
        )}
      </div>

      {/* Card 2: Konfigurasi Koneksi Data & Monitor TV */}
      <form onSubmit={handleSaveConfig} className="rounded-xl bg-[#0a1320] border border-[#1a283d] p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[15.5px] font-bold text-white">Konfigurasi Koneksi Data & Monitor TV</h2>
            <p className="mt-1 text-[12.5px] text-slate-400">
              Default sudah diarahkan ke server produksi pusat; ID koneksi disamarkan demi keamanan.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowIds((v) => !v)}
            className="h-8 px-3 rounded-lg bg-[#0d1929] hover:bg-[#14253c] border border-[#1e2f47] text-[12px] font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            {showIds ? <EyeOff size={13} /> : <Eye size={13} />}
            {showIds ? 'Sembunyikan ID' : 'Tampilkan ID'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-[12px] font-medium text-slate-300">ID Proyek Server</label>
            <input
              type={showIds ? 'text' : 'password'}
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              placeholder={DEFAULT_TV_PROJECT_ID}
              className="w-full h-10 rounded-lg bg-[#060d17] border border-[#1c2b42] focus:border-[#06b6d4] px-3.5 text-[12.5px] font-mono text-white outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-[12px] font-medium text-slate-300">ID Basis Data</label>
            <input
              type={showIds ? 'text' : 'password'}
              value={databaseId}
              onChange={(e) => setDatabaseId(e.target.value)}
              placeholder={DEFAULT_TV_DATABASE_ID}
              className="w-full h-10 rounded-lg bg-[#060d17] border border-[#1c2b42] focus:border-[#06b6d4] px-3.5 text-[12.5px] font-mono text-white outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-[12px] font-medium text-slate-300">
              Nama Tabel / Koleksi Arsip Histori
            </label>
            <input
              type="text"
              value={historyCollection}
              onChange={(e) => setHistoryCollection(e.target.value)}
              placeholder={DEFAULT_HISTORY_COLLECTION}
              className="w-full h-10 rounded-lg bg-[#060d17] border border-[#1c2b42] focus:border-[#06b6d4] px-3.5 text-[12.5px] font-mono text-white outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-[12px] font-medium text-slate-300">Interval Refresh Otomatis</label>
            <select
              value={refreshIntervalSec}
              onChange={(e) => setRefreshIntervalSec(Number(e.target.value))}
              className="w-full h-10 rounded-lg bg-[#060d17] border border-[#1c2b42] focus:border-[#06b6d4] px-3.5 text-[12.5px] text-white outline-none cursor-pointer"
            >
              <option value={3}>Setiap 3 detik</option>
              <option value={5}>Setiap 5 detik (Direkomendasikan)</option>
              <option value={10}>Setiap 10 detik</option>
              <option value={15}>Setiap 15 detik</option>
              <option value={30}>Setiap 30 detik</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[12px] font-medium text-slate-300">Ambang Batas Unit Stale / Offline</label>
            <select
              value={staleThresholdSec}
              onChange={(e) => setStaleThresholdSec(Number(e.target.value))}
              className="w-full h-10 rounded-lg bg-[#060d17] border border-[#1c2b42] focus:border-[#06b6d4] px-3.5 text-[12.5px] text-white outline-none cursor-pointer"
            >
              <option value={60}>60 detik (1 menit)</option>
              <option value={120}>120 detik (2 menit)</option>
              <option value={300}>300 detik (5 menit)</option>
              <option value={600}>600 detik (10 menit)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[12px] font-medium text-slate-300">
              Auto-Rotate Unit di Layar Live SCADA
            </label>
            <select
              value={autoRotateSec}
              onChange={(e) => setAutoRotateSec(Number(e.target.value))}
              className="w-full h-10 rounded-lg bg-[#060d17] border border-[#1c2b42] focus:border-[#06b6d4] px-3.5 text-[12.5px] text-white outline-none cursor-pointer"
            >
              <option value={0}>Nonaktif (Manual)</option>
              <option value={10}>Setiap 10 detik</option>
              <option value={15}>Setiap 15 detik</option>
              <option value={30}>Setiap 30 detik</option>
              <option value={60}>Setiap 60 detik</option>
            </select>
          </div>
        </div>

        {cfgMessage && (
          <div
            className={`px-3.5 py-2.5 rounded-lg border text-[12px] font-medium ${
              cfgMessage.ok
                ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
                : 'bg-rose-950/50 border-rose-500/40 text-rose-200'
            }`}
          >
            {cfgMessage.text}
          </div>
        )}

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={savingConfig}
            className="h-9 px-4 rounded-lg bg-[#0891b2] hover:bg-[#06b6d4] text-slate-950 text-[12px] font-bold cursor-pointer disabled:opacity-60"
          >
            {savingConfig ? 'Menyimpan...' : 'Simpan Konfigurasi'}
          </button>
        </div>
      </form>
    </div>
  );
};
