// Deteksi mode build terpisah khusus aplikasi TV Wall Pantau-Only (100% Read-Only)
// - Build portable .exe: `npm run electron:pack:tv-wall` (VITE_APP_MODE=tv-wall)
// - Bisa juga dibuka lewat URL query `?mode=tv-wall` atau hash `#tv-wall`

function detectTvWallMode(): boolean {
  try {
    if (import.meta.env.VITE_APP_MODE === 'tv-wall') return true;
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'tv-wall') return true;
    if (window.location.hash.toLowerCase().includes('tv-wall')) return true;
  }
  return false;
}

export const IS_TV_WALL_APP = detectTvWallMode();
