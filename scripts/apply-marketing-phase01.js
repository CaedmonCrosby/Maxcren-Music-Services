/**
 * Phase 0–1 marketing conversion copy (UTF-8 safe).
 * Run: node scripts/apply-marketing-phase01.js
 */
const fs = require("fs");
const path = require("path");

const REVISION =
  "1 revision round on standard single-song orders; Pro includes 3 rounds ($29/month). Bundle notes each round for fastest turnaround.";

function read(file) {
  return fs.readFileSync(file, "utf8");
}
function write(file, text) {
  fs.writeFileSync(file, text, "utf8");
  console.log("updated", file);
}
function replaceAll(text, pairs) {
  let out = text;
  for (const [from, to] of pairs) {
    if (!out.includes(from)) {
      console.warn("  miss:", JSON.stringify(from).slice(0, 80));
      continue;
    }
    out = out.split(from).join(to);
  }
  return out;
}

// ── index.html ─────────────────────────────────────────────────────────────
{
  let t = read("index.html");
  t = replaceAll(t, [
    [
      'data-key="index.hero_subline">Mastering from $49 &nbsp;·&nbsp; Mixing from $99 &nbsp;·&nbsp; Copyright Filing</p>',
      'data-key="index.hero_subline">Master Only <strong>$49</strong> · Mix + Master <strong>$99</strong> · Copyright from <strong>$79</strong></p>',
    ],
    [
      'data-key="btn_submit">Start My Release</a>',
      'data-key="btn_submit">Get a release-ready master</a>',
    ],
    [
      'data-key="btn_about">See how it works</a>',
      'data-key="btn_about">Hear a $0.00 preview</a>',
    ],
    [
      'href="#how-it-works" class="btn btn-learn translate" data-key="btn_about"',
      'href="/mixing-mastering#free-preview-form" class="btn btn-learn translate" data-key="btn_about"',
    ],
    [
      'data-key="index.hl3">? Revision rounds included</span>',
      `data-key="index.hl3">✓ ${REVISION}</span>`,
    ],
    [
      'data-key="index.hl1">? Human review on every request</span>',
      'data-key="index.hl1">✓ Human review on every request</span>',
    ],
    [
      'data-key="index.hl2">? Reference-led finishing</span>',
      'data-key="index.hl2">✓ Reference-led finishing</span>',
    ],
    [
      'data-key="index.hl4">? Dashboard tracking built in</span>',
      'data-key="index.hl4">✓ Dashboard tracking built in</span>',
    ],
    [
      'data-key="index.hl5">? Copyright bundle available</span>',
      'data-key="index.hl5">✓ Copyright bundle · save 20%</span>',
    ],
    [
      'data-key="index.svc1_price">Starting at $49 / song</div>',
      'data-key="index.svc1_price">$49 / song · fixed</div>',
    ],
    [
      'data-key="index.svc1_li1">Reference-led mastering with revision rounds</li>',
      `data-key="index.svc1_li1">${REVISION}</li>`,
    ],
    [
      'data-key="index.svc2_price2">Mix and Master</span>',
      'data-key="index.svc2_price2">Mix and Master · most artists choose this</span>',
    ],
    [
      'data-key="index.svc3_li3">20% bundle savings with audio work</li>',
      'data-key="index.svc3_li3">Bundle with audio &amp; save ~$30 on Standard filing (20%)</li>',
    ],
    [
      "Limited spots · No card · No account",
      "1–2 business days · No card · No account",
    ],
    [
      "Get my free 30s preview — $0.00 →",
      "Get my 30s master preview — $0.00 →",
    ],
    [
      "Get my free 30s preview — $0.00",
      "Get my 30s master preview — $0.00",
    ],
    [
      "? Your actual track, not a demo",
      "✓ Your actual track, not a demo",
    ],
    [
      "? Personally reviewed — not automated",
      "✓ Personally reviewed — not automated",
    ],
    [
      "? No card, no account, no obligation",
      "✓ No card, no account, no obligation",
    ],
    [
      "? Most artists book the full service after hearing it",
      "✓ Most artists book the full master after hearing it",
    ],
    [
      'data-key="index.svc2_li1">Reference-led direction and mix-readiness feedback</li>',
      'data-key="index.svc2_li1">Studios often charge $150–$400+ · Maxcren from $49 fixed</li>',
    ],
  ]);

  // Insert proof bar after hero highlights if not present
  if (!t.includes("id=\"proof-bar\"")) {
    t = t.replace(
      "</div>\n</section>\n\n<section class=\"section section-tight\" id=\"how-it-works\">",
      `</div>
  <div id="proof-bar" style="margin-top:1.75rem;display:flex;flex-wrap:wrap;gap:0.65rem 1.25rem;justify-content:center;font-size:0.86rem;color:var(--text-soft);">
    <span><strong data-key="index.proof_turnaround" style="color:var(--text);">2–4 business days</strong> for a single song</span>
    <span>·</span>
    <span><strong style="color:var(--text);">Human</strong> review — not a generic AI chain</span>
    <span>·</span>
    <span><strong style="color:var(--text);">$49 / $99</strong> fixed singles</span>
  </div>
</section>

<section class="section section-tight" id="how-it-works">`
    );
  }

  // Featured badge on mix+master card
  if (!t.includes("Most artists choose")) {
    t = t.replace(
      '<article class="service-card service-card-featured">\n      <img src="https://images.unsplash.com/photo-1511379938547-c1f69419868d',
      '<article class="service-card service-card-featured">\n      <span style="position:absolute;top:12px;right:12px;background:linear-gradient(90deg,var(--accent-red),var(--accent-green));color:#04140e;font-size:0.7rem;font-weight:800;padding:4px 10px;border-radius:999px;letter-spacing:0.04em;text-transform:uppercase;z-index:2;">Most choose this</span>\n      <img src="https://images.unsplash.com/photo-1511379938547-c1f69419868d'
    );
  }

  write("index.html", t);
}

