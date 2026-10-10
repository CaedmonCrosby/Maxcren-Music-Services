// Fails if any text on any page is below WCAG AA contrast (4.5:1, or 3:1 for large text).
// Serves the repo with server.js, renders each page (JS chrome included) at desktop and
// mobile widths, and runs axe-core's color-contrast rule with links in their default,
// hover, focus and visited states. Usage: npm run check:contrast
// Needs Chrome: set CHROME_PATH, or install one with `npx playwright-core install chromium`.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');
const axeSource = require('axe-core').source;

const ROOT = path.resolve(__dirname, '..');
const PORT = 4317;
const BASE = `http://localhost:${PORT}`;
const SKIP = new Set(['admin.html']);
const VIEWPORTS = [{ name: 'desktop', width: 1366, height: 900 }, { name: 'mobile', width: 390, height: 844 }];
const STATES = ['default', 'hover', 'focus', 'visited'];
const LINKS = 'a, [role="link"]';

const pages = [
  ...fs.readdirSync(ROOT).filter((f) => f.endsWith('.html') && !SKIP.has(f)),
  ...fs.readdirSync(path.join(ROOT, 'articles')).filter((f) => f.endsWith('.html')).map((f) => `articles/${f}`),
].map((f) => '/' + f.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, ''));

async function forceState(page, state) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
  const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: LINKS });
  for (const nodeId of nodeIds) {
    // A link that page JS removed in the meantime has nothing left to check.
    await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [state] }).catch(() => {});
  }
  await page.waitForTimeout(400); // let 0.35s transitions finish
}

async function audit(browser, url, viewport, state) {
  const ctx = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  // Only the local site: no Supabase, Stripe or analytics, so account pages render their signed-out shell.
  await page.route(/^https?:\/\/(?!localhost)/, (route) => route.abort());
  await page.goto(BASE + url, { waitUntil: 'load' });
  await page.waitForTimeout(800);
  if (state !== 'default') await forceState(page, state);
  await page.addScriptTag({ content: axeSource });
  const result = await page.evaluate(async () => {
    const res = await window.axe.run(document, { runOnly: ['color-contrast'] });
    return res.violations.flatMap((v) => v.nodes).map((n) => {
      const el = document.querySelector(n.target[0]);
      const d = (n.any[0] || {}).data || {};
      return { target: n.target.join(' '), text: el ? el.textContent.trim().slice(0, 50) : '',
        fg: d.fgColor, bg: d.bgColor, ratio: d.contrastRatio, need: d.expectedContrastRatio };
    });
  });
  await ctx.close();
  return result;
}

(async () => {
  const server = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT }, stdio: 'ignore' });
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox'] });
  let failures = 0;
  try {
    await new Promise((r) => setTimeout(r, 500));
    // States don't change by width, so mobile only runs the default state.
    const runs = [...STATES.map((state) => [VIEWPORTS[0], state]), [VIEWPORTS[1], 'default']];
    for (const url of pages) {
      const results = await Promise.all(runs.map(([viewport, state]) => audit(browser, url, viewport, state)));
      results.forEach((nodes, i) => nodes.forEach((n) => {
        failures++;
        console.log(`FAIL ${url} [${runs[i][0].name}, ${runs[i][1]}] ${n.target} "${n.text}" ${n.fg} on ${n.bg} = ${n.ratio}:1 (needs ${n.need})`);
      }));
    }
  } finally {
    await browser.close();
    server.kill();
  }
  if (failures) {
    console.error(`\ncheck:contrast: ${failures} low-contrast element(s). Links use var(--link) and red buttons var(--button-red) from link-colors.css.`);
    process.exit(1);
  }
  console.log(`check:contrast: all text and links pass WCAG AA on ${pages.length} pages.`);
})().catch((e) => { console.error(e); process.exit(1); });
