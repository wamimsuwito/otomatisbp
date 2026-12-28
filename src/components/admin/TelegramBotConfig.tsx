import React, { useEffect, useState } from "react";
import {
  Send,
  ShieldCheck,
  Power,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertTriangle,
  UserPlus,
  Trash2,
  RefreshCw,
  Terminal,
  Cpu,
  Sliders,
  Play,
  Radio,
  Sparkles,
} from "lucide-react";
import {
  DEFAULT_TELEGRAM_BOT_CONFIG,
  TelegramActivityLog,
  TelegramBotConfig as TgConfigType,
  TelegramBotStatus,
  TelegramDiscoveredSender,
  clearTelegramLogs,
  dispatchSimulatedTelegramCommand,
  isTelegramElectronAvailable,
  loadTelegramBotConfig,
  saveTelegramBotConfig,
  subscribeLocalTelegramLogs,
  testTelegramBotConnection,
} from "../../lib/telegramBotService";

interface TelegramBotConfigProps {
  operationMode?: "SIMULASI" | "PRODUKSI";
  airPressure?: number;
  onReturnToHmi?: () => void;
}

export const TelegramBotConfig: React.FC<TelegramBotConfigProps> = ({
  operationMode = "PRODUKSI",
  airPressure = 0,
  onReturnToHmi,
}) => {
  const [config, setConfig] = useState<TgConfigType>(DEFAULT_TELEGRAM_BOT_CONFIG);
  const [status, setStatus] = useState<TelegramBotStatus>({
    state: "OFF",
    botUsername: "",
    botFirstName: "",
    lastError: null,
    lastPollAt: null,
  });
  const [discovered, setDiscovered] = useState<TelegramDiscoveredSender[]>([]);
  const [logs, setLogs] = useState<TelegramActivityLog[]>([]);
  const [showToken, setShowToken] = useState(false);

  const [newChatId, setNewChatId] = useState("");
  const [newSenderName, setNewSenderName] = useState("");

  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err" | "info"; text: string } | null>(null);

  const [simCommand, setSimCommand] = useState("loading k225 slump 10 volume 5m3 silo 2");
  const isElectron = isTelegramElectronAvailable();

  useEffect(() => {
    let mounted = true;
    loadTelegramBotConfig().then((data) => {
      if (!mounted) return;
      setConfig(data.config);
      setStatus(data.status);
      setDiscovered(data.discoveredSenders);
      setLogs(data.activityLogs);
    });

    const api = (window as any).electronAPI;
    const unsubStatus =
      api && typeof api.onTelegramStatusUpdate === "function"
        ? api.onTelegramStatusUpdate((payload: any) => {
            if (!mounted || !payload) return;
            if (payload.status) setStatus(payload.status);
            if (Array.isArray(payload.discoveredSenders)) setDiscovered(payload.discoveredSenders);
            if (Array.isArray(payload.activityLogs)) setLogs(payload.activityLogs);
          })
        : () => {};

    const unsubLocalLogs = subscribeLocalTelegramLogs((entry) => {
      if (!mounted) return;
      setLogs((prev) => [entry, ...prev].slice(0, 80));
    });

    return () => {
      mounted = false;
      unsubStatus();
      unsubLocalLogs();
    };
  }, []);

  const persistConfig = async (nextCfg: TgConfigType, successMsg?: string) => {
    setIsSaving(true);
    setFeedback(null);
    try {
      const res = await saveTelegramBotConfig(nextCfg);
      setConfig(res.config);
      setStatus(res.status);
      if (res.ok) {
        setFeedback({
          type: "ok",
          text: successMsg || "Konfigurasi Bot Telegram berhasil disimpan & diterapkan.",
        });
      } else {
        setFeedback({
          type: "err",
          text: res.error || "Gagal menyimpan konfigurasi Bot Telegram.",
        });
      }
    } catch (err: any) {
      setFeedback({ type: "err", text: err?.message || "Terjadi kesalahan saat menyimpan." });
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestConnection = async () => {
    if (!config.botToken.trim()) {
      setFeedback({ type: "err", text: "Masukkan Bot Token dari @BotFather terlebih dahulu." });
      return;
    }
    setIsTesting(true);
    setFeedback(null);
    try {
      const res = await testTelegramBotConnection(config.botToken.trim());
      if (res.ok) {
        const nextCfg = { ...config, botUsername: res.botUsername || config.botUsername };
        setConfig(nextCfg);
        setFeedback({
          type: "ok",
          text: `Koneksi berhasil! Terhubung ke bot ${res.botUsername || res.botFirstName || "Telegram"}. Klik "Simpan & Terapkan" untuk mengaktifkan.`,
        });
      } else {
        setFeedback({ type: "err", text: res.error || "Gagal terhubung ke server Telegram." });
      }
    } finally {
      setIsTesting(false);
    }
  };

  const handleAddWhitelist = async (chatIdInput?: string, nameInput?: string, usernameInput?: string) => {
    const cid = (chatIdInput ?? newChatId).trim();
    const nm = (nameInput ?? newSenderName).trim() || "Operator / Dispatch";
    if (!cid) {
      setFeedback({ type: "err", text: "Chat ID Telegram tidak boleh kosong." });
      return;
    }
    if (config.whitelist.some((w) => w.chatId === cid)) {
      setFeedback({ type: "info", text: `Chat ID ${cid} sudah terdaftar di Whitelist.` });
      return;
    }
    const nextCfg: TgConfigType = {
      ...config,
      whitelist: [
        ...config.whitelist,
        {
          chatId: cid,
          name: nm,
          username: usernameInput || "",
          addedAt: new Date().toISOString(),
        },
      ],
    };
    setNewChatId("");
    setNewSenderName("");
    await persistConfig(nextCfg, `Pengirim "${nm}" (${cid}) berhasil ditambahkan ke Whitelist.`);
  };

  const handleRemoveWhitelist = async (chatId: string) => {
    const nextCfg: TgConfigType = {
      ...config,
      whitelist: config.whitelist.filter((w) => w.chatId !== chatId),
    };
    await persistConfig(nextCfg, `Chat ID ${chatId} dihapus dari Whitelist.`);
  };

  const handleSimulateCommand = () => {
    const trimmed = simCommand.trim();
    if (!trimmed) return;
    dispatchSimulatedTelegramCommand(trimmed, "Admin Uji Coba");
    setFeedback({
      type: "info",
      text: `Perintah uji "${trimmed}" dikirim ke HMI. Kembali ke layar HMI untuk memantau Kompresor, Alarm 2s/2s, dan Konfirmasi Truk!`,
    });
  };

  const handleClearLogs = async () => {
    await clearTelegramLogs();
    setLogs([]);
  };

  const statusBadge = (() => {
    if (!config.enabled) {
      return {
        cls: "bg-slate-800/90 text-slate-300 border-slate-700",
        dot: "bg-slate-500",
        label: "BOT NONAKTIF",
      };
    }
    if (status.state === "CONNECTED") {
      return {
        cls: "bg-emerald-950/70 text-emerald-300 border-emerald-500/40",
        dot: "bg-emerald-400 animate-pulse",
        label: `ONLINE ${status.botUsername || config.botUsername || ""}`.trim(),
      };
    }
    if (status.state === "CONNECTING") {
      return {
        cls: "bg-amber-950/70 text-amber-300 border-amber-500/40",
        dot: "bg-amber-400 animate-pulse",
        label: "MENGHUBUNGKAN...",
      };
    }
    return {
      cls: "bg-rose-950/70 text-rose-300 border-rose-500/40",
      dot: "bg-rose-500 animate-pulse",
      label: "ERROR KONEKSI",
    };
  })();

  const unwhitelistedDiscovered = discovered.filter(
    (d) => !config.whitelist.some((w) => w.chatId === d.chatId)
  );

  return (
    <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-[#070b14] text-slate-200 select-text">
      {/* HEADER */}
      <div className="bg-[#0d1526] border border-cyan-500/25 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4 shadow-lg">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-lg bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center text-cyan-300 shadow-[0_0_16px_rgba(34,211,238,0.18)]">
            <Send size={22} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-black tracking-wider uppercase text-white">
                Bot Telegram Plant (Tanpa ESP32)
              </h2>
              <span
                className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${
                  operationMode === "PRODUKSI"
                    ? "bg-emerald-950/70 text-emerald-300 border-emerald-500/40"
                    : "bg-amber-950/70 text-amber-300 border-amber-500/40"
                }`}
              >
                MODE: {operationMode}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Kendali loading otomatis langsung dari Telegram ke HMI Electron • Kompresor Pre-Start • Interlock Truk Dumping-1 • Laporan Selesai Otomatis.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="text-right hidden sm:block mr-1">
            <div className="text-[10px] font-mono text-slate-400 uppercase">Tekanan Angin Saat Ini</div>
            <div className="text-sm font-mono font-black text-cyan-300">
              {Number(airPressure || 0).toFixed(1)} PSI
            </div>
          </div>
          <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full border text-[11px] font-mono font-bold ${statusBadge.cls}`}>
            <span className={`w-2 h-2 rounded-full ${statusBadge.dot}`} />
            <span>{statusBadge.label}</span>
          </div>
        </div>
      </div>

      {/* FEEDBACK BANNER */}
      {feedback && (
        <div
          className={`rounded-lg border px-4 py-2.5 text-xs flex items-center justify-between gap-3 ${
            feedback.type === "ok"
              ? "bg-emerald-950/50 border-emerald-500/40 text-emerald-200"
              : feedback.type === "err"
              ? "bg-rose-950/60 border-rose-500/40 text-rose-200"
              : "bg-cyan-950/50 border-cyan-500/40 text-cyan-200"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "ok" ? (
              <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle size={16} className="shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          {feedback.type === "info" && onReturnToHmi && (
            <button
              onClick={onReturnToHmi}
              className="px-3 py-1 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-[11px] uppercase shrink-0 cursor-pointer"
            >
              Lihat di Layar HMI →
            </button>
          )}
        </div>
      )}

      {status.lastError && config.enabled && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-4 py-2.5 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle size={16} className="text-rose-400 shrink-0" />
          <span>
            <strong className="uppercase">Status Koneksi Bot:</strong> {status.lastError}
          </span>
        </div>
      )}

      {!isElectron && (
        <div className="rounded-lg border border-amber-500/35 bg-amber-950/30 px-4 py-2.5 text-xs text-amber-200 flex items-center gap-2">
          <Radio size={15} className="text-amber-400 shrink-0" />
          <span>
            Anda sedang membuka mode Preview Web. Koneksi langsung ke API Telegram berjalan penuh saat aplikasi dibuka di <strong>Electron Desktop (.exe)</strong>. Untuk tes langsung di sini, gunakan panel <strong>Uji Cepat Perintah Bot</strong> di bawah.
          </span>
        </div>
      )}

      {/* GRID ATAS: TOKEN & WHITELIST */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* KARTU 1: KONEKSI BOT PER PLANT */}
        <div className="bg-[#0d1526] border border-slate-800 rounded-lg p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Power size={16} className="text-cyan-400" />
              <h3 className="text-xs font-black tracking-wider uppercase text-white">
                1. Koneksi Bot Telegram Per-Plant
              </h3>
            </div>
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <span className="text-[11px] font-bold text-slate-300">
                {config.enabled ? "AKTIF" : "NONAKTIF"}
              </span>
              <button
                type="button"
                onClick={() => setConfig((prev) => ({ ...prev, enabled: !prev.enabled }))}
                className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer ${
                  config.enabled ? "bg-emerald-500" : "bg-slate-700"
                }`}
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    config.enabled ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </label>
          </div>

          <div className="space-y-2">
            <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-300">
              Bot Token (dari @BotFather)
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type={showToken ? "text" : "password"}
                  value={config.botToken}
                  onChange={(e) => setConfig((prev) => ({ ...prev, botToken: e.target.value }))}
                  placeholder="Contoh: 7123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxx"
                  className="w-full bg-[#070b14] border border-slate-700 focus:border-cyan-400 rounded px-3 py-2 pr-9 text-xs font-mono text-white outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowToken((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                  title={showToken ? "Sembunyikan Token" : "Tampilkan Token"}
                >
                  {showToken ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={isTesting}
                className="px-3 py-2 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-cyan-300 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={14} className={isTesting ? "animate-spin" : ""} />
                <span>Tes Bot</span>
              </button>
            </div>
            <p className="text-[10.5px] text-slate-400 leading-relaxed">
              Setiap lokasi plant wajib menggunakan <strong>1 Bot Token berbeda</strong> dari <code className="text-cyan-300">@BotFather</code> agar antar plant tidak bentrok. Token disimpan terenkripsi lokal di PC ini.
            </p>
          </div>

          <div className="bg-[#070b14] border border-slate-800/90 rounded p-3 space-y-1.5 text-[11px]">
            <div className="font-bold text-cyan-300 uppercase text-[10px] tracking-wider">
              Format Perintah Telegram yang Didukung:
            </div>
            <div className="font-mono text-slate-300 space-y-1 text-[10.5px]">
              <div>
                • <span className="text-emerald-300">loading k225 slump 10 volume 5m3 silo 2 d1</span>{" "}
                <span className="text-slate-500">(lengkap + pilih Dump Semen D1/D2)</span>
              </div>
              <div>
                • <span className="text-emerald-300">k225 5 slump 10 proyek Jembatan Musi lokasi Palembang</span>{" "}
                <span className="text-slate-500">(opsional nama proyek/pelanggan &amp; lokasi proyek; jika dikosongkan tiket tetap kosong)</span>
              </div>
              <div>
                • <span className="text-lime-300">masal k225 vol 30m3 slump 12 @6 proyek Tol Baung lokasi KM 12</span>{" "}
                <span className="text-slate-500">(produksi masal otomatis per truk, print tiket &amp; konfirmasi sopir tiap truk)</span>
              </div>
              <div>
                • <span className="text-emerald-200">produksi saat ini</span> / <span className="text-emerald-200">produksi kemarin</span>{" "}
                <span className="text-slate-500">(rekap total kubikasi &amp; mutu semua plant cabang + stok silo)</span>
              </div>
              <div>
                • <span className="text-indigo-300">stok silo 1?</span> / <span className="text-indigo-300">stok semen</span>{" "}
                <span className="text-slate-500">(cek berat stok semen dalam silo tertentu atau semua silo)</span>
              </div>
              <div>
                • <span className="text-teal-300">mc 10</span> / <span className="text-teal-300">mc -5</span> / <span className="text-teal-300">mc 0</span>{" "}
                <span className="text-slate-500">(moisture control khusus air +10% / -5% / normal; pasir & batu tetap)</span>
              </div>
              <div>
                • <span className="text-yellow-300">bel</span>{" "}
                <span className="text-slate-500">(nyalakan klakson selama 2 detik)</span>
              </div>
              <div>
                • <span className="text-purple-300">pause</span> / <span className="text-purple-300">lanjut</span>{" "}
                <span className="text-slate-500">(jeda & lanjutkan produksi yang berjalan)</span>
              </div>
              <div>
                • <span className="text-orange-300">pemanasan</span> / <span className="text-orange-300">warm up</span>{" "}
                <span className="text-slate-500">(alarm 5d → mixer, kompresor, konveyor 3 mnt)</span>
              </div>
              <div>
                • <span className="text-sky-300">cuci mixer</span> / <span className="text-sky-300">cleaning</span>{" "}
                <span className="text-slate-500">(cuci drum otomatis 2x bilas @400L)</span>
              </div>
              <div>
                • <span className="text-amber-300">status</span>{" "}
                <span className="text-slate-500">(cek status plant, tekanan PSI, silo & dump aktif)</span>
              </div>
              <div>
                • <span className="text-rose-300">stop</span> / <span className="text-rose-300">batal</span>{" "}
                <span className="text-slate-500">(hentikan pemanasan, cuci mixer, atau pre-start)</span>
              </div>
              <div>
                • <span className="text-cyan-300">/myid</span>{" "}
                <span className="text-slate-500">(tampilkan Chat ID agar mudah di-whitelist)</span>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={() => persistConfig(config)}
              disabled={isSaving}
              className="px-4 py-2 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center gap-2 shadow-[0_0_15px_rgba(6,182,212,0.3)] cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 size={15} />
              <span>{isSaving ? "Menyimpan..." : "Simpan & Terapkan"}</span>
            </button>
          </div>
        </div>

        {/* KARTU 2: WHITELIST PENGIRIM */}
        <div className="bg-[#0d1526] border border-slate-800 rounded-lg p-4 space-y-4 flex flex-col">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <ShieldCheck size={16} className="text-emerald-400" />
              <h3 className="text-xs font-black tracking-wider uppercase text-white">
                2. Whitelist Pengirim Terdaftar ({config.whitelist.length})
              </h3>
            </div>
            <span className="text-[10px] font-mono text-slate-400">
              Hanya akun terdaftar yang boleh mengirim perintah
            </span>
          </div>

          {/* Form tambah manual */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input
              type="text"
              value={newSenderName}
              onChange={(e) => setNewSenderName(e.target.value)}
              placeholder="Nama (mis: Dispatch / Pak Budi)"
              className="sm:col-span-5 bg-[#070b14] border border-slate-700 focus:border-emerald-400 rounded px-2.5 py-2 text-xs text-white outline-none"
            />
            <input
              type="text"
              value={newChatId}
              onChange={(e) => setNewChatId(e.target.value)}
              placeholder="Chat ID (mis: 123456789)"
              className="sm:col-span-4 bg-[#070b14] border border-slate-700 focus:border-emerald-400 rounded px-2.5 py-2 text-xs font-mono text-white outline-none"
            />
            <button
              type="button"
              onClick={() => handleAddWhitelist()}
              className="sm:col-span-3 px-3 py-2 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <UserPlus size={14} />
              <span>Tambah</span>
            </button>
          </div>

          {/* Daftar Whitelist */}
          <div className="flex-1 min-h-[120px] max-h-[190px] overflow-y-auto space-y-1.5 pr-1">
            {config.whitelist.length === 0 ? (
              <div className="h-full min-h-[100px] border border-dashed border-slate-700 rounded flex flex-col items-center justify-center text-center p-3 text-slate-500 text-xs">
                <p>Belum ada pengirim terdaftar.</p>
                <p className="text-[10.5px] mt-1">
                  Minta pengirim mengetik <code className="text-cyan-400">/myid</code> ke bot agar muncul otomatis di bawah, lalu klik <strong>Izinkan</strong>.
                </p>
              </div>
            ) : (
              config.whitelist.map((entry) => (
                <div
                  key={entry.chatId}
                  className="flex items-center justify-between bg-[#070b14] border border-slate-800 rounded px-3 py-2"
                >
                  <div>
                    <div className="text-xs font-bold text-white flex items-center gap-2">
                      <span>{entry.name}</span>
                      {entry.username && (
                        <span className="text-[10px] font-mono text-cyan-400">@{entry.username}</span>
                      )}
                    </div>
                    <div className="text-[10.5px] font-mono text-slate-400">
                      Chat ID: <span className="text-emerald-300">{entry.chatId}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveWhitelist(entry.chatId)}
                    className="p-1.5 rounded text-rose-400 hover:bg-rose-950/60 hover:text-rose-300 cursor-pointer"
                    title="Hapus dari Whitelist"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Auto-discovered /myid */}
          {unwhitelistedDiscovered.length > 0 && (
            <div className="border-t border-slate-800 pt-3 space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <Sparkles size={12} />
                <span>Pengirim Baru Terdeteksi (Klik Izinkan):</span>
              </div>
              <div className="space-y-1.5 max-h-[110px] overflow-y-auto">
                {unwhitelistedDiscovered.map((d) => (
                  <div
                    key={d.chatId}
                    className="flex items-center justify-between bg-amber-950/25 border border-amber-500/30 rounded px-2.5 py-1.5"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-amber-100 truncate">
                        {d.name} {d.username ? `(@${d.username})` : ""}
                      </div>
                      <div className="text-[10px] font-mono text-amber-300/80">
                        ID: {d.chatId} • "{d.lastText}"
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAddWhitelist(d.chatId, d.name, d.username)}
                      className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-bold shrink-0 ml-2 cursor-pointer"
                    >
                      + Izinkan
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* GRID TENGAH: PARAMETER KESELAMATAN & WIRING + UJI CEPAT */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* PARAMETER KESELAMATAN */}
        <div className="lg:col-span-7 bg-[#0d1526] border border-slate-800 rounded-lg p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Sliders size={16} className="text-amber-400" />
              <h3 className="text-xs font-black tracking-wider uppercase text-white">
                3. Parameter Pre-Start Kompresor & Interlock Truk
              </h3>
            </div>
            <button
              type="button"
              onClick={() => persistConfig(config, "Parameter keselamatan Bot Telegram berhasil disimpan.")}
              disabled={isSaving}
              className="px-3 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] uppercase cursor-pointer disabled:opacity-50"
            >
              Simpan Parameter
            </button>
          </div>

          <div className="bg-[#070b14] border border-slate-800 rounded p-3 flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase text-white flex items-center gap-2">
                <span>Wajib Sensor Tekanan Angin (PSI)</span>
                <span
                  className={`text-[9.5px] font-mono px-1.5 py-0.5 rounded font-black ${
                    config.requirePressureSensor
                      ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/40"
                      : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                  }`}
                >
                  {config.requirePressureSensor ? "AKTIF (CEK PSI)" : "OFF (LANGSUNG MULAI)"}
                </span>
              </div>
              <p className="text-[10px] text-slate-400 mt-0.5">
                {config.requirePressureSensor
                  ? "Kompresor ON + Alarm 2s/2s sampai sensor Pin A1 mencapai target PSI, baru mixing dimulai."
                  : "Tanpa sensor PSI: Kompresor ON + Alarm Peringatan sesuai durasi, lalu mixing otomatis langsung dimulai."}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                persistConfig(
                  { ...config, requirePressureSensor: !config.requirePressureSensor },
                  !config.requirePressureSensor
                    ? "Pengecekan sensor tekanan angin (PSI) diaktifkan."
                    : "Pengecekan sensor tekanan angin dimatikan — mixing langsung mulai setelah alarm peringatan."
                )
              }
              className={`relative w-12 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                config.requirePressureSensor ? "bg-cyan-500" : "bg-slate-700"
              }`}
              title="Aktifkan/Matikan syarat sensor tekanan angin PSI"
            >
              <span
                className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${
                  config.requirePressureSensor ? "translate-x-6" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className={`bg-[#070b14] border border-slate-800 rounded p-2.5 transition-opacity ${config.requirePressureSensor ? "opacity-100" : "opacity-45"}`}>
              <label className="block text-[10px] font-bold uppercase text-slate-400">
                Tekanan Angin Min (PSI)
              </label>
              <input
                type="number"
                min={10}
                max={150}
                disabled={!config.requirePressureSensor}
                value={config.minPressurePsi}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, minPressurePsi: Math.max(10, Number(e.target.value) || 60) }))
                }
                className="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-sm font-mono font-bold text-cyan-300 outline-none focus:border-cyan-400 disabled:cursor-not-allowed"
              />
              <span className="text-[9.5px] text-slate-500">
                {config.requirePressureSensor ? "Default: 60 PSI" : "Diabaikan (Sensor PSI OFF)"}
              </span>
            </div>

            <div className="bg-[#070b14] border border-slate-800 rounded p-2.5">
              <label className="block text-[10px] font-bold uppercase text-slate-400">
                Durasi Alarm Pre-Start (Detik)
              </label>
              <input
                type="number"
                min={0}
                max={60}
                value={config.preWarningSec}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, preWarningSec: Math.max(0, Number(e.target.value) || 0) }))
                }
                className="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-sm font-mono font-bold text-amber-300 outline-none focus:border-amber-400"
              />
              <span className="text-[9.5px] text-slate-500">Pola: 2s ON / 2s OFF</span>
            </div>

            <div className={`bg-[#070b14] border border-slate-800 rounded p-2.5 transition-opacity ${config.requirePressureSensor ? "opacity-100" : "opacity-45"}`}>
              <label className="block text-[10px] font-bold uppercase text-slate-400">
                Timeout Kompresor (Menit)
              </label>
              <input
                type="number"
                min={1}
                max={30}
                disabled={!config.requirePressureSensor}
                value={config.compressorTimeoutMin}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, compressorTimeoutMin: Math.max(1, Number(e.target.value) || 5) }))
                }
                className="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-sm font-mono font-bold text-rose-300 outline-none focus:border-rose-400 disabled:cursor-not-allowed"
              />
              <span className="text-[9.5px] text-slate-500">
                {config.requirePressureSensor ? "Batal otomatis jika gagal" : "Diabaikan (Sensor PSI OFF)"}
              </span>
            </div>

            <div className="bg-[#070b14] border border-slate-800 rounded p-2.5">
              <label className="block text-[10px] font-bold uppercase text-slate-400">
                Tunggu Truk → Klakson (Detik)
              </label>
              <input
                type="number"
                min={5}
                max={180}
                value={config.dumpWaitBeforeHornSec}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, dumpWaitBeforeHornSec: Math.max(5, Number(e.target.value) || 20) }))
                }
                className="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-sm font-mono font-bold text-emerald-300 outline-none focus:border-emerald-400"
              />
              <span className="text-[9.5px] text-slate-500">Default: 20 detik</span>
            </div>

            <div className="bg-[#070b14] border border-slate-800 rounded p-2.5">
              <label className="block text-[10px] font-bold uppercase text-slate-400">
                Ulang Klakson Setiap (Detik)
              </label>
              <input
                type="number"
                min={5}
                max={120}
                value={config.hornRepeatIntervalSec}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, hornRepeatIntervalSec: Math.max(5, Number(e.target.value) || 15) }))
                }
                className="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-sm font-mono font-bold text-emerald-300 outline-none focus:border-emerald-400"
              />
              <span className="text-[9.5px] text-slate-500">Pola: 2s ON, 1s OFF, 2s ON</span>
            </div>

            <div className="bg-[#070b14] border border-slate-800 rounded p-2.5">
              <label className="block text-[10px] font-bold uppercase text-slate-400">
                Alert Telegram Menunggu (Menit)
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={config.dumpAlertTelegramMin}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, dumpAlertTelegramMin: Math.max(1, Number(e.target.value) || 3) }))
                }
                className="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-sm font-mono font-bold text-amber-300 outline-none focus:border-amber-400"
              />
              <span className="text-[9.5px] text-slate-500">Notif jika beton terlalu lama</span>
            </div>
          </div>

          {/* REFERENSI WIRING ARDUINO */}
          <div className="bg-slate-950/80 border border-cyan-500/20 rounded p-3">
            <div className="flex items-center gap-2 text-[10.5px] font-bold uppercase text-cyan-300 mb-2">
              <Cpu size={14} />
              <span>Alokasi Pin Hardware Arduino Mega 2560</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[10.5px] font-mono text-slate-300">
              <div>
                • <span className="text-amber-300">Pin 53</span>: Relay Alarm Pre-Start (2s ON / 2s OFF)
              </div>
              <div>
                • <span className="text-emerald-300">Pin A5</span>: Tombol Fisik Konfirmasi Truk (ke GND)
              </div>
              <div>
                • <span className="text-orange-300">Pin A6</span>: Tombol Fisik Pause / Resume (ke GND, 1x Pause / 1x Resume)
              </div>
              <div>
                • <span className="text-yellow-300">Pin A7</span>: Relay Lampu Indikator Pause (Active-LOW — Normal: Nyala Terus, Pause: Kedip)
              </div>
              <div>
                • <span className="text-cyan-300">Pin 47</span>: Relay Kompresor Angin (Sensor: Pin A1)
              </div>
              <div>
                • <span className="text-rose-300">Pin 52</span>: Klakson Tunggu Truk & Selesai Loading
              </div>
              <div>
                • <span className="text-purple-300">Pin A8 / A9</span>: RFID KR500E (LED Hijau 10 dtk di Pin A10)
              </div>
            </div>
          </div>
        </div>

        {/* UJI CEPAT PERINTAH BOT */}
        <div className="lg:col-span-5 bg-[#0d1526] border border-cyan-500/30 rounded-lg p-4 space-y-3 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
              <Play size={16} className="text-cyan-400" />
              <h3 className="text-xs font-black tracking-wider uppercase text-white">
                4. Simulasi Uji Perintah Cepat ({operationMode})
              </h3>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Gunakan kotak ini untuk menguji penuh alur <strong>Kompresor Pre-Start → Alarm 2s/2s → Mixing → Interlock Truk Dumping-1 (RFID / Tombol A5 / HMI) → Klakson 2s-1s-2s</strong> di mode <strong>SIMULASI</strong> maupun <strong>PRODUKSI</strong>!
            </p>
            <div className="space-y-2">
              <input
                type="text"
                value={simCommand}
                onChange={(e) => setSimCommand(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSimulateCommand();
                }}
                placeholder="loading k225 slump 10 volume 5m3 silo 2"
                className="w-full bg-[#070b14] border border-slate-700 focus:border-cyan-400 rounded px-3 py-2 text-xs font-mono text-white outline-none"
              />
              <div className="flex flex-wrap gap-1.5">
                {[
                  "loading k225 slump 10 volume 5m3 silo 2 d1",
                  "k225 5 slump 10 proyek Jembatan Musi lokasi Palembang",
                  "masal k225 vol 30m3 slump 12 @6 proyek Tol Baung lokasi KM 12",
                  "produksi saat ini",
                  "produksi kemarin",
                  "stok silo 1?",
                  "stok semen",
                  "mc 10",
                  "mc -5",
                  "mc 0",
                  "bel",
                  "pause",
                  "lanjut",
                  "pemanasan",
                  "cuci mixer",
                  "status",
                  "stop",
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setSimCommand(preset)}
                    className="px-2 py-1 rounded bg-slate-800/80 hover:bg-slate-700 border border-slate-700 text-[10px] font-mono text-slate-300 cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              onClick={handleSimulateCommand}
              className="flex-1 py-2.5 px-3 rounded bg-gradient-to-r from-cyan-500 to-blue-500 hover:from-cyan-400 hover:to-blue-400 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer shadow-lg"
            >
              <Send size={14} />
              <span>Kirim Uji Perintah ke HMI</span>
            </button>
            {onReturnToHmi && (
              <button
                type="button"
                onClick={onReturnToHmi}
                className="py-2.5 px-3 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-white cursor-pointer"
              >
                Ke HMI
              </button>
            )}
          </div>
        </div>
      </div>

      {/* LOG AKTIVITAS REAL-TIME */}
      <div className="bg-[#0d1526] border border-slate-800 rounded-lg p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <Terminal size={15} className="text-cyan-400" />
            <h3 className="text-xs font-black tracking-wider uppercase text-white">
              5. Log Aktivitas Bot Telegram ({logs.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={handleClearLogs}
            className="text-[11px] font-bold text-slate-400 hover:text-rose-300 px-2.5 py-1 rounded border border-slate-700 hover:border-rose-500/40 cursor-pointer"
          >
            Bersihkan Log
          </button>
        </div>

        <div className="max-h-[220px] overflow-y-auto space-y-1.5 font-mono text-[11px]">
          {logs.length === 0 ? (
            <div className="text-center py-6 text-slate-500">
              Belum ada aktivitas pesan Bot Telegram.
            </div>
          ) : (
            logs.map((entry) => {
              const timeStr = (() => {
                try {
                  return new Date(entry.timestamp).toLocaleTimeString("id-ID", { hour12: false });
                } catch {
                  return entry.timestamp;
                }
              })();
              const dirBadge =
                entry.direction === "IN"
                  ? "bg-cyan-950 text-cyan-300 border-cyan-500/30"
                  : entry.direction === "OUT"
                  ? "bg-emerald-950 text-emerald-300 border-emerald-500/30"
                  : "bg-slate-800 text-slate-300 border-slate-600";
              const stCls =
                entry.status === "REJECTED" || entry.status === "ERROR"
                  ? "text-rose-300"
                  : entry.status === "OK"
                  ? "text-slate-200"
                  : "text-amber-200";
              return (
                <div
                  key={entry.id}
                  className="bg-[#070b14] border border-slate-800/80 rounded px-3 py-2 flex items-start gap-2.5"
                >
                  <span className="text-slate-500 shrink-0">{timeStr}</span>
                  <span className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold shrink-0 ${dirBadge}`}>
                    {entry.direction}
                  </span>
                  <span className="text-cyan-400 shrink-0 max-w-[140px] truncate">
                    {entry.senderName || entry.chatId}
                  </span>
                  <span className={`flex-1 whitespace-pre-wrap break-words ${stCls}`}>
                    {entry.text}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
