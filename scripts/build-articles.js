#!/usr/bin/env node
/**
 * scripts/build-articles.js
 *
 * Reads markdown files from content/articles/, generates HTML article pages,
 * regenerates the articles/index.html card grid, patches sitemap.xml, and writes
 * the RSS feed articles/feed.xml (every article, including skip_build ones).
 *
 * Front matter fields:
 *   title, seo_title, date, updated, tag, read_time, description, keywords,
 *   cta_heading, cta_body, cta_link_label, cta_link_url,
 *   author (optional; Person name, default "Caedmon Crosby"),
 *   faq (optional list of {q, a}),
 *   skip_build (boolean — if true, skips HTML generation but still updates index/sitemap/feed)
 *
 * seo_title, when set, is used as-is for <title>, og:title, and twitter:title.
 * updated (ISO date) feeds dateModified and the sitemap lastmod; otherwise date is used.
 */

'use strict';

const fs   = require('fs');
const path = require('path');
const matter = require('gray-matter');
const { marked } = require('marked');
const { checkFiles: checkArticleEncoding } = require('./article-encoding');

// ─── Paths ───────────────────────────────────────────────────────────────────

const ROOT        = path.join(__dirname, '..');
const CONTENT_DIR = path.join(ROOT, 'content', 'articles');
const ARTICLES_DIR = path.join(ROOT, 'articles');
const INDEX_PATH  = path.join(ARTICLES_DIR, 'index.html');
const SITEMAP_PATH = path.join(ROOT, 'sitemap.xml');
const FEED_PATH   = path.join(ARTICLES_DIR, 'feed.xml');
const SITE_URL    = 'https://maxcren.com';

// ─── marked: auto-generate heading IDs ───────────────────────────────────────

marked.use({
  renderer: {
    heading({ text, depth }) {
      if (depth === 2) {
        const id = text
          .toLowerCase()
          .replace(/<[^>]+>/g, '')   // strip inner HTML tags
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '');
        return `<h2 id="${id}" style="scroll-margin-top:calc(88px + 1.5rem)">${text}</h2>\n`;
      }
      return `<h${depth}>${text}</h${depth}>\n`;
    },
  },
  gfm: true,
  breaks: false,
});

// ─── Helpers ─────────────────────────────────────────────────────────────────

function esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escJson(str) {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t')
    .replace(/</g, '\\u003c');
}

/** Format a YYYY-MM-DD string OR a JS Date as "June 15, 2026" */
function formatDate(date) {
  if (!date) return '';
  const d = date instanceof Date
    ? date
    : new Date(String(date).length === 10 ? String(date) + 'T12:00:00Z' : String(date));
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

/** YYYY-MM-DD from a front-matter date string or a Date parsed by gray-matter. */
function isoDate(value) {
  if (!value) return '';
  if (value instanceof Date) {
    if (isNaN(value.getTime())) return '';
    return value.toISOString().substring(0, 10);
  }
  const match = String(value).trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

function normalizeFaq(faq) {
  if (!Array.isArray(faq)) return [];
  return faq.map((item) => {
    if (!item || typeof item !== 'object') return null;
    const q = String(item.q || '').replace(/\s+/g, ' ').trim();
    const a = String(item.a || '').replace(/\s+/g, ' ').trim();
    if (!q || !a) return null;
    return { q, a };
  }).filter(Boolean);
}

function buildFaqHtml(items) {
  if (!items.length) return '';
  const blocks = items.map((item) => `        <div class="faq-item">
          <h3>${esc(item.q)}</h3>
          <p>${esc(item.a)}</p>
        </div>`).join('\n');
  return `
        <section class="article-faq" aria-labelledby="article-faq">
          <h2 id="article-faq" style="scroll-margin-top:calc(88px + 1.5rem)">Frequently asked questions</h2>
${blocks}
        </section>`;
}

function buildFaqJsonLd(items) {
  if (!items.length) return '';
  const entities = items.map((item) => `    {
      "@type": "Question",
      "name": "${escJson(item.q)}",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "${escJson(item.a)}"
      }
    }`).join(',\n');
  return `  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "mainEntity": [
${entities}
    ]
  }
  <\/script>
`;
}

/** Extract h2 headings (with IDs) from rendered HTML for the TOC sidebar */
function extractTocItems(html) {
  const regex = /<h2[^>]*\sid="([^"]+)"[^>]*>(.*?)<\/h2>/gi;
  const items = [];
  let m;
  while ((m = regex.exec(html)) !== null) {
    items.push({ id: m[1], text: m[2].replace(/<[^>]+>/g, '') });
  }
  return items;
}

function buildTocHtml(items, ctaHeading, ctaLinkLabel, ctaLinkUrl) {
  if (!items.length) return '';
  const links = items.map(i => `          <li><a href="#${i.id}">${i.text}</a></li>`).join('\n');
  return `
    <aside class="toc" aria-label="Table of contents">
      <p class="toc-label">In this article</p>
      <ol>
${links}
      </ol>
      <div class="toc-cta">
        <p>${esc(ctaHeading || 'Ready to release?')}</p>
        <a href="${esc(ctaLinkUrl || '/mixing-mastering')}">${esc(ctaLinkLabel || 'See mastering services')} <i class="fas fa-arrow-right"></i></a>
      </div>
    </aside>`;
}

// ─── Full CSS block (matches lufs-streaming-explained.html canonical template) ─

