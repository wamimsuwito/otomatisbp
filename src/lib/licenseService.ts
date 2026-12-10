export type LicenseValidationCode =
  | "VALID"
  | "DEV_BROWSER"
  | "MISSING"
  | "INVALID_FORMAT"
  | "INVALID_SIGNATURE"
  | "MACHINE_MISMATCH"
  | "EXPIRED"
  | "CLOCK_TAMPERED"
  | "STORAGE_ERROR"
  | "READ_ERROR";

export interface LicensePayloadInfo {
  clientName: string;
  serial: string;
  machineId: string;
  issuedAt: string;
  expiresAt: string; // "YYYY-MM-DD" or "LIFETIME"
  years: number;
  isLifetime: boolean;
  daysRemaining: number | null;
}

export interface LicenseStatusResponse {
  ok: boolean;
  canceled?: boolean;
  isElectron: boolean;
  machineId: string;
  valid: boolean;
  status: LicenseValidationCode;
  reason: string | null;
  license: LicensePayloadInfo | null;
}

function getElectronApi(): any {
  if (typeof window !== "undefined" && (window as any).electronAPI) {
    return (window as any).electronAPI;
  }
  return null;
}

export function isLicenseEnforcementActive(): boolean {
  const api = getElectronApi();
  return Boolean(api && typeof api.licenseGetStatus === "function");
}

export async function getLicenseStatus(): Promise<LicenseStatusResponse> {
  const api = getElectronApi();
  if (api && typeof api.licenseGetStatus === "function") {
    try {
      return await api.licenseGetStatus();
    } catch (err: any) {
      return {
        ok: false,
        isElectron: true,
        machineId: "-",
        valid: false,
        status: "READ_ERROR",
        reason: err?.message || "Gagal memeriksa status lisensi.",
        license: null,
      };
    }
  }

  // Mode browser / preview pengembangan (bukan Electron .exe)
  return {
    ok: true,
    isElectron: false,
    machineId: "WEB-PREVIEW-MODE",
    valid: true,
    status: "DEV_BROWSER",
    reason: null,
    license: {
      clientName: "Mode Preview Browser",
      serial: "DEV",
      machineId: "WEB-PREVIEW-MODE",
      issuedAt: "-",
      expiresAt: "LIFETIME",
      years: 0,
      isLifetime: true,
      daysRemaining: null,
    },
  };
}

export async function activateLicenseToken(token: string): Promise<LicenseStatusResponse> {
  const api = getElectronApi();
  if (api && typeof api.licenseActivate === "function") {
    return await api.licenseActivate(token);
  }
  return getLicenseStatus();
}

export async function importLicenseFile(): Promise<LicenseStatusResponse> {
  const api = getElectronApi();
  if (api && typeof api.licenseImportFile === "function") {
    return await api.licenseImportFile();
  }
  return getLicenseStatus();
}

export async function removeStoredLicense(): Promise<LicenseStatusResponse> {
  const api = getElectronApi();
  if (api && typeof api.licenseRemove === "function") {
    return await api.licenseRemove();
  }
  return getLicenseStatus();
}

export function formatLicenseExpiryIndo(expiresAt?: string): string {
  if (!expiresAt || expiresAt === "LIFETIME") return "PERMANEN (SEUMUR HIDUP)";
  const parts = expiresAt.split("-");
  if (parts.length !== 3) return expiresAt;
  const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const mIdx = parseInt(parts[1], 10) - 1;
  return `${parseInt(parts[2], 10)} ${months[mIdx] || parts[1]} ${parts[0]}`;
}
