import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  Edit3,
  Layers,
  Pause,
  Play,
  RefreshCw,
  Send,
  Square,
  X,
} from 'lucide-react';
import type { TicketingUser } from '../../lib/ticketingAuthStore';
import {
  ProsesBongkarShipment,
  SEMEN_TARGET_TYPE_OPTIONS,
  SemenBongkarTargetType,
  SemenTankUnloadRecord,
  computeTankTiming,
  deriveCommandStatusFromSessions,
  ensureSixTankSessions,
  formatDurationCompact,
  formatLogistikNumber,
  formatMinutesRounded,
  formatSemenTargetLabel,
  formatStopwatchHHMMSS,
  formatTimeHHmmFromMs,
  generateLogistikId,
  getCommandStatusLabel,
  getLoadedTankSessions,
  getTankStatusLabel,
} from '../../lib/logistikMaterialStore';
import {
  isMaterialSyncElectronSupported,
  publishCementUnloadCommand,
  pullCementTankSessions,
  pushCementTankSession,
} from '../../lib/siteMaterialSyncService';
import { sanitizeIncomingTankSession, mergeIncomingTankSessions } from '../../lib/logistikMaterialStore';

interface SemenTankUnloadingSectionProps {
  currentUser: TicketingUser;
  shipment: ProsesBongkarShipment;
  allShipments: ProsesBongkarShipment[];
  onShipmentsChange: (next: ProsesBongkarShipment[]) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

function escapeHtml(raw: string | number | undefined | null): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildSemenTankSummaryPrintHtml(
  shipment: ProsesBongkarShipment,
  nowMs: number = Date.now()
): string {
  const allSessions = ensureSixTankSessions(shipment);
  const sessions = getLoadedTankSessions(allSessions);
  let totalKg = 0;
  let totalPauseMs = 0;
  let totalEffectiveMs = 0;

  const rowsHtml = sessions
    .map((s) => {
      const t = computeTankTiming(s, nowMs);
      totalKg += Number(s.volumeKg) || 0;
      totalPauseMs += t.totalPauseMillis;
      totalEffectiveMs += t.effectiveDurationMillis;
      const dest = s.targetType
        ? formatSemenTargetLabel({
            targetType: s.targetType,
            targetBp: s.targetBp,
            targetNomor: s.targetNomor,
          })
        : '-';
      const pauseDetails = (s.pauseLogs || [])
        .map((p) => {
          const pEnd = p.resumedAtMillis || (s.status === 'JEDA' ? nowMs : p.pausedAtMillis);
          const mins = Math.round(Math.max(0, pEnd - p.pausedAtMillis) / 60000);
          return `${formatTimeHHmmFromMs(p.pausedAtMillis)}–${
            p.resumedAtMillis ? formatTimeHHmmFromMs(p.resumedAtMillis) : 'berjalan'
          } (${mins} mnt): ${p.reason || '-'}`;
        })
        .join('; ');
      return `<tr>
        <td style="text-align:center;font-weight:700;">Tangki ${s.tankNumber}</td>
        <td style="text-align:center;">${escapeHtml(getTankStatusLabel(s.status))}</td>
        <td>${escapeHtml(dest)}</td>
        <td style="text-align:right;font-family:monospace;">${escapeHtml(formatLogistikNumber(s.volumeKg))} kg</td>
        <td>${escapeHtml(s.workerName || '-')}</td>
        <td style="text-align:center;font-family:monospace;">${escapeHtml(formatTimeHHmmFromMs(s.startedAtMillis))}</td>
        <td style="text-align:center;font-family:monospace;">${escapeHtml(formatTimeHHmmFromMs(s.finishedAtMillis))}</td>
        <td style="text-align:center;font-family:monospace;">${escapeHtml(s.startedAtMillis ? formatDurationCompact(t.grossDurationMillis) : '-')}</td>
        <td style="text-align:center;font-family:monospace;">${escapeHtml(s.startedAtMillis ? formatMinutesRounded(t.totalPauseMillis) : '-')}</td>
        <td style="text-align:center;font-family:monospace;font-weight:700;">${escapeHtml(s.startedAtMillis ? formatDurationCompact(t.effectiveDurationMillis) : '-')}</td>
        <td style="font-size:9.5px;">${escapeHtml(pauseDetails || '-')}</td>
      </tr>`;
    })
    .join('');

  return `<div class="extra-box">
    <div class="extra-title">Rangkuman Akhir Bongkar Semen (${sessions.length} Tangki Bermuatan) — Satuan kg</div>
    <table style="width:100%;border-collapse:collapse;">
      <thead>
        <tr>
          <th>Tangki</th>
          <th>Status</th>
          <th>Tujuan Bongkar</th>
          <th>Volume (kg)</th>
          <th>Petugas</th>
          <th>Mulai</th>
          <th>Selesai</th>
          <th>Durasi Kotor</th>
          <th>Total Jeda</th>
          <th>Waktu Efektif</th>
          <th>Catatan Kendala / Jeda</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
        <tr style="background:#e2e8f0;font-weight:800;">
          <td colspan="3" style="text-align:right;">TOTAL KESELURUHAN (${sessions.length} TANGKI)</td>
          <td style="text-align:right;font-family:monospace;">${escapeHtml(formatLogistikNumber(totalKg))} kg</td>
          <td colspan="4"></td>
          <td style="text-align:center;font-family:monospace;">${escapeHtml(formatMinutesRounded(totalPauseMs))}</td>
          <td style="text-align:center;font-family:monospace;">${escapeHtml(formatDurationCompact(totalEffectiveMs))}</td>
          <td></td>
        </tr>
      </tbody>
    </table>
  </div>`;
}

const STATUS_BADGE_CLASS: Record<SemenTankUnloadRecord['status'], string> = {
  MENUNGGU: 'bg-slate-800 border-slate-600 text-slate-300',
  BERJALAN: 'bg-cyan-500/20 border-cyan-400/70 text-cyan-200',
  JEDA: 'bg-amber-500/20 border-amber-400/70 text-amber-200',
  SELESAI: 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200',
};

export const SemenTankUnloadingSection: React.FC<SemenTankUnloadingSectionProps> = ({
  currentUser,
  shipment,
  allShipments,
  onShipmentsChange,
  onNotify,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isSendingCmd, setIsSendingCmd] = useState(false);
  const [isPulling, setIsPulling] = useState(false);

  // Modal Mulai / Ubah Tujuan (strict 1 tangki = 1 tujuan)
  const [configTank, setConfigTank] = useState<number | null>(null);
  const [configMode, setConfigMode] = useState<'START' | 'EDIT'>('START');
  const [cfgTargetType, setCfgTargetType] = useState<SemenBongkarTargetType>('BP');
  const [cfgTargetBp, setCfgTargetBp] = useState('BP#1');
  const [cfgTargetNomor, setCfgTargetNomor] = useState('1');
  const [cfgVolumeKg, setCfgVolumeKg] = useState('');
  const [cfgWorker, setCfgWorker] = useState('');
  const [cfgNotes, setCfgNotes] = useState('');

  // Modal Pause (wajib isi alasan kendala)
  const [pauseTank, setPauseTank] = useState<number | null>(null);
  const [pauseReason, setPauseReason] = useState('');

  // Modal Selesai (konfirmasi volume kg)
  const [finishTank, setFinishTank] = useState<number | null>(null);
  const [finishVolumeKg, setFinishVolumeKg] = useState('');
  const [finishNotes, setFinishNotes] = useState('');

  const [showEmptyTanks, setShowEmptyTanks] = useState(false);

  const sessions = ensureSixTankSessions(shipment);
  const loadedSessions = getLoadedTankSessions(sessions);
  const emptyTankCount = sessions.length - loadedSessions.length;
  const visibleSessions = showEmptyTanks ? sessions : loadedSessions;
  const hasActiveTimer = sessions.some((s) => s.status === 'BERJALAN' || s.status === 'JEDA');
  const electronSupported = isMaterialSyncElectronSupported();

  useEffect(() => {
    if (!hasActiveTimer) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [hasActiveTimer]);

  const commitSessionUpdate = (updatedSession: SemenTankUnloadRecord) => {
    const nextSessions = sessions.map((s) =>
      s.tankNumber === updatedSession.tankNumber ? updatedSession : s
    );
    const nextCmdStatus = deriveCommandStatusFromSessions(nextSessions, shipment.commandStatus);
    const nextShipments = allShipments.map((sh) =>
      sh.id === shipment.id
        ? {
            ...sh,
            tankSessions: nextSessions,
            commandStatus: nextCmdStatus,
            status: nextCmdStatus === 'SELESAI' ? 'SELESAI' : sh.status,
          }
        : sh
    );
    onShipmentsChange(nextShipments);
    if (electronSupported) {
      void pushCementTankSession(updatedSession);
    }
  };

  const handleSendCommand = async () => {
    setIsSendingCmd(true);
    const sentAt = new Date().toISOString();
    const nextCmdStatus =
      shipment.commandStatus === 'DIPROSES' || shipment.commandStatus === 'SELESAI'
        ? shipment.commandStatus
        : 'TERKIRIM';
    const updatedShipment: ProsesBongkarShipment = {
      ...shipment,
      commandStatus: nextCmdStatus,
      commandSentAt: sentAt,
      commandSentBy: currentUser.fullName,
      tankSessions: sessions,
    };

    const nextShipments = allShipments.map((sh) =>
      sh.id === shipment.id ? updatedShipment : sh
    );
    onShipmentsChange(nextShipments);

    if (!electronSupported) {
      setIsSendingCmd(false);
      onNotify(
        'success',
        'Perintah bongkar ditandai TERKIRIM secara lokal. Buka di aplikasi Desktop (.exe) agar otomatis terkirim ke Cloud Firestore & Wi-Fi LAN Android.'
      );
      return;
    }

    const res = await publishCementUnloadCommand(updatedShipment, currentUser.fullName);
    setIsSendingCmd(false);
    if (res.cloudOk && res.lanOk) {
      onNotify('success', 'Perintah bongkar berhasil dikirim ke Cloud Firestore & Wi-Fi LAN (Petugas Bongkar Semen).');
    } else if (res.cloudOk) {
      onNotify('success', 'Perintah bongkar berhasil dikirim ke Cloud Firestore untuk Petugas Bongkar Semen.');
    } else if (res.lanOk) {
      onNotify(
        'success',
        'Perintah bongkar aktif di server Wi-Fi LAN untuk Android. Cloud Firestore dilewati/belum terhubung.'
      );
    } else {
      onNotify(
        'error',
        `Gagal mengirim perintah ke jaringan: ${res.cloudError || 'Cloud Firestore & LAN belum aktif.'}`
      );
    }
  };

  const handlePullUpdates = async () => {
    if (!electronSupported) {
      onNotify('error', 'Sinkronisasi langsung membutuhkan aplikasi Desktop FRP Admin Ticketing (.exe).');
      return;
    }
    setIsPulling(true);
    const res = await pullCementTankSessions({
      branchSlug: shipment.branchSlug,
      commandId: shipment.id,
    });
    setIsPulling(false);

    if (!res.ok) {
      onNotify('error', `Gagal menarik update dari petugas: ${res.cloudError || 'Error jaringan'}`);
      return;
    }
    const parsed = (res.sessions || [])
      .map((raw) => sanitizeIncomingTankSession(raw))
      .filter((s): s is SemenTankUnloadRecord => s !== null);
    const { nextShipments, updatedCount } = mergeIncomingTankSessions(allShipments, parsed);
    if (updatedCount > 0) {
      onShipmentsChange(nextShipments);
      onNotify('success', `${updatedCount} update tangki dari Petugas Bongkar Semen berhasil disinkronkan.`);
    } else {
      onNotify(
        'success',
        `Data sudah terbaru (LAN: ${res.lanCount}, Cloud: ${res.cloudCount}${
          res.cloudError ? ` • Note: ${res.cloudError}` : ''
        }).`
      );
    }
  };

  const openStartOrEditModal = (session: SemenTankUnloadRecord, mode: 'START' | 'EDIT') => {
    setConfigTank(session.tankNumber);
    setConfigMode(mode);
    setCfgTargetType(session.targetType || 'BP');
    setCfgTargetBp(session.targetBp || 'BP#1');
    setCfgTargetNomor(session.targetNomor || '1');
    setCfgVolumeKg(session.volumeKg > 0 ? String(Math.round(session.volumeKg)) : '');
    setCfgWorker(session.workerName || '');
    setCfgNotes(session.notes || '');
  };

  const handleSaveConfigModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (configTank === null) return;
    const targetSession = sessions.find((s) => s.tankNumber === configTank);
    if (!targetSession) return;

    if (!cfgTargetNomor.trim()) {
      onNotify(
        'error',
        cfgTargetType === 'BP'
          ? 'Nomor Silo BP wajib diisi.'
          : cfgTargetType === 'BUFFER_SILO'
          ? 'Nomor Buffer Silo wajib diisi.'
          : 'Nomor Kapsul Duduk wajib diisi.'
      );
      return;
    }
    const volKg = parseFloat(cfgVolumeKg.trim().replace(',', '.'));
    if (!Number.isFinite(volKg) || volKg < 0) {
      onNotify('error', 'Volume (kg) tidak valid.');
      return;
    }
    const now = Date.now();
    const updated: SemenTankUnloadRecord = {
      ...targetSession,
      targetType: cfgTargetType,
      targetBp: cfgTargetType === 'BP' ? cfgTargetBp.trim() || 'BP#1' : undefined,
      targetNomor: cfgTargetNomor.trim(),
      volumeKg: Math.round(volKg),
      workerName: cfgWorker.trim() || targetSession.workerName || currentUser.fullName,
      notes: cfgNotes.trim(),
      updatedAtMillis: now,
      ...(configMode === 'START' && targetSession.status === 'MENUNGGU'
        ? {
            status: 'BERJALAN',
            startedAtMillis: now,
            finishedAtMillis: null,
          }
        : {}),
    };
    commitSessionUpdate(updated);
    setConfigTank(null);
    onNotify(
      'success',
      configMode === 'START'
        ? `Bongkar Tangki ${configTank} → ${formatSemenTargetLabel(updated)} dimulai.`
        : `Data Tangki ${configTank} diperbarui.`
    );
  };

  const handleConfirmPause = (e: React.FormEvent) => {
    e.preventDefault();
    if (pauseTank === null) return;
    const cleanReason = pauseReason.trim();
    if (!cleanReason) {
      onNotify('error', 'Alasan / keterangan jeda WAJIB diisi saat menekan Pause.');
      return;
    }
    const targetSession = sessions.find((s) => s.tankNumber === pauseTank);
    if (!targetSession || targetSession.status !== 'BERJALAN') return;
    const now = Date.now();
    const updated: SemenTankUnloadRecord = {
      ...targetSession,
      status: 'JEDA',
      pauseLogs: [
        ...(targetSession.pauseLogs || []),
        {
          id: generateLogistikId('JEDA'),
          pausedAtMillis: now,
          resumedAtMillis: null,
          reason: cleanReason,
        },
      ],
      updatedAtMillis: now,
    };
    const timing = computeTankTiming(updated, now);
    updated.totalPauseMillis = timing.totalPauseMillis;
    updated.grossDurationMillis = timing.grossDurationMillis;
    updated.effectiveDurationMillis = timing.effectiveDurationMillis;
    commitSessionUpdate(updated);
    setPauseTank(null);
    setPauseReason('');
    onNotify('success', `Tangki ${pauseTank} dijeda: "${cleanReason}".`);
  };

  const handleResumeTank = (session: SemenTankUnloadRecord) => {
    if (session.status !== 'JEDA') return;
    const now = Date.now();
    const nextLogs = (session.pauseLogs || []).map((log, idx, arr) =>
      log.resumedAtMillis === null && idx === arr.length - 1
        ? { ...log, resumedAtMillis: now }
        : log.resumedAtMillis === null
        ? { ...log, resumedAtMillis: now }
        : log
    );
    const updated: SemenTankUnloadRecord = {
      ...session,
      status: 'BERJALAN',
      pauseLogs: nextLogs,
      updatedAtMillis: now,
    };
    const timing = computeTankTiming(updated, now);
    updated.totalPauseMillis = timing.totalPauseMillis;
    updated.grossDurationMillis = timing.grossDurationMillis;
    updated.effectiveDurationMillis = timing.effectiveDurationMillis;
    commitSessionUpdate(updated);
    onNotify('success', `Bongkar Tangki ${session.tankNumber} dilanjutkan.`);
  };

  const handleConfirmFinish = (e: React.FormEvent) => {
    e.preventDefault();
    if (finishTank === null) return;
    const targetSession = sessions.find((s) => s.tankNumber === finishTank);
    if (!targetSession) return;
    const volKg = parseFloat(finishVolumeKg.trim().replace(',', '.'));
    if (!Number.isFinite(volKg) || volKg < 0) {
      onNotify('error', 'Volume akhir (kg) tidak valid.');
      return;
    }
    const now = Date.now();
    const closedLogs = (targetSession.pauseLogs || []).map((log) =>
      log.resumedAtMillis === null ? { ...log, resumedAtMillis: now } : log
    );
    const updated: SemenTankUnloadRecord = {
      ...targetSession,
      status: 'SELESAI',
      volumeKg: Math.round(volKg),
      notes: finishNotes.trim(),
      finishedAtMillis: now,
      pauseLogs: closedLogs,
      updatedAtMillis: now,
    };
    const timing = computeTankTiming(updated, now);
    updated.totalPauseMillis = timing.totalPauseMillis;
    updated.grossDurationMillis = timing.grossDurationMillis;
    updated.effectiveDurationMillis = timing.effectiveDurationMillis;
    commitSessionUpdate(updated);
    setFinishTank(null);
    onNotify(
      'success',
      `Tangki ${finishTank} SELESAI. Waktu efektif: ${formatDurationCompact(timing.effectiveDurationMillis)}.`
    );
  };

  // Ringkasan total tangki bermuatan
  const summaryTotals = loadedSessions.reduce(
    (acc, s) => {
      const t = computeTankTiming(s, nowMs);
      acc.volumeKg += Number(s.volumeKg) || 0;
      acc.pauseMs += t.totalPauseMillis;
      acc.grossMs += t.grossDurationMillis;
      acc.effectiveMs += t.effectiveDurationMillis;
      if (s.status === 'SELESAI') acc.doneCount += 1;
      if (s.status === 'BERJALAN') acc.runningCount += 1;
      if (s.status === 'JEDA') acc.pausedCount += 1;
      return acc;
    },
    { volumeKg: 0, pauseMs: 0, grossMs: 0, effectiveMs: 0, doneCount: 0, runningCount: 0, pausedCount: 0 }
  );

  return (
    <div className="space-y-4">
      {/* Banner Perintah Bongkar ke Android Petugas Bongkar Semen */}
      <div className="rounded-xl bg-gradient-to-r from-cyan-950/60 via-[#0b1222] to-slate-900 border border-cyan-500/45 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Bell className="w-4 h-4 text-cyan-400" />
            <h4 className="text-xs md:text-sm font-black uppercase tracking-wider text-cyan-100">
              Perintah Bongkar ke Aplikasi Petugas Bongkar Semen
            </h4>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                shipment.commandStatus === 'SELESAI'
                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                  : shipment.commandStatus === 'DIPROSES'
                  ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                  : shipment.commandStatus === 'TERKIRIM'
                  ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                  : 'bg-slate-800 border-slate-600 text-slate-300'
              }`}
            >
              {getCommandStatusLabel(shipment.commandStatus)}
            </span>
            <span className="px-2 py-0.5 rounded bg-slate-950 border border-cyan-500/35 text-[10px] font-mono text-cyan-300">
              Aturan: 1 Tangki = 1 Tujuan
            </span>
          </div>
          <p className="text-[11px] text-slate-400">
            Begitu perintah dikirim, petugas bongkar semen menerima notifikasi di Android, mengisi tujuan tiap tangki, serta mencatat waktu{' '}
            <strong className="text-slate-200">Mulai → Pause (wajib keterangan) → Lanjut → Selesai</strong>. Data otomatis masuk ke sini.
            {shipment.commandSentAt && (
              <span className="ml-1 font-mono text-cyan-300">
                (Dikirim: {new Date(shipment.commandSentAt).toLocaleString('id-ID')})
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isPulling}
            onClick={handlePullUpdates}
            className="h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-600 text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isPulling ? 'animate-spin' : ''}`} />
            <span>Tarik Update Lapangan</span>
          </button>
          <button
            type="button"
            disabled={isSendingCmd}
            onClick={handleSendCommand}
            className="h-9 px-4 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 border border-cyan-300/70 text-slate-950 text-xs font-black uppercase inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>
              {isSendingCmd
                ? 'Mengirim...'
                : shipment.commandSentAt
                ? 'Kirim Ulang Perintah'
                : 'Kirim Perintah Bongkar'}
            </span>
          </button>
        </div>
      </div>

