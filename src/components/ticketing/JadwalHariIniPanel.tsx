import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRightCircle,
  Calendar,
  CalendarArrowUp,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FolderKanban,
  History,
  Lock,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  JadwalGroup,
  JadwalHariIniRow,
  MediaCorType,
  ProductionCloseSession,
  formatDateIdShort,
  formatNumberId,
  getTodayOperationalDate,
  normalizeHmiMutuBeton,
  shiftIsoDate,
} from '../../lib/ticketingStore';

interface JadwalHariIniPanelProps {
  selectedDate: string;
  onSelectDate: (isoDate: string) => void;
  activeOperationalDate?: string;
  closedSessionByDate?: Record<string, ProductionCloseSession>;
  unrealizedArchiveSummary?: { count: number; latestDate: string | null };
  groups: JadwalGroup[];
  activeGroupId: string;
  onSelectGroup: (groupId: string) => void;
  onAddGroup: () => void;
  onRenameGroup: (groupId: string, newName: string, silent?: boolean) => void;
  onDeleteGroup: (groupId: string) => void;
  allRows: JadwalHariIniRow[];
  realisasiByBukaJalurId: Record<string, number>;
  onAddRow: () => void;
  onOpenAiScan: () => void;
  onSave: () => void;
  hasUnsavedChanges: boolean;
  lastSavedAt: string | null;
  onUpdateField: <K extends keyof JadwalHariIniRow>(
    id: string,
    field: K,
    value: JadwalHariIniRow[K]
  ) => void;
  onDeleteRow: (id: string) => void;
  onSendToBukaJalur: (row: JadwalHariIniRow) => void;
  onRequestReschedule: (row: JadwalHariIniRow, realisasiVolume: number) => void;
  onGoToBukaJalur?: () => void;
  readOnly?: boolean;
}

