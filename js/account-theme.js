/**
 * Shared account appearance theme helpers (dashboard + admin).
 */

export const ACCOUNT_THEME_STORAGE_KEY = "maxcren-account-theme-v1";

// Maxcren has one look. Alternate and custom themes were retired; any saved
// choice other than Midnight is ignored and the default colors are used.
export const ACCOUNT_THEME_PRESETS = {
  midnight: { accent: "#00ff9d", glow: "#ff2d55", panel: "#161616" },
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

  return {
    theme: themeKey,
    custom: null,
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
  const normalizedTheme = normalizeAppearanceTheme(themePreference) || { theme: "midnight", custom: null };
  document.documentElement.dataset.theme = normalizedTheme.theme;
  clearCustomThemeProperties();
  if (persistLocally) {
    writeStoredAppearanceTheme(normalizedTheme);
  }
}

export function resetAccountThemeToDefault() {
  clearStoredAppearanceTheme();
  applyAccountTheme({ theme: "midnight", custom: null }, { persistLocally: false });
}
