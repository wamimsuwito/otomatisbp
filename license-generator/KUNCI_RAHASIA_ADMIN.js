// ============================================================================
// KUNCI RAHASIA ADMIN (PRIVATE KEY ECDSA P-256) - LISA BATCH PLANT HMI
// ============================================================================
// PENTING:
// 1. SIMPAN FILE INI HANYA DI FLASHDISK / LAPTOP PRIBADI PEMILIK APLIKASI.
// 2. JANGAN PERNAH BAGIKAN FILE INI KE KLIEN ATAU KOMPUTER PLANT.
// 3. Aplikasi HMI di komputer plant HANYA menyimpan Public Key (tidak bisa
//    membuat kode lisensi baru).
// ============================================================================
window.LISA_ADMIN_SIGNING_KEY = {
  curve: "P-256",
  privHex: "15dfd4f1bff18a572045f54b52b10da5fd8df60fb772309d31c7afc853d74f08",
  pubXHex: "0c6ec7727727b348106ec48502cfe08a7b3982800c5a6ae3ae75dc2764f284de",
  pubYHex: "5efd17ef730d7abe92738c7ff80b4ba0227d89fb56b94df94fd9d7ded2a64ca8",
  pubPem:
    "-----BEGIN PUBLIC KEY-----\n" +
    "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEDG7Hcncns0gQbsSFAs/gins5goAM\n" +
    "WmrjrnXcJ2TyhN5e/Rfvcw16vpJzjH/4C0ugIn2J+1a5TflP2dfe0qZMqA==\n" +
    "-----END PUBLIC KEY-----\n"
};
