#!/usr/bin/env node
/**
 * Audit public HTML pages before deployment.
 * This intentionally uses Node's standard library so the check works in Cloudflare Pages builds.
 */

"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const SITE_ORIGIN = "https://maxcren.com";
const NON_INDEXABLE_FILES = new Set(["jobs.html", "job-details.html"]);
const PUBLIC_FILES = [
  "index.html",
  "about.html",
  "copyright.html",
  "faq.html",
  "mixing-mastering.html",
  "free-mastering-sample.html",
  "jobs.html",
  "job-details.html",
  "privacy-policy.html",
  "terms-of-service.html",
  "articles/index.html",
  ...fs.readdirSync(path.join(ROOT, "articles"))
    .filter((name) => name.endsWith(".html") && name !== "index.html")
    .map((name) => `articles/${name}`),
];
const FILE_BY_URL = new Map([
  ["/", "index.html"],
  ["/about", "about.html"],
  ["/copyright", "copyright.html"],
  ["/faq", "faq.html"],
  ["/mixing-mastering", "mixing-mastering.html"],
  ["/free-mastering-sample", "free-mastering-sample.html"],
  ["/jobs", "jobs.html"],
  ["/job-details", "job-details.html"],
  ["/privacy-policy", "privacy-policy.html"],
  ["/terms-of-service", "terms-of-service.html"],
  ["/articles", "articles/index.html"],
]);

for (const file of PUBLIC_FILES.filter((name) => name.startsWith("articles/"))) {
  if (file === "articles/index.html") continue;
  FILE_BY_URL.set(`/${file.replace(/\.html$/i, "")}`, file);
}

function read(file) {
  return fs.readFileSync(path.join(ROOT, file), "utf8");
}

function countMatches(html, pattern) {
  return [...html.matchAll(pattern)].length;
}

function firstMatch(html, pattern, group = 1) {
  return html.match(pattern)?.[group]?.trim() || "";
}

function getInternalPath(href) {
  const raw = String(href || "").trim();
  if (!raw || raw.startsWith("#") || /^(mailto:|tel:|javascript:|data:)/i.test(raw)) return null;
  try {
    const url = new URL(raw, SITE_ORIGIN);
    if (url.origin !== SITE_ORIGIN) return null;
    return url.pathname;
  } catch {
    return null;
  }
}

function auditPage(file) {
  const html = read(file);
  const renderedHtml = html.replace(/<script\b[\s\S]*?<\/script>/gi, "");
  const errors = [];
  const titleCount = countMatches(html, /<title\b[^>]*>/gi);
  const descriptionCount = countMatches(html, /<meta\b[^>]*name=["']description["'][^>]*>/gi);
  const canonicalCount = countMatches(html, /<link\b[^>]*rel=["']canonical["'][^>]*>/gi);
  const h1Count = countMatches(renderedHtml, /<h1\b[^>]*>/gi);
  const robots = firstMatch(html, /<meta\b[^>]*name=["']robots["'][^>]*content=["']([^"']*)["'][^>]*>/i);
  const canonical = firstMatch(html, /<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']*)["'][^>]*>/i);
  const title = firstMatch(html, /<title\b[^>]*>([\s\S]*?)<\/title>/i);
  // Group 1 is the opening quote; the backreference lets the other quote type appear inside the value (e.g. an apostrophe in "doesn't").
  const description = firstMatch(html, /<meta\b[^>]*name=["']description["'][^>]*content=(["'])(.*?)\1[^>]*>/i, 2);
  const dynamicH1 = /\.innerHTML\s*=|\.textContent\s*=/.test(html) && /<h1\b/i.test(html);

  if (titleCount !== 1 || !title) errors.push(`expected one non-empty <title>, found ${titleCount}`);
  if (descriptionCount !== 1 || description.length < 50) errors.push("expected one meta description of at least 50 characters");
  if (canonicalCount !== 1 || !canonical.startsWith(`${SITE_ORIGIN}/`)) errors.push("expected one absolute maxcren.com canonical URL");
  if (h1Count !== 1 && !dynamicH1) errors.push(`expected exactly one <h1>, found ${h1Count}`);
  if (NON_INDEXABLE_FILES.has(file) && !/noindex/i.test(robots)) {
    errors.push("careers page must remain noindex");
  } else if (!NON_INDEXABLE_FILES.has(file) && robots && /noindex/i.test(robots)) {
    errors.push("public page contains noindex");
  }
  if (NON_INDEXABLE_FILES.has(file) && /"@type"\s*:\s*"JobPosting"/i.test(html)) {
    errors.push("careers page must not publish JobPosting structured data");
  }

  const warnings = [];
  if (title.length > 60) warnings.push(`<title> is ${title.length} characters (over 60)`);

  for (const script of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      JSON.parse(script[1].trim());
    } catch (error) {
      errors.push(`invalid JSON-LD: ${error.message}`);
    }
  }

  for (const link of html.matchAll(/\bhref=["']([^"']+)["']/gi)) {
    if (/\$\{[^}]+\}/.test(link[1])) continue;
    const internalPath = getInternalPath(link[1]);
    if (!internalPath || internalPath.startsWith("/admin") || internalPath.startsWith("/dashboard")) continue;
    if (internalPath.endsWith(".html") || internalPath.includes("/content/") || internalPath.includes("/scripts/")) continue;
    if (internalPath === "/articles") continue;
    const relativePath = internalPath.replace(/^\//, "").replace(/\/$/, "");
    const publishedFile = FILE_BY_URL.has(internalPath)
      || (relativePath && fs.existsSync(path.join(ROOT, relativePath)))
      || (relativePath && fs.existsSync(path.join(ROOT, `${relativePath}.html`)));
    if (!publishedFile) {
      errors.push(`internal link does not map to a published file: ${internalPath}`);
    }
  }

  return { file, errors, warnings };
}

function auditSitemap() {
  const sitemap = read("sitemap.xml");
  const errors = [];
  for (const match of sitemap.matchAll(/<loc>([^<]+)<\/loc>/gi)) {
    const url = new URL(match[1]);
    if (url.origin !== SITE_ORIGIN) errors.push(`sitemap URL uses wrong origin: ${match[1]}`);
    if (!FILE_BY_URL.has(url.pathname)) errors.push(`sitemap URL has no public file mapping: ${url.pathname}`);
  }
  return errors;
}

function main() {
  const failures = [];
  const warnings = [];
  for (const file of PUBLIC_FILES) {
    if (!fs.existsSync(path.join(ROOT, file))) {
      failures.push(`${file}: file not found`);
      continue;
    }
    const result = auditPage(file);
    for (const error of result.errors) failures.push(`${file}: ${error}`);
    for (const warning of result.warnings) warnings.push(`${file}: ${warning}`);
  }
  for (const error of auditSitemap()) failures.push(`sitemap.xml: ${error}`);

  if (warnings.length) {
    console.warn(`Public SEO audit warnings (${warnings.length}):`);
    warnings.forEach((warning) => console.warn(`- ${warning}`));
  }

  if (failures.length) {
    console.error(`Public SEO audit failed (${failures.length} issue(s)):`);
    failures.forEach((failure) => console.error(`- ${failure}`));
    process.exit(1);
  }
  console.log(`Public SEO audit passed (${PUBLIC_FILES.length} pages checked).`);
}

main();