const formatTimeShort = (iso: string | null): string => {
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

export const JadwalHariIniPanel: React.FC<JadwalHariIniPanelProps> = ({
  selectedDate,
  onSelectDate,
  activeOperationalDate,
  closedSessionByDate = {},
  unrealizedArchiveSummary,
  groups,
  activeGroupId,
  onSelectGroup,
  onAddGroup,
  onRenameGroup,
  onDeleteGroup,
  allRows,
  realisasiByBukaJalurId,
  onAddRow,
  onOpenAiScan,
  onSave,
  hasUnsavedChanges,
  lastSavedAt,
  onUpdateField,
  onDeleteRow,
  onSendToBukaJalur,
  onRequestReschedule,
  onGoToBukaJalur,
  readOnly = false,
}) => {
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [draftGroupName, setDraftGroupName] = useState<string>('');
  const originalGroupNameRef = useRef<string>('');
  const cancelTriggeredRef = useRef<boolean>(false);

  const todayDate = getTodayOperationalDate();
  const effectiveActiveDate = activeOperationalDate || todayDate;
  const isToday = selectedDate === effectiveActiveDate;
  const closedSessionForDate = closedSessionByDate[selectedDate];
  const isArchivedClosedDay = Boolean(closedSessionForDate);
  const isPastDate = selectedDate < effectiveActiveDate;

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === activeGroupId) || groups[0],
    [groups, activeGroupId]
  );

  // Daftar tanggal yang memiliki riwayat jadwal atau sudah ditutup Tutup Jalur (urut terbaru dulu)
  const archivedDatesSummary = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of allRows) {
      const d = r.scheduleDate || todayDate;
      map.set(d, (map.get(d) || 0) + 1);
    }
    for (const d of Object.keys(closedSessionByDate)) {
      if (!map.has(d)) map.set(d, 0);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([date, count]) => ({
        date,
        count,
        isClosed: Boolean(closedSessionByDate[date]),
      }));
  }, [allRows, closedSessionByDate, todayDate]);

  // Semua baris pada tanggal terpilih
  const rowsOnSelectedDate = useMemo(
    () => allRows.filter((r) => (r.scheduleDate || todayDate) === selectedDate),
    [allRows, selectedDate, todayDate]
  );

  // Hitung jumlah baris per grup pada tanggal terpilih untuk badge tab
  const countByGroup = useMemo(() => {
    const map: Record<string, number> = {};
    for (const g of groups) map[g.id] = 0;
    for (const r of rowsOnSelectedDate) {
      map[r.groupId] = (map[r.groupId] || 0) + 1;
    }
    return map;
  }, [groups, rowsOnSelectedDate]);

  const rows = useMemo(
    () => rowsOnSelectedDate.filter((r) => r.groupId === activeGroup?.id),
    [rowsOnSelectedDate, activeGroup]
  );

  const getRowRealisasi = (row: JadwalHariIniRow): number => {
    if (row.bukaJalurId && typeof realisasiByBukaJalurId[row.bukaJalurId] === 'number') {
      return realisasiByBukaJalurId[row.bukaJalurId];
    }
    return Number(row.realisasiVolume) || 0;
  };

  const stats = useMemo(() => {
    let totalRequest = 0;
    let totalRealisasi = 0;
    let sentCount = 0;
    let rescheduledCount = 0;
    let cpCount = 0;
    let manualCount = 0;

    for (const row of rows) {
      const vol = parseFloat(row.volume);
      if (Number.isFinite(vol) && vol > 0) totalRequest += vol;
      totalRealisasi += getRowRealisasi(row);
      if (row.sentToBukaJalur) sentCount += 1;
      if (row.rescheduledToDate) rescheduledCount += 1;
      if (row.mediaCor === 'CP') cpCount += 1;
      else manualCount += 1;
    }

    return {
      totalRows: rows.length,
      sentCount,
      rescheduledCount,
      cpCount,
      manualCount,
      totalRequest: Math.round(totalRequest * 10) / 10,
      totalRealisasi: Math.round(totalRealisasi * 10) / 10,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, realisasiByBukaJalurId]);

  const startEditingGroup = (group: JadwalGroup) => {
    if (readOnly) return;
    cancelTriggeredRef.current = false;
    originalGroupNameRef.current = group.name;
    setEditingGroupId(group.id);
    setDraftGroupName(group.name);
  };

  // Simpan nama grup secara live saat mengetik agar pindah tab / klik Simpan TIDAK PERNAH menghilangkan perubahan nama
  const handleGroupNameTyping = (groupId: string, nextVal: string) => {
    setDraftGroupName(nextVal);
    const trimmed = nextVal.trim();
    if (trimmed) {
      onRenameGroup(groupId, trimmed, true);
    }
  };

  const commitRenameGroup = () => {
    if (!editingGroupId) return;
    if (cancelTriggeredRef.current) {
      cancelTriggeredRef.current = false;
      return;
    }
    const trimmed = draftGroupName.trim();
    const finalName = trimmed || originalGroupNameRef.current;
    if (finalName) {
      onRenameGroup(editingGroupId, finalName, finalName === originalGroupNameRef.current);
    }
    setEditingGroupId(null);
    setDraftGroupName('');
  };

  const cancelRenameGroup = () => {
    cancelTriggeredRef.current = true;
    if (editingGroupId && originalGroupNameRef.current) {
      onRenameGroup(editingGroupId, originalGroupNameRef.current, true);
    }
    setEditingGroupId(null);
    setDraftGroupName('');
  };

  return (
    <>
      {/* ===================================================================
          BAR TANGGAL ARSIP & PILIHAN GRUP JADWAL (OKI 1, OKI 2, OKI 3...)
      =================================================================== */}
      <div className="bg-[#0b1222] border border-slate-800 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        {/* KIRI: PEMILIH TANGGAL & RIWAYAT ARSIP */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-slate-400">
            <Calendar className="w-4 h-4 text-amber-400" />
            <span>Tanggal:</span>
          </div>

          <div className="inline-flex items-center bg-slate-950 border border-slate-700 rounded-md overflow-hidden">
            <button
              type="button"
              onClick={() => onSelectDate(shiftIsoDate(selectedDate, -1))}
              className="px-2 py-1.5 text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer transition-colors"
              title="Mundur 1 hari (lihat jadwal sebelumnya)"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) onSelectDate(e.target.value);
              }}
              className="bg-transparent px-2 py-1 text-xs font-mono font-black text-cyan-200 outline-none cursor-pointer"
            />
            <button
              type="button"
              onClick={() => onSelectDate(shiftIsoDate(selectedDate, 1))}
              className="px-2 py-1.5 text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer transition-colors"
              title="Maju 1 hari"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => onSelectDate(effectiveActiveDate)}
            className={`px-2.5 py-1.5 rounded-md text-xs font-bold border cursor-pointer transition-colors ${
              isToday
                ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-emerald-400 hover:text-white'
            }`}
          >
            {effectiveActiveDate !== todayDate ? 'Sesi Aktif' : 'Hari Ini'}
          </button>

          {/* Dropdown Cepat Riwayat Tanggal yang Ada Jadwalnya */}
          {archivedDatesSummary.length > 0 && (
            <div className="inline-flex items-center gap-1.5 bg-slate-950 border border-slate-700/80 rounded-md px-2 py-1">
              <History className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <select
                value={archivedDatesSummary.some((d) => d.date === selectedDate) ? selectedDate : ''}
                onChange={(e) => {
                  if (e.target.value) onSelectDate(e.target.value);
                }}
                className="bg-transparent text-[11px] font-mono text-slate-200 outline-none cursor-pointer"
                title="Pilih langsung tanggal arsip yang memiliki jadwal tersimpan"
              >
                <option value="" className="bg-slate-950 text-slate-400">
                  Arsip ({archivedDatesSummary.length} tgl)
                </option>
                {archivedDatesSummary.map((item) => (
                  <option
                    key={item.date}
                    value={item.date}
                    className="bg-slate-950 text-slate-100"
                  >
                    {formatDateIdShort(item.date)}
                    {item.isClosed
                      ? ' [ARSIP DITUTUP]'
                      : item.date === todayDate
                      ? ' (Hari Ini)'
                      : ''}{' '}
                    — {item.count} jadwal
                  </option>
                ))}
              </select>
            </div>
          )}

          {isArchivedClosedDay ? (
            <span className="px-2 py-1 rounded bg-rose-500/15 border border-rose-400/50 text-rose-200 text-[10px] font-black uppercase tracking-wide inline-flex items-center gap-1">
              <Lock className="w-3 h-3" />
              Arsip Ditutup ({formatDateIdShort(selectedDate)})
            </span>
          ) : isPastDate ? (
            <span className="px-2 py-1 rounded bg-amber-500/15 border border-amber-400/50 text-amber-300 text-[10px] font-black uppercase tracking-wide">
              Arsip {formatDateIdShort(selectedDate)}
            </span>
          ) : null}
        </div>

        {/* KANAN: TAB PILIHAN GRUP JADWAL */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-slate-400">
            <FolderKanban className="w-4 h-4 text-cyan-400" />
            <span>Proyek:</span>
          </div>

          {groups.map((group) => {
            const isActive = group.id === activeGroup?.id;
            const isEditing = editingGroupId === group.id;
            const rowCount = countByGroup[group.id] || 0;

            if (isEditing) {
              return (
                <div
                  key={group.id}
                  className="inline-flex items-center gap-1 bg-slate-950 border border-cyan-400 rounded-md px-2 py-1"
                >
                  <input
                    type="text"
                    autoFocus
                    value={draftGroupName}
                    onChange={(e) => handleGroupNameTyping(group.id, e.target.value)}
                    onBlur={commitRenameGroup}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitRenameGroup();
                      }
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        cancelRenameGroup();
                      }
                    }}
                    placeholder="Nama grup (mis. OKI 1)..."
                    className="w-28 bg-transparent text-xs font-bold text-white outline-none"
                  />
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      commitRenameGroup();
                    }}
                    className="p-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                    title="Simpan nama grup"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      cancelRenameGroup();
                    }}
                    className="p-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                    title="Batal"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            }

            return (
              <div
                key={group.id}
                className={`inline-flex items-center rounded-md border transition-all ${
                  isActive
                    ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100 shadow-[0_0_12px_rgba(34,211,238,0.18)]'
                    : 'bg-slate-950/80 border-slate-700/80 text-slate-300 hover:border-slate-500 hover:text-white'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectGroup(group.id)}
                  onDoubleClick={() => {
                    if (!readOnly) startEditingGroup(group);
                  }}
                  className="px-2.5 py-1.5 text-xs font-black tracking-wide flex items-center gap-1.5 cursor-pointer"
                  title={
                    readOnly
                      ? `Klik untuk melihat grup "${group.name}"`
                      : 'Klik untuk membuka grup ini, atau klik ikon pensil untuk ganti nama'
                  }
                >
                  <span>{group.name}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold ${
                      isActive
                        ? 'bg-cyan-400/25 text-cyan-200 border border-cyan-400/40'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {rowCount}
                  </span>
                </button>

                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => startEditingGroup(group)}
                    className={`p-1.5 border-l transition-colors cursor-pointer ${
                      isActive
                        ? 'border-cyan-400/30 text-cyan-300 hover:text-white hover:bg-cyan-500/20'
                        : 'border-slate-800 text-slate-500 hover:text-slate-200 hover:bg-slate-800/70'
                    }`}
                    title={`Ganti nama "${group.name}"`}
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                )}

                {!readOnly && groups.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteGroup(group.id)}
                    className={`p-1.5 border-l rounded-r-md transition-colors cursor-pointer ${
                      isActive
                        ? 'border-cyan-400/30 text-cyan-300/70 hover:text-rose-300 hover:bg-rose-950/60'
                        : 'border-slate-800 text-slate-500 hover:text-rose-300 hover:bg-rose-950/50'
                    }`}
                    title={`Hapus grup "${group.name}"`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}

          {!readOnly && (
            <button
              type="button"
              onClick={onAddGroup}
              className="px-2 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-dashed border-slate-600 hover:border-cyan-400 text-slate-300 hover:text-cyan-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
              title="Tambah proyek jadwal baru"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Proyek</span>
            </button>
          )}
        </div>
      </div>

      {/* ===================================================================
          ACTION BAR & RINGKASAN GRUP JADWAL AKTIF
      =================================================================== */}
      <div className="bg-[#0b1222] border border-slate-800 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 flex-wrap">
          {readOnly ? (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-violet-950/60 border border-violet-500/50 text-violet-200 text-xs font-bold">
                <Lock className="w-3.5 h-3.5 text-violet-300" />
                <span>Mode Baca (Read-Only) — Kepala Produksi</span>
              </span>
              {isArchivedClosedDay && (
                <button
                  type="button"
                  onClick={() => onSelectDate(effectiveActiveDate)}
                  className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase cursor-pointer"
                >
                  Buka Sesi Aktif ({formatDateIdShort(effectiveActiveDate)})
                </button>
              )}
            </div>
          ) : !isArchivedClosedDay ? (
            <>
              <button
                type="button"
                onClick={onAddRow}
                className="px-4 py-2 rounded-md bg-cyan-600 hover:bg-cyan-500 active:bg-cyan-700 text-white text-xs font-black tracking-wide uppercase flex items-center gap-2 shadow-md shadow-cyan-950/60 cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Jadwal</span>
              </button>
              <button
                type="button"
                onClick={onOpenAiScan}
                className="px-4 py-2 rounded-md bg-gradient-to-r from-violet-600 to-cyan-600 hover:from-violet-500 hover:to-cyan-500 text-white text-xs font-black tracking-wide uppercase flex items-center gap-2 shadow-md shadow-violet-950/60 cursor-pointer transition-all"
                title="Baca foto kertas tulisan tangan, screenshot WhatsApp, atau file PDF otomatis"
              >
                <Sparkles className="w-4 h-4" />
                <span>Scan Foto / PDF</span>
              </button>
              <button
                type="button"
                onClick={onSave}
                className={`px-4 py-2 rounded-md text-xs font-black tracking-wide uppercase flex items-center gap-2 cursor-pointer transition-all border ${
                  hasUnsavedChanges
                    ? 'bg-amber-600 hover:bg-amber-500 text-white border-amber-400 shadow-md shadow-amber-950/60'
                    : 'bg-emerald-700 hover:bg-emerald-600 text-white border-emerald-500/60 shadow-sm'
                }`}
                title="Simpan seluruh perubahan Jadwal (Ctrl+S)"
              >
                <Save className="w-4 h-4" />
                <span>{hasUnsavedChanges ? 'Simpan Perubahan' : 'Simpan'}</span>
                {hasUnsavedChanges && (
                  <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                )}
              </button>
              {lastSavedAt && (
                <span className="text-[11px] font-mono text-emerald-300/90 flex items-center gap-1 bg-emerald-950/50 border border-emerald-500/30 rounded px-2 py-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Tersimpan {formatTimeShort(lastSavedAt)}</span>
                </span>
              )}
            </>
          ) : (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-950/60 border border-amber-500/50 text-amber-200 text-xs font-bold">
                <Lock className="w-3.5 h-3.5 text-amber-400" />
                <span>Halaman Arsip (Produksi Ditutup) — Jadwal belum terealisasi tetap bisa dikirim ke Buka Jalur</span>
              </span>
              <button
                type="button"
                onClick={() => onSelectDate(effectiveActiveDate)}
                className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase cursor-pointer"
              >
                Buka Sesi Aktif ({formatDateIdShort(effectiveActiveDate)})
              </button>
            </div>
          )}
        </div>

        {/* KPI Chips untuk tanggal & grup aktif */}
        <div className="flex items-center gap-2 flex-wrap font-mono text-xs">
          <div className="bg-slate-950 border border-slate-800 rounded-md px-2.5 py-1.5 flex items-center gap-1.5">
            <span className="text-slate-400 text-[10px]">TGL / PROYEK:</span>
            <span className="font-black text-cyan-300">
              {formatDateIdShort(selectedDate)} • {activeGroup?.name}
            </span>
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-md px-2.5 py-1.5 flex items-center gap-1.5">
            <span className="text-slate-400 text-[10px]">VOL REQUEST:</span>
            <span className="font-black text-amber-300">{stats.totalRequest} m³</span>
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-md px-2.5 py-1.5 flex items-center gap-1.5">
            <span className="text-slate-400 text-[10px]">VOL REALISASI:</span>
            <span className="font-black text-emerald-300">{stats.totalRealisasi} m³</span>
          </div>
        </div>
      </div>

      {/* INFO JADWAL BELUM TEREALISASI DI ARSIP (SAAT MEMBUKA HARI AKTIF) */}
      {!isArchivedClosedDay &&
        unrealizedArchiveSummary &&
        unrealizedArchiveSummary.count > 0 &&
        unrealizedArchiveSummary.latestDate && (
          <div className="bg-amber-950/35 border border-amber-500/45 rounded-lg px-4 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
            <div className="flex items-center gap-2 text-amber-200">
              <History className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                Terdapat <strong>{unrealizedArchiveSummary.count} jadwal belum terealisasi</strong> di Arsip (terbaru tanggal{' '}
                <strong>{formatDateIdShort(unrealizedArchiveSummary.latestDate)}</strong>) yang bisa langsung dikirim ke Buka Jalur &amp; otomatis mengisi jadwal sesi aktif ini.
              </span>
            </div>
            <button
              type="button"
              onClick={() => onSelectDate(unrealizedArchiveSummary.latestDate!)}
              className="px-3 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-black uppercase cursor-pointer"
            >
              Buka Arsip ({formatDateIdShort(unrealizedArchiveSummary.latestDate)})
            </button>
          </div>
        )}

      {/* ===================================================================
          TABEL JADWAL HARI INI (12 KOLOM + PINDAH TANGGAL)
      =================================================================== */}
      <div className="flex-1 min-h-0 bg-[#0b1222] border border-slate-800 rounded-lg flex flex-col overflow-hidden">
        <div className="flex-1 overflow-auto">
          <table className="w-full border-collapse text-left min-w-[1600px]">
            <thead className="sticky top-0 z-10 bg-[#0f1a30] border-b border-slate-700/90 text-[11px] font-black uppercase tracking-wider text-slate-300">
              <tr>
                <th className="px-2.5 py-3 text-center w-[62px]">No Urut</th>
                <th className="px-2.5 py-3 w-[124px]">Proyek</th>
                <th className="px-2.5 py-3 min-w-[145px]">Pelanggan</th>
                <th className="px-2.5 py-3 min-w-[180px]">Lokasi</th>
                <th className="px-2.5 py-3 w-[100px]">Mutu Beton</th>
                <th className="px-2.5 py-3 w-[90px]">Slump</th>
                <th className="px-2.5 py-3 w-[112px]">
                  <div className="flex flex-col">
                    <span>Volume Request</span>
                    <span className="text-[9px] font-normal text-amber-300/90 normal-case">
                      (m³)
                    </span>
                  </div>
                </th>
                <th className="px-2.5 py-3 text-center w-[124px]">
                  <div className="flex flex-col items-center">
                    <span>Volume Realisasi</span>
                    <span className="text-[9px] font-normal text-cyan-400 normal-case">
                      (Aktual HMI)
                    </span>
                  </div>
                </th>
                <th className="px-2.5 py-3 min-w-[125px]">PIC Lapangan</th>
                <th className="px-2.5 py-3 text-center w-[112px]">
                  <div className="flex flex-col items-center">
                    <span>Media Cor</span>
                    <span className="text-[9px] font-normal text-cyan-400 normal-case">
                      (CP • M)
                    </span>
                  </div>
                </th>
                <th className="px-2.5 py-3 text-center w-[196px]">Kirim / Buka Jalur</th>
                <th className="px-2.5 py-3 min-w-[205px]">Keterangan</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-800/80 text-xs">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-6 py-16 text-center">
                    <div className="flex flex-col items-center gap-3 text-slate-400">
                      <div className="w-12 h-12 rounded-full bg-slate-900 border border-slate-700 flex items-center justify-center">
                        <CalendarClock className="w-6 h-6 text-cyan-400" />
                      </div>
                      <div className="text-sm font-bold text-slate-200">
                        Belum ada jadwal pengecoran pada tanggal {formatDateIdShort(selectedDate)} (Grup "{activeGroup?.name}")
                      </div>
                      <p className="text-xs text-slate-400 max-w-md">
                        Klik <span className="text-cyan-300 font-bold">+ Tambah Jadwal</span> atau{' '}
                        <span className="text-violet-300 font-bold">Scan Foto / PDF</span>, atau pilih tanggal lain di bagian atas untuk membuka arsip jadwal sebelumnya.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const isSent = row.sentToBukaJalur;
                  const isRescheduled = Boolean(row.rescheduledToDate);
                  const isRowArchived = isArchivedClosedDay || Boolean(row.archivedSessionId);
                  const isLocked = isSent || isRescheduled || isRowArchived || readOnly;
                  const reqVol = parseFloat(row.volume) || 0;
                  const realVol = getRowRealisasi(row);
                  const remainingVol = Math.round(Math.max(0, reqVol - realVol) * 100) / 100;
                  const pct = reqVol > 0 ? Math.min(100, Math.round((realVol / reqVol) * 100)) : 0;
                  const canReschedule = !readOnly && !isRescheduled && (!isSent || realVol < reqVol);
                  const canSendCarryoverFromArchive =
                    !readOnly && (isRowArchived || isPastDate) && !isRescheduled && remainingVol > 0;

                  return (
                    <tr
                      key={row.id}
                      className={`transition-colors ${
                        isRescheduled
                          ? 'bg-amber-950/15 opacity-80'
                          : isSent
                          ? 'bg-emerald-950/15 hover:bg-emerald-950/25'
                          : 'bg-[#0b1222] hover:bg-slate-900/70'
                      }`}
                    >
                      {/* 1. Nomor Urut */}
                      <td className="px-2 py-2.5 text-center">
                        <input
                          type="number"
                          min={1}
                          value={row.noUrut}
                          disabled={isLocked}
                          onChange={(e) =>
                            onUpdateField(
                              row.id,
                              'noUrut',
                              Math.max(1, parseInt(e.target.value, 10) || 1)
                            )
                          }
                          className="w-12 bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-1.5 py-1.5 text-center font-mono font-bold text-white disabled:opacity-60 outline-none"
                        />
                      </td>

                      {/* 2. Proyek (+ penanda jika pindahan dari tanggal sebelumnya) */}
                      <td className="px-2 py-2.5">
                        <div className="flex flex-col gap-1">
                          <div
                            className="bg-cyan-500/10 border border-cyan-500/35 rounded px-2 py-1 text-xs font-black text-cyan-200 truncate"
                            title={`Proyek: ${activeGroup?.name || 'Jadwal 1'}`}
                          >
                            {activeGroup?.name || 'Jadwal 1'}
                          </div>
                          {row.rescheduledFromDate && (
                            <button
                              type="button"
                              onClick={() => onSelectDate(row.rescheduledFromDate!)}
                              className="text-[9px] font-mono font-bold text-amber-300 hover:text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded px-1.5 py-0.5 text-left truncate cursor-pointer"
                              title={`Klik untuk melihat arsip asal tanggal ${formatDateIdShort(row.rescheduledFromDate)}`}
                            >
                              ← Dari {formatDateIdShort(row.rescheduledFromDate)}
                            </button>
                          )}
                        </div>
                      </td>

                      {/* 3. Pelanggan */}
                      <td className="px-2 py-2.5">
                        <input
                          type="text"
                          value={row.pelanggan}
                          disabled={isLocked}
                          placeholder="Nama pelanggan / kontraktor..."
                          onChange={(e) => onUpdateField(row.id, 'pelanggan', e.target.value)}
                          className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-2.5 py-1.5 text-white disabled:opacity-60 outline-none"
                        />
                      </td>

                      {/* 4. Lokasi */}
                      <td className="px-2 py-2.5">
                        <input
                          type="text"
                          value={row.lokasi}
                          disabled={isLocked}
                          placeholder="Lokasi proyek..."
                          onChange={(e) => onUpdateField(row.id, 'lokasi', e.target.value)}
                          className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-2.5 py-1.5 text-white disabled:opacity-60 outline-none"
                        />
                      </td>

                      {/* 5. Mutu Beton */}
                      <td className="px-2 py-2.5">
                        <input
                          type="text"
                          list="ticketing-mutu-list"
                          value={row.mutuBeton}
                          disabled={isLocked}
                          placeholder="K250"
                          onChange={(e) =>
                            onUpdateField(row.id, 'mutuBeton', e.target.value.toUpperCase())
                          }
                          onBlur={(e) =>
                            onUpdateField(
                              row.id,
                              'mutuBeton',
                              normalizeHmiMutuBeton(e.target.value)
                            )
                          }
                          className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-2 py-1.5 font-mono font-bold text-amber-300 disabled:opacity-60 outline-none"
                        />
                      </td>

                      {/* 6. Slump */}
                      <td className="px-2 py-2.5">
                        <input
                          type="text"
                          list="ticketing-slump-list"
                          value={row.slump}
                          disabled={isLocked}
                          placeholder="12 ± 2"
                          onChange={(e) => onUpdateField(row.id, 'slump', e.target.value)}
                          className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-2 py-1.5 font-mono text-slate-100 disabled:opacity-60 outline-none"
                        />
                      </td>

                      {/* 7. Volume Request */}
                      <td className="px-2 py-2.5">
                        <input
                          type="number"
                          min={0}
                          step="0.5"
                          value={row.volume}
                          disabled={isLocked}
                          placeholder="0"
                          onChange={(e) => onUpdateField(row.id, 'volume', e.target.value)}
                          className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-2 py-1.5 font-mono font-bold text-white text-right disabled:opacity-60 outline-none"
                        />
                      </td>

                      {/* 8. Volume Realisasi (READ-ONLY — OTOMATIS DARI HMI BATCHING PLANT) */}
                      <td className="px-2 py-2.5 text-center">
                        <div
                          className="bg-slate-950/90 border border-slate-800 rounded px-2 py-1 flex flex-col items-center gap-0.5"
                          title="Diisi otomatis dari data nyata hasil produksi HMI Batching Plant"
                        >
                          <span className="font-mono font-black text-cyan-300 text-xs">
                            {realVol.toFixed(1)} m³
                          </span>
                          <div className="w-full h-1 bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-emerald-400 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-[9px] font-mono text-slate-500">
                            {pct}% • {isRescheduled ? 'Dipindah' : isSent ? 'Sinkron HMI' : 'Menunggu'}
                          </span>
                        </div>
                      </td>

                      {/* 9. PIC Lapangan */}
                      <td className="px-2 py-2.5">
                        <input
                          type="text"
                          value={row.picLapangan}
                          disabled={isRescheduled || isRowArchived || readOnly}
                          placeholder="Nama / No HP PIC..."
                          onChange={(e) => onUpdateField(row.id, 'picLapangan', e.target.value)}
                          className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded px-2.5 py-1.5 text-slate-200 disabled:opacity-60 outline-none"
                        />
                      </td>

                      {/* 10. Media Cor: CP / M */}
                      <td className="px-2 py-2.5 text-center">
                        <div className="inline-flex rounded-md border border-slate-700 bg-slate-950 p-0.5 gap-0.5">
                          {(['CP', 'M'] as MediaCorType[]).map((mode) => {
                            const selected = row.mediaCor === mode;
                            return (
                              <button
                                key={mode}
                                type="button"
                                disabled={isRescheduled || isRowArchived || readOnly}
                                onClick={() => onUpdateField(row.id, 'mediaCor', mode)}
                                title={mode === 'CP' ? 'CP = Concrete Pump' : 'M = Manual'}
                                className={`px-2.5 py-1 rounded text-[11px] font-mono font-black transition-colors cursor-pointer disabled:cursor-not-allowed ${
                                  selected
                                    ? mode === 'CP'
                                      ? 'bg-cyan-600 text-white shadow-sm'
                                      : 'bg-amber-600 text-white shadow-sm'
                                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/80'
                                }`}
                              >
                                {mode}
                              </button>
                            );
                          })}
                        </div>
                      </td>

                      {/* 11. Tombol Kirim / Buka Jalur + Pindah Tanggal */}
                      <td className="px-2 py-2.5 text-center">
                        {isRescheduled ? (
                          <button
                            type="button"
                            onClick={() => onSelectDate(row.rescheduledToDate!)}
                            className="w-full px-2 py-1.5 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-amber-200 flex flex-col items-center cursor-pointer transition-colors"
                            title={`Klik untuk langsung membuka jadwal tujuan tanggal ${formatDateIdShort(row.rescheduledToDate!)}`}
                          >
                            <span className="text-[10px] font-black uppercase leading-tight flex items-center gap-1">
                              <CalendarArrowUp className="w-3 h-3 text-amber-300" />
                              Dipindahkan
                            </span>
                            <span className="text-[10px] font-mono font-bold text-amber-300 leading-tight mt-0.5">
                              → {formatDateIdShort(row.rescheduledToDate!)}
                            </span>
                          </button>
                        ) : canSendCarryoverFromArchive ? (
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => onSendToBukaJalur(row)}
                              className="flex-1 px-2 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-[10.5px] font-black uppercase tracking-wide inline-flex items-center justify-center gap-1 cursor-pointer transition-colors shadow-sm"
                              title={`Kirim jadwal belum terealisasi (${formatNumberId(remainingVol)} m³) ke Buka Jalur & otomatis masuk ke jadwal ${formatDateIdShort(effectiveActiveDate)} dengan keterangan pindahan tanggal ${formatDateIdShort(row.scheduleDate)}`}
                            >
                              <ArrowRightCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {realVol > 0 ? `Kirim Sisa (${formatNumberId(remainingVol)})` : 'Kirim ke Jalur'}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onRequestReschedule(row, realVol)}
                              className="p-1.5 rounded bg-amber-950/60 hover:bg-amber-900/70 border border-amber-500/50 text-amber-300 cursor-pointer transition-colors"
                              title="Pindahkan ke tanggal lain secara manual"
                            >
                              <CalendarArrowUp className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : isRowArchived ? (
                          <div className="inline-flex flex-col items-center px-2.5 py-1 rounded bg-slate-900 border border-emerald-500/40 text-emerald-300">
                            <span className="text-[10px] font-black uppercase leading-tight flex items-center gap-1">
                              <Lock className="w-3 h-3" />
                              Arsip Selesai
                            </span>
                            <span className="text-[9px] font-mono text-slate-400 leading-tight mt-0.5">
                              {formatNumberId(realVol)} / {formatNumberId(reqVol)} m³
                            </span>
                          </div>
                        ) : isSent ? (
                          <div className="flex items-center justify-center gap-1">
                            <div className="inline-flex flex-col items-center px-2 py-1 rounded bg-emerald-500/15 border border-emerald-400/50 text-emerald-300">
                              <span className="text-[10px] font-black uppercase leading-tight flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" />
                                Masuk Jalur
                              </span>
                              <span className="text-[9px] font-mono text-emerald-200/80 leading-tight mt-0.5">
                                {formatTimeShort(row.sentAt)}
                              </span>
                            </div>
                            {onGoToBukaJalur && (
                              <button
                                type="button"
                                onClick={onGoToBukaJalur}
                                className="p-1.5 rounded bg-slate-900 hover:bg-cyan-950 border border-slate-700 hover:border-cyan-400/60 text-cyan-300 cursor-pointer transition-colors"
                                title="Buka menu Buka Jalur"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canReschedule && (
                              <button
                                type="button"
                                onClick={() => onRequestReschedule(row, realVol)}
                                className="p-1.5 rounded bg-amber-950/60 hover:bg-amber-900/70 border border-amber-500/50 text-amber-300 cursor-pointer transition-colors"
                                title="Pindahkan sisa volume yang belum terealisasi ke tanggal lain"
                              >
                                <CalendarArrowUp className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ) : readOnly ? (
                          <div className="inline-flex flex-col items-center px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-slate-400">
                            <span className="text-[10px] font-black uppercase leading-tight">
                              Belum Dikirim
                            </span>
                            <span className="text-[9px] font-mono text-slate-500 leading-tight mt-0.5">
                              Read-Only
                            </span>
                          </div>
                        ) : (
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => onSendToBukaJalur(row)}
                              className="flex-1 px-2 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-[11px] font-black uppercase tracking-wide inline-flex items-center justify-center gap-1 cursor-pointer transition-colors shadow-sm"
                              title="Kirim data yang diperlukan ke menu Buka Jalur"
                            >
                              <ArrowRightCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>Kirim</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onRequestReschedule(row, realVol)}
                              className="p-1.5 rounded bg-amber-950/60 hover:bg-amber-900/70 border border-amber-500/50 text-amber-300 cursor-pointer transition-colors"
                              title="Pindahkan jadwal ini ke tanggal lain (arsip tanggal ini tetap tersimpan)"
                            >
                              <CalendarArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteRow(row.id)}
                              className="p-1.5 rounded bg-slate-900 hover:bg-rose-950 border border-slate-700 hover:border-rose-500/60 text-slate-400 hover:text-rose-300 cursor-pointer transition-colors"
                              title="Hapus baris jadwal"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>

                      {/* 12. Keterangan (ketik manual + jejak pemindahan otomatis) */}
                      <td className="px-2 py-2.5">
                        <input
                          type="text"
                          value={row.keterangan || ''}
                          disabled={isRowArchived || readOnly}
                          placeholder="Ketik keterangan..."
                          onChange={(e) => onUpdateField(row.id, 'keterangan', e.target.value)}
                          className={`w-full bg-slate-950 border rounded px-2.5 py-1.5 disabled:opacity-75 outline-none ${
                            isRescheduled || row.rescheduledFromDate
                              ? 'border-amber-500/50 text-amber-200 font-semibold'
                              : 'border-slate-700 focus:border-cyan-400 text-slate-200'
                          }`}
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* FOOTER LEGEND */}
        <div className="bg-[#080e1a] border-t border-slate-800 px-4 py-2 shrink-0 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <div className="flex items-center gap-4 flex-wrap">
            <span>
              <strong className="text-cyan-300 font-mono">CP</strong> = Concrete Pump
            </span>
            <span>
              <strong className="text-amber-300 font-mono">M</strong> = Manual
            </span>
            <span className="text-slate-500">
              • Klik ikon <strong className="text-amber-300">kalender panah</strong> pada baris untuk memindahkan jadwal (atau sisa volume) ke tanggal lain.
            </span>
          </div>
          <span className="font-mono text-[10px] text-slate-500">
            Tgl {formatDateIdShort(selectedDate)} ({activeGroup?.name}): {stats.totalRows} baris • Total Arsip: {allRows.length} baris
          </span>
        </div>
      </div>
    </>
  );
};
