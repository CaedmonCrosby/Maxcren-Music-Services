// Fails the build when a link would show in the browser's default blue/purple:
// a link color set to a default-blue value, link-colors.css losing its a{color}
// fallback, or a public page not loading link-colors.css. Brand colors (green
// links, #ff2d55 buttons) are allowed. npm run check:contrast does the rendered check.
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'admin', 'emails', 'netlify', 'supabase', 'scripts', 'vendor']);
const SKIP_FILES = new Set(['admin.html', 'admin.js']);
const DEFAULT_BLUE = /^(blue|#00e|#0000ee|#00f|#0000ff|#551a8b|-webkit-link|linktext|visitedtext)(\s*!important)?$/i;

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(path.join(dir, e.name), out); }
    else if (/\.(html|css|js)$/.test(e.name) && !SKIP_FILES.has(e.name)) out.push(path.join(dir, e.name));
  }
  return out;
}

const targetsLink = (selector) => selector.split(',').some((s) => {
  const last = s.trim().split(/[\s>+~]+/).pop().replace(/::.*/, '');
  return /^a(?=[.:#[]|$)/.test(last) || /:link|:visited/.test(s) || /link/i.test(last);
});

const problems = [];
const lineOf = (src, index) => src.slice(0, index).split('\n').length;

function checkDecls(decls, isLink, where) {
  if (isLink) {
    for (const m of decls.matchAll(/(?:^|[;{\s])color\s*:\s*([^;}]+)/gi)) {
      if (DEFAULT_BLUE.test(m[1].trim())) problems.push(`${where}: link color "${m[1].trim()}" is the browser default blue`);
    }
  }
}

function checkCss(css, file, src, offset) {
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1].trim().split('\n').pop().trim();
    checkDecls(m[2], targetsLink(selector), `${file}:${lineOf(src, offset + m.index + m[1].length)} ${selector}`);
  }
}

for (const full of walk(ROOT)) {
  const file = path.relative(ROOT, full);
  const src = fs.readFileSync(full, 'utf8');
  if (file.endsWith('.css')) checkCss(src, file, src, 0);
  for (const m of src.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) checkCss(m[1], file, src, m.index + m[0].indexOf('>') + 1);
  for (const m of src.matchAll(/<(a|button)\b[^>]*?style="([^"]*)"/gi)) {
    checkDecls(m[2], m[1].toLowerCase() === 'a', `${file}:${lineOf(src, m.index)} <${m[1]} style>`);
  }
}
const linkCss = fs.readFileSync(path.join(ROOT, 'link-colors.css'), 'utf8');
if (!/(^|[}\s])a\s*\{[^}]*color\s*:/.test(linkCss)) problems.push('link-colors.css: missing the a{color} fallback for unstyled links');
for (const full of walk(ROOT)) {
  const file = path.relative(ROOT, full);
  if (!file.endsWith('.html')) continue;
  const src = fs.readFileSync(full, 'utf8');
  if (/<a\b/i.test(src) && !src.includes('link-colors.css')) problems.push(`${file}: does not load link-colors.css, so unstyled links show default blue`);
}
const template = fs.readFileSync(path.join(ROOT, 'scripts/build-articles.js'), 'utf8');
const css = template.match(/const ARTICLE_CSS = `([\s\S]*?)`;/);
if (css) checkCss(css[1], 'scripts/build-articles.js', template, css.index);

if (problems.length) {
  console.error(`check:link-colors: ${problems.length} problem(s). Links must not fall back to the browser default blue.\n  ` + problems.join('\n  '));
  process.exit(1);
}
console.log('check:link-colors: OK');