      {/* Info filter tangki kosong */}
      {emptyTankCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-lg bg-slate-900/80 border border-slate-700/80 text-[11px]">
          <span className="text-slate-300">
            Menampilkan <strong className="text-cyan-300">{loadedSessions.length} tangki bermuatan</strong>
            {!showEmptyTanks && (
              <>
                {' '}• <span className="text-slate-400">{emptyTankCount} tangki kosong (0 kg) disembunyikan</span>
              </>
            )}
          </span>
          <button
            type="button"
            onClick={() => setShowEmptyTanks((prev) => !prev)}
            className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-bold cursor-pointer"
          >
            {showEmptyTanks ? 'Sembunyikan Tangki Kosong' : `Tampilkan Semua (${sessions.length})`}
          </button>
        </div>
      )}

      {/* Grid Tangki Bermuatan (1 Tangki = 1 Tujuan) */}
      <div
        className={`grid gap-3.5 ${
          visibleSessions.length === 1
            ? 'grid-cols-1 max-w-xl'
            : visibleSessions.length === 2
            ? 'grid-cols-1 md:grid-cols-2'
            : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
        }`}
      >
        {visibleSessions.map((s) => {
          const timing = computeTankTiming(s, nowMs);
          const hasDest = Boolean(s.targetType && s.targetNomor);
          const destLabel = hasDest
            ? formatSemenTargetLabel({
                targetType: s.targetType,
                targetBp: s.targetBp,
                targetNomor: s.targetNomor,
              })
            : 'Belum dipilih petugas';
          return (
            <div
              key={s.tankNumber}
              className={`rounded-xl border p-4 space-y-3 transition-colors ${
                s.status === 'BERJALAN'
                  ? 'bg-cyan-950/20 border-cyan-400/70'
                  : s.status === 'JEDA'
                  ? 'bg-amber-950/20 border-amber-400/70'
                  : s.status === 'SELESAI'
                  ? 'bg-emerald-950/15 border-emerald-500/50'
                  : 'bg-[#0b1222] border-slate-800'
              }`}
            >
              {/* Card Header */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-lg bg-slate-950 border border-cyan-500/40 flex items-center justify-center font-mono text-sm font-black text-cyan-300">
                    T{s.tankNumber}
                  </div>
                  <div>
                    <div className="text-xs font-black uppercase text-white">
                      Tangki {s.tankNumber}
                    </div>
                    <div className="font-mono text-[11px] font-bold text-slate-300">
                      {formatLogistikNumber(s.volumeKg)} kg
                    </div>
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                    STATUS_BADGE_CLASS[s.status]
                  }`}
                >
                  {getTankStatusLabel(s.status)}
                </span>
              </div>

              {/* Tujuan (1 Tangki = 1 Tujuan) & Petugas */}
              <div className="rounded-lg bg-slate-950/80 border border-slate-800 px-3 py-2 space-y-1 text-[11.5px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Tujuan (1 Tujuan):</span>
                  <span className={`font-bold ${hasDest ? 'text-emerald-300' : 'text-slate-500'}`}>
                    {destLabel}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Petugas:</span>
                  <span className="text-slate-200 font-semibold truncate max-w-[170px]">
                    {s.workerName || '-'}
                  </span>
                </div>
              </div>

              {/* Live Timer & Jam Mulai / Selesai / Jeda */}
              <div className="grid grid-cols-3 gap-2 text-center font-mono">
                <div className="rounded-lg bg-slate-950/70 border border-slate-800 py-1.5 px-1">
                  <div className="text-[9.5px] text-slate-400 uppercase">Mulai</div>
                  <div className="text-xs font-bold text-white">
                    {formatTimeHHmmFromMs(s.startedAtMillis)}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-950/70 border border-slate-800 py-1.5 px-1">
                  <div className="text-[9.5px] text-slate-400 uppercase">Selesai</div>
                  <div className="text-xs font-bold text-white">
                    {formatTimeHHmmFromMs(s.finishedAtMillis)}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-950/70 border border-slate-800 py-1.5 px-1">
                  <div className="text-[9.5px] text-amber-300 uppercase">Jeda</div>
                  <div className="text-xs font-bold text-amber-200">
                    {s.startedAtMillis ? formatMinutesRounded(timing.totalPauseMillis) : '-'}
                  </div>
                </div>
              </div>

              {/* Waktu Efektif */}
              <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-900/90 border border-slate-700/80">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-300">
                  <Clock className="w-3.5 h-3.5 text-cyan-400" />
                  Waktu Efektif
                </span>
                <span className="font-mono text-sm font-black text-cyan-200">
                  {s.startedAtMillis ? formatStopwatchHHMMSS(timing.effectiveDurationMillis) : '00:00:00'}
                </span>
              </div>

              {/* Active Pause Reason Banner */}
              {s.status === 'JEDA' && timing.activePauseReason && (
                <div className="rounded-lg bg-amber-500/15 border border-amber-400/50 px-3 py-2 text-[11px] text-amber-100 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-black uppercase text-[10px] text-amber-300">
                      Sedang Jeda / Kendala
                    </div>
                    <div>{timing.activePauseReason}</div>
                  </div>
                </div>
              )}

              {/* Riwayat kendala ringkas */}
              {s.pauseLogs && s.pauseLogs.length > 0 && s.status !== 'JEDA' && (
                <div className="text-[10.5px] text-slate-400 font-mono">
                  {s.pauseLogs.length}× jeda tercatat ({formatMinutesRounded(timing.totalPauseMillis)})
                </div>
              )}

              {/* Kontrol Timer (juga bisa digunakan sebagai input cadangan oleh Logistik) */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {s.status === 'MENUNGGU' && (
                  <button
                    type="button"
                    onClick={() => openStartOrEditModal(s, 'START')}
                    className="flex-1 h-8 px-3 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-slate-950 text-[11px] font-black uppercase inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Mulai
                  </button>
                )}
                {s.status === 'BERJALAN' && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setPauseTank(s.tankNumber);
                        setPauseReason('');
                      }}
                      className="flex-1 h-8 px-2.5 rounded-lg bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/60 text-amber-100 text-[11px] font-black uppercase inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Pause className="w-3.5 h-3.5" />
                      Pause
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFinishTank(s.tankNumber);
                        setFinishVolumeKg(s.volumeKg > 0 ? String(Math.round(s.volumeKg)) : '');
                        setFinishNotes(s.notes || '');
                      }}
                      className="flex-1 h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black uppercase inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Square className="w-3 h-3" />
                      Selesai
                    </button>
                  </>
                )}
                {s.status === 'JEDA' && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleResumeTank(s)}
                      className="flex-1 h-8 px-2.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-slate-950 text-[11px] font-black uppercase inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Lanjut
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFinishTank(s.tankNumber);
                        setFinishVolumeKg(s.volumeKg > 0 ? String(Math.round(s.volumeKg)) : '');
                        setFinishNotes(s.notes || '');
                      }}
                      className="flex-1 h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black uppercase inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Square className="w-3 h-3" />
                      Selesai
                    </button>
                  </>
                )}
                {s.status === 'SELESAI' && (
                  <span className="flex-1 inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Selesai Bongkar
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => openStartOrEditModal(s, 'EDIT')}
                  title="Ubah tujuan / volume / petugas tangki"
                  className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Tabel Rangkuman Akhir Seluruh Tangki */}
      <section className="rounded-xl bg-[#0b1222] border border-slate-800 overflow-hidden">
        <div className="px-5 py-3 bg-slate-900/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-cyan-400" />
            <h4 className="text-xs font-black uppercase tracking-wider text-white">
              Rangkuman Akhir Tangki Bermuatan ({loadedSessions.length} Tangki)
            </h4>
          </div>
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
            <span className="text-emerald-300 font-bold">
              Selesai: {summaryTotals.doneCount}/{loadedSessions.length}
            </span>
            {summaryTotals.runningCount > 0 && (
              <span className="text-cyan-300">Berjalan: {summaryTotals.runningCount}</span>
            )}
            {summaryTotals.pausedCount > 0 && (
              <span className="text-amber-300">Jeda: {summaryTotals.pausedCount}</span>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-[#0f1a30] text-[10.5px] font-black uppercase tracking-wider text-slate-300 border-b border-slate-700/90">
                <th className="px-3 py-2.5 text-center">Tangki</th>
                <th className="px-3 py-2.5 text-center">Status</th>
                <th className="px-3 py-2.5 text-left">Tujuan Bongkar</th>
                <th className="px-3 py-2.5 text-right">Volume (kg)</th>
                <th className="px-3 py-2.5 text-left">Petugas</th>
                <th className="px-3 py-2.5 text-center">Mulai</th>
                <th className="px-3 py-2.5 text-center">Selesai</th>
                <th className="px-3 py-2.5 text-center">Durasi Kotor</th>
                <th className="px-3 py-2.5 text-center">Jeda (menit)</th>
                <th className="px-3 py-2.5 text-center">Waktu Efektif</th>
                <th className="px-3 py-2.5 text-left">Rincian Kendala / Jeda</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {visibleSessions.map((s) => {
                const t = computeTankTiming(s, nowMs);
                const dest =
                  s.targetType && s.targetNomor
                    ? formatSemenTargetLabel({
                        targetType: s.targetType,
                        targetBp: s.targetBp,
                        targetNomor: s.targetNomor,
                      })
                    : '-';
                return (
                  <tr key={s.tankNumber} className="hover:bg-slate-900/50 transition-colors">
                    <td className="px-3 py-2.5 text-center font-mono font-black text-cyan-300 whitespace-nowrap">
                      Tangki {s.tankNumber}
                    </td>
                    <td className="px-3 py-2.5 text-center whitespace-nowrap">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                          STATUS_BADGE_CLASS[s.status]
                        }`}
                      >
                        {getTankStatusLabel(s.status)}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-bold text-emerald-200 whitespace-nowrap">{dest}</td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold text-white whitespace-nowrap">
                      {formatLogistikNumber(s.volumeKg)}
                    </td>
                    <td className="px-3 py-2.5 text-slate-200 whitespace-nowrap">{s.workerName || '-'}</td>
                    <td className="px-3 py-2.5 text-center font-mono text-slate-200 whitespace-nowrap">
                      {formatTimeHHmmFromMs(s.startedAtMillis)}
                    </td>
                    <td className="px-3 py-2.5 text-center font-mono text-slate-200 whitespace-nowrap">
                      {formatTimeHHmmFromMs(s.finishedAtMillis)}
                    </td>
                    <td className="px-3 py-2.5 text-center font-mono text-slate-300 whitespace-nowrap">
                      {s.startedAtMillis ? formatDurationCompact(t.grossDurationMillis) : '-'}
                    </td>
                    <td className="px-3 py-2.5 text-center font-mono font-bold text-amber-300 whitespace-nowrap">
                      {s.startedAtMillis ? formatMinutesRounded(t.totalPauseMillis) : '-'}
                    </td>
                    <td className="px-3 py-2.5 text-center font-mono font-black text-cyan-200 whitespace-nowrap">
                      {s.startedAtMillis ? formatDurationCompact(t.effectiveDurationMillis) : '-'}
                    </td>
                    <td className="px-3 py-2.5 text-[11px] text-slate-300 max-w-[280px]">
                      {s.pauseLogs && s.pauseLogs.length > 0 ? (
                        <ul className="space-y-0.5">
                          {s.pauseLogs.map((p) => {
                            const pEnd =
                              p.resumedAtMillis || (s.status === 'JEDA' ? nowMs : p.pausedAtMillis);
                            const mins = Math.round(Math.max(0, pEnd - p.pausedAtMillis) / 60000);
                            return (
                              <li key={p.id} className="font-mono">
                                <span className="text-amber-300">
                                  {formatTimeHHmmFromMs(p.pausedAtMillis)}–
                                  {p.resumedAtMillis ? formatTimeHHmmFromMs(p.resumedAtMillis) : '...'} ({mins} mnt):
                                </span>{' '}
                                <span className="font-sans text-slate-200">{p.reason}</span>
                              </li>
                            );
                          })}
                        </ul>
                      ) : (
                        <span className="text-slate-500">-</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-slate-900 border-t border-slate-700 font-mono text-xs font-black">
                <td colSpan={3} className="px-3 py-2.5 text-right text-slate-300 uppercase">
                  Total Keseluruhan ({loadedSessions.length} Tangki Bermuatan)
                </td>
                <td className="px-3 py-2.5 text-right text-white">
                  {formatLogistikNumber(summaryTotals.volumeKg)} kg
                </td>
                <td colSpan={3} />
                <td className="px-3 py-2.5 text-center text-slate-300">
                  {formatDurationCompact(summaryTotals.grossMs)}
                </td>
                <td className="px-3 py-2.5 text-center text-amber-300">
                  {formatMinutesRounded(summaryTotals.pauseMs)}
                </td>
                <td className="px-3 py-2.5 text-center text-cyan-200">
                  {formatDurationCompact(summaryTotals.effectiveMs)}
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* Modal Mulai / Edit Tujuan Tangki (Strict 1 Tangki = 1 Tujuan) */}
      {configTank !== null && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-[#0b1222] border border-cyan-500/50 shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
              <h4 className="text-xs font-black uppercase tracking-wider text-cyan-200">
                {configMode === 'START'
                  ? `Mulai Bongkar Tangki ${configTank} (1 Tujuan)`
                  : `Ubah Data Tangki ${configTank}`}
              </h4>
              <button
                type="button"
                onClick={() => setConfigTank(null)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveConfigModal} className="p-5 space-y-3.5">
              <div className="space-y-1">
                <label className="block text-[11px] font-black uppercase text-cyan-200">
                  Tujuan Bongkar <span className="text-rose-400">*</span>
                </label>
                <select
                  value={cfgTargetType}
                  onChange={(e) => setCfgTargetType(e.target.value as SemenBongkarTargetType)}
                  className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 px-3 text-xs font-bold text-white outline-none"
                >
                  {SEMEN_TARGET_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              {cfgTargetType === 'BP' && (
                <div className="space-y-1">
                  <label className="block text-[11px] font-black uppercase text-cyan-200">
                    Nama Batching Plant (BP)
                  </label>
                  <input
                    type="text"
                    value={cfgTargetBp}
                    onChange={(e) => setCfgTargetBp(e.target.value)}
                    placeholder="Contoh: BP#1, BP#2, BP#3"
                    className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 px-3 text-xs font-bold text-white outline-none"
                  />
                </div>
              )}
              <div className="space-y-1">
                <label className="block text-[11px] font-black uppercase text-cyan-200">
                  {cfgTargetType === 'BP'
                    ? 'Nomor Silo BP'
                    : cfgTargetType === 'BUFFER_SILO'
                    ? 'Nomor Buffer Silo'
                    : 'Nomor Kapsul Duduk'}{' '}
                  <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  value={cfgTargetNomor}
                  onChange={(e) => setCfgTargetNomor(e.target.value)}
                  placeholder="Contoh: 1, 2, 3"
                  className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 px-3 text-xs font-mono font-bold text-white outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-black uppercase text-slate-300">
                  Volume Muatan Tangki {configTank} (kg)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={cfgVolumeKg}
                  onChange={(e) => setCfgVolumeKg(e.target.value)}
                  placeholder="Contoh: 35000"
                  className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 px-3 text-xs font-mono font-bold text-white outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-black uppercase text-slate-300">
                  Nama Petugas Bongkar
                </label>
                <input
                  type="text"
                  value={cfgWorker}
                  onChange={(e) => setCfgWorker(e.target.value)}
                  placeholder="Nama petugas lapangan"
                  className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 px-3 text-xs text-white outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-black uppercase text-slate-300">
                  Catatan (Opsional)
                </label>
                <input
                  type="text"
                  value={cfgNotes}
                  onChange={(e) => setCfgNotes(e.target.value)}
                  placeholder="Catatan tambahan"
                  className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 px-3 text-xs text-white outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfigTank(null)}
                  className="h-9 px-3.5 rounded-lg bg-slate-800 text-slate-200 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-slate-950 text-xs font-black uppercase cursor-pointer"
                >
                  {configMode === 'START' ? 'Mulai Sekarang' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Pause (Wajib Isi Keterangan Kendala) */}
      {pauseTank !== null && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-[#0b1222] border border-amber-400/60 shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
              <h4 className="text-xs font-black uppercase tracking-wider text-amber-200">
                Pause Bongkar Tangki {pauseTank} — Wajib Isi Kendala
              </h4>
              <button
                type="button"
                onClick={() => setPauseTank(null)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmPause} className="p-5 space-y-3.5">
              <p className="text-[11.5px] text-slate-300">
                Timer efektif akan dihentikan sementara sampai tombol <strong className="text-cyan-300">Lanjut</strong> ditekan.
              </p>
              <div className="space-y-1">
                <label className="block text-[11px] font-black uppercase text-amber-200">
                  Keterangan / Alasan Kendala <span className="text-rose-400">*</span>
                </label>
                <textarea
                  rows={3}
                  autoFocus
                  value={pauseReason}
                  onChange={(e) => setPauseReason(e.target.value)}
                  placeholder="Contoh: Perbaikan selang angin kompressor bocor"
                  className="w-full rounded-lg bg-slate-950 border border-amber-500/50 focus:border-amber-300 p-3 text-xs text-white outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPauseTank(null)}
                  className="h-9 px-3.5 rounded-lg bg-slate-800 text-slate-200 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black uppercase cursor-pointer"
                >
                  Jeda Sekarang
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Selesai */}
      {finishTank !== null && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-[#0b1222] border border-emerald-400/60 shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
              <h4 className="text-xs font-black uppercase tracking-wider text-emerald-200">
                Konfirmasi Selesai Bongkar Tangki {finishTank}
              </h4>
              <button
                type="button"
                onClick={() => setFinishTank(null)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmFinish} className="p-5 space-y-3.5">
              <p className="text-[11.5px] text-slate-300">
                Pastikan Tangki {finishTank} sudah kosong. Jam selesai dan waktu efektif akan dikunci.
              </p>
              <div className="space-y-1">
                <label className="block text-[11px] font-black uppercase text-emerald-200">
                  Total Volume Dibongkar (kg) <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={finishVolumeKg}
                  onChange={(e) => setFinishVolumeKg(e.target.value)}
                  className="w-full h-10 rounded-lg bg-slate-950 border border-emerald-500/50 px-3 text-xs font-mono font-bold text-white outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-black uppercase text-slate-300">
                  Catatan Akhir (Opsional)
                </label>
                <input
                  type="text"
                  value={finishNotes}
                  onChange={(e) => setFinishNotes(e.target.value)}
                  placeholder="Contoh: Tangki bersih & kosong"
                  className="w-full h-10 rounded-lg bg-slate-950 border border-slate-700 px-3 text-xs text-white outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setFinishTank(null)}
                  className="h-9 px-3.5 rounded-lg bg-slate-800 text-slate-200 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase cursor-pointer"
                >
                  Konfirmasi Selesai
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
