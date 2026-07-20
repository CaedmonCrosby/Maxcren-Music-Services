const fs = require("fs");
const path = require("path");
const vm = require("vm");

const dir = "js/page-translations";
const outDir = "js/i18n/packs";
fs.mkdirSync(outDir, { recursive: true });

const langs = ["fr", "es", "de", "it"];
const deferred = { fr: {}, es: {}, de: {}, it: {} };
const enOnlyFiles = [];

for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".js"))) {
  const code = fs.readFileSync(path.join(dir, file), "utf8");
  const sandbox = { window: {} };
  try {
    vm.runInNewContext(code, sandbox, { timeout: 3000 });
  } catch (e) {
    console.error("skip", file, e.message);
    continue;
  }
  const t = sandbox.window.translations || {};
  const en = t.en || {};
  for (const lang of langs) {
    Object.assign(deferred[lang], t[lang] || {});
  }
  // Rewrite page file to EN-only + deferred stub metadata
  const pageName = file.replace(/\\.js$/, "");
  const enJson = JSON.stringify(en, null, 2);
  const out = `// Auto-shaped for key-based i18n: EN only on critical path.
// Non-EN packs live in /js/i18n/packs/{lang}.js and load on demand.
(function () {
  const en = ${enJson};
  window.translations = window.translations || {};
  window.translations.en = Object.assign({}, window.translations.en || {}, en);
  window.__I18N_PAGE = ${JSON.stringify(pageName)};
})();
`;
  fs.writeFileSync(path.join(dir, file), out, "utf8");
  enOnlyFiles.push(file);
  console.log("en-only", file, "keys", Object.keys(en).length);
}

for (const lang of langs) {
  const keys = Object.keys(deferred[lang]);
  const body = JSON.stringify(deferred[lang], null, 2);
  const out = `// Deferred language pack: ${lang}
// Loaded only when user selects this language (or saved preference).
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
  fs.writeFileSync(path.join(outDir, lang + ".js"), out, "utf8");
  console.log("pack", lang, "keys", keys.length);
}

console.log("done", enOnlyFiles.length, "page files");
