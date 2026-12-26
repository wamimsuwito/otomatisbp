import React, { useEffect, useRef, useState } from "react";
import {
  Cloud,
  CheckCircle2,
  AlertTriangle,
  Upload,
  KeyRound,
  RefreshCw,
  Trash2,
  ShieldCheck,
  Radio,
  Save
} from "lucide-react";
import {
  BatchLogSummaryInput,
  CloudSyncStatus,
  DEFAULT_FIREBASE_DATABASE_ID,
  DEFAULT_FIREBASE_PROJECT_ID,
  LIVE_MIRRORING_CONFIG_EVENT,
  LiveMirroringConfig,
  buildPlantCloudSnapshot,
  clearCloudSyncCredentials,
  getCloudSyncStatus,
  loadLiveMirroringConfig,
  pushPlantCloudSnapshot,
  saveCloudSyncConfig,
  saveLiveMirroringConfig
} from "../../lib/cloudMonitoring";
import {
  HmiRemoteAgentConfig,
  REMOTE_AGENT_CONFIG_EVENT,
  loadHmiRemoteAgentConfig,
  saveHmiRemoteAgentConfig
} from "../../lib/remoteCommandProtocol";

interface CloudSyncPanelProps {
  logs: BatchLogSummaryInput[];
  branchName: string;
  bpCodeFull: string;
  bpFullName: string;
  isRunning?: boolean;
}

