/**
 * Canonical public nav + footer. Pages keep a <nav id="nav"> and
 * <footer class="support-footer"> shell; this script fills both so
 * menus stay identical without duplicating markup.
 */
(function initSiteChrome() {
  "use strict";

  const path = String(window.location.pathname || "/").replace(/\/+$/, "") || "/";
  const skip = /\/(admin|dashboard|account-settings|auth|payment|free-preview)(\.html)?$/i.test(path)
    || path.startsWith("/admin");
  if (skip) return;

  const prefix = path.includes("/articles/") ? ".." : ".";

  function navHtml() {
    return `
  <a href="/" class="logo translate" data-key="hero_h1">Maxcren Music Services</a>
  <div class="nav-links-wrapper">
    <div class="nav-links" id="main-nav-links">
      <a href="/" class="translate" data-key="nav_home">Home</a>
      <a href="/mixing-mastering" class="translate" data-key="nav_submit">Mixing & mastering</a>
      <a href="/copyright" class="translate" data-key="nav_copyright">Copyright filing</a>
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
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="8" r="3.2"/><path d="M5.5 19.2c.8-3.2 3.4-5.2 6.5-5.2s5.7 2 6.5 5.2"/></svg>
    </button>
    <div id="account-dropdown" class="account-dropdown">
      <a href="/dashboard" id="manage-account-link" class="dropdown-item">Dashboard</a>
      <a href="/admin" id="nav-admin-link" class="dropdown-item" style="display:none;">Admin panel</a>
      <hr class="dropdown-divider" style="display:none;">
      <a href="#" id="logout-link" class="dropdown-item logout" style="display:none;">Sign out</a>
    </div>
  </div>`;
  }

  function footerHtml() {
    return `
  <div class="support-footer-layout">
    <div class="support-footer-brand">
      <h3 class="translate" data-key="hero_h1" style="font-size:clamp(1.3rem,3vw,1.6rem); font-weight:700; color:#fff; margin-bottom:1.1rem; letter-spacing:-0.3px;">Maxcren Music Services</h3>
      <p class="translate" data-key="footer_tagline" style="line-height:1.55; max-width:310px; color:var(--text-soft); font-size:clamp(0.9rem,2vw,0.95rem);">
        Mastering, mixing, and copyright filing. Fixed prices. A person on the session.
      </p>
      <div style="margin-top:2.5rem;">
        <h4 data-key="footer.stay_updated" style="color:#fff; font-size:clamp(0.95rem,2vw,1.05rem); margin-bottom:1rem; font-weight:600; letter-spacing:0.5px;">Stay updated</h4>
        <p class="translate" data-key="footer_newsletter_helper" style="color:var(--text-soft); font-size:clamp(0.85rem,2vw,0.9rem); margin-bottom:1.2rem; line-height:1.4;">
          Get new articles and Maxcren service updates by email. Unsubscribe anytime.
        </p>
        <form id="footer-newsletter-form" novalidate style="display:flex; gap:8px; max-width:320px; flex-wrap:wrap; justify-content:center; margin:0 auto;">
          <input type="text" id="footer-newsletter-first-name" placeholder="First name" aria-label="First name" name="first_name" autocomplete="given-name" maxlength="50" required style="flex:1 1 100%; min-width:120px; padding:10px 14px; border:none; border-radius:8px; background:#161616; color:#e0e0e0; font-size:clamp(0.85rem,2vw,0.9rem); outline:none;">
          <input type="email" id="footer-newsletter-email" placeholder="Enter your email" required style="flex:1; min-width:120px; padding:10px 14px; border:none; border-radius:8px; background:#161616; color:#e0e0e0; font-size:clamp(0.85rem,2vw,0.9rem); outline:none;">
          <button type="submit" id="footer-newsletter-submit" data-key="footer.subscribe" style="padding:10px clamp(12px,2vw,16px); background:var(--accent-red,#ff2d55); color:white; border:none; border-radius:999px; font-size:clamp(0.8rem,1vw,0.9rem); font-weight:500; cursor:pointer; white-space:nowrap;">Subscribe</button>
        </form>
        <div id="footer-newsletter-message" class="newsletter-message" style="display:none; margin-top:10px; font-size:0.85rem;"></div>
      </div>
    </div>
    <div class="support-footer-links">
      <div>
        <h4 class="translate" data-key="footer_help" style="color:#fff;font-size:1.05rem;margin-bottom:1.1rem;font-weight:600;letter-spacing:0.5px;">Help &amp; support</h4>
        <ul style="list-style:none;padding:0;margin:0;line-height:2.15;">
          <li><a href="mailto:support@maxcren.com?subject=Support%20Inquiry" class="footer-link translate" data-key="footer_support_button">Support</a></li>
          <li><a href="#" id="footer-feedback" class="footer-link translate" data-key="feedback_btn">Feedback</a></li>
          <li><a href="/faq" class="footer-link translate" data-key="faq_btn">FAQ</a></li>
        </ul>
      </div>
      <div>
        <h4 class="translate" data-key="footer_legal" style="color:#fff;font-size:1.05rem;margin-bottom:1.1rem;font-weight:600;letter-spacing:0.5px;">Legal</h4>
        <ul style="list-style:none;padding:0;margin:0;line-height:2.15;">
          <li><a href="/privacy-policy" class="footer-link translate" data-key="footer_privacy">Privacy policy</a></li>
          <li><a href="/terms-of-service" class="footer-link" data-key="footer_tos">Terms of service</a></li>
        </ul>
      </div>
      <div>
        <h4 class="translate" data-key="footer_company" style="color:#fff;font-size:1.05rem;margin-bottom:1.1rem;font-weight:600;letter-spacing:0.5px;">Company</h4>
        <ul style="list-style:none;padding:0;margin:0;line-height:2.15;">
          <li><a href="/about" class="footer-link translate" data-key="footer_about">About Maxcren</a></li>
          <li><a href="/articles/" class="footer-link">Articles</a></li>
        </ul>
      </div>
      <div>
        <h4 class="translate" data-key="footer_services" style="color:#fff;font-size:1.05rem;margin-bottom:1.1rem;font-weight:600;letter-spacing:0.5px;">Services</h4>
        <ul style="list-style:none;padding:0;margin:0;line-height:2.15;">
          <li><a href="/mixing-mastering" class="footer-link translate" data-key="footer_mixing">Mixing &amp; mastering</a></li>
          <li><a href="/copyright" class="footer-link translate" data-key="footer_copyright_service">Copyright filing</a></li>
        </ul>
      </div>
    </div>
  </div>
  <div style="max-width:1200px; margin:3rem auto 0; padding:2rem 0 0; position:relative; width:100%; box-sizing:border-box;">
    <div class="footer-gradient-bar" style="height:1px;width:100%;margin:0 auto 1.25rem;background:#262626;" aria-hidden="true"></div>
    <div style="display:flex; justify-content:center; align-items:center; font-size:0.9rem; text-align:center;">
      <p class="translate" data-key="footer_copyright" style="margin:0;">© 2026 Maxcren Music Services. All rights reserved.</p>
    </div>
  </div>`;
  }

  function ensureNav() {
    let nav = document.getElementById("nav");
    if (!nav) {
      nav = document.querySelector("body > nav");
    }
    if (!nav) {
      nav = document.createElement("nav");
      nav.id = "nav";
      nav.setAttribute("role", "navigation");
      document.body.insertBefore(nav, document.body.firstChild);
    }
    nav.id = "nav";
    nav.setAttribute("role", "navigation");
    nav.innerHTML = navHtml();
  }

  function ensureFooter() {
    let footer = document.querySelector("footer.support-footer");
    if (!footer) {
      if (document.querySelector("footer.portal-footer")) return;
      footer = document.createElement("footer");
      footer.className = "support-footer";
      footer.style.cssText = "padding:60px 5% 40px;background:#0f0f0f;border-top:1px solid #262626;color:var(--text-soft,#a0a0a0);font-size:clamp(0.85rem,2vw,0.95rem);position:relative;overflow-x:hidden;";
      const scripts = document.querySelector("script");
      if (scripts && scripts.parentNode === document.body) {
        document.body.insertBefore(footer, scripts);
      } else {
        document.body.appendChild(footer);
      }
    }
    footer.innerHTML = footerHtml();
    void prefix;
  }

  // Keep the footer signup form on the page until js/footer-newsletter.js
  // attaches its own submit handler (CSP blocks inline onsubmit attributes).
  document.addEventListener("submit", (event) => {
    if (event.target instanceof HTMLFormElement && event.target.id === "footer-newsletter-form") {
      event.preventDefault();
    }
  }, true);

  // Render as soon as the static nav/footer are parsed. Pages that load this
  // script synchronously at the end of <body> are still "loading" here; waiting
  // for DOMContentLoaded would replace the nav after public-nav.js, the account
  // menu and the language select have bound to the old nodes (no mobile Menu).
  const navParsed = document.getElementById("nav") || document.querySelector("body > nav");
  const footerParsed = document.querySelector("footer.support-footer, footer.portal-footer");

  if (document.readyState !== "loading" || (navParsed && footerParsed)) {
    ensureNav();
    ensureFooter();
  } else if (navParsed) {
    ensureNav();
    document.addEventListener("DOMContentLoaded", ensureFooter);
  } else {
    document.addEventListener("DOMContentLoaded", () => {
      ensureNav();
      ensureFooter();
    });
  }
})();
