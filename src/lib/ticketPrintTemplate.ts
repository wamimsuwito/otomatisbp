/**
 * Template HTML Cetak Bukti Penimbangan Khusus Continuous Paper Setengah A4 (5.5 inch / 210mm x 139.7mm)
 * & Printer Dot Matrix (Epson LX-310 / LQ-310 / sejenisnya).
 *
 * Prinsip teknis Dot Matrix:
 * 1. Tinggi konten dijaga ketat ~105-112mm (dari batas kertas 139.7mm / 5.5 inch) agar 100% muat 1 lembar.
 * 2. Seluruh teks & garis menggunakan HITAM MURNI (#000000) tanpa warna abu-abu/biru/merah & tanpa background arsir,
 *    sehingga driver printer tidak melakukan halftoning/dithering (pukulan jarum 100% padat & pekat di lembar ke-1).
 * 3. Ketebalan huruf minimal font-weight: 700 (Bold) dengan font sans-serif tebal (Tahoma/Arial) agar goresan
 *    pita tinta tampak gelap, tajam, dan mudah dibaca di lembar asli maupun tembusan karbon.
 */

import { IS_DEMO_MODE } from './demoMode';

export interface TicketPrintOptions {
  companyLogo?: string;
  companyName: string;
  companyTagline: string;
  batchingPlantCode: string;
  activeOperatorName?: string;
  isReprint?: boolean;
  isDemo?: boolean;
}

function escapePrintHtml(str: any): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Menyembunyikan teks otomatis "Order Telegram (...)" pada printout Bukti Timbang
 * agar kolom Nama Pelanggan tampil kosong bila order Telegram tidak menyertakan nama proyek/pelanggan.
 */
export function sanitizePrintoutPelanggan(raw?: string | null): string {
  const val = String(raw ?? '').trim();
  if (!val) return '';
  if (/^order\s+telegram\b/i.test(val)) return '';
  return val;
}

function normalizeTicketMutu(name?: string | null): string {
  if (!name) return '-';
  return String(name).replace(/^\s*beton\s+/i, '').trim() || '-';
}

function formatTicketSlump(raw?: string | number | null): string {
  const s = String(raw ?? '').trim();
  if (!s) return '12 ± 2 cm';
  if (/[±]|(\+\s*\/?\s*[-_])/i.test(s)) {
    return s.replace(/\s*\+\s*\/?\s*[-_]\s*/g, ' ± ');
  }
  const numMatch = s.match(/(\d+(?:[.,]\d+)?)/);
  if (numMatch) {
    const num = numMatch[1].replace(',', '.');
    return `${num} ± 2 cm`;
  }
  return `${s} ± 2`;
}

