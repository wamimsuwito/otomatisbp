import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudUpload,
  Database,
  Download,
  FolderCog,
  FolderOpen,
  HardDrive,
  History,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import {
  AutoRecoveryNotice,
  DEFAULT_DATA_VAULT_STATUS,
  DataVaultAppType,
  DataVaultBundle,
  DataVaultCloudSnapshotItem,
  DataVaultLocalSnapshotItem,
  DataVaultStatus,
  applyRestoredBundleToLocalStorage,
  backupVaultToCloudNow,
  collectDatasetSummary,
  consumeAutoRecoveryNotice,
  exportVaultBackupToFile,
  formatBytesReadable,
  getDataVaultStatus,
  importVaultBackupFromNativeDialog,
  isDataVaultElectronSupported,
  listCloudVaultSnapshots,
  listLocalVaultSnapshots,
  openDataVaultFolder,
  restoreFromCloudVaultSnapshot,
  restoreFromLocalVaultSnapshot,
  saveLocalVaultSnapshotNow,
  selectDataVaultFolder,
  setAutoCloudVaultBackup,
  subscribeDataVaultStatus,
} from '../../lib/dataVaultService';

interface DataVaultBackupPanelProps {
  appType: DataVaultAppType;
  branchName?: string;
  plantCode?: string;
  compact?: boolean;
  onNotify?: (type: 'success' | 'error' | 'info', text: string) => void;
}

type PendingRestoreTarget =
  | {
      source: 'LOCAL';
      id: string;
      title: string;
      subtitle: string;
      savedAt: string;
      keyCount: number;
    }
  | {
      source: 'CLOUD';
      vaultId: string;
      title: string;
      subtitle: string;
      savedAt: string;
      keyCount: number;
    }
  | {
      source: 'FILE';
      filePath: string;
      bundle: DataVaultBundle;
      title: string;
      subtitle: string;
      savedAt: string;
      keyCount: number;
    };