export const CloudSyncPanel: React.FC<CloudSyncPanelProps> = ({
  logs,
  branchName,
  bpCodeFull,
  bpFullName,
  isRunning = false
}) => {
  const [status, setStatus] = useState<CloudSyncStatus | null>(null);
  const [projectIdInput, setProjectIdInput] = useState(DEFAULT_FIREBASE_PROJECT_ID);
  const [databaseIdInput, setDatabaseIdInput] = useState(DEFAULT_FIREBASE_DATABASE_ID);
  const [enabledToggle, setEnabledToggle] = useState(true);
  const [liveMirrorConfig, setLiveMirrorConfig] = useState<LiveMirroringConfig>(() => loadLiveMirroringConfig());
  const [remoteAgentConfig, setRemoteAgentConfig] = useState<HmiRemoteAgentConfig>(() => loadHmiRemoteAgentConfig());
  const [serviceAccountPaste, setServiceAccountPaste] = useState("");
  const [showKeyEditor, setShowKeyEditor] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [activityLogs, setActivityLogs] = useState<string[]>([
    `[${new Date().toLocaleTimeString("id-ID")}] Engine Cloud Monitoring siap. Menunggu status konfigurasi...`
  ]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const appendLog = (msg: string) => {
    setActivityLogs((prev) => [`[${new Date().toLocaleTimeString("id-ID")}] ${msg}`, ...prev].slice(0, 30));
  };

  const previewSnapshot = buildPlantCloudSnapshot({
    branchName,
    bpCodeFull,
    bpFullName,
    logs,
    isRunning,
    isPaused: false
  });

  const refreshStatus = async () => {
    const s = await getCloudSyncStatus();
    setStatus(s);
    if (s.projectId) setProjectIdInput(s.projectId);
    if (s.databaseId) setDatabaseIdInput(s.databaseId);
    setEnabledToggle(Boolean(s.enabled));
    if (!s.configured) {
      setShowKeyEditor(true);
    }
  };

  useEffect(() => {
    refreshStatus();
    const syncMirror = () => setLiveMirrorConfig(loadLiveMirroringConfig());
    const syncRemote = () => setRemoteAgentConfig(loadHmiRemoteAgentConfig());
    window.addEventListener(LIVE_MIRRORING_CONFIG_EVENT, syncMirror);
    window.addEventListener(REMOTE_AGENT_CONFIG_EVENT, syncRemote);
    const api = (window as any).electronAPI;
    let unsub: any = null;
    if (api && typeof api.onCloudSyncStatusUpdated === "function") {
      unsub = api.onCloudSyncStatusUpdated((next: CloudSyncStatus) => {
        setStatus(next);
      });
    }
    return () => {
      window.removeEventListener(LIVE_MIRRORING_CONFIG_EVENT, syncMirror);
      window.removeEventListener(REMOTE_AGENT_CONFIG_EVENT, syncRemote);
      if (typeof unsub === "function") unsub();
    };
  }, []);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      setServiceAccountPaste(content);
      setFeedback({ type: "success", text: `File "${file.name}" terbaca. Klik "SIMPAN & AKTIFKAN CLOUD SYNC" untuk menyimpan.` });
      appendLog(`File JSON "${file.name}" dimuat ke formulir impor.`);
    };
    reader.onerror = () => {
      setFeedback({ type: "error", text: "Gagal membaca file .json yang dipilih." });
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleSaveAndActivate = async () => {
    setIsSaving(true);
    setFeedback(null);
    try {
      const res = await saveCloudSyncConfig({
        projectId: projectIdInput.trim(),
        databaseId: databaseIdInput.trim(),
        enabled: enabledToggle,
        serviceAccountJson: serviceAccountPaste.trim() || undefined
      });
      if (!res.ok) {
        const err = res.error || "Gagal menyimpan konfigurasi Cloud Sync.";
        setFeedback({ type: "error", text: err });
        appendLog(`ERROR SIMPAN: ${err}`);
        return;
      }

      if (res.status) setStatus(res.status);
      const hadNewKey = Boolean(serviceAccountPaste.trim());
      setServiceAccountPaste("");
      if (res.status?.configured) {
        setShowKeyEditor(false);
      }
      appendLog(
        hadNewKey
          ? `Kunci Service Account disimpan aman (${res.status?.clientEmail || "OK"}).`
          : `Pengaturan Cloud Sync diperbarui (Project: ${projectIdInput.trim()}).`
      );

      // Langsung lakukan uji kirim snapshot pertama bila kunci sudah terpasang & aktif
      if (res.status?.configured && res.status?.enabled) {
        appendLog(`Mengirim snapshot perdana ke Firestore (${previewSnapshot.docId})...`);
        const pushRes = await pushPlantCloudSnapshot(previewSnapshot);
        if (pushRes.ok) {
          if (pushRes.status) setStatus(pushRes.status);
          const okMsg = `Tersimpan & sinkron! Data "${previewSnapshot.branchName} / ${previewSnapshot.bpLabel}" (${previewSnapshot.todayVolumeM3} m³) berhasil masuk ke Firestore.`;
          setFeedback({ type: "success", text: okMsg });
          appendLog(`SUKSES KIRIM -> plant_live_status/${pushRes.docId} & plant_daily_history/${pushRes.historyDocId}`);
        } else {
          const warnMsg = `Konfigurasi tersimpan, namun kirim perdana gagal: ${pushRes.error || "Periksa internet / izin Firestore."}`;
          setFeedback({ type: "error", text: warnMsg });
          appendLog(`GAGAL KIRIM PERDANA: ${pushRes.error || "Unknown error"}`);
        }
      } else {
        setFeedback({ type: "success", text: "Konfigurasi Cloud Sync berhasil disimpan." });
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handlePushNow = async () => {
    setIsTesting(true);
    setFeedback(null);
    try {
      const freshSnapshot = buildPlantCloudSnapshot({
        branchName,
        bpCodeFull,
        bpFullName,
        logs,
        isRunning,
        isPaused: false
      });
      appendLog(`Mengirim data ke plant_live_status/${freshSnapshot.docId}...`);
      const res = await pushPlantCloudSnapshot(freshSnapshot);
      if (res.status) setStatus(res.status);
      if (res.ok) {
        const msg = `Sinkronisasi BERHASIL! ${freshSnapshot.branchName} • ${freshSnapshot.bpLabel} = ${freshSnapshot.todayVolumeM3} m³ (${freshSnapshot.status}) terkirim ke Android Monitoring.`;
        setFeedback({ type: "success", text: msg });
        appendLog(`SUKSES -> ${res.docId} (${freshSnapshot.todayVolumeM3} m³, ${freshSnapshot.todayBatchCount} batch, ${freshSnapshot.productionDate})`);
      } else {
        const err = res.error || "Gagal mengirim data ke Firestore.";
        setFeedback({ type: "error", text: err });
        appendLog(`GAGAL KIRIM: ${err}`);
      }
    } finally {
      setIsTesting(false);
    }
  };

  const handleClearKey = async () => {
    const res = await clearCloudSyncCredentials();
    if (res.ok) {
      if (res.status) setStatus(res.status);
      setShowKeyEditor(true);
      setFeedback({ type: "success", text: "Kunci Service Account dihapus dari komputer ini." });
      appendLog("Kunci Service Account dihapus oleh Admin.");
    } else {
      setFeedback({ type: "error", text: res.error || "Gagal menghapus kunci." });
    }
  };

  const isElectronSupported = status ? status.supported : false;
  const isConfigured = Boolean(status?.configured);

  return (
    <div className="bg-[#05080e]/90 border border-slate-800 rounded p-5 space-y-4 flex flex-col justify-between shadow-lg">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2 flex-wrap">
          <span className="text-[10px] font-sans font-black text-cyan-400 tracking-wider uppercase flex items-center gap-1.5">
            <Cloud size={14} className="text-[#00ffd0]" />
            2. FIREBASE CLOUD MONITORING (ANDROID 10 CABANG)
          </span>
          <span
            className={`text-[9px] font-mono font-black px-2 py-0.5 rounded border uppercase flex items-center gap-1 ${
              isConfigured && enabledToggle
                ? "bg-emerald-950/70 text-emerald-300 border-emerald-500/40"
                : "bg-amber-950/60 text-amber-300 border-amber-500/40"
            }`}
          >
            <Radio size={10} className={isConfigured && enabledToggle ? "animate-pulse text-emerald-400" : ""} />
            {isConfigured ? (enabledToggle ? "CLOUD SYNC AKTIF" : "SYNC NONAKTIF") : "BELUM ADA KUNCI JSON"}
          </span>
        </div>

        {/* Preview Mapping dari Menu Admin -> Penamaan BP ke Layar Android */}
        <div className="p-3 bg-slate-950/90 border border-cyan-900/40 rounded space-y-1.5 font-mono text-[10px]">
          <div className="text-[8.5px] font-sans font-black text-cyan-300 uppercase tracking-wider">
            Pratinjau Identitas di Aplikasi Android (Otomatis dari Menu "Penamaan BP")
          </div>
          <div className="grid grid-cols-2 gap-2 pt-1">
            <div>
              <span className="text-[8px] text-slate-500 uppercase block">Kartu Cabang Android</span>
              <span className="text-emerald-300 font-black">BP {previewSnapshot.branchName}</span>
            </div>
            <div>
              <span className="text-[8px] text-slate-500 uppercase block">Label Unit (4 Char Terakhir)</span>
              <span className="text-amber-300 font-black">
                {previewSnapshot.bpLabel}{" "}
                <span className="text-slate-500 font-normal">({previewSnapshot.bpCodeFull})</span>
              </span>
            </div>
            <div>
              <span className="text-[8px] text-slate-500 uppercase block">Produksi Hari Ini (WIB)</span>
              <span className="text-[#00ffd0] font-black">
                {previewSnapshot.todayVolumeM3.toFixed(2)} m³ ({previewSnapshot.todayBatchCount} batch)
              </span>
            </div>
            <div>
              <span className="text-[8px] text-slate-500 uppercase block">Tanggal Aktif &amp; Doc ID</span>
              <span className="text-slate-300 font-bold truncate block" title={previewSnapshot.docId}>
                {previewSnapshot.productionDate} • {previewSnapshot.docId}
              </span>
            </div>
          </div>
        </div>

        {/* Target Firebase Project ID & Database ID */}
        <div className="grid grid-cols-1 gap-2.5">
          <div className="flex flex-col gap-1">
            <label className="text-[8.5px] font-sans font-bold text-slate-400 uppercase">
              Firebase Project ID
            </label>
            <input
              type="text"
              value={projectIdInput}
              onChange={(e) => setProjectIdInput(e.target.value)}
              className="bg-[#0b1220] border border-slate-800 focus:border-cyan-500 text-slate-200 px-2.5 py-1.5 rounded text-[10.5px] font-mono outline-none"
              placeholder={DEFAULT_FIREBASE_PROJECT_ID}
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[8.5px] font-sans font-bold text-slate-400 uppercase">
              Firestore Database ID
            </label>
            <input
              type="text"
              value={databaseIdInput}
              onChange={(e) => setDatabaseIdInput(e.target.value)}
              className="bg-[#0b1220] border border-slate-800 focus:border-cyan-500 text-slate-200 px-2.5 py-1.5 rounded text-[10.5px] font-mono outline-none"
              placeholder={DEFAULT_FIREBASE_DATABASE_ID}
            />
          </div>
        </div>

        {/* Toggle Auto-Sync */}
        <label className="flex items-center justify-between p-2.5 bg-slate-950 border border-slate-800 rounded cursor-pointer">
          <div>
            <span className="text-[10px] font-sans font-bold text-slate-200 uppercase block">
              Aktifkan Auto-Sync Real-Time &amp; Heartbeat (45 Detik)
            </span>
            <span className="text-[8.5px] font-mono text-slate-400 block">
              Kirim otomatis setiap batch selesai, status ACTIVE/IDLE berubah, dan reset otomatis jam 00:00 WIB.
            </span>
          </div>
          <input
            type="checkbox"
            checked={enabledToggle}
            onChange={(e) => setEnabledToggle(e.target.checked)}
            className="w-4 h-4 accent-[#00ffd0] cursor-pointer"
          />
        </label>

        {/* Saklar ON/OFF Live Mirroring Layar Produksi (Default OFF) */}
        <div
          className={`p-2.5 rounded border space-y-2 transition-colors ${
            liveMirrorConfig.enabled
              ? "bg-emerald-950/30 border-emerald-500/45"
              : "bg-slate-950 border-slate-800"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-sans font-bold text-slate-200 uppercase">
                  Saklar Live Mirroring Layar Produksi (Kantor Pusat)
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[8px] font-mono font-black uppercase ${
                    liveMirrorConfig.enabled
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/40"
                      : "bg-slate-800 text-slate-400 border border-slate-700"
                  }`}
                >
                  {liveMirrorConfig.enabled ? `ON (${liveMirrorConfig.intervalSec} DTK)` : "OFF (0 BEBAN EKSTRA)"}
                </span>
              </div>
              <span className="text-[8.5px] font-mono text-slate-400 block mt-0.5">
                Jika ON, kirim data layar timbangan &amp; mesin live (Read-Only) saat produksi berjalan. Matikan jika tidak sedang dipantau.
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                const next = saveLiveMirroringConfig({
                  ...liveMirrorConfig,
                  enabled: !liveMirrorConfig.enabled,
                });
                setLiveMirrorConfig(next);
                appendLog(
                  next.enabled
                    ? `Saklar Live Mirroring dinyalakan (ON • tiap ${next.intervalSec} detik saat produksi).`
                    : "Saklar Live Mirroring dimatikan (OFF • 0 beban ekstra)."
                );
              }}
              className={`px-3 py-1 rounded text-[9.5px] font-mono font-black uppercase border cursor-pointer shrink-0 transition-all ${
                liveMirrorConfig.enabled
                  ? "bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-300"
                  : "bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-600"
              }`}
            >
              {liveMirrorConfig.enabled ? "ON" : "OFF"}
            </button>
          </div>

          {liveMirrorConfig.enabled && (
            <div className="flex items-center justify-between pt-1.5 border-t border-emerald-500/20 text-[9px] font-mono">
              <span className="text-emerald-200/80 uppercase">Interval Kirim Saat Produksi:</span>
              <div className="flex items-center gap-1">
                {([3, 5, 10] as const).map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => {
                      const next = saveLiveMirroringConfig({
                        ...liveMirrorConfig,
                        intervalSec: sec,
                      });
                      setLiveMirrorConfig(next);
                      appendLog(`Interval Live Mirroring diubah ke ${sec} detik.`);
                    }}
                    className={`px-2 py-0.5 rounded border cursor-pointer font-bold ${
                      liveMirrorConfig.intervalSec === sec
                        ? "bg-emerald-500/25 border-emerald-400/50 text-emerald-200"
                        : "bg-slate-950 border-slate-700 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {sec} dtk
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Status & Import Kunci Service Account */}
        <div className="p-3 bg-slate-950/90 border border-slate-800 rounded space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[9px] font-sans font-black text-amber-400 uppercase flex items-center gap-1.5">
              <KeyRound size={12} />
              Kunci Akses Firebase Service Account (.json)
            </span>
            {isConfigured && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowKeyEditor((v) => !v)}
                  className="text-[9px] font-mono font-bold text-cyan-300 hover:text-cyan-200 border border-cyan-800 px-2 py-0.5 rounded cursor-pointer"
                >
                  {showKeyEditor ? "TUTUP FORM" : "GANTI KUNCI"}
                </button>
                <button
                  type="button"
                  onClick={handleClearKey}
                  className="text-[9px] font-mono font-bold text-red-400 hover:text-red-300 border border-red-900/70 px-2 py-0.5 rounded flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 size={10} />
                  HAPUS
                </button>
              </div>
            )}
          </div>

          {isConfigured && !showKeyEditor ? (
            <div className="flex items-center gap-2 text-[10px] font-mono text-emerald-300 bg-emerald-950/40 border border-emerald-500/30 p-2.5 rounded">
              <ShieldCheck size={16} className="text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <div className="font-black uppercase">Kunci Tersimpan Aman (Terenkripsi Lokal)</div>
                <div className="text-[9px] text-emerald-200/80 truncate">{status?.clientEmail}</div>
                <div className="text-[8.5px] text-slate-400">
                  Sumber: {status?.source === "userData" ? "Penyimpanan Aman Electron" : status?.source === "file" ? "File firebase-service-account.json" : "Environment Variable"}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-[9.5px] font-sans font-bold uppercase px-3 py-1.5 rounded cursor-pointer"
                >
                  <Upload size={12} className="text-cyan-400" />
                  Pilih File Service Account (.json)
                </button>
                <span className="text-[8.5px] font-mono text-slate-400">
                  atau tempel isi JSON di kotak bawah ini:
                </span>
              </div>
              <textarea
                value={serviceAccountPaste}
                onChange={(e) => setServiceAccountPaste(e.target.value)}
                rows={4}
                placeholder='Tempel seluruh isi JSON Service Account di sini: { "type": "service_account", "project_id": "farika-batching-plant-3adc0", ... }'
                className="w-full bg-[#030712] border border-slate-700 focus:border-cyan-500 text-emerald-300 p-2 rounded text-[9.5px] font-mono outline-none resize-y"
              />
              <p className="text-[8px] font-mono text-slate-500 leading-relaxed">
                Kunci disimpan secara terenkripsi di komputer lokal ini saja (tidak pernah ditanam di kode sumber). Untuk instalasi cepat di 10 cabang, Anda juga bisa meletakkan file <span className="text-slate-300">firebase-service-account.json</span> di folder aplikasi.
              </p>
            </div>
          )}
        </div>

        {/* SAKLAR KEAMANAN LOCAL / REMOTE — FRP COMMAND CENTER KANTOR PUSAT */}
        <div
          className={`rounded border p-3 space-y-2.5 transition-all ${
            remoteAgentConfig.remoteControlEnabled
              ? "bg-emerald-950/35 border-emerald-500/50"
              : "bg-amber-950/20 border-amber-500/35"
          }`}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <Radio
                size={15}
                className={remoteAgentConfig.remoteControlEnabled ? "text-emerald-400 animate-pulse" : "text-amber-400"}
              />
              <div>
                <div className="text-[10px] font-sans font-black uppercase text-slate-100">
                  KENDALI JARAK JAUH — FRP COMMAND CENTER (SAKLAR LOCAL / REMOTE)
                </div>
                <div className="text-[8.5px] font-mono text-slate-400">
                  {remoteAgentConfig.remoteControlEnabled
                    ? "MODE REMOTE AKTIF — Operator Kantor Pusat dapat mengendalikan unit BP ini sesuai izin di bawah."
                    : "MODE LOCAL ONLY (AMAN) — Kantor pusat hanya dapat memantau, tidak bisa menjalankan mesin."}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                const next = saveHmiRemoteAgentConfig({
                  ...remoteAgentConfig,
                  remoteControlEnabled: !remoteAgentConfig.remoteControlEnabled,
                });
                setRemoteAgentConfig(next);
                appendLog(
                  next.remoteControlEnabled
                    ? "Saklar REMOTE Command Center DINYALAKAN (siap menerima perintah pusat)."
                    : "Saklar REMOTE dimatikan — Plant kembali ke mode LOCAL ONLY."
                );
              }}
              className={`px-3 py-1.5 rounded text-[9.5px] font-mono font-black uppercase border cursor-pointer ${
                remoteAgentConfig.remoteControlEnabled
                  ? "bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-300"
                  : "bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-400/50"
              }`}
            >
              {remoteAgentConfig.remoteControlEnabled ? "REMOTE: ON" : "LOCAL ONLY (OFF)"}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 text-[9px] font-mono text-slate-300">
            {(
              [
                { key: "allowStartStop", label: "Izinkan Start / Pause / Stop Mixing" },
                { key: "allowMixerDoor", label: "Izinkan Buka / Tutup Pintu Mixer" },
                { key: "allowMoisture", label: "Izinkan Koreksi Air / Moisture (%)" },
                { key: "allowSiloSwitch", label: "Izinkan Pindah Silo Semen Aktif" },
                { key: "allowManualOutput", label: "Izinkan Kontrol Output Manual" },
              ] as const
            ).map((perm) => (
              <label key={perm.key} className="flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={Boolean(remoteAgentConfig.allowedActions[perm.key])}
                  onChange={(e) => {
                    const next = saveHmiRemoteAgentConfig({
                      ...remoteAgentConfig,
                      allowedActions: {
                        ...remoteAgentConfig.allowedActions,
                        [perm.key]: e.target.checked,
                      },
                    });
                    setRemoteAgentConfig(next);
                  }}
                  className="accent-emerald-400"
                />
                <span>{perm.label}</span>
              </label>
            ))}

            <label className="flex items-center gap-1.5 cursor-pointer select-none text-amber-300">
              <input
                type="checkbox"
                checked={remoteAgentConfig.requireTruckConfirmForDoor}
                onChange={(e) => {
                  const next = saveHmiRemoteAgentConfig({
                    ...remoteAgentConfig,
                    requireTruckConfirmForDoor: e.target.checked,
                  });
                  setRemoteAgentConfig(next);
                }}
                className="accent-amber-400"
              />
              <span>Wajib Konfirmasi Truk Sebelum Buka Pintu</span>
            </label>
          </div>
        </div>

        {/* Status Terakhir */}
        {status?.lastSyncAt && (
          <div className="text-[9px] font-mono text-slate-300 bg-slate-950 border border-slate-800 rounded px-3 py-2 flex items-center justify-between flex-wrap gap-2">
            <span>
              Sinkronisasi terakhir:{" "}
              <strong className="text-[#00ffd0]">
                {new Date(status.lastSyncAt).toLocaleString("id-ID")}
              </strong>
            </span>
            <span className={status.lastSyncOk ? "text-emerald-400 font-bold" : "text-red-400 font-bold"}>
              {status.lastSyncOk ? `✓ OK (${status.lastDocId})` : "✕ GAGAL"}
            </span>
          </div>
        )}

        {status?.lastError && (
          <div className="flex items-start gap-2 text-[9.5px] font-mono text-red-300 bg-red-950/40 border border-red-500/40 p-2.5 rounded">
            <AlertTriangle size={14} className="text-red-400 shrink-0 mt-0.5" />
            <span className="break-words">{status.lastError}</span>
          </div>
        )}

        {feedback && (
          <div
            className={`flex items-start gap-2 text-[9.5px] font-mono font-bold p-2.5 rounded border ${
              feedback.type === "success"
                ? "text-emerald-300 bg-emerald-950/60 border-emerald-500/40"
                : "text-red-300 bg-red-950/60 border-red-500/40"
            }`}
          >
            {feedback.type === "success" ? (
              <CheckCircle2 size={14} className="text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle size={14} className="text-red-400 shrink-0 mt-0.5" />
            )}
            <span className="break-words">{feedback.text}</span>
          </div>
        )}

        {/* Log Console Real */}
        <div className="p-2.5 bg-[#030712] border border-slate-900 rounded font-mono text-[8.5px] text-[#00ffcc] space-y-1 h-[84px] overflow-y-auto scrollbar-thin">
          {activityLogs.map((line, idx) => (
            <div key={idx} className="truncate" title={line}>
              {line}
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
        <button
          type="button"
          onClick={handleSaveAndActivate}
          disabled={isSaving || !isElectronSupported}
          className="w-full bg-emerald-950/60 hover:bg-emerald-900/70 disabled:opacity-50 border border-emerald-500/50 text-emerald-300 font-sans font-black text-[10px] tracking-wider uppercase py-2.5 px-3 rounded transition-all cursor-pointer flex items-center justify-center gap-1.5"
        >
          <Save size={13} />
          <span>{isSaving ? "MENYIMPAN..." : "SIMPAN & AKTIFKAN CLOUD SYNC"}</span>
        </button>

        <button
          type="button"
          onClick={handlePushNow}
          disabled={isTesting || !isConfigured || !isElectronSupported}
          className="w-full bg-blue-950/50 hover:bg-blue-900/70 disabled:opacity-50 border border-blue-500/50 text-cyan-300 font-sans font-black text-[10px] tracking-wider uppercase py-2.5 px-3 rounded transition-all cursor-pointer flex items-center justify-center gap-1.5"
        >
          <RefreshCw size={13} className={isTesting ? "animate-spin" : ""} />
          <span>{isTesting ? "MENGIRIM..." : "TES & KIRIM DATA SEKARANG"}</span>
        </button>
      </div>
    </div>
  );
};