const ARTICLE_CSS = `
    .sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
    :root{
      --bg:#0f0f0f;--text:#e0e0e0;--text-soft:#a0a0a0;
      --accent-red:#ff2d55;--accent-red-dark:#d91e48;
      --accent-green:#00ff9d;--accent-green-dark:#00cc7a;
      --nav-height:88px;--transition:all 0.35s cubic-bezier(0.16,1,0.3,1)
    }
    *{margin:0;padding:0;box-sizing:border-box}
    body{font-family:'Inter',system-ui,sans-serif;background:var(--bg);color:var(--text);line-height:1.6;min-height:100vh;overflow-x:hidden}
    .article-prose .btn-cta{color:white;text-decoration:none}
    .article-prose .btn-cta:hover{color:white}
    @keyframes gradient-shift{0%{background-position:0% 50%}50%{background-position:100% 50%}100%{background-position:0% 50%}}
    @keyframes gradient-flow{0%{background-position:0% 50%}100%{background-position:300% 50%}}
    nav{position:fixed;top:0;width:100%;background:rgba(15,15,15,0.92);backdrop-filter:blur(16px);z-index:1000;padding:1.2rem 5%;transition:var(--transition);display:flex;justify-content:space-between;align-items:center}
    nav.scrolled{padding:0.9rem 5%;background:rgba(15,15,15,0.98)}
    .logo{font-size:1.5rem;font-weight:700;letter-spacing:-0.5px;color:white;text-decoration:none;position:relative}
    .logo::after{content:'';position:absolute;bottom:-6px;left:0;width:0;height:2px;background:white;transition:width 0.4s ease}
    .logo:hover::after{width:100%}
    .nav-links-wrapper{position:relative;flex:1;display:flex;justify-content:flex-end}
    .nav-links{display:flex;align-items:center;gap:1.75rem}
    .nav-links a{color:var(--text-soft);text-decoration:none;font-weight:500;font-size:1rem;position:relative;transition:var(--transition)}
    .nav-links a:hover{color:white}
    .nav-links a::after{content:'';position:absolute;bottom:-6px;left:0;width:0;height:2px;background:linear-gradient(90deg,var(--accent-red),var(--accent-green));transition:width 0.4s ease}
    .nav-links a:hover::after,.nav-links a.active::after{width:100%}
    .nav-links a.active{color:white}
    .nav-right{display:flex;align-items:center;gap:1rem;margin-left:1.2rem}
    .lang-select{background:#1a1a1a;color:white;padding:0.5rem 1rem;border-radius:6px;border:none;font-size:0.9rem;cursor:pointer}
    .account-btn{background:none;border:none;color:var(--text-soft);font-size:1.8rem;cursor:pointer;padding:0;transition:color 0.3s ease;position:relative}
    .account-btn:hover{color:white}
    .account-dropdown{display:none;position:absolute;top:100%;right:0;background:#151515;border:1px solid #222;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.6);padding:12px 0;min-width:160px;z-index:1000}
    .dropdown-item{display:block;padding:10px 20px;color:var(--text-soft);text-decoration:none;font-size:0.95rem;white-space:nowrap}
    .dropdown-item:hover{color:white;background:rgba(255,255,255,0.05)}
    .dropdown-divider{border:none;border-top:1px solid #333;margin:8px 0}
    .logout{color:#ff6b6b !important}
    .logout:hover{color:#ff8787 !important}
    .more-btn{background:none;border:none;color:var(--accent-green);font-weight:600;font-size:1rem;cursor:pointer;padding:0.5rem 0.9rem;border-radius:8px;display:none;align-items:center;gap:0.35rem}
    .more-btn:hover{background:rgba(255,255,255,0.05)}
    .more-btn[aria-expanded="true"]{background:rgba(255,255,255,0.07)}
    .more-dropdown{position:absolute;top:100%;right:0;background:#151515;border:1px solid #222;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.5);padding:12px;min-width:180px;z-index:1000;display:none}
    .more-dropdown.open{display:block}
    .more-dropdown a{display:block;padding:8px 12px;color:var(--text-soft);text-decoration:none}
    .more-dropdown a:hover{color:white;background:rgba(255,255,255,0.05)}
    .article-hero{padding:calc(var(--nav-height) + 3.5rem) 5% 2.75rem;border-bottom:1px solid #1a1a1a;max-width:860px;margin:0 auto;text-align:left}
    .article-tag{display:inline-flex;align-items:center;font-size:0.72rem;font-weight:700;text-transform:uppercase;letter-spacing:0.07em;color:var(--accent-green);background:rgba(0,255,157,0.08);border:1px solid rgba(0,255,157,0.2);border-radius:999px;padding:0.22rem 0.65rem;margin-bottom:1rem}
    .article-hero h1{font-size:clamp(1.8rem,4vw,2.8rem);font-weight:800;letter-spacing:-0.03em;line-height:1.18;color:#fff;margin:0 0 1.1rem}
    .article-byline{display:flex;flex-wrap:wrap;align-items:center;gap:0.35rem 0.65rem;font-size:0.88rem;color:var(--text-soft);line-height:1.4}
    .article-byline span{display:inline-flex;align-items:center;gap:0.4rem;white-space:nowrap}
    .byline-divider{color:rgba(160,160,160,0.45);user-select:none}
    .back-link{display:inline-flex;align-items:center;gap:0.4rem;font-size:0.85rem;color:var(--text-soft);text-decoration:none;margin-bottom:1.5rem;transition:color 0.2s}
    .back-link:hover{color:var(--accent-green)}
    .article-outer{max-width:1280px;margin:0 auto;padding:4rem 5% 7rem;display:grid;grid-template-columns:240px minmax(0,900px);gap:clamp(2.5rem,5vw,4rem);justify-content:center;align-items:start}
    .toc{position:sticky;top:calc(var(--nav-height) + 2rem)}
    .toc-label{font-size:0.72rem;font-weight:700;text-transform:uppercase;letter-spacing:0.1em;color:#444;margin-bottom:1rem}
    .toc ol{list-style:none;padding:0;margin:0;border-left:2px solid #242424;padding-left:1rem;display:flex;flex-direction:column;gap:0.1rem}
    .toc ol li a{display:block;font-size:0.88rem;color:var(--text-soft);text-decoration:none;padding:0.35rem 0;transition:color 0.2s,padding-left 0.2s;line-height:1.4}
    .toc ol li a:hover{color:var(--accent-green);padding-left:0.25rem}
    .toc ol li a.toc-active{color:var(--accent-green);padding-left:0.25rem}
    .toc-cta{margin-top:2rem;background:rgba(0,255,157,0.06);border:1px solid rgba(0,255,157,0.18);border-radius:12px;padding:1.1rem 1.2rem}
    .toc-cta p{font-size:0.85rem;color:var(--text-soft);line-height:1.5;margin-bottom:0.75rem}
    .toc-cta a{display:inline-flex;align-items:center;gap:0.4rem;font-size:0.85rem;font-weight:600;color:var(--accent-green);text-decoration:none;transition:gap 0.2s}
    .toc-cta a:hover{gap:0.65rem}
    .article-prose{min-width:0}
    .article-prose h2{font-size:clamp(1.4rem,3vw,1.75rem);font-weight:700;color:#fff;letter-spacing:-0.5px;margin:2.75rem 0 1rem;line-height:1.25}
    .article-prose h2:first-child{margin-top:0}
    .article-prose h3{font-size:1.1rem;font-weight:600;color:#d0d0d0;margin:2rem 0 0.75rem;line-height:1.35}
    .article-prose p{font-size:clamp(1rem,2vw,1.05rem);line-height:1.8;color:#c8c8c8;margin-bottom:1.35rem}
    .article-prose p:last-child{margin-bottom:0}
    .article-prose strong{color:#fff;font-weight:600}
    .article-prose a{color:var(--accent-green);text-decoration:underline;text-underline-offset:3px}
    .article-prose a:hover{color:var(--accent-green-dark)}
    .article-prose ul,.article-prose ol{margin:0.5rem 0 1.35rem 1.5rem;display:flex;flex-direction:column;gap:0.5rem}
    .article-prose li{font-size:clamp(1rem,2vw,1.05rem);line-height:1.75;color:#c8c8c8}
    .article-prose code{font-family:'Courier New',Courier,monospace;background:#1a1a1a;border:1px solid #2a2a2a;border-radius:4px;padding:0.15em 0.45em;font-size:0.9em;color:var(--accent-green)}
    .article-prose blockquote{border-left:3px solid var(--accent-green);padding:0.75rem 1.25rem;margin:1.5rem 0;background:rgba(0,255,157,0.04);border-radius:0 8px 8px 0}
    .article-prose blockquote p{color:var(--text-soft);font-style:italic;margin-bottom:0}
    .article-prose hr{border:none;border-top:1px solid #1e1e1e;margin:2.5rem 0}
    .platform-table{width:100%;border-collapse:collapse;margin:1.5rem 0}
    .platform-table th{text-align:left;font-size:0.78rem;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#555;padding:0.6rem 1rem;border-bottom:1px solid #242424}
    .platform-table td{padding:0.85rem 1rem;font-size:0.95rem;color:#c8c8c8;border-bottom:1px solid #1a1a1a;vertical-align:middle}
    .platform-table tr:last-child td{border-bottom:none}
    .platform-table tr:hover td{background:rgba(255,255,255,0.02)}
    .platform-tag{display:inline-block;font-size:0.75rem;font-weight:600;background:rgba(0,255,157,0.08);color:var(--accent-green);border:1px solid rgba(0,255,157,0.18);border-radius:999px;padding:0.18rem 0.55rem}
    .callout{background:rgba(255,45,85,0.06);border:1px solid rgba(255,45,85,0.2);border-radius:10px;padding:1.1rem 1.3rem;margin:1.5rem 0}
    .callout.green{background:rgba(0,255,157,0.06);border-color:rgba(0,255,157,0.2)}
    .callout.warn{background:rgba(245,158,11,0.06);border-color:rgba(245,158,11,0.25)}
    .callout p{font-size:0.95rem;color:var(--text-soft);margin:0;line-height:1.65}
    .callout strong{color:#fff}
    .checklist{width:100%;border-collapse:collapse;margin:1.5rem 0}
    .checklist th{text-align:left;font-size:0.78rem;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#555;padding:0.6rem 0.9rem;border-bottom:1px solid #242424;background:rgba(255,255,255,0.03)}
    .checklist td{padding:0.75rem 0.9rem;font-size:0.93rem;color:#c8c8c8;border-bottom:1px solid #1a1a1a;vertical-align:top}
    .checklist tr:last-child td{border-bottom:none}
    .checklist td:first-child{color:white;font-weight:500;white-space:nowrap}
    .ok{color:#00ff9d}
    .bad{color:#ff6b6b}
    .article-cta{margin-top:3.5rem;background:rgba(20,20,20,0.8);border:1px solid #2a2a2a;border-left:3px solid var(--accent-green);border-radius:12px;padding:2rem 2rem 2rem 1.75rem}
    .article-cta h3{font-size:1.1rem;font-weight:700;color:#fff;margin-bottom:0.6rem}
    .article-cta p{font-size:0.95rem;color:var(--text-soft);line-height:1.65;margin-bottom:1.25rem}
    .btn-cta{display:inline-flex;align-items:center;gap:0.5rem;font-size:0.95rem;font-weight:600;padding:0.75rem 1.5rem;background:var(--accent-red);color:white;border-radius:999px;text-decoration:none;transition:var(--transition)}
    .btn-cta:hover{background:var(--accent-red-dark);transform:translateY(-2px);box-shadow:0 12px 28px rgba(255,45,85,0.3)}
    .support-footer-layout{max-width:1200px;margin:0 auto;display:flex;flex-wrap:wrap;gap:60px 90px;align-items:flex-start}
    .support-footer-brand{flex:1 1 300px;max-width:340px;min-width:0}
    .support-footer-links{flex:2 1 500px;min-width:0;display:grid;grid-template-columns:repeat(2,minmax(180px,1fr));gap:45px 80px}
    .footer-link{color:var(--text-soft);text-decoration:none;display:block;padding:5px 0;transition:color 0.3s;line-height:2.1}
    .footer-link:hover{color:white}
    .newsletter-message{padding:8px 12px;border-radius:4px;font-weight:500}
    .newsletter-message.success{background:rgba(0,255,157,0.1);color:var(--accent-green);border:1px solid var(--accent-green)}
    .newsletter-message.error{background:rgba(255,45,85,0.1);color:var(--accent-red);border:1px solid var(--accent-red)}
    @media(max-width:900px){
      .article-outer{grid-template-columns:1fr;gap:0}
      .toc{position:static;border:1px solid #1e1e1e;border-radius:12px;padding:1.25rem 1.5rem;margin-bottom:3rem}
      .toc-cta{display:none}
    }
    @media(max-width:768px){
      nav{padding:1rem 5%}
      .article-hero{padding:calc(var(--nav-height) + 2rem) 5% 2rem;max-width:none}
      .article-outer{padding:2.5rem 5% 4.5rem}
      .support-footer-layout{gap:40px}
      .support-footer-brand{flex-basis:100%;max-width:none}
      .support-footer-links{width:100%;grid-template-columns:repeat(2,minmax(0,1fr));gap:28px 20px}
    }
    @media(max-width:480px){
      .logo{font-size:1.2rem}
      .support-footer-links{grid-template-columns:minmax(0,1fr);gap:24px}
      .article-hero h1{font-size:1.75rem}
    }`;