export function buildHalfA4DotMatrixTicketHtml(log: any, opts: TicketPrintOptions): string {
  const operatorDisplayName = (log?.operatorName || opts.activeOperatorName || '').trim();
  const targets = log?.targets || { pasir1: 0, pasir2: 0, batu1: 0, batu2: 0, semen: 0, air: 0 };
  const actuals = log?.actuals || { pasir1: 0, pasir2: 0, batu1: 0, batu2: 0, semen: 0, air: 0 };

  const qPasir1 = log?.quarryPasir1 ?? '';
  const qPasir2 = log?.quarryPasir2 ?? '';
  const qBatu1 = log?.quarryBatu1 ?? '';
  const qBatu2 = log?.quarryBatu2 ?? '';

  const labelPasir1 = qPasir1 ? `Pasir 1 / ${qPasir1}` : 'Pasir 1';
  const labelPasir2 = qPasir2 ? `Pasir 2 / ${qPasir2}` : 'Pasir 2';
  const labelBatu1 = qBatu1 ? `Batu 1 / ${qBatu1}` : 'Batu 1';
  const labelBatu2 = qBatu2 ? `Batu 2 / ${qBatu2}` : 'Batu 2';

  const roundKg = (val: any): number => {
    if (val === undefined || val === null || isNaN(Number(val))) return 0;
    return Math.round(Number(val));
  };

  const formatVal = (val: any) => roundKg(val).toString();

  const isAllActualsZero =
    (Number(actuals.pasir1) || 0) +
      (Number(actuals.pasir2) || 0) +
      (Number(actuals.batu1) || 0) +
      (Number(actuals.batu2) || 0) +
      (Number(actuals.semen) || 0) +
      (Number(actuals.air) || 0) ===
    0;

  const rawMode = String(log?.productionMode || 'AUTO').toUpperCase();
  const modeLabel =
    rawMode === 'SEMI_AUTO' || rawMode === 'SEMI-AUTO'
      ? 'SEMI-AUTO'
      : rawMode === 'AUTO'
        ? 'AUTO'
        : 'MANUAL';
  const isManualOrHasActuals =
    rawMode === 'MANUAL' || rawMode === 'SEMI_AUTO' || rawMode === 'SEMI-AUTO' || !isAllActualsZero;

  const actPasir1 = isManualOrHasActuals ? Number(actuals.pasir1) || 0 : targets.pasir1;
  const actPasir2 = isManualOrHasActuals ? Number(actuals.pasir2) || 0 : targets.pasir2;
  const actBatu1 = isManualOrHasActuals ? Number(actuals.batu1) || 0 : targets.batu1;
  const actBatu2 = isManualOrHasActuals ? Number(actuals.batu2) || 0 : targets.batu2;
  const actSemen = isManualOrHasActuals ? Number(actuals.semen) || 0 : targets.semen;
  const actAir = isManualOrHasActuals ? Number(actuals.air) || 0 : targets.air;

  const computeDev = (act: any, tgt: any) => {
    const a = roundKg(act);
    const t = roundKg(tgt);
    if (t === 0 && a === 0) return 0;
    return a - t;
  };

  const formatDev = (val: number) => {
    const rounded = Math.round(val);
    if (rounded === 0) return '0';
    return rounded > 0 ? `+${rounded}` : `-${Math.abs(rounded)}`;
  };

  const printTime = new Date()
    .toLocaleString('id-ID', {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    .replace(/\./g, ':');

  let dateStr = '';
  if (log?.timestamp) {
    const dt = typeof log.timestamp === 'string' ? new Date(log.timestamp) : log.timestamp;
    if (dt instanceof Date && !isNaN(dt.getTime())) {
      dateStr = `${dt.getDate()}/${dt.getMonth() + 1}/${dt.getFullYear()}`;
    } else {
      dateStr = String(log.timestamp).split(',')[0];
    }
  } else {
    const d = new Date();
    dateStr = `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
  }

  const rows = [
    { label: labelPasir1, tgt: targets.pasir1, act: actPasir1, dev: computeDev(actPasir1, targets.pasir1) },
    { label: labelPasir2, tgt: targets.pasir2, act: actPasir2, dev: computeDev(actPasir2, targets.pasir2) },
    { label: labelBatu1, tgt: targets.batu1, act: actBatu1, dev: computeDev(actBatu1, targets.batu1) },
    { label: labelBatu2, tgt: targets.batu2, act: actBatu2, dev: computeDev(actBatu2, targets.batu2) },
    { label: 'Semen', tgt: targets.semen, act: actSemen, dev: computeDev(actSemen, targets.semen) },
    { label: 'Air', tgt: targets.air, act: actAir, dev: computeDev(actAir, targets.air) },
  ];

  const logoHtml = opts.companyLogo
    ? `<img src="${escapePrintHtml(opts.companyLogo)}" class="logo-img" alt="Logo" />`
    : `<div class="logo-box">PT FARIKA<br>RIAU<br>PERKASA</div>`;

  const isDemoTicket = opts.isDemo ?? IS_DEMO_MODE;

  const docTitle = isDemoTicket
    ? `VERSI DEMO - BUKTI TIMBANG SIMULASI (${escapePrintHtml(opts.batchingPlantCode)})`
    : opts.isReprint
      ? `SALINAN BUKTI TIMBANG (${escapePrintHtml(opts.batchingPlantCode)})`
      : `BUKTI TIMBANG (${escapePrintHtml(opts.batchingPlantCode)})`;

  const footerNote = isDemoTicket
    ? `*** VERSI DEMO - HANYA UNTUK SIMULASI - BUKAN TIKET RESMI *** | Waktu: ${escapePrintHtml(printTime)}`
    : opts.isReprint
      ? `Dokumen dicetak ulang otomatis oleh sistem | Waktu Cetak Ulang: ${escapePrintHtml(printTime)}`
      : `Dokumen ini dibuat secara otomatis oleh sistem | Waktu Cetak: ${escapePrintHtml(printTime)}`;

  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>Bukti Timbang ${escapePrintHtml(log?.id || '')}</title>
<style>
  @page {
    size: 210mm 139.7mm;
    margin: 3.5mm 6mm;
  }
  * {
    box-sizing: border-box;
    color: #000000 !important;
    border-color: #000000 !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
    -webkit-font-smoothing: none !important;
    text-rendering: optimizeSpeed !important;
  }
  html, body {
    width: 100%;
    max-height: 132mm;
    margin: 0;
    padding: 0;
    background: #ffffff !important;
    color: #000000 !important;
    font-family: Tahoma, Arial, Helvetica, sans-serif;
    font-size: 10.5px;
    font-weight: 700;
    line-height: 1.22;
    overflow: hidden;
    page-break-after: avoid;
    page-break-inside: avoid;
    break-inside: avoid;
  }
  .sheet {
    width: 100%;
    background: #ffffff;
    padding: 0;
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-bottom: 2px solid #000000;
    padding-bottom: 4px;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .logo-img {
    width: 36px;
    height: 36px;
    border-radius: 50%;
    object-fit: cover;
    border: 1.5px solid #000000;
    filter: grayscale(100%) contrast(280%) brightness(85%);
  }
  .logo-box {
    width: 36px;
    height: 36px;
    border-radius: 50%;
    border: 2px solid #000000;
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 900;
    text-align: center;
    font-size: 6.5px;
    line-height: 1.05;
  }
  .company-name {
    font-size: 14px;
    font-weight: 900;
    text-transform: uppercase;
    margin: 0;
    letter-spacing: 0.3px;
  }
  .tagline {
    font-size: 9px;
    font-weight: 800;
    text-transform: uppercase;
    margin-top: 1px;
  }
  .addr {
    font-size: 8.5px;
    font-weight: 700;
    margin-top: 1px;
  }
  .seri {
    text-align: right;
    font-size: 9.5px;
    font-weight: 700;
    white-space: nowrap;
  }
  .seri strong {
    display: block;
    font-size: 11px;
    font-weight: 900;
    margin-top: 1px;
  }
  .banner {
    margin: 4px 0;
    background: #ffffff !important;
    border: 1.5px solid #000000;
    padding: 2.5px 8px;
    text-align: center;
  }
  .banner-title {
    font-weight: 900;
    letter-spacing: 1px;
    font-size: 11.5px;
    text-transform: uppercase;
    margin-right: 8px;
  }
  .badge {
    display: inline-block;
    background: #ffffff !important;
    color: #000000 !important;
    border: 1.5px solid #000000;
    font-size: 9px;
    font-weight: 900;
    padding: 1px 6px;
  }
  .meta-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    border-bottom: 1.5px dashed #000000;
    padding-bottom: 4px;
    margin-bottom: 4px;
    font-size: 10px;
    font-weight: 700;
  }
  .meta-col-right {
    border-left: 1.5px solid #000000;
    padding-left: 10px;
  }
  .meta-row {
    display: flex;
    margin-bottom: 1.5px;
    line-height: 1.22;
  }
  .meta-lbl {
    width: 96px;
    font-weight: 700;
    flex-shrink: 0;
  }
  .meta-sep {
    margin-right: 5px;
    font-weight: 900;
  }
  .meta-val {
    font-weight: 900;
    text-transform: uppercase;
    word-break: break-word;
  }
  .table-caption {
    text-align: center;
    font-size: 9px;
    font-weight: 900;
    text-transform: uppercase;
    margin-bottom: 2px;
    letter-spacing: 0.5px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 10.5px;
    font-weight: 700;
    background: #ffffff !important;
  }
  th, td {
    border: 1.5px solid #000000;
    padding: 2.5px 6px;
    background: #ffffff !important;
    line-height: 1.18;
  }
  th {
    font-weight: 900;
    text-align: center;
    text-transform: uppercase;
  }
  th.left, td.left {
    text-align: left;
    font-weight: 800;
  }
  td.num {
    text-align: center;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }
  .signs {
    display: grid;
    grid-template-columns: 1fr 1fr 1fr;
    gap: 14px;
    text-align: center;
    margin-top: 7px;
    font-size: 9.5px;
    font-weight: 800;
  }
  .sign-box {
    height: 46px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    align-items: center;
  }
  .sign-line {
    width: 85%;
    border-bottom: 1.5px solid #000000;
  }
  .footer {
    margin-top: 6px;
    border-top: 1.5px solid #000000;
    padding-top: 3px;
    text-align: center;
    font-size: 8px;
    font-weight: 700;
  }
</style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div class="brand">
        ${logoHtml}
        <div>
          <div class="company-name">${escapePrintHtml(opts.companyName || 'PT FARIKA RIAU PERKASA')}</div>
          <div class="tagline">${escapePrintHtml(opts.companyTagline || 'ONE STOP CONCRETE SOLUTION')}</div>
          <div class="addr">Jl Soekarno - Hatta Komplek SKA Blok E 62 Telp. 0761-571655</div>
        </div>
      </div>
      <div class="seri">
        No. Seri:
        <strong>BP-${escapePrintHtml(opts.batchingPlantCode)}-${escapePrintHtml(log?.id || '000000')}</strong>
      </div>
    </div>
    ${
      isDemoTicket
        ? `<div style="border:2px dashed #000000;padding:3px 6px;margin-top:4px;text-align:center;font-size:10px;font-weight:900;letter-spacing:0.6px;text-transform:uppercase;">*** VERSI DEMO — HANYA UNTUK SIMULASI — BUKAN SURAT JALAN / TIKET RESMI ***</div>`
        : ''
    }
    <div class="banner">
      <span class="banner-title">${docTitle}</span>
      <span class="badge">${escapePrintHtml(isDemoTicket ? 'DEMO' : modeLabel)}</span>
    </div>
    <div class="meta-grid">
      <div>
        <div class="meta-row"><span class="meta-lbl">Tanggal</span><span class="meta-sep">:</span><span class="meta-val">${escapePrintHtml(dateStr)}</span></div>
        <div class="meta-row"><span class="meta-lbl">Nama Pelanggan</span><span class="meta-sep">:</span><span class="meta-val">${escapePrintHtml(sanitizePrintoutPelanggan(log?.pelanggan))}</span></div>
        <div class="meta-row"><span class="meta-lbl">Lokasi Proyek</span><span class="meta-sep">:</span><span class="meta-val">${escapePrintHtml(String(log?.lokasi ?? '').trim())}</span></div>
        <div class="meta-row"><span class="meta-lbl">Mutu Beton</span><span class="meta-sep">:</span><span class="meta-val">${escapePrintHtml(normalizeTicketMutu(log?.recipeName))}</span></div>
        <div class="meta-row"><span class="meta-lbl">Slump</span><span class="meta-sep">:</span><span class="meta-val">${escapePrintHtml(formatTicketSlump(log?.slump))}</span></div>
        <div class="meta-row"><span class="meta-lbl">Volume</span><span class="meta-sep">:</span><span class="meta-val">${escapePrintHtml(log?.volume || '1')} M³</span></div>
      </div>
      <div class="meta-col-right">
        <div class="meta-row"><span class="meta-lbl">Jam Mulai</span><span class="meta-sep">:</span><span class="meta-val">${escapePrintHtml(log?.startTime || '-')}</span></div>
        <div class="meta-row"><span class="meta-lbl">Jam Selesai</span><span class="meta-sep">:</span><span class="meta-val">${escapePrintHtml(log?.endTime || '-')}</span></div>
        <div class="meta-row"><span class="meta-lbl">Nama Sopir</span><span class="meta-sep">:</span><span class="meta-val">${escapePrintHtml(log?.sopir || '-')}</span></div>
        <div class="meta-row"><span class="meta-lbl">Nomor Mobil</span><span class="meta-sep">:</span><span class="meta-val">${escapePrintHtml(log?.noKendaraan || '-')}</span></div>
        <div class="meta-row"><span class="meta-lbl">Operator Plant</span><span class="meta-sep">:</span><span class="meta-val">${escapePrintHtml(operatorDisplayName || '-')}</span></div>
      </div>
    </div>
    <div class="table-caption">Aktual Penimbangan (Kg)</div>
    <table>
      <thead>
        <tr>
          <th class="left" style="width:28%;">Material</th>
          <th style="width:24%;">Target</th>
          <th style="width:24%;">Realisasi</th>
          <th style="width:24%;">Deviasi</th>
        </tr>
      </thead>
      <tbody>
        ${rows
          .map(
            (r) => `<tr>
          <td class="left">${escapePrintHtml(r.label)}</td>
          <td class="num">${escapePrintHtml(formatVal(r.tgt))}</td>
          <td class="num">${escapePrintHtml(formatVal(r.act))}</td>
          <td class="num">${escapePrintHtml(formatDev(r.dev))}</td>
        </tr>`
          )
          .join('')}
      </tbody>
    </table>
    <div class="signs">
      <div class="sign-box"><strong>Penerima,</strong><div class="sign-line"></div></div>
      <div class="sign-box"><strong>Operator,</strong><div style="width:100%;display:flex;flex-direction:column;align-items:center;gap:2px;">${operatorDisplayName ? `<span style="font-weight:900;text-transform:uppercase;">${escapePrintHtml(operatorDisplayName)}</span>` : ''}<div class="sign-line"></div></div></div>
      <div class="sign-box"><strong>Quality Control,</strong><div class="sign-line"></div></div>
    </div>
    <div class="footer">${footerNote}</div>
  </div>
</body>
</html>`;
}