// ── mixing-mastering.html ──────────────────────────────────────────────────
{
  let t = read("mixing-mastering.html");
  t = replaceAll(t, [
    [
      "Bundle with Copyright and Save 20%",
      "Bundle copyright &amp; save 20%—protect the master you’re finishing",
    ],
    [
      "Get my free 30s preview — $0.00",
      "Get my 30s master preview — $0.00",
    ],
    [
      "<strong>1 free or 3 with subscription</strong>",
      `<strong>${REVISION}</strong>`,
    ],
    [
      "1 free revision without subscription, 3 with subscription until the final passes feel right. No pressure to accept a version that still feels off.",
      `${REVISION} No pressure to accept a version that still feels off.`,
    ],
    [
      "<li>Reference-led notes and revision rounds</li>",
      `<li>${REVISION}</li>`,
    ],
    [
      "<li>Reference notes, revision rounds, and delivery support</li>",
      `<li>${REVISION} Delivery support included.</li>`,
    ],
    [
      "<td>1 free or 3 with subscription</td>",
      "<td>1 round standard · 3 with Pro ($29/month)</td>",
    ],
    [
      '<td class="highlight">1 free or 3 with subscription</td>',
      '<td class="highlight">1 round standard · 3 with Pro ($29/month)</td>',
    ],
    [
      "<strong>1 free revision without subscription, 3 with</strong>",
      `<strong>${REVISION}</strong>`,
    ],
  ]);

  // Post-preview paid CTA after free preview form success already has CTA; strengthen section title
  t = t.replace(
    "Not ready to book? Hear your track mastered first.",
    "Not ready to book? Hear a 30s master preview for $0.00—then unlock the full file for $49."
  );

  // Emphasize Mix and Master package card
  if (!t.includes("Most artists choose this") && t.includes('data-plan-card="mix-and-master"')) {
    t = t.replace(
      '<article class="package-card featured" data-plan-card="mix-and-master">',
      '<article class="package-card featured" data-plan-card="mix-and-master" style="position:relative;">\n          <span style="position:absolute;top:12px;right:12px;background:linear-gradient(90deg,#ff2d55,#00ff9d);color:#04140e;font-size:0.68rem;font-weight:800;padding:3px 9px;border-radius:999px;text-transform:uppercase;">Most choose this</span>'
    );
  }

  // Price-first subhead near hero if present
  t = t.replace(
    "Work directly with Maxcren Music Services for human mix and mastering on singles, EPs, and albums. Fixed-price singles stay simple at $49 and $99",
    "Fixed singles: Master Only $49 · Mix + Master $99 (most artists). Human finishing on singles, EPs, and albums. Plans stay simple at $49 and $99"
  );

  write("mixing-mastering.html", t);
}

