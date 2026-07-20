/**
 * Static scan of EN dictionaries for corruption / empty product keys.
 * Usage: node scripts/scan-i18n-dicts.js
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const Core = require(path.join(__dirname, "..", "js/i18n-core.js"));

const root = path.resolve(__dirname, "..");
const dir = path.join(root, "js/page-translations");
const lines = [];
let corruptCount = 0;
let emptyPriceRisk = 0;

lines.push("i18n EN dictionary scan");
lines.push("date: " + new Date().toISOString());
lines.push("");

for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".js")).sort()) {
  const code = fs.readFileSync(path.join(dir, file), "utf8");
  const sandbox = { window: {} };
  try {
    vm.runInNewContext(code, sandbox, { timeout: 3000 });
  } catch (e) {
    lines.push(`ERROR ${file}: ${e.message}`);
    continue;
  }
  const en = (sandbox.window.translations && sandbox.window.translations.en) || {};
  const corrupt = Core.scanCorruptCheckmarkPrefixes(en);
  corruptCount += corrupt.length;

  // Empty or missing price-like keys
  const priceKeys = Object.keys(en).filter((k) => /price|pricing|hero_subline/i.test(k));
  const badPrices = priceKeys.filter((k) => {
    const v = String(en[k] || "");
    return !v.trim() || (/\bprice\b/i.test(k) && !/\$|\d/.test(v));
  });
  emptyPriceRisk += badPrices.length;

  lines.push(`## ${file} (keys=${Object.keys(en).length})`);
  if (corrupt.length) {
    corrupt.forEach((h) => lines.push(`  CORRUPT ${h.key}: ${JSON.stringify(h.value)}`));
  } else {
    lines.push("  corrupt_checkmark: 0");
  }
  if (badPrices.length) {
    badPrices.forEach((k) => lines.push(`  BAD_PRICE ${k}: ${JSON.stringify(en[k])}`));
  } else {
    lines.push("  price_keys_ok: " + priceKeys.length);
  }
  lines.push("");
}

// Homepage sample
const indexEn = (() => {
  const s = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(dir, "index.js"), "utf8"), s);
  return s.window.translations.en;
})();
const ruleFails = Core.validateEnglishDictionary(indexEn, Core.HOMEPAGE_EN_RULES);
lines.push("## homepage rules");
lines.push(ruleFails.length ? JSON.stringify(ruleFails, null, 2) : "  ok");
lines.push("");
lines.push(`TOTAL_CORRUPT=${corruptCount}`);
lines.push(`TOTAL_BAD_PRICE=${emptyPriceRisk}`);
lines.push(corruptCount === 0 && emptyPriceRisk === 0 && ruleFails.length === 0 ? "SCAN_RESULT=PASS" : "SCAN_RESULT=FAIL");

const out = lines.join("\n");
console.log(out);
process.exit(corruptCount === 0 && emptyPriceRisk === 0 && ruleFails.length === 0 ? 0 : 1);
