/**
 * Build offline FR/ES/DE/IT packs covering every public EN key.
 * Uses existing pack + SHARED translations first; fills gaps via a one-time
 * machine-translate build step (not used at runtime).
 *
 * Usage:
 *   node scripts/fill-i18n-packs.js
 *   node scripts/fill-i18n-packs.js --dry-run
 *
 * Cache: scripts/.i18n-mt-cache.json (gitignored preferred)
 */
const fs = require("fs");
const path = require("path");
const https = require("https");
const {
  LANGS,
  collectPublicEnglishDictionary,
  loadPack,
  loadSharedTranslations,
  writePackFile,
  ROOT,
} = require("./lib/i18n-inventory");

const CACHE_PATH = path.join(ROOT, "scripts", ".i18n-mt-cache.json");
const dryRun = process.argv.includes("--dry-run");
const CONCURRENCY = 6;
const DELAY_MS = 40;

function loadCache() {
  try {
    return JSON.parse(fs.readFileSync(CACHE_PATH, "utf8"));
  } catch {
    return {};
  }
}

function saveCache(cache) {
  fs.writeFileSync(CACHE_PATH, JSON.stringify(cache, null, 0), "utf8");
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function translateOnce(text, lang) {
  return new Promise((resolve, reject) => {
    const params = new URLSearchParams({
      client: "gtx",
      sl: "en",
      tl: lang,
      dt: "t",
      q: text,
    });
    const url = `https://translate.googleapis.com/translate_a/single?${params.toString()}`;
    const req = https.get(url, { timeout: 20000 }, (res) => {
      let data = "";
      res.on("data", (c) => (data += c));
      res.on("end", () => {
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode}`));
          return;
        }
        try {
          const payload = JSON.parse(data);
          const rows = Array.isArray(payload) && Array.isArray(payload[0]) ? payload[0] : [];
          const out = rows
            .map((row) => (Array.isArray(row) && row[0] ? row[0] : ""))
            .join("");
          resolve(out || text);
        } catch (e) {
          reject(e);
        }
      });
    });
    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("timeout"));
    });
  });
}

async function mapPool(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const i = next;
      next += 1;
      results[i] = await worker(items[i], i);
    }
  }
  const runners = [];
  for (let n = 0; n < Math.min(limit, items.length); n += 1) {
    runners.push(run());
  }
  await Promise.all(runners);
  return results;
}

async function main() {
  const { en } = collectPublicEnglishDictionary();
  const shared = loadSharedTranslations();
  const cache = loadCache();
  let cacheHits = 0;
  let networkCalls = 0;
  let failures = 0;

  console.log(`EN public keys: ${Object.keys(en).length}`);

  for (const lang of LANGS) {
    const existing = { ...(shared[lang] || {}), ...loadPack(lang) };
    const pack = { ...existing };
    const missingKeys = Object.keys(en).filter((k) => !pack[k] || !String(pack[k]).trim());

    // Dedupe by English source text to cut network calls
    const textToKeys = new Map();
    for (const key of missingKeys) {
      const text = String(en[key] || "").trim();
      if (!text) continue;
      if (!textToKeys.has(text)) textToKeys.set(text, []);
      textToKeys.get(text).push(key);
    }

    const uniqueTexts = [...textToKeys.keys()];
    console.log(
      `${lang}: have ${Object.keys(existing).length}, missing keys ${missingKeys.length}, unique texts ${uniqueTexts.length}`,
    );

    if (dryRun) continue;

    const translatedByText = new Map();
    await mapPool(uniqueTexts, CONCURRENCY, async (text) => {
      const cacheKey = `${lang}::${text}`;
      if (cache[cacheKey] && String(cache[cacheKey]).trim()) {
        cacheHits += 1;
        translatedByText.set(text, cache[cacheKey]);
        return;
      }
      // Skip pure numbers / short tokens that don't need translation
      if (/^[\d\s$€£.,%+/−–—\-–:|]+$/.test(text) || text.length <= 1) {
        translatedByText.set(text, text);
        cache[cacheKey] = text;
        return;
      }
      try {
        await sleep(DELAY_MS);
        const out = await translateOnce(text, lang);
        networkCalls += 1;
        const resolved = String(out || text).trim() || text;
        cache[cacheKey] = resolved;
        translatedByText.set(text, resolved);
      } catch (err) {
        failures += 1;
        console.warn(`  translate fail ${lang}: ${err.message} — using EN for chunk`);
        translatedByText.set(text, text);
        cache[cacheKey] = text;
      }
    });

    for (const [text, keys] of textToKeys) {
      const value = translatedByText.get(text) || text;
      for (const key of keys) {
        pack[key] = value;
      }
    }

    // Ensure every EN key is present (even if EN copy)
    for (const [key, value] of Object.entries(en)) {
      if (!pack[key] || !String(pack[key]).trim()) {
        pack[key] = value;
      }
    }

    const count = writePackFile(lang, pack);
    console.log(`  wrote pack ${lang}: ${count} keys`);
    saveCache(cache);
  }

  console.log(
    JSON.stringify(
      { dryRun, cacheHits, networkCalls, failures, enKeys: Object.keys(en).length },
      null,
      2,
    ),
  );
  if (failures > Object.keys(en).length) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