function formatDateTimeId(iso: string | null | undefined): string {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const DataVaultBackupPanel: React.FC<DataVaultBackupPanelProps> = ({
  appType,
  branchName,
  plantCode,
  compact = false,
  onNotify,
}) => {
  const isElectron = useMemo(() => isDataVaultElectronSupported(), []);
  const [status, setStatus] = useState<DataVaultStatus>(() => DEFAULT_DATA_VAULT_STATUS(appType));
  const [localSnapshots, setLocalSnapshots] = useState<DataVaultLocalSnapshotItem[]>([]);
  const [cloudSnapshots, setCloudSnapshots] = useState<DataVaultCloudSnapshotItem[]>([]);
  const [activeTab, setActiveTab] = useState<'local' | 'cloud'>('local');
  const [cloudShowAllBranches, setCloudShowAllBranches] = useState(false);

  const [isSavingLocal, setIsSavingLocal] = useState(false);
  const [isBackingUpCloud, setIsBackingUpCloud] = useState(false);
  const [isLoadingLocal, setIsLoadingLocal] = useState(false);
  const [isLoadingCloud, setIsLoadingCloud] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [isTogglingAutoCloud, setIsTogglingAutoCloud] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [recoveryNotice, setRecoveryNotice] = useState<AutoRecoveryNotice | null>(null);
  const [pendingRestore, setPendingRestore] = useState<PendingRestoreTarget | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const datasetSummary = useMemo(() => collectDatasetSummary(appType), [appType, status.latestLocalSavedAt]);

  const effectiveBranch = (branchName || status.branchName || 'BAUNG - OKI').trim();
  const effectivePlant = (plantCode || status.plantCode || (appType === 'HMI' ? 'BP-01' : 'TICKETING')).trim();

  const pushFeedback = useCallback(
    (type: 'success' | 'error' | 'info', text: string) => {
      setFeedback({ type, text });
      onNotify?.(type, text);
    },
    [onNotify]
  );

  const refreshLocalList = useCallback(async () => {
    setIsLoadingLocal(true);
    try {
      const res = await listLocalVaultSnapshots(appType);
      if (res.status) setStatus(res.status);
      setLocalSnapshots(res.snapshots || []);
    } finally {
      setIsLoadingLocal(false);
    }
  }, [appType]);

  const refreshCloudList = useCallback(
    async (allBranchesOverride?: boolean) => {
      const useAll = typeof allBranchesOverride === 'boolean' ? allBranchesOverride : cloudShowAllBranches;
      setIsLoadingCloud(true);
      try {
        const res = await listCloudVaultSnapshots(appType, useAll ? '' : effectiveBranch);
        if (res.status) setStatus(res.status);
        if (res.ok) {
          setCloudSnapshots(res.snapshots || []);
        } else if (res.error) {
          pushFeedback('error', res.error);
        }
      } finally {
        setIsLoadingCloud(false);
      }
    },
    [appType, cloudShowAllBranches, effectiveBranch, pushFeedback]
  );

  useEffect(() => {
    const notice = consumeAutoRecoveryNotice();
    if (notice) {
      setRecoveryNotice(notice);
    }
    let mounted = true;
    void (async () => {
      const st = await getDataVaultStatus(appType);
      if (!mounted) return;
      setStatus(st);
      await refreshLocalList();
    })();
    const unsub = subscribeDataVaultStatus((next) => {
      if (mounted) setStatus(next);
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, [appType, refreshLocalList]);

  const handleSaveLocalNow = async () => {
    setIsSavingLocal(true);
    try {
      const res = await saveLocalVaultSnapshotNow(appType, {
        branchName: effectiveBranch,
        plantCode: effectivePlant,
      });
      if (res.status) setStatus(res.status);
      if (res.ok) {
        pushFeedback('success', `Backup lokal berhasil disimpan ke ${res.status?.activeRootDir || status.activeRootDir}.`);
        await refreshLocalList();
      } else {
        pushFeedback('error', res.error || 'Gagal menyimpan backup lokal.');
      }
    } finally {
      setIsSavingLocal(false);
    }
  };

  const handleSelectFolder = async () => {
    const res = await selectDataVaultFolder(appType);
    if (res.status) setStatus(res.status);
    if (res.canceled) return;
    if (res.ok && res.folderPath) {
      pushFeedback('success', `Lokasi Brankas Lokal dipindahkan ke: ${res.folderPath}`);
      // Segera tulis salinan terbaru ke folder baru agar langsung aman
      await saveLocalVaultSnapshotNow(appType, {
        branchName: effectiveBranch,
        plantCode: effectivePlant,
      });
      await refreshLocalList();
    } else if (res.error) {
      pushFeedback('error', res.error);
    }
  };

  const handleOpenFolder = async () => {
    const res = await openDataVaultFolder();
    if (!res.ok && res.error) {
      pushFeedback('error', res.error);
    }
  };

  const handleExportFile = async () => {
    const res = await exportVaultBackupToFile(appType, {
      branchName: effectiveBranch,
      plantCode: effectivePlant,
    });
    if (res.canceled) return;
    if (res.ok) {
      pushFeedback(
        'success',
        `File backup berhasil diekspor (${formatBytesReadable(res.sizeBytes || 0)}) ke ${res.filePath || 'file JSON'}.`
      );
    } else {
      pushFeedback('error', res.error || 'Gagal mengekspor file backup.');
    }
  };

  const handleImportFileTrigger = async () => {
    if (isElectron) {
      const res = await importVaultBackupFromNativeDialog();
      if (res.canceled) return;
      if (!res.ok || !res.bundle) {
        pushFeedback('error', res.error || 'File backup tidak valid atau gagal dibaca.');
        return;
      }
      setPendingRestore({
        source: 'FILE',
        filePath: res.filePath || 'File Backup',
        bundle: res.bundle,
        title: `Import File Backup (${res.bundle.appType || appType})`,
        subtitle: res.filePath || 'File JSON eksternal',
        savedAt: res.bundle.savedAt || '',
        keyCount: Object.keys(res.bundle.data || {}).length,
      });
      return;
    }
    fileInputRef.current?.click();
  };

  const handleBrowserFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as DataVaultBundle;
      if (!parsed || typeof parsed !== 'object' || !parsed.data || typeof parsed.data !== 'object') {
        pushFeedback('error', 'Format file JSON bukan file backup Brankas Data FRP.');
        return;
      }
      setPendingRestore({
        source: 'FILE',
        filePath: file.name,
        bundle: parsed,
        title: `Import File Backup (${parsed.appType || appType})`,
        subtitle: file.name,
        savedAt: parsed.savedAt || '',
        keyCount: Object.keys(parsed.data).length,
      });
    } catch {
      pushFeedback('error', 'File JSON rusak atau tidak dapat dibaca.');
    }
  };

  const handleToggleAutoCloud = async () => {
    setIsTogglingAutoCloud(true);
    try {
      const next = !status.autoCloudBackupEnabled;
      const res = await setAutoCloudVaultBackup(appType, next);
      if (res.status) setStatus(res.status);
      if (res.ok) {
        pushFeedback(
          'info',
          next
            ? 'Auto-Backup Cloud setiap 15 menit DIAKTIFKAN.'
            : 'Auto-Backup Cloud otomatis dinonaktifkan (backup manual tetap tersedia).'
        );
      }
    } finally {
      setIsTogglingAutoCloud(false);
    }
  };

  const handleBackupCloudNow = async () => {
    setIsBackingUpCloud(true);
    try {
      const res = await backupVaultToCloudNow(appType, {
        branchName: effectiveBranch,
        plantCode: effectivePlant,
      });
      if (res.status) setStatus(res.status);
      if (res.ok) {
        const chunks = res.cloud?.chunkCount || 1;
        const sizeStr = formatBytesReadable(res.cloud?.compressedBytes || 0);
        pushFeedback(
          'success',
          `Backup Full Database berhasil diunggah ke Cloud Firestore (${sizeStr}, ${chunks} paket terkompresi).`
        );
        await refreshLocalList();
        if (activeTab === 'cloud') {
          await refreshCloudList();
        }
      } else {
        pushFeedback('error', res.error || 'Gagal mengunggah backup ke Cloud Firestore.');
      }
    } finally {
      setIsBackingUpCloud(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return;
    setIsRestoring(true);
    try {
      // Sebelum menimpa localStorage, simpan dulu cadangan darurat kondisi saat ini ke Drive D:
      if (isElectron) {
        await saveLocalVaultSnapshotNow(appType, {
          branchName: effectiveBranch,
          plantCode: effectivePlant,
        });
      }

      let bundleToApply: DataVaultBundle | null = null;
      if (pendingRestore.source === 'LOCAL') {
        const res = await restoreFromLocalVaultSnapshot(pendingRestore.id);
        if (!res.ok || !res.bundle) {
          pushFeedback('error', res.error || 'Gagal memuat snapshot lokal.');
          return;
        }
        bundleToApply = res.bundle;
      } else if (pendingRestore.source === 'CLOUD') {
        const res = await restoreFromCloudVaultSnapshot(pendingRestore.vaultId);
        if (!res.ok || !res.bundle) {
          pushFeedback('error', res.error || 'Gagal mengunduh snapshot dari Cloud Firestore.');
          return;
        }
        bundleToApply = res.bundle;
      } else {
        bundleToApply = pendingRestore.bundle;
      }

      const restoredCount = applyRestoredBundleToLocalStorage(bundleToApply);
      if (restoredCount <= 0) {
        pushFeedback('error', 'Snapshot kosong — tidak ada data yang dapat dipulihkan.');
        return;
      }

      setPendingRestore(null);
      pushFeedback(
        'success',
        `Berhasil memulihkan ${restoredCount} blok database! Aplikasi akan dimuat ulang otomatis...`
      );
      window.setTimeout(() => {
        window.location.reload();
      }, 950);
    } finally {
      setIsRestoring(false);
    }
  };

  const appLabel = appType === 'HMI' ? 'Batching Plant HMI' : 'FRP Admin Ticketing';

  return (
    <div
      className={`rounded-xl border border-emerald-500/35 bg-[#091224]/95 shadow-2xl overflow-hidden ${
        compact ? '' : 'mt-5'
      }`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleBrowserFileSelected}
      />

      {/* HEADER BRANKAS DATA */}
      <div className="px-5 py-3.5 bg-gradient-to-r from-emerald-950/75 via-slate-900/95 to-cyan-950/70 border-b border-emerald-500/30 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-500/15 border border-emerald-400/45 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-emerald-300" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-black uppercase tracking-wider text-emerald-200">
                Brankas Database Anti-Hilang (Tahap 1 &amp; 2) — {appLabel}
              </h3>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-black uppercase border ${
                  status.outsideAppData
                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                    : 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                }`}
              >
                {status.outsideAppData ? 'AMAN — DI LUAR %APPDATA%' : 'PERINGATAN: MASIH DI %APPDATA%'}
              </span>
            </div>
            <p className="text-[11px] text-slate-300 mt-0.5">
              Seluruh database otomatis dicerminkan ke Drive permanen + arsip harian 60 hari + Backup Full Cloud Firestore terkompresi. Jika folder <span className="font-mono text-amber-300">%APPDATA%</span> terhapus, data otomatis pulih saat aplikasi dibuka.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-[10.5px] font-mono">
          <span className="px-2.5 py-1 rounded bg-slate-950/80 border border-slate-700 text-cyan-300">
            Cabang: <strong className="text-white">{effectiveBranch}</strong>
          </span>
          {appType === 'HMI' && (
            <span className="px-2.5 py-1 rounded bg-slate-950/80 border border-slate-700 text-emerald-300">
              Plant: <strong className="text-white">{effectivePlant}</strong>
            </span>
          )}
        </div>
      </div>

      {/* BANNER NOTIFIKASI AUTO-RECOVERY SAAT BOOT */}
      {recoveryNotice && (
        <div className="mx-5 mt-4 p-3 rounded-lg bg-emerald-950/70 border border-emerald-400/50 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-300 shrink-0 mt-0.5" />
            <div className="text-xs text-emerald-100">
              <p className="font-black uppercase tracking-wide text-emerald-200">
                Pemulihan Otomatis Berhasil Dilakukan Saat Startup!
              </p>
              <p className="text-emerald-100/90 mt-0.5">
                Sistem mendeteksi cache <span className="font-mono">%APPDATA%</span> kosong lalu otomatis memulihkan{' '}
                <strong>{recoveryNotice.keyCount} blok database</strong> dari{' '}
                <span className="font-mono text-cyan-200">{recoveryNotice.filePath}</span> (cadangan{' '}
                {formatDateTimeId(recoveryNotice.savedAt)}).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setRecoveryNotice(null)}
            className="text-emerald-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* FEEDBACK TOAST INLINE */}
      {feedback && (
        <div
          className={`mx-5 mt-4 px-3.5 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-950/65 border-emerald-500/50 text-emerald-100'
              : feedback.type === 'error'
              ? 'bg-rose-950/65 border-rose-500/50 text-rose-100'
              : 'bg-sky-950/65 border-sky-500/50 text-sky-100'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* RINGKASAN ISI DATABASE AKTIF */}
      <div className="px-5 pt-4">
        <div className="p-3 rounded-lg bg-slate-950/75 border border-slate-800">
          <div className="flex items-center gap-2 text-[10.5px] font-black uppercase tracking-wider text-slate-300 mb-2">
            <Database className="w-3.5 h-3.5 text-cyan-400" />
            <span>Isi Database Aktif Yang Dilindungi Saat Ini</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {Object.entries(datasetSummary).map(([label, count]) => (
              <div
                key={label}
                className="px-2.5 py-1 rounded-md bg-slate-900 border border-slate-700/80 text-[11px] font-mono flex items-center gap-1.5"
              >
                <span className="text-slate-400">{label}:</span>
                <span className="font-black text-cyan-300">{count}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* DUA LAPISAN PERLINDUNGAN: TAHAP 1 (DRIVE D:) & TAHAP 2 (CLOUD FIRESTORE) */}
      <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* TAHAP 1: BRANKAS LOKAL */}
        <div className="rounded-xl border border-cyan-500/35 bg-slate-950/70 p-4 flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-cyan-300" />
                <h4 className="text-xs font-black uppercase tracking-wider text-cyan-200">
                  Tahap 1 — Brankas Drive Lokal (Permanen)
                </h4>
              </div>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/40 text-cyan-200">
                AUTO-MIRROR AKTIF
              </span>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 space-y-1.5 text-[11px]">
              <div className="text-[10px] uppercase font-bold text-slate-400">Folder Brankas Aktif:</div>
              <div className="font-mono text-emerald-300 break-all font-bold">
                {status.activeRootDir || `D:\\FRP_DATABASE\\${appType}`}
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-800/80 text-[10.5px] font-mono">
                <div>
                  <span className="text-slate-400">Auto-Save Terakhir:</span>
                  <div className="text-slate-100 font-bold">{formatDateTimeId(status.latestLocalSavedAt)}</div>
                </div>
                <div>
                  <span className="text-slate-400">Ukuran / Arsip Harian:</span>
                  <div className="text-cyan-200 font-bold">
                    {formatBytesReadable(status.latestLocalBytes)} • {status.dailySnapshotCount}/60 hari
                  </div>
                </div>
              </div>
              {status.lastLocalError && (
                <div className="text-[10.5px] text-rose-300 font-mono pt-1">
                  ⚠️ {status.lastLocalError}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isSavingLocal || !isElectron}
              onClick={() => void handleSaveLocalNow()}
              className="px-3 py-1.5 rounded-md bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-[11px] font-black uppercase tracking-wide inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              {isSavingLocal ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <HardDrive className="w-3.5 h-3.5" />}
              <span>Simpan Sekarang</span>
            </button>
            <button
              type="button"
              disabled={!isElectron}
              onClick={() => void handleSelectFolder()}
              className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-600 text-slate-100 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              title="Arahkan Brankas Lokal ke Drive D:, Drive E:, atau folder sinkronisasi Google Drive Desktop"
            >
              <FolderCog className="w-3.5 h-3.5 text-amber-300" />
              <span>Pilih Folder</span>
            </button>
            <button
              type="button"
              disabled={!isElectron}
              onClick={() => void handleOpenFolder()}
              className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-600 text-slate-100 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <FolderOpen className="w-3.5 h-3.5 text-cyan-300" />
              <span>Buka Folder</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExportFile()}
              className="px-3 py-1.5 rounded-md bg-emerald-900/70 hover:bg-emerald-800 border border-emerald-500/50 text-emerald-100 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              title="Simpan 1 file .json ke Flashdisk atau Google Drive"
            >
              <Download className="w-3.5 h-3.5 text-emerald-300" />
              <span>Export (.json)</span>
            </button>
            <button
              type="button"
              onClick={() => void handleImportFileTrigger()}
              className="px-3 py-1.5 rounded-md bg-amber-950/70 hover:bg-amber-900/80 border border-amber-500/50 text-amber-100 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Upload className="w-3.5 h-3.5 text-amber-300" />
              <span>Import / Restore</span>
            </button>
          </div>
        </div>

        {/* TAHAP 2: BRANKAS CLOUD FIRESTORE */}
        <div className="rounded-xl border border-emerald-500/35 bg-slate-950/70 p-4 flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cloud className="w-4 h-4 text-emerald-300" />
                <h4 className="text-xs font-black uppercase tracking-wider text-emerald-200">
                  Tahap 2 — Brankas Cloud Firestore (Anti PC Rusak)
                </h4>
              </div>
              <span
                className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${
                  status.cloudConfigured
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                    : 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                }`}
              >
                {status.cloudConfigured ? 'CLOUD SIAP' : 'KUNCI BELUM TERPASANG'}
              </span>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 space-y-2 text-[11px]">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px]">
                <span className="text-slate-400">
                  Project: <strong className="text-cyan-200">{status.projectId}</strong> ({status.databaseId})
                </span>
                <span className="text-slate-400">
                  Koleksi: <strong className="text-emerald-300">frp_database_vault</strong>
                </span>
              </div>

              <label className="flex items-center gap-2.5 pt-1 border-t border-slate-800/80 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={status.autoCloudBackupEnabled}
                  disabled={!isElectron || isTogglingAutoCloud}
                  onChange={() => void handleToggleAutoCloud()}
                  className="w-4 h-4 accent-emerald-500 rounded cursor-pointer"
                />
                <span className="text-[11px] text-slate-200 font-semibold">
                  Auto-Backup ke Cloud setiap 15 menit saat ada perubahan data (kompresi Gzip + SHA-256)
                </span>
              </label>

              <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-800/80 text-[10.5px] font-mono">
                <div>
                  <span className="text-slate-400">Backup Cloud Terakhir:</span>
                  <div className="text-slate-100 font-bold">{formatDateTimeId(status.lastCloudBackupAt)}</div>
                </div>
                <div>
                  <span className="text-slate-400">Ukuran Terkompresi:</span>
                  <div className="text-emerald-300 font-bold">
                    {status.lastCloudBackupBytes > 0
                      ? `${formatBytesReadable(status.lastCloudBackupBytes)} (${status.lastCloudBackupChunks} paket)`
                      : '-'}
                  </div>
                </div>
              </div>

              {!status.cloudConfigured && (
                <div className="text-[10.5px] text-amber-200/90 bg-amber-950/50 border border-amber-500/40 rounded px-2.5 py-1.5">
                  Pasang file <span className="font-mono font-bold">firebase-service-account.json</span> pada panel Cloud Sync / QC Cloud (atau letakkan permanen di{' '}
                  <span className="font-mono font-bold">D:\FRP_DATABASE\firebase-service-account.json</span>).
                </div>
              )}

              {status.lastCloudError && (
                <div className="text-[10.5px] text-rose-300 font-mono">
                  ⚠️ {status.lastCloudError}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isBackingUpCloud || !isElectron || !status.cloudConfigured}
              onClick={() => void handleBackupCloudNow()}
              className="px-3.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-black uppercase tracking-wide inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              {isBackingUpCloud ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CloudUpload className="w-3.5 h-3.5" />
              )}
              <span>Backup ke Cloud Sekarang</span>
            </button>
            <button
              type="button"
              disabled={isLoadingCloud || !isElectron || !status.cloudConfigured}
              onClick={() => {
                setActiveTab('cloud');
                void refreshCloudList();
              }}
              className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-emerald-500/40 text-emerald-200 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              {isLoadingCloud ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CloudDownload className="w-3.5 h-3.5" />
              )}
              <span>Lihat &amp; Pulihkan dari Cloud</span>
            </button>
          </div>
        </div>
      </div>

      {/* DAFTAR ARSIP & PEMULIHAN 1-KLIK */}
      <div className="px-5 pb-5">
        <div className="rounded-xl border border-slate-800 bg-slate-950/80 overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-cyan-300" />
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('local');
                    void refreshLocalList();
                  }}
                  className={`px-3 py-1 rounded-md text-[11px] font-black uppercase tracking-wide cursor-pointer transition-colors ${
                    activeTab === 'local'
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                      : 'bg-slate-800/70 text-slate-400 border border-slate-700 hover:text-slate-200'
                  }`}
                >
                  Arsip Lokal Drive ({localSnapshots.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('cloud');
                    if (status.cloudConfigured && cloudSnapshots.length === 0) {
                      void refreshCloudList();
                    }
                  }}
                  className={`px-3 py-1 rounded-md text-[11px] font-black uppercase tracking-wide cursor-pointer transition-colors ${
                    activeTab === 'cloud'
                      ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/50'
                      : 'bg-slate-800/70 text-slate-400 border border-slate-700 hover:text-slate-200'
                  }`}
                >
                  Arsip Cloud Firestore ({cloudSnapshots.length})
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {activeTab === 'cloud' && (
                <button
                  type="button"
                  onClick={() => {
                    const next = !cloudShowAllBranches;
                    setCloudShowAllBranches(next);
                    void refreshCloudList(next);
                  }}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10.5px] font-mono text-slate-200 cursor-pointer"
                >
                  {cloudShowAllBranches ? 'Filter: Semua Cabang' : `Filter: Cabang ${effectiveBranch}`}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (activeTab === 'local') void refreshLocalList();
                  else void refreshCloudList();
                }}
                className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10.5px] font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3 h-3 ${isLoadingLocal || isLoadingCloud ? 'animate-spin' : ''}`}
                />
                <span>Segarkan</span>
              </button>
            </div>
          </div>

          <div className="max-h-[260px] overflow-y-auto divide-y divide-slate-800/80">
            {activeTab === 'local' ? (
              localSnapshots.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  {isElectron
                    ? 'Belum ada arsip di folder Brankas Lokal. Klik "Simpan Sekarang" untuk membuat cadangan pertama.'
                    : 'Mode Preview Browser — jalankan versi Desktop (.exe) untuk auto-mirror Drive D:, atau gunakan tombol Export (.json).'}
                </div>
              ) : (
                localSnapshots.map((item) => (
                  <div
                    key={item.id}
                    className="px-4 py-2.5 hover:bg-slate-900/60 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono font-black uppercase ${
                            item.kind === 'LATEST'
                              ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                              : item.kind === 'PRE_RESTORE'
                              ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                              : 'bg-slate-800 text-slate-300 border border-slate-700'
                          }`}
                        >
                          {item.kind === 'LATEST'
                            ? 'TERBARU'
                            : item.kind === 'PRE_RESTORE'
                            ? 'PRA-RESTORE'
                            : 'HARIAN'}
                        </span>
                        <span className="text-xs font-bold text-slate-100">{item.label}</span>
                        <span className="text-[10.5px] font-mono text-slate-400">
                          • {formatDateTimeId(item.savedAt)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[10.5px] font-mono text-slate-400">
                        <span>{item.keyCount} blok</span>
                        <span>• {formatBytesReadable(item.sizeBytes)}</span>
                        {item.branchName && <span>• Cabang: {item.branchName}</span>}
                        {Object.entries(item.summary || {})
                          .filter(([, v]) => Number(v) > 0)
                          .slice(0, 5)
                          .map(([k, v]) => (
                            <span
                              key={k}
                              className="px-1.5 py-0.2 rounded bg-slate-900 border border-slate-800 text-cyan-300"
                            >
                              {k}: {String(v)}
                            </span>
                          ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setPendingRestore({
                          source: 'LOCAL',
                          id: item.id,
                          title: item.label,
                          subtitle: item.filePath,
                          savedAt: item.savedAt,
                          keyCount: item.keyCount,
                        })
                      }
                      className="px-3 py-1.5 rounded-md bg-amber-600/90 hover:bg-amber-500 text-white text-[11px] font-black uppercase tracking-wide inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Pulihkan</span>
                    </button>
                  </div>
                ))
              )
            ) : cloudSnapshots.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                {isLoadingCloud
                  ? 'Memuat daftar cadangan dari Cloud Firestore...'
                  : status.cloudConfigured
                  ? 'Belum ada snapshot Cloud yang ditemukan untuk filter ini. Klik "Backup ke Cloud Sekarang" untuk membuat cadangan Cloud pertama.'
                  : 'Pasang file firebase-service-account.json terlebih dahulu untuk mengaktifkan Backup & Restore Cloud.'}
              </div>
            ) : (
              cloudSnapshots.map((item) => (
                <div
                  key={item.vaultId}
                  className="px-4 py-2.5 hover:bg-slate-900/60 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono font-black uppercase ${
                          item.snapshotKind === 'LATEST'
                            ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                            : 'bg-slate-800 text-slate-300 border border-slate-700'
                        }`}
                      >
                        {item.snapshotKind === 'LATEST' ? 'CLOUD TERBARU' : `CLOUD ${item.snapshotDate}`}
                      </span>
                      <span className="text-xs font-bold text-slate-100">
                        {item.branchName} {item.plantCode ? `(${item.plantCode})` : ''}
                      </span>
                      <span className="text-[10.5px] font-mono text-slate-400">
                        • {formatDateTimeId(item.savedAt)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[10.5px] font-mono text-slate-400">
                      <span>PC: {item.machineName || '-'}</span>
                      <span>• {item.keyCount} blok</span>
                      <span>
                        • {formatBytesReadable(item.compressedBytes)} ({item.chunkCount} paket)
                      </span>
                      {Object.entries(item.summary || {})
                        .filter(([, v]) => Number(v) > 0)
                        .slice(0, 4)
                        .map(([k, v]) => (
                          <span
                            key={k}
                            className="px-1.5 py-0.2 rounded bg-slate-900 border border-slate-800 text-emerald-300"
                          >
                            {k}: {String(v)}
                          </span>
                        ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setPendingRestore({
                        source: 'CLOUD',
                        vaultId: item.vaultId,
                        title: `Cloud Backup — ${item.branchName} (${item.snapshotDate})`,
                        subtitle: `Dokumen: ${item.vaultId} • PC: ${item.machineName || '-'}`,
                        savedAt: item.savedAt,
                        keyCount: item.keyCount,
                      })
                    }
                    className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black uppercase tracking-wide inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                  >
                    <CloudDownload className="w-3.5 h-3.5" />
                    <span>Pulihkan Cloud</span>
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* MODAL KONFIRMASI RESTORE */}
      {pendingRestore && (
        <div
          className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !isRestoring && setPendingRestore(null)}
        >
          <div
            className="w-full max-w-lg rounded-xl bg-[#0d1629] border border-amber-400/50 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-amber-950/60 border-b border-amber-500/40 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-300" />
                <h4 className="text-sm font-black uppercase tracking-wider text-amber-100">
                  Konfirmasi Pemulihan Database
                </h4>
              </div>
              <button
                type="button"
                disabled={isRestoring}
                onClick={() => setPendingRestore(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs text-slate-200">
              <p>
                Anda akan memulihkan seluruh database <strong>{appLabel}</strong> dari arsip berikut:
              </p>
              <div className="p-3 rounded-lg bg-slate-950/85 border border-slate-800 space-y-1 font-mono text-[11px]">
                <div className="text-amber-300 font-bold">{pendingRestore.title}</div>
                <div className="text-slate-400 break-all">{pendingRestore.subtitle}</div>
                <div className="text-cyan-200">
                  Waktu Simpan: {formatDateTimeId(pendingRestore.savedAt)} • {pendingRestore.keyCount} blok data
                </div>
              </div>
              <p className="text-emerald-200/90 bg-emerald-950/40 border border-emerald-500/35 rounded p-2.5">
                🛡️ <strong>Aman:</strong> Sebelum menimpa data, sistem otomatis menyimpan cadangan pengaman kondisi saat ini ke folder <span className="font-mono">pre-restore-backups</span> di Brankas Drive D:. Setelah selesai, aplikasi akan memuat ulang otomatis.
              </p>
            </div>
            <div className="px-5 py-3 bg-slate-950/90 border-t border-slate-800 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isRestoring}
                onClick={() => setPendingRestore(null)}
                className="px-4 py-2 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isRestoring}
                onClick={() => void handleConfirmRestore()}
                className="px-4 py-2 rounded-md bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white text-xs font-black uppercase inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isRestoring ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="w-3.5 h-3.5" />
                )}
                <span>{isRestoring ? 'Memulihkan...' : 'Ya, Pulihkan Sekarang'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
