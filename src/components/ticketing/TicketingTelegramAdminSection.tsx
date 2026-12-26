import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Globe,
  Link2,
  ListChecks,
  MessageSquare,
  Plus,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Trash2,
  UserPlus,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  DEFAULT_TICKETING_TELEGRAM_CONFIG,
  DEFAULT_TICKETING_TELEGRAM_STATUS,
  TicketingTelegramConfig,
  TicketingTelegramDiscoveredSender,
  TicketingTelegramLogEntry,
  TicketingTelegramStatus,
  clearTicketingTelegramLogs,
  getTicketingTelegramState,
  normalizeTelegramBotAddress,
  saveTicketingTelegramConfig,
  sendTicketingTelegramMessage,
  subscribeTicketingTelegramStatus,
  testTicketingTelegramConnection,
} from '../../lib/ticketingTelegramService';

interface TicketingTelegramAdminSectionProps {
  onFeedback: (fb: { type: 'success' | 'error'; text: string }) => void;
}

const formatLogTime = (iso: string): string => {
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

export const TicketingTelegramAdminSection: React.FC<TicketingTelegramAdminSectionProps> = ({
  onFeedback,
}) => {
  const [config, setConfig] = useState<TicketingTelegramConfig>({
    ...DEFAULT_TICKETING_TELEGRAM_CONFIG,
    whitelist: [],
  });
  const [status, setStatus] = useState<TicketingTelegramStatus>(DEFAULT_TICKETING_TELEGRAM_STATUS);
  const [discoveredSenders, setDiscoveredSenders] = useState<TicketingTelegramDiscoveredSender[]>(
    []
  );
  const [activityLogs, setActivityLogs] = useState<TicketingTelegramLogEntry[]>([]);
  const [isElectronMode, setIsElectronMode] = useState(true);

  const [showToken, setShowToken] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [copiedAddress, setCopiedAddress] = useState(false);

  const [newChatId, setNewChatId] = useState('');
  const [newSenderName, setNewSenderName] = useState('');
  const [sendingTestChatId, setSendingTestChatId] = useState<string | null>(null);

  const loadState = async () => {
    const res = await getTicketingTelegramState();
    setIsElectronMode(res.isElectron);
    setConfig(res.config);
    setStatus(res.status);
    setDiscoveredSenders(res.discoveredSenders);
    setActivityLogs(res.activityLogs);
  };

  useEffect(() => {
    void loadState();
    const unsub = subscribeTicketingTelegramStatus((bundle) => {
      if (bundle?.status) setStatus(bundle.status);
      if (Array.isArray(bundle?.discoveredSenders)) setDiscoveredSenders(bundle.discoveredSenders);
      if (Array.isArray(bundle?.activityLogs)) setActivityLogs(bundle.activityLogs);
    });
    return () => {
      unsub();
    };
  }, []);

  const effectiveBotAddress =
    config.botAddress.trim() ||
    status.botAddress ||
    normalizeTelegramBotAddress(config.botUsername || status.botUsername);

  const handleTestConnection = async () => {
    const cleanToken = config.botToken.trim();
    if (!cleanToken) {
      onFeedback({
        type: 'error',
        text: 'Masukkan Bot Token dari @BotFather terlebih dahulu sebelum tes koneksi.',
      });
      return;
    }
    setIsTesting(true);
    try {
      const res = await testTicketingTelegramConnection(cleanToken);
      if (res.ok) {
        const nextUsername = res.botUsername || config.botUsername;
        const nextAddress = res.botAddress || normalizeTelegramBotAddress(nextUsername);
        setConfig((prev) => ({
          ...prev,
          enabled: true,
          botUsername: nextUsername,
          botAddress: nextAddress,
        }));
        onFeedback({
          type: 'success',
          text: `Koneksi Telegram berhasil! Bot terdeteksi: ${res.botFirstName || 'Bot'} (${nextUsername || nextAddress}) dan otomatis disiapkan AKTIF. Klik "Simpan Pengaturan Telegram" untuk mulai menerima pesan.`,
        });
      } else {
        onFeedback({
          type: 'error',
          text: res.error || 'Gagal menghubungkan ke server Telegram. Periksa token & koneksi internet.',
        });
      }
    } finally {
      setIsTesting(false);
    }
  };

  const handleSaveConfig = async (overrideConfig?: TicketingTelegramConfig) => {
    const targetCfg = overrideConfig || config;
    if (targetCfg.enabled && !targetCfg.botToken.trim()) {
      onFeedback({
        type: 'error',
        text: 'Bot Token Telegram wajib diisi jika Bot Telegram diaktifkan.',
      });
      return;
    }
    setIsSaving(true);
    try {
      const res = await saveTicketingTelegramConfig(targetCfg);
      if (res.ok) {
        setConfig(res.config);
        setStatus(res.status);
        setDiscoveredSenders(res.discoveredSenders);
        setActivityLogs(res.activityLogs);
        onFeedback({
          type: 'success',
          text: res.config.enabled
            ? `Pengaturan Bot Telegram (${res.config.botAddress || res.config.botUsername || 'Aktif'}) berhasil disimpan & diaktifkan.`
            : 'Pengaturan Bot Telegram berhasil disimpan (status: Nonaktif / Offline LAN saja).',
        });
      } else {
        onFeedback({
          type: 'error',
          text: res.error || 'Gagal menyimpan pengaturan Bot Telegram.',
        });
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyBotAddress = async () => {
    if (!effectiveBotAddress) return;
    try {
      await navigator.clipboard.writeText(effectiveBotAddress);
      setCopiedAddress(true);
      setTimeout(() => setCopiedAddress(false), 1800);
    } catch {
      onFeedback({ type: 'error', text: 'Gagal menyalin alamat bot ke clipboard.' });
    }
  };

  const handleAddWhitelistManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = newChatId.trim();
    const cleanName = newSenderName.trim() || 'Admin Lapangan';
    if (!cleanId) {
      onFeedback({ type: 'error', text: 'Masukkan Chat ID Telegram terlebih dahulu.' });
      return;
    }
    if (config.whitelist.some((w) => w.chatId === cleanId)) {
      onFeedback({ type: 'error', text: `Chat ID ${cleanId} sudah terdaftar di Whitelist.` });
      return;
    }
    const nextCfg: TicketingTelegramConfig = {
      ...config,
      whitelist: [
        ...config.whitelist,
        {
          chatId: cleanId,
          name: cleanName,
          addedAt: new Date().toISOString(),
        },
      ],
    };
    setNewChatId('');
    setNewSenderName('');
    await handleSaveConfig(nextCfg);
  };

  const handleApproveDiscovered = async (sender: TicketingTelegramDiscoveredSender) => {
    if (config.whitelist.some((w) => w.chatId === sender.chatId)) {
      onFeedback({ type: 'success', text: `${sender.name} (${sender.chatId}) sudah ada di Whitelist.` });
      return;
    }
    const nextCfg: TicketingTelegramConfig = {
      ...config,
      whitelist: [
        ...config.whitelist,
        {
          chatId: sender.chatId,
          name: sender.name || 'Pengirim',
          username: sender.username || '',
          addedAt: new Date().toISOString(),
        },
      ],
    };
    await handleSaveConfig(nextCfg);
  };

  const handleRemoveWhitelist = async (chatId: string) => {
    const nextCfg: TicketingTelegramConfig = {
      ...config,
      whitelist: config.whitelist.filter((w) => w.chatId !== chatId),
    };
    await handleSaveConfig(nextCfg);
  };

  const handleSendTestMessage = async (chatId: string, name: string) => {
    setSendingTestChatId(chatId);
    try {
      const res = await sendTicketingTelegramMessage(
        chatId,
        `✅ Tes Koneksi Bot FRP Admin Ticketing berhasil!\nHalo ${name}, akun Anda terdaftar dan siap mengirim perintah jalur & produksi.`
      );
      if (res.ok) {
        onFeedback({ type: 'success', text: `Pesan tes berhasil dikirim ke ${name} (${chatId}).` });
      } else {
        onFeedback({
          type: 'error',
          text: res.error || `Gagal mengirim pesan tes ke ${name}. Pastikan Bot aktif & internet terhubung.`,
        });
      }
    } finally {
      setSendingTestChatId(null);
    }
  };

  const statusBadge = (() => {
    if (!config.enabled || status.state === 'OFF') {
      return {
        label: 'NONAKTIF (OFFLINE LAN)',
        className: 'bg-slate-800/90 text-slate-300 border-slate-600/70',
        icon: <WifiOff className="w-3.5 h-3.5 text-slate-400" />,
      };
    }
    if (status.state === 'CONNECTED') {
      return {
        label: `TERHUBUNG ${status.botUsername || ''}`.trim(),
        className: 'bg-emerald-950/80 text-emerald-200 border-emerald-400/60',
        icon: <Wifi className="w-3.5 h-3.5 text-emerald-400" />,
      };
    }
    if (status.state === 'CONNECTING') {
      return {
        label: 'MENGHUBUNGKAN...',
        className: 'bg-cyan-950/80 text-cyan-200 border-cyan-400/60',
        icon: <RefreshCw className="w-3.5 h-3.5 text-cyan-400 animate-spin" />,
      };
    }
    return {
      label: 'OFFLINE / MENUNGGU INTERNET',
      className: 'bg-amber-950/80 text-amber-200 border-amber-400/60',
      icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />,
    };
  })();

  const unapprovedSenders = discoveredSenders.filter(
    (s) => !config.whitelist.some((w) => w.chatId === s.chatId)
  );

  return (
    <section
      className="bg-[#0b1222] border border-sky-500/40 rounded-xl overflow-hidden shadow-lg"
      data-testid="admin_telegram_settings_section"
    >
      {/* HEADER */}
      <div className="px-5 py-3.5 bg-slate-900/85 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-sky-500/20 border border-sky-400/50 flex items-center justify-center shrink-0">
            <Send className="w-4 h-4 text-sky-300" />
          </div>
          <div>
            <h2 className="text-xs md:text-sm font-black uppercase tracking-wider text-white">
              Pengaturan &amp; Alamat Bot Telegram (FRP Admin Ticketing)
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Kontrol jarak jauh hybrid Internet + LAN (Buka Jalur, Produksi Multi-BP, Antrian, Batal Antrian &amp; Cek Status)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {status.state === 'CONNECTED' && status.lastPollAt && (
            <span className="text-[10.5px] font-mono text-emerald-300/90 bg-emerald-950/40 border border-emerald-500/30 rounded px-2 py-1">
              Poll: {formatLogTime(new Date(status.lastPollAt).toISOString())}
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10.5px] font-mono font-black border ${statusBadge.className}`}
          >
            {statusBadge.icon}
            <span>{statusBadge.label}</span>
          </span>
        </div>
      </div>

      <div className="p-5 space-y-5">
        {/* INFO OFFLINE-FIRST & STATUS ERROR */}
        {!isElectronMode && (
          <div className="rounded-lg bg-amber-950/40 border border-amber-500/40 px-3.5 py-2.5 text-[11.5px] text-amber-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              Mode pratinjau browser terdeteksi. Pengaturan tetap tersimpan lokal, namun koneksi langsung ke server Telegram berjalan penuh saat dijalankan di aplikasi Desktop <strong>FRP Admin Ticketing (.exe)</strong>.
            </span>
          </div>
        )}

        {config.botToken.trim() && !config.enabled && (
          <div className="rounded-lg bg-amber-950/50 border border-amber-500/50 px-3.5 py-2.5 text-[11.5px] text-amber-100 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-amber-200">Bot Telegram Masih Nonaktif!</div>
              <div className="text-amber-100/90 mt-0.5">
                Token sudah terisi, namun status Bot masih <strong>Nonaktif</strong> sehingga pesan dari Telegram tidak akan dibalas. Klik tombol <strong>AKTIFKAN BOT</strong> di bawah lalu klik <strong>Simpan Pengaturan Telegram</strong>.
              </div>
            </div>
          </div>
        )}

        {status.lastError && config.enabled && (
          <div className="rounded-lg bg-amber-950/50 border border-amber-500/50 px-3.5 py-2.5 text-[11.5px] text-amber-100 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-amber-200">Status Koneksi Internet / Telegram:</div>
              <div className="text-amber-100/90 mt-0.5">{status.lastError}</div>
            </div>
          </div>
        )}

        {/* GRID UTAMA: KIRI (ALAMAT & TOKEN + PENGATURAN) | KANAN (WHITELIST) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* KIRI: ALAMAT BOT, TOKEN & OPSI */}
          <div className="lg:col-span-6 space-y-4">
            <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-sky-400" />
                  <span className="text-xs font-black uppercase tracking-wider text-white">
                    Alamat &amp; Koneksi Bot Telegram
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setConfig((prev) => ({ ...prev, enabled: !prev.enabled }))}
                  className={`px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider border cursor-pointer transition-colors ${
                    config.enabled
                      ? 'bg-emerald-600/25 border-emerald-400/70 text-emerald-200 hover:bg-emerald-600/35'
                      : 'bg-amber-600/20 border-amber-400/70 text-amber-200 hover:bg-amber-600/35'
                  }`}
                >
                  {config.enabled ? '● BOT AKTIF' : '○ NONAKTIF (KLIK AKTIFKAN)'}
                </button>
              </div>

              {/* Bot Token */}
              <div className="space-y-1.5">
                <label
                  htmlFor="ticketing-tg-token"
                  className="block text-[11px] font-black uppercase tracking-wider text-slate-300"
                >
                  Token Bot Telegram (dari @BotFather) <span className="text-rose-400">*</span>
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      id="ticketing-tg-token"
                      type={showToken ? 'text' : 'password'}
                      value={config.botToken}
                      onChange={(e) => setConfig((prev) => ({ ...prev, botToken: e.target.value }))}
                      placeholder="Contoh: 123456789:ABCDefGhIJKlmNOPqrsTUVwxyZ"
                      className="w-full h-10 bg-slate-900 border border-slate-700 focus:border-sky-400 rounded-lg pl-3 pr-10 text-xs font-mono text-white placeholder:text-slate-600 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowToken((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white cursor-pointer"
                      title={showToken ? 'Sembunyikan token' : 'Lihat token'}
                    >
                      {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={isTesting}
                    onClick={() => void handleTestConnection()}
                    className="h-10 px-3.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-sky-500/50 text-sky-200 text-xs font-black uppercase inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}`} />
                    <span>Tes</span>
                  </button>
                </div>
                <p className="text-[10.5px] text-slate-400">
                  Gunakan <strong>Token Bot khusus Ticketing</strong> (berbeda dari token Bot HMI agar tidak bentrok). Token disimpan terenkripsi di komputer ini.
                </p>
              </div>

              {/* Alamat Bot Telegram (Username & Link t.me) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="ticketing-tg-username"
                    className="block text-[11px] font-black uppercase tracking-wider text-slate-300"
                  >
                    Username Bot Telegram
                  </label>
                  <input
                    id="ticketing-tg-username"
                    type="text"
                    value={config.botUsername}
                    onChange={(e) => {
                      const val = e.target.value;
                      setConfig((prev) => ({
                        ...prev,
                        botUsername: val,
                        botAddress: normalizeTelegramBotAddress(val) || prev.botAddress,
                      }));
                    }}
                    placeholder="@frp_ticketing_bot"
                    className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-sky-400 rounded-lg px-3 text-xs font-mono text-sky-200 placeholder:text-slate-600 outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="ticketing-tg-address"
                    className="block text-[11px] font-black uppercase tracking-wider text-slate-300"
                  >
                    Alamat / Link Bot Telegram
                  </label>
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <Link2 className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="ticketing-tg-address"
                        type="text"
                        value={config.botAddress}
                        onChange={(e) =>
                          setConfig((prev) => ({ ...prev, botAddress: e.target.value }))
                        }
                        placeholder="https://t.me/frp_ticketing_bot"
                        className="w-full h-9 bg-slate-900 border border-slate-700 focus:border-sky-400 rounded-lg pl-8 pr-2.5 text-xs font-mono text-emerald-200 placeholder:text-slate-600 outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={!effectiveBotAddress}
                      onClick={() => void handleCopyBotAddress()}
                      className="h-9 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-40"
                      title="Salin alamat Bot Telegram"
                    >
                      {copiedAddress ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedAddress ? 'Tersalin' : 'Salin'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Opsi Perilaku Multi-BP & Notifikasi Otomatis */}
              <div className="space-y-2.5 pt-1">
                <label className="flex items-start gap-2.5 p-2.5 rounded-lg bg-slate-900/75 border border-slate-800 cursor-pointer hover:border-slate-700">
                  <input
                    type="checkbox"
                    checked={config.autoNotify}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, autoNotify: e.target.checked }))
                    }
                    className="w-4 h-4 mt-0.5 accent-emerald-500 cursor-pointer shrink-0"
                  />
                  <div className="text-xs leading-snug">
                    <div className="font-bold text-slate-100 flex items-center gap-1.5">
                      <Bell className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Kirim Notifikasi Otomatis ke Whitelist</span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Otomatis memberi kabar via Telegram saat operator HMI konfirmasi <strong>PROSES</strong>, produksi <strong>SELESAI</strong> (masuk BHP), atau <strong>STOP / DIBATALKAN</strong>.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 p-2.5 rounded-lg bg-slate-900/75 border border-slate-800 cursor-pointer hover:border-slate-700">
                  <input
                    type="checkbox"
                    checked={config.requireExplicitBpWhenMultiBp}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        requireExplicitBpWhenMultiBp: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 mt-0.5 accent-amber-500 cursor-pointer shrink-0"
                  />
                  <div className="text-xs leading-snug">
                    <div className="font-bold text-slate-100">
                      Wajib Sebut Tujuan BP Saat Lebih dari 1 BP Aktif
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Jika <strong>nonaktif</strong> (default): perintah tanpa tulis BP otomatis mengikuti kolom <em>Batch Tujuan</em> pada baris Buka Jalur. Jika <strong>aktif</strong>: pengguna wajib menulis <code>bp 1</code> / <code>bp 2</code> / <code>bp 3</code>.
                    </p>
                  </div>
                </label>
              </div>

              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleSaveConfig()}
                className="w-full h-10 rounded-lg bg-sky-600 hover:bg-sky-500 active:bg-sky-700 border border-sky-400/60 text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer transition-all shadow-md shadow-sky-950/60 disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                <span>{isSaving ? 'Menyimpan...' : 'Simpan Pengaturan Telegram'}</span>
              </button>
            </div>
          </div>

          {/* KANAN: WHITELIST PENGIRIM & DETEKSI /MYID */}
          <div className="lg:col-span-6 space-y-4">
            <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-4 space-y-3.5 h-full flex flex-col">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span className="text-xs font-black uppercase tracking-wider text-white">
                    Whitelist Akun Telegram Diizinkan ({config.whitelist.length})
                  </span>
                </div>
                <span className="text-[10.5px] font-mono text-slate-400">
                  Kirim /myid ke bot untuk deteksi cepat
                </span>
              </div>

              {/* Pengirim Terdeteksi (1-Klik Izinkan) */}
              {unapprovedSenders.length > 0 && (
                <div className="rounded-lg bg-amber-950/35 border border-amber-500/40 p-2.5 space-y-2">
                  <div className="text-[10.5px] font-black uppercase tracking-wider text-amber-300">
                    Akun Baru Terdeteksi (Menunggu Persetujuan Admin):
                  </div>
                  <div className="space-y-1.5 max-h-28 overflow-y-auto pr-1">
                    {unapprovedSenders.map((s) => (
                      <div
                        key={s.chatId}
                        className="flex items-center justify-between gap-2 bg-slate-950/90 border border-slate-800 rounded px-2.5 py-1.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-white truncate">
                            {s.name} {s.username ? <span className="text-sky-300">(@{s.username})</span> : null}
                          </div>
                          <div className="text-[10.5px] font-mono text-slate-400 truncate">
                            ID: {s.chatId} • &quot;{s.lastText}&quot;
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleApproveDiscovered(s)}
                          className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-black uppercase inline-flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <UserPlus className="w-3 h-3" />
                          <span>Izinkan</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Form Tambah Manual Chat ID */}
              <form onSubmit={(e) => void handleAddWhitelistManual(e)} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  value={newChatId}
                  onChange={(e) => setNewChatId(e.target.value.replace(/\s+/g, ''))}
                  placeholder="Chat ID (mis: 123456789)"
                  className="sm:col-span-5 h-9 bg-slate-900 border border-slate-700 focus:border-emerald-400 rounded-lg px-2.5 text-xs font-mono text-white placeholder:text-slate-600 outline-none"
                />
                <input
                  type="text"
                  value={newSenderName}
                  onChange={(e) => setNewSenderName(e.target.value)}
                  placeholder="Nama / Jabatan (mis: Pak Budi)"
                  className="sm:col-span-5 h-9 bg-slate-900 border border-slate-700 focus:border-emerald-400 rounded-lg px-2.5 text-xs text-white placeholder:text-slate-600 outline-none"
                />
                <button
                  type="submit"
                  className="sm:col-span-2 h-9 rounded-lg bg-emerald-600 hover:bg-emerald-500 border border-emerald-400/50 text-white text-xs font-black uppercase inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </form>

              {/* Tabel Whitelist Aktif */}
              <div className="flex-1 min-h-[140px] max-h-[210px] overflow-y-auto rounded-lg border border-slate-800 bg-slate-900/40">
                {config.whitelist.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-400">
                    Belum ada Chat ID di Whitelist. Hanya akun yang terdaftar di sini yang boleh memberi perintah ke Ticketing.
                  </div>
                ) : (
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-900/90 border-b border-slate-800 text-[10px] font-black uppercase text-slate-400">
                        <th className="px-2.5 py-2 text-left">Nama</th>
                        <th className="px-2.5 py-2 text-left">Chat ID</th>
                        <th className="px-2.5 py-2 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {config.whitelist.map((entry) => (
                        <tr key={entry.chatId} className="hover:bg-slate-900/60">
                          <td className="px-2.5 py-2 font-bold text-white">
                            {entry.name}
                            {entry.username ? (
                              <span className="ml-1 text-[10.5px] font-mono text-sky-300">
                                @{entry.username}
                              </span>
                            ) : null}
                          </td>
                          <td className="px-2.5 py-2 font-mono text-emerald-300">{entry.chatId}</td>
                          <td className="px-2.5 py-2 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={sendingTestChatId === entry.chatId}
                                onClick={() => void handleSendTestMessage(entry.chatId, entry.name)}
                                className="px-2 py-1 rounded bg-sky-950/70 hover:bg-sky-800/80 border border-sky-500/40 text-sky-200 text-[10px] font-bold uppercase cursor-pointer disabled:opacity-50"
                                title="Kirim pesan tes ke akun ini"
                              >
                                {sendingTestChatId === entry.chatId ? '...' : 'Tes'}
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleRemoveWhitelist(entry.chatId)}
                                className="p-1 rounded bg-rose-950/70 hover:bg-rose-800/80 border border-rose-500/40 text-rose-200 cursor-pointer"
                                title="Hapus dari Whitelist"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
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

        {/* BAWAH: PANDUAN PERINTAH & LOG AKTIVITAS */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Panduan Format Perintah */}
          <div className="lg:col-span-5 rounded-xl bg-slate-950/70 border border-slate-800 p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-cyan-300">
              <ListChecks className="w-4 h-4" />
              <span>Format Perintah Telegram (Mendukung BP 1 / BP 2 / BP 3)</span>
            </div>
            <ul className="space-y-1.5 text-[11.5px] text-slate-300 font-mono">
              <li className="bg-slate-900/80 border border-slate-800 rounded px-2.5 py-1.5">
                <span className="text-fuchsia-300">Kirim Foto / PDF Jadwal ke Bot</span>
                <span className="text-slate-500 font-sans block text-[10.5px]">
                  Otomatis dibaca &amp; langsung masuk ke tabel Jadwal Hari Ini
                </span>
              </li>
              <li className="bg-slate-900/80 border border-slate-800 rounded px-2.5 py-1.5">
                <span className="text-sky-300">jadwal no 1 masuk ke buka jalur</span>
                <span className="text-slate-500 font-sans block text-[10.5px]">
                  Pindahkan Jadwal Hari Ini No. 1 ke Buka Jalur (bisa tambah <code>bp 2</code>)
                </span>
              </li>
              <li className="bg-slate-900/80 border border-slate-800 rounded px-2.5 py-1.5">
                <span className="text-emerald-300">jadwal no 1 buka jalur</span>{' '}
                <span className="text-slate-400">[bp 2]</span>
                <span className="text-slate-500 font-sans block text-[10.5px]">
                  Aktifkan baris Buka Jalur &amp; sinkronkan ke HMI
                </span>
              </li>
              <li className="bg-slate-900/80 border border-slate-800 rounded px-2.5 py-1.5">
                <span className="text-amber-300">jadwal no 1 produksi 3 m3</span>{' '}
                <span className="text-slate-400">[bp 1] [topup 1]</span>
                <span className="text-slate-500 font-sans block text-[10.5px]">
                  Kirim perintah loading (otomatis masuk Antrian : 1 jika BP sedang PROSES)
                </span>
              </li>
              <li className="bg-slate-900/80 border border-slate-800 rounded px-2.5 py-1.5">
                <span className="text-rose-300">batal antrian</span>{' '}
                <span className="text-slate-400">[no 2 / bp 1]</span>
                <span className="text-slate-500 font-sans block text-[10.5px]">
                  Batalkan perintah yang masih tahap antrian sebelum PROSES
                </span>
              </li>
              <li className="bg-slate-900/80 border border-slate-800 rounded px-2.5 py-1.5">
                <span className="text-cyan-200">cek jadwal</span> |{' '}
                <span className="text-cyan-200">cek buka jalur</span> |{' '}
                <span className="text-cyan-200">cek status</span> |{' '}
                <span className="text-cyan-200">cek bhp</span>
              </li>
            </ul>
          </div>

          {/* Log Aktivitas Telegram */}
          <div className="lg:col-span-7 rounded-xl bg-slate-950/70 border border-slate-800 p-4 flex flex-col space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-slate-200">
                <MessageSquare className="w-4 h-4 text-sky-400" />
                <span>Log Aktivitas Bot Telegram ({activityLogs.length})</span>
              </div>
              {activityLogs.length > 0 && (
                <button
                  type="button"
                  onClick={() => void clearTicketingTelegramLogs()}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-[10.5px] font-bold uppercase cursor-pointer"
                >
                  Bersihkan Log
                </button>
              )}
            </div>

            <div className="flex-1 min-h-[155px] max-h-[210px] overflow-y-auto rounded-lg border border-slate-800 bg-slate-900/40 divide-y divide-slate-800/70">
              {activityLogs.length === 0 ? (
                <div className="p-5 text-center text-xs text-slate-500">
                  Belum ada aktivitas Telegram tercatat.
                </div>
              ) : (
                activityLogs.slice(0, 40).map((log) => (
                  <div key={log.id} className="px-3 py-2 text-[11px] flex items-start gap-2">
                    <span className="font-mono text-[10px] text-slate-500 shrink-0 mt-0.5">
                      {formatLogTime(log.timestamp)}
                    </span>
                    <span
                      className={`px-1.5 py-0.2 rounded text-[9.5px] font-mono font-black uppercase shrink-0 ${
                        log.direction === 'IN'
                          ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                          : log.direction === 'OUT'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-slate-700/60 text-slate-300 border border-slate-600/50'
                      }`}
                    >
                      {log.direction}
                    </span>
                    <div className="min-w-0 flex-1">
                      <span className="font-bold text-slate-200">{log.senderName}</span>
                      {log.chatId && log.chatId !== '-' ? (
                        <span className="ml-1 font-mono text-[10px] text-slate-500">
                          ({log.chatId})
                        </span>
                      ) : null}
                      <div
                        className={`whitespace-pre-wrap break-words mt-0.5 ${
                          log.status === 'ERROR' || log.status === 'REJECTED'
                            ? 'text-rose-300'
                            : 'text-slate-300'
                        }`}
                      >
                        {log.text}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
