/**
 * Fails if tracked text sources contain U+FFFD replacement characters.
 * Run: node scripts/check-utf8.js
 */
const fs = require("fs");
const path = require("path");

const roots = [".", "js", "supabase", "articles", "scripts"];
const exts = new Set([".html", ".js", ".ts", ".css", ".md", ".sql", ".json", ".toml"]);
const skip = new Set(["node_modules", ".git", "vendor", "audio"]);

let bad = 0;

function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(ent.name)) continue;
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walk(p);
      continue;
    }
    if (!exts.has(path.extname(ent.name))) continue;
    const text = fs.readFileSync(p, "utf8");
    const count = (text.match(/\uFFFD/g) || []).length;
    if (count > 0) {
      bad += 1;
      console.error(`U+FFFD x${count}: ${p}`);
    }
    if (/[ \t]+(?:\r?\n)?$/.test(text) || /(?:\r?\n)[ \t]*(?:\r?\n)+$/.test(text)) {
      bad += 1;
      console.error(`EOF whitespace: ${p}`);
    }
  }
}

for (const root of roots) walk(root);

if (bad > 0) {
  console.error(`\nEncoding check failed: ${bad} file(s) contain replacement characters.`);
  process.exit(1);
}

console.log("UTF-8 check passed (no U+FFFD in scanned sources).");