// ─── HTML template ────────────────────────────────────────────────────────────

function buildArticleHtml(slug, fm, bodyHtml) {
  const url        = `${SITE_URL}/articles/${slug}`;
  const title      = fm.title || 'Article';
  const desc       = fm.description || '';
  const keywords   = fm.keywords || '';
  const tag        = fm.tag || 'Mastering';
  const readTime   = fm.read_time || '5 min read';
  const seoTitle   = String(fm.seo_title || '').trim();
  const documentTitle = seoTitle || `${title} — Maxcren Music Services`;
  const ogTitle    = seoTitle || `${title} — Maxcren`;
  const twitterTitle = seoTitle || title;
  const publishedIso = isoDate(fm.date);
  const modifiedIso = isoDate(fm.updated) || publishedIso;
  const dateHuman  = formatDate(fm.date);
  const ctaHeading = fm.cta_heading || 'Ready to release?';
  const ctaBody    = fm.cta_body || 'Submit your mix and we\'ll handle the rest.';
  const ctaLabel   = fm.cta_link_label || 'See mastering services';
  const ctaUrl     = fm.cta_link_url || '/mixing-mastering';
  const authorName = String(fm.author || 'Caedmon Crosby').trim() || 'Caedmon Crosby';
  const authorByline = authorName === 'Caedmon Crosby'
    ? 'By Caedmon Crosby, lead engineer'
    : `By ${authorName}`;
  const faqItems   = normalizeFaq(fm.faq);
  const proseHtml  = `${bodyHtml}${buildFaqHtml(faqItems)}`;
  const faqJsonLd  = buildFaqJsonLd(faqItems);

  const tocItems = extractTocItems(proseHtml);
  const tocHtml  = buildTocHtml(tocItems, ctaHeading, ctaLabel, ctaUrl);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="description" content="${esc(desc)}">
  <meta name="keywords" content="${esc(keywords)}">
  <meta name="application-name" content="Maxcren Music Services">
  <meta name="apple-mobile-web-app-title" content="Maxcren Music Services">
  <meta property="og:title" content="${esc(ogTitle)}">
  <meta property="og:description" content="${esc(desc)}">
  <meta property="og:image" content="https://maxcren.com/og-image-rect.png">
  <meta property="og:url" content="${url}">
  <meta property="og:type" content="article">
  <meta property="og:site_name" content="Maxcren Music Services">
  <meta property="article:published_time" content="${publishedIso}">
  <meta property="article:author" content="${esc(authorName)}">
  <meta property="article:section" content="${esc(tag)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(twitterTitle)}">
  <meta name="twitter:description" content="${esc(desc)}">
  <meta name="twitter:image" content="https://maxcren.com/og-image-rect.png">
  <meta name="robots" content="index, follow">
  <link rel="canonical" href="${url}">
  <link rel="manifest" href="/site.webmanifest">
  <link rel="icon" href="/favicon.ico" type="image/x-icon">
  <title>${esc(documentTitle)}</title>
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "Article",
    "@id": "${url}#article",
    "headline": "${escJson(title)}",
    "description": "${escJson(desc)}",
    "url": "${url}",
    "datePublished": "${publishedIso}",
    "dateModified": "${modifiedIso}",
    "inLanguage": "en-US",
    "author": {
      "@type": "Person",
      "name": "${escJson(authorName)}",
      "url": "https://maxcren.com/about"
    },
    "publisher": { "@id": "https://maxcren.com/#organization" },
    "isPartOf": { "@id": "https://maxcren.com/articles#page" }
  }
  <\/script>
