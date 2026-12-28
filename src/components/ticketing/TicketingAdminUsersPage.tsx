import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  FlaskConical,
  ImagePlus,
  LogOut,
  MapPin,
  Package,
  Save,
  Shield,
  ShieldCheck,
  Trash2,
  Truck,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  TicketingUser,
  TicketingUserRole,
  createTicketingUser,
  deleteTicketingUser,
  getTicketingRoleLabel,
  loadTicketingUsers,
} from '../../lib/ticketingAuthStore';
import { RealisasiSheetHeaderConfig } from '../../lib/ticketingStore';
import { TicketingTelegramAdminSection } from './TicketingTelegramAdminSection';
import { DataVaultBackupPanel } from '../shared/DataVaultBackupPanel';

interface TicketingAdminUsersPageProps {
  currentUser: TicketingUser;
  companyProfile: RealisasiSheetHeaderConfig;
  onSaveCompanyProfile: (next: RealisasiSheetHeaderConfig) => void;
  onLogout: () => void;
}

const formatDateTimeShort = (iso: string): string => {
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '-';
  }
};

const MAX_LOGO_BYTES = 5 * 1024 * 1024;
const MAX_LOGO_DIM = 256;

const resizeImageFileToDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const rawUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawUrl) {
        reject(new Error('File gambar kosong.'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak valid.'));
      img.onload = () => {
        const scale = Math.min(1, MAX_LOGO_DIM / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round((img.width || MAX_LOGO_DIM) * scale));
        const h = Math.max(1, Math.round((img.height || MAX_LOGO_DIM) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        try {
          resolve(canvas.toDataURL('image/png'));
        } catch {
          resolve(rawUrl);
        }
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });

export const TicketingAdminUsersPage: React.FC<TicketingAdminUsersPageProps> = ({
  currentUser,
  companyProfile,
  onSaveCompanyProfile,
  onLogout,
}) => {
  const [users, setUsers] = useState<TicketingUser[]>(() => loadTicketingUsers());
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<TicketingUserRole>('admin_ticketing');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<TicketingUser | null>(null);

  // State Identitas Perusahaan (Logo, Nama Perusahaan, Cabang / Lokasi)
  const [companyName, setCompanyName] = useState<string>(companyProfile.companyName || '');
  const [siteName, setSiteName] = useState<string>(companyProfile.siteName || '');
  const [logoDataUrl, setLogoDataUrl] = useState<string>(companyProfile.logoDataUrl || '');
  const [isProcessingLogo, setIsProcessingLogo] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setCompanyName(companyProfile.companyName || '');
    setSiteName(companyProfile.siteName || '');
    setLogoDataUrl(companyProfile.logoDataUrl || '');
  }, [companyProfile]);

  const handleLogoFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setFeedback({ type: 'error', text: 'File logo harus berupa gambar (PNG, JPG, WEBP, atau SVG).' });
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setFeedback({ type: 'error', text: 'Ukuran file logo maksimal 5 MB.' });
      return;
    }

    setIsProcessingLogo(true);
    try {
      const dataUrl = await resizeImageFileToDataUrl(file);
      setLogoDataUrl(dataUrl);
      setFeedback({
        type: 'success',
        text: 'Logo berhasil dimuat. Klik "Simpan Identitas Perusahaan" untuk menerapkan ke seluruh halaman.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memproses file logo.',
      });
    } finally {
      setIsProcessingLogo(false);
    }
  };

  const handleSaveCompanyIdentity = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCompany = companyName.trim();
    const cleanSite = siteName.trim();
    if (!cleanCompany) {
      setFeedback({ type: 'error', text: 'Nama perusahaan tidak boleh kosong.' });
      return;
    }
    onSaveCompanyProfile({
      companyName: cleanCompany,
      siteName: cleanSite || 'Site Batching Plant',
      logoDataUrl,
    });
    setFeedback({
      type: 'success',
      text: `Identitas perusahaan "${cleanCompany}" (${cleanSite || 'Site Batching Plant'}) berhasil disimpan dan langsung tampil di seluruh halaman FRP ADMIN TICKETING.`,
    });
  };

  const counts = useMemo(() => {
    let adminCount = 0;
    let ticketingCount = 0;
    let kepalaProduksiCount = 0;
    let kepalaQcCount = 0;
    let logistikCount = 0;
    for (const u of users) {
      if (u.role === 'admin') adminCount += 1;
      else if (u.role === 'kepala_produksi') kepalaProduksiCount += 1;
      else if (u.role === 'kepala_qc') kepalaQcCount += 1;
      else if (u.role === 'logistik_material_bbm') logistikCount += 1;
      else ticketingCount += 1;
    }
    return { total: users.length, adminCount, ticketingCount, kepalaProduksiCount, kepalaQcCount, logistikCount };
  }, [users]);

  const handleAddUser = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const res = createTicketingUser({
      fullName,
      username,
      password,
      role,
    });

    if ('error' in res) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }

    setUsers(res.users);
    setFullName('');
    setUsername('');
    setPassword('');
    setRole('admin_ticketing');
    setFeedback({
      type: 'success',
      text: `User "${res.user.fullName}" (@${res.user.username}) dengan jabatan ${getTicketingRoleLabel(
        res.user.role
      )} berhasil ditambahkan.`,
    });
  };

  const handleConfirmDelete = () => {
    if (!confirmDeleteUser) return;
    const target = confirmDeleteUser;
    setConfirmDeleteUser(null);

    const res = deleteTicketingUser(target.id, currentUser.id);
    if ('error' in res) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }

    setUsers(res.users);
    setFeedback({
      type: 'success',
      text: `User "${target.fullName}" (@${target.username}) berhasil dihapus.`,
    });
  };

  return (
    <div className="min-h-screen h-screen w-screen bg-[#070b13] text-slate-100 flex flex-col overflow-hidden select-none">
      {/* TOP HEADER BAR — HALAMAN ADMIN */}
      <header className="bg-[#0b1222] border-b border-slate-800/90 px-5 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0 shadow-lg">
        <div className="flex items-center gap-3.5 min-w-0">
          {companyProfile.logoDataUrl ? (
            <div className="w-11 h-11 rounded-lg bg-white p-1 border border-slate-600/80 flex items-center justify-center shrink-0 shadow-md overflow-hidden">
              <img
                src={companyProfile.logoDataUrl}
                alt="Logo Perusahaan"
                className="max-w-full max-h-full object-contain"
              />
            </div>
          ) : (
            <div className="w-11 h-11 rounded-lg bg-amber-500/15 border border-amber-400/50 flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5 text-amber-300" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-sm md:text-base font-black tracking-wide text-white uppercase leading-none truncate">
                {companyProfile.companyName || 'PT FARIKA RIAU PERKASA'}
              </h1>
              <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/50 uppercase shrink-0">
                FRP ADMIN TICKETING • ADMIN
              </span>
            </div>
            <p className="text-[11.5px] text-slate-300 mt-1 leading-none truncate">
              {companyProfile.siteName || 'Site Batching Plant'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-md px-3 py-1.5">
            <UserCheck className="w-4 h-4 text-amber-400" />
            <div className="text-xs leading-tight">
              <div className="font-black text-white">{currentUser.fullName}</div>
              <div className="text-[10px] font-mono text-amber-300">
                @{currentUser.username} • Admin
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="px-3.5 py-2 rounded-md bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/50 text-rose-100 text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            title="Keluar dan kembali ke halaman login"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </header>

      {/* FEEDBACK BANNER */}
      {feedback && (
        <div className="px-5 pt-3 shrink-0">
          <div
            role="status"
            className={`rounded-lg px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-2 border ${
              feedback.type === 'success'
                ? 'bg-emerald-950/80 border-emerald-500/60 text-emerald-200'
                : 'bg-rose-950/80 border-rose-500/60 text-rose-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* MAIN CONTENT */}
      <main className="flex-1 min-h-0 overflow-y-auto p-5">
        <div className="max-w-6xl mx-auto space-y-5">
          {/* PENGATURAN IDENTITAS PERUSAHAAN (LOGO, NAMA PERUSAHAAN & CABANG/LOKASI) */}
          <section className="bg-[#0b1222] border border-cyan-500/35 rounded-xl overflow-hidden shadow-lg">
            <div className="px-5 py-3 bg-slate-900/85 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-cyan-400" />
                <h2 className="text-xs md:text-sm font-black uppercase tracking-wider text-white">
                  Identitas Perusahaan &amp; Cabang (FRP Admin Ticketing)
                </h2>
              </div>
              <span className="text-[11px] text-slate-400">
                Logo tampil di kiri atas layar, dengan lokasi/cabang tepat di bawah nama perusahaan
              </span>
            </div>

            <form
              onSubmit={handleSaveCompanyIdentity}
              className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
            >
              {/* Upload Logo */}
              <div className="lg:col-span-4 space-y-2.5">
                <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300">
                  Logo Perusahaan
                </label>
                <div className="flex items-center gap-3.5">
                  <div className="w-20 h-20 rounded-xl bg-white border-2 border-dashed border-slate-500 flex items-center justify-center overflow-hidden shrink-0 shadow-inner p-1.5">
                    {logoDataUrl ? (
                      <img
                        src={logoDataUrl}
                        alt="Preview Logo Perusahaan"
                        className="max-w-full max-h-full object-contain"
                      />
                    ) : (
                      <div className="text-center text-[10px] font-bold text-slate-500 leading-tight px-1">
                        Belum ada logo
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 flex-1 min-w-0">
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      onChange={(e) => void handleLogoFileSelected(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={isProcessingLogo}
                      onClick={() => logoInputRef.current?.click()}
                      className="w-full px-3 py-2 rounded-lg bg-cyan-600/25 hover:bg-cyan-600/40 border border-cyan-400/60 text-cyan-100 text-xs font-black uppercase inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>
                        {isProcessingLogo
                          ? 'Memproses...'
                          : logoDataUrl
                          ? 'Ganti Logo'
                          : 'Upload Logo'}
                      </span>
                    </button>

                    {logoDataUrl && (
                      <button
                        type="button"
                        onClick={() => setLogoDataUrl('')}
                        className="w-full px-3 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 text-rose-200 text-[11px] font-bold uppercase inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Hapus Logo</span>
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-[10.5px] text-slate-500">
                  Format PNG / JPG / WEBP / SVG (maks. 5 MB). Disarankan latar transparan atau putih.
                </p>
              </div>

              {/* Nama Perusahaan & Cabang / Lokasi */}
              <div className="lg:col-span-5 space-y-3.5">
                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-company-name"
                    className="block text-[11px] font-black uppercase tracking-wider text-slate-300"
                  >
                    Nama Perusahaan <span className="text-rose-400">*</span>
                  </label>
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="admin-company-name"
                      type="text"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="Contoh: PT FARIKA RIAU PERKASA"
                      className="w-full h-10 bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-lg pl-9 pr-3 text-sm font-bold text-white placeholder:text-slate-600 outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="admin-company-branch"
                    className="block text-[11px] font-black uppercase tracking-wider text-slate-300"
                  >
                    Cabang / Lokasi Perusahaan <span className="text-rose-400">*</span>
                  </label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="admin-company-branch"
                      type="text"
                      value={siteName}
                      onChange={(e) => setSiteName(e.target.value)}
                      placeholder="Contoh: Site Batching Plant Baung - OKI"
                      className="w-full h-10 bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-lg pl-9 pr-3 text-sm text-white placeholder:text-slate-600 outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Preview Header Kiri Atas & Tombol Simpan */}
              <div className="lg:col-span-3 flex flex-col justify-between gap-3 h-full">
                <div className="rounded-lg bg-slate-950 border border-slate-800 p-3 space-y-2">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                    Pratinjau Kiri Atas Layar
                  </div>
                  <div className="flex items-center gap-2.5">
                    {logoDataUrl ? (
                      <div className="w-9 h-9 rounded-md bg-white p-0.5 border border-slate-600 flex items-center justify-center shrink-0 overflow-hidden">
                        <img
                          src={logoDataUrl}
                          alt="Mini Preview Logo"
                          className="max-w-full max-h-full object-contain"
                        />
                      </div>
                    ) : (
                      <div className="w-9 h-9 rounded-md bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center shrink-0">
                        <Truck className="w-4 h-4 text-cyan-300" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-black text-white uppercase truncate">
                        {companyName.trim() || 'PT FARIKA RIAU PERKASA'}
                      </div>
                      <div className="text-[10.5px] text-slate-400 truncate">
                        {siteName.trim() || 'Site Batching Plant'}
                      </div>
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full h-10 rounded-lg bg-cyan-600 hover:bg-cyan-500 active:bg-cyan-700 border border-cyan-400/60 text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer transition-all shadow-md shadow-cyan-950/60"
                >
                  <Save className="w-4 h-4" />
                  <span>Simpan Identitas</span>
                </button>
              </div>
            </form>
          </section>

          {/* PENGATURAN & ALAMAT BOT TELEGRAM (FRP ADMIN TICKETING) */}
          <TicketingTelegramAdminSection onFeedback={setFeedback} />

          {/* MANAJEMEN USER */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* KIRI: FORM TAMBAH USER BARU */}
            <section className="lg:col-span-5 bg-[#0b1222] border border-slate-800 rounded-xl overflow-hidden h-fit">
            <div className="px-5 py-3.5 bg-slate-900/80 border-b border-slate-800 flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-cyan-400" />
              <h2 className="text-xs md:text-sm font-black uppercase tracking-wider text-white">
                Tambah User Baru
              </h2>
            </div>

            <form onSubmit={handleAddUser} className="p-5 space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="admin-new-fullname"
                  className="block text-[11px] font-black uppercase tracking-wider text-slate-300"
                >
                  Nama Lengkap
                </label>
                <input
                  id="admin-new-fullname"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Contoh: Budi Santoso"
                  className="w-full h-10 bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-lg px-3 text-sm text-white placeholder:text-slate-600 outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-new-username"
                  className="block text-[11px] font-black uppercase tracking-wider text-slate-300"
                >
                  Username <span className="text-rose-400">*</span>
                </label>
                <input
                  id="admin-new-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value.replace(/\s+/g, ''))}
                  placeholder="Contoh: budi_tiket"
                  className="w-full h-10 bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-lg px-3 text-sm font-mono text-white placeholder:text-slate-600 outline-none"
                />
                <p className="text-[10.5px] text-slate-500">
                  Minimal 3 karakter, tanpa spasi (huruf, angka, titik, underscore, strip).
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="admin-new-password"
                  className="block text-[11px] font-black uppercase tracking-wider text-slate-300"
                >
                  Password <span className="text-rose-400">*</span>
                </label>
                <div className="relative">
                  <input
                    id="admin-new-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimal 4 karakter..."
                    className="w-full h-10 bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-lg pl-3 pr-10 text-sm text-white placeholder:text-slate-600 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white cursor-pointer"
                    title={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* PILIHAN JABATAN: ADMIN TICKETING, KEPALA PRODUKSI, KEPALA QC & ADMIN */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-black uppercase tracking-wider text-slate-300">
                  Pilih Jabatan <span className="text-rose-400">*</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRole('admin_ticketing')}
                    className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                      role === 'admin_ticketing'
                        ? 'bg-cyan-500/20 border-cyan-400 text-white shadow-[0_0_16px_rgba(34,211,238,0.2)]'
                        : 'bg-slate-950 border-slate-700 text-slate-400 hover:border-slate-500'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-black text-xs uppercase text-cyan-300">
                      <Truck className="w-3.5 h-3.5 shrink-0" />
                      <span>Admin Ticketing</span>
                    </div>
                    <p className="text-[10.5px] text-slate-400 mt-1 leading-snug">
                      Akses penuh halaman tiket &amp; operasional jalur.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRole('kepala_produksi')}
                    className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                      role === 'kepala_produksi'
                        ? 'bg-violet-500/20 border-violet-400 text-white shadow-[0_0_16px_rgba(139,92,246,0.25)]'
                        : 'bg-slate-950 border-slate-700 text-slate-400 hover:border-slate-500'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-black text-xs uppercase text-violet-300">
                      <Eye className="w-3.5 h-3.5 shrink-0" />
                      <span>Kepala Produksi</span>
                    </div>
                    <p className="text-[10.5px] text-slate-400 mt-1 leading-snug">
                      Baca &amp; cetak Ticketing (Read-Only) + menu Laporan QC, Logistik, Armada &amp; HSE K3.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRole('kepala_qc')}
                    className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                      role === 'kepala_qc'
                        ? 'bg-teal-500/20 border-teal-400 text-white shadow-[0_0_16px_rgba(20,184,166,0.25)]'
                        : 'bg-slate-950 border-slate-700 text-slate-400 hover:border-slate-500'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-black text-xs uppercase text-teal-300">
                      <FlaskConical className="w-3.5 h-3.5 shrink-0" />
                      <span>Kepala QC</span>
                    </div>
                    <p className="text-[10.5px] text-slate-400 mt-1 leading-snug">
                      Jadwal Hari Ini (Read-Only), Realisasi + Sample QC, serta menu Pengajuan RFI.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRole('admin')}
                    className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                      role === 'admin'
                        ? 'bg-amber-500/20 border-amber-400 text-white shadow-[0_0_16px_rgba(245,158,11,0.2)]'
                        : 'bg-slate-950 border-slate-700 text-slate-400 hover:border-slate-500'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-black text-xs uppercase text-amber-300">
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>Admin</span>
                    </div>
                    <p className="text-[10.5px] text-slate-400 mt-1 leading-snug">
                      Halaman khusus tambah &amp; hapus akun user.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRole('logistik_material_bbm')}
                    className={`sm:col-span-2 p-3 rounded-lg border text-left transition-all cursor-pointer ${
                      role === 'logistik_material_bbm'
                        ? 'bg-orange-500/20 border-orange-400 text-white shadow-[0_0_16px_rgba(249,115,22,0.22)]'
                        : 'bg-slate-950 border-slate-700 text-slate-400 hover:border-slate-500'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-black text-xs uppercase text-orange-300">
                      <Package className="w-3.5 h-3.5 shrink-0" />
                      <span>Logistik Material &amp; BBM</span>
                    </div>
                    <p className="text-[10.5px] text-slate-400 mt-1 leading-snug">
                      Halaman Rencana Pemasukan Material (status muat / dalam perjalanan) &amp; Pemasukan Hari Ini.
                    </p>
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className="w-full h-11 rounded-lg bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 border border-emerald-400/60 text-white text-xs md:text-sm font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer transition-all shadow-md shadow-emerald-950/60"
              >
                <UserPlus className="w-4 h-4" />
                <span>Tambah User</span>
              </button>
            </form>
          </section>

          {/* KANAN: DAFTAR USER TERDAFTAR */}
          <section className="lg:col-span-7 bg-[#0b1222] border border-slate-800 rounded-xl overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 bg-slate-900/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-amber-400" />
                <h2 className="text-xs md:text-sm font-black uppercase tracking-wider text-white">
                  Daftar User Terdaftar
                </h2>
              </div>

              <div className="flex items-center gap-1.5 font-mono text-[11px] flex-wrap">
                <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-slate-300">
                  Total: <strong className="text-white">{counts.total}</strong>
                </span>
                <span className="px-2 py-0.5 rounded bg-amber-950/60 border border-amber-500/40 text-amber-200">
                  Admin: <strong>{counts.adminCount}</strong>
                </span>
                <span className="px-2 py-0.5 rounded bg-cyan-950/60 border border-cyan-500/40 text-cyan-200">
                  Admin Ticketing: <strong>{counts.ticketingCount}</strong>
                </span>
                <span className="px-2 py-0.5 rounded bg-violet-950/60 border border-violet-500/40 text-violet-200">
                  Kepala Produksi: <strong>{counts.kepalaProduksiCount}</strong>
                </span>
                <span className="px-2 py-0.5 rounded bg-teal-950/60 border border-teal-500/40 text-teal-200">
                  Kepala QC: <strong>{counts.kepalaQcCount}</strong>
                </span>
                <span className="px-2 py-0.5 rounded bg-orange-950/60 border border-orange-500/40 text-orange-200">
                  Logistik: <strong>{counts.logistikCount}</strong>
                </span>
              </div>
            </div>

            <div className="overflow-x-auto flex-1">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-[#0f1a30] text-[10.5px] font-black uppercase tracking-wider text-slate-300 border-b border-slate-700/90">
                    <th className="px-3 py-2.5 text-center w-12">No</th>
                    <th className="px-3 py-2.5 text-left">Nama Lengkap</th>
                    <th className="px-3 py-2.5 text-left">Username</th>
                    <th className="px-3 py-2.5 text-center">Jabatan</th>
                    <th className="px-3 py-2.5 text-left">Dibuat</th>
                    <th className="px-3 py-2.5 text-center w-28">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {users.map((u, idx) => {
                    const isSelf = u.id === currentUser.id;
                    const isLastAdmin = u.role === 'admin' && counts.adminCount <= 1;
                    const canDelete = !isSelf && !isLastAdmin;

                    return (
                      <tr key={u.id} className="hover:bg-slate-900/50 transition-colors">
                        <td className="px-3 py-3 text-center font-mono font-bold text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-3 font-bold text-white">
                          <div className="flex items-center gap-1.5">
                            <span>{u.fullName}</span>
                            {isSelf && (
                              <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-black uppercase">
                                Sedang Login
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3 font-mono font-bold text-cyan-200">
                          @{u.username}
                        </td>
                        <td className="px-3 py-3 text-center">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-black uppercase border ${
                              u.role === 'admin'
                                ? 'bg-amber-500/15 text-amber-200 border-amber-400/50'
                                : u.role === 'kepala_produksi'
                                ? 'bg-violet-500/15 text-violet-200 border-violet-400/50'
                                : u.role === 'kepala_qc'
                                ? 'bg-teal-500/15 text-teal-200 border-teal-400/50'
                                : u.role === 'logistik_material_bbm'
                                ? 'bg-orange-500/15 text-orange-200 border-orange-400/50'
                                : 'bg-cyan-500/15 text-cyan-200 border-cyan-400/50'
                            }`}
                          >
                            {getTicketingRoleLabel(u.role)}
                          </span>
                        </td>
                        <td className="px-3 py-3 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                          {formatDateTimeShort(u.createdAt)}
                        </td>
                        <td className="px-3 py-3 text-center">
                          {canDelete ? (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteUser(u)}
                              className="px-2.5 py-1.5 rounded bg-rose-950/70 hover:bg-rose-800/80 border border-rose-500/50 text-rose-200 text-[11px] font-black uppercase inline-flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Hapus</span>
                            </button>
                          ) : (
                            <span className="text-[10.5px] font-mono text-slate-500">
                              {isSelf ? 'Aktif' : 'Admin Utama'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
          </div>

          {/* BRANKAS DATA TERPADU (AUTO-BACKUP DRIVE D: & CLOUD FIRESTORE) */}
          <DataVaultBackupPanel
            appType="TICKETING"
            branchName={companyProfile.siteName}
            plantCode="TICKETING"
            onNotify={(type, text) =>
              setFeedback({ type: type === 'error' ? 'error' : 'success', text })
            }
          />
        </div>
      </main>

      {/* MODAL KONFIRMASI HAPUS USER */}
      {confirmDeleteUser && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setConfirmDeleteUser(null)}
        >
          <div
            className="w-full max-w-md bg-[#0d1527] border border-rose-500/50 rounded-xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-rose-950/60 border-b border-rose-500/40 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-rose-400" />
                <h3 className="text-sm font-black uppercase tracking-wider text-rose-100">
                  Konfirmasi Hapus User
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDeleteUser(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-2 text-xs md:text-sm text-slate-200">
              <p>
                Apakah Anda yakin ingin menghapus user{' '}
                <strong className="text-white">{confirmDeleteUser.fullName}</strong> (
                <span className="font-mono text-cyan-300">@{confirmDeleteUser.username}</span>) —{' '}
                <strong className="text-amber-300">
                  {getTicketingRoleLabel(confirmDeleteUser.role)}
                </strong>
                ?
              </p>
              <p className="text-xs text-slate-400">
                User yang dihapus tidak akan bisa login lagi ke aplikasi ini.
              </p>
            </div>
            <div className="px-5 py-3 bg-slate-950/90 border-t border-slate-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteUser(null)}
                className="px-4 py-2 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-xs font-black uppercase inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Ya, Hapus User</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
