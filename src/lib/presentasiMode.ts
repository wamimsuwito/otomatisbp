// Deteksi mode build terpisah khusus Video Animasi Presentasi Manajemen
// - Build terpisah: `npm run build:presentasi` (VITE_APP_MODE=presentasi)
// - Bisa juga dibuka lewat URL query `?mode=presentasi` atau hash `#presentasi`

function detectPresentasiMode(): boolean {
  try {
    if (import.meta.env.VITE_APP_MODE === 'presentasi') return true;
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'presentasi') return true;
    if (window.location.hash.toLowerCase().includes('presentasi')) return true;
  }
  return false;
}

export const IS_PRESENTASI_APP = detectPresentasiMode();
