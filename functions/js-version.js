import { DEPLOY_VERSION } from "./deploy-version.js";

const VERSION_RE = /^(?:[0-9a-f]{7,40}|dev)$/;

export function assetVersion(env) {
  const fromEnv = String((env && env.CF_PAGES_COMMIT_SHA) || "").trim().toLowerCase();
  if (/^[0-9a-f]{7,40}$/.test(fromEnv)) return fromEnv;
  const fromBuild = String(DEPLOY_VERSION || "").trim().toLowerCase();
  if (/^[0-9a-f]{7,40}$/.test(fromBuild)) return fromBuild;
  return "dev";
}

function versionToken(version) {
  const value = String(version || "").trim().toLowerCase();
  return VERSION_RE.test(value) ? value : "";
}

function splitRef(ref) {
  const hashAt = ref.indexOf("#");
  const hash = hashAt === -1 ? "" : ref.slice(hashAt);
  const before = hashAt === -1 ? ref : ref.slice(0, hashAt);
  const queryAt = before.indexOf("?");
  const path = queryAt === -1 ? before : before.slice(0, queryAt);
  const query = queryAt === -1 ? "" : before.slice(queryAt + 1);
  return { path, query, hash };
}

function stamp(ref, version, accept) {
  const value = String(ref || "");
  if (!value || /\s/.test(value)) return ref;
  const parts = splitRef(value);
  if (!accept(parts.path)) return ref;
  const params = new URLSearchParams(parts.query);
  params.set("v", version);
  return `${parts.path}?${params.toString()}${parts.hash}`;
}

function isRemote(path) {
  return /^(?:[a-z]+:)?\/\//i.test(path);
}

function isPageJsPath(path) {
  if (!/\.js$/i.test(path) || isRemote(path)) return false;
  const normalized = path.replace(/^(?:\.\.\/|\.\/)+/, "");
  return normalized.startsWith("js/") || normalized.startsWith("/js/");
}

function isModulePath(path) {
  if (!/\.js$/i.test(path) || isRemote(path)) return false;
  return path.startsWith("/js/") || path.startsWith("./") || path.startsWith("../");
}

export function shouldVersionJs(requestUrl, contentType) {
  let pathname = "";
  try {
    pathname = new URL(requestUrl).pathname;
  } catch {
    return false;
  }
  if (!/^\/js\/.+\.js$/i.test(pathname) || pathname.startsWith("/js/vendor/")) return false;
  const type = String(contentType || "").toLowerCase();
  if (type.startsWith("image/") || type.startsWith("font/") || type.startsWith("audio/") || type.startsWith("video/")) {
    return false;
  }
  return true;
}

export function versionJs(code, version) {
  const token = versionToken(version);
  if (!token) return String(code ?? "");
  let next = String(code ?? "").replace(
    /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])([^'"]+)\2/g,
    (full, prefix, quote, spec) => {
      const updated = stamp(spec, token, isModulePath);
      return updated === spec ? full : `${prefix}${quote}${updated}${quote}`;
    }
  );
  next = next.replace(
    /(\.src\s*=\s*)(['"])([^'"]+)\2/g,
    (full, prefix, quote, url) => {
      const updated = stamp(url, token, isPageJsPath);
      return updated === url ? full : `${prefix}${quote}${updated}${quote}`;
    }
  );
  next = next.replace(
    /var I18N_PACK_VERSION = "[^"]*"/,
    `var I18N_PACK_VERSION = "${token}"`
  );
  return next;
}

export function versionHtml(html, version) {
  const token = versionToken(version);
  if (!token) return String(html ?? "");
  const stamped = String(html ?? "").replace(
    /(\s(?:src|href)\s*=\s*)(['"])([^'"]+)\2/gi,
    (full, prefix, quote, url) => {
      const updated = stamp(url, token, isPageJsPath);
      return updated === url ? full : `${prefix}${quote}${updated}${quote}`;
    }
  );
  return stamped.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (full, attrs, body) => {
    if (!body || !body.includes(".js")) return full;
    const next = versionJs(body, token);
    return next === body ? full : `<script${attrs}>${next}</script>`;
  });
}
