(function initLanguageFallback() {
  const STORAGE_KEY = "lang";
  const CACHE_KEY_PREFIX = "auto_i18n_cache_v1_";
  const SUPPORTED_LANGS = new Set(["en", "fr", "es", "de", "it"]);
  const ATTR_ORIGINAL_PLACEHOLDER = "data-orig-placeholder";
  const ATTR_ORIGINAL_VALUE = "data-orig-value";
  const ATTR_ORIGINAL_ARIA = "data-orig-aria-label";
  const ATTR_ORIGINAL_TITLE = "data-orig-title";

  const select = document.getElementById("lang-select");
  if (!select) return;

  const translatableElements = [];
  const translateTextNodeEntries = [];
  const textWalker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);

  while (textWalker.nextNode()) {
    const textNode = textWalker.currentNode;
    const parent = textNode.parentElement;
    if (!parent) continue;
    if (parent.closest("script, style, noscript")) continue;
    if (parent.closest(".translate")) continue;
    if (parent.closest(".notranslate")) continue;
    if (parent.closest("#lang-select")) continue;

    const raw = textNode.nodeValue || "";
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (/[@]|https?:\/\//i.test(trimmed)) continue;

    const leadingWhitespace = raw.match(/^\s*/)?.[0] || "";
    const trailingWhitespace = raw.match(/\s*$/)?.[0] || "";

    translatableElements.push({
      node: textNode,
      type: "text-node",
      original: trimmed,
      leadingWhitespace,
      trailingWhitespace,
    });
  }

  const translateTextWalker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (translateTextWalker.nextNode()) {
    const textNode = translateTextWalker.currentNode;
    const parent = textNode.parentElement;
    if (!parent) continue;
    if (!parent.closest(".translate")) continue;
    if (parent.closest("script, style, noscript")) continue;
    if (parent.closest(".notranslate")) continue;

    const raw = textNode.nodeValue || "";
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (/[@]|https?:\/\//i.test(trimmed)) continue;

    const leadingWhitespace = raw.match(/^\s*/)?.[0] || "";
    const trailingWhitespace = raw.match(/\s*$/)?.[0] || "";

    translateTextNodeEntries.push({
      node: textNode,
      type: "text-node",
      original: trimmed,
      leadingWhitespace,
      trailingWhitespace,
    });
  }

  const attributeElements = Array.from(document.querySelectorAll("input, textarea, button"));
  attributeElements.forEach((element) => {
    if (element.classList.contains("translate")) return;

    const placeholder = element.getAttribute("placeholder");
    if (placeholder && !/[@]|https?:\/\//i.test(placeholder)) {
      element.setAttribute(ATTR_ORIGINAL_PLACEHOLDER, placeholder);
      translatableElements.push({ element, type: "placeholder", original: placeholder });
    }

    if (element.tagName === "INPUT" && element.type === "button") {
      const value = element.getAttribute("value");
      if (value && !/[@]|https?:\/\//i.test(value)) {
        element.setAttribute(ATTR_ORIGINAL_VALUE, value);
        translatableElements.push({ element, type: "value", original: value });
      }
    }

    const ariaLabel = element.getAttribute("aria-label");
    if (ariaLabel && !/[@]|https?:\/\//i.test(ariaLabel)) {
      element.setAttribute(ATTR_ORIGINAL_ARIA, ariaLabel);
      translatableElements.push({ element, type: "aria-label", original: ariaLabel });
    }

    const title = element.getAttribute("title");
    if (title && !/[@]|https?:\/\//i.test(title)) {
      element.setAttribute(ATTR_ORIGINAL_TITLE, title);
      translatableElements.push({ element, type: "title", original: title });
    }
  });

  function getUnresolvedTranslateEntries() {
    const entries = [];

    translateTextNodeEntries.forEach((entry) => {
      const current = (entry.node.nodeValue || "").trim();
      if (!current) return;
      // If a page dictionary already translated this node, keep that curated text.
      if (current !== entry.original) return;
      entries.push(entry);
    });

    return entries;
  }

  function loadCache(lang) {
    try {
      const parsed = JSON.parse(localStorage.getItem(CACHE_KEY_PREFIX + lang) || "{}");
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveCache(lang, cache) {
    try {
      localStorage.setItem(CACHE_KEY_PREFIX + lang, JSON.stringify(cache));
    } catch {
      // Best-effort cache only.
    }
  }

  function applyText(entry, translatedText) {
    if (entry.type === "text-node") {
      entry.node.nodeValue = `${entry.leadingWhitespace}${translatedText}${entry.trailingWhitespace}`;
      return;
    }
    if (entry.type === "placeholder") {
      entry.element.setAttribute("placeholder", translatedText);
      return;
    }
    if (entry.type === "value") {
      entry.element.setAttribute("value", translatedText);
      return;
    }
    if (entry.type === "aria-label") {
      entry.element.setAttribute("aria-label", translatedText);
      return;
    }
    if (entry.type === "title") {
      entry.element.setAttribute("title", translatedText);
    }
  }

  function restoreOriginals() {
    translatableElements.forEach((entry) => {
      applyText(entry, entry.original);
    });
  }

  async function fetchTranslations(lang, texts) {
    const endpoint = "https://translate.googleapis.com/translate_a/single";
    const params = new URLSearchParams({
      client: "gtx",
      sl: "en",
      tl: lang,
      dt: "t",
    });

    texts.forEach((text) => params.append("q", text));

    const response = await fetch(`${endpoint}?${params.toString()}`);
    if (!response.ok) {
      throw new Error(`Translation request failed with status ${response.status}`);
    }

    const payload = await response.json();
    const rows = Array.isArray(payload) && Array.isArray(payload[0]) ? payload[0] : [];
    return rows.map((row) => (Array.isArray(row) && row[0] ? row[0] : ""));
  }

  async function fetchSingleTranslation(lang, text) {
    const [single] = await fetchTranslations(lang, [text]);
    return single || text;
  }

  async function applyAutoFallback(lang) {
    if (lang === "en") {
      restoreOriginals();
      return;
    }

    const cache = loadCache(lang);
    const unresolvedTranslateEntries = getUnresolvedTranslateEntries();
    const missing = [];

    translatableElements.concat(unresolvedTranslateEntries).forEach((entry) => {
      const key = entry.original;
      if (cache[key]) {
        applyText(entry, cache[key]);
      } else {
        missing.push(entry);
      }
    });

    if (!missing.length) return;

    const chunkSize = 20;
    for (let i = 0; i < missing.length; i += chunkSize) {
      const chunk = missing.slice(i, i + chunkSize);
      const originals = chunk.map((entry) => entry.original);

      try {
        const translated = await fetchTranslations(lang, originals);
        translated.forEach((result, index) => {
          const entry = chunk[index];
          const resolved = result || entry.original;
          cache[entry.original] = resolved;
          applyText(entry, resolved);
        });
      } catch {
        // If one string in the chunk breaks the request, salvage the rest one by one.
        for (const entry of chunk) {
          try {
            const resolved = await fetchSingleTranslation(lang, entry.original);
            cache[entry.original] = resolved;
            applyText(entry, resolved);
          } catch {
            applyText(entry, entry.original);
          }
        }
      }
    }

    saveCache(lang, cache);
  }

  async function applyLanguage(lang) {
    const normalizedLang = SUPPORTED_LANGS.has(lang) ? lang : "en";

    document.documentElement.lang = normalizedLang;
    try {
      localStorage.setItem(STORAGE_KEY, normalizedLang);
    } catch { }
    if (select.value !== normalizedLang) {
      select.value = normalizedLang;
    }

    if (typeof window.setLanguage === "function") {
      window.setLanguage(normalizedLang);
    }

    await applyAutoFallback(normalizedLang);
  }

  let inProgress = false;
  async function syncLanguage(lang) {
    if (inProgress) return;
    inProgress = true;
    try {
      await applyLanguage(lang);
    } finally {
      inProgress = false;
    }
  }

  select.addEventListener("change", function onLangChange() {
    syncLanguage(select.value);
  });

  window.addEventListener("storage", function onStorageChange(event) {
    if (event.key !== STORAGE_KEY || !event.newValue) return;
    if (select.value !== event.newValue) {
      select.value = event.newValue;
    }
    syncLanguage(event.newValue);
  });

  // Only read the persisted language from localStorage. Ignore select.value
  // here because browsers can restore the last-selected option via form state
  // (bfcache / autocomplete) and fire a change event AFTER this script runs,
  // which would unexpectedly switch language without any user action.
  let savedLanguage = "en";
  try {
    savedLanguage = localStorage.getItem(STORAGE_KEY) || "en";
  } catch { }

  if (select.value !== savedLanguage) {
    select.value = savedLanguage;
  }

  syncLanguage(savedLanguage);

  // Re-apply .translate elements after load handlers (handleNavOverflow
  // restores English-original nav link clones, overwriting translations).
  window.addEventListener("load", function () {
    setTimeout(function () {
      if (typeof window.setLanguage === "function") {
        window.setLanguage(savedLanguage);
      }
    }, 0);
  });

  // Same fix for resize, since handleNavOverflow also runs on resize.
  window.addEventListener("resize", function () {
    setTimeout(function () {
      if (typeof window.setLanguage === "function") {
        window.setLanguage(savedLanguage);
      }
    }, 0);
  });
})();
