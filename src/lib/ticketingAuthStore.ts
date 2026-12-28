// Local user authentication & role management store for Lisa Admin Ticketing
// Roles: 'admin' (User Management), 'admin_ticketing' (Ticketing Workspace), 'kepala_produksi' (Read-Only Ticketing + Laporan), 'kepala_qc' (QC Workspace & RFI), 'logistik_material_bbm' (Rencana & Pemasukan Material)

export type TicketingUserRole =
  | 'admin'
  | 'admin_ticketing'
  | 'kepala_produksi'
  | 'kepala_qc'
  | 'logistik_material_bbm';

export interface TicketingUser {
  id: string;
  username: string;
  fullName: string;
  role: TicketingUserRole;
  passwordHash: string;
  salt: string;
  createdAt: string;
  isDefaultAdmin?: boolean;
}

const STORAGE_KEY_TICKETING_USERS = 'lisa_ticketing_users_v1';

// Pure-JS SHA-256 digest (synchronous, works in all browser & Electron file:// contexts)
function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);

  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);

  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const W = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      W[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = ((W[i - 15] >>> 7) | (W[i - 15] << 25)) ^ ((W[i - 15] >>> 18) | (W[i - 15] << 14)) ^ (W[i - 15] >>> 3);
      const s1 = ((W[i - 2] >>> 17) | (W[i - 2] << 15)) ^ ((W[i - 2] >>> 19) | (W[i - 2] << 13)) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  return Array.from(H)
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

function generateSalt(): string {
  try {
    const arr = new Uint8Array(12);
    crypto.getRandomValues(arr);
    return Array.from(arr)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function hashPassword(password: string, salt: string): string {
  return sha256Hex(`lisa_tkt::${salt}::${password}`);
}

function buildDefaultAdminUser(): TicketingUser {
  const salt = 'default_admin_seed_v1';
  return {
    id: 'USR-ADMIN-DEFAULT',
    username: 'admin',
    fullName: 'Administrator',
    role: 'admin',
    salt,
    passwordHash: hashPassword('admin', salt),
    createdAt: new Date().toISOString(),
    isDefaultAdmin: true,
  };
}

export function getTicketingRoleLabel(role: TicketingUserRole): string {
  if (role === 'admin') return 'Admin';
  if (role === 'kepala_produksi') return 'Kepala Produksi';
  if (role === 'kepala_qc') return 'Kepala QC';
  if (role === 'logistik_material_bbm') return 'Logistik Material & BBM';
  return 'Admin Ticketing';
}

export function saveTicketingUsers(users: TicketingUser[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_TICKETING_USERS, JSON.stringify(users));
  } catch {
    // ignore storage errors
  }
}

export function loadTicketingUsers(): TicketingUser[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_TICKETING_USERS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const valid: TicketingUser[] = parsed
          .filter(
            (u) =>
              u &&
              typeof u.id === 'string' &&
              typeof u.username === 'string' &&
              u.username.trim() !== '' &&
              typeof u.passwordHash === 'string' &&
              typeof u.salt === 'string' &&
              (u.role === 'admin' ||
                u.role === 'admin_ticketing' ||
                u.role === 'kepala_produksi' ||
                u.role === 'kepala_qc' ||
                u.role === 'logistik_material_bbm')
          )
          .map((u) => ({
            id: u.id,
            username: u.username.trim(),
            fullName: typeof u.fullName === 'string' && u.fullName.trim() ? u.fullName.trim() : u.username.trim(),
            role: u.role as TicketingUserRole,
            passwordHash: u.passwordHash,
            salt: u.salt,
            createdAt: typeof u.createdAt === 'string' ? u.createdAt : new Date().toISOString(),
            isDefaultAdmin: Boolean(u.isDefaultAdmin),
          }));

        if (valid.length > 0) {
          // Pastikan selalu ada minimal 1 akun Admin agar sistem tidak terkunci
          const hasAdmin = valid.some((u) => u.role === 'admin');
          if (!hasAdmin) {
            const seeded = [buildDefaultAdminUser(), ...valid];
            saveTicketingUsers(seeded);
            return seeded;
          }
          return valid;
        }
      }
    }
  } catch {
    // ignore parse errors
  }

  const initial = [buildDefaultAdminUser()];
  saveTicketingUsers(initial);
  return initial;
}

