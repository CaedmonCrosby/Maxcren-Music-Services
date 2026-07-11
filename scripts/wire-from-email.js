const fs = require("fs");
const path = require("path");

const root = path.join("supabase", "functions");

function walk(dir, acc = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, acc);
    else if (ent.name.endsWith(".ts")) acc.push(p);
  }
  return acc;
}

const importLine = 'import { resolveFromEmail } from "../_shared/from-email.ts";';
const oldAssign =
  'const fromEmail = Deno.env.get("FROM_EMAIL") || "Maxcren Music Services <no-reply@maxcren.com>";';
const newAssign = "const fromEmail = resolveFromEmail(Deno.env.get(\"FROM_EMAIL\"));";

const files = walk(root).filter((f) => !f.endsWith(path.join("_shared", "from-email.ts")));
let changed = 0;

for (const file of files) {
  let text = fs.readFileSync(file, "utf8");
  if (!text.includes(oldAssign) && !text.includes('Deno.env.get("FROM_EMAIL")')) {
    continue;
  }

  const original = text;
  if (text.includes(oldAssign)) {
    text = text.split(oldAssign).join(newAssign);
  }

  // Ensure import exists once
  if (text.includes("resolveFromEmail") && !text.includes("from-email.ts")) {
    const lines = text.split(/\n/);
    let lastImport = -1;
    for (let i = 0; i < lines.length; i++) {
      if (/^import\s/.test(lines[i])) lastImport = i;
    }
    // Nested shared helpers importing from same folder would use ./from-email — our functions are one level deep
    const relImport = file.includes(`${path.sep}_shared${path.sep}`)
      ? 'import { resolveFromEmail } from "./from-email.ts";'
      : importLine;
    if (lastImport >= 0) lines.splice(lastImport + 1, 0, relImport);
    else lines.unshift(relImport);
    text = lines.join("\n");
  } else if (text.includes(newAssign) && !text.includes("from-email.ts")) {
    const lines = text.split(/\n/);
    let lastImport = -1;
    for (let i = 0; i < lines.length; i++) {
      if (/^import\s/.test(lines[i])) lastImport = i;
    }
    if (lastImport >= 0) lines.splice(lastImport + 1, 0, importLine);
    else lines.unshift(importLine);
    text = lines.join("\n");
  }

  // Deduplicate import lines
  const seen = new Set();
  text = text
    .split(/\n/)
    .filter((line) => {
      if (!line.includes("from-email.ts")) return true;
      if (seen.has(line.trim())) return false;
      seen.add(line.trim());
      return true;
    })
    .join("\n");

  if (text !== original) {
    fs.writeFileSync(file, text, "utf8");
    changed += 1;
    console.log("updated", file);
  }
}

console.log("files_changed", changed);
