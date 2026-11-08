const fs = require("fs");
const path = require("path");

const sha = String(process.env.CF_PAGES_COMMIT_SHA || "").trim().toLowerCase();
const target = path.join(__dirname, "..", "functions", "deploy-version.js");

if (!/^[0-9a-f]{7,40}$/.test(sha)) {
  if (process.env.CF_PAGES === "1") {
    console.error("CF_PAGES_COMMIT_SHA is missing. Refusing to publish without a JavaScript cache-bust token.");
    process.exit(1);
  }
  process.exit(0);
}

const next = `export const DEPLOY_VERSION = "${sha}";\n`;
const current = fs.existsSync(target) ? fs.readFileSync(target, "utf8") : "";
if (current === next) process.exit(0);

fs.writeFileSync(target, next);
console.log(`JavaScript cache-bust token ${sha}`);
