import React, { useEffect, useMemo, useState } from "react";
import {
  BellRing,
  CheckCircle2,
  XCircle,
  Truck,
  MapPin,
  Building2,
  Layers,
  AlertTriangle,
  Minimize2,
  Maximize2,
  Play,
  Radio,
  Clock,
} from "lucide-react";
import type { Recipe, StandbyRfidArmada } from "./BatchConfigModal";

export interface IncomingTicketingOrder {
  dispatchId: string;
  jalurId: string;
  noUrut: number;
  namaJalur: string;
  operationalDate: string;
  mutuBeton: string;
  slump: string;
  estimasiVolume: number;
  namaKontraktor: string;
  lokasiProyek: string;
  batchTujuan: string;
  volume: number;
  topupVolume?: number;
  sentAt: string;
  receivedAt: string;
  sentBy?: string;
}

export interface AcceptedTicketingBatchConfig {
  recipe: Recipe;
  volume: number;
  topupVolume?: number;
  mixingCycles: number;
  slump: string;
  siloSemen: string;
  mixingTime: number;
  pelanggan: string;
  lokasi: string;
  noKendaraan: string;
  sopir: string;
}

interface TicketingOrderNotificationModalProps {
  orders: IncomingTicketingOrder[];
  recipes: Recipe[];
  siloWeights: number[];
  jumlahSilo: number;
  maxMixingCapacity: number;
  defaultSiloSemen: string;
  defaultMixingTime: number;
  defaultSlump: string;
  batchingMode: "MANUAL" | "SEMI_AUTO" | "AUTO";
  isRunning: boolean;
  standbyRfidArmada?: StandbyRfidArmada | null;
  onAccept: (order: IncomingTicketingOrder, config: AcceptedTicketingBatchConfig) => void;
  onReject: (order: IncomingTicketingOrder) => void;
}

function normalizeMutuKey(raw: string): string {
  return String(raw || "")
    .replace(/^\s*beton\s+/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function findMatchingRecipe(recipes: Recipe[], mutuBeton: string): Recipe | null {
  if (!recipes.length) return null;
  const query = normalizeMutuKey(mutuBeton);
  if (!query) return null;

  const exact = recipes.find(
    (r) => normalizeMutuKey(r.name) === query || normalizeMutuKey(r.id) === query
  );
  if (exact) return exact;

  const starts = recipes.find((r) => normalizeMutuKey(r.name).startsWith(query));
  if (starts) return starts;

  const includes = recipes.find(
    (r) =>
      normalizeMutuKey(r.name).includes(query) ||
      query.includes(normalizeMutuKey(r.name))
  );
  return includes || null;
}

function formatSentTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "-";
    return d.toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return "-";
  }
}

