#!/usr/bin/env node
/**
 * Keep article sources and the article builder in real UTF-8.
 * Use --fix once to repair legacy mojibake, then use --check in builds.
 */

"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const FILES = [
  path.join(ROOT, "scripts", "build-articles.js"),
  ...fs.readdirSync(path.join(ROOT, "articles"))
    .filter((name) => name.endsWith(".html"))
    .map((name) => path.join(ROOT, "articles", name)),
  ...fs.readdirSync(path.join(ROOT, "content", "articles"))
    .filter((name) => name.endsWith(".md"))
    .map((name) => path.join(ROOT, "content", "articles", name)),
];

const replacements = new Map([
  ["\\u0393\\u00f6\\u00c7", "\\u2500"],
  ["\\u0393\\u00a3\\u00f4", "\\u2714"],
  ["\\u0393\\u00dc\\u00e1", "\\u26a0"],
  ["\\u0393\\u00c7\\u00aa", "\\u2026"],
  ["\\u0393\\u00ea\\u00c6", "\\u2212"],
  ["\\u0393\\u00eb\\u00f1", "\\u2264"],
  ["\\u0393\\u00c7\\u00f4", "\\u2013"],
  ["\\u00ac\\u00a6", "\\u00a9"],
  ["\\u252c\\u2310", "\\u00a9"],
  ["\\u00e2\\u201d\\u20ac", "\\u2500"],
  ["\\u00e2\\u201d\\u201a", "\\u2502"],
]);

function decode(value) {
  return value.replace(/\\u([0-9a-f]{4})/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)));
}

const decodedReplacements = [...replacements].map(([from, to]) => [decode(from), decode(to)]);
const suspicious = decodedReplacements.map(([from]) => from);
const suspiciousMarker = /[\u0393\u00ac\u00e2\u00c2\u00c3\u00f0]/g;

function repairText(text) {
  return decodedReplacements.reduce((result, [from, to]) => result.split(from).join(to), text);
}

function findIssues(text) {
  return suspicious.filter((sequence) => text.includes(sequence));
}

function checkFiles() {
  const issues = [];
  for (const file of FILES) {
    const text = fs.readFileSync(file, "utf8");
    for (const sequence of findIssues(text)) {
      issues.push(`${file}: ${JSON.stringify(sequence)}`);
    }
    const markers = [...new Set(text.match(suspiciousMarker) || [])];
    for (const marker of markers) {
      if (!issues.some((issue) => issue.startsWith(`${file}:`))) {
        issues.push(`${file}: suspicious mojibake marker ${JSON.stringify(marker)}`);
      }
    }
  }
  if (issues.length) {
    throw new Error(`Article encoding check failed:\n${issues.join("\n")}\nRun: npm run fix:article-encoding`);
  }
}

function fixFiles() {
  let changed = 0;
  for (const file of FILES) {
    const original = fs.readFileSync(file, "utf8");
    const repaired = repairText(original);
    if (repaired === original) continue;
    fs.writeFileSync(file, repaired, { encoding: "utf8", newline: "" });
    changed += 1;
    console.log(`Fixed ${path.relative(ROOT, file)}`);
  }
  console.log(`Article encoding repair complete (${changed} file(s) changed).`);
}

if (require.main === module) {
  try {
    if (process.argv.includes("--fix")) {
      fixFiles();
      checkFiles();
    } else {
      checkFiles();
      console.log("Article encoding check passed.");
    }
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

module.exports = { checkFiles, fixFiles, repairText };
