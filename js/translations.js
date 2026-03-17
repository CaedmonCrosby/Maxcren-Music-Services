(function initLanguageFallback() {
  const STORAGE_KEY = "lang";
  const CACHE_KEY_PREFIX = "auto_i18n_cache_v1_";
  const SUPPORTED_LANGS = new Set(["en", "fr", "es", "de", "it"]);
  const ATTR_ORIGINAL_TEXT = "data-orig-text";
  const ATTR_ORIGINAL_PLACEHOLDER = "data-orig-placeholder";
  const ATTR_ORIGINAL_VALUE = "data-orig-value";
  const ATTR_ORIGINAL_ARIA = "data-orig-aria-label";
  const ATTR_ORIGINAL_TITLE = "data-orig-title";

  const select = document.getElementById("lang-select");
  if (!select) return;

  const translatableElements = [];
  const textElements = Array.from(document.querySelectorAll("body *"))
    .filter((element) => {
      if (element.closest("script, style, noscript")) return false;
      if (element.classList.contains("translate")) return false;
      if (element.closest(".notranslate")) return false;
      if (element.children.length > 0) return false;
      const text = element.textContent ? element.textContent.trim() : "";
      if (!text) return false;
      if (/[@]|https?:\/\//i.test(text)) return false;
      return true;
    });

  textElements.forEach((element) => {
    const originalText = element.textContent;
    element.setAttribute(ATTR_ORIGINAL_TEXT, originalText);
    translatableElements.push({ element, type: "text", original: originalText });
  });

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
    if (entry.type === "text") {
      entry.element.textContent = translatedText;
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

  async function applyAutoFallback(lang) {
    if (lang === "en") {
      restoreOriginals();
      return;
    }

    const cache = loadCache(lang);
    const missing = [];

    translatableElements.forEach((entry) => {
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
        chunk.forEach((entry) => applyText(entry, entry.original));
      }
    }

    saveCache(lang, cache);
  }

  async function applyLanguage(lang) {
    const normalizedLang = SUPPORTED_LANGS.has(lang) ? lang : "en";

    if (typeof window.setLanguage === "function") {
      window.setLanguage(normalizedLang);
    } else {
      document.documentElement.lang = normalizedLang;
      localStorage.setItem(STORAGE_KEY, normalizedLang);
      if (select.value !== normalizedLang) {
        select.value = normalizedLang;
      }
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

  const savedLanguage = localStorage.getItem(STORAGE_KEY) || select.value || "en";
  if (select.value !== savedLanguage) {
    select.value = savedLanguage;
  }

  syncLanguage(savedLanguage);
})();
