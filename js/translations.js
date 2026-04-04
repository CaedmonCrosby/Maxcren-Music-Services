(function initLanguageKeys() {
  const STORAGE_KEY = "lang";
  const CACHE_KEY_PREFIX = "i18n_key_cache_v2_";
  const SUPPORTED_LANGS = ["en", "fr", "es", "de", "it"];
  const SUPPORTED_LANG_SET = new Set(SUPPORTED_LANGS);
  const TRACKED_ATTRS = ["placeholder", "value", "aria-label", "title"];
  const BUTTON_VALUE_TYPES = new Set(["button", "submit", "reset"]);
  const SELECT_SELECTOR = "#lang-select, [data-lang-select]";
  const HIDE_SELECTOR_ATTR = "data-i18n-hide-selector";
  const FLOATING_STYLE_ID = "i18n-floating-style";
  const FLOATING_CONTAINER_ID = "i18n-floating-controls";
  const GOOGLE_TRANSLATE_ENDPOINT = "https://translate.googleapis.com/translate_a/single";

  const SHARED_TRANSLATIONS = {
    en: {
      "ui.language_label": "Language",
      "nav.manage.dashboard": "Dashboard",
      "nav.manage.auth": "Login/Signup",
      "nav.account.signed_in_title": "Signed in as {email}",
      "nav.account.default_aria": "Account",
      "nav.account.login_title": "Login or create account",
      "nav.logout_success": "Logged out successfully",
      "nav.logout_error": "Unable to sign out right now.",
      "newsletter.validation.enter_email": "Enter an email address to subscribe.",
      "newsletter.validation.invalid_email": "Enter a valid email address.",
      "newsletter.validation.invalid_email_feedback": "Enter a valid email address before subscribing.",
      "newsletter.status.subscribing": "Subscribing...",
      "newsletter.status.subscribed": "Subscribed. Your email has been added to newsletter updates.",
      "newsletter.status.error": "Unable to subscribe right now. Please try again.",
      "admin.prompt.progress_update": "Enter progress update message for the client:",
      "public_request.validation.fix_file_errors": "Please fix the file errors before submitting:",
      "public_request.create.error": "Unable to create your portal request.",
      "public_request.submit.error": "Unable to submit right now. Please try again.",
      "banner.site.title": "Development notice",
      "banner.site.body": "This website is still being developed and is not intended for public use yet.",
      "banner.dashboard.title": "Dashboard notice",
      "banner.dashboard.body": "This dashboard is still under development, is not fully functional yet, and is not intended for active use.",
      "banner.dismiss_aria": "Dismiss notice",
    },
    fr: {
      "ui.language_label": "Langue",
      "nav.manage.dashboard": "Tableau de bord",
      "nav.manage.auth": "Connexion/Inscription",
      "nav.account.signed_in_title": "Connecté en tant que {email}",
      "nav.account.default_aria": "Compte",
      "nav.account.login_title": "Se connecter ou créer un compte",
      "nav.logout_success": "Déconnexion réussie",
      "nav.logout_error": "Impossible de vous déconnecter pour le moment.",
      "newsletter.validation.enter_email": "Entrez une adresse e-mail pour vous abonner.",
      "newsletter.validation.invalid_email": "Entrez une adresse e-mail valide.",
      "newsletter.validation.invalid_email_feedback": "Entrez une adresse e-mail valide avant de vous abonner.",
      "newsletter.status.subscribing": "Abonnement en cours...",
      "newsletter.status.subscribed": "Abonné. Votre e-mail a été ajouté aux actualités de la newsletter.",
      "newsletter.status.error": "Impossible de vous abonner pour le moment. Réessayez.",
      "admin.prompt.progress_update": "Saisissez le message d'avancement pour le client :",
      "public_request.validation.fix_file_errors": "Veuillez corriger les erreurs de fichiers avant l'envoi :",
      "public_request.create.error": "Impossible de créer votre demande sur le portail.",
      "public_request.submit.error": "Impossible d'envoyer votre demande pour le moment. Réessayez.",
      "banner.site.title": "Avis de développement",
      "banner.site.body": "Ce site est encore en cours de développement et n'est pas encore prêt pour une utilisation publique.",
      "banner.dashboard.title": "Avis du tableau de bord",
      "banner.dashboard.body": "Ce tableau de bord est encore en cours de développement, n'est pas encore entièrement fonctionnel et n'est pas destiné à un usage actif pour le moment.",
      "banner.dismiss_aria": "Fermer l'avis",
    },
    es: {
      "ui.language_label": "Idioma",
      "nav.manage.dashboard": "Panel",
      "nav.manage.auth": "Iniciar sesión/Registrarse",
      "nav.account.signed_in_title": "Has iniciado sesión como {email}",
      "nav.account.default_aria": "Cuenta",
      "nav.account.login_title": "Inicia sesión o crea una cuenta",
      "nav.logout_success": "Sesión cerrada correctamente",
      "nav.logout_error": "No se puede cerrar sesión en este momento.",
      "newsletter.validation.enter_email": "Introduce un correo electrónico para suscribirte.",
      "newsletter.validation.invalid_email": "Introduce un correo electrónico válido.",
      "newsletter.validation.invalid_email_feedback": "Introduce un correo electrónico válido antes de suscribirte.",
      "newsletter.status.subscribing": "Suscribiendo...",
      "newsletter.status.subscribed": "Suscrito. Tu correo se añadió a las novedades del boletín.",
      "newsletter.status.error": "No es posible suscribirte ahora mismo. Inténtalo de nuevo.",
      "admin.prompt.progress_update": "Introduce el mensaje de actualización para el cliente:",
      "public_request.validation.fix_file_errors": "Corrige los errores de archivos antes de enviar:",
      "public_request.create.error": "No se puede crear tu solicitud en el portal.",
      "public_request.submit.error": "No es posible enviar tu solicitud ahora mismo. Inténtalo de nuevo.",
      "banner.site.title": "Aviso de desarrollo",
      "banner.site.body": "Este sitio web todavía se está desarrollando y aún no está listo para su uso público.",
      "banner.dashboard.title": "Aviso del panel",
      "banner.dashboard.body": "Este panel todavía está en desarrollo, aún no es totalmente funcional y aún no está listo para un uso activo.",
      "banner.dismiss_aria": "Cerrar aviso",
    },
    de: {
      "ui.language_label": "Sprache",
      "nav.manage.dashboard": "Dashboard",
      "nav.manage.auth": "Login/Registrieren",
      "nav.account.signed_in_title": "Angemeldet als {email}",
      "nav.account.default_aria": "Konto",
      "nav.account.login_title": "Anmelden oder Konto erstellen",
      "nav.logout_success": "Erfolgreich abgemeldet",
      "nav.logout_error": "Abmeldung ist derzeit nicht möglich.",
      "newsletter.validation.enter_email": "Geben Sie eine E-Mail-Adresse zum Abonnieren ein.",
      "newsletter.validation.invalid_email": "Geben Sie eine gültige E-Mail-Adresse ein.",
      "newsletter.validation.invalid_email_feedback": "Geben Sie vor dem Abonnieren eine gültige E-Mail-Adresse ein.",
      "newsletter.status.subscribing": "Abonnement wird gestartet...",
      "newsletter.status.subscribed": "Abonniert. Ihre E-Mail wurde zu den Newsletter-Updates hinzugefügt.",
      "newsletter.status.error": "Abonnement ist derzeit nicht möglich. Bitte versuchen Sie es erneut.",
      "admin.prompt.progress_update": "Geben Sie die Fortschrittsnachricht für den Kunden ein:",
      "public_request.validation.fix_file_errors": "Bitte beheben Sie die Dateifehler vor dem Absenden:",
      "public_request.create.error": "Ihre Portal-Anfrage konnte nicht erstellt werden.",
      "public_request.submit.error": "Ihre Anfrage kann derzeit nicht gesendet werden. Bitte versuchen Sie es erneut.",
      "banner.site.title": "Entwicklungshinweis",
      "banner.site.body": "Diese Website wird noch entwickelt und ist noch nicht für die öffentliche Nutzung vorgesehen.",
      "banner.dashboard.title": "Dashboard-Hinweis",
      "banner.dashboard.body": "Dieses Dashboard befindet sich noch in der Entwicklung, ist noch nicht vollständig funktionsfähig und noch nicht für die aktive Nutzung vorgesehen.",
      "banner.dismiss_aria": "Hinweis schließen",
    },
    it: {
      "ui.language_label": "Lingua",
      "nav.manage.dashboard": "Dashboard",
      "nav.manage.auth": "Accesso/Registrazione",
      "nav.account.signed_in_title": "Accesso effettuato come {email}",
      "nav.account.default_aria": "Account",
      "nav.account.login_title": "Accedi o crea un account",
      "nav.logout_success": "Disconnessione riuscita",
      "nav.logout_error": "Impossibile disconnettersi in questo momento.",
      "newsletter.validation.enter_email": "Inserisci un indirizzo email per iscriverti.",
      "newsletter.validation.invalid_email": "Inserisci un indirizzo email valido.",
      "newsletter.validation.invalid_email_feedback": "Inserisci un indirizzo email valido prima di iscriverti.",
      "newsletter.status.subscribing": "Iscrizione in corso...",
      "newsletter.status.subscribed": "Iscritto. La tua email è stata aggiunta agli aggiornamenti della newsletter.",
      "newsletter.status.error": "Impossibile iscriversi in questo momento. Riprova.",
      "admin.prompt.progress_update": "Inserisci il messaggio di aggiornamento per il cliente:",
      "public_request.validation.fix_file_errors": "Correggi gli errori dei file prima di inviare:",
      "public_request.create.error": "Impossibile creare la tua richiesta nel portale.",
      "public_request.submit.error": "Impossibile inviare la richiesta in questo momento. Riprova.",
      "banner.site.title": "Avviso di sviluppo",
      "banner.site.body": "Questo sito web è ancora in fase di sviluppo e non è ancora pronto per l'uso pubblico.",
      "banner.dashboard.title": "Avviso dashboard",
      "banner.dashboard.body": "Questa dashboard è ancora in fase di sviluppo, non è ancora completamente funzionale e non è pronta per un uso attivo.",
      "banner.dismiss_aria": "Chiudi avviso",
    },
  };

  let applying = false;
  let currentLang = normalizeLang(readStoredLanguage());
  let refreshScheduled = false;

  const entries = [];
  const textNodeEntries = new WeakMap();
  const attributeEntries = new WeakMap();
  const cacheByLang = new Map();
  const pendingTranslations = new Map();

  mergeSharedTranslations();
  wrapPageSetLanguage();
  ensureLanguageControl();
  scanNode(document.body);

  const observer = new MutationObserver(handleMutations);
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: TRACKED_ATTRS,
  });

  document.addEventListener("change", onLanguageChange, true);
  window.addEventListener("storage", onStorageChange);

  window.i18n = {
    getLanguage() {
      return currentLang;
    },
    async setLanguage(lang) {
      await syncLanguage(lang);
    },
    registerKey(key, fallbackText) {
      registerDynamicKey(key, fallbackText);
    },
    t(key, fallbackText, vars) {
      registerDynamicKey(key, fallbackText);
      return interpolate(resolveInlineTranslation(key, fallbackText), vars);
    },
    async tAsync(key, fallbackText, vars) {
      registerDynamicKey(key, fallbackText);
      const translated = await resolveStringTranslation(key, fallbackText, currentLang);
      return interpolate(translated, vars);
    },
  };

  syncLanguage(currentLang).catch((error) => {
    console.error("Unable to initialize translations.", error);
  });

  function normalizeLang(lang) {
    return SUPPORTED_LANG_SET.has(lang) ? lang : "en";
  }

  function readStoredLanguage() {
    try {
      return localStorage.getItem(STORAGE_KEY) || "en";
    } catch {
      return "en";
    }
  }

  function persistLanguage(lang) {
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // Best-effort persistence only.
    }
  }

  function mergeTranslations(base, extra) {
    const merged = {};
    SUPPORTED_LANGS.forEach((lang) => {
      merged[lang] = {
        ...(base[lang] || {}),
        ...((extra && extra[lang]) || {}),
      };
    });
    return merged;
  }

  function mergeSharedTranslations() {
    window.translations = mergeTranslations(SHARED_TRANSLATIONS, window.translations || {});
  }

  function wrapPageSetLanguage() {
    if (typeof window.setLanguage !== "function") return;

    const original = window.setLanguage.bind(window);
    const wrapped = function wrappedSetLanguage(lang) {
      const previousApplying = applying;
      applying = true;
      try {
        return original(normalizeLang(lang));
      } finally {
        applying = previousApplying;
      }
    };

    window.__pageSetLanguage = original;
    window.setLanguage = wrapped;
    globalThis.setLanguage = wrapped;
  }

  function ensureLanguageControl() {
    const existing = Array.from(document.querySelectorAll(SELECT_SELECTOR));
    if (existing.length) {
      syncSelectElements(existing, currentLang);
      return existing;
    }

    if (shouldHideLanguageControl()) {
      return [];
    }

    injectFloatingLanguageStyles();

    const container = document.createElement("div");
    container.id = FLOATING_CONTAINER_ID;

    const label = document.createElement("label");
    label.htmlFor = "lang-select";
    label.className = "i18n-floating-label";
    label.dataset.key = "ui.language_label";
    label.textContent = "Language";

    const select = document.createElement("select");
    select.id = "lang-select";
    select.dataset.langSelect = "floating";
    select.className = "i18n-floating-select notranslate";
    select.autocomplete = "off";

    [
      ["en", "English"],
      ["fr", "Français"],
      ["es", "Español"],
      ["de", "Deutsch"],
      ["it", "Italiano"],
    ].forEach(([value, labelText]) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = labelText;
      select.appendChild(option);
    });

    container.append(label, select);
    document.body.appendChild(container);
    syncSelectElements([select], currentLang);

    return [select];
  }

  function shouldHideLanguageControl() {
    return Boolean(
      document.documentElement?.hasAttribute(HIDE_SELECTOR_ATTR) ||
      document.body?.hasAttribute(HIDE_SELECTOR_ATTR)
    );
  }

  function injectFloatingLanguageStyles() {
    if (document.getElementById(FLOATING_STYLE_ID)) return;

    const style = document.createElement("style");
    style.id = FLOATING_STYLE_ID;
    style.textContent = `
      #${FLOATING_CONTAINER_ID} {
        position: fixed;
        top: 16px;
        right: 16px;
        z-index: 20000;
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 10px 12px;
        border-radius: 999px;
        background: rgba(10, 14, 22, 0.88);
        border: 1px solid rgba(255, 255, 255, 0.12);
        box-shadow: 0 12px 34px rgba(0, 0, 0, 0.32);
        backdrop-filter: blur(12px);
      }

      #${FLOATING_CONTAINER_ID} .i18n-floating-label {
        color: #f5f7fb;
        font-size: 0.82rem;
        font-weight: 600;
        letter-spacing: 0.02em;
      }

      #${FLOATING_CONTAINER_ID} .i18n-floating-select {
        border: 0;
        border-radius: 999px;
        padding: 0.45rem 0.8rem;
        background: rgba(255, 255, 255, 0.08);
        color: #f5f7fb;
        font-size: 0.85rem;
        outline: none;
        cursor: pointer;
      }

      #${FLOATING_CONTAINER_ID} .i18n-floating-select option {
        color: #101522;
      }

      @media (max-width: 640px) {
        #${FLOATING_CONTAINER_ID} {
          top: auto;
          right: 12px;
          bottom: 12px;
        }
      }
    `;

    document.head.appendChild(style);
  }

  function syncSelectElements(selects, lang) {
    selects.forEach((select) => {
      if (select.value !== lang) {
        select.value = lang;
      }
    });
  }

  function onLanguageChange(event) {
    const target = event.target;
    if (!(target instanceof HTMLSelectElement) || !target.matches(SELECT_SELECTOR)) {
      return;
    }

    applying = true;
    syncLanguage(target.value).finally(() => {
      applying = false;
    });
  }

  function onStorageChange(event) {
    if (event.key !== STORAGE_KEY || !event.newValue) return;
    syncLanguage(event.newValue).catch((error) => {
      console.error("Unable to sync translated language across tabs.", error);
    });
  }

  function handleMutations(mutations) {
    if (applying) return;

    let shouldRefresh = false;

    for (const mutation of mutations) {
      if (mutation.type === "childList") {
        mutation.addedNodes.forEach((node) => {
          scanNode(node);
          shouldRefresh = true;
        });
        continue;
      }

      if (mutation.type === "characterData") {
        const node = mutation.target;
        if (!(node instanceof Text)) continue;
        const entry = textNodeEntries.get(node);
        if (!entry) {
          scanNode(node);
          shouldRefresh = true;
          continue;
        }

        const raw = node.nodeValue || "";
        const trimmed = raw.trim();
        if (!trimmed || shouldIgnoreString(trimmed)) continue;

        entry.original = trimmed;
        entry.leadingWhitespace = raw.match(/^\s*/)?.[0] || "";
        entry.trailingWhitespace = raw.match(/\s*$/)?.[0] || "";
        shouldRefresh = true;
        continue;
      }

      if (mutation.type === "attributes") {
        const element = mutation.target;
        if (!(element instanceof HTMLElement)) continue;

        const attr = mutation.attributeName;
        if (!attr || !TRACKED_ATTRS.includes(attr)) continue;

        const entry = getAttributeEntry(element, attr);
        if (!entry) {
          registerAttributeEntry(element, attr);
          shouldRefresh = true;
          continue;
        }

        const nextValue = getAttributeValue(element, attr);
        if (!nextValue || shouldIgnoreString(nextValue)) continue;

        entry.original = nextValue;
        shouldRefresh = true;
      }
    }

    if (shouldRefresh) {
      scheduleRefresh();
    }
  }

  function scheduleRefresh() {
    if (refreshScheduled) return;

    refreshScheduled = true;
    window.setTimeout(() => {
      refreshScheduled = false;
      syncLanguage(currentLang).catch((error) => {
        console.error("Unable to refresh translated content.", error);
      });
    }, 0);
  }

  function scanNode(node) {
    if (!node) return;

    if (node.nodeType === Node.TEXT_NODE) {
      registerAutoTextNode(node);
      return;
    }

    if (!(node instanceof HTMLElement)) return;
    if (shouldSkipElement(node)) return;

    registerExplicitEntries(node);
    registerAutoEntries(node);
  }

  function registerExplicitEntries(root) {
    const keyedElements = [];
    if (root.matches("[data-key]")) {
      keyedElements.push(root);
    }
    keyedElements.push(...root.querySelectorAll("[data-key]"));

    keyedElements.forEach((element) => {
      if (shouldSkipElement(element)) return;

      const key = element.dataset.key;
      if (!key) return;

      const directTextNodes = Array.from(element.childNodes).filter((child) => {
        return child.nodeType === Node.TEXT_NODE && Boolean((child.nodeValue || "").trim());
      });

      if ((element.tagName === "INPUT" || element.tagName === "TEXTAREA") && element.hasAttribute("placeholder")) {
        registerAttributeEntry(element, "placeholder", key);
      }

      directTextNodes.forEach((textNode, index) => {
        const partKey = directTextNodes.length === 1 ? key : `${key}.__part${index + 1}`;
        registerTextNode(textNode, partKey);
      });
    });
  }

  function registerAutoEntries(root) {
    registerAutoTextNodes(root);
    registerAutoAttributes(root);
  }

  function registerAutoTextNodes(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      registerAutoTextNode(walker.currentNode);
    }
  }

  function registerAutoTextNode(node) {
    if (!(node instanceof Text) || textNodeEntries.has(node)) return;

    const parent = node.parentElement;
    if (!parent || shouldSkipElement(parent)) return;
    if (parent.closest("[data-key]")) return;

    const raw = node.nodeValue || "";
    const trimmed = raw.trim();
    if (!trimmed || shouldIgnoreString(trimmed)) return;

    registerTextNode(node, makeAutoKey("text", getNodePath(node), trimmed));
  }

  function registerTextNode(node, key) {
    if (!(node instanceof Text) || textNodeEntries.has(node)) return;

    const raw = node.nodeValue || "";
    const trimmed = raw.trim();
    if (!trimmed || shouldIgnoreString(trimmed)) return;

    const entry = {
      kind: "text-node",
      key,
      node,
      original: trimmed,
      leadingWhitespace: raw.match(/^\s*/)?.[0] || "",
      trailingWhitespace: raw.match(/\s*$/)?.[0] || "",
    };

    entries.push(entry);
    textNodeEntries.set(node, entry);
  }

  function registerAutoAttributes(root) {
    const selector = "input, textarea, button, [aria-label], [title]";
    const elements = [];
    if (root.matches(selector)) {
      elements.push(root);
    }
    elements.push(...root.querySelectorAll(selector));

    elements.forEach((element) => {
      if (shouldSkipElement(element)) return;

      if (element.hasAttribute("placeholder")) {
        registerAttributeEntry(element, "placeholder");
      }

      if (element.tagName === "INPUT" && BUTTON_VALUE_TYPES.has(String(element.type || "").toLowerCase())) {
        registerAttributeEntry(element, "value");
      }

      if (element.hasAttribute("aria-label")) {
        registerAttributeEntry(element, "aria-label");
      }

      if (element.hasAttribute("title")) {
        registerAttributeEntry(element, "title");
      }
    });
  }

  function registerAttributeEntry(element, attr, explicitKey = "") {
    if (!(element instanceof HTMLElement)) return;

    const value = getAttributeValue(element, attr);
    if (!value || shouldIgnoreString(value)) return;

    const existing = getAttributeEntry(element, attr);
    if (existing) return;

    const key = explicitKey || makeAutoKey(`attr.${attr}`, getNodePath(element), value);
    const entry = {
      kind: "attribute",
      key,
      element,
      attr,
      original: value,
    };

    const attrMap = attributeEntries.get(element) || new Map();
    attrMap.set(attr, entry);
    attributeEntries.set(element, attrMap);
    entries.push(entry);
  }

  function getAttributeEntry(element, attr) {
    const attrMap = attributeEntries.get(element);
    return attrMap ? attrMap.get(attr) : null;
  }

  function getAttributeValue(element, attr) {
    if (attr === "value") {
      return String(element.value || element.getAttribute(attr) || "").trim();
    }
    return String(element.getAttribute(attr) || "").trim();
  }

  function shouldSkipElement(element) {
    if (!(element instanceof HTMLElement)) return true;

    return Boolean(
      element.closest("script, style, noscript, template, .notranslate") ||
      element.closest(SELECT_SELECTOR)
    );
  }

  function shouldIgnoreString(value) {
    return /[@]|https?:\/\//i.test(value);
  }

  function getNodePath(node) {
    const parts = [];
    let current = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;

    while (current && current !== document.body) {
      const parent = current.parentElement;
      if (!parent) break;

      const siblings = Array.from(parent.children).filter((child) => child.tagName === current.tagName);
      const index = siblings.indexOf(current) + 1;
      const idPart = current.id ? `#${current.id}` : "";
      parts.unshift(`${current.tagName.toLowerCase()}${idPart}:${index}`);
      current = parent;
    }

    return parts.join(">");
  }

  function getPageScope() {
    const fileName = window.location.pathname.split("/").pop() || "index.html";
    return fileName.replace(/\.html$/i, "").replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "index";
  }

  function makeAutoKey(kind, context, original) {
    return `auto.${getPageScope()}.${kind}.${hashKey(`${context}|${original}`)}`;
  }

  function hashKey(value) {
    let hash = 2166136261;
    const input = String(value || "");

    for (let index = 0; index < input.length; index += 1) {
      hash ^= input.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }

    return (hash >>> 0).toString(36);
  }

  function pruneDisconnectedEntries() {
    for (let index = entries.length - 1; index >= 0; index -= 1) {
      const entry = entries[index];
      if (entry.kind === "text-node" && !entry.node.isConnected) {
        entries.splice(index, 1);
        continue;
      }

      if (entry.kind === "attribute" && !entry.element.isConnected) {
        entries.splice(index, 1);
      }
    }
  }

  function restoreOriginals() {
    entries.forEach((entry) => {
      applyEntryValue(entry, entry.original);
    });
  }

  function applyEntryValue(entry, translated) {
    if (entry.kind === "text-node") {
      entry.node.nodeValue = `${entry.leadingWhitespace}${translated}${entry.trailingWhitespace}`;
      return;
    }

    if (entry.attr === "value") {
      entry.element.value = translated;
      entry.element.setAttribute("value", translated);
      return;
    }

    entry.element.setAttribute(entry.attr, translated);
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

  function getCache(lang) {
    if (!cacheByLang.has(lang)) {
      cacheByLang.set(lang, loadCache(lang));
    }
    return cacheByLang.get(lang);
  }

  function getManualTranslation(lang, key) {
    return window.translations?.[lang]?.[key] || "";
  }

  function registerDynamicKey(key, fallbackText) {
    if (!key || !fallbackText) return;
    if (!window.translations?.en?.[key]) {
      window.translations = mergeTranslations(window.translations || {}, {
        en: { [key]: fallbackText },
      });
    }
  }

  function interpolate(text, vars) {
    if (!vars || typeof vars !== "object") return text;

    return String(text || "").replace(/\{(\w+)\}/g, (_, key) => {
      return Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : `{${key}}`;
    });
  }

  function resolveInlineTranslation(key, fallbackText) {
    if (currentLang === "en") {
      return getManualTranslation("en", key) || fallbackText;
    }

    const manual = getManualTranslation(currentLang, key);
    if (manual) {
      return manual;
    }

    const cache = getCache(currentLang);
    if (cache[key]) {
      return cache[key];
    }

    resolveStringTranslation(key, fallbackText, currentLang).catch(() => {
      // If background resolution fails, keep the English fallback.
    });

    return fallbackText;
  }

  async function resolveStringTranslation(key, fallbackText, lang) {
    const normalizedLang = normalizeLang(lang);
    if (!key || !fallbackText || normalizedLang === "en") {
      return fallbackText;
    }

    const manual = getManualTranslation(normalizedLang, key);
    if (manual) {
      return manual;
    }

    const cache = getCache(normalizedLang);
    if (cache[key]) {
      return cache[key];
    }

    const pendingKey = `${normalizedLang}:${key}`;
    if (pendingTranslations.has(pendingKey)) {
      return pendingTranslations.get(pendingKey);
    }

    const pending = translateAndCacheEntries([{ key, original: fallbackText }], normalizedLang)
      .then(() => getCache(normalizedLang)[key] || fallbackText)
      .finally(() => {
        pendingTranslations.delete(pendingKey);
      });

    pendingTranslations.set(pendingKey, pending);
    return pending;
  }

  async function syncLanguage(lang) {
    const normalizedLang = normalizeLang(lang);
    currentLang = normalizedLang;

    applying = true;
    pruneDisconnectedEntries();
    restoreOriginals();

    document.documentElement.lang = normalizedLang;
    persistLanguage(normalizedLang);
    syncSelectElements(Array.from(document.querySelectorAll(SELECT_SELECTOR)), normalizedLang);

    if (normalizedLang === "en") {
      applying = false;
      window.dispatchEvent(new CustomEvent("i18n:languagechange", { detail: { language: normalizedLang } }));
      return;
    }

    const pending = [];

    entries.forEach((entry) => {
      const manual = getManualTranslation(normalizedLang, entry.key);
      if (manual) {
        applyEntryValue(entry, manual);
        return;
      }

      const cache = getCache(normalizedLang);
      if (cache[entry.key]) {
        applyEntryValue(entry, cache[entry.key]);
        return;
      }

      pending.push(entry);
    });

    if (pending.length) {
      await translateAndCacheEntries(pending, normalizedLang);
      const cache = getCache(normalizedLang);
      pending.forEach((entry) => {
        applyEntryValue(entry, cache[entry.key] || entry.original);
      });
    }

    applying = false;
    window.dispatchEvent(new CustomEvent("i18n:languagechange", { detail: { language: normalizedLang } }));
  }

  async function translateAndCacheEntries(inputEntries, lang) {
    const normalizedLang = normalizeLang(lang);
    if (normalizedLang === "en" || !inputEntries.length) return;

    const uniqueEntries = [];
    const seenKeys = new Set();

    inputEntries.forEach((entry) => {
      if (!entry?.key || seenKeys.has(entry.key)) return;
      seenKeys.add(entry.key);
      uniqueEntries.push({ key: entry.key, original: entry.original });
    });

    const chunkSize = 20;
    for (let index = 0; index < uniqueEntries.length; index += chunkSize) {
      const chunk = uniqueEntries.slice(index, index + chunkSize);

      try {
        const translated = await fetchTranslations(normalizedLang, chunk.map((entry) => entry.original));
        translated.forEach((value, translatedIndex) => {
          const entry = chunk[translatedIndex];
          const resolved = value || entry.original;
          const cache = getCache(normalizedLang);
          cache[entry.key] = resolved;
          saveCache(normalizedLang, cache);
        });
      } catch {
        for (const entry of chunk) {
          try {
            const [single] = await fetchTranslations(normalizedLang, [entry.original]);
            const resolved = single || entry.original;
            const cache = getCache(normalizedLang);
            cache[entry.key] = resolved;
            saveCache(normalizedLang, cache);
          } catch {
            const cache = getCache(normalizedLang);
            cache[entry.key] = entry.original;
            saveCache(normalizedLang, cache);
          }
        }
      }
    }
  }

  async function fetchTranslations(lang, texts) {
    return Promise.all(
      texts.map(async (text) => {
        const params = new URLSearchParams({
          client: "gtx",
          sl: "en",
          tl: lang,
          dt: "t",
          q: text,
        });

        const response = await fetch(`${GOOGLE_TRANSLATE_ENDPOINT}?${params.toString()}`);
        if (!response.ok) {
          throw new Error(`Translation request failed with status ${response.status}`);
        }

        const payload = await response.json();
        const rows = Array.isArray(payload) && Array.isArray(payload[0]) ? payload[0] : [];
        return rows
          .map((row) => (Array.isArray(row) && row[0] ? row[0] : ""))
          .join("") || text;
      })
    );
  }
})();
