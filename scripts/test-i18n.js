/**
 * Automated i18n checks: EN resolution, corruption scan, fixture DOM apply.
 * Usage: node scripts/test-i18n.js
 * Exit 0 on pass, 1 on failure.
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const root = path.resolve(__dirname, "..");
const Core = require(path.join(root, "js/i18n-core.js"));

function loadPageEn(pageFile) {
  const code = fs.readFileSync(path.join(root, "js/page-translations", pageFile), "utf8");
  const sandbox = { window: {} };
  vm.runInNewContext(code, sandbox, { timeout: 3000 });
  return (sandbox.window.translations && sandbox.window.translations.en) || {};
}

function loadDeferredPack(lang) {
  const code = fs.readFileSync(path.join(root, "js/i18n/packs", `${lang}.js`), "utf8");
  const sandbox = { window: {} };
  vm.runInNewContext(code, sandbox, { timeout: 3000 });
  return (sandbox.window.__I18N_DEFERRED && sandbox.window.__I18N_DEFERRED[lang]) || {};
}

const failures = [];
function check(name, fn) {
  try {
    fn();
    console.log("PASS", name);
  } catch (err) {
    failures.push({ name, error: err.message || String(err) });
    console.error("FAIL", name, err.message || err);
  }
}

// --- 1) Homepage EN rules (prices, no corrupt prefixes, CTAs) ---
check("homepage EN rules", () => {
  const en = loadPageEn("index.js");
  const result = Core.validateEnglishDictionary(en, Core.HOMEPAGE_EN_RULES);
  assert.deepStrictEqual(result, [], JSON.stringify(result, null, 2));
});

// --- 2) resolveKey EN authoritative ---
check("resolveKey returns full EN hero pricing", () => {
  const en = loadPageEn("index.js");
  const dicts = { en };
  const value = Core.resolveKey(dicts, "en", "index.hero_subline", "");
  assert.ok(value.includes("$49"), value);
  assert.ok(value.includes("$99"), value);
  assert.ok(value.includes("$89"), value);
  assert.ok(!Core.hasCorruptCheckmarkPrefix(value), value);
});

check("resolveKey EN prices for services", () => {
  const en = loadPageEn("index.js");
  const dicts = { en };
  assert.ok(Core.resolveKey(dicts, "en", "index.svc1_price", "").includes("$49"));
  assert.ok(Core.resolveKey(dicts, "en", "index.svc2_price1val", "").includes("$49"));
  assert.ok(Core.resolveKey(dicts, "en", "index.svc2_price2val", "").includes("$99"));
  // Brand standard §3: say "free", never "$0.00".
  const sampleCta = Core.resolveKey(dicts, "en", "btn_about", "");
  assert.ok(sampleCta.includes("free") && !sampleCta.includes("$0.00"), sampleCta);
});

check("resolveKey non-EN falls back to EN then pack", () => {
  const en = loadPageEn("index.js");
  const fr = loadDeferredPack("fr");
  const dicts = { en, fr };
  // If FR has a key use it; otherwise EN
  const key = "index.hero_subline";
  const resolved = Core.resolveKey(dicts, "fr", key, "fallback");
  if (fr[key]) {
    assert.strictEqual(resolved, fr[key]);
  } else {
    assert.strictEqual(resolved, en[key]);
  }
});

// --- 3) Full EN dict corruption scan across page packs ---
check("no corrupt checkmark prefixes in any page EN pack", () => {
  const dir = path.join(root, "js/page-translations");
  const allHits = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".js"))) {
    const en = loadPageEn(file);
    const hits = Core.scanCorruptCheckmarkPrefixes(en);
    hits.forEach((h) => allHits.push({ file, ...h }));
  }
  assert.strictEqual(allHits.length, 0, JSON.stringify(allHits, null, 2));
});

// --- 4) Fixture DOM apply (minimal jsdom-like using linkedom or manual) ---
check("applyKeysToRoot applies dictionary to data-key fixture", () => {
  // Minimal DOM shim
  class FakeNode {
    constructor() {
      this.childNodes = [];
      this.children = [];
      this.attributes = new Map();
      this.nodeType = 1;
    }
    hasAttribute(name) {
      return this.attributes.has(name);
    }
    getAttribute(name) {
      return this.attributes.has(name) ? this.attributes.get(name) : null;
    }
    setAttribute(name, value) {
      this.attributes.set(name, String(value));
    }
    querySelectorAll(sel) {
      if (sel !== "[data-key]") return [];
      const out = [];
      const walk = (n) => {
        if (n.hasAttribute && n.hasAttribute("data-key")) out.push(n);
        (n.childNodes || []).forEach(walk);
      };
      walk(this);
      return out;
    }
  }

  class FakeElement extends FakeNode {
    constructor(tag) {
      super();
      this.tagName = String(tag || "DIV").toUpperCase();
      this._text = "";
      this._html = "";
    }
    get textContent() {
      return this._text;
    }
    set textContent(v) {
      this._text = String(v);
      this._html = String(v);
    }
    get innerHTML() {
      return this._html;
    }
    set innerHTML(v) {
      this._html = String(v);
      this._text = String(v).replace(/<[^>]+>/g, "");
    }
  }

  const root = new FakeElement("div");
  const price = new FakeElement("div");
  price.setAttribute("data-key", "index.svc1_price");
  price.textContent = "WRONG";
  root.childNodes.push(price);

  const hero = new FakeElement("p");
  hero.setAttribute("data-key", "index.hero_subline");
  hero.textContent = "broken";
  root.childNodes.push(hero);

  const en = loadPageEn("index.js");
  const result = Core.applyKeysToRoot(root, { en }, "en", { useDomFallback: false });
  assert.ok(result.applied >= 2, JSON.stringify(result));
  assert.ok(price.textContent.includes("$49"), price.textContent);
  assert.ok(hero.textContent.includes("$99"), hero.textContent);
});

// --- 5) EN-only page packs (no inline fr/es/de/it objects on critical path) ---
check("page-translation files are EN-only on critical path", () => {
  const dir = path.join(root, "js/page-translations");
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".js"))) {
    const code = fs.readFileSync(path.join(dir, file), "utf8");
    assert.ok(
      code.includes("EN only on critical path") || code.includes("window.translations.en"),
      `${file} should assign EN only`
    );
    // Should not define full multi-lang blocks like translations.fr = large objects inline
    // Deferred packs are separate files
    assert.ok(!/window\.translations\s*=\s*\{\s*en\s*:/.test(code) || code.includes("const en ="), file);
  }
  for (const lang of ["fr", "es", "de", "it"]) {
    const packPath = path.join(root, "js/i18n/packs", `${lang}.js`);
    assert.ok(fs.existsSync(packPath), `missing deferred pack ${lang}`);
    const pack = loadDeferredPack(lang);
    assert.ok(Object.keys(pack).length > 0, `${lang} pack empty`);
  }
});

// --- 6) Cache prefix bump documented in translations.js ---
check("i18n cache key is v4+", () => {
  const code = fs.readFileSync(path.join(root, "js/translations.js"), "utf8");
  assert.ok(code.includes("i18n_key_cache_v4_"), "expected cache v4 prefix");
  assert.ok(code.includes("ensureDeferredLanguagePack"), "expected deferred pack loader");
  assert.ok(code.includes("applyKeyedEntriesFromDictionary") || code.includes("applyDataKeyElements"), "expected key apply path");
});

// --- 7) index.html script order ---
check("index.html loads core before translations.js", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const coreIdx = html.indexOf("js/i18n-core.js");
  const pageIdx = html.indexOf("js/page-translations/index.js");
  const tIdx = html.indexOf("js/translations.js");
  assert.ok(coreIdx > 0 && pageIdx > 0 && tIdx > 0, "missing scripts");
  assert.ok(pageIdx < coreIdx || pageIdx < tIdx, "page pack should load");
  assert.ok(coreIdx < tIdx, "i18n-core must load before translations.js");
});

// --- 8) Full offline pack coverage for public EN keys ---
check("every public EN key has non-empty FR/ES/DE/IT offline pack entry", () => {
  const inv = require(path.join(root, "scripts/lib/i18n-inventory.js"));
  const { en } = inv.collectPublicEnglishDictionary();
  const enKeys = Object.keys(en);
  assert.ok(enKeys.length > 100, `expected substantial EN dict, got ${enKeys.length}`);
  for (const lang of inv.LANGS) {
    const combined = inv.combinedOfflineLang(lang);
    const missing = enKeys.filter((k) => !combined[k] || !String(combined[k]).trim());
    assert.strictEqual(
      missing.length,
      0,
      `${lang} missing ${missing.length} keys e.g. ${missing.slice(0, 8).join(", ")}`,
    );
  }
});

// --- 8b) Public HTML data-key attributes must exist in EN page dictionaries ---
check("public HTML data-key values are present in EN dictionaries", () => {
  const inv = require(path.join(root, "scripts/lib/i18n-inventory.js"));
  const missing = inv.findHtmlDataKeysMissingEnDict();
  assert.strictEqual(
    missing.length,
    0,
    `HTML data-keys missing EN dict: ${missing
      .slice(0, 12)
      .map((m) => `${m.key}@${m.source}`)
      .join(", ")}`,
  );
  // Explicit skeptic regressions
  const shared = inv.loadSharedTranslations();
  const privacy = inv.loadPageEn("privacy-policy.js");
  const tos = inv.loadPageEn("terms-of-service.js");
  const en = { ...shared.en, ...privacy, ...tos };
  for (const key of [
    "privacy.retention_p2",
    "privacy.transfer_p1",
    "privacy.transfer_p2",
    "privacy.children_p1",
    "tos.s3_li4",
    "tos.s4_2_intl",
    "tos.s5_p5",
    "tos.s7_3_p2",
  ]) {
    assert.ok(en[key] && String(en[key]).trim(), `missing EN for ${key}`);
  }
});

// --- 9) resolveKey hits pack values for non-EN (not silent EN-only for covered keys) ---
check("resolveKey returns pack FR/ES for covered homepage keys", () => {
  const inv = require(path.join(root, "scripts/lib/i18n-inventory.js"));
  const { en } = inv.collectPublicEnglishDictionary();
  const keys = ["index.hero_subline", "nav_home", "footer_privacy", "faq_btn"].filter((k) => en[k]);
  assert.ok(keys.length >= 3, "sample keys present");
  for (const lang of ["fr", "es"]) {
    const pack = inv.combinedOfflineLang(lang);
    const dicts = { en, [lang]: pack };
    for (const key of keys) {
      const resolved = Core.resolveKey(dicts, lang, key, "");
      assert.ok(pack[key], `pack missing ${lang} ${key}`);
      assert.strictEqual(resolved, pack[key], `${lang} ${key}`);
      // Prefer real translation when EN and pack differ; allow identical brand tokens
      if (en[key] !== pack[key]) {
        assert.notStrictEqual(resolved, en[key], `${lang} ${key} should not be EN when pack differs`);
      }
    }
  }
});

// --- 10) Live Google path is hard-disabled by default ---
check("LIVE_MACHINE_TRANSLATE is false and offline path is gated", () => {
  const code = fs.readFileSync(path.join(root, "js/translations.js"), "utf8");
  assert.ok(/LIVE_MACHINE_TRANSLATE\s*=\s*false/.test(code), "flag must default false");
  assert.ok(
    code.includes("Offline dictionary path only") || /if\s*\(\s*!LIVE_MACHINE_TRANSLATE\s*\)/.test(code),
    "offline gate required",
  );
  // fetchTranslations must short-circuit when disabled
  assert.ok(
    /if\s*\(\s*!LIVE_MACHINE_TRANSLATE\s*\)\s*\{[\s\S]*?return texts\.map/.test(code)
      || /if\s*\(\s*!LIVE_MACHINE_TRANSLATE\s*\)\s*\{[\s\S]*?return baseText/.test(code),
    "fetch/resolve must no-op network when disabled",
  );
});

// --- 11) High-traffic pages still wire i18n scripts ---
check("high-traffic public pages load i18n scripts", () => {
  for (const page of ["index.html", "mixing-mastering.html", "about.html", "faq.html"]) {
    const html = fs.readFileSync(path.join(root, page), "utf8");
    assert.ok(html.includes("translations.js"), `${page} missing translations.js`);
    assert.ok(html.includes("i18n-core.js") || html.includes("public-language.js"), `${page} missing i18n helpers`);
  }
});

if (failures.length) {
  console.error("\n" + failures.length + " failure(s)");
  process.exit(1);
}
console.log("\nAll i18n tests passed.");
process.exit(0);
