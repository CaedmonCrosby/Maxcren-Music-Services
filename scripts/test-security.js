/**
 * Security checks: RLS text, HTML escape, backup-code hashing, CSP.
 * Usage: node scripts/test-security.js
 * Exit 0 on pass, 1 on failure.
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");
const { createHash, webcrypto } = require("crypto");

const root = path.resolve(__dirname, "..");

function read(relPath) {
  return fs.readFileSync(path.join(root, relPath), "utf8");
}

function loadEsmExports(relPath, names) {
  const src = read(relPath);
  const sandbox = {
    module: { exports: {} },
    exports: {},
    require,
    console,
    Buffer,
    TextEncoder,
    Uint8Array,
    Array,
    String,
    crypto: webcrypto,
  };
  sandbox.globalThis = sandbox;
  const cjs = src
    .replace(/export\s+async\s+function\s+/g, "async function ")
    .replace(/export\s+function\s+/g, "function ");
  vm.runInNewContext(
    `${cjs}\nmodule.exports = { ${names.join(", ")} };`,
    sandbox,
    { timeout: 3000, filename: relPath },
  );
  return sandbox.module.exports;
}

function lastIndex(haystack, needle) {
  return haystack.toLowerCase().lastIndexOf(needle.toLowerCase());
}

function assertDroppedNotRecreated(sql, policyName, label) {
  const dropIdx = lastIndex(sql, `drop policy if exists "${policyName}"`);
  const createIdx = lastIndex(sql, `create policy "${policyName}"`);
  assert.ok(dropIdx >= 0, `${label}: missing DROP for ${policyName}`);
  assert.ok(createIdx < 0 || createIdx < dropIdx, `${label}: ${policyName} is recreated after drop`);
}

const failures = [];
function check(name, fn) {
  try {
    const result = fn();
    if (result && typeof result.then === "function") {
      return result.then(
        () => {
          console.log("PASS", name);
        },
        (err) => {
          failures.push({ name, error: err.message || String(err) });
          console.error("FAIL", name, err.message || err);
        },
      );
    }
    console.log("PASS", name);
    return Promise.resolve();
  } catch (err) {
    failures.push({ name, error: err.message || String(err) });
    console.error("FAIL", name, err.message || err);
    return Promise.resolve();
  }
}

async function main() {
  const harden = read("supabase/harden_rls_security.sql");
  const authSchema = read("supabase/auth_schema.sql");
  const hygiene = read("supabase/advisor_hygiene.sql");
  const p0 = read("supabase/add_p0_p3_ops.sql");
  const previewSql = read("supabase/add_preview_submissions.sql");
  const headers = read("_headers");
  const toastSrc = read("js/undo-toast.js");
  const adminSrc = read("js/admin.js");
  const settingsSrc = read("js/account-settings.js");
  const authPageSrc = read("js/auth-page.js");
  const cookieSrc = read("js/supabase-client.js");

  await check("no client INSERT/UPDATE policy on app_roles", () => {
    assertDroppedNotRecreated(harden, "Users can insert own app role", "harden");
    assertDroppedNotRecreated(authSchema, "Users can insert own app role", "auth_schema");
    assertDroppedNotRecreated(hygiene, "Users can insert own app role", "advisor_hygiene");
    assert.ok(!/create policy "Users can update own app role"/i.test(harden));
    assert.ok(harden.includes("handle_new_user_profile"));
    assert.ok(/on conflict \(user_id\) do nothing/i.test(harden));
  });

  await check("non-admin service_requests UPDATE cannot set privileged columns", () => {
    assert.ok(harden.includes("protect_service_request_privileged_columns"));
    assert.ok(/new\.status\s*:=\s*old\.status/.test(harden));
    assert.ok(/new\.deliverable_paths\s*:=\s*old\.deliverable_paths/.test(harden));
    assert.ok(/new\.payment_amount_cents\s*:=\s*old\.payment_amount_cents/.test(harden));
    assert.ok(/new\.payment_intent_id\s*:=\s*old\.payment_intent_id/.test(harden));
    assert.ok(/new\.rejection_reason\s*:=\s*old\.rejection_reason/.test(harden));
    assert.ok(harden.includes("public.is_admin()"));
    assert.ok(harden.includes("client_resubmit_request"));
    assert.ok(harden.includes("client_reopen_for_revision"));
    const dashboardSrc = read("js/dashboard.js");
    const correctionSrc = read("js/dashboard/copyright-correction.js");
    assert.ok(dashboardSrc.includes("client_reopen_for_revision"));
    assert.ok(!/\.update\(\{\s*status:\s*"active"/.test(dashboardSrc));
    assert.ok(correctionSrc.includes("client_resubmit_request"));
    assert.ok(!/\.update\([\s\S]*status:\s*"resubmitted"/.test(correctionSrc));
  });

  await check("escapeHtml turns XSS payload into text", () => {
    const { escapeHtml } = loadEsmExports("js/html-escape.js", ["escapeHtml"]);
    const raw = "<img src=x onerror=alert(1)>";
    const out = escapeHtml(raw);
    assert.ok(!out.includes("<img"), out);
    assert.ok(out.includes("&lt;img"), out);
    assert.ok(!out.includes("onerror=alert(1)>"), out);
    assert.ok(adminSrc.includes("from \"./html-escape.js\"") || adminSrc.includes("from './html-escape.js'"));
    assert.ok(adminSrc.includes("escapeHtml("));
    assert.ok(!adminSrc.includes('.replace(/</g, "&lt;")'));
    assert.ok(!adminSrc.includes('.replace(/</g,"&lt;")'));
    assert.ok(toastSrc.includes("textContent"));
    assert.ok(!/innerHTML\s*=\s*`<span>\$\{String\(message/.test(toastSrc));
  });

  await check("backup-code persist path stores a hash, not the displayed code", async () => {
    const { hashBackupCode, normalizeBackupCode } = loadEsmExports(
      "js/backup-code-hash.js",
      ["hashBackupCode", "normalizeBackupCode"],
    );
    const displayed = "A1B2-C3D4";
    const hashed = await hashBackupCode(displayed);
    const expected = createHash("sha256")
      .update(normalizeBackupCode(displayed), "utf8")
      .digest("hex");
    assert.strictEqual(hashed, expected);
    assert.notStrictEqual(hashed, displayed);
    assert.notStrictEqual(hashed, normalizeBackupCode(displayed));
    assert.strictEqual(hashed.length, 64);
    assert.ok(settingsSrc.includes("hashBackupCode"));
    assert.ok(!/code_hash:\s*String\(code/.test(settingsSrc));
    assert.ok(authPageSrc.includes("hashBackupCode"));
    assert.ok(/digest\s*\(/.test(harden));
  });

  await check("CSP nonce drops script-src unsafe-inline", () => {
    const { buildCsp, applyNonceToHtml } = loadEsmExports("functions/csp.js", [
      "buildCsp",
      "applyNonceToHtml",
    ]);
    const nonce = "testdeadbeef";
    const csp = buildCsp(nonce);
    assert.ok(csp.includes(`'nonce-${nonce}'`), csp);
    assert.ok(/script-src [^;]*'nonce-/.test(csp), csp);
    const scriptSrc = (csp.match(/script-src ([^;]+)/) || [, ""])[1];
    assert.ok(!scriptSrc.includes("'unsafe-inline'"), scriptSrc);
    const middleware = read("functions/_middleware.js");
    assert.ok(middleware.includes("buildCsp"));
    assert.ok(middleware.includes("applyNonceToHtml"));
    const headerCsp = headers.split(/\r?\n/).filter((line) => /^\s*Content-Security-Policy\s*:/i.test(line));
    assert.strictEqual(headerCsp.length, 0, "static _headers must not also send CSP (would AND with nonce policy)");
    const rewritten = applyNonceToHtml('<script>alert(1)</script><script src="/js/x.js"></script>', nonce);
    assert.ok(rewritten.includes(`<script nonce="${nonce}">`), rewritten);
    assert.ok(rewritten.includes(`<script nonce="${nonce}" src="/js/x.js">`), rewritten);
  });

  await check("session cookie is HttpOnly via /api/session, not document.cookie", () => {
    const sessionApi = read("functions/api/session.js");
    assert.ok(sessionApi.includes("HttpOnly"));
    assert.ok(sessionApi.includes("SameSite=Lax"));
    assert.ok(sessionApi.includes("sb-access-token"));
    assert.ok(cookieSrc.includes('fetch("/api/session"') || cookieSrc.includes("fetch('/api/session'"));
    assert.ok(cookieSrc.includes("persistAccessTokenCookie"));
    assert.ok(!/document\.cookie\s*=\s*`sb-access-token/.test(cookieSrc));
    assert.ok(!/document\.cookie\s*=\s*`sb-access-token/.test(authPageSrc));
    const adminHtml = read("admin.html");
    const dashHtml = read("dashboard.html");
    assert.ok(!adminHtml.includes("sb-access-token="));
    assert.ok(!dashHtml.includes("sb-access-token="));
  });

  await check("public edge functions call durable rate limits", () => {
    const rateSql = read("supabase/add_edge_rate_limits.sql");
    assert.ok(rateSql.includes("claim_edge_rate_limit"));
    assert.ok(rateSql.includes("edge_rate_limits"));
    const previewFn = read("supabase/functions/submit-preview-request/index.ts");
    const feedbackFn = read("supabase/functions/submit-feedback/index.ts");
    const resetFn = read("supabase/functions/send-password-reset-email/index.ts");
    assert.ok(previewFn.includes("enforceRateLimit"));
    assert.ok(previewFn.includes("preview-upload"));
    assert.ok(feedbackFn.includes("enforceRateLimit"));
    assert.ok(resetFn.includes("enforceRateLimit"));
    assert.ok(resetFn.includes("password-reset-email"));
  });

  await check("homepage avoids render-blocking webfonts and a huge remote hero", () => {
    const indexHtml = read("index.html");
    assert.ok(indexHtml.includes("/images/hero-studio-800.webp"));
    assert.ok(!/fonts\.googleapis\.com/.test(indexHtml));
    assert.ok(!/font-awesome/i.test(indexHtml));
    assert.ok(!/images\.unsplash\.com\/photo-1511379938547-c1f69419868d\?q=80&w=2070/.test(indexHtml));
  });

  await check("footer top line is a solid 1px #262626 bar", () => {
    const css = read("footer-fonts.css");
    const chrome = read("js/site-chrome.js");
    assert.ok(/height:\s*1px\s*!important/.test(css));
    assert.ok(css.includes("background:#262626 !important"));
    assert.ok(!css.includes("animation: gradient-flow"));
    assert.ok(chrome.includes("height:1px"));
    assert.ok(chrome.includes("background:#262626"));
    assert.ok(!chrome.includes("animation:gradient-flow"));
    assert.ok(!chrome.includes("height:2px"));
  });

  await check("passkey 2FA is registered after password", () => {
    const sql = read("supabase/add_passkey_mfa.sql");
    const fn = read("supabase/functions/passkey-mfa/index.ts");
    const client = read("js/supabase-client.js");
    const authPage = read("js/auth-page.js");
    const settings = read("js/account-settings.js");
    assert.ok(sql.includes("passkey_mfa_credentials"));
    assert.ok(sql.includes("passkey_mfa_session_ok"));
    assert.ok(fn.includes("register-options"));
    assert.ok(fn.includes('authenticatorAttachment: "platform"'));
    assert.ok(fn.includes("client-device"));
    assert.ok(fn.includes("auth-verify"));
    assert.ok(client.includes("getPasskeyMfaStatus"));
    assert.ok(authPage.includes("handlePasskeyChallenge"));
    assert.ok(settings.includes("addPasskeyMfa"));
    assert.ok(fn.includes("challengeFromCredential"));
    assert.ok(fn.includes("findPasskeyChallenge"));
    assert.ok(authPage.includes("passkeyAuthInFlight"));
    assert.ok(authPage.includes("reportable: true"));
    const errSrc = read("js/error-reporting.js");
    assert.ok(errSrc.includes("/unexpected authentication/i"));
  });

  await check("trusted device 2FA lasts at least a week", () => {
    const sql = read("supabase/add_mfa_trusted_devices.sql");
    const clientSrc = read("js/supabase-client.js");
    const emailFn = read("supabase/functions/email-mfa/index.ts");
    assert.ok(sql.includes("mfa_trusted_devices"));
    assert.ok(sql.includes("trust_mfa_device"));
    assert.ok(sql.includes("make_interval(days => days)"));
    assert.ok(clientSrc.includes("trust_mfa_device"));
    assert.ok(clientSrc.includes("MFA_TRUST_DAYS = 7"));
    assert.ok(clientSrc.includes("isMfaDeviceTrusted"));
    assert.ok(clientSrc.includes("revokeMfaDevices"));
    assert.ok(clientSrc.includes("localStorage.removeItem(MFA_DEVICE_KEY)"));
    assert.ok(emailFn.includes("7 * 24 * 60 * 60 * 1000"));
    const authPage = read("js/auth-page.js");
    assert.ok(authPage.includes("trustCurrentMfaDevice"));
    assert.ok(authPage.includes("getMfaMethodPriority"));
    assert.ok(!/isMfaDeviceTrusted\(\)/.test(authPage.split("getSecondFactorNeeds")[1]?.split("function ")[0] || ""));
  });

  await check("2FA method order is user-configurable and required after logout", () => {
    const clientSrc = read("js/supabase-client.js");
    const authPage = read("js/auth-page.js");
    const settings = read("js/account-settings.js");
    const settingsHtml = read("account-settings.html");
    const sql = read("supabase/add_mfa_method_priority.sql");
    assert.ok(sql.includes("mfa_method_priority"));
    assert.ok(clientSrc.includes("saveMfaMethodPriority"));
    assert.ok(authPage.includes("needs.priority"));
    assert.ok(settings.includes("initMfaPriority"));
    assert.ok(settingsHtml.includes("mfa-priority-list"));
    const authHtml = read("auth.html");
    assert.ok(authHtml.includes('id="auth-session-check"'));
    assert.ok(authHtml.includes("data-session-check"));
    const redirectFn = authPage.slice(authPage.indexOf("async function redirectIfLoggedIn"), authPage.indexOf("async function handleLogin"));
    assert.ok(redirectFn.includes("holdSessionCheck"));
    assert.ok(redirectFn.indexOf("holdSessionCheck") < redirectFn.indexOf("await getSession"));
    assert.ok(authPage.includes("userEdited"));
    const signOutFn = clientSrc.slice(clientSrc.indexOf("export async function signOut"));
    assert.ok(signOutFn.includes("revokeMfaDevices"));
  });

  await check("home hero: free sample primary, See pricing secondary", () => {
    const indexHtml = read("index.html");
    assert.ok(indexHtml.includes('<a href="/free-mastering-sample" class="btn btn-submit translate" data-key="btn_about">Get my free 30-second sample</a>'));
    assert.ok(indexHtml.includes('<a href="/mixing-mastering" class="btn btn-learn translate" data-key="btn_pricing">See pricing</a>'));
    const hero = indexHtml.slice(indexHtml.indexOf('<div class="hero-buttons">'), indexHtml.indexOf('<div class="hero-highlights">'));
    assert.ok(hero.length > 0 && !hero.includes("Book Master Only"));
    const mm = read("mixing-mastering.html");
    assert.ok(mm.includes('id="submission-form"'));
  });

  await check("article TOC script is external and no page uses javascript: URLs", () => {
    const tpl = read("scripts/build-articles.js");
    assert.ok(tpl.includes('src="/js/article-toc.js'));
    assert.ok(!/<script>\s*\(function\(\) \{\s*const headings/.test(tpl));
    assert.ok(fs.existsSync(path.join(root, "js/article-toc.js")));
    const pages = fs.readdirSync(root).filter((f) => f.endsWith(".html"))
      .concat(fs.readdirSync(path.join(root, "articles")).filter((f) => f.endsWith(".html")).map((f) => `articles/${f}`));
    for (const page of pages) assert.ok(!/href=["']javascript:/i.test(read(page)), page);
  });

  await check("email 2FA codes are shown plainly, with no copy link", () => {
    const emailFn = read("supabase/functions/email-mfa/index.ts");
    const authHtml = read("auth.html");
    assert.ok(!fs.existsSync(path.join(root, "copy-2fa.html")));
    assert.ok(!emailFn.includes("copy-2fa"));
    assert.ok(!emailFn.includes("<a "));
    assert.ok(!/#0f172a|#94a3b8|#38bdf8/i.test(emailFn));
    assert.ok(emailFn.includes("subject: `${code} is your Maxcren verification code`"));
    assert.ok(emailFn.includes("text: `${code} is your Maxcren verification code."));
    assert.ok(emailFn.includes("user-select:all"));
    assert.ok(!read("account-settings.html").includes("copy-email-mfa-code-btn"));
    assert.ok(read("js/account-settings.js").includes("Remove this passkey?"));
    assert.ok(!authHtml.includes("copy-mfa-email-code-btn"));
  });

  await check("admin yellow banners are scoped to a panel", () => {
    const adminHtml = read("admin.html");
    const adminSrc = read("js/admin.js");
    assert.ok(adminHtml.includes('data-admin-feedback-for="notifications"'));
    assert.ok(adminHtml.includes('data-admin-feedback-for="inbox"'));
    assert.ok(adminHtml.includes('data-admin-feedback-for="requests"'));
    assert.ok(adminSrc.includes("inferAdminPanel"));
    assert.ok(adminSrc.includes("getAdminPanelFeedbackHost"));
    assert.ok(adminSrc.includes("if (isInboundEmailNotification(n)) return false"));
  });

  await check("form-check copy is not offered as an error report", () => {
    const { shouldOfferErrorReport, isNonReportableMessage } = loadEsmExports(
      "js/error-reporting.js",
      ["shouldOfferErrorReport", "isNonReportableMessage"],
    );
    const instructional = [
      "Send a code first to turn email 2FA on or off.",
      "Enter your current password.",
      "New password and confirmation do not match.",
      "Current password is incorrect.",
      "That code is incorrect.",
    ];
    for (const message of instructional) {
      assert.ok(isNonReportableMessage(message), message);
      assert.strictEqual(
        shouldOfferErrorReport(message, { isError: true }),
        false,
        message,
      );
    }
    assert.strictEqual(
      shouldOfferErrorReport(
        "The operation is not allowed at this time because the page does not have focus.",
        { isError: true },
      ),
      false,
    );
    assert.strictEqual(
      shouldOfferErrorReport("Can't reach Microsoft password manager", { isError: true }),
      false,
    );
    assert.strictEqual(
      shouldOfferErrorReport("Passkey setup was cancelled.", { isError: true }),
      false,
    );
    assert.strictEqual(
      shouldOfferErrorReport("Unable to save settings.", { isError: true }),
      true,
    );
    assert.strictEqual(
      shouldOfferErrorReport("Session does not match the signed-in account.", { isError: true }),
      true,
    );

    const feedbackFn = read("supabase/functions/submit-feedback/index.ts");
    const feedbackCore = read("js/feedback-core.js");
    const adminSrc = read("js/admin.js");
    const errorReporting = read("js/error-reporting.js");
    assert.ok(adminSrc.includes('item._free_preview ? "preview-tracks"'));
    assert.ok(adminSrc.includes("inferFileBucket"));
    assert.ok(errorReporting.includes("error-report-trigger"));
    assert.ok(errorReporting.includes("button: button || snapshot.button"));
    assert.ok(feedbackCore.includes("error-report-trigger"));
    assert.ok(feedbackFn.includes("slimReportContextForNotification"));
    assert.ok(feedbackFn.includes("button: String(reportContext?.button"));
    assert.ok(feedbackFn.includes("isInstructionalClientMessage"));
    assert.ok(feedbackFn.includes('kind === "issue" && isInstructionalClientMessage(message)'));
    assert.ok(feedbackFn.includes("ignored: true"));
    assert.ok(feedbackCore.includes("isNonReportableMessage"));
    assert.ok(feedbackCore.includes("ignored: true"));
    for (const snippet of [
      "send a code first",
      "enter your current password",
      "confirmation do not match",
      "current password is incorrect",
      "that code is incorrect",
    ]) {
      assert.ok(feedbackFn.includes(snippet), snippet);
    }
  });

  await check("no anon write on preview-tracks; preview RPC omits extra PII", () => {
    assertDroppedNotRecreated(p0, "Anon can upload preview tracks", "add_p0_p3_ops");
    assert.ok(harden.toLowerCase().includes('drop policy if exists "anon can upload preview tracks"'));
    const previewFn = harden.split("create function public.get_preview_by_token")[1] || "";
    const returnsBlock = previewFn.split("language sql")[0] || "";
    assert.ok(!/client_notes/.test(returnsBlock), returnsBlock);
    assert.ok(!/track_path/.test(returnsBlock), returnsBlock);
    assert.ok(!/access_token/.test(returnsBlock), returnsBlock);
    assert.ok(!/s\.client_notes/.test(previewSql));
    assert.ok(!/s\.track_path/.test(previewSql));
    const mm = read("mixing-mastering.html");
    assert.ok(mm.includes("signed-upload"));
    assert.ok(!/storage\/v1\/object\/preview-tracks\//.test(mm));
    assert.ok(!/onclick\s*=/.test(mm));
  });

  await check("privileged jobs and profile money columns are not public", () => {
    const profileSql = read("supabase/harden_profile_privileges.sql");
    const referralSql = read("supabase/complete_referral_system_migration.sql");
    const cleanup = read("supabase/functions/cleanup-payment-drafts/index.ts");
    const followup = read("supabase/functions/send-referral-followup/index.ts");
    const mixGuide = read("supabase/functions/send-mix-guide/index.ts");
    const webhook = read("supabase/functions/resend-webhook/index.ts");
    const deleteUser = read("supabase/functions/delete-user/index.ts");
    const pagesDelete = read("functions/api/delete-user.js");
    const fetchMail = read("supabase/functions/fetch-received-email/index.ts");
    const previewReady = read("supabase/functions/notify-preview-ready/index.ts");
    const signup = read("supabase/functions/send-password-reset-email/index.ts");
    const client = read("js/supabase-client.js");

    assert.ok(profileSql.includes("protect_profile_privileged_columns"));
    assert.ok(/new\.earned_credits\s*:=\s*old\.earned_credits/.test(profileSql));
    assert.ok(/new\.email_mfa_enabled\s*:=\s*old\.email_mfa_enabled/.test(profileSql));
    assert.ok(profileSql.includes("auth.uid() is distinct from referred_user_id"));
    assert.ok(profileSql.includes("grant execute on function public.reserve_referral_credits(uuid, integer) to service_role"));
    assert.ok(!/GRANT EXECUTE ON FUNCTION public\.reserve_referral_credits\(uuid, integer\) TO authenticated/i.test(referralSql));
    assert.ok(referralSql.includes("IS DISTINCT FROM 'service_role'"));
    assert.ok(cleanup.includes("requireServiceRoleOrAdmin"));
    assert.ok(cleanup.includes("Math.max(DEFAULT_HOLD_HOURS"));
    assert.ok(followup.includes("requireServiceRoleOrAdmin"));
    assert.ok(!followup.includes('request.method !== "POST" && request.method !== "GET"'));
    assert.ok(mixGuide.includes("enforceRateLimit"));
    assert.ok(mixGuide.includes("mix-guide-email"));
    assert.ok(!mixGuide.includes("Email delivery failed: ${errBody}"));
    assert.ok(!webhook.includes("skipping signature verification"));
    assert.ok(webhook.includes("RESEND_WEBHOOK_SECRET is not configured."));
    assert.ok(!webhook.includes("if (request.method === \"GET\")"));
    assert.ok(deleteUser.includes("passkey_mfa_credentials"));
    assert.ok(deleteUser.includes("email_mfa_challenges"));
    assert.ok(pagesDelete.includes("passkeyRecentlyUsed"));
    assert.ok(pagesDelete.includes("verifyEmailLoginCode"));
    assert.ok(!fetchMail.includes("profile?.is_admin"));
    assert.ok(!fetchMail.includes('select("is_admin, role")'));
    assert.ok(!previewReady.includes("profiles.role"));
    assert.ok(!previewReady.includes('from("profiles")'));
    assert.ok(signup.includes("process_referral_signup"));
    assert.ok(client.includes("referralCode: referralCode || \"\""));
    assert.ok(!client.includes('rpc("process_referral_signup"'));
  });

  if (failures.length) {
    console.error(`\n${failures.length} security check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll security checks passed.");
}

main().catch((err) => {
  console.error("FAIL test runner", err);
  process.exit(1);
});
