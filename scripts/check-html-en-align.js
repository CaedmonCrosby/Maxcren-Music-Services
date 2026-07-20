/**
 * Report data-key text in HTML that differs from EN dictionary (first-paint FOUC risk).
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const htmlPath = process.argv[2] || "index.html";
const pagePack = process.argv[3] || "index.js";

const html = fs.readFileSync(path.join(root, htmlPath), "utf8");
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, "js/page-translations", pagePack), "utf8"), sandbox);
const en = sandbox.window.translations.en || {};

function decode(t) {
  return String(t)
    .replace(/&amp;/g, "&")
    .replace(/&middot;/g, "·")
    .replace(/&#183;/g, "·")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const mismatches = [];
const missing = [];
const re = /data-key="([^"]+)"([^>]*)>([\s\S]*?)<\//g;
let m;
while ((m = re.exec(html))) {
  const key = m[1];
  const attrs = m[2] || "";
  // skip if self-closing-ish or complex multi-child with nested tags beyond simple text
  let inner = m[3];
  if (inner.includes("<") && !inner.match(/^[^<]*$/)) {
    // strip tags for comparison
    inner = inner.replace(/<[^>]+>/g, " ");
  }
  const dom = decode(inner);
  if (!dom) continue;
  if (!Object.prototype.hasOwnProperty.call(en, key)) {
    missing.push(key);
    continue;
  }
  const dict = decode(en[key]);
  if (dom !== dict) {
    mismatches.push({ key, dom: dom.slice(0, 120), dict: dict.slice(0, 120) });
  }
}

console.log("file", htmlPath, "pack", pagePack);
console.log("mismatches", mismatches.length);
mismatches.forEach((x) => console.log(JSON.stringify(x)));
console.log("missing_en", [...new Set(missing)].length);
[...new Set(missing)].slice(0, 20).forEach((k) => console.log("  missing", k));
