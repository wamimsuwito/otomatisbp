/// <reference types="vite/client" />
/**
 * Build-time & runtime mode detection for FRP Command Center (Pusat Kendali Multi-Cabang).
 *
 * - Build Command Center (`npm run build:command-center`, `npm run electron:pack:command-center`):
 *   `IS_COMMAND_CENTER_APP === true` -> Membuka aplikasi desktop khusus Operator Pusat
 *   untuk memantau & mengendalikan seluruh Batching Plant cabang dalam 1 layar terpadu.
 * - Preview cepat di browser: dapat dibuka kapan saja via `?app=command-center` atau `/command-center`.
 */
const isCommandCenterFromBuild = import.meta.env.VITE_APP_MODE === 'command-center';

const isCommandCenterFromRuntime = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    const pathname = window.location.pathname.toLowerCase();
    const params = new URLSearchParams(window.location.search);
    const appParam = (params.get('app') || '').toLowerCase();

    if (
      appParam === 'command-center' ||
      appParam === 'commandcenter' ||
      appParam === 'remote' ||
      pathname === '/command-center' ||
      pathname.endsWith('/command-center')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
};

export const IS_COMMAND_CENTER_APP: boolean =
  isCommandCenterFromBuild || isCommandCenterFromRuntime();
