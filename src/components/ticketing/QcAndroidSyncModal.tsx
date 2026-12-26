import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudOff,
  Copy,
  Download,
  FileKey2,
  RefreshCw,
  Save,
  Smartphone,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  QcSyncStatus,
  STANDARD_FRP_BRANCH_PRESETS,
  buildBranchSlug,
  clearQcSyncCredentials,
  isSameBranchName,
  normalizeBranchDisplayName,
  saveQcSyncConfig,
} from '../../lib/qcAndroidSyncService';

interface QcAndroidSyncModalProps {
  isOpen: boolean;
  selectedDate: string;
  companyName?: string;
  siteName?: string;
  syncStatus: QcSyncStatus;
  isSyncing: boolean;
  onClose: () => void;
  onStatusUpdated: (next: QcSyncStatus) => void;
  onManualSyncNow: () => void;
  onExportJson?: () => void;
  onImportJsonFiles?: (files: FileList | null) => void;
  onNotify: (type: 'success' | 'warning' | 'error', text: string) => void;
}

const formatIsoClock = (iso: string | null): string => {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '-';
  }
};

const SOURCE_LABELS: Record<QcSyncStatus['source'], string> = {
  userData: 'Penyimpanan Aman Electron (Terenkripsi)',
  hmi_shared: 'Terdeteksi Otomatis dari Konfigurasi HMI di PC Ini',
  file: 'File firebase-service-account.json',
  env: 'Environment Variable',
  none: 'Belum Terpasang',
};