export const TicketingOrderNotificationModal: React.FC<TicketingOrderNotificationModalProps> = ({
  orders,
  recipes,
  siloWeights,
  jumlahSilo,
  maxMixingCapacity,
  defaultSiloSemen,
  defaultMixingTime,
  defaultSlump,
  batchingMode,
  isRunning,
  standbyRfidArmada,
  onAccept,
  onReject,
}) => {
  const activeOrder = orders[0] || null;
  const [isMinimized, setIsMinimized] = useState(false);

  const safeMixerCap = Number.isFinite(maxMixingCapacity) && maxMixingCapacity > 0 ? maxMixingCapacity : 3.5;
  const safeSiloCount = Math.max(1, Math.min(6, jumlahSilo || 3));

  const autoMatchedRecipe = useMemo(() => {
    if (!activeOrder) return null;
    return findMatchingRecipe(recipes, activeOrder.mutuBeton);
  }, [activeOrder, recipes]);

  const [selectedRecipeId, setSelectedRecipeId] = useState<string>("");
  const [mixingCycles, setMixingCycles] = useState<number>(1);
  const [selectedSiloNum, setSelectedSiloNum] = useState<number>(1);
  const [noKendaraan, setNoKendaraan] = useState<string>("");
  const [sopir, setSopir] = useState<string>("");

  const resolvedRecipe = useMemo(() => {
    if (selectedRecipeId) {
      const byId = recipes.find((r) => r.id === selectedRecipeId);
      if (byId) return byId;
    }
    return autoMatchedRecipe || recipes[0] || null;
  }, [selectedRecipeId, recipes, autoMatchedRecipe]);

  // Reset form defaults when a new front-of-queue order becomes active
  useEffect(() => {
    if (!activeOrder) return;
    setIsMinimized(isRunning);

    const matched = findMatchingRecipe(recipes, activeOrder.mutuBeton);
    setSelectedRecipeId(matched?.id || recipes[0]?.id || "");

    const vol = Math.max(0.1, Number(activeOrder.volume) || 1);
    const rawTopup = Math.max(0, Number(activeOrder.topupVolume) || 0);
    const validTopupInit = rawTopup > 0 && rawTopup < vol ? Number(rawTopup.toFixed(2)) : 0;
    const physicalMixInit = Number(Math.max(0.1, vol - validTopupInit).toFixed(2));
    setMixingCycles(Math.max(1, Math.ceil(physicalMixInit / safeMixerCap)));

    // Pick default silo if stock suffices for physical mixing volume, otherwise first silo with sufficient cement
    const defaultMatch = (defaultSiloSemen || "Silo 1").match(/(\d+)/);
    const defaultNum = defaultMatch
      ? Math.max(1, Math.min(safeSiloCount, parseInt(defaultMatch[1], 10)))
      : 1;
    const reqSemen = Math.round(((matched || recipes[0])?.targets?.semen ?? 0) * physicalMixInit);
    const defaultStock = siloWeights[defaultNum - 1] ?? 0;

    if (reqSemen > 0 && defaultStock < reqSemen) {
      let bestNum = defaultNum;
      for (let i = 1; i <= safeSiloCount; i++) {
        if ((siloWeights[i - 1] ?? 0) >= reqSemen) {
          bestNum = i;
          break;
        }
      }
      setSelectedSiloNum(bestNum);
    } else {
      setSelectedSiloNum(defaultNum);
    }

    setNoKendaraan(standbyRfidArmada?.noKendaraan || "");
    setSopir(standbyRfidArmada?.namaDriver || "");
  }, [activeOrder?.dispatchId]);

  // Auto-fill RFID truck when scanned while notification is visible and inputs are still empty
  useEffect(() => {
    if (!activeOrder || !standbyRfidArmada) return;
    setNoKendaraan((prev) => (prev.trim() ? prev : standbyRfidArmada.noKendaraan || ""));
    setSopir((prev) => (prev.trim() ? prev : standbyRfidArmada.namaDriver || ""));
  }, [standbyRfidArmada, activeOrder?.dispatchId]);

  // Automatically expand modal once active production finishes so operator sees queued order immediately
  useEffect(() => {
    if (!isRunning && activeOrder) {
      setIsMinimized(false);
    }
  }, [isRunning, activeOrder?.dispatchId]);

  if (!activeOrder) return null;

  const vol = Math.max(0.1, Number(activeOrder.volume) || 0);
  const rawTopup = Math.max(0, Number(activeOrder.topupVolume) || 0);
  const validTopup = rawTopup > 0 && rawTopup < vol ? Number(rawTopup.toFixed(2)) : 0;
  const physicalMixVol = Number(Math.max(0.1, vol - validTopup).toFixed(2));
  const requiredSemenKg = Math.round((resolvedRecipe?.targets?.semen ?? 0) * physicalMixVol);
  const selectedSiloWeight = Math.round(siloWeights[selectedSiloNum - 1] ?? 0);
  const siloInsufficient = requiredSemenKg > 0 && selectedSiloWeight < requiredSemenKg;
  const volPerCycle = Number((physicalMixVol / Math.max(1, mixingCycles)).toFixed(2));
  const isMutuMatchedExact = Boolean(autoMatchedRecipe);

  const modeMeta =
    batchingMode === "AUTO"
      ? {
          badge: "MODE OTOMATIS (AUTO)",
          badgeClass: "bg-emerald-500/20 text-emerald-300 border-emerald-400/50",
          description:
            "Produksi batching otomatis akan langsung berjalan seketika setelah tombol TERIMA ditekan.",
          ctaLabel: "TERIMA & JALANKAN OTOMATIS",
          ctaClass:
            "bg-emerald-600 hover:bg-emerald-500 border-emerald-400/70 shadow-[0_0_24px_rgba(16,185,129,0.4)]",
        }
      : batchingMode === "SEMI_AUTO"
      ? {
          badge: "MODE SEMI-OTOMATIS",
          badgeClass: "bg-amber-500/20 text-amber-300 border-amber-400/50",
          description:
            "Konfirmasi TERIMA akan otomatis memicu tombol START sesi produksi Semi-Otomatis dengan data order ini.",
          ctaLabel: "TERIMA & START SEMI-AUTO",
          ctaClass:
            "bg-amber-600 hover:bg-amber-500 border-amber-300/70 shadow-[0_0_24px_rgba(245,158,11,0.4)]",
        }
      : {
          badge: "MODE MANUAL",
          badgeClass: "bg-sky-500/20 text-sky-300 border-sky-400/50",
          description:
            "Konfirmasi TERIMA akan otomatis memicu tombol START sesi rekam produksi Manual dengan data order ini.",
          ctaLabel: "TERIMA & START MANUAL",
          ctaClass:
            "bg-sky-600 hover:bg-sky-500 border-sky-300/70 shadow-[0_0_24px_rgba(14,165,233,0.4)]",
        };

  const handleConfirmAccept = () => {
    if (isRunning || !resolvedRecipe || vol <= 0) return;
    const siloLabel = `Silo ${selectedSiloNum} - ${selectedSiloWeight.toLocaleString("id-ID")} kg`;
    onAccept(activeOrder, {
      recipe: resolvedRecipe,
      volume: vol,
      topupVolume: validTopup,
      mixingCycles: Math.max(1, mixingCycles),
      slump: activeOrder.slump || defaultSlump || "12 cm",
      siloSemen: siloLabel,
      mixingTime: Math.max(1, defaultMixingTime || 10),
      pelanggan: activeOrder.namaKontraktor || "",
      lokasi: activeOrder.lokasiProyek || "",
      noKendaraan: noKendaraan.trim(),
      sopir: sopir.trim(),
    });
  };

  // Non-blocking compact floating banner when minimized or while HMI is currently running another batch
  if (isMinimized) {
    return (
      <div
        className="fixed top-14 right-4 z-[1140] w-[390px] max-w-[92vw] rounded-lg border-2 border-cyan-400/80 bg-[#0b1324]/95 shadow-[0_14px_40px_rgba(0,0,0,0.85)] p-3 select-none"
        onKeyDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-cyan-500/20 border border-cyan-400/50 text-cyan-300 animate-pulse">
              <BellRing size={16} />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-black uppercase tracking-wider text-cyan-300">
                  PERINTAH LOADING MASUK
                </span>
                {orders.length > 1 && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/25 border border-amber-400/50 text-[9px] font-black text-amber-200">
                    +{orders.length - 1} ANTREAN
                  </span>
                )}
              </div>
              <p className="text-[12px] font-bold text-white truncate">
                {activeOrder.mutuBeton || "-"} • {vol} m³
                {validTopup > 0 ? ` (Topup ${validTopup} m³)` : ""} — {activeOrder.namaKontraktor || "-"}
              </p>
              <p className="text-[10px] text-slate-300 truncate">
                {activeOrder.namaJalur ? `[${activeOrder.namaJalur}] ` : ""}
                {activeOrder.lokasiProyek || "-"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsMinimized(false)}
            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-[10px] font-black uppercase cursor-pointer"
          >
            <Maximize2 size={12} />
            Buka
          </button>
        </div>

        {isRunning && (
          <div className="mt-2 px-2 py-1 rounded bg-amber-950/60 border border-amber-500/40 text-[10px] font-semibold text-amber-200 flex items-center gap-1.5">
            <AlertTriangle size={12} className="shrink-0 text-amber-400" />
            <span>Batch aktif sedang berjalan — notifikasi otomatis terbuka saat produksi selesai.</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[1150] flex items-center justify-center p-3 bg-black/75 select-none"
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="w-full max-w-xl rounded-xl border-2 border-cyan-400/75 bg-[#0b1120] shadow-[0_24px_70px_rgba(0,0,0,0.92)] overflow-hidden text-left">
        {/* Header */}
        <div className="px-4 py-3 bg-gradient-to-r from-cyan-950/90 via-[#0f1d38] to-slate-900 border-b border-cyan-500/40 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-lg bg-cyan-500/20 border border-cyan-400/60 flex items-center justify-center text-cyan-300 shrink-0 animate-pulse">
              <BellRing size={19} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-[14px] font-black uppercase tracking-wide text-cyan-200">
                  PERINTAH LOADING DARI ADMIN TICKETING
                </h3>
                {orders.length > 1 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/25 border border-amber-400/60 text-[10px] font-black text-amber-200">
                    ANTREAN 1 / {orders.length}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3 text-[10px] font-mono text-slate-300 mt-0.5">
                <span className="inline-flex items-center gap-1">
                  <Clock size={11} className="text-cyan-400" />
                  Dikirim: {formatSentTime(activeOrder.sentAt)}
                </span>
                {activeOrder.namaJalur && (
                  <span className="px-1.5 py-0.2 rounded bg-indigo-500/25 border border-indigo-400/50 text-indigo-200 font-bold">
                    PROYEK: {activeOrder.namaJalur}
                  </span>
                )}
                {activeOrder.noUrut > 0 && (
                  <span className="text-slate-400">No. Urut #{activeOrder.noUrut}</span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsMinimized(true)}
            title="Perkecil notifikasi"
            className="shrink-0 inline-flex items-center gap-1 px-2 py-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-[10px] font-bold uppercase cursor-pointer"
          >
            <Minimize2 size={13} />
            Perkecil
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-3.5 max-h-[78vh] overflow-y-auto">
          {/* Active Mode Behavior Callout */}
          <div className="rounded-lg border border-slate-700/80 bg-[#080e1a] p-3 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Status Mode HMI Saat Ini
              </span>
              <span
                className={`px-2.5 py-0.5 rounded border text-[10px] font-black uppercase tracking-wider ${modeMeta.badgeClass}`}
              >
                {modeMeta.badge}
              </span>
            </div>
            <p className="text-[11.5px] text-slate-200 leading-snug">{modeMeta.description}</p>
          </div>

          {/* Order Summary Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="rounded-lg bg-[#0d1629] border border-cyan-500/40 p-2.5">
              <div className="text-[9.5px] font-bold uppercase text-slate-400">Mutu Beton</div>
              <div className="text-[18px] font-black font-mono text-cyan-300 leading-tight mt-0.5">
                {activeOrder.mutuBeton || "-"}
              </div>
            </div>

            <div className="rounded-lg bg-[#0d1629] border border-emerald-500/40 p-2.5">
              <div className="text-[9.5px] font-bold uppercase text-slate-400">Volume Kirim</div>
              <div className="text-[18px] font-black font-mono text-emerald-300 leading-tight mt-0.5">
                {vol} <span className="text-[11px] font-bold">m³</span>
              </div>
            </div>

            <div className="rounded-lg bg-[#0d1629] border border-slate-700 p-2.5">
              <div className="text-[9.5px] font-bold uppercase text-slate-400">Slump</div>
              <div className="text-[15px] font-black font-mono text-white leading-tight mt-1">
                {activeOrder.slump || defaultSlump || "-"}
              </div>
            </div>

            <div className="rounded-lg bg-[#0d1629] border border-slate-700 p-2.5">
              <div className="text-[9.5px] font-bold uppercase text-slate-400">Per Mixing</div>
              <div className="text-[15px] font-black font-mono text-amber-300 leading-tight mt-1">
                {volPerCycle} m³
              </div>
            </div>
          </div>

          {/* Info Topup (jika disertakan oleh Admin Ticketing — logika identik dengan kolom Topup operator) */}
          {validTopup > 0 && (
            <div className="rounded-lg bg-amber-950/35 border border-amber-500/50 px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-[11px] font-mono">
              <span className="text-amber-300 font-bold">
                TOPUP: <strong className="text-white">{validTopup} m³</strong> (100% JMF)
              </span>
              <span className="text-emerald-300 font-bold">
                Mixing Nyata: <strong className="text-white">{physicalMixVol} m³</strong>
              </span>
              <span className="text-cyan-300 font-bold">
                DB &amp; Tiket: <strong className="text-white">{vol} m³</strong>
              </span>
            </div>
          )}

          {/* Kontraktor & Lokasi */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="rounded-lg bg-[#09101f] border border-slate-800 px-3 py-2">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-slate-400">
                <Building2 size={12} className="text-cyan-400" />
                Kontraktor / Pelanggan
              </div>
              <div className="text-[13px] font-bold text-white mt-0.5 break-words">
                {activeOrder.namaKontraktor || "-"}
              </div>
            </div>

            <div className="rounded-lg bg-[#09101f] border border-slate-800 px-3 py-2">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase text-slate-400">
                <MapPin size={12} className="text-emerald-400" />
                Lokasi Proyek
              </div>
              <div className="text-[13px] font-bold text-white mt-0.5 break-words">
                {activeOrder.lokasiProyek || "-"}
              </div>
            </div>
          </div>

          {/* Recipe Match + Mixing Cycles + Silo */}
          <div className="rounded-lg bg-[#080e1b] border border-slate-800 p-3 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {/* Resep JMF HMI */}
              <div>
                <label className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-300 mb-1">
                  <span className="inline-flex items-center gap-1">
                    <Layers size={11} className="text-cyan-400" /> Resep JMF HMI
                  </span>
                  {isMutuMatchedExact ? (
                    <span className="text-[9px] text-emerald-400 font-black">COCOK</span>
                  ) : (
                    <span className="text-[9px] text-amber-400 font-black">PILIH MANUAL</span>
                  )}
                </label>
                <select
                  value={resolvedRecipe?.id || ""}
                  onChange={(e) => setSelectedRecipeId(e.target.value)}
                  className="w-full h-9 rounded bg-[#070b13] border border-slate-700 focus:border-cyan-400 px-2 text-[12px] font-bold text-white outline-none"
                >
                  {recipes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Jumlah Mixing */}
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-300 mb-1">
                  Jumlah Mixing (Max {safeMixerCap} m³)
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setMixingCycles((c) => Math.max(1, c - 1))}
                    className="h-9 w-9 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-black text-base cursor-pointer"
                  >
                    −
                  </button>
                  <div className="flex-1 h-9 rounded bg-[#070b13] border border-slate-700 flex items-center justify-center font-mono font-black text-white text-[13px]">
                    {mixingCycles}x
                  </div>
                  <button
                    type="button"
                    onClick={() => setMixingCycles((c) => Math.min(20, c + 1))}
                    className="h-9 w-9 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-black text-base cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Silo Semen */}
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-300 mb-1">
                  Silo Semen Aktif
                </label>
                <select
                  value={selectedSiloNum}
                  onChange={(e) => setSelectedSiloNum(Number(e.target.value))}
                  className={`w-full h-9 rounded bg-[#070b13] border px-2 text-[11.5px] font-bold text-white outline-none ${
                    siloInsufficient ? "border-rose-500" : "border-slate-700 focus:border-cyan-400"
                  }`}
                >
                  {Array.from({ length: safeSiloCount }).map((_, idx) => {
                    const num = idx + 1;
                    const kg = Math.round(siloWeights[idx] ?? 0);
                    return (
                      <option key={num} value={num}>
                        Silo {num} ({kg.toLocaleString("id-ID")} kg)
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            {!isMutuMatchedExact && (
              <div className="px-2.5 py-1.5 rounded bg-amber-950/60 border border-amber-500/40 text-[10.5px] text-amber-200 flex items-center gap-1.5">
                <AlertTriangle size={13} className="shrink-0 text-amber-400" />
                <span>
                  Mutu <strong>{activeOrder.mutuBeton}</strong> belum terdaftar persis di JMF HMI. Pastikan pilihan Resep JMF di atas sudah sesuai.
                </span>
              </div>
            )}

            {siloInsufficient && (
              <div className="px-2.5 py-1.5 rounded bg-rose-950/60 border border-rose-500/50 text-[10.5px] text-rose-200 flex items-center gap-1.5">
                <AlertTriangle size={13} className="shrink-0 text-rose-400" />
                <span>
                  Stok Silo {selectedSiloNum} ({selectedSiloWeight.toLocaleString("id-ID")} kg) kurang dari kebutuhan {requiredSemenKg.toLocaleString("id-ID")} kg. Pilih silo lain sebelum klik TERIMA.
                </span>
              </div>
            )}

            {/* Optional Truck / Driver (auto-filled by RFID if standby) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 border-t border-slate-800/80">
              <div>
                <label className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-400 mb-1">
                  <span className="inline-flex items-center gap-1">
                    <Truck size={11} className="text-slate-400" /> No. Kendaraan / TM (Opsional)
                  </span>
                  {standbyRfidArmada && (
                    <span className="inline-flex items-center gap-1 text-[9px] text-emerald-400 font-bold">
                      <Radio size={10} /> RFID
                    </span>
                  )}
                </label>
                <input
                  type="text"
                  value={noKendaraan}
                  onChange={(e) => setNoKendaraan(e.target.value)}
                  placeholder="Contoh: BM 8821 FP (boleh kosong)"
                  className="w-full h-8 rounded bg-[#070b13] border border-slate-700 focus:border-cyan-400 px-2.5 text-[12px] text-white outline-none placeholder:text-slate-600"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                  Nama Sopir (Opsional)
                </label>
                <input
                  type="text"
                  value={sopir}
                  onChange={(e) => setSopir(e.target.value)}
                  placeholder="Nama driver (boleh kosong)"
                  className="w-full h-8 rounded bg-[#070b13] border border-slate-700 focus:border-cyan-400 px-2.5 text-[12px] text-white outline-none placeholder:text-slate-600"
                />
              </div>
            </div>
          </div>

          {isRunning && (
            <div className="px-3 py-2 rounded-lg bg-amber-950/70 border border-amber-500/60 text-[11.5px] font-semibold text-amber-200 flex items-center gap-2">
              <AlertTriangle size={16} className="shrink-0 text-amber-400" />
              <span>
                Produksi saat ini masih berjalan. Tunggu batch aktif selesai terlebih dahulu — tombol TERIMA akan aktif otomatis setelah mesin selesai.
              </span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-4 py-3 bg-[#070c17] border-t border-slate-800 flex items-center justify-between gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => onReject(activeOrder)}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/50 text-rose-200 font-black text-[12px] uppercase tracking-wide cursor-pointer"
          >
            <XCircle size={15} />
            Tolak / Abaikan
          </button>

          <button
            type="button"
            disabled={isRunning || !resolvedRecipe || vol <= 0 || siloInsufficient}
            onClick={handleConfirmAccept}
            className={`inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-lg border font-black text-[13px] uppercase tracking-wide text-white transition-all ${
              isRunning || !resolvedRecipe || vol <= 0 || siloInsufficient
                ? "bg-slate-800 border-slate-700 text-slate-500 cursor-not-allowed"
                : `${modeMeta.ctaClass} cursor-pointer`
            }`}
          >
            {batchingMode === "AUTO" ? <CheckCircle2 size={16} /> : <Play size={16} />}
            {modeMeta.ctaLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
