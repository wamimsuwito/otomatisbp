import React, { useRef } from 'react';
import {
  DELIVERY_TICKET_FIELD_ORDER,
  DeliveryTicketData,
  DeliveryTicketFieldKey,
  DeliveryTicketLayoutConfig,
  getDeliveryTicketFieldValueMap,
  resolveTicketFontCss,
} from '../../lib/deliveryTicketStore';

interface BlangkoDeliveryPreviewProps {
  data: DeliveryTicketData;
  layout: DeliveryTicketLayoutConfig;
  showBlangkoGuide?: boolean;
  interactive?: boolean;
  selectedField?: DeliveryTicketFieldKey | null;
  onSelectField?: (key: DeliveryTicketFieldKey) => void;
  onMoveField?: (key: DeliveryTicketFieldKey, nextXMm: number, nextYMm: number) => void;
}

const clampMm = (val: number, min: number, max: number): number =>
  Math.round(Math.max(min, Math.min(max, val)) * 2) / 2;

export const BlangkoDeliveryPreview: React.FC<BlangkoDeliveryPreviewProps> = ({
  data,
  layout,
  showBlangkoGuide = true,
  interactive = false,
  selectedField = null,
  onSelectField,
  onMoveField,
}) => {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const values = getDeliveryTicketFieldValueMap(data);
  const fontCss = resolveTicketFontCss(layout.fontFamily);

  const handleFieldPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    key: DeliveryTicketFieldKey
  ) => {
    if (!interactive) return;
    e.preventDefault();
    e.stopPropagation();
    onSelectField?.(key);

    if (!onMoveField || !sheetRef.current) return;
    const rect = sheetRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startXMm = layout.fields[key].xMm;
    const startYMm = layout.fields[key].yMm;

    const handleMove = (ev: PointerEvent) => {
      const dxPx = ev.clientX - startClientX;
      const dyPx = ev.clientY - startClientY;
      const dxMm = (dxPx / rect.width) * layout.paperWidthMm;
      const dyMm = (dyPx / rect.height) * layout.paperHeightMm;
      const nextX = clampMm(startXMm + dxMm, 0, layout.paperWidthMm - 8);
      const nextY = clampMm(startYMm + dyMm, 0, layout.paperHeightMm - 4);
      onMoveField(key, nextX, nextY);
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  return (
    <div
      ref={sheetRef}
      style={{
        aspectRatio: `${layout.paperWidthMm} / ${layout.paperHeightMm}`,
      }}
      className="relative w-full bg-white text-black rounded shadow-2xl border border-slate-400 overflow-hidden select-none"
    >
      {/* PANDUAN VISUAL BLANGKO PRA-CETAK FM-FRP-42-00 (TIDAK IKUT DICETAK) */}
      {showBlangkoGuide && (
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            fontFamily: "Arial, 'Segoe UI', sans-serif",
            color: '#1e293b',
            opacity: 0.85,
          }}
        >
          {/* KIRI: Kop Perusahaan + DELIVERY TIKET + Form Kiri */}
          <div
            style={{
              position: 'absolute',
              left: '2.5%',
              top: '5%',
              width: '44.5%',
              height: '90%',
            }}
          >
            {/* Logo FARIKA + Kop Biru */}
            <div className="flex items-start gap-2">
              <div
                style={{
                  width: '26%',
                  aspectRatio: '1 / 0.85',
                  border: '1.5px solid #1d6fb8',
                  borderRadius: '50%',
                  color: '#1d6fb8',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 900,
                  fontSize: 'clamp(7px, 1.15vw, 13px)',
                  letterSpacing: '0.02em',
                }}
              >
                FARIKA
              </div>
              <div className="flex-1 min-w-0">
                <div
                  style={{
                    border: '1.5px solid #1d6fb8',
                    color: '#1d6fb8',
                    fontWeight: 900,
                    fontSize: 'clamp(7px, 1.05vw, 12px)',
                    padding: '1.5% 3%',
                    textAlign: 'center',
                    lineHeight: 1.15,
                  }}
                >
                  PT. FARIKA RIAU PERKASA
                </div>
                <div
                  style={{
                    color: '#1d6fb8',
                    fontSize: 'clamp(5.5px, 0.72vw, 8.5px)',
                    lineHeight: 1.2,
                    marginTop: '2%',
                  }}
                >
                  <div>Jl. Soekarno Hatta Komp. SKA No. 62E Pekanbaru</div>
                  <div>Telp : (0761) 7090228 - 571662 | Fax : (0761) 571946</div>
                </div>
              </div>
            </div>

            {/* DELIVERY TIKET + No Seri */}
            <div
              style={{
                position: 'absolute',
                top: '24%',
                left: '2%',
                display: 'flex',
                alignItems: 'baseline',
                gap: '8px',
              }}
            >
              <span
                style={{
                  fontWeight: 800,
                  fontSize: 'clamp(7.5px, 1.05vw, 12px)',
                  borderBottom: '1.5px solid #111',
                  paddingBottom: '1px',
                }}
              >
                DELIVERY TIKET :
              </span>
              <span
                style={{
                  color: '#dc2626',
                  fontWeight: 700,
                  fontFamily: 'monospace',
                  fontSize: 'clamp(8px, 1.1vw, 13px)',
                }}
              >
                2478982
              </span>
            </div>

            {/* Label Nama Customer & Alamat Proyek */}
            <div
              style={{
                position: 'absolute',
                top: '36.5%',
                left: '2%',
                fontSize: 'clamp(6.5px, 0.85vw, 10px)',
                color: '#0f172a',
              }}
            >
              Nama Customer
            </div>
            <div
              style={{
                position: 'absolute',
                top: '42.2%',
                left: '2%',
                fontSize: 'clamp(6.5px, 0.85vw, 10px)',
                color: '#0f172a',
              }}
            >
              Alamat Proyek
            </div>

            {/* Tabel 2x4 Kiri (Tanggal, No Polisi, Klas Mutu, Volume | No. Ritase, Supir, Slump, Remarks) */}
            <table
              style={{
                position: 'absolute',
                top: '55.5%',
                left: '0%',
                width: '100%',
                height: '24.5%',
                borderCollapse: 'collapse',
                fontSize: 'clamp(6px, 0.8vw, 9.5px)',
                color: '#0f172a',
              }}
            >
              <tbody>
                <tr style={{ borderTop: '1px solid #334155', borderBottom: '1px solid #64748b' }}>
                  <td style={{ width: '46%', paddingLeft: '2%' }}>Tanggal</td>
                  <td style={{ width: '21%', borderLeft: '1px solid #334155', paddingLeft: '2%' }}>
                    No. Ritase
                  </td>
                  <td style={{ width: '33%', borderLeft: '1px solid #334155' }} />
                </tr>
                <tr style={{ borderBottom: '1px solid #64748b' }}>
                  <td style={{ paddingLeft: '2%' }}>No Polisi</td>
                  <td style={{ borderLeft: '1px solid #334155', paddingLeft: '2%' }}>Supir</td>
                  <td style={{ borderLeft: '1px solid #334155' }} />
                </tr>
                <tr style={{ borderBottom: '1px solid #64748b' }}>
                  <td style={{ paddingLeft: '2%' }}>Klas Mutu</td>
                  <td style={{ borderLeft: '1px solid #334155', paddingLeft: '2%' }}>Slump</td>
                  <td
                    style={{
                      borderLeft: '1px solid #334155',
                      textAlign: 'right',
                      paddingRight: '3%',
                    }}
                  >
                    cm
                  </td>
                </tr>
                <tr style={{ borderBottom: '1px solid #334155' }}>
                  <td
                    style={{
                      paddingLeft: '2%',
                      position: 'relative',
                    }}
                  >
                    <span>Volume</span>
                    <span style={{ float: 'right', paddingRight: '4%' }}>m³</span>
                  </td>
                  <td style={{ borderLeft: '1px solid #334155', paddingLeft: '2%' }}>Remarks</td>
                  <td
                    style={{
                      borderLeft: '1px solid #334155',
                      textAlign: 'right',
                      paddingRight: '3%',
                    }}
                  >
                    m³
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Media Cor & Note */}
            <div
              style={{
                position: 'absolute',
                top: '81.5%',
                left: '0%',
                width: '100%',
                borderBottom: '1px solid #64748b',
                paddingBottom: '1%',
                paddingLeft: '2%',
                fontSize: 'clamp(6px, 0.8vw, 9.5px)',
              }}
            >
              Media Cor
            </div>
            <div
              style={{
                position: 'absolute',
                top: '87.5%',
                left: '0%',
                width: '100%',
                height: '11%',
                borderBottom: '1px solid #334155',
                paddingLeft: '2%',
                fontSize: 'clamp(6px, 0.8vw, 9.5px)',
              }}
            >
              Note
            </div>
          </div>

          {/* KANAN: FM-FRP-42-00 + Kotak Ketentuan + Kotak Jam & Tanda Tangan */}
          <div
            style={{
              position: 'absolute',
              left: '48%',
              top: '3.5%',
              width: '49.5%',
              height: '92%',
            }}
          >
            <div
              style={{
                textAlign: 'right',
                fontSize: 'clamp(6.5px, 0.85vw, 10px)',
                fontWeight: 700,
                marginBottom: '1%',
              }}
            >
              FM-FRP-42-00
            </div>

            {/* Kotak Ketentuan Penerimaan */}
            <div
              style={{
                border: '1px solid #334155',
                padding: '2% 2.5%',
                height: '66.5%',
                fontSize: 'clamp(5px, 0.68vw, 8px)',
                lineHeight: 1.24,
                overflow: 'hidden',
              }}
            >
              <div>Diisi Penerimaan Barang, berikan tanda (x atau V) bila benar.</div>
              <div>□ Penambahan Air : ..................................................</div>
              <div>□ Penambahan Additif : .............................................</div>
              <div>□ Penambahan Material : ...........................................</div>
              <div>□ Penambahan Semen : .............................................</div>
              <div style={{ fontStyle: 'italic', marginTop: '1%' }}>
                Penerimaan barang mengerti dan setuju dengan ketentuan sebagai berikut :
              </div>
              <div>
                Pihak penjual tidak lagi bertanggung jawab atas mutu dan atau volume beton yang ada...
              </div>
              <div>1. Apabila pihak penerima / pembeli barang menambahkan Air / Additif / Material / Semen.</div>
              <div>2. Apabila penerima barang tidak melakukan pemadatan dan perawatan (curing) beton.</div>
              <div>3. Apabila waktu bongkar melebihi batas waktu setting 3 (tiga) jam dari jam kirim (C-A).</div>
              <div>4. Komplain volume secara tertulis lebih dari 2 x 24 jam sejak tgl pengiriman.</div>
            </div>

            {/* Kotak Jam Kirim / Terima / Selesai + Nama & Ttd Pengirim / Penerima */}
            <table
              style={{
                width: '100%',
                height: '26%',
                marginTop: '1.2%',
                borderCollapse: 'collapse',
                border: '1px solid #334155',
                fontSize: 'clamp(5.5px, 0.72vw, 8.5px)',
              }}
            >
              <tbody>
                <tr style={{ height: '30%', borderBottom: '1px solid #334155' }}>
                  <td style={{ width: '34%', borderRight: '1px solid #334155', padding: '1% 2%', verticalAlign: 'top' }}>
                    Jam<br />Kirim (A) :
                  </td>
                  <td style={{ width: '33%', borderRight: '1px solid #334155', padding: '1% 2%', verticalAlign: 'top' }}>
                    Jam<br />Terima (B) :
                  </td>
                  <td style={{ width: '33%', padding: '1% 2%', verticalAlign: 'top' }}>
                    Jam<br />Selesai (C) :
                  </td>
                </tr>
                <tr style={{ height: '70%' }}>
                  <td style={{ borderRight: '1px solid #334155', padding: '1.5% 2%', verticalAlign: 'top' }}>
                    Nama &amp; Ttd Pengirim
                  </td>
                  <td style={{ borderRight: '1px solid #334155', padding: '1.5% 2%', verticalAlign: 'top' }}>
                    Nama &amp; Ttd Penerima
                  </td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* LAPISAN DATA DINAMIS YANG AKAN DICETAK KE BLANGKO */}
      <div className="absolute inset-0" style={{ fontFamily: fontCss }}>
        {DELIVERY_TICKET_FIELD_ORDER.map((key) => {
          const cfg = layout.fields[key];
          if (!cfg || !cfg.visible) return null;

          const text = values[key];
          const isSelected = interactive && selectedField === key;
          const leftPct = ((cfg.xMm + layout.globalOffsetXMm) / layout.paperWidthMm) * 100;
          const topPct = ((cfg.yMm + layout.globalOffsetYMm) / layout.paperHeightMm) * 100;
          const widthPct = (cfg.widthMm / layout.paperWidthMm) * 100;
          const isMultiLine = key === 'alamatProyek' || key === 'note';

          // Skala font proporsional terhadap lebar pratinjau agar tetap WYSIWYG
          const fontScaleVw = (cfg.fontSizePt / 10) * 1.05;

          return (
            <div
              key={key}
              onPointerDown={(e) => handleFieldPointerDown(e, key)}
              onClick={(e) => {
                if (!interactive) return;
                e.stopPropagation();
                onSelectField?.(key);
              }}
              title={interactive ? `${cfg.label} (X:${cfg.xMm}mm, Y:${cfg.yMm}mm) — Geser untuk mengatur posisi` : cfg.label}
              style={{
                position: 'absolute',
                left: `${leftPct}%`,
                top: `${topPct}%`,
                width: `${widthPct}%`,
                fontSize: `clamp(7px, ${fontScaleVw}vw, ${cfg.fontSizePt * 1.45}px)`,
                fontWeight: cfg.bold ? 700 : 500,
                textAlign: cfg.align,
                whiteSpace: isMultiLine ? 'normal' : 'nowrap',
                lineHeight: isMultiLine ? 1.18 : 1.1,
                color: '#000000',
              }}
              className={`rounded-xs transition-shadow ${
                interactive
                  ? isSelected
                    ? 'cursor-move bg-cyan-300/45 ring-2 ring-cyan-600 z-20 px-0.5'
                    : 'cursor-move bg-amber-200/35 hover:bg-cyan-200/40 hover:ring-1 hover:ring-cyan-500 z-10 px-0.5'
                  : 'pointer-events-none'
              }`}
            >
              {text || (interactive ? `[${cfg.label.split(' ')[0]}]` : '')}
            </div>
          );
        })}
      </div>
    </div>
  );
};