export const QcAndroidSyncModal: React.FC<QcAndroidSyncModalProps> = ({
  isOpen,
  selectedDate,
  companyName,
  siteName,
  syncStatus,
  isSyncing,
  onClose,
  onStatusUpdated,
  onManualSyncNow,
  onExportJson,
  onImportJsonFiles,
  onNotify,
}) => {
  const [cloudEnabled, setCloudEnabled] = useState<boolean>(syncStatus.cloudEnabled);
  const [projectId, setProjectId] = useState<string>(syncStatus.projectId);
  const [databaseId, setDatabaseId] = useState<string>(syncStatus.databaseId);
  const [branchName, setBranchName] = useState<string>(syncStatus.branchName);
  const [lanEnabled, setLanEnabled] = useState<boolean>(syncStatus.lanEnabled);
  const [lanPort, setLanPort] = useState<string>(String(syncStatus.lanPort || 3005));
  const [serviceAccountJson, setServiceAccountJson] = useState<string>('');
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const keyFileInputRef = useRef<HTMLInputElement | null>(null);
  const importJsonInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setCloudEnabled(syncStatus.cloudEnabled);
    setProjectId(syncStatus.projectId || 'farika-batching-plant-3adc0');
    setDatabaseId(syncStatus.databaseId || '(default)');
    setBranchName(syncStatus.branchName || 'BAUNG - OKI');
    setLanEnabled(syncStatus.lanEnabled);
    setLanPort(String(syncStatus.lanPort || 3005));
    setServiceAccountJson('');
  }, [isOpen, syncStatus]);

  if (!isOpen) return null;

  const handleUploadServiceAccountFile = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      const text = await files[0].text();
      setServiceAccountJson(text);
      onNotify('success', `File ${files[0].name} dimuat. Klik "Simpan Konfigurasi" untuk mengaktifkan.`);
    } catch {
      onNotify('error', 'Gagal membaca file JSON Service Account.');
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const parsedPort = parseInt(lanPort.trim(), 10);
      const normalizedBranch = normalizeBranchDisplayName(branchName) || 'BAUNG - OKI';
      setBranchName(normalizedBranch);
      const res = await saveQcSyncConfig({
        cloudEnabled,
        projectId: projectId.trim(),
        databaseId: databaseId.trim(),
        branchName: normalizedBranch,
        ...(companyName?.trim() ? { companyName: companyName.trim() } : {}),
        ...(siteName?.trim() ? { siteName: siteName.trim() } : {}),
        lanEnabled,
        lanPort: Number.isInteger(parsedPort) ? parsedPort : 3005,
        ...(serviceAccountJson.trim() ? { serviceAccountJson: serviceAccountJson.trim() } : {}),
      });
      onStatusUpdated(res.status);
      if (!res.ok) {
        onNotify('error', res.error || 'Gagal menyimpan konfigurasi Cloud & LAN.');
        return;
      }
      setServiceAccountJson('');
      onNotify('success', 'Konfigurasi Hybrid Cloud Firestore & Server LAN Android QC berhasil disimpan.');
      onManualSyncNow();
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearKey = async () => {
    const res = await clearQcSyncCredentials();
    onStatusUpdated(res.status);
    if (res.ok) {
      onNotify('warning', 'Kunci Service Account Firebase dihapus dari penyimpanan lokal Ticketing.');
    }
  };

  const handleCopyLanUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      onNotify('success', `Alamat LAN ${url} disalin — tempel ke Pengaturan LAN di APK Android FRP QC Lapangan.`);
    } catch {
      onNotify('warning', `Salin manual alamat LAN: ${url}`);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 md:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[92vh] bg-[#0b1222] border border-sky-500/50 rounded-2xl shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* HEADER */}
        <div className="px-4 py-3 bg-[#0f1a30] border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-500/20 border border-sky-400/50 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5 text-sky-300" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-black uppercase tracking-wider text-white truncate">
                Koneksi Hybrid Cloud &amp; Wi-Fi LAN — Android FRP QC Lapangan
              </h3>
              <p className="text-[11px] text-slate-400 truncate">
                Firestore ({syncStatus.projectId}) + Server Wi-Fi LAN (Port {syncStatus.lanPort})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* BODY */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 text-xs text-slate-200">
          {!syncStatus.supported && (
            <div className="rounded-xl bg-amber-950/50 border border-amber-500/50 p-3 flex items-start gap-2.5 text-amber-100">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-black uppercase text-[11px] text-amber-200">
                  Mode Preview Browser (Non-Electron)
                </div>
                <p className="text-[11px] text-amber-100/90">
                  Sinkronisasi otomatis Cloud Firestore &amp; Server HTTP Wi-Fi LAN berjalan aktif saat aplikasi dijalankan di{' '}
                  <strong>Desktop Electron FRP Admin Ticketing (.exe)</strong>. Di browser preview Anda tetap bisa menguji dengan tombol Export/Import JSON di bawah.
                </p>
              </div>
            </div>
          )}

          {/* LIVE STATUS CARDS: CLOUD FIRESTORE + WI-FI LAN */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* CLOUD STATUS */}
            <div
              className={`rounded-xl p-3.5 border space-y-2 ${
                syncStatus.cloudConfigured && syncStatus.cloudEnabled
                  ? 'bg-emerald-950/20 border-emerald-500/45'
                  : 'bg-slate-950/80 border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-black uppercase tracking-wider text-[11px] text-white flex items-center gap-1.5">
                  {syncStatus.cloudConfigured && syncStatus.cloudEnabled ? (
                    <Cloud className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <CloudOff className="w-4 h-4 text-slate-500" />
                  )}
                  <span>Cloud Firebase Firestore</span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[9.5px] font-black uppercase border ${
                    syncStatus.cloudConfigured && syncStatus.cloudEnabled
                      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                      : 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                  }`}
                >
                  {syncStatus.cloudConfigured
                    ? syncStatus.cloudEnabled
                      ? 'TERHUBUNG'
                      : 'NONAKTIF'
                    : 'BUTUH KUNCI JSON'}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 space-y-0.5 font-mono">
                <div>
                  Project: <strong className="text-slate-200">{syncStatus.projectId}</strong> ({syncStatus.databaseId})
                </div>
                <div>
                  Sumber: <span className="text-slate-300">{SOURCE_LABELS[syncStatus.source]}</span>
                </div>
                {syncStatus.clientEmail && (
                  <div className="truncate">
                    SA: <span className="text-teal-300">{syncStatus.clientEmail}</span>
                  </div>
                )}
                <div className="pt-1 flex items-center justify-between text-[10.5px]">
                  <span>
                    Push Lokasi: <strong className="text-cyan-300">{syncStatus.lastCloudPushCount}</strong> ({formatIsoClock(syncStatus.lastCloudPushAt)})
                  </span>
                  <span>
                    Pull QC: <strong className="text-teal-300">{syncStatus.lastCloudPullCount}</strong> ({formatIsoClock(syncStatus.lastCloudPullAt)})
                  </span>
                </div>
                <div className="text-[10.5px] text-emerald-300/90 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span>
                    Filter Cabang: <strong className="text-white">{syncStatus.branchName}</strong>
                  </span>
                  {syncStatus.lastCloudPullOtherBranchCount > 0 && (
                    <span className="text-slate-400">
                      ({syncStatus.lastCloudPullOtherBranchCount} laporan cabang lain otomatis disaring)
                    </span>
                  )}
                </div>
                {syncStatus.lastBranchRegisteredOk === true && (
                  <div className="text-[10.5px] text-cyan-300/95">
                    Master Cabang Firestore (<code>qc_branches</code>):{' '}
                    <strong className="text-white">Terdaftar</strong> (
                    {formatIsoClock(syncStatus.lastBranchRegisteredAt)})
                  </div>
                )}
                {syncStatus.lastCloudError && (
                  <div className="text-[10.5px] text-rose-300 pt-1">
                    Error: {syncStatus.lastCloudError}
                  </div>
                )}
              </div>
            </div>

            {/* WI-FI LAN STATUS */}
            <div
              className={`rounded-xl p-3.5 border space-y-2 ${
                syncStatus.lanRunning
                  ? 'bg-sky-950/25 border-sky-500/45'
                  : 'bg-slate-950/80 border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-black uppercase tracking-wider text-[11px] text-white flex items-center gap-1.5">
                  {syncStatus.lanRunning ? (
                    <Wifi className="w-4 h-4 text-sky-400" />
                  ) : (
                    <WifiOff className="w-4 h-4 text-slate-500" />
                  )}
                  <span>Server Wi-Fi LAN Lokal</span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[9.5px] font-black uppercase border ${
                    syncStatus.lanRunning
                      ? 'bg-sky-500/20 text-sky-200 border-sky-400/50'
                      : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}
                >
                  {syncStatus.lanRunning ? `AKTIF :${syncStatus.lanPort}` : 'TIDAK AKTIF'}
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="text-[10.5px] text-slate-400">
                  Masukkan URL di bawah ke <strong>Pengaturan → Server LAN</strong> di APK Android (saat 1 Wi-Fi):
                </div>
                <div className="space-y-1">
                  {syncStatus.localUrls.map((url) => (
                    <div
                      key={url}
                      className="flex items-center justify-between gap-2 bg-slate-900 border border-slate-700 rounded px-2.5 py-1"
                    >
                      <code className="text-[11px] font-mono font-bold text-sky-200">{url}</code>
                      <button
                        type="button"
                        onClick={() => void handleCopyLanUrl(url)}
                        className="px-2 py-0.5 rounded bg-slate-800 hover:bg-sky-800 text-[10px] font-bold text-sky-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        Salin
                      </button>
                    </div>
                  ))}
                </div>
                <div className="text-[10.5px] font-mono text-slate-400">
                  Laporan diterima via LAN: <strong className="text-sky-200">{syncStatus.lanReportsCount}</strong>
                  {syncStatus.lastLanReportAt ? ` (terakhir ${formatIsoClock(syncStatus.lastLanReportAt)})` : ''}
                </div>
                {syncStatus.lanError && (
                  <div className="text-[10.5px] text-rose-300">{syncStatus.lanError}</div>
                )}
              </div>
            </div>
          </div>

          {/* FORM PENGATURAN */}
          <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-3">
            <div className="text-[11px] font-black uppercase tracking-wider text-teal-200">
              Pengaturan Cabang, Cloud Firestore &amp; Port Wi-Fi LAN
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="block text-[10.5px] font-bold uppercase text-slate-300">
                  Nama Cabang / Site (Wajib Sama dengan APK)
                </label>
                <input
                  type="text"
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value.toUpperCase())}
                  placeholder="Contoh: PALEMBANG atau PEKANBARU"
                  className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-teal-400 rounded-md px-2.5 text-xs font-bold uppercase text-white outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[10.5px] font-bold uppercase text-slate-300">
                  Firebase Project ID
                </label>
                <input
                  type="text"
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  placeholder="farika-batching-plant-3adc0"
                  className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-teal-400 rounded-md px-2.5 text-xs font-mono text-white outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[10.5px] font-bold uppercase text-slate-300">
                  Firestore Database ID
                </label>
                <input
                  type="text"
                  value={databaseId}
                  onChange={(e) => setDatabaseId(e.target.value)}
                  placeholder="(default)"
                  className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-teal-400 rounded-md px-2.5 text-xs font-mono text-white outline-none"
                />
              </div>
            </div>

            {/* PILIHAN CABANG BAKU MULTI-CABANG & PREVIEW ISOLASI CLOUD */}
            <div className="rounded-lg bg-slate-900/80 border border-slate-800 p-2.5 space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 mr-1">
                  Pilih Cabang Baku:
                </span>
                {STANDARD_FRP_BRANCH_PRESETS.map((preset) => {
                  const selected = isSameBranchName(branchName, preset);
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setBranchName(preset)}
                      className={`px-2 py-0.5 rounded text-[10.5px] font-bold border cursor-pointer transition-colors ${
                        selected
                          ? 'bg-teal-600 text-white border-teal-400'
                          : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-teal-500/60 hover:text-white'
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
              <div className="text-[10.5px] text-slate-400 font-mono flex flex-wrap items-center justify-between gap-2">
                <span>
                  Prefix ID Cloud:{' '}
                  <strong className="text-cyan-300">
                    {buildBranchSlug(branchName || 'BAUNG - OKI')}__{selectedDate}__&lt;locationKey&gt;
                  </strong>
                </span>
                <span className="text-emerald-300">
                  Anti-Tabrakan &amp; Filter Khusus Cabang {normalizeBranchDisplayName(branchName) || 'BAUNG - OKI'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center pt-1">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={cloudEnabled}
                  onChange={(e) => setCloudEnabled(e.target.checked)}
                  className="w-4 h-4 accent-teal-500"
                />
                <span className="font-bold text-slate-200">Aktifkan Cloud Firestore</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={lanEnabled}
                  onChange={(e) => setLanEnabled(e.target.checked)}
                  className="w-4 h-4 accent-sky-500"
                />
                <span className="font-bold text-slate-200">Aktifkan Server Wi-Fi LAN</span>
              </label>

              <div className="flex items-center gap-2">
                <label className="text-[10.5px] font-bold uppercase text-slate-400 shrink-0">
                  Port LAN:
                </label>
                <input
                  type="number"
                  min={1024}
                  max={65535}
                  value={lanPort}
                  onChange={(e) => setLanPort(e.target.value)}
                  className="w-24 h-8 bg-slate-900 border border-slate-700 focus:border-sky-400 rounded-md px-2 text-xs font-mono font-bold text-white outline-none"
                />
              </div>
            </div>

            {/* SERVICE ACCOUNT JSON UPLOAD / PASTE */}
            <div className="pt-2 border-t border-slate-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[10.5px] font-black uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
                  <FileKey2 className="w-3.5 h-3.5 text-teal-400" />
                  <span>Kunci Firebase Service Account (firebase-service-account.json)</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    ref={keyFileInputRef}
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={(e) => {
                      void handleUploadServiceAccountFile(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => keyFileInputRef.current?.click()}
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] font-bold text-teal-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Upload className="w-3 h-3" />
                    <span>Pilih File .json</span>
                  </button>
                  {syncStatus.cloudConfigured && syncStatus.source === 'userData' && (
                    <button
                      type="button"
                      onClick={() => void handleClearKey()}
                      className="px-2.5 py-1 rounded bg-rose-950/70 hover:bg-rose-900 border border-rose-500/40 text-[11px] font-bold text-rose-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Hapus Kunci</span>
                    </button>
                  )}
                </div>
              </div>
              <textarea
                rows={3}
                value={serviceAccountJson}
                onChange={(e) => setServiceAccountJson(e.target.value)}
                placeholder={
                  syncStatus.cloudConfigured
                    ? 'Kunci Service Account sudah terpasang aman. Kosongkan jika tidak ingin mengganti, atau tempel JSON baru di sini...'
                    : 'Tempel seluruh isi file firebase-service-account.json milik project farika-batching-plant-3adc0 (sama dengan yang dipakai di HMI), atau letakkan file firebase-service-account.json di folder instalasi aplikasi...'
                }
                className="w-full bg-slate-900 border border-slate-700 focus:border-teal-400 rounded-md p-2 text-[11px] font-mono text-teal-100 placeholder:text-slate-500 outline-none resize-y"
              />
              <p className="text-[10.5px] text-slate-400">
                Jika PC ini sudah menjalankan HMI dengan Cloud Sync aktif, Ticketing otomatis mendeteksi kunci yang sama. Untuk PC terpisah, cukup pilih file{' '}
                <code className="text-slate-200">firebase-service-account.json</code> sekali saja (disimpan terenkripsi di PC lokal).
              </p>
            </div>
          </div>

          {/* BACKUP EXPORT / IMPORT JSON MANUAL */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {onImportJsonFiles && (
              <input
                ref={importJsonInputRef}
                type="file"
                accept="application/json"
                className="hidden"
                onChange={(e) => {
                  onImportJsonFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            )}
            <div className="flex items-center gap-2 flex-wrap">
              {onExportJson && (
                <button
                  type="button"
                  onClick={onExportJson}
                  className="px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-slate-200 text-[11px] font-bold inline-flex items-center gap-1.5 border border-slate-700 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-cyan-300" />
                  <span>Export Backup JSON ({selectedDate})</span>
                </button>
              )}
              {onImportJsonFiles && (
                <button
                  type="button"
                  onClick={() => importJsonInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 text-slate-200 text-[11px] font-bold inline-flex items-center gap-1.5 border border-slate-700 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-sky-300" />
                  <span>Import Manual JSON</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isSyncing || !syncStatus.supported}
                onClick={onManualSyncNow}
                className="px-3 py-2 rounded-md bg-cyan-900/80 hover:bg-cyan-800 disabled:opacity-50 text-cyan-100 text-xs font-bold inline-flex items-center gap-1.5 border border-cyan-500/50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>Sinkron Sekarang</span>
              </button>
              <button
                type="button"
                disabled={isSaving || !syncStatus.supported}
                onClick={() => void handleSave()}
                className="px-4 py-2 rounded-md bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white text-xs font-black uppercase inline-flex items-center gap-1.5 border border-teal-400/60 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSaving ? 'Menyimpan...' : 'Simpan Konfigurasi'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
