import React, { useState, useEffect, useCallback } from "react";
import {
  ShieldCheck,
  ShieldAlert,
  KeyRound,
  Copy,
  Check,
  Upload,
  Clock,
  Cpu,
  X,
  RefreshCw,
} from "lucide-react";
import {
  LicenseStatusResponse,
  getLicenseStatus,
  activateLicenseToken,
  importLicenseFile,
  formatLicenseExpiryIndo,
  isLicenseEnforcementActive,
} from "../lib/licenseService";

interface LicenseGuardProps {
  children: React.ReactNode;
}

export const LicenseGuard: React.FC<LicenseGuardProps> = ({ children }) => {
  const [enforced] = useState<boolean>(() => isLicenseEnforcementActive());
  const [loading, setLoading] = useState<boolean>(() => isLicenseEnforcementActive());
  const [statusData, setStatusData] = useState<LicenseStatusResponse | null>(null);
  const [tokenInput, setTokenInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackOk, setFeedbackOk] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [showManagerModal, setShowManagerModal] = useState(false);
  const [dismissExpiryBanner, setDismissExpiryBanner] = useState(false);

  const refreshStatus = useCallback(async () => {
    const res = await getLicenseStatus();
    setStatusData(res);
    setLoading(false);
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  // Izinkan buka modal info / perpanjang lisensi dari tombol Admin Dashboard
  useEffect(() => {
    const handleOpenManager = () => {
      refreshStatus();
      setFeedbackError(null);
      setFeedbackOk(null);
      setTokenInput("");
      setShowManagerModal(true);
    };
    window.addEventListener("open_license_manager", handleOpenManager);
    return () => window.removeEventListener("open_license_manager", handleOpenManager);
  }, [refreshStatus]);

  const handleCopyMachineId = () => {
    const mid = statusData?.machineId || "";
    if (!mid) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(mid).catch(() => {});
    }
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tokenInput.replace(/\s+/g, "").trim();
    if (!cleaned) {
      setFeedbackError("Tempel kode lisensi terlebih dahulu.");
      return;
    }
    setSubmitting(true);
    setFeedbackError(null);
    setFeedbackOk(null);
    try {
      const res = await activateLicenseToken(cleaned);
      setStatusData(res);
      if (res.valid) {
        setFeedbackOk("Lisensi resmi berhasil diaktifkan!");
        setTokenInput("");
        setDismissExpiryBanner(false);
        setTimeout(() => {
          setShowManagerModal(false);
        }, 900);
      } else {
        setFeedbackError(res.reason || "Kode lisensi tidak valid.");
      }
    } catch (err: any) {
      setFeedbackError(err?.message || "Gagal memproses aktivasi lisensi.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleImportFile = async () => {
    setSubmitting(true);
    setFeedbackError(null);
    setFeedbackOk(null);
    try {
      const res = await importLicenseFile();
      if (res.canceled) {
        setSubmitting(false);
        return;
      }
      setStatusData(res);
      if (res.valid) {
        setFeedbackOk("File lisensi (.lic) berhasil diverifikasi & diaktifkan!");
        setTokenInput("");
        setDismissExpiryBanner(false);
        setTimeout(() => {
          setShowManagerModal(false);
        }, 900);
      } else {
        setFeedbackError(res.reason || "File lisensi tidak valid untuk komputer ini.");
      }
    } catch (err: any) {
      setFeedbackError(err?.message || "Gagal membaca file lisensi.");
    } finally {
      setSubmitting(false);
    }
  };

  const renderActivationCard = (isOverlayModal: boolean) => {
    const machineId = statusData?.machineId || "MEMBACA HARDWARE...";
    const lic = statusData?.license;
    const isValid = Boolean(statusData?.valid);
    const statusCode = statusData?.status || "MISSING";

    return (
      <div className="w-full max-w-xl bg-[#0b1326] border-2 border-cyan-500/50 rounded-[10px] shadow-[0_24px_60px_rgba(0,0,0,0.85)] overflow-hidden text-left select-none">
        {/* Header */}
        <div className="bg-[#070d1b] border-b border-slate-800 px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`p-2.5 rounded-lg border ${
                isValid
                  ? "bg-emerald-950/60 border-emerald-500/40 text-[#00ffd0]"
                  : "bg-rose-950/60 border-rose-500/40 text-rose-400"
              }`}
            >
              {isValid ? <ShieldCheck size={22} /> : <ShieldAlert size={22} />}
            </div>
            <div>
              <h2 className="text-sm font-sans font-black text-white uppercase tracking-wider">
                {isOverlayModal ? "INFO & PERPANJANG LISENSI HMI" : "AKTIVASI LISENSI LISA BATCH PLANT HMI"}
              </h2>
              <p className="text-[10px] font-mono text-cyan-400 uppercase mt-0.5">
                SISTEM KEAMANAN HARDWARE NODE-LOCKED (OFFLINE ECDSA P-256)
              </p>
            </div>
          </div>
          {isOverlayModal && (
            <button
              type="button"
              onClick={() => setShowManagerModal(false)}
              className="text-slate-400 hover:text-white p-1 cursor-pointer"
            >
              <X size={18} />
            </button>
          )}
        </div>

        <div className="p-5 space-y-4">
          {/* Machine ID Display */}
          <div className="bg-[#050914] border border-cyan-500/35 rounded-[6px] p-3.5">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-[9.5px] font-mono font-black text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <Cpu size={12} className="text-cyan-400" />
                <span>MACHINE ID KOMPUTER INI</span>
              </span>
              <span className="text-[9px] font-mono text-amber-300 uppercase">
                KIRIM ID INI KE PEMILIK APLIKASI
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="text-base sm:text-lg font-mono font-black tracking-widest text-[#00ffd0] select-all">
                {machineId}
              </div>
              <button
                type="button"
                onClick={handleCopyMachineId}
                className="shrink-0 px-3 py-1.5 rounded bg-cyan-950/80 hover:bg-cyan-900 border border-cyan-500/50 text-cyan-200 text-[10px] font-mono font-black uppercase flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {copiedId ? <Check size={12} className="text-[#00ffd0]" /> : <Copy size={12} />}
                <span>{copiedId ? "TERSALIN" : "SALIN ID"}</span>
              </button>
            </div>
          </div>

          {/* Current License Info (if present) */}
          {lic && (
            <div
              className={`rounded-[6px] p-3 border text-[11px] font-mono space-y-1.5 ${
                isValid
                  ? "bg-emerald-950/30 border-emerald-500/35"
                  : "bg-rose-950/30 border-rose-500/35"
              }`}
            >
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">PLANT / KLIEN:</span>
                <span className="text-white font-bold text-right">{lic.clientName}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">NO. SERI:</span>
                <span className="text-cyan-300 font-bold">{lic.serial}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">BERLAKU SAMPAI:</span>
                <span className={`font-black ${isValid ? "text-amber-300" : "text-rose-300"}`}>
                  {formatLicenseExpiryIndo(lic.expiresAt)}
                  {lic.daysRemaining !== null && lic.daysRemaining >= 0
                    ? ` (${lic.daysRemaining} hari lagi)`
                    : ""}
                </span>
              </div>
            </div>
          )}

          {/* Status Reason Banner when invalid */}
          {!isValid && statusData?.reason && (
            <div className="p-3 bg-rose-950/55 border border-rose-500/50 rounded-[6px] text-[11px] font-mono text-rose-200 leading-relaxed flex items-start gap-2.5">
              <ShieldAlert size={16} className="text-rose-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-black text-rose-300 uppercase text-[10px] mb-0.5">
                  STATUS: {statusCode.replace(/_/g, " ")}
                </div>
                <div>{statusData.reason}</div>
              </div>
            </div>
          )}

          {/* Activation Input Form (shown in Electron or inside modal) */}
          {enforced ? (
            <form onSubmit={handleActivate} className="space-y-3">
              <div className="space-y-1.5">
                <label className="block text-[10px] font-sans font-black text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                  <KeyRound size={12} className="text-[#00ffd0]" />
                  <span>{isValid ? "PERPANJANG / GANTI KODE LISENSI BARU" : "MASUKKAN KODE LISENSI (LBP1...)"}</span>
                </label>
                <textarea
                  rows={3}
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="Tempel (Paste) kode lisensi yang dimulai dengan LBP1.eyJ..."
                  className="w-full bg-[#050914] border border-slate-700 focus:border-[#00ffd0] rounded-[6px] p-2.5 text-[11.5px] font-mono text-cyan-200 outline-none resize-none placeholder:text-slate-600 break-all"
                />
              </div>

              {feedbackError && (
                <div className="p-2.5 bg-rose-950/70 border border-rose-500/50 rounded text-[10.5px] font-mono text-rose-200">
                  {feedbackError}
                </div>
              )}
              {feedbackOk && (
                <div className="p-2.5 bg-emerald-950/70 border border-emerald-500/50 rounded text-[10.5px] font-mono text-emerald-200">
                  {feedbackOk}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 h-10 bg-[#00ffd0] hover:bg-[#33ffd9] disabled:opacity-50 text-[#04101c] font-sans font-black text-xs uppercase tracking-wider rounded-[6px] flex items-center justify-center gap-2 cursor-pointer transition-all shadow-[0_0_18px_rgba(0,255,208,0.25)]"
                >
                  <ShieldCheck size={15} />
                  <span>{submitting ? "MEMVERIFIKASI..." : "AKTIFKAN LISENSI"}</span>
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleImportFile}
                  className="h-10 px-4 bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-cyan-400 text-cyan-200 font-sans font-bold text-[11px] uppercase rounded-[6px] flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Upload size={14} />
                  <span>PILIH FILE .LIC</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="p-3 bg-cyan-950/35 border border-cyan-500/35 rounded-[6px] text-[10.5px] font-mono text-cyan-200 leading-relaxed">
              Saat ini berjalan di <strong>Mode Browser Preview</strong>. Pemeriksaan lisensi hardware otomatis aktif penuh ketika dijalankan sebagai aplikasi desktop <strong>Electron 64-bit (.exe)</strong> di komputer Batching Plant.
            </div>
          )}

          {!isOverlayModal && (
            <div className="flex items-center justify-between pt-2 border-t border-slate-800/80 text-[10px] font-mono text-slate-500">
              <span>Lisa Batch Plant HMI (64-bit)</span>
              <button
                type="button"
                onClick={refreshStatus}
                className="text-slate-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer uppercase"
              >
                <RefreshCw size={11} />
                <span>Cek Ulang</span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  // Saat masih cek status awal di Electron
  if (enforced && loading) {
    return (
      <div className="w-screen h-screen bg-[#05080e] flex flex-col items-center justify-center gap-3 text-cyan-300 font-mono text-xs select-none">
        <ShieldCheck size={34} className="animate-pulse text-[#00ffd0]" />
        <span>MEMVERIFIKASI LISENSI KOMPUTER...</span>
      </div>
    );
  }

  // Jika di Electron Desktop dan lisensi BELUM VALID -> Tampilkan layar Aktivasi Lisensi
  if (enforced && statusData && !statusData.valid) {
    return (
      <div className="w-screen h-screen bg-[#040711] flex items-center justify-center p-4 overflow-y-auto">
        {renderActivationCard(false)}
      </div>
    );
  }

  const daysLeft = statusData?.license?.daysRemaining;
  const showExpirySoonBanner =
    enforced &&
    !dismissExpiryBanner &&
    typeof daysLeft === "number" &&
    daysLeft >= 0 &&
    daysLeft <= 30;

  return (
    <>
      {showExpirySoonBanner && (
        <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-[1500] bg-amber-950/95 border border-amber-400/70 text-amber-100 rounded-[6px] px-4 py-2 shadow-[0_8px_28px_rgba(0,0,0,0.75)] flex items-center gap-3 text-[11px] font-mono select-none">
          <Clock size={14} className="text-amber-400 shrink-0" />
          <span>
            Masa aktif lisensi tersisa <strong className="text-amber-300">{daysLeft} hari</strong> (s/d{" "}
            {formatLicenseExpiryIndo(statusData?.license?.expiresAt)}).
          </span>
          <button
            type="button"
            onClick={() => setShowManagerModal(true)}
            className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-sans font-black text-[10px] uppercase cursor-pointer"
          >
            Perpanjang
          </button>
          <button
            type="button"
            onClick={() => setDismissExpiryBanner(true)}
            className="text-amber-300/70 hover:text-white cursor-pointer p-0.5"
            title="Tutup pengingat sementara"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {children}

      {showManagerModal && (
        <div
          className="fixed inset-0 z-[1600] bg-black/80 flex items-center justify-center p-4"
          onClick={() => setShowManagerModal(false)}
        >
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-xl">
            {renderActivationCard(true)}
          </div>
        </div>
      )}
    </>
  );
};