${faqJsonLd}  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/footer-fonts.css">
  <link rel="alternate" type="application/rss+xml" title="Maxcren Music Services articles" href="https://maxcren.com/articles/feed.xml">
  <link rel="stylesheet" href="/email-signup.css">
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.0/css/all.min.css" integrity="sha384-/o6I2CkkWC//PSjvWC/eYN7l3xM3tJm8ZzVkCOfp//W05QcE3mlGskpoHB6XqI+B" crossorigin="anonymous" referrerpolicy="no-referrer">
  <style>${ARTICLE_CSS}
  </style>
</head>
<body>
  <nav id="nav" role="navigation">
    <a href="/" class="logo translate" data-key="hero_h1">Maxcren Music Services</a>
    <div class="nav-links-wrapper">
      <div class="nav-links" id="main-nav-links">
        <a href="/" class="translate" data-key="nav_home">Home</a>
        <a href="/mixing-mastering" class="translate" data-key="nav_submit">Mixing/Mastering</a>
        <a href="/copyright" class="translate" data-key="nav_copyright">Copyright Registration</a>
        <a href="/about" class="translate" data-key="nav_why">About us</a>
      </div>
      <button class="more-btn" id="more-btn" aria-label="More menu" aria-expanded="false" aria-controls="more-dropdown" type="button">More &#9660;</button>
      <div class="more-dropdown" id="more-dropdown"></div>
    </div>
    <div class="nav-right">
      <select id="lang-select" class="lang-select" autocomplete="off">
        <option value="en">English</option>
        <option value="fr">Français</option>
        <option value="es">Español</option>
        <option value="de">Deutsch</option>
        <option value="it">Italiano</option>
      </select>
      <button id="account-btn" class="account-btn" aria-label="Account" title="Account">
        <i class="fa-regular fa-circle-user"></i>
      </button>
      <div id="account-dropdown" class="account-dropdown">
        <a href="/dashboard" id="manage-account-link" class="dropdown-item">Dashboard</a>
        <a href="/admin" id="nav-admin-link" class="dropdown-item" style="display:none;">Admin panel</a>
        <hr class="dropdown-divider">
        <a href="#" id="logout-link" class="dropdown-item logout">Sign out</a>
      </div>
    </div>
  </nav>

  <main id="main">
    <header class="article-hero">
      <a href="/articles" class="back-link"><i class="fas fa-arrow-left"></i> All articles</a>
      <div><span class="article-tag">${esc(tag)}</span></div>
      <h1>${esc(title)}</h1>
      <div class="article-byline">
        <span><i class="fa-regular fa-calendar"></i> ${dateHuman}</span>
        <span class="byline-divider">&middot;</span>
        <span><i class="fa-regular fa-clock"></i> ${esc(readTime)}</span>
        <span class="byline-divider">&middot;</span>
        <span>${esc(authorByline)}</span>
      </div>
    </header>

    <div class="article-outer">
