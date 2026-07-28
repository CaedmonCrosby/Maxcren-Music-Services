/**
 * Assert every public EN key has a non-empty offline FR/ES/DE/IT translation
 * (pack file + SHARED_TRANSLATIONS combined).
 *
 * Usage: node scripts/check-i18n-coverage.js
 * Exit 0 on pass, 1 on gaps.
 */
const fs = require("fs");
const path = require("path");
const {
  LANGS,
  collectPublicEnglishDictionary,
  findHtmlDataKeysMissingEnDict,
  combinedOfflineLang,
  loadPack,
  ROOT,
} = require("./lib/i18n-inventory");
const Core = require(path.join(ROOT, "js", "i18n-core.js"));

const lines = [];
function log(s) {
  lines.push(s);
  console.log(s);
}

const { en, bySource, htmlKeys, htmlOnlyKeys } = collectPublicEnglishDictionary();
const enKeys = Object.keys(en).sort();
const htmlMissingEn = findHtmlDataKeysMissingEnDict();
log("i18n key coverage report");
log(`date: ${new Date().toISOString()}`);
log(`EN public keys (dicts + HTML seeds): ${enKeys.length}`);
log(`public HTML data-key count: ${htmlKeys ? htmlKeys.size : 0}`);
log(`HTML data-keys missing EN page-dict (before HTML seed fill): ${htmlMissingEn.length}`);
if (htmlMissingEn.length) {
  htmlMissingEn.slice(0, 40).forEach((row) => {
    log(`  HTML_MISSING_EN ${row.key} (${row.source}) htmlText=${row.hasHtmlText}`);
  });
  if (htmlMissingEn.length > 40) log(`  ... +${htmlMissingEn.length - 40} more`);
}
if (htmlOnlyKeys && htmlOnlyKeys.length) {
  log(`HTML-only keys seeded into EN inventory: ${htmlOnlyKeys.length}`);
}
log("");

let totalMissing = 0;
const report = {};

for (const lang of LANGS) {
  const combined = combinedOfflineLang(lang);
  const packOnly = loadPack(lang);
  const missing = enKeys.filter((k) => !combined[k] || !String(combined[k]).trim());
  const emptyInPack = enKeys.filter((k) => packOnly[k] != null && !String(packOnly[k]).trim());
  totalMissing += missing.length;
  report[lang] = {
    packKeys: Object.keys(packOnly).length,
    combinedKeys: Object.keys(combined).length,
    missing: missing.length,
    missingSample: missing.slice(0, 15),
  };
  log(`## ${lang}`);
  log(`  pack keys: ${report[lang].packKeys}`);
  log(`  combined (pack+shared): ${report[lang].combinedKeys}`);
  log(`  missing vs EN: ${missing.length}`);
  if (missing.length) {
    missing.slice(0, 25).forEach((k) => {
      log(`  MISSING ${k} (from ${bySource[k] || "?"})`);
    });
    if (missing.length > 25) log(`  ... +${missing.length - 25} more`);
  }
  if (emptyInPack.length) {
    log(`  empty pack values: ${emptyInPack.length}`);
  }
  log("");
}

// Spot-check resolve path: pack hit for sample keys
const sampleKeys = [
  "index.hero_subline",
  "nav_home",
  "footer_privacy",
  "about.hero_title",
  "faq_btn",
].filter((k) => en[k]);

log("## resolveKey sample (must hit non-EN pack when present)");
let resolveFails = 0;
for (const lang of LANGS) {
  const dicts = { en, [lang]: combinedOfflineLang(lang) };
  for (const key of sampleKeys) {
    const resolved = Core.resolveKey(dicts, lang, key, "");
    const packVal = dicts[lang][key];
    if (packVal && resolved !== packVal) {
      log(`  FAIL ${lang} ${key}: resolved !== pack`);
      resolveFails += 1;
    } else if (packVal && resolved === packVal) {
      log(`  OK ${lang} ${key}: pack hit`);
    } else if (!packVal) {
      log(`  SKIP ${lang} ${key}: no pack value`);
    }
  }
}

log("");
log(`TOTAL_MISSING=${totalMissing}`);
log(`HTML_DATAKEY_MISSING_EN_DICT=${htmlMissingEn.length}`);
log(`RESOLVE_FAILS=${resolveFails}`);
// Fail if packs miss EN keys OR public HTML data-keys lack an EN dictionary entry
// (HTML seed alone is not enough for pass — page-translations must own the key).
const pass = totalMissing === 0 && resolveFails === 0 && htmlMissingEn.length === 0;
log(pass ? "COVERAGE_RESULT=PASS" : "COVERAGE_RESULT=FAIL");

const outPath = process.env.I18N_COVERAGE_OUT || "";
if (outPath) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, lines.join("\n") + "\n", "utf8");
}

process.exit(pass ? 0 : 1);
