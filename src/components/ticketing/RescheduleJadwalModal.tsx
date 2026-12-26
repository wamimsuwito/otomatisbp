import React, { useEffect, useState } from 'react';
import { AlertTriangle, CalendarArrowUp, Check, X } from 'lucide-react';
import {
  JadwalGroup,
  JadwalHariIniRow,
  formatDateIdShort,
  getTodayOperationalDate,
  shiftIsoDate,
} from '../../lib/ticketingStore';

interface RescheduleJadwalModalProps {
  row: JadwalHariIniRow | null;
  realisasiVolume: number;
  groups: JadwalGroup[];
  onClose: () => void;
  onConfirm: (params: {
    sourceRow: JadwalHariIniRow;
    targetDate: string;
    targetGroupId: string;
    movedVolume: string;
    reason: string;
    isPartial: boolean;
  }) => void;
}

export const RescheduleJadwalModal: React.FC<RescheduleJadwalModalProps> = ({
  row,
  realisasiVolume,
  groups,
  onClose,
  onConfirm,
}) => {
  const [targetDate, setTargetDate] = useState<string>('');
  const [targetGroupId, setTargetGroupId] = useState<string>('');
  const [movedVolume, setMovedVolume] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!row) return;
    const today = getTodayOperationalDate();
    // Jika jadwal berasal dari tanggal lampau, sarankan Hari Ini; jika jadwal hari ini, sarankan Besok (+1)
    const defaultTarget =
      row.scheduleDate < today ? today : shiftIsoDate(row.scheduleDate, 1);
    const reqVol = parseFloat(row.volume) || 0;
    const remaining = Math.max(0, Math.round((reqVol - realisasiVolume) * 10) / 10);

    setTargetDate(defaultTarget);
    setTargetGroupId(row.groupId);
    setMovedVolume(remaining > 0 ? String(remaining) : row.volume || '');
    setReason('');
    setErrorMsg(null);
  }, [row, realisasiVolume]);

  if (!row) return null;

  const today = getTodayOperationalDate();
  const reqVol = parseFloat(row.volume) || 0;
  const isPartial = realisasiVolume > 0 && realisasiVolume < reqVol;
  const sourceGroupName = groups.find((g) => g.id === row.groupId)?.name || 'Jadwal 1';

  const handleSubmit = () => {
    if (!targetDate) {
      setErrorMsg('Pilih tanggal tujuan pemindahan jadwal.');
      return;
    }
    if (targetDate === row.scheduleDate) {
      setErrorMsg(
        `Tanggal tujuan harus berbeda dari tanggal jadwal asal (${formatDateIdShort(row.scheduleDate)}).`
      );
      return;
    }
    const volNum = parseFloat(movedVolume);
    if (!Number.isFinite(volNum) || volNum <= 0) {
      setErrorMsg('Volume yang dipindahkan harus lebih besar dari 0 m³.');
      return;
    }

    onConfirm({
      sourceRow: row,
      targetDate,
      targetGroupId: targetGroupId || row.groupId,
      movedVolume: String(Math.round(volNum * 10) / 10),
      reason: reason.trim(),
      isPartial,
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-[#0d1629] border border-amber-500/50 rounded-xl shadow-2xl overflow-hidden">
        {/* HEADER */}
        <div className="px-5 py-3.5 bg-amber-950/40 border-b border-amber-500/30 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <CalendarArrowUp className="w-5 h-5 text-amber-300 shrink-0" />
            <div>
              <h3 className="text-sm font-black uppercase tracking-wide text-white">
                Pindahkan Jadwal ke Tanggal Lain
              </h3>
              <p className="text-[11px] text-amber-200/80">
                Jadwal tanggal asal tetap tersimpan sebagai arsip beserta keterangan tanggal tujuan
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white cursor-pointer"
            aria-label="Tutup modal pindah tanggal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* BODY */}
        <div className="p-5 space-y-4 text-xs text-slate-200">
          {/* Ringkasan Jadwal Asal */}
          <div className="bg-slate-950/90 border border-slate-800 rounded-lg p-3 space-y-1.5 font-mono text-[11px]">
            <div className="flex justify-between gap-2">
              <span className="text-slate-400">Tanggal Asal / Proyek:</span>
              <span className="font-bold text-cyan-300">
                {formatDateIdShort(row.scheduleDate)} • {sourceGroupName} (#{row.noUrut})
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-400">Pelanggan / Mutu:</span>
              <span className="font-bold text-amber-300">
                {row.pelanggan || '-'} • {row.mutuBeton || '-'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-400">Lokasi:</span>
              <span className="font-bold text-white text-right">{row.lokasi || '-'}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-400">Request / Realisasi:</span>
              <span className="font-bold text-emerald-300">
                {reqVol} m³ / {realisasiVolume.toFixed(1)} m³
                {isPartial && (
                  <span className="text-amber-300 ml-1">
                    (Sisa {Math.max(0, Math.round((reqVol - realisasiVolume) * 10) / 10)} m³)
                  </span>
                )}
              </span>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-md bg-red-950/80 border border-red-500/60 px-3 py-2 text-xs text-red-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Pilih Tanggal Tujuan + Tombol Cepat */}
          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1.5">
              Pindahkan ke Tanggal:
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={targetDate}
                onChange={(e) => {
                  setTargetDate(e.target.value);
                  setErrorMsg(null);
                }}
                className="bg-slate-950 border border-cyan-500/60 focus:border-cyan-400 rounded-md px-3 py-1.5 font-mono font-bold text-white outline-none"
              />
              <div className="flex items-center gap-1 flex-wrap">
                {[
                  { label: 'Hari Ini', date: today },
                  { label: 'Besok', date: shiftIsoDate(today, 1) },
                  { label: '+2 Hari', date: shiftIsoDate(today, 2) },
                  { label: '+3 Hari', date: shiftIsoDate(today, 3) },
                ]
                  .filter((opt) => opt.date !== row.scheduleDate)
                  .map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => {
                        setTargetDate(opt.date);
                        setErrorMsg(null);
                      }}
                      className={`px-2 py-1 rounded text-[11px] font-bold border cursor-pointer transition-colors ${
                        targetDate === opt.date
                          ? 'bg-cyan-600 text-white border-cyan-400'
                          : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-cyan-500/50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
              </div>
            </div>
          </div>

          {/* Grup Tujuan & Volume */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">
                Proyek Tujuan:
              </label>
              <select
                value={targetGroupId}
                onChange={(e) => setTargetGroupId(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-md px-2.5 py-1.5 font-bold text-cyan-200 outline-none"
              >
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">
                Volume Request Dipindah (m³):
              </label>
              <input
                type="number"
                min={0.5}
                step="0.5"
                value={movedVolume}
                onChange={(e) => {
                  setMovedVolume(e.target.value);
                  setErrorMsg(null);
                }}
                className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-md px-2.5 py-1.5 font-mono font-bold text-white text-right outline-none"
              />
            </div>
          </div>

          {/* Alasan Penundaan (opsional) */}
          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">
              Alasan / Catatan Penundaan (opsional):
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Contoh: Hujan di lokasi / bekisting belum siap / tunggu pompa"
              className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-md px-3 py-1.5 text-white outline-none"
            />
          </div>

          {/* Preview Keterangan Otomatis */}
          {targetDate && targetDate !== row.scheduleDate && (
            <div className="rounded-md bg-amber-950/30 border border-amber-500/30 px-3 py-2 text-[11px] text-amber-200/90 space-y-1">
              <div>
                <span className="text-slate-400">Keterangan di tgl {formatDateIdShort(row.scheduleDate)}:</span>{' '}
                <strong>
                  {isPartial
                    ? `Sisa ${movedVolume || 0} m³ dipindahkan ke tanggal ${formatDateIdShort(targetDate)}`
                    : `Dipindahkan ke tanggal ${formatDateIdShort(targetDate)}`}
                  {reason.trim() ? ` (${reason.trim()})` : ''}
                </strong>
              </div>
              <div>
                <span className="text-slate-400">Keterangan di tgl {formatDateIdShort(targetDate)}:</span>{' '}
                <strong className="text-cyan-300">
                  Pindahan dari tanggal {formatDateIdShort(row.scheduleDate)}
                  {reason.trim() ? ` (${reason.trim()})` : ''}
                </strong>
              </div>
            </div>
          )}
        </div>

        {/* FOOTER */}
        <div className="px-5 py-3 bg-slate-950/80 border-t border-slate-800 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="px-4 py-2 rounded-md bg-amber-600 hover:bg-amber-500 text-white text-xs font-black uppercase tracking-wide flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Check className="w-4 h-4" />
            <span>Pindahkan Jadwal</span>
          </button>
        </div>
      </div>
    </div>
  );
};
