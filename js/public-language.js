/**
 * Page-level language apply helper.
 * Prefer MaxcrenI18nCore + window.translations (key dictionaries).
 * Keeps text-node-in-place updates so nav underline CSS transitions stay smooth.
 */
function setLanguage(lang) {
  const supported = new Set(["en", "fr", "es", "de", "it"]);
  const normalized = supported.has(lang) ? lang : "en";
  document.documentElement.lang = normalized;

  const translations = window.translations || {};
  const Core = (typeof globalThis !== "undefined" && globalThis.MaxcrenI18nCore) || null;

  function resolve(key) {
    if (!key) return null;
    if (Core && typeof Core.resolveKey === "function") {
      const value = Core.resolveKey(translations, normalized, key, "");
      return value || null;
    }
    if (translations[normalized] && Object.prototype.hasOwnProperty.call(translations[normalized], key)) {
      return translations[normalized][key];
    }
    if (normalized !== "en" && translations.en && Object.prototype.hasOwnProperty.call(translations.en, key)) {
      return translations.en[key];
    }
    return null;
  }

  // Apply all keyed nodes (not only .translate) so EN dictionaries are authoritative.
  document.querySelectorAll("[data-key]").forEach((element) => {
    const key = element.dataset.key;
    const value = resolve(key);
    if (!value) return;

    if (element.tagName === "INPUT" || element.tagName === "TEXTAREA") {
      element.placeholder = value;
      return;
    }

    if (element.hasAttribute("data-i18n-html")) {
      if (element.innerHTML !== value) element.innerHTML = value;
      return;
    }

    // Update the existing text node in-place (characterData mutation) rather
    // than replacing it via element.textContent (childList mutation).  Replacing
    // child nodes causes browsers to reset CSS transition state on ::after
    // pseudo-elements, making the gradient underline snap instead of sliding in.
    const textNodes = Array.from(element.childNodes).filter(
      (n) => n.nodeType === Node.TEXT_NODE && n.textContent && n.textContent.trim()
    );
    if (textNodes.length === 1 && element.children.length === 0) {
      if (textNodes[0].nodeValue !== value) textNodes[0].nodeValue = value;
    } else if (element.children.length === 0) {
      if (element.textContent !== value) element.textContent = value;
    } else if (textNodes.length === 1) {
      if (textNodes[0].nodeValue !== value) textNodes[0].nodeValue = value;
    }
  });

  const select = document.getElementById("lang-select");
  if (select) {
    select.value = normalized;
  }

  try {
    localStorage.setItem("lang", normalized);
  } catch {
    // Best-effort persistence only.
  }
}

window.setLanguage = setLanguage;