${tocHtml}

      <article class="article-prose">
${proseHtml}
        <div class="article-cta">
          <h3>${esc(ctaHeading)}</h3>
          <p>${esc(ctaBody)}</p>
          <a href="${esc(ctaUrl)}" class="btn-cta">${esc(ctaLabel)} <i class="fas fa-arrow-right"></i></a>
        </div>
        <section class="email-signup" aria-labelledby="email-signup-title">
          <h2 id="email-signup-title" class="email-signup-title" data-key="articles.signup_h">Get new articles by email</h2>
          <p class="email-signup-text" data-key="articles.signup_p">One email each time a new article is published. You'll confirm by email first, and you can unsubscribe anytime.</p>
          <form class="email-signup-form" data-email-signup="articles" novalidate>
            <label for="email-signup-input" class="sr-only" data-key="articles.signup_label">Email address</label>
            <input id="email-signup-input" type="email" name="email" autocomplete="email" required placeholder="Email address" data-key="articles.signup_placeholder">
            <button type="submit" data-key="footer.subscribe">Subscribe</button>
          </form>
          <p class="email-signup-message" role="status" aria-live="polite" hidden></p>
        </section>
      </article>
    </div>
  </main>

  <footer class="support-footer" style="padding:60px 5% 40px;background:#0a0a0a;border-top:1px solid #222;color:var(--text-soft);font-size:clamp(0.85rem,2vw,0.95rem);position:relative;overflow-x:hidden;">
    <div class="support-footer-layout">
      <div class="support-footer-brand">
        <h3 class="translate" data-key="hero_h1" style="font-size:clamp(1.3rem,3vw,1.6rem);font-weight:700;color:#fff;margin-bottom:1.1rem;letter-spacing:-0.3px;">Maxcren Music Services</h3>
        <p class="translate" data-key="footer_tagline" style="line-height:1.55;max-width:310px;color:var(--text-soft);font-size:clamp(0.9rem,2vw,0.95rem);">Professional mastering, fixed-price mixing, and copyright support with clear pricing and revision flexibility.</p>
        <div style="margin-top:2.5rem;">
          <h4 data-key="footer.stay_updated" style="color:#fff;font-size:clamp(0.95rem,2vw,1.05rem);margin-bottom:1rem;font-weight:600;letter-spacing:0.5px;">Stay Updated</h4>
          <p class="translate" data-key="footer_newsletter_helper" style="color:var(--text-soft);font-size:clamp(0.85rem,2vw,0.9rem);margin-bottom:1.2rem;line-height:1.4;">Get new articles and Maxcren service updates by email. Unsubscribe anytime.</p>
          <form id="footer-newsletter-form" onsubmit="return false;" style="display:flex;gap:8px;max-width:320px;flex-wrap:wrap;justify-content:center;margin:0 auto;">
            <input type="email" id="footer-newsletter-email" placeholder="Enter your email" required style="flex:1;min-width:120px;padding:10px 14px;border:none;border-radius:6px;background:#161616;color:#e0e0e0;font-size:clamp(0.85rem,2vw,0.9rem);outline:none;">
            <button type="submit" id="footer-newsletter-submit" data-key="footer.subscribe" style="padding:10px clamp(12px,2vw,16px);background:var(--accent-red);color:white;border:none;border-radius:6px;font-size:clamp(0.8rem,1vw,0.9rem);font-weight:500;cursor:pointer;transition:var(--transition);white-space:nowrap;">Subscribe</button>
          </form>
          <div id="footer-newsletter-message" class="newsletter-message" style="display:none;margin-top:10px;font-size:0.85rem;"></div>
        </div>
      </div>
      <div class="support-footer-links">
        <div>
          <h4 class="translate" data-key="footer_help" style="color:#fff;font-size:clamp(0.95rem,2vw,1.05rem);margin-bottom:1.1rem;font-weight:600;letter-spacing:0.5px;">HELP &amp; SUPPORT</h4>
          <ul style="list-style:none;padding:0;margin:0;">
            <li><a href="mailto:support@maxcren.com?subject=Support%20Inquiry" target="_blank" class="footer-link translate" data-key="footer_support_button">Support</a></li>
            <li><a href="#" id="footer-feedback" class="footer-link translate" data-key="feedback_btn">Feedback</a></li>
            <li><a href="/faq" class="footer-link translate" data-key="faq_btn">FAQ</a></li>
          </ul>
        </div>
        <div>
          <h4 class="translate" data-key="footer_legal" style="color:#fff;font-size:clamp(0.95rem,2vw,1.05rem);margin-bottom:1.1rem;font-weight:600;letter-spacing:0.5px;">LEGAL</h4>
          <ul style="list-style:none;padding:0;margin:0;line-height:2.15;">
            <li><a href="/privacy-policy" class="footer-link translate" data-key="footer_privacy">Privacy Policy</a></li>
            <li><a href="/terms-of-service" class="footer-link" data-key="footer_tos">Terms of Service</a></li>
          </ul>
        </div>
        <div>
          <h4 class="translate" data-key="footer_company" style="color:#fff;font-size:clamp(0.95rem,2vw,1.05rem);margin-bottom:1.1rem;font-weight:600;letter-spacing:0.5px;">COMPANY</h4>
          <ul style="list-style:none;padding:0;margin:0;line-height:2.15;">
            <li><a href="/about" class="footer-link translate" data-key="footer_about">About Maxcren</a></li>
            <li><a href="/articles" class="footer-link">Articles</a></li>
          </ul>
        </div>
        <div>
          <h4 class="translate" data-key="footer_services" style="color:#fff;font-size:clamp(0.95rem,2vw,1.05rem);margin-bottom:1.1rem;font-weight:600;letter-spacing:0.5px;">SERVICES</h4>
          <ul style="list-style:none;padding:0;margin:0;line-height:2.15;">
            <li><a href="/mixing-mastering" class="footer-link translate" data-key="footer_mixing">Audio Mixing &amp; Mastering</a></li>
            <li><a href="/copyright" class="footer-link translate" data-key="footer_copyright_service">Copyright Registration</a></li>
          </ul>
        </div>
      </div>
    </div>
    <div style="margin:3rem 0 0;padding-top:2rem;position:relative;">
      <div style="position:absolute;top:0;left:0;right:0;height:1px;background:linear-gradient(90deg,transparent,var(--accent-red),var(--accent-green),var(--accent-red),transparent);background-size:300% 100%;animation:gradient-flow 8s linear infinite;"></div>
      <div style="display:flex;flex-direction:column;justify-content:center;align-items:center;gap:0.4rem;font-size:0.9rem;position:relative;z-index:1;text-align:center;">
        <p class="translate" data-key="footer_copyright" style="margin:0;">© 2026 Maxcren Music Services. All rights reserved.</p>
        <!-- PLACEHOLDER: same postal address as MAILING_ADDRESS in js/site-chrome.js. -->
        <p class="footer-mailing-address" style="margin:0;font-size:0.85rem;">Maxcren Music Services · <span data-mailing-address>[MY MAILING ADDRESS]</span></p>
      </div>
    </div>
  </footer>

  <script src="/js/page-interactions.js"></script>
  <script src="/js/public-language.js"></script>
  <script src="/js/public-nav.js"></script>
  <script src="/env.js"></script>
  <script src="/js/supabase-env.js"></script>
  <script src="/js/vendor/supabase-js.umd.min.js"></script>
  <script src="/js/feedback-core.js"></script>
  <script src="/js/translations.js"></script>
  <script src="/js/mobile-optimizations.js"></script>
  <script type="module" src="/js/nav-auth.js"></script>
  <script type="module" src="/js/footer-newsletter.js?v=20261007s"></script>
  <script src="/js/footer-feedback.js"></script>
  <form name="footer-feedback" method="POST" hidden aria-hidden="true">
    <input type="hidden" name="form-name" value="footer-feedback">
    <input type="text" name="bot-field">
    <input type="text" name="page">
    <textarea name="message"></textarea>
  </form>
  <script src="/js/checkbox-escape.js"></script>
  <script src="/js/article-format.js?v=20260822b"></script>
  <script>
    (function() {
      const headings = document.querySelectorAll('.article-prose h2[id]');
      const links = document.querySelectorAll('.toc a');
      if (!headings.length || !links.length) return;
      const observer = new IntersectionObserver(entries => {
        entries.forEach(e => {
          if (!e.isIntersecting) return;
          links.forEach(l => l.classList.remove('toc-active'));
          const active = document.querySelector('.toc a[href="#' + e.target.id + '"]');
          if (active) active.classList.add('toc-active');
        });
      }, { rootMargin: '-20% 0px -70% 0px' });
      headings.forEach(h => observer.observe(h));
    })();
  </script>
