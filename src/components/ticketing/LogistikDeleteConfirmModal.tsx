import React, { useEffect } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';

export interface LogistikDeleteConfirmTarget {
  title: string;
  description: string;
  details?: Array<{ label: string; value: string }>;
  confirmLabel?: string;
  onConfirm: () => void;
}

interface LogistikDeleteConfirmModalProps {
  target: LogistikDeleteConfirmTarget | null;
  onCancel: () => void;
}

export const LogistikDeleteConfirmModal: React.FC<LogistikDeleteConfirmModalProps> = ({
  target,
  onCancel,
}) => {
  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, onCancel]);

  if (!target) return null;

  return (
    <div
      className="fixed inset-0 z-[1200] flex items-center justify-center p-4 bg-black/75 backdrop-blur-[2px]"
      onClick={onCancel}
      role="dialog"
      aria-modal="true"
      aria-labelledby="logistik-delete-confirm-title"
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[#0c1426] border border-rose-500/50 shadow-[0_24px_64px_rgba(0,0,0,0.85)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-800 bg-rose-950/25">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-400/50 flex items-center justify-center text-rose-300 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3
                id="logistik-delete-confirm-title"
                className="text-sm font-black uppercase tracking-wide text-white"
              >
                {target.title}
              </h3>
              <p className="text-[11px] text-rose-200/80 mt-0.5">
                Tindakan ini tidak dapat dibatalkan
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Tutup konfirmasi hapus"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-slate-200 leading-relaxed">{target.description}</p>

          {target.details && target.details.length > 0 && (
            <div className="rounded-xl bg-slate-950/80 border border-slate-800 divide-y divide-slate-800/80">
              {target.details.map((row, idx) => (
                <div
                  key={`${row.label}-${idx}`}
                  className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs"
                >
                  <span className="text-slate-400 shrink-0">{row.label}</span>
                  <span className="font-mono font-bold text-white text-right truncate">
                    {row.value || '-'}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onCancel}
              autoFocus
              className="h-10 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-xs font-bold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => {
                const action = target.onConfirm;
                onCancel();
                action();
              }}
              className="h-10 px-4 rounded-lg bg-rose-600 hover:bg-rose-500 border border-rose-400/70 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer shadow-lg shadow-rose-950/50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {target.confirmLabel || 'Ya, Hapus'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
