/**
 * Sync HTML data-key attributes into js/page-translations/*.js English dictionaries.
 * Usage: node scripts/sync-translation-keys.js
 *
 * - Reads mapped HTML pages
 * - Extracts data-key + visible English text / placeholder / aria-label / title
 * - Merges missing EN keys into the matching page translation file
 * - Does not overwrite existing non-empty EN values
 */
const fs = require("fs");
const path = require("path");

const PAGE_MAP = {
  "index.html": "index.js",
  "about.html": "about.js",
  "copyright.html": "copyright.js",
  "mixing-mastering.html": "mixing-mastering.js",
  "404.html": "404.js",
  "FAQ.html": "faq.js",
  "auth.html": "auth.js",
  "payment.html": "payment.js",
  "privacy-policy.html": "privacy-policy.js",
  "terms-of-service.html": "terms-of-service.js",
  "dashboard.html": "dashboard.js",
  "account-settings.html": "account-settings.js",
};

const LANGS = ["en", "fr", "es", "de", "it"];

function extractKeyedStrings(html) {
  const map = new Map();
  const attrRegex =
    /data-key=["']([^"']+)["']([^>]*)>([\s\S]*?)<\/[a-zA-Z0-9-]+>/g;
  let match;
  while ((match = attrRegex.exec(html))) {
    const key = match[1];
    const attrs = match[2] || "";
    let inner = match[3] || "";
    // Prefer placeholder/aria-label/title for inputs
    const placeholder = (attrs.match(/placeholder=["']([^"']*)["']/) || [])[1];
    const aria = (attrs.match(/aria-label=["']([^"']*)["']/) || [])[1];
    const title = (attrs.match(/title=["']([^"']*)["']/) || [])[1];
    inner = inner
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, " ")
      .trim();
    const value = (placeholder || aria || title || inner || "").trim();
    if (!value || value.length < 1) continue;
    if (value.length > 400) continue;
    if (!map.has(key)) map.set(key, value);
  }

  // Self-closing / void-ish tags with data-key + placeholder
  const voidRegex =
    /<(?:input|img|meta|link|source|area|br|hr)[^>]*data-key=["']([^"']+)["'][^>]*>/gi;
  while ((match = voidRegex.exec(html))) {
    const tag = match[0];
    const key = match[1];
    const placeholder = (tag.match(/placeholder=["']([^"']*)["']/) || [])[1];
    const aria = (tag.match(/aria-label=["']([^"']*)["']/) || [])[1];
    const title = (tag.match(/title=["']([^"']*)["']/) || [])[1];
    const value = (placeholder || aria || title || "").trim();
    if (value && !map.has(key)) map.set(key, value);
  }

  return map;
}

function loadOrCreateDict(filePath) {
  if (!fs.existsSync(filePath)) {
    const empty = Object.fromEntries(LANGS.map((lang) => [lang, {}]));
    return empty;
  }
  let text = fs.readFileSync(filePath, "utf8");
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  text = text.replace(/window\.translations\s*=\s*=\s*\{/, "window.translations = {");
  const sandbox = { window: {} };
  const fn = new Function(
    "window",
    `${text}\n; return (typeof window !== "undefined" && window.translations) || (typeof translations !== "undefined" ? translations : null);`
  );
  const result = fn(sandbox.window);
  const dict = result || sandbox.window.translations || {};
  for (const lang of LANGS) {
    if (!dict[lang] || typeof dict[lang] !== "object") dict[lang] = {};
  }
  return dict;
}

function serializeDict(dict) {
  const payload = {};
  for (const lang of LANGS) {
    payload[lang] = dict[lang] || {};
  }
  return `window.translations = ${JSON.stringify(payload, null, 2)};\n`;
}

const outDir = path.join("js", "page-translations");
fs.mkdirSync(outDir, { recursive: true });

let totalNew = 0;
for (const [htmlFile, dictFile] of Object.entries(PAGE_MAP)) {
  if (!fs.existsSync(htmlFile)) {
    console.log("skip missing", htmlFile);
    continue;
  }
  const html = fs.readFileSync(htmlFile, "utf8");
  const keys = extractKeyedStrings(html);
  const dictPath = path.join(outDir, dictFile);
  const dict = loadOrCreateDict(dictPath);
  let added = 0;
  for (const [key, value] of keys.entries()) {
    if (!dict.en[key] || !String(dict.en[key]).trim()) {
      dict.en[key] = value;
      added += 1;
    }
  }
  fs.writeFileSync(dictPath, serializeDict(dict), "utf8");
  totalNew += added;
  console.log(`${htmlFile} -> ${dictFile}: keys=${keys.size}, new_en=${added}`);
}

console.log(`Done. New EN keys written: ${totalNew}`);