// ── FAQ + about revision unify ─────────────────────────────────────────────
{
  let t = read("FAQ.html");
  t = replaceAll(t, [
    [
      "1 free revision without subscription, 3 with subscription for standard service requests so you can reach the sound you want. Please bundle requested changes per round for the fastest turnaround.",
      `${REVISION}`,
    ],
  ]);
  // JSON-LD text
  t = t.replace(
    /1 free revision without subscription, 3 with subscription for standard service requests so you can reach the sound you want\. Please bundle requested changes per round for the fastest turnaround\./g,
    REVISION
  );
  write("FAQ.html", t);
}

{
  let t = read("about.html");
  t = replaceAll(t, [
    [
      "You get multiple revision rounds at no extra cost. The goal is not our idea of perfect — it's your satisfaction. If the master doesn't feel right after your first listen, we adjust. 1 free revision without subscription, 3 with subscription means we keep working until the outcome matches your vision.",
      `The goal is not our idea of perfect — it's your satisfaction. ${REVISION}`,
    ],
    [
      "Like our mastering service, mixing plus mastering includes 1 free revision without subscription, 3 with subscription until you are satisfied. The working product focuses on refined mixes, final release masters, and a structured revision flow rather than extra format promises that are not part of the current booking flow.",
      `Like our mastering service, mixing plus mastering includes the same policy: ${REVISION} The working product focuses on refined mixes, final release masters, and a structured revision flow.`,
    ],
  ]);
  write("about.html", t);
}

// ── copyright.html ─────────────────────────────────────────────────────────
{
  let t = read("copyright.html");
  t = replaceAll(t, [
    [
      "Register your music without getting buried in the paperwork.",
      "Don't leave your master unprotected—register without drowning in paperwork.",
    ],
    [
      "Starting at $79 with government filing fees already included in the package quote.",
      "From $79 · government filing fees included—no surprise $45–$85 later.",
    ],
  ]);

  // Most popular badge on Standard package card
  if (!t.includes("Most popular") && t.includes("<h3>Standard</h3>")) {
    t = t.replace(
      "<h3>Standard</h3>",
      '<h3>Standard <span style="display:inline-block;margin-left:8px;font-size:0.65rem;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;background:linear-gradient(90deg,#ff2d55,#00ff9d);color:#04140e;padding:3px 8px;border-radius:999px;vertical-align:middle;">Most popular</span></h3>'
    );
  }

  // Bundle cross-sell if not present
  if (!t.includes('id="audio-bundle-note"')) {
    const anchor = "From $79 · government filing fees included—no surprise $45–$85 later.";
    if (t.includes(anchor)) {
      t = t.split(anchor).join(
        `${anchor}<p id="audio-bundle-note" style="margin-top:0.85rem;font-size:0.92rem;color:var(--text-soft);">Already finishing audio with Maxcren? Bundle filing and <strong style="color:var(--text);">save 20%</strong> on Standard—protect the master you’re paying to perfect.</p>`
      );
    }
  }

  write("copyright.html", t);
}

// ── payment.html ───────────────────────────────────────────────────────────
{
  let t = read("payment.html");
  t = replaceAll(t, [
    [
      "We keep unpaid drafts for 48 hours so you can leave and come back from your dashboard without rebuilding the request.",
      "Your unpaid request is held for 48 hours—complete payment before the hold expires or the draft and uploads may be removed. Resume anytime from your dashboard.",
    ],
  ]);

  if (!t.includes("id=\"payment-value-stack\"")) {
    t = t.replace(
      '<div class="summary-stack">',
      `<div id="payment-value-stack" style="margin:0 0 1rem;padding:0.85rem 1rem;border-radius:12px;border:1px solid rgba(255,255,255,0.1);background:rgba(255,255,255,0.03);font-size:0.88rem;line-height:1.5;color:var(--muted,#94a3b8);">
          <strong style="color:inherit;opacity:0.95;display:block;margin-bottom:0.35rem;">What you’re securing</strong>
          Human finishing · ${REVISION} · Dashboard delivery · 48-hour draft hold
        </div>
        <div class="summary-stack">`
    );
  }

  write("payment.html", t);
}

// ── payment-page.js copy ───────────────────────────────────────────────────
{
  const file = "js/payment-page.js";
  if (fs.existsSync(file)) {
    let t = read(file);
    t = replaceAll(t, [
      [
        "Your request draft is saved. Pay now, or leave this page and resume payment from your dashboard before the 48-hour hold expires.",
        "Draft saved. Pay now to lock your place—or resume from your dashboard before the 48-hour hold expires (then the draft may be removed).",
      ],
    ]);
    write(file, t);
  }
}

console.log("Done Phase 0–1 copy application.");
console.log("Canonical revision policy:", REVISION);
