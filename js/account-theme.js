/**
 * Shared account appearance theme helpers (dashboard + admin).
 */

export const ACCOUNT_THEME_STORAGE_KEY = "maxcren-account-theme-v1";

export const ACCOUNT_THEME_PRESETS = {
  midnight: { accent: "#58d0ff", glow: "#50f4d2", panel: "#162236" },
  graphite: { accent: "#ffb56b", glow: "#7b82ff", panel: "#241f29" },
  aurora: { accent: "#4decc6", glow: "#726fff", panel: "#102d39" },
  light: { accent: "#1a5cff", glow: "#8ac7ff", panel: "#f6f9ff" },
  custom: { accent: "#58d0ff", glow: "#50f4d2", panel: "#162236" },
};

export function normalizeAppearanceTheme(themePreference) {
  if (!themePreference || typeof themePreference !== "object") {
    return null;
  }

  const themeKey = Object.prototype.hasOwnProperty.call(ACCOUNT_THEME_PRESETS, themePreference.theme)
    ? themePreference.theme
    : null;

  if (!themeKey) {
    return null;
  }

  const custom = themePreference.custom && typeof themePreference.custom === "object"
    ? {
        accent: themePreference.custom.accent || ACCOUNT_THEME_PRESETS.custom.accent,
        glow: themePreference.custom.glow || ACCOUNT_THEME_PRESETS.custom.glow,
        panel: themePreference.custom.panel || ACCOUNT_THEME_PRESETS.custom.panel,
      }
    : null;

  return {
    theme: themeKey,
    custom: themeKey === "custom" ? custom || { ...ACCOUNT_THEME_PRESETS.custom } : null,
  };
}

export function writeStoredAppearanceTheme(themePreference) {
  const normalizedTheme = normalizeAppearanceTheme(themePreference);
  if (!normalizedTheme) {
    return;
  }

  try {
    localStorage.setItem(ACCOUNT_THEME_STORAGE_KEY, JSON.stringify(normalizedTheme));
  } catch {
    // Ignore storage failures and keep the applied theme for the current session.
  }
}

export function clearStoredAppearanceTheme() {
  try {
    localStorage.removeItem(ACCOUNT_THEME_STORAGE_KEY);
  } catch {
    // Ignore storage failures and leave the live theme state alone.
  }
}

export function hexToRgb(hex) {
  const sanitized = String(hex || "").replace("#", "").trim();
  if (sanitized.length !== 6) return null;

  const value = Number.parseInt(sanitized, 16);
  if (Number.isNaN(value)) return null;

  return {
    r: (value >> 16) & 255,
    g: (value >> 8) & 255,
    b: value & 255,
  };
}

export function rgbaFromHex(hex, alpha) {
  const rgb = hexToRgb(hex);
  if (!rgb) return `rgba(88, 208, 255, ${alpha})`;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

export function shadeHex(hex, multiplier = 1) {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;

  const clamp = (value) => Math.max(0, Math.min(255, Math.round(value * multiplier)));
  return `#${[rgb.r, rgb.g, rgb.b]
    .map((value) => clamp(value).toString(16).padStart(2, "0"))
    .join("")}`;
}

export function clearCustomThemeProperties() {
  const root = document.documentElement;
  [
    "--accent",
    "--accent-strong",
    "--accent-soft",
    "--border",
    "--panel",
    "--panel-soft",
    "--panel-elevated",
    "--bg-accent-1",
    "--bg-accent-2",
    "--topbar-bg",
    "--stat-bg",
  ].forEach((property) => root.style.removeProperty(property));
}

export function applyAccountTheme(themePreference, { persistLocally = true } = {}) {
  const normalizedTheme = normalizeAppearanceTheme(themePreference);
  if (!normalizedTheme) {
    return;
  }

  const root = document.documentElement;
  root.dataset.theme = normalizedTheme.theme;

  if (normalizedTheme.theme !== "custom") {
    clearCustomThemeProperties();
    if (persistLocally) {
      writeStoredAppearanceTheme(normalizedTheme);
    }
    return;
  }

  const colors = normalizedTheme.custom || ACCOUNT_THEME_PRESETS.custom;
  root.style.setProperty("--accent", colors.accent);
  root.style.setProperty("--accent-strong", shadeHex(colors.accent, 0.88));
  root.style.setProperty("--accent-soft", rgbaFromHex(colors.accent, 0.16));
  root.style.setProperty("--border", rgbaFromHex(colors.accent, 0.18));
  root.style.setProperty("--panel", rgbaFromHex(colors.panel, 0.9));
  root.style.setProperty("--panel-soft", rgbaFromHex(colors.panel, 0.94));
  root.style.setProperty("--panel-elevated", rgbaFromHex(colors.panel, 0.98));
  root.style.setProperty("--bg-accent-1", rgbaFromHex(colors.glow, 0.22));
  root.style.setProperty("--bg-accent-2", rgbaFromHex(colors.accent, 0.16));
  root.style.setProperty("--topbar-bg", rgbaFromHex(colors.panel, 0.82));
  root.style.setProperty("--stat-bg", rgbaFromHex(colors.accent, 0.08));
  if (persistLocally) {
    writeStoredAppearanceTheme(normalizedTheme);
  }
}

export function resetAccountThemeToDefault() {
  clearStoredAppearanceTheme();
  applyAccountTheme({ theme: "midnight", custom: null }, { persistLocally: false });
}
