// Fails the build when a link gets a color outside the shared link system
// (link-colors.css, brand standard §8), or when a red button keeps white text on
// #ff2d55 (3.6:1). Checks CSS in .css files, <style> blocks, the article template,
// and inline style="" on <a> tags in HTML and JS. npm run check:contrast does the
// rendered WCAG check.
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'admin', 'emails', 'netlify', 'supabase', 'scripts', 'vendor']);
const SKIP_FILES = new Set(['admin.html', 'admin.js']);
const ALLOWED = /^(var\(--(link|text|text-soft|muted)(,[^)]*)?\)|white|#fff|#ffffff|inherit|currentColor)(\s*!important)?$/i;
const RED_BG = /background(-color)?\s*:\s*(var\(--accent-red(,\s*#ff2d55)?\)|#ff2d55)/i;
const WHITE_TEXT = /(^|[;{\s])color\s*:\s*(white|#fff|#ffffff)\b/i;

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
      if (!ALLOWED.test(m[1].trim())) problems.push(`${where}: link color "${m[1].trim()}" (use var(--link))`);
    }
  }
  if (RED_BG.test(decls) && WHITE_TEXT.test(decls)) problems.push(`${where}: white text on #ff2d55 is 3.6:1 (use background: var(--button-red))`);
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
const template = fs.readFileSync(path.join(ROOT, 'scripts/build-articles.js'), 'utf8');
const css = template.match(/const ARTICLE_CSS = `([\s\S]*?)`;/);
if (css) checkCss(css[1], 'scripts/build-articles.js', template, css.index);

if (problems.length) {
  console.error(`check:link-colors: ${problems.length} problem(s). Links use var(--link) from link-colors.css.\n  ` + problems.join('\n  '));
  process.exit(1);
}
console.log('check:link-colors: OK');
