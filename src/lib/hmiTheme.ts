export type HmiThemeId =
  | "cyber"
  | "wood"
  | "nature"
  | "ocean"
  | "carbon"
  | "daylight";

export interface HmiThemeOption {
  id: HmiThemeId;
  label: string;
  subtitle: string;
  swatchBg: string;
  swatchPanel: string;
  swatchAccent: string;
}

export const HMI_THEME_STORAGE_KEY = "hmi_active_theme";

export const HMI_THEMES: HmiThemeOption[] = [
  {
    id: "cyber",
    label: "Cyber SCADA",
    subtitle: "Standar biru gelap & cyan neon",
    swatchBg: "#070b13",
    swatchPanel: "#0c1220",
    swatchAccent: "#00e5ff",
  },
  {
    id: "wood",
    label: "Wood (Kayu)",
    subtitle: "Serat kayu hangat & aksen emas",
    swatchBg: "#1a110b",
    swatchPanel: "#2b1c12",
    swatchAccent: "#f59e0b",
  },
  {
    id: "nature",
    label: "Nature (Alam)",
    subtitle: "Hijau hutan sejuk ramah mata",
    swatchBg: "#06140d",
    swatchPanel: "#0d2318",
    swatchAccent: "#34d399",
  },
  {
    id: "ocean",
    label: "Ocean (Samudra)",
    subtitle: "Biru laut dalam tenang & aqua",
    swatchBg: "#041221",
    swatchPanel: "#0a223a",
    swatchAccent: "#38bdf8",
  },
  {
    id: "carbon",
    label: "Industrial Carbon",
    subtitle: "Tekstur karbon baja & oranye mesin",
    swatchBg: "#101215",
    swatchPanel: "#1c2026",
    swatchAccent: "#fb923c",
  },
  {
    id: "daylight",
    label: "Daylight (Siang)",
    subtitle: "Terang bersih untuk ruang silau",
    swatchBg: "#dde6f0",
    swatchPanel: "#ffffff",
    swatchAccent: "#0284c7",
  },
];

const VALID_THEME_IDS = new Set<HmiThemeId>(HMI_THEMES.map((t) => t.id));

export function loadSavedHmiTheme(): HmiThemeId {
  try {
    const raw = localStorage.getItem(HMI_THEME_STORAGE_KEY) as HmiThemeId | null;
    if (raw && VALID_THEME_IDS.has(raw)) {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return "cyber";
}

export function applyHmiTheme(themeId: HmiThemeId, persist = true): void {
  const safeId: HmiThemeId = VALID_THEME_IDS.has(themeId) ? themeId : "cyber";
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-hmi-theme", safeId);
  }
  if (persist) {
    try {
      localStorage.setItem(HMI_THEME_STORAGE_KEY, safeId);
    } catch {
      // ignore storage errors
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("hmi_theme_changed", { detail: safeId }));
    }
  }
}

let themeListenerInitialized = false;

export function initHmiTheme(): HmiThemeId {
  const initial = loadSavedHmiTheme();
  applyHmiTheme(initial, false);

  if (typeof window !== "undefined" && !themeListenerInitialized) {
    themeListenerInitialized = true;
    // Sinkronisasi otomatis antar jendela (Window 1 HMI <-> Window 2 Mimic / Sticky Note)
    window.addEventListener("storage", (e) => {
      if (e.key === HMI_THEME_STORAGE_KEY && e.newValue) {
        const next = e.newValue as HmiThemeId;
        if (VALID_THEME_IDS.has(next)) {
          applyHmiTheme(next, false);
          window.dispatchEvent(new CustomEvent("hmi_theme_changed", { detail: next }));
        }
      }
    });
  }

  return initial;
}
