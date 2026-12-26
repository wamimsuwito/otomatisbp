/// <reference types="vite/client" />
/**
 * Build-time & runtime mode detection for Lisa Admin Ticketing.
 *
 * - Build HMI normal (`npm run build`, `npm run electron:pack`):
 *   `IS_TICKETING_APP === false` -> 100% aplikasi HMI Operator seperti biasa.
 * - Build Admin Ticketing (`npm run build:ticketing`, `npm run electron:pack:ticketing`):
 *   `IS_TICKETING_APP === true` -> Membuka aplikasi desktop khusus Admin Ticketing
 *   yang terhubung ke komputer HMI (BP 1, BP 2, BP 3, dst.) melalui jaringan LAN.
 * - Preview cepat di browser: dapat juga dibuka via `/ticketing` atau `?app=ticketing`.
 */
const isTicketingFromBuild = import.meta.env.VITE_APP_MODE === 'ticketing';
const isCommandCenterBuild = import.meta.env.VITE_APP_MODE === 'command-center';
const isDemoBuild = import.meta.env.VITE_DEMO_MODE === 'true';

// Sementara selama masa pengembangan Ticketing:
// Halaman pengembang (Vite dev server / preview AI Studio) default menampilkan halaman login Ticketing.
// Build Electron HMI (`npm run electron:pack`) & Build Demo (`npm run build:demo`) tetap 100% HMI.
// Untuk membuka HMI di halaman pengembang kapan saja, tambahkan `?app=hmi` di URL.
// Untuk membuka FRP Command Center kapan saja, tambahkan `?app=command-center` di URL.
const DEFAULT_DEV_PREVIEW_TO_TICKETING = true;

const isTicketingFromRuntime = (): boolean => {
  if (isCommandCenterBuild) return false;
  if (typeof window === 'undefined') return false;
  try {
    const pathname = window.location.pathname.toLowerCase();
    const params = new URLSearchParams(window.location.search);
    const appParam = (params.get('app') || '').toLowerCase();

    if (
      appParam === 'hmi' ||
      appParam === 'command-center' ||
      appParam === 'commandcenter' ||
      appParam === 'remote' ||
      pathname === '/hmi' ||
      pathname.endsWith('/hmi') ||
      pathname === '/command-center' ||
      pathname.endsWith('/command-center')
    ) {
      return false;
    }
    if (appParam === 'ticketing' || pathname === '/ticketing' || pathname.endsWith('/ticketing')) {
      return true;
    }

    if (DEFAULT_DEV_PREVIEW_TO_TICKETING && !isDemoBuild) {
      const isElectronFile = window.location.protocol === 'file:';
      const isAiStudioPreviewHost = /\.run\.app$/i.test(window.location.hostname);
      if (!isElectronFile && (import.meta.env.DEV || isAiStudioPreviewHost)) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
};

export const IS_TICKETING_APP: boolean = isTicketingFromBuild || isTicketingFromRuntime();
