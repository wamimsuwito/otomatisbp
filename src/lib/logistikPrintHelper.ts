// Clean A4 Landscape print/PDF helper for Logistik Material & BBM reports
// Renders crisp white-background report via hidden iframe so it works reliably in browsers & Electron .exe

import type { RealisasiSheetHeaderConfig } from './ticketingStore';

function escapeHtml(raw: string | number | undefined | null): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface PrintReportKpi {
  label: string;
  value: string;
}

export interface PrintReportOptions {
  companyProfile: RealisasiSheetHeaderConfig;
  title: string;
  subtitle?: string;
  printedBy?: string;
  kpis?: PrintReportKpi[];
  headers: string[];
  rows: Array<{
    cells: string[];
    aligns?: Array<'left' | 'center' | 'right'>;
    subNote?: string;
  }>;
  extraSectionsHtml?: string;
}

export function printLogistikReport(opts: PrintReportOptions): void {
  const companyName = escapeHtml(opts.companyProfile.companyName || 'PT FARIKA RIAU PERKASA');
  const siteName = escapeHtml(opts.companyProfile.siteName || 'Site Batching Plant');
  const logoImg = opts.companyProfile.logoDataUrl
    ? `<img src="${escapeHtml(opts.companyProfile.logoDataUrl)}" alt="Logo" style="width:48px;height:48px;object-fit:contain;border:1px solid #cbd5e1;border-radius:6px;padding:2px;background:#fff;" />`
    : '';
  const printedAt = new Date().toLocaleString('id-ID', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const kpiHtml =
    opts.kpis && opts.kpis.length > 0
      ? `<div class="kpi-grid">${opts.kpis
          .map(
            (k) =>
              `<div class="kpi-card"><div class="kpi-label">${escapeHtml(
                k.label
              )}</div><div class="kpi-value">${escapeHtml(k.value)}</div></div>`
          )
          .join('')}</div>`
      : '';

  const headerRow = opts.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('');
  const bodyRows =
    opts.rows.length === 0
      ? `<tr><td colspan="${opts.headers.length}" style="text-align:center;padding:18px;color:#64748b;">Tidak ada data untuk dicetak.</td></tr>`
      : opts.rows
          .map((row) => {
            const tds = row.cells
              .map((cell, idx) => {
                const align = row.aligns?.[idx] || 'left';
                return `<td style="text-align:${align};">${escapeHtml(cell)}</td>`;
              })
              .join('');
            const sub = row.subNote
              ? `<tr class="sub-row"><td colspan="${opts.headers.length}">${escapeHtml(row.subNote)}</td></tr>`
              : '';
            return `<tr>${tds}</tr>${sub}`;
          })
          .join('');

  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(opts.title)}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      font-family: Arial, Helvetica, sans-serif;
      color: #0f172a;
      background: #ffffff;
      margin: 0;
      padding: 0;
      font-size: 11px;
    }
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 10px;
      margin-bottom: 12px;
      gap: 12px;
    }
    .header-left { display: flex; align-items: center; gap: 12px; }
    .company { font-size: 15px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.4px; }
    .site { font-size: 11px; color: #475569; margin-top: 2px; }
    .report-title { font-size: 14px; font-weight: 800; text-transform: uppercase; text-align: right; color: #0f172a; }
    .report-sub { font-size: 10.5px; color: #475569; text-align: right; margin-top: 2px; }
    .kpi-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 12px;
    }
    .kpi-card {
      flex: 1 1 120px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 7px 10px;
      background: #f8fafc;
    }
    .kpi-label { font-size: 9.5px; font-weight: 700; text-transform: uppercase; color: #475569; }
    .kpi-value { font-size: 14px; font-weight: 800; color: #0f172a; margin-top: 3px; font-family: monospace; }
    table { width: 100%; border-collapse: collapse; margin-top: 4px; }
    th {
      background: #e2e8f0;
      color: #0f172a;
      font-size: 9.5px;
      font-weight: 800;
      text-transform: uppercase;
      padding: 6px 7px;
      border: 1px solid #94a3b8;
      text-align: left;
    }
    td {
      padding: 6px 7px;
      border: 1px solid #cbd5e1;
      vertical-align: top;
      font-size: 10.5px;
    }
    tr.sub-row td {
      background: #f1f5f9;
      font-size: 9.5px;
      color: #334155;
      font-family: monospace;
      padding: 4px 8px;
    }
    .extra-box {
      margin-top: 12px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 8px 10px;
      background: #f8fafc;
    }
    .extra-title { font-size: 10px; font-weight: 800; text-transform: uppercase; margin-bottom: 6px; color: #0f172a; }
    .tank-grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; }
    .tank-item { border: 1px solid #cbd5e1; background: #fff; border-radius: 4px; padding: 5px 7px; font-size: 9.5px; font-family: monospace; }
    .footer {
      margin-top: 18px;
      display: flex;
      justify-content: space-between;
      font-size: 10px;
      color: #475569;
      border-top: 1px solid #cbd5e1;
      padding-top: 8px;
    }
    .sign-grid {
      margin-top: 22px;
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 24px;
      text-align: center;
      font-size: 10.5px;
    }
    .sign-space { height: 50px; }
    .sign-line { border-top: 1px solid #334155; padding-top: 4px; font-weight: 700; }
  </style>
</head>
<body>
  <div class="header">
    <div class="header-left">
      ${logoImg}
      <div>
        <div class="company">${companyName}</div>
        <div class="site">${siteName} • Divisi Logistik Material &amp; BBM</div>
      </div>
    </div>
    <div>
      <div class="report-title">${escapeHtml(opts.title)}</div>
      <div class="report-sub">${escapeHtml(opts.subtitle || `Dicetak: ${printedAt}`)}</div>
    </div>
  </div>
  ${kpiHtml}
  <table>
    <thead><tr>${headerRow}</tr></thead>
    <tbody>${bodyRows}</tbody>
  </table>
  ${opts.extraSectionsHtml || ''}
  <div class="sign-grid">
    <div><div>Dibuat Oleh (Logistik),</div><div class="sign-space"></div><div class="sign-line">${escapeHtml(opts.printedBy || '__________________')}</div></div>
    <div><div>Diperiksa Oleh (Admin Ticketing),</div><div class="sign-space"></div><div class="sign-line">__________________</div></div>
    <div><div>Mengetahui (Kepala Produksi),</div><div class="sign-space"></div><div class="sign-line">__________________</div></div>
  </div>
  <div class="footer">
    <span>Dicetak pada: ${escapeHtml(printedAt)}</span>
    <span>Dokumen Logistik Material &amp; BBM — ${companyName}</span>
  </div>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 1500);
    }
  }, 250);
}