export function authenticateTicketingUser(
  usernameInput: string,
  passwordInput: string
): TicketingUser | null {
  const cleanUser = usernameInput.trim().toLowerCase();
  if (!cleanUser || !passwordInput) return null;

  const users = loadTicketingUsers();
  const matched = users.find((u) => u.username.trim().toLowerCase() === cleanUser);
  if (!matched) return null;

  const candidateHash = hashPassword(passwordInput, matched.salt);
  if (candidateHash !== matched.passwordHash) return null;

  return matched;
}

export function createTicketingUser(params: {
  username: string;
  fullName: string;
  password: string;
  role: TicketingUserRole;
}): { ok: true; user: TicketingUser; users: TicketingUser[] } | { ok: false; error: string } {
  const cleanUsername = params.username.trim();
  const cleanFullName = params.fullName.trim() || cleanUsername;
  const rawPassword = params.password;

  if (!cleanUsername) {
    return { ok: false, error: 'Username wajib diisi.' };
  }
  if (cleanUsername.length < 3) {
    return { ok: false, error: 'Username minimal 3 karakter.' };
  }
  if (!/^[a-zA-Z0-9._-]+$/.test(cleanUsername)) {
    return { ok: false, error: 'Username hanya boleh berisi huruf, angka, titik, garis bawah (_), atau strip (-).' };
  }
  if (!rawPassword || rawPassword.length < 4) {
    return { ok: false, error: 'Password minimal 4 karakter.' };
  }
  if (
    params.role !== 'admin' &&
    params.role !== 'admin_ticketing' &&
    params.role !== 'kepala_produksi' &&
    params.role !== 'kepala_qc' &&
    params.role !== 'logistik_material_bbm'
  ) {
    return {
      ok: false,
      error:
        'Jabatan tidak valid. Pilih Admin, Admin Ticketing, Kepala Produksi, Kepala QC, atau Logistik Material & BBM.',
    };
  }

  const users = loadTicketingUsers();
  const duplicate = users.some(
    (u) => u.username.trim().toLowerCase() === cleanUsername.toLowerCase()
  );
  if (duplicate) {
    return { ok: false, error: `Username "${cleanUsername}" sudah terdaftar. Gunakan username lain.` };
  }

  const salt = generateSalt();
  const newUser: TicketingUser = {
    id: `USR-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
    username: cleanUsername,
    fullName: cleanFullName,
    role: params.role,
    salt,
    passwordHash: hashPassword(rawPassword, salt),
    createdAt: new Date().toISOString(),
  };

  const nextUsers = [...users, newUser];
  saveTicketingUsers(nextUsers);
  return { ok: true, user: newUser, users: nextUsers };
}

export function deleteTicketingUser(
  userId: string,
  currentUserId: string
): { ok: true; users: TicketingUser[] } | { ok: false; error: string } {
  if (userId === currentUserId) {
    return { ok: false, error: 'Akun yang sedang login tidak dapat dihapus.' };
  }

  const users = loadTicketingUsers();
  const target = users.find((u) => u.id === userId);
  if (!target) {
    return { ok: false, error: 'User tidak ditemukan.' };
  }

  if (target.role === 'admin') {
    const adminCount = users.filter((u) => u.role === 'admin').length;
    if (adminCount <= 1) {
      return { ok: false, error: 'Minimal harus tersisa 1 akun dengan jabatan Admin.' };
    }
  }

  const nextUsers = users.filter((u) => u.id !== userId);
  saveTicketingUsers(nextUsers);
  return { ok: true, users: nextUsers };
}
