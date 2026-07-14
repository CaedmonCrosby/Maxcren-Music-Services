const fs = require("fs");
const path = require("path");

function walk(dir, acc = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === "node_modules" || ent.name === ".git") continue;
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, acc);
    else if (/\.(html|js)$/.test(ent.name)) acc.push(p);
  }
  return acc;
}

let n = 0;
for (const file of walk(".")) {
  let text = fs.readFileSync(file, "utf8");
  const original = text;
  text = text.replace(/\s*/g, "");
  text = text.replace(/\s*]*"/g, "");
  if (text !== original) {
    fs.writeFileSync(file, text, "utf8");
    n += 1;
    console.log("cleaned", file);
  }
}
console.log("files_cleaned", n);