</body>
</html>`;
}

// ─── Articles index card generator ───────────────────────────────────────────

function buildIndexCard(slug, fm) {
  const dateHuman = formatDate(fm.date);
  return `
        <a href="/articles/${slug}" class="article-card">
          <span class="article-tag">${esc(fm.tag || 'Mastering')}</span>
          <h2>${esc(fm.title || '')}</h2>
          <p>${esc(fm.description || '')}</p>
          <div class="article-meta">
            <span><i class="fa-regular fa-calendar"></i> ${dateHuman}</span>
            <span><i class="fa-regular fa-clock"></i> ${esc(fm.read_time || '')}</span>
          </div>
          <span class="article-read-more">Read article <i class="fas fa-arrow-right"></i></span>
        </a>`;
}

/**
 * Find the position of the matching </div> for an opening <div> tag.
 * @param {string} html - full HTML string
 * @param {number} afterIndex - index just AFTER the opening <div ...> tag
 */
function findMatchingClosingDiv(html, afterIndex) {
  let depth = 1;
  let i = afterIndex;
  while (i < html.length && depth > 0) {
    const nextOpen  = html.indexOf('<div', i);
    const nextClose = html.indexOf('</div>', i);
    if (nextClose === -1) return -1;
    if (nextOpen !== -1 && nextOpen < nextClose) {
      depth++;
      i = nextOpen + 4;
    } else {
      depth--;
      if (depth === 0) return nextClose;
      i = nextClose + 6;
    }
  }
  return -1;
}

function updateIndexHtml(articles) {
  if (!fs.existsSync(INDEX_PATH)) {
    console.warn('  ⚠  articles/index.html not found — skipping index update');
    return;
  }

  let html = fs.readFileSync(INDEX_PATH, 'utf8');
  const gridOpen  = '<div class="articles-grid">';
  const gridClose = '</div>';

  const start = html.indexOf(gridOpen);
  if (start === -1) {
    console.warn('  ⚠  Could not find .articles-grid in index.html — skipping');
    return;
  }

  const afterOpen = start + gridOpen.length;
  const end = findMatchingClosingDiv(html, afterOpen);
  if (end === -1) {
    console.warn('  ⚠  Could not find matching </div> for .articles-grid — skipping');
    return;
  }

  // Sort newest first by publish date (the date shown on each card). gray-matter
  // parses YAML dates into Date objects, so compare ISO strings, not String(Date).
  // Ties fall back to the newer `updated`, then slug for a stable order.
  const sorted = [...articles].sort((a, b) =>
    isoDate(b.fm.date).localeCompare(isoDate(a.fm.date)) ||
    isoDate(b.fm.updated).localeCompare(isoDate(a.fm.updated)) ||
    a.slug.localeCompare(b.slug)
  );

  const cards = sorted.map(a => buildIndexCard(a.slug, a.fm)).join('\n');
  const newHtml =
    html.substring(0, start + gridOpen.length) +
    '\n' + cards + '\n\n      ' +
    html.substring(end);

  fs.writeFileSync(INDEX_PATH, newHtml, 'utf8');
  console.log(`  ✔  articles/index.html updated (${sorted.length} cards)`);
}

// ─── Sitemap patcher ──────────────────────────────────────────────────────────

function updateSitemap(articles) {
  if (!fs.existsSync(SITEMAP_PATH)) {
    console.warn('  ⚠  sitemap.xml not found — skipping');
    return;
  }

  let xml = fs.readFileSync(SITEMAP_PATH, 'utf8');
  let added = 0;
  let updated = 0;

  for (const { slug, fm } of articles) {
    const locUrl = `${SITE_URL}/articles/${slug}`;
    const dateIso = isoDate(fm.updated) || isoDate(fm.date) || new Date().toISOString().substring(0, 10);
    const locTag = `<loc>${locUrl}</loc>`;
    const locAt = xml.indexOf(locTag);

    if (locAt === -1) {
      const entry = `
  <url>
    <loc>${locUrl}</loc>
    <lastmod>${dateIso}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.8</priority>
  </url>`;
      xml = xml.replace('</urlset>', entry + '\n</urlset>');
      added++;
      continue;
    }

    const urlStart = xml.lastIndexOf('<url>', locAt);
    const urlEnd = xml.indexOf('</url>', locAt);
    if (urlStart === -1 || urlEnd === -1) continue;
    const block = xml.slice(urlStart, urlEnd);
    const next = /<lastmod>[^<]*<\/lastmod>/.test(block)
      ? block.replace(/<lastmod>[^<]*<\/lastmod>/, `<lastmod>${dateIso}</lastmod>`)
      : block.replace(locTag, `${locTag}\n    <lastmod>${dateIso}</lastmod>`);
    if (next !== block) {
      xml = xml.slice(0, urlStart) + next + xml.slice(urlEnd);
      updated++;
    }
  }

  if (added > 0 || updated > 0) {
    fs.writeFileSync(SITEMAP_PATH, xml, 'utf8');
    console.log(`  ✔  sitemap.xml — added ${added} URL(s), updated ${updated} lastmod value(s)`);
  } else {
    console.log('  ✔  sitemap.xml — article URLs already current');
  }
}

// ─── RSS feed ─────────────────────────────────────────────────────────────────

/** RFC 822 date for RSS, at 12:00 UTC on the given YYYY-MM-DD. */
function rssDate(value) {
  const iso = isoDate(value);
  if (!iso) return '';
  return new Date(`${iso}T12:00:00Z`).toUTCString();
}

function writeFeed(articles) {
  const sorted = [...articles]
    .filter(a => isoDate(a.fm.date))
    .sort((a, b) =>
      isoDate(b.fm.date).localeCompare(isoDate(a.fm.date)) || a.slug.localeCompare(b.slug)
    );
  // Newest publish or update date, so rebuilding without changes keeps the file identical.
  const newest = sorted
    .map(a => isoDate(a.fm.updated) || isoDate(a.fm.date))
    .sort()
    .pop();

  const items = sorted.map(({ slug, fm }) => {
    const url = `${SITE_URL}/articles/${slug}`;
    const author = String(fm.author || 'Caedmon Crosby').trim() || 'Caedmon Crosby';
    return `    <item>
      <title>${esc(fm.title || slug)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${rssDate(fm.date)}</pubDate>
      <dc:creator>${esc(author)}</dc:creator>
      <description>${esc(fm.description || '')}</description>
    </item>`;
  }).join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>Maxcren Music Services articles</title>
    <link>${SITE_URL}/articles</link>
    <description>Articles on mastering, mixing, and music copyright from Maxcren Music Services.</description>
    <language>en-us</language>
    <atom:link href="${SITE_URL}/articles/feed.xml" rel="self" type="application/rss+xml"/>
${newest ? `    <lastBuildDate>${rssDate(newest)}</lastBuildDate>\n` : ''}${items}
  </channel>
</rss>
`;
  fs.writeFileSync(FEED_PATH, xml, 'utf8');
  console.log(`  ✔  articles/feed.xml (${sorted.length} items)`);
}

