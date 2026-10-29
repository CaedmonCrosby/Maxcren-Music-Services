/**
 * Sticky form memory for logged-in clients.
 * Restores identity/contact fields from:
 *  1) last local save for this form + user
 *  2) most recent matching service_request description
 * Never overwrites fields the user already typed.
 * Skips project-specific fields (titles, files, signatures, one-off notes).
 */
(function initFormMemory(global) {
  "use strict";

  const STORAGE_PREFIX = "maxcren-form-memory-v1";

  // Fields that change every project — do not restore
  const SKIP_ALWAYS = new Set([
    "song-title",
    "title",
    "work-title",
    "file-upload",
    "audio-files",
    "signature",
    "message",
    "reference-notes",
    "year-of-creation",
    "first-publication-date",
    "ownership-confirm",
    "terms-confirm",
    "agent-authorize",
    "contact-accuracy-confirm",
    "reuse-details-confirm",
    "undisclosed-claims-confirm",
    "admin-assistance-confirm",
    "certification-confirm",
    "deposit-exact-confirm",
    "claimant-legal-name",
    "claimant-street",
    "claimant-city",
    "claimant-region",
    "claimant-postal",
    "claimant-country",
    "claimant-is-author",
    "rights-transfer-statement",
    "work-for-hire-party",
    "preexisting-material",
    "previously-registered",
    "prior-registration-number",
    "author-name",
    "author-citizenship",
    "author-contribution",
    "author-ownership-percent",
    "bundle",
  ]);

  function getConfig() {
    const runtime = global.__SUPABASE_CONFIG__ || {};
    return {
      url: String(runtime.url || global.__SUPABASE_URL__ || "").trim(),
      anonKey: String(runtime.anonKey || global.__SUPABASE_ANON_KEY__ || "").trim(),
    };
  }

  function createClient() {
    const sbLib = global.supabase;
    const config = getConfig();
    if (!sbLib?.createClient || !config.url || !config.anonKey) return null;
    return sbLib.createClient(config.url, config.anonKey);
  }

  function storageKey(formName, userId) {
    return `${STORAGE_PREFIX}:${formName}:${userId || "anon"}`;
  }

  function isSkippableField(el, extraSkip) {
    if (!el || !el.name && !el.id) return true;
    const key = String(el.name || el.id || "");
    if (SKIP_ALWAYS.has(key)) return true;
    if (extraSkip && extraSkip.has(key)) return true;
    if (el.type === "file" || el.type === "hidden") return true;
    if (el.type === "password") return true;
    if (el.tagName === "TEXTAREA" && /note|message|title|link/i.test(key) && key !== "reference-artists") {
      // keep reference-artists; skip freeform project notes
      if (key === "message" || key === "reference-notes") return true;
    }
    return false;
  }

  function readStickyFields(form, extraSkip) {
    if (!form) return {};
    const data = {};
    const elements = form.querySelectorAll("input, select, textarea");
    elements.forEach((el) => {
      if (isSkippableField(el, extraSkip)) return;
      const key = el.name || el.id;
      if (!key) return;
      if (el.type === "checkbox" || el.type === "radio") {
        if (el.checked) data[key] = el.type === "checkbox" ? true : el.value;
        return;
      }
      const value = String(el.value || "").trim();
      if (value) data[key] = value;
    });
    return data;
  }

  function applyStickyFields(form, data, extraSkip) {
    if (!form || !data || typeof data !== "object") return 0;
    let filled = 0;
    Object.entries(data).forEach(([key, value]) => {
      if (SKIP_ALWAYS.has(key) || (extraSkip && extraSkip.has(key)) || value == null || value === "") return;
      const el = form.elements?.namedItem?.(key)
        || form.querySelector(`[name="${CSS.escape(key)}"]`)
        || document.getElementById(key);
      if (!el || isSkippableField(el, extraSkip)) return;

      if (el.type === "checkbox") {
        if (!el.checked && value === true) {
          el.checked = true;
          filled += 1;
          el.dispatchEvent(new Event("change", { bubbles: true }));
        }
        return;
      }

      if (el.type === "radio") {
        const radio = form.querySelector(`input[type="radio"][name="${CSS.escape(key)}"][value="${CSS.escape(String(value))}"]`);
        if (radio && !radio.checked) {
          radio.checked = true;
          filled += 1;
          radio.dispatchEvent(new Event("change", { bubbles: true }));
        }
        return;
      }

      if (!String(el.value || "").trim()) {
        el.value = String(value);
        filled += 1;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
    return filled;
  }

  function saveLocal(formName, userId, data) {
    try {
      localStorage.setItem(storageKey(formName, userId), JSON.stringify({
        saved_at: new Date().toISOString(),
        data,
      }));
    } catch (_) { /* quota / private mode */ }
  }

  function loadLocal(formName, userId) {
    try {
      const raw = localStorage.getItem(storageKey(formName, userId));
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed?.data && typeof parsed.data === "object" ? parsed.data : null;
    } catch (_) {
      return null;
    }
  }

  function parseDescriptionMap(description) {
    const map = {};
    String(description || "").split(/\r?\n/).forEach((line) => {
      const idx = line.indexOf(":");
      if (idx <= 0) return;
      const label = line.slice(0, idx).trim().toLowerCase();
      const value = line.slice(idx + 1).trim();
      if (!value || value === "Not provided" || value === "None") return;
      map[label] = value;
    });
    return map;
  }

  function mapDescriptionToMixingFields(description) {
    const d = parseDescriptionMap(description);
    const out = {};
    if (d["contact email"]) out.email = d["contact email"];
    if (d["artist name"]) out["artist-name"] = d["artist name"];
    if (d["reference artists"]) out["reference-artists"] = d["reference artists"];
    if (d["selected plan"]) out["selected-plan"] = d["selected plan"];
    // song count is semi-sticky; only apply if clearly numeric
    const count = d["song count"] || "";
    const n = count.match(/^(\d+)/);
    if (n) out["track-count"] = n[1] === "6" ? "6plus" : n[1];
    return out;
  }

  function mapDescriptionToCopyrightFields(description) {
    const d = parseDescriptionMap(description);
    const out = {};
    if (d["contact email"] || d.email) out.email = d["contact email"] || d.email;
    if (d["full name"] || d.name) out.fullname = d["full name"] || d.name;
    if (d["artist name"]) out["artist-name"] = d["artist name"];
    if (d.phone) out.phone = d.phone;
    if (d.country) out["client-country"] = d.country;
    if (d.street || d.address) out["client-street"] = d.street || d.address;
    if (d.city) out["client-city"] = d.city;
    if (d.state) out["client-state"] = d.state;
    if (d.province) out["client-province"] = d.province;
    if (d.zip || d["postal code"]) out["client-zip"] = d.zip || d["postal code"];
    return out;
  }

  async function loadFromLastRequest(client, userId, category) {
    if (!client || !userId) return null;
    try {
      const { data, error } = await client
        .from("service_requests")
        .select("description, title, created_at")
        .eq("user_id", userId)
        .eq("category", category)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error || !data) return null;
      if (category === "mixing" || category === "mastering") {
        return mapDescriptionToMixingFields(data.description);
      }
      if (category === "copyright") {
        return mapDescriptionToCopyrightFields(data.description);
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  async function hydrateForm(options = {}) {
    const form = typeof options.form === "string"
      ? document.querySelector(options.form)
      : options.form;
    if (!form) return { filled: 0 };

    const formName = String(options.formName || form.getAttribute("name") || form.id || "form");
    const category = String(options.category || "").trim();
    // Per-form fields that must never carry over (e.g. per-song details)
    const extraSkip = new Set(options.skipFields || []);
    const client = createClient();
    let userId = "";
    let userEmail = "";
    let metaName = "";

    if (client) {
      try {
        const { data: { user } } = await client.auth.getUser();
        if (user) {
          userId = user.id;
          userEmail = user.email || "";
          metaName = user.user_metadata?.full_name || user.user_metadata?.name || "";
        }
      } catch (_) { /* guest */ }
    }

    // Guests: still allow same-browser sticky save, but prefer logged-in key
    const local = loadLocal(formName, userId || "browser");
    let fromRequest = null;
    if (client && userId && category) {
      fromRequest = await loadFromLastRequest(client, userId, category);
    }

    // Profile baseline
    const profileData = {};
    if (userEmail) profileData.email = userEmail;
    if (metaName) {
      profileData.fullname = metaName;
      profileData["artist-name"] = metaName;
      profileData["full-name"] = metaName;
      profileData.name = metaName;
    }
    if (client && userId) {
      try {
        const { data: profile } = await client
          .from("profiles")
          .select("full_name, username")
          .eq("id", userId)
          .maybeSingle();
        if (profile?.full_name) {
          profileData.fullname = profile.full_name;
          profileData["artist-name"] = profile.full_name;
          profileData["full-name"] = profile.full_name;
          profileData.name = profile.full_name;
        }
      } catch (_) { /* ignore */ }
    }

    // Priority: local sticky (most recent intent) > last request > profile
    const merged = { ...profileData, ...(fromRequest || {}), ...(local || {}) };
    extraSkip.forEach((key) => { delete merged[key]; });
    const hasSaved = Object.values(merged).some((v) => v != null && String(v).trim() !== "");
    const t = (k, f) => (global.i18n && global.i18n.t && global.i18n.t(k, f)) || f;
    const fill = () => {
      const filled = applyStickyFields(form, merged, extraSkip);
      if (typeof options.onFilled === "function") {
        options.onFilled({ filled, userId, data: merged });
      }
      return filled;
    };
    if (hasSaved && !form.querySelector(".form-memory-prompt")) {
      const box = document.createElement("div");
      box.className = "form-memory-prompt";
      box.setAttribute("role", "region");
      box.setAttribute("aria-label", t("form_memory_prompt", "Use your details from last time?"));
      const msg = document.createElement("p");
      msg.textContent = t("form_memory_prompt", "Use your details from last time?");
      const actions = document.createElement("div");
      actions.className = "form-memory-actions";
      const yes = document.createElement("button");
      yes.type = "button";
      yes.className = "form-memory-fill";
      yes.textContent = t("form_memory_fill", "Fill them in");
      const no = document.createElement("button");
      no.type = "button";
      no.className = "form-memory-fresh";
      no.textContent = t("form_memory_fresh", "Start fresh");
      yes.addEventListener("click", () => { fill(); box.remove(); });
      no.addEventListener("click", () => { box.remove(); });
      actions.append(yes, no);
      box.append(msg, actions);
      form.insertBefore(box, form.firstChild);
    }

    // Keep saving as they type
    const persist = () => {
      const data = readStickyFields(form, extraSkip);
      saveLocal(formName, userId || "browser", data);
    };
    form.addEventListener("change", persist);
    form.addEventListener("blur", (e) => {
      if (e.target && (e.target.matches("input, select, textarea"))) persist();
    }, true);

    // Also save on successful submit if caller tags it
    form.addEventListener("submit", () => {
      persist();
    });

    return { filled: 0, pending: hasSaved, userId, data: merged };
  }

  global.MaxcrenFormMemory = {
    hydrateForm,
    saveLocal,
    readStickyFields,
    applyStickyFields,
  };
})(typeof window !== "undefined" ? window : globalThis);
