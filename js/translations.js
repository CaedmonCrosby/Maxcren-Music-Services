// Bump when any js/i18n/packs/*.js file changes so returning visitors get it.
var I18N_PACK_VERSION = "20261010g";
(function initLanguageKeys() {
  const STORAGE_KEY = "lang";
  // v4: invalidate caches that may hold corrupt machine translations / pre-key era
  const CACHE_KEY_PREFIX = "i18n_key_cache_v4_";
  const SUPPORTED_LANGS = ["en", "fr", "es", "de", "it"];
  const SUPPORTED_LANG_SET = new Set(SUPPORTED_LANGS);
  const BUTTON_VALUE_TYPES = new Set(["button", "submit", "reset"]);
  const SELECT_SELECTOR = "#lang-select, [data-lang-select]";
  // Live machine translation is disabled. Non-EN UI comes from offline packs only
  // (js/i18n/packs/{lang}.js + SHARED_TRANSLATIONS). Missing keys fall back to EN.
  const LIVE_MACHINE_TRANSLATE = false;
  const GOOGLE_TRANSLATE_ENDPOINT = "https://translate.googleapis.com/translate_a/single";
  const Core = (typeof globalThis !== "undefined" && globalThis.MaxcrenI18nCore) || null;
  const deferredLoaded = new Set(["en"]);
  const deferredLoading = new Map();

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
      "footer_support_button": "Support",
      "footer_newsletter_helper": "Get new articles and Maxcren service updates by email. Unsubscribe anytime.",
      "articles.signup_placeholder": "Email address",
      "articles.signup_label": "Email address",
      "articles.signup_p": "One email each time a new article is published. You'll confirm by email first, and you can unsubscribe anytime.",
      "articles.signup_h": "Get new articles by email",
      "email_signup.subscribed": "You're subscribed. You can change this in Account settings.",
      "email_signup.pending": "Check your inbox. Click the link in the email from Maxcren to confirm.",
      "footer_tagline": "Mastering, mixing, and copyright filing. Fixed prices. A person on the session.",
      "admin.prompt.progress_update": "Enter progress update message for the client:",
      "public_request.validation.fix_file_errors": "Please fix the file errors before submitting:",
      "public_request.create.error": "Unable to create your portal request.",
      "public_request.submit.error": "Unable to submit right now. Please try again.",
      "banner.site.title": "Private Preview Notice",
      "banner.site.body": "This website and its related services are currently available for internal evaluation only and are not intended for public use.",
      "banner.dashboard.title": "Private Preview Notice",
      "banner.dashboard.body": "This dashboard and its related workflows are currently available for internal evaluation only and are not intended for public or production use.",
      "banner.dismiss_aria": "Dismiss notice"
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
      "footer_support_button": "Support",
      "footer_newsletter_helper": "Recevez par e-mail les nouveaux articles et les actualités des services Maxcren. Désabonnement à tout moment.",
"articles.signup_placeholder": "Adresse e-mail",
"articles.signup_label": "Adresse e-mail",
"articles.signup_p": "Un e-mail à chaque nouvel article publié. Vous confirmerez d'abord par e-mail, et vous pouvez vous désabonner à tout moment.",
"articles.signup_h": "Recevez les nouveaux articles par e-mail",
"email_signup.subscribed": "Vous êtes abonné. Vous pouvez modifier ce choix dans les paramètres du compte.",
"email_signup.pending": "Vérifiez votre boîte de réception. Cliquez sur le lien de l'e-mail de Maxcren pour confirmer.",
      "footer_tagline": "Mastering professionnel par Maxcren Music Services. Révisions illimitées, aucun paiement à l'avance.",
      "admin.prompt.progress_update": "Saisissez le message d'avancement pour le client :",
      "public_request.validation.fix_file_errors": "Veuillez corriger les erreurs de fichiers avant l'envoi :",
      "public_request.create.error": "Impossible de créer votre demande sur le portail.",
      "public_request.submit.error": "Impossible d'envoyer votre demande pour le moment. Réessayez.",
      "banner.site.title": "Avis de prévisualisation privée",
      "banner.site.body": "Ce site web et les services associés sont actuellement réservés à une évaluation interne et ne sont pas destinés à un usage public.",
      "banner.dashboard.title": "Avis de prévisualisation privée",
      "banner.dashboard.body": "Ce tableau de bord et les flux de travail associés sont actuellement réservés à une évaluation interne et ne sont pas destinés à un usage public ou en production.",
      "banner.dismiss_aria": "Fermer l'avis"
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
      "footer_support_button": "Soporte",
      "footer_newsletter_helper": "Recibe por correo los nuevos artículos y las novedades de los servicios de Maxcren. Puedes darte de baja cuando quieras.",
"articles.signup_placeholder": "Correo electrónico",
"articles.signup_label": "Correo electrónico",
"articles.signup_p": "Un correo cada vez que se publica un artículo nuevo. Primero lo confirmarás por correo y puedes darte de baja cuando quieras.",
"articles.signup_h": "Recibe los nuevos artículos por correo",
"email_signup.subscribed": "Ya estás suscrito. Puedes cambiarlo en la configuración de la cuenta.",
"email_signup.pending": "Revisa tu bandeja de entrada. Haz clic en el enlace del correo de Maxcren para confirmar.",
      "footer_tagline": "Mastering profesional por Maxcren Music Services. 1 revisión gratuita sin suscripción, 3 con suscripción, sin pago por adelantado.",
      "admin.prompt.progress_update": "Introduce el mensaje de actualización para el cliente:",
      "public_request.validation.fix_file_errors": "Corrige los errores de archivos antes de enviar:",
      "public_request.create.error": "No se puede crear tu solicitud en el portal.",
      "public_request.submit.error": "No es posible enviar tu solicitud ahora mismo. Inténtalo de nuevo.",
      "banner.site.title": "Aviso de vista previa privada",
      "banner.site.body": "Este sitio web y sus servicios relacionados están disponibles actualmente solo para evaluación interna y no están destinados al uso público.",
      "banner.dashboard.title": "Aviso de vista previa privada",
      "banner.dashboard.body": "Este panel y sus flujos de trabajo relacionados están disponibles actualmente solo para evaluación interna y no están destinados al uso público ni de producción.",
      "banner.dismiss_aria": "Cerrar aviso"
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
      "footer_support_button": "Support",
      "footer_newsletter_helper": "Neue Artikel und Neuigkeiten zu den Maxcren-Services per E-Mail. Jederzeit abbestellbar.",
"articles.signup_placeholder": "E-Mail-Adresse",
"articles.signup_label": "E-Mail-Adresse",
"articles.signup_p": "Eine E-Mail, sobald ein neuer Artikel erscheint. Sie bestätigen zuerst per E-Mail und können sich jederzeit abmelden.",
"articles.signup_h": "Neue Artikel per E-Mail erhalten",
"email_signup.subscribed": "Sie sind angemeldet. Sie können das in den Kontoeinstellungen ändern.",
"email_signup.pending": "Sehen Sie in Ihr Postfach. Klicken Sie zur Bestätigung auf den Link in der E-Mail von Maxcren.",
      "footer_tagline": "Professionelles Mastering von Maxcren Music Services. 1 kostenlose Revision ohne Abonnement, 3 mit Abonnement, keine Vorauszahlung.",
      "admin.prompt.progress_update": "Geben Sie die Fortschrittsnachricht für den Kunden ein:",
      "public_request.validation.fix_file_errors": "Bitte beheben Sie die Dateifehler vor dem Absenden:",
      "public_request.create.error": "Ihre Portal-Anfrage konnte nicht erstellt werden.",
      "public_request.submit.error": "Ihre Anfrage kann derzeit nicht gesendet werden. Bitte versuchen Sie es erneut.",
      "banner.site.title": "Hinweis zur privaten Vorschau",
      "banner.site.body": "Diese Website und die zugehörigen Dienste stehen derzeit nur für interne Bewertungen zur Verfügung und sind nicht für die öffentliche Nutzung bestimmt.",
      "banner.dashboard.title": "Hinweis zur privaten Vorschau",
      "banner.dashboard.body": "Dieses Dashboard und die zugehörigen Abläufe stehen derzeit nur für interne Bewertungen zur Verfügung und sind nicht für die öffentliche oder produktive Nutzung bestimmt.",
      "banner.dismiss_aria": "Hinweis schließen"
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
      "footer_support_button": "Supporto",
      "footer_newsletter_helper": "Ricevi via email i nuovi articoli e gli aggiornamenti sui servizi Maxcren. Puoi annullare l'iscrizione quando vuoi.",
"articles.signup_placeholder": "Indirizzo email",
"articles.signup_label": "Indirizzo email",
"articles.signup_p": "Un'email ogni volta che viene pubblicato un nuovo articolo. Prima confermerai via email e puoi annullare l'iscrizione quando vuoi.",
"articles.signup_h": "Ricevi i nuovi articoli via email",
"email_signup.subscribed": "Sei iscritto. Puoi modificarlo nelle impostazioni dell'account.",
"email_signup.pending": "Controlla la tua casella di posta. Clicca il link nell'email di Maxcren per confermare.",
      "footer_tagline": "Mastering professionale di Maxcren Music Services. 1 revisione gratuita senza abbonamento, 3 con abbonamento, nessun pagamento anticipato.",
      "admin.prompt.progress_update": "Inserisci il messaggio di aggiornamento per il cliente:",
      "public_request.validation.fix_file_errors": "Correggi gli errori dei file prima di inviare:",
      "public_request.create.error": "Impossibile creare la tua richiesta nel portale.",
      "public_request.submit.error": "Impossibile inviare la richiesta in questo momento. Riprova.",
      "banner.site.title": "Avviso di anteprima privata",
      "banner.site.body": "Questo sito web e i servizi collegati sono attualmente disponibili solo per valutazione interna e non sono destinati all'uso pubblico.",
      "banner.dashboard.title": "Avviso di anteprima privata",
      "banner.dashboard.body": "Questa dashboard e i flussi di lavoro collegati sono attualmente disponibili solo per valutazione interna e non sono destinati all'uso pubblico o di produzione.",
      "banner.dismiss_aria": "Chiudi avviso"
    }
  };

  let applying = false;
  let refreshScheduled = false;
  /** Monotonic generation so a slow FR/ES Google pass cannot overwrite a later EN switch. */
  let syncGeneration = 0;
  let currentLang = normalizeLang(readStoredLanguage());

  const entries = [];
  const textNodeEntries = new WeakMap();
  const attributeEntries = new WeakMap();
  const cacheByLang = new Map();
  const pendingTranslations = new Map();

  mergeSharedTranslations();
  wrapPageSetLanguage();
  scanKeyedNodes(document.body);

  const observer = new MutationObserver(handleMutations);
  observer.observe(document.body, {
    childList: true,
    subtree: true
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
    ingestDeferredPack(lang, pack) {
      ingestDeferredPack(lang, pack);
    },
    ensureDeferredLanguagePack(lang) {
      return ensureDeferredLanguagePack(lang);
    },
    resolveKey(key, fallbackText, lang) {
      return resolveFromDictionary(lang || currentLang, key, fallbackText);
    }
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
        ...((extra && extra[lang]) || {})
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
    if (typeof globalThis !== "undefined") {
      globalThis.setLanguage = wrapped;
    }
  }

  function onLanguageChange(event) {
    const target = event.target;
    if (!(target instanceof HTMLSelectElement)) return;
    if (!target.matches(SELECT_SELECTOR)) return;
    // Never ignore while applying — in-flight work is cancelled via syncGeneration.

    syncLanguage(target.value).catch((error) => {
      console.error("Unable to change language.", error);
    });
  }

  function onStorageChange(event) {
    if (event.key !== STORAGE_KEY || event.newValue === currentLang) return;
    syncLanguage(event.newValue || "en").catch((error) => {
      console.error("Unable to sync language from storage.", error);
    });
  }

  function handleMutations(mutations) {
    // Ignore mutations caused by our own apply path (textContent / text node updates).
    if (applying) return;

    let shouldRefresh = false;
    mutations.forEach((mutation) => {
      mutation.addedNodes.forEach((node) => {
        if (!(node instanceof Element) && !(node instanceof DocumentFragment)) return;
        scanKeyedNodes(node);
        shouldRefresh = true;
      });
    });

    if (shouldRefresh) {
      scheduleRefresh();
    }
  }

  function scheduleRefresh() {
    if (refreshScheduled) return;
    refreshScheduled = true;

    // Debounce mutation-driven re-translates so page navigations / DOM churn
    // do not spam the translate API. Re-apply EN from keys too (authoritative).
    window.setTimeout(() => {
      refreshScheduled = false;
      syncLanguage(currentLang).catch((error) => {
        console.error("Unable to refresh translations.", error);
      });
    }, 120);
  }

  function scriptBasePath() {
    try {
      const scripts = document.getElementsByTagName("script");
      for (let i = scripts.length - 1; i >= 0; i -= 1) {
        const src = scripts[i].src || "";
        if (src.includes("/js/translations.js") || src.endsWith("translations.js")) {
          return src.replace(/\/translations\.js(?:\?.*)?$/, "");
        }
      }
    } catch {
      // fall through
    }
    return "js";
  }

  function ensureDeferredLanguagePack(lang) {
    const normalized = normalizeLang(lang);
    if (normalized === "en" || deferredLoaded.has(normalized)) {
      return Promise.resolve();
    }
    if (window.__I18N_DEFERRED && window.__I18N_DEFERRED[normalized]) {
      ingestDeferredPack(normalized, window.__I18N_DEFERRED[normalized]);
      return Promise.resolve();
    }
    if (deferredLoading.has(normalized)) {
      return deferredLoading.get(normalized);
    }

    const promise = new Promise((resolve) => {
      const script = document.createElement("script");
      const base = scriptBasePath();
      script.src = `${base}/i18n/packs/${normalized}.js?v=${I18N_PACK_VERSION}`;
      script.async = true;
      script.onload = () => {
        if (window.__I18N_DEFERRED && window.__I18N_DEFERRED[normalized]) {
          ingestDeferredPack(normalized, window.__I18N_DEFERRED[normalized]);
        } else {
          deferredLoaded.add(normalized);
        }
        deferredLoading.delete(normalized);
        resolve();
      };
      script.onerror = () => {
        // Missing pack is non-fatal; Google Translate remains fallback.
        deferredLoaded.add(normalized);
        deferredLoading.delete(normalized);
        resolve();
      };
      (document.head || document.documentElement).appendChild(script);
    });

    deferredLoading.set(normalized, promise);
    return promise;
  }

  function ingestDeferredPack(lang, pack) {
    const normalized = normalizeLang(lang);
    if (!pack || typeof pack !== "object") {
      deferredLoaded.add(normalized);
      return;
    }
    window.translations = window.translations || {};
    window.translations[normalized] = Object.assign(
      {},
      window.translations[normalized] || {},
      pack
    );
    deferredLoaded.add(normalized);
  }

  function resolveFromDictionary(lang, key, fallbackText) {
    const normalized = normalizeLang(lang);
    if (Core && typeof Core.resolveKey === "function") {
      return Core.resolveKey(window.translations || {}, normalized, key, fallbackText || "");
    }
    if (hasTranslation(normalized, key)) {
      return getManualTranslation(normalized, key);
    }
    if (normalized !== "en" && hasTranslation("en", key)) {
      return getManualTranslation("en", key);
    }
    return fallbackText || getManualTranslation("en", key) || "";
  }

  /**
   * Apply dictionary values to all registered keyed entries (text + attributes).
   * English keys are authoritative when present. Non-EN only applies exact lang hits
   * here; missing keys are left for cache / Google fallback in syncLanguage.
   */
  function applyKeyedEntriesFromDictionary(lang) {
    const normalized = normalizeLang(lang);
    entries.forEach((entry) => {
      if (!entry || !entry.key) return;

      // Multi-part text nodes: element-level apply handles whole-element keys
      if (/\.__part\d+$/.test(entry.key) && !hasTranslation(normalized, entry.key)) {
        return;
      }

      if (normalized === "en") {
        const value = resolveFromDictionary("en", entry.key, entry.original);
        if (value) applyEntryValue(entry, value);
        return;
      }

      if (hasTranslation(normalized, entry.key)) {
        applyEntryValue(entry, getManualTranslation(normalized, entry.key));
      }
    });
  }

  /**
   * Element-level apply for [data-key] nodes (covers nodes Core prefers as whole elements).
   * Uses text-node-in-place when a single direct text child exists (preserves nav underline transitions).
   */
  function applyDataKeyElements(lang) {
    const root = document.body;
    if (!root || typeof root.querySelectorAll !== "function") return;

    const normalized = normalizeLang(lang);
    const nodes = Array.from(root.querySelectorAll("[data-key]"));

    nodes.forEach((element) => {
      if (!(element instanceof HTMLElement) || shouldSkipElement(element)) return;
      const key = element.dataset.key || element.getAttribute("data-key");
      if (!key) return;

      const value = resolveFromDictionary(normalized, key, "");
      if (!value) return;

      if (element.tagName === "INPUT" || element.tagName === "TEXTAREA") {
        if (element.hasAttribute("placeholder") || element.placeholder !== undefined) {
          if (element.placeholder !== value) element.placeholder = value;
        }
        return;
      }

      if (element.hasAttribute("data-i18n-html")) {
        if (element.innerHTML !== value) element.innerHTML = value;
        return;
      }

      const directTextNodes = Array.from(element.childNodes).filter(
        (child) => child.nodeType === Node.TEXT_NODE && child.textContent && child.textContent.trim()
      );

      if (directTextNodes.length === 1 && element.children.length === 0) {
        if (directTextNodes[0].textContent !== value) {
          directTextNodes[0].textContent = value;
        }
        return;
      }

      if (directTextNodes.length === 1 && element.children.length > 0) {
        // Mixed content: only replace the single text node if value is plain
        if (directTextNodes[0].textContent !== value && !value.includes("<")) {
          directTextNodes[0].textContent = value;
        }
        return;
      }

      if (element.children.length === 0) {
        if (element.textContent !== value) element.textContent = value;
      }
    });
  }

  function scanKeyedNodes(node) {
    if (!(node instanceof Element) && !(node instanceof DocumentFragment)) return;
    registerExplicitEntries(node);
  }

  const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "CODE", "PRE", "TEMPLATE", "INPUT", "TEXTAREA", "SELECT", "OPTION", "OPTGROUP"]);

  function generateAutoKey(text) {
    const s = text.trim().replace(/\s+/g, " ").slice(0, 72);
    let h = 5381;
    for (let i = 0; i < s.length; i++) {
      h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    }
    return `_auto.${(h >>> 0).toString(36)}`;
  }

  function scanPageContent() {
    const root = document.querySelector("main") || document.body;

    function walk(node) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = /** @type {HTMLElement} */ (node);
        if (SKIP_TAGS.has(el.tagName)) return;
        if (el.classList && el.classList.contains("notranslate")) return;
        if (el.hasAttribute("aria-hidden") && el.getAttribute("aria-hidden") === "true") return;
        for (const child of Array.from(el.childNodes)) {
          walk(child);
        }
        return;
      }

      if (node.nodeType !== Node.TEXT_NODE) return;
      if (textNodeEntries.has(node)) return; // already registered by scanKeyedNodes

      const text = (node.textContent || "").trim();
      if (text.length < 3) return;
      // Skip pure numbers, prices, codes
      if (/^[\d\s$€£¥.,\-+%:/#()]+$/.test(text)) return;

      const key = generateAutoKey(text);
      const entry = {
        type: "text",
        node,
        key,
        original: node.textContent
      };
      entries.push(entry);
      textNodeEntries.set(node, entry);
    }

    walk(root);
  }

  function registerExplicitEntries(root) {
    const keyedElements = [];
    if (root instanceof Element && root.matches("[data-key]")) {
      keyedElements.push(root);
    }
    if (typeof root.querySelectorAll === "function") {
      keyedElements.push(...root.querySelectorAll("[data-key]"));
    }

    keyedElements.forEach((element) => {
      if (!(element instanceof HTMLElement) || shouldSkipElement(element)) return;

      const key = element.dataset.key;
      if (!key) return;

      if ((element.tagName === "INPUT" || element.tagName === "TEXTAREA") && element.hasAttribute("placeholder")) {
        registerAttributeEntry(element, "placeholder", key);
      }

      if (element.tagName === "INPUT") {
        const input = element;
        if (BUTTON_VALUE_TYPES.has((input.type || "text").toLowerCase()) && input.hasAttribute("value")) {
          registerAttributeEntry(input, "value", key);
        }
      }

      if (element.hasAttribute("aria-label")) {
        registerAttributeEntry(element, "aria-label", key);
      }

      if (element.hasAttribute("title")) {
        registerAttributeEntry(element, "title", key);
      }

      const directTextNodes = Array.from(element.childNodes).filter(
        (child) => child.nodeType === Node.TEXT_NODE && child.textContent && child.textContent.trim()
      );

      directTextNodes.forEach((textNode, index) => {
        const derivedKey = directTextNodes.length === 1 ? key : `${key}.__part${index + 1}`;
        registerTextNode(textNode, derivedKey);
      });
    });
  }

  function shouldSkipElement(element) {
    return Boolean(element.closest("script, style, noscript, template, .notranslate"));
  }

  function registerTextNode(node, key) {
    if (textNodeEntries.has(node)) return;

    const entry = {
      type: "text",
      node,
      key,
      original: node.textContent || ""
    };

    entries.push(entry);
    textNodeEntries.set(node, entry);
  }

  function registerAttributeEntry(element, attribute, key) {
    let existing = attributeEntries.get(element);
    if (!existing) {
      existing = new Map();
      attributeEntries.set(element, existing);
    }

    if (existing.has(attribute)) return;

    const original = attribute === "value"
      ? element.value
      : (element.getAttribute(attribute) || "");

    const entry = {
      type: "attribute",
      element,
      attribute,
      key,
      original
    };

    entries.push(entry);
    existing.set(attribute, entry);
  }

  function pruneDisconnectedEntries() {
    for (let index = entries.length - 1; index >= 0; index -= 1) {
      const entry = entries[index];
      const connected = entry.type === "text"
        ? entry.node.isConnected
        : entry.element.isConnected;

      if (!connected) {
        entries.splice(index, 1);
      }
    }
  }

  function restoreOriginals() {
    entries.forEach((entry) => {
      applyEntryValue(entry, entry.original);
    });
  }

  function applyEntryValue(entry, value) {
    if (entry.type === "text") {
      if (entry.node.isConnected && entry.node.textContent !== value) {
        entry.node.textContent = value;
      }
      return;
    }

    if (!entry.element.isConnected) return;

    if (entry.attribute === "placeholder") {
      if (entry.element.placeholder !== value) {
        entry.element.placeholder = value;
      }
      if (value) {
        entry.element.setAttribute("placeholder", value);
      }
      return;
    }

    if (entry.attribute === "value") {
      if (entry.element.value !== value) {
        entry.element.value = value;
      }
      entry.element.setAttribute("value", value);
      return;
    }

    if (entry.element.getAttribute(entry.attribute) !== value) {
      entry.element.setAttribute(entry.attribute, value);
    }
  }

  function syncSelectElements(selects, lang) {
    selects.forEach((select) => {
      if (select instanceof HTMLSelectElement && select.value !== lang) {
        select.value = lang;
      }
    });
  }

  function getCache(lang) {
    if (!cacheByLang.has(lang)) {
      try {
        const raw = localStorage.getItem(`${CACHE_KEY_PREFIX}${lang}`);
        cacheByLang.set(lang, raw ? JSON.parse(raw) : {});
      } catch {
        cacheByLang.set(lang, {});
      }
    }
    return cacheByLang.get(lang);
  }

  function saveCache(lang, cache) {
    cacheByLang.set(lang, cache);
    try {
      localStorage.setItem(`${CACHE_KEY_PREFIX}${lang}`, JSON.stringify(cache));
    } catch {
      // Best-effort cache persistence only.
    }
  }

  function hasTranslation(lang, key) {
    const translations = window.translations || {};
    return Boolean(translations[lang] && Object.prototype.hasOwnProperty.call(translations[lang], key));
  }

  function getManualTranslation(lang, key) {
    if (!hasTranslation(lang, key)) return null;
    return window.translations[lang][key];
  }

  function registerDynamicKey(key, fallbackText) {
    if (!key || !fallbackText) return;

    mergeSharedTranslations();
    window.translations.en = window.translations.en || {};
    if (!Object.prototype.hasOwnProperty.call(window.translations.en, key)) {
      window.translations.en[key] = fallbackText;
    }
  }

  function interpolate(text, vars) {
    if (!vars || typeof text !== "string") return text;
    return Object.entries(vars).reduce(
      (resolved, [token, value]) => resolved.replaceAll(`{${token}}`, value == null ? "" : String(value)),
      text
    ).replace(/\{[^}]+\}/g, "");
  }

  function resolveInlineTranslation(key, fallbackText) {
    const baseText = resolveFromDictionary("en", key, fallbackText);
    if (currentLang === "en") return baseText;

    if (hasTranslation(currentLang, key)) {
      return getManualTranslation(currentLang, key);
    }

    const cache = getCache(currentLang);
    if (cache[key]) return cache[key];

    resolveStringTranslation(key, fallbackText, currentLang).catch(() => {
      // Keep fallback text if async resolution fails.
    });

    return baseText;
  }

  async function resolveStringTranslation(key, fallbackText, lang) {
    const normalizedLang = normalizeLang(lang);
    const baseText = resolveFromDictionary("en", key, fallbackText || "");
    if (normalizedLang === "en" || !baseText) return baseText;

    if (hasTranslation(normalizedLang, key)) {
      return getManualTranslation(normalizedLang, key);
    }

    const cache = getCache(normalizedLang);
    if (cache[key]) return cache[key];

    // Ensure deferred pack is loaded before resolving offline-only.
    await ensureDeferredLanguagePack(normalizedLang);
    if (hasTranslation(normalizedLang, key)) {
      return getManualTranslation(normalizedLang, key);
    }

    // Offline-only: never call live machine translation for keyed UI.
    if (!LIVE_MACHINE_TRANSLATE) {
      return baseText;
    }

    const pendingKey = `${normalizedLang}:${key}`;
    if (!pendingTranslations.has(pendingKey)) {
      pendingTranslations.set(
        pendingKey,
        fetchTranslations(normalizedLang, [baseText])
          .then(([translated]) => {
            const resolved = translated || baseText;
            const nextCache = getCache(normalizedLang);
            nextCache[key] = resolved;
            saveCache(normalizedLang, nextCache);
            return resolved;
          })
          .catch(() => baseText)
          .finally(() => {
            pendingTranslations.delete(pendingKey);
          })
      );
    }

    return pendingTranslations.get(pendingKey);
  }

  async function syncLanguage(lang) {
    const myGen = ++syncGeneration;
    const normalizedLang = normalizeLang(lang);
    currentLang = normalizedLang;
    applying = true;

    const stillCurrent = () => myGen === syncGeneration && currentLang === normalizedLang;

    try {
      // Lazy-load non-EN dictionary packs before apply (not on EN critical path).
      if (normalizedLang !== "en") {
        await ensureDeferredLanguagePack(normalizedLang);
        if (!stillCurrent()) return;
      }

      mergeSharedTranslations();
      pruneDisconnectedEntries();
      restoreOriginals();
      if (!stillCurrent()) return;

      document.documentElement.lang = normalizedLang;
      persistLanguage(normalizedLang);
      syncSelectElements(Array.from(document.querySelectorAll(SELECT_SELECTOR)), normalizedLang);

      // Instant path: apply dictionary + cache for all keyed nodes first.
      applyKeyedEntriesFromDictionary(normalizedLang);
      applyDataKeyElements(normalizedLang);

      // Page helper: text-node-in-place for .translate (nav underline transitions).
      const pageSetLanguage = window.__pageSetLanguage;
      if (typeof pageSetLanguage === "function") {
        pageSetLanguage(normalizedLang);
        mergeSharedTranslations();
      }

      if (normalizedLang === "en") {
        // English is fully key-driven; no network path.
        return;
      }

      // Offline dictionary path only. Re-apply pack/cache hits for any remaining entries.
      // Do not scrape unkeyed body text or call live machine translation.
      if (!LIVE_MACHINE_TRANSLATE) {
        entries.forEach((entry) => {
          if (!entry || !entry.key) return;
          if (hasTranslation(normalizedLang, entry.key)) {
            applyEntryValue(entry, getManualTranslation(normalizedLang, entry.key));
            return;
          }
          const cache = getCache(normalizedLang);
          if (cache[entry.key]) {
            applyEntryValue(entry, cache[entry.key]);
          }
        });
        return;
      }

      // Legacy path (disabled): scrape + Google fill-in. Kept only if flag is re-enabled.
      scanPageContent();
      if (!stillCurrent()) return;

      const cache = getCache(normalizedLang);
      const pending = [];

      entries.forEach((entry) => {
        if (hasTranslation(normalizedLang, entry.key)) {
          applyEntryValue(entry, getManualTranslation(normalizedLang, entry.key));
          return;
        }

        if (cache[entry.key]) {
          applyEntryValue(entry, cache[entry.key]);
          return;
        }

        if (hasTranslation("en", entry.key)) {
          entry.original = getManualTranslation("en", entry.key);
        }

        pending.push(entry);
      });

      if (pending.length) {
        await translateAndCacheEntries(pending, normalizedLang, stillCurrent);
        if (!stillCurrent()) return;
        const nextCache = getCache(normalizedLang);
        pending.forEach((entry) => {
          applyEntryValue(entry, nextCache[entry.key] || entry.original);
        });
      }
    } finally {
      // Only the latest sync generation may clear the applying flag / emit events.
      if (myGen === syncGeneration) {
        applying = false;
        if (currentLang === normalizedLang) {
          window.dispatchEvent(new CustomEvent("i18n:languagechange", { detail: { language: normalizedLang } }));
        }
      }
    }
  }

  async function translateAndCacheEntries(inputEntries, lang, isCurrent) {
    const normalizedLang = normalizeLang(lang);
    if (normalizedLang === "en" || !inputEntries.length) return;

    const uniqueEntries = [];
    const seenKeys = new Set();

    inputEntries.forEach((entry) => {
      if (!entry || !entry.key || seenKeys.has(entry.key)) return;
      seenKeys.add(entry.key);
      uniqueEntries.push({ key: entry.key, original: entry.original });
    });

    // Larger batches + fewer sequential network round-trips (major nav lag fix)
    const chunkSize = 40;
    const cache = getCache(normalizedLang);
    for (let index = 0; index < uniqueEntries.length; index += chunkSize) {
      if (typeof isCurrent === "function" && !isCurrent()) return;

      const chunk = uniqueEntries.slice(index, index + chunkSize);

      try {
        const translated = await fetchTranslations(normalizedLang, chunk.map((entry) => entry.original));
        if (typeof isCurrent === "function" && !isCurrent()) return;
        translated.forEach((value, translatedIndex) => {
          const entry = chunk[translatedIndex];
          const resolved = value || entry.original;
          cache[entry.key] = resolved;
        });
        saveCache(normalizedLang, cache);
      } catch {
        for (const entry of chunk) {
          if (typeof isCurrent === "function" && !isCurrent()) return;
          try {
            const [single] = await fetchTranslations(normalizedLang, [entry.original]);
            if (typeof isCurrent === "function" && !isCurrent()) return;
            const resolved = single || entry.original;
            cache[entry.key] = resolved;
            saveCache(normalizedLang, cache);
          } catch {
            cache[entry.key] = entry.original;
            saveCache(normalizedLang, cache);
          }
        }
      }
    }
  }

  async function fetchTranslations(lang, texts) {
    if (!LIVE_MACHINE_TRANSLATE) {
      return texts.map((text) => text);
    }
    return Promise.all(
      texts.map(async (text) => {
        const params = new URLSearchParams({
          client: "gtx",
          sl: "en",
          tl: lang,
          dt: "t",
          q: text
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