// ─── Main ─────────────────────────────────────────────────────────────────────

function main() {
  if (!fs.existsSync(CONTENT_DIR)) {
    console.error(`Content directory not found: ${CONTENT_DIR}`);
    process.exit(1);
  }

  checkArticleEncoding();

  const files = fs.readdirSync(CONTENT_DIR).filter(f => f.endsWith('.md'));

  if (!files.length) {
    console.log('No markdown files found in content/articles/ — nothing to build.');
    return;
  }

  console.log(`\nBuilding ${files.length} article(s)…\n`);

  const allArticles = [];

  for (const file of files) {
    const slug = path.basename(file, '.md');
    const src  = fs.readFileSync(path.join(CONTENT_DIR, file), 'utf8');
    const { data: fm, content: body } = matter(src);

    allArticles.push({ slug, fm });

    if (fm.skip_build) {
      console.log(`  —  ${slug}  (skip_build: true — HTML not regenerated)`);
      continue;
    }

    const bodyHtml = marked.parse(body || '');
    const html     = buildArticleHtml(slug, fm, bodyHtml);
    const outPath  = path.join(ARTICLES_DIR, `${slug}.html`);

    fs.writeFileSync(outPath, html, 'utf8');
    console.log(`  ✔  articles/${slug}.html`);
  }

  console.log('');
  updateIndexHtml(allArticles);
  updateSitemap(allArticles);
  writeFeed(allArticles);
  console.log('\nDone.\n');
}

main();
