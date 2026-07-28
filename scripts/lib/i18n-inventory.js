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

/** Public HTML roots scanned for data-key attributes (admin.html excluded). */
const PUBLIC_HTML_GLOBS = [
  "index.html",
  "about.html",
  "FAQ.html",
  "faq.html",
  "mixing-mastering.html",
  "copyright.html",
  "auth.html",
  "payment.html",
  "dashboard.html",
  "account-settings.html",
  "privacy-policy.html",
  "terms-of-service.html",
  "404.html",
  "free-preview.html",
  "jobs.html",
  "job-details.html",
  "articles/index.html",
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
 * Extract data-key values and nearest EN text from public HTML files.
 * @returns {{ keys: Set<string>, textByKey: Record<string,string>, bySource: Record<string,string> }}
 */
function collectPublicHtmlDataKeys(htmlFiles = PUBLIC_HTML_GLOBS) {
  const keys = new Set();
  const textByKey = {};
  const bySource = {};

  for (const rel of htmlFiles) {
    const full = path.join(ROOT, rel);
    if (!fs.existsSync(full)) continue;
    const html = fs.readFileSync(full, "utf8");
    const re = /data-key\s*=\s*["']([^"']+)["']([^>]*)>([\s\S]*?)<\//gi;
    let m;
    while ((m = re.exec(html)) !== null) {
      const key = String(m[1] || "").trim();
      if (!key) continue;
      keys.add(key);
      bySource[key] = rel;
      // Prefer existing EN from dict later; store HTML text as fallback seed
      if (!textByKey[key]) {
        const raw = String(m[3] || "")
          .replace(/<script[\s\S]*?<\/script>/gi, " ")
          .replace(/<style[\s\S]*?<\/style>/gi, " ")
          .replace(/<[^>]+>/g, " ")
          .replace(/&nbsp;/g, " ")
          .replace(/&amp;/g, "&")
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/\s+/g, " ")
          .trim();
        if (raw) textByKey[key] = raw;
      }
    }
    // Also catch void/self-closing patterns with data-key only on open tag (input placeholders use attrs)
    const attrOnly = /data-key\s*=\s*["']([^"']+)["']/gi;
    let am;
    while ((am = attrOnly.exec(html)) !== null) {
      const key = String(am[1] || "").trim();
      if (!key) continue;
      keys.add(key);
      if (!bySource[key]) bySource[key] = rel;
    }
  }

  return { keys, textByKey, bySource };
}

/**
 * Union of shared EN + all public page EN dictionaries + public HTML data-key seeds.
 * @returns {{ en: Record<string,string>, bySource: Record<string,string>, htmlOnlyKeys: string[] }}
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

  const htmlScan = collectPublicHtmlDataKeys();
  const htmlOnlyKeys = [];
  for (const key of htmlScan.keys) {
    if (!en[key] || !String(en[key]).trim()) {
      // Prefer HTML body text so packs can still be filled offline
      if (htmlScan.textByKey[key]) {
        en[key] = htmlScan.textByKey[key];
        bySource[key] = htmlScan.bySource[key] || "html";
        htmlOnlyKeys.push(key);
      } else {
        htmlOnlyKeys.push(key);
      }
    } else if (!bySource[key]) {
      bySource[key] = htmlScan.bySource[key] || "html";
    }
  }

  return { en, bySource, shared, htmlKeys: htmlScan.keys, htmlOnlyKeys };
}

/**
 * Keys present on public HTML as data-key but missing a non-empty EN dictionary string
 * after merging page-translations + shared (+ HTML text seed if available).
 */
function findHtmlDataKeysMissingEnDict() {
  const shared = loadSharedTranslations();
  const en = { ...(shared.en || {}) };
  for (const file of PUBLIC_PAGE_FILES) {
    const pagePath = path.join(PAGE_DIR, file);
    if (!fs.existsSync(pagePath)) continue;
    Object.assign(en, loadPageEn(file));
  }
  const htmlScan = collectPublicHtmlDataKeys();
  const missing = [];
  for (const key of htmlScan.keys) {
    if (!en[key] || !String(en[key]).trim()) {
      missing.push({ key, source: htmlScan.bySource[key] || "html", hasHtmlText: Boolean(htmlScan.textByKey[key]) });
    }
  }
  return missing;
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
  PUBLIC_HTML_GLOBS,
  loadPageEn,
  loadPack,
  loadSharedTranslations,
  collectPublicHtmlDataKeys,
  collectPublicEnglishDictionary,
  findHtmlDataKeysMissingEnDict,
  combinedOfflineLang,
  missingKeysForLang,
  writePackFile,
};
