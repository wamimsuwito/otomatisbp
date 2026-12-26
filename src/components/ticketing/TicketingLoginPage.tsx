import React, { useState } from 'react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  ShieldCheck,
  Truck,
  User,
} from 'lucide-react';
import {
  TicketingUser,
  authenticateTicketingUser,
} from '../../lib/ticketingAuthStore';
import { RealisasiSheetHeaderConfig } from '../../lib/ticketingStore';

interface TicketingLoginPageProps {
  companyProfile: RealisasiSheetHeaderConfig;
  onLoginSuccess: (user: TicketingUser) => void;
}

export const TicketingLoginPage: React.FC<TicketingLoginPageProps> = ({
  companyProfile,
  onLoginSuccess,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!username.trim() || !password) {
      setErrorMsg('Masukkan username dan password untuk masuk.');
      return;
    }

    const user = authenticateTicketingUser(username, password);
    if (!user) {
      setErrorMsg('Username atau password salah. Periksa kembali kredensial Anda.');
      return;
    }

    onLoginSuccess(user);
  };

  return (
    <div className="min-h-screen h-screen w-screen bg-[#070b13] text-slate-100 flex flex-col select-none overflow-auto">
      {/* Top-left Company Identity Bar */}
      <header className="px-5 py-3.5 flex items-center gap-3.5 border-b border-slate-800/80 bg-[#0b1222]/90 shrink-0">
        {companyProfile.logoDataUrl ? (
          <div className="w-11 h-11 rounded-lg bg-white p-1 border border-slate-600/80 flex items-center justify-center shrink-0 shadow-md overflow-hidden">
            <img
              src={companyProfile.logoDataUrl}
              alt="Logo Perusahaan"
              className="max-w-full max-h-full object-contain"
            />
          </div>
        ) : (
          <div className="w-11 h-11 rounded-lg bg-cyan-500/15 border border-cyan-400/50 flex items-center justify-center shrink-0 shadow-inner">
            <Truck className="w-5 h-5 text-cyan-300" />
          </div>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm md:text-base font-black tracking-wide text-white uppercase leading-tight truncate">
              {companyProfile.companyName || 'PT FARIKA RIAU PERKASA'}
            </span>
            <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-200 border border-cyan-400/40 uppercase shrink-0">
              FRP ADMIN TICKETING
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5 leading-tight truncate">
            {companyProfile.siteName || 'Site batching plant'}
          </p>
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Card */}
        <div className="bg-[#0b1222] border border-slate-800 rounded-2xl shadow-[0_24px_70px_rgba(0,0,0,0.85)] overflow-hidden">
          {/* Top Accent Banner */}
          <div className="px-6 py-5 bg-gradient-to-br from-cyan-950/80 via-[#0e1a33] to-slate-950 border-b border-slate-800 flex items-center gap-3.5">
            {companyProfile.logoDataUrl ? (
              <div className="w-12 h-12 rounded-xl bg-white p-1 border border-cyan-400/50 flex items-center justify-center shrink-0 shadow-md overflow-hidden">
                <img
                  src={companyProfile.logoDataUrl}
                  alt="Logo Perusahaan"
                  className="max-w-full max-h-full object-contain"
                />
              </div>
            ) : (
              <div className="w-12 h-12 rounded-xl bg-cyan-500/15 border border-cyan-400/50 flex items-center justify-center shrink-0 shadow-inner">
                <Truck className="w-6 h-6 text-cyan-300" />
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-base font-black tracking-wider text-white uppercase truncate">
                  FRP ADMIN TICKETING
                </h1>
              </div>
              <p className="text-xs font-bold text-cyan-200/90 mt-0.5 truncate">
                {companyProfile.companyName || 'PT FARIKA RIAU PERKASA'}
              </p>
              <p className="text-[11px] text-slate-400 leading-tight truncate">
                {companyProfile.siteName || 'Site batching plant'}
              </p>
            </div>
          </div>

          {/* Form Body */}
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="text-sm font-black uppercase tracking-wider text-cyan-200 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-cyan-400" />
                <span>Login Akses Sistem</span>
              </h2>
              <p className="text-xs text-slate-400">
                Masuk menggunakan akun <strong className="text-slate-200">Admin</strong>,{' '}
                <strong className="text-slate-200">Admin Ticketing</strong>,{' '}
                <strong className="text-slate-200">Kepala Produksi</strong>, atau{' '}
                <strong className="text-slate-200">Kepala QC</strong> yang terdaftar.
              </p>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-lg bg-rose-950/75 border border-rose-500/60 px-3.5 py-2.5 text-xs font-semibold text-rose-200 flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="ticketing-login-username"
                className="block text-[11px] font-black uppercase tracking-wider text-slate-300"
              >
                Username
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="ticketing-login-username"
                  type="text"
                  autoFocus
                  autoComplete="username"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="Masukkan username..."
                  className="w-full h-11 bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-lg pl-9 pr-3 text-sm font-semibold text-white placeholder:text-slate-600 outline-none transition-colors"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="ticketing-login-password"
                className="block text-[11px] font-black uppercase tracking-wider text-slate-300"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="ticketing-login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="Masukkan password..."
                  className="w-full h-11 bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-lg pl-9 pr-11 text-sm font-semibold text-white placeholder:text-slate-600 outline-none transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-white cursor-pointer"
                  title={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="w-full h-11 rounded-lg bg-cyan-600 hover:bg-cyan-500 active:bg-cyan-700 border border-cyan-400/60 text-white text-sm font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer transition-all shadow-lg shadow-cyan-950/60 mt-2"
            >
              <LogIn className="w-4 h-4" />
              <span>Masuk</span>
            </button>
          </form>

          {/* Footer Role Guide */}
          <div className="px-6 py-3.5 bg-slate-950/80 border-t border-slate-800/90 text-[11px] text-slate-400 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-amber-300">Jabatan Admin</span>
              <span>Halaman Manajemen User (Tambah &amp; Hapus User)</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-cyan-300">Jabatan Admin Ticketing</span>
              <span>Langsung masuk Halaman Tiket &amp; Jalur</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-violet-300">Jabatan Kepala Produksi</span>
              <span>Monitoring Ticketing (Read-Only + Cetak) &amp; Laporan</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-teal-300">Jabatan Kepala QC</span>
              <span>Jadwal, Realisasi &amp; Sample QC, serta Pengajuan RFI</span>
            </div>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
};
