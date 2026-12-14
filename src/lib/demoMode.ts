/// <reference types="vite/client" />
/**
 * Build-time Demo Mode configuration.
 *
 * - Build normal/FULL (`npm run build`, `npm run electron:pack`):
 *   `IS_DEMO_MODE === false` -> 100% aplikasi produksi penuh tanpa perubahan.
 * - Build DEMO (`npm run build:demo`, `npm run electron:pack:demo`):
 *   `IS_DEMO_MODE === true` -> Terkunci permanen pada mode SIMULASI, langsung ke layar Operator,
 *   tanpa akses Login/Admin/Setting, tanpa koneksi hardware Serial/Cloud/Telegram,
 *   dan menampilkan banner serta watermark Versi Demo.
 */
export const IS_DEMO_MODE: boolean = import.meta.env.VITE_DEMO_MODE === 'true';

export const DEMO_BANNER_PRIMARY = 'VERSI DEMO, HANYA UNTUK SIMULASI';
export const DEMO_BANNER_SECONDARY =
  'Jika ingin menggunakan aplikasi ini secara penuh, silakan hubungi pengembang aplikasi';

export const DEMO_OPERATOR_USER = {
  id: 'DEMO-OPERATOR',
  nama: 'OPERATOR DEMO',
  jabatan: 'OPERATOR',
  username: 'demo',
} as const;

/**
 * Gambar default Truck Mixer (Hino putih Farika Riau Perkasa) agar langsung tampil di layar SCADA
 * baik pada versi Full maupun versi Demo tanpa perlu upload manual terlebih dahulu.
 */
export const DEFAULT_TRUCK_IMAGE_URL =
  './assets/aistudio/White_Hino_Cement_Mixer_Truck_Cutout_cf33066c.png';
