/**
 * Shared inventory helpers for EN keys + language packs.
 * Used by fill-i18n-packs.js and check-i18n-coverage.js
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..", "..");
const PAGE_DIR = path.join(ROOT, "js", "page-translations");
const PACK_DIR = path.join(ROOT, "js", "i18n", "packs");
const TRANSLATIONS_JS = path.join(ROOT, "js", "translations.js");
const LANGS = ["fr", "es", "de", "it"];

/** Pages treated as public for coverage (admin excluded). */
const PUBLIC_PAGE_FILES = [
  "404.js",
  "about.js",
  "account-settings.js",
  "auth.js",
  "copyright.js",
  "dashboard.js",
  "faq.js",
  "index.js",
  "mixing-mastering.js",
  "payment.js",
  "privacy-policy.js",
  "terms-of-service.js",
];

function loadPageEn(file) {
  const code = fs.readFileSync(path.join(PAGE_DIR, file), "utf8");
  const sandbox = { window: {} };
  vm.runInNewContext(code, sandbox, { timeout: 5000 });
  return (sandbox.window.translations && sandbox.window.translations.en) || {};
}

function loadPack(lang) {
  const file = path.join(PACK_DIR, `${lang}.js`);
  if (!fs.existsSync(file)) return {};
  const code = fs.readFileSync(file, "utf8");
  const sandbox = { window: {} };
  vm.runInNewContext(code, sandbox, { timeout: 5000 });
  return (sandbox.window.__I18N_DEFERRED && sandbox.window.__I18N_DEFERRED[lang]) || {};
}

function loadSharedTranslations() {
  const tcode = fs.readFileSync(TRANSLATIONS_JS, "utf8");
  const marker = "const SHARED_TRANSLATIONS = ";
  const start = tcode.indexOf(marker);
  if (start < 0) return { en: {}, fr: {}, es: {}, de: {}, it: {} };
  const sub = tcode.slice(start + marker.length);
  let depth = 0;
  let end = -1;
  for (let i = 0; i < sub.length; i += 1) {
    if (sub[i] === "{") depth += 1;
    else if (sub[i] === "}") {
      depth -= 1;
      if (depth === 0) {
        end = i + 1;
        break;
      }
    }
  }
  if (end < 0) throw new Error("Unable to parse SHARED_TRANSLATIONS");
  return vm.runInNewContext(`(${sub.slice(0, end)})`);
}

/**
 * Union of shared EN + all public page EN dictionaries.
 * @returns {{ en: Record<string,string>, bySource: Record<string,string> }}
 */
function collectPublicEnglishDictionary(pageFiles = PUBLIC_PAGE_FILES) {
  const shared = loadSharedTranslations();
  const en = { ...(shared.en || {}) };
  const bySource = {};
  Object.keys(shared.en || {}).forEach((k) => {
    bySource[k] = "shared";
  });

  for (const file of pageFiles) {
    const pagePath = path.join(PAGE_DIR, file);
    if (!fs.existsSync(pagePath)) continue;
    const pageEn = loadPageEn(file);
    for (const [key, value] of Object.entries(pageEn)) {
      if (value == null || !String(value).trim()) continue;
      en[key] = String(value);
      bySource[key] = file;
    }
  }

  return { en, bySource, shared };
}

/**
 * Combined offline dictionary for a language: pack + shared non-EN.
 */
function combinedOfflineLang(lang) {
  const shared = loadSharedTranslations();
  const pack = loadPack(lang);
  return { ...(shared[lang] || {}), ...pack };
}

function missingKeysForLang(enDict, lang) {
  const combined = combinedOfflineLang(lang);
  return Object.keys(enDict).filter((key) => {
    const val = combined[key];
    return val == null || !String(val).trim();
  });
}

function writePackFile(lang, packObject) {
  const sorted = {};
  Object.keys(packObject)
    .sort()
    .forEach((k) => {
      sorted[k] = packObject[k];
    });
  const body = JSON.stringify(sorted, null, 2);
  const out = `// Deferred language pack: ${lang}
// Loaded only when user selects this language (or saved preference).
// Offline-only: runtime must not call live machine translation.
(function () {
  const pack = ${body};
  window.__I18N_DEFERRED = window.__I18N_DEFERRED || {};
  window.__I18N_DEFERRED[${JSON.stringify(lang)}] = Object.assign(
    {},
    window.__I18N_DEFERRED[${JSON.stringify(lang)}] || {},
    pack
  );
  if (window.i18n && typeof window.i18n.ingestDeferredPack === "function") {
    window.i18n.ingestDeferredPack(${JSON.stringify(lang)}, pack);
  }
})();
`;
  fs.mkdirSync(PACK_DIR, { recursive: true });
  fs.writeFileSync(path.join(PACK_DIR, `${lang}.js`), out, "utf8");
  return Object.keys(sorted).length;
}

module.exports = {
  ROOT,
  PAGE_DIR,
  PACK_DIR,
  LANGS,
  PUBLIC_PAGE_FILES,
  loadPageEn,
  loadPack,
  loadSharedTranslations,
  collectPublicEnglishDictionary,
  combinedOfflineLang,
  missingKeysForLang,
  writePackFile,
};
