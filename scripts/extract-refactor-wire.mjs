/**
 * Wire extracted modules into dashboard.js and admin.js.
 * Handles CRLF; uses marker-based slice replacements.
 */
import fs from "fs";

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

function sliceReplace(source, startMarker, endMarker, replacement, label) {
  const start = source.indexOf(startMarker);
  if (start < 0) fail(`${label}: start not found → ${JSON.stringify(startMarker.slice(0, 70))}`);
  const end = source.indexOf(endMarker, start);
  if (end < 0) fail(`${label}: end not found → ${JSON.stringify(endMarker.slice(0, 70))}`);
  return source.slice(0, start) + replacement + source.slice(end);
}

function braceEnd(source, fnStart) {
  const brace = source.indexOf("{", fnStart);
  if (brace < 0) return -1;
  let depth = 0;
  for (let i = brace; i < source.length; i++) {
    if (source[i] === "{") depth++;
    else if (source[i] === "}") {
      depth--;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

// ---------------------------------------------------------------------------
// dashboard.js
// ---------------------------------------------------------------------------
{
  const path = "js/dashboard.js";
  let s = fs.readFileSync(path, "utf8");
  // Normalize to LF for surgery; restore CRLF at end if original had it
  const useCrlf = s.includes("\r\n");
  s = s.replace(/\r\n/g, "\n");

  if (s.includes('from "./account-theme.js"')) {
    console.log("dashboard.js already wired — skipping");
  } else {
    const importAnchor = `} from "./request-benefits.js";`;
    if (!s.includes(importAnchor)) fail("dashboard import anchor missing");
    s = s.replace(
      importAnchor,
      `} from "./request-benefits.js";
import {
  applyAccountTheme,
  normalizeAppearanceTheme,
  writeStoredAppearanceTheme,
  ACCOUNT_THEME_PRESETS,
  ACCOUNT_THEME_STORAGE_KEY,
} from "./account-theme.js";
import {
  needsCopyrightCorrection,
  isCopyrightRequest as isCopyrightRequestShared,
  openCopyrightCorrectionModal as openCopyrightCorrectionModalShared,
  submitCopyrightCorrection,
  createFixFilingButton,
} from "./dashboard/copyright-correction.js";
import {
  getDeliverablePaths,
  buildFinishedMasterPanel as buildFinishedMasterPanelShared,
} from "./dashboard/deliverables.js";`,
    );

    // Remove theme constants
    s = sliceReplace(
      s,
      'const ACCOUNT_THEME_STORAGE_KEY = "maxcren-account-theme-v1";\n',
      "const elements = {",
      "",
      "theme constants",
    );

    // Remove theme functions
    s = sliceReplace(
      s,
      "function normalizeAppearanceTheme(themePreference) {",
      "function syncShortcutHints() {",
      "",
      "theme functions",
    );

    // Replace copyright block through handleCopyrightCorrectionSubmit
    const copyrightReplacement = `function isCopyrightRequest(request) {
  return isCopyrightRequestShared(request);
}

function canUploadCopyrightRecord(request) {
  return Boolean(request?.id) && isCopyrightRequest(request) && request.status !== "cancelled";
}

async function handleCopyrightCorrectionSubmit(request, { fileInput, notesEl, submitBtn, panel, closeModal } = {}) {
  if (!state.currentUser || !request?.id) return;
  const notes = String(notesEl?.value || "").trim();
  const file = fileInput?.files?.[0] || null;
  const statusEl = panel?.querySelector(".copyright-correction-status");

  if (!notes) {
    if (statusEl) {
      statusEl.style.color = "#fca5a5";
      statusEl.textContent = "Please describe what you fixed (even a short note helps us refile correctly).";
    }
    notesEl?.focus();
    return;
  }

  const idleLabel = submitBtn?.textContent || "Submit corrections";
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = "Sending…";
  }
  if (statusEl) {
    statusEl.style.color = "#94a3b8";
    statusEl.textContent = "Saving your corrections…";
  }

  try {
    const data = await submitCopyrightCorrection(request, {
      notes,
      file,
      currentUser: state.currentUser,
      getAttachmentPaths,
      uploadAttachment,
      maxBytes: MAX_ATTACHMENT_SIZE_BYTES,
    });

    const idx = state.requests.findIndex((r) => Number(r.id) === Number(request.id));
    if (idx >= 0) {
      state.requests[idx] = {
        ...state.requests[idx],
        ...data,
        rejection_reason: state.requests[idx].rejection_reason,
        rejection_date: state.requests[idx].rejection_date,
      };
    }

    closeModal?.();
    document.getElementById("copyright-correction-modal")?.remove();
    renderRequests(state.requests);

    const successMsg = "Corrections submitted. Status is now “Corrections received — under review.” We’ll refile and update you.";
    if (typeof showDashboardFlash === "function") {
      showDashboardFlash(successMsg, { isWarning: false });
    } else if (elements.flashBanner && elements.flashBannerCopy) {
      elements.flashBannerCopy.textContent = successMsg;
      elements.flashBanner.hidden = false;
      elements.flashBanner.classList.add("is-visible");
      elements.flashBanner.style.background = "linear-gradient(90deg, rgba(16,185,129,0.2), rgba(0,255,157,0.08))";
      elements.flashBanner.style.borderBottomColor = "rgba(52,211,153,0.45)";
      elements.flashBanner.style.color = "#a7f3d0";
    }
    setFeedback(elements.historyFeedback, successMsg, false);
  } catch (error) {
    const msg = error?.message || "Unable to submit corrections. Try again or email support@maxcren.com.";
    if (statusEl) {
      statusEl.style.color = "#fca5a5";
      statusEl.textContent = msg;
    }
    if (elements.flashBanner && elements.flashBannerCopy) {
      elements.flashBannerCopy.textContent = msg;
      elements.flashBanner.hidden = false;
      elements.flashBanner.classList.add("is-visible");
      elements.flashBanner.style.background = "linear-gradient(90deg, rgba(249,191,75,0.16), rgba(255,45,85,0.08))";
      elements.flashBanner.style.borderBottomColor = "rgba(249,191,75,0.4)";
      elements.flashBanner.style.color = "#ffe29e";
    }
    setFeedback(elements.historyFeedback, msg, true);
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = idleLabel;
    }
  }
}

`;

    s = sliceReplace(
      s,
      "function isCopyrightRequest(request) {",
      "const COPYRIGHT_CORRECTION_EXTENSIONS = new Set([",
      copyrightReplacement,
      "copyright block",
    );

    // Drop unused correction file validators (keep validateCopyrightRecordFile)
    s = sliceReplace(
      s,
      "const COPYRIGHT_CORRECTION_EXTENSIONS = new Set([",
      "function validateCopyrightRecordFile(file) {",
      "",
      "correction extensions",
    );

    if (s.includes("function validateCopyrightCorrectionFile(file) {")) {
      s = sliceReplace(
        s,
        "function validateCopyrightCorrectionFile(file) {",
        "function createStatusPill(status) {",
        "",
        "validateCopyrightCorrectionFile",
      );
    }

    // Deliverables thin wrappers
    const delivReplacement = `function buildFinishedMasterPanel(request, { compact = false } = {}) {
  return buildFinishedMasterPanelShared(request, {
    compact,
    createAttachmentButton,
    onAfterDownload: (req) => {
      const reviewEl = document.getElementById(\`delivery-review-\${req?.id}\`);
      if (reviewEl && !state.deliveryReviewsByRequestId?.[String(req.id)]) {
        window.setTimeout(() => {
          reviewEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
          reviewEl.style.boxShadow = "0 0 0 1px rgba(0,255,157,0.35), 0 12px 36px rgba(0,0,0,0.35)";
          window.setTimeout(() => {
            reviewEl.style.boxShadow = "";
          }, 2600);
        }, 600);
      }
    },
  });
}

function createDeliverableControls(request) {
  return buildFinishedMasterPanel(request, { compact: true });
}

`;

    s = sliceReplace(
      s,
      "function getDeliverablePaths(request) {",
      "function openRequestFeedSections",
      delivReplacement,
      "deliverables",
    );

    // Modal-only action banner + modal wrappers
    const hostReplacement = `/** Ensure the top Action needed host exists even if HTML deploy is stale. */
function ensureCopyrightActionNeededHost() {
  let section = document.getElementById("copyright-action-needed");
  if (!section) {
    section = document.createElement("section");
    section.id = "copyright-action-needed";
    section.className = "dash-section section-anchor";
    section.hidden = true;
    section.innerHTML = \`
      <div class="section-row"><h2>Action needed — copyright filing</h2></div>
      <div class="card" style="border-color:rgba(239,68,68,0.35);background:linear-gradient(165deg,rgba(127,29,29,0.18),rgba(15,23,42,0.4));">
        <div class="card-body" style="display:grid;gap:1rem;">
          <p id="copyright-action-needed-intro" class="section-copy" style="margin:0;font-size:0.9rem;line-height:1.5;color:#fecaca;"></p>
          <div id="copyright-action-needed-list"></div>
        </div>
      </div>\`;
    const tip = document.getElementById("dashboard-desk-tip");
    const feed = document.getElementById("request-feed");
    const shell = document.querySelector(".page-shell");
    if (tip?.parentNode) {
      tip.parentNode.insertBefore(section, tip.nextSibling);
    } else if (feed?.parentNode) {
      feed.parentNode.insertBefore(section, feed);
    } else if (shell) {
      shell.prepend(section);
    } else {
      document.body.prepend(section);
    }
  }

  elements.copyrightActionNeeded = section;
  elements.copyrightActionNeededList = document.getElementById("copyright-action-needed-list");
  elements.copyrightActionNeededIntro = document.getElementById("copyright-action-needed-intro");
  return section;
}

function openCopyrightCorrectionModal(request) {
  return openCopyrightCorrectionModalShared(request, {
    onSubmit: handleCopyrightCorrectionSubmit,
  });
}

function renderCopyrightActionNeeded(requests) {
  const section = ensureCopyrightActionNeededHost();
  const list = elements.copyrightActionNeededList;
  if (!section || !list) return;

  // Modal-first: slim list + Fix buttons (full form only in the modal)
  const needingAction = (requests || []).filter(needsCopyrightCorrection);
  list.innerHTML = "";
  if (!needingAction.length) {
    section.hidden = true;
    return;
  }

  section.hidden = false;
  if (elements.copyrightActionNeededIntro) {
    elements.copyrightActionNeededIntro.textContent = needingAction.length === 1
      ? "The Copyright Office rejected a filing. Tap Fix this filing to send corrections."
      : \`\${needingAction.length} copyright filings need your attention.\`;
  }

  needingAction.forEach((request) => {
    const row = document.createElement("div");
    row.style.cssText = "display:flex;flex-wrap:wrap;gap:0.65rem;align-items:center;justify-content:space-between;padding:0.75rem 0;border-top:1px solid rgba(248,113,113,0.2);";
    if (!list.children.length) row.style.borderTop = "none";

    const left = document.createElement("div");
    left.style.cssText = "display:grid;gap:0.2rem;min-width:0;";
    const title = document.createElement("strong");
    title.style.cssText = "font-size:0.95rem;color:#fff;";
    title.textContent = request.title || \`Copyright request #\${request.id}\`;
    const meta = document.createElement("span");
    meta.style.cssText = "font-size:0.8rem;color:#fca5a5;";
    meta.textContent = \`#\${request.id} · \${getStatusLabel(request.status)}\`;
    left.append(title, meta);

    const btn = createFixFilingButton(request, {
      onClick: (req) => openCopyrightCorrectionModal(req),
    });
    row.append(left, btn);
    list.appendChild(row);
  });
}

function focusCopyrightActionNeeded(requestOrId) {
  let request = null;
  if (requestOrId && typeof requestOrId === "object") {
    request = requestOrId;
  } else if (requestOrId != null) {
    request = (state.requests || []).find((r) => Number(r.id) === Number(requestOrId));
  } else {
    request = (state.requests || []).find(needsCopyrightCorrection);
  }

  if (request) {
    openCopyrightCorrectionModal(request);
    return;
  }

  renderCopyrightActionNeeded(state.requests || []);
  const section = ensureCopyrightActionNeededHost();
  if (!section || section.hidden) {
    if (elements.flashBanner && elements.flashBannerCopy) {
      elements.flashBannerCopy.textContent = "No rejected copyright filings need action right now.";
      elements.flashBanner.hidden = false;
      elements.flashBanner.classList.add("is-visible");
    }
    return;
  }
  section.scrollIntoView({ behavior: "smooth", block: "start" });
}

`;

    s = sliceReplace(
      s,
      "/** Ensure the top Action needed host exists even if HTML deploy is stale. */",
      "function renderRequests(requests) {",
      hostReplacement,
      "host/modal/banner",
    );

    if (useCrlf) s = s.replace(/\n/g, "\r\n");
    fs.writeFileSync(path, s);
    console.log("wired dashboard.js →", s.length, "chars");
  }
}

// ---------------------------------------------------------------------------
// admin.js — shared theme only
// ---------------------------------------------------------------------------
{
  const path = "js/admin.js";
  let s = fs.readFileSync(path, "utf8");
  const useCrlf = s.includes("\r\n");
  s = s.replace(/\r\n/g, "\n");

  if (s.includes('from "./account-theme.js"')) {
    console.log("admin.js already wired — skipping");
  } else {
    const importAnchor = `import { lockBodyScroll, unlockBodyScroll, trapOverlayScroll } from "./scroll-lock.js";`;
    if (!s.includes(importAnchor)) fail("admin import anchor missing");
    s = s.replace(
      importAnchor,
      `import { lockBodyScroll, unlockBodyScroll, trapOverlayScroll } from "./scroll-lock.js";
import {
  applyAccountTheme,
  normalizeAppearanceTheme,
  writeStoredAppearanceTheme,
  clearStoredAppearanceTheme,
  resetAccountThemeToDefault,
  ACCOUNT_THEME_PRESETS,
  ACCOUNT_THEME_STORAGE_KEY,
} from "./account-theme.js";`,
    );

    s = sliceReplace(
      s,
      'const ACCOUNT_THEME_STORAGE_KEY = "maxcren-account-theme-v1";\n',
      "function isAdminDetailsModalOpen() {",
      "",
      "admin theme constants",
    );

    const themeStart = s.indexOf("function normalizeAppearanceTheme(themePreference) {");
    if (themeStart < 0) fail("admin theme start not found");
    const resetStart = s.indexOf("function resetAccountThemeToDefault() {", themeStart);
    if (resetStart < 0) fail("admin resetAccountThemeToDefault not found");
    let end = braceEnd(s, resetStart);
    if (end < 0) fail("admin resetAccountThemeToDefault end not found");
    while (s[end] === "\n") end++;
    s = s.slice(0, themeStart) + s.slice(end);

    if (useCrlf) s = s.replace(/\n/g, "\r\n");
    fs.writeFileSync(path, s);
    console.log("wired admin.js →", s.length, "chars");
  }
}

console.log("done");
