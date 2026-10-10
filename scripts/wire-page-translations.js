const fs = require("fs");

const inserts = [
  { file: "faq.html", src: "js/page-translations/faq.js", before: "js/public-language.js" },
  { file: "auth.html", src: "js/page-translations/auth.js", before: "js/translations.js" },
  { file: "payment.html", src: "js/page-translations/payment.js", before: "js/translations.js" },
  { file: "privacy-policy.html", src: "js/page-translations/privacy-policy.js", before: "js/public-language.js" },
  { file: "terms-of-service.html", src: "js/page-translations/terms-of-service.js", before: "js/public-language.js" },
  { file: "dashboard.html", src: "js/page-translations/dashboard.js", before: "js/translations.js" },
  { file: "account-settings.html", src: "js/page-translations/account-settings.js", before: "js/translations.js" },
];

function ensureScript(html, src, beforeSrc) {
  if (html.includes(`src="${src}"`)) return html;

  const candidates = [beforeSrc, "js/translations.js", "js/public-language.js"];
  for (const candidate of candidates) {
    const needle = `src="${candidate}"`;
    const idx = html.indexOf(needle);
    if (idx < 0) continue;
    const start = html.lastIndexOf("<script", idx);
    if (start < 0) continue;
    return `${html.slice(0, start)}<script src="${src}"></script>\n${html.slice(start)}`;
  }

  return `${html}\n<script src="${src}"></script>\n`;
}

for (const { file, src, before } of inserts) {
  if (!fs.existsSync(file)) {
    console.log("missing", file);
    continue;
  }
  const original = fs.readFileSync(file, "utf8");
  const next = ensureScript(original, src, before);
  if (next !== original) {
    fs.writeFileSync(file, next, "utf8");
    console.log("wired", file, "->", src);
  } else {
    console.log("unchanged", file);
  }
}

// Ensure index loads page dictionary before language helpers
if (fs.existsSync("index.html")) {
  let index = fs.readFileSync("index.html", "utf8");
  const ordered =
    '<script src="js/page-translations/index.js?v=20261010f"></script>\n' +
    '<script src="js/public-language.js"></script>\n' +
    '<script src="js/public-nav.js"></script>';
  const unordered =
    '<script src="js/public-language.js"></script>\n' +
    '<script src="js/public-nav.js"></script>\n' +
    '<script src="js/page-translations/index.js?v=20261010f"></script>';
  if (index.includes(unordered)) {
    index = index.split(unordered).join(ordered);
    fs.writeFileSync("index.html", index, "utf8");
    console.log("reordered index.html translation scripts");
  }
}
