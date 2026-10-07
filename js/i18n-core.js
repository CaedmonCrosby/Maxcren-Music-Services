/**
 * Pure i18n helpers — usable in browser and Node.
 * English dictionary values are the authoritative source for keyed strings.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.MaxcrenI18nCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function factory() {
  "use strict";

  const SUPPORTED_LANGS = ["en", "fr", "es", "de", "it"];

  /** Known corruption: ASCII ? used as a checkmark/list prefix */
  function hasCorruptCheckmarkPrefix(value) {
    return typeof value === "string" && /^\?\s+[A-Za-z]/.test(value);
  }

  function isEmptyLike(value) {
    return value == null || String(value).trim() === "";
  }

  /**
   * Resolve a key for a language.
   * EN is authoritative when present. Non-EN falls back to EN, then fallbackText.
   */
  function resolveKey(dictionaries, lang, key, fallbackText) {
    const packs = dictionaries && typeof dictionaries === "object" ? dictionaries : {};
    const normalizedLang = SUPPORTED_LANGS.includes(lang) ? lang : "en";
    const enVal = packs.en && Object.prototype.hasOwnProperty.call(packs.en, key)
      ? packs.en[key]
      : null;
    const langVal = packs[normalizedLang] && Object.prototype.hasOwnProperty.call(packs[normalizedLang], key)
      ? packs[normalizedLang][key]
      : null;

    if (normalizedLang === "en") {
      if (enVal != null && String(enVal).length) return String(enVal);
      if (fallbackText != null && String(fallbackText).length) return String(fallbackText);
      return "";
    }

    if (langVal != null && String(langVal).length) return String(langVal);
    if (enVal != null && String(enVal).length) return String(enVal);
    if (fallbackText != null && String(fallbackText).length) return String(fallbackText);
    return "";
  }

  function mergeLangPacks(base, extra) {
    const merged = {};
    SUPPORTED_LANGS.forEach((lang) => {
      merged[lang] = {
        ...((base && base[lang]) || {}),
        ...((extra && extra[lang]) || {}),
      };
    });
    return merged;
  }

  /**
   * Apply a dictionary value onto a keyed element.
   * - data-i18n-html: set innerHTML (trusted dictionary HTML only)
   * - otherwise: set textContent for whole-element keys (preserves no child elements;
   *   preferred for single-source EN keys). If element has only text nodes already,
   *   textContent is fine.
   */
  function applyValueToElement(element, value, options) {
    if (!element || value == null) return false;
    const mode = (options && options.mode) || (element.getAttribute && element.getAttribute("data-i18n-html") != null ? "html" : "text");
    const next = String(value);
    if (mode === "html") {
      if (element.innerHTML !== next) {
        element.innerHTML = next;
        return true;
      }
      return false;
    }
    if (element.textContent !== next) {
      element.textContent = next;
      return true;
    }
    return false;
  }

  /**
   * Apply dictionary to a document/root for the given language.
   * Uses [data-key] elements; .translate with data-key is included.
   */
  function applyKeysToRoot(root, dictionaries, lang, options) {
    if (!root || typeof root.querySelectorAll !== "function") {
      return { applied: 0, missing: [] };
    }
    const opts = options || {};
    const missing = [];
    let applied = 0;
    const nodes = [];
    if (root.nodeType === 1 && root.hasAttribute && root.hasAttribute("data-key")) {
      nodes.push(root);
    }
    root.querySelectorAll("[data-key]").forEach((el) => nodes.push(el));

    nodes.forEach((element) => {
      const key = element.getAttribute("data-key");
      if (!key) return;
      // Skip pure placeholder/title-only unless no visible text role
      const fallback = opts.useDomFallback
        ? (element.getAttribute("data-i18n-fallback") || element.textContent || "")
        : (element.getAttribute("data-i18n-fallback") || "");
      const value = resolveKey(dictionaries, lang, key, fallback);
      if (!value) {
        missing.push(key);
        return;
      }
      if (element.tagName === "INPUT" || element.tagName === "TEXTAREA") {
        if (element.hasAttribute("placeholder") || element.placeholder !== undefined) {
          if (element.placeholder !== value) {
            element.placeholder = value;
            applied += 1;
          }
        }
        return;
      }
      if (applyValueToElement(element, value, {
        mode: element.hasAttribute("data-i18n-html") ? "html" : "text",
      })) {
        applied += 1;
      }
    });

    return { applied, missing };
  }

  /** Validate EN dictionary entries for known corruption / required prices */
  function validateEnglishDictionary(enDict, rules) {
    const en = enDict || {};
    const failures = [];
    (rules || []).forEach((rule) => {
      const key = rule.key;
      const value = en[key];
      if (isEmptyLike(value)) {
        failures.push({ key, reason: "missing_or_empty" });
        return;
      }
      const str = String(value);
      if (hasCorruptCheckmarkPrefix(str)) {
        failures.push({ key, reason: "corrupt_checkmark_prefix", value: str });
      }
      (rule.mustInclude || []).forEach((sub) => {
        if (!str.includes(sub)) {
          failures.push({ key, reason: "missing_substring", substring: sub, value: str });
        }
      });
      if (rule.mustNotMatch && rule.mustNotMatch.test(str)) {
        failures.push({ key, reason: "forbidden_pattern", value: str });
      }
    });
    return failures;
  }

  /** Scan entire EN dict for corrupt ? prefixes */
  function scanCorruptCheckmarkPrefixes(enDict) {
    const hits = [];
    Object.entries(enDict || {}).forEach(([key, value]) => {
      if (hasCorruptCheckmarkPrefix(String(value || ""))) {
        hits.push({ key, value: String(value) });
      }
    });
    return hits;
  }

  const HOMEPAGE_EN_RULES = [
    { key: "index.hero_subline", mustInclude: ["$49", "$99", "$79"] },
    { key: "index.svc1_price", mustInclude: ["$49"] },
    { key: "index.svc2_price1val", mustInclude: ["$49"] },
    { key: "index.svc2_price2val", mustInclude: ["$99"] },
    { key: "index.hl1", mustNotMatch: /^\?\s/ },
    { key: "index.hl2", mustNotMatch: /^\?\s/ },
    { key: "btn_about", mustInclude: ["free", "30-second"] },
    { key: "index.cta_btn1", mustInclude: ["Submit"] },
  ];

  return {
    SUPPORTED_LANGS,
    resolveKey,
    mergeLangPacks,
    applyValueToElement,
    applyKeysToRoot,
    validateEnglishDictionary,
    scanCorruptCheckmarkPrefixes,
    hasCorruptCheckmarkPrefix,
    HOMEPAGE_EN_RULES,
  };
});
