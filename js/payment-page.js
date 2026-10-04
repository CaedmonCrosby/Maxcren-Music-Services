import { formatLocalDateTime } from "./date-formatting.js";
import { renderFeedbackMessage } from "./error-reporting.js?v=20260829a";
import { requireAuth, supabase } from "./supabase-client.js?v=20260905b";

const refs = {
  pageHeading: document.getElementById("payment-page-heading"),
  pageCopy: document.getElementById("payment-page-copy"),
  summaryAmount: document.getElementById("summary-amount"),
  summaryAmountMeta: document.getElementById("summary-amount-meta"),
  summaryService: document.getElementById("summary-service"),
  summaryPlan: document.getElementById("summary-plan"),
  summaryExpiry: document.getElementById("summary-expiry"),
  summaryNote: document.getElementById("summary-note"),
  banner: document.getElementById("payment-banner"),
  statusPill: document.getElementById("payment-status-pill"),
  elementStatus: document.getElementById("payment-element-status"),
  cardTitle: document.getElementById("payment-card-title"),
  cardCopy: document.getElementById("payment-card-copy"),
  cancelDraftButton: document.getElementById("cancel-draft-btn"),
  submitButton: document.getElementById("submit-payment-btn"),
  fallbackActions: document.getElementById("payment-fallback-actions"),
  fallbackPrimary: document.getElementById("payment-fallback-primary"),
  fallbackSecondary: document.getElementById("payment-fallback-secondary"),
};

const state = {
  requestId: 0,
  checkoutSession: null,
  checkoutUrl: null,
  busy: false,
};

// ─── URL helpers ─────────────────────────────────────────────────────────────

function getPaymentPagePath() {
  const pathname = window.location.pathname || "/payment";
  const normalizedPath = pathname === "/" ? "/payment" : pathname.replace(/\.html$/i, "");
  return normalizedPath || "/payment";
}

function getRequestIdFromSearch() {
  const params = new URLSearchParams(window.location.search);
  const fromUrl = Number(
    params.get("request_id")
      || params.get("draft_id")
      || params.get("id")
      || "0",
  );
  if (fromUrl > 0) return fromUrl;

  // Recovery: free-preview / dashboard may have stashed the latest pending draft.
  try {
    const stored = Number(sessionStorage.getItem("maxcren_pending_payment_request_id") || "0");
    if (stored > 0) {
      const next = new URL(window.location.href);
      next.searchParams.set("request_id", String(stored));
      window.history.replaceState({}, "", next.pathname + next.search + next.hash);
      return stored;
    }
  } catch {
    /* ignore */
  }
  return 0;
}

function getCheckoutSessionIdFromSearch() {
  return String(
    new URLSearchParams(window.location.search).get("checkout_session_id") || "",
  ).trim();
}

function getCheckoutCancelledFromSearch() {
  return new URLSearchParams(window.location.search).has("checkout_cancelled");
}

function cleanReturnParamsFromUrl() {
  const params = new URLSearchParams(window.location.search);
  let changed = false;
  ["checkout_session_id", "checkout_cancelled"].forEach((key) => {
    if (params.has(key)) {
      params.delete(key);
      changed = true;
    }
  });
  if (!changed) return;
  const nextSearch = params.toString();
  const nextUrl =
    getPaymentPagePath() +
    (nextSearch ? "?" + nextSearch : "") +
    (window.location.hash || "");
  window.history.replaceState({}, "", nextUrl);
}

// ─── Formatting helpers ───────────────────────────────────────────────────────

function formatAmount(amountCents, currency = "usd") {
  const amount = Number(amountCents || 0);
  const normalizedCurrency = String(currency || "usd").toUpperCase();
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: normalizedCurrency,
    }).format(amount / 100);
  } catch {
    return "$" + (amount / 100).toFixed(2);
  }
}

function formatExpiry(value) {
  return formatLocalDateTime(
    value,
    { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" },
    "Unknown",
  );
}

function getAudioCheckoutLabel(checkout) {
  if (checkout?.category !== "mixing") {
    return checkout?.category_label || "Service";
  }
  const planCode = String(checkout?.plan_code || "").trim().toLowerCase();
  if (planCode === "master only") return "Mastering";
  if (planCode === "project bundle") return "Project bundle";
  return checkout?.category_label || "Mixing / mastering";
}

function getAudioRequestNoun(checkout) {
  const checkoutLabel = getAudioCheckoutLabel(checkout);
  if (checkoutLabel === "Mastering") return "mastering request";
  if (checkoutLabel === "Project bundle") return "project bundle request";
  return "mixing / mastering request";
}

// ─── UI helpers ───────────────────────────────────────────────────────────────

function setBanner(message, tone = "info", options = {}) {
  if (!refs.banner) return;
  if (!message) {
    refs.banner.hidden = true;
    refs.banner.replaceChildren();
    refs.banner.className = "banner info";
    return;
  }
  refs.banner.hidden = false;
  const text = String(message || "");
  // Expected UX states (expired draft, missing id) — don't solicit "Report error".
  const expectedUx =
    /draft expired after 48 hours/i.test(text)
    || /draft id is missing/i.test(text)
    || /start a new request when you are ready/i.test(text);
  renderFeedbackMessage(refs.banner, text, {
    isError: tone === "error",
    reportable: options.reportable ?? (expectedUx ? false : "auto"),
    source: "Payment page",
    reportContext: {
      request_id: state.requestId || null,
      checkout_session_id: getCheckoutSessionIdFromSearch() || null,
      path: window.location.pathname,
      search: window.location.search,
      ...(options.reportContext || {}),
    },
  });
  refs.banner.className = "banner " + tone;
}

function setStatusPill(message, tone = "idle") {
  if (!refs.statusPill) return;
  refs.statusPill.textContent = message;
  refs.statusPill.className = "status-pill " + tone;
}

function setElementStatus(message) {
  if (!refs.elementStatus) return;
  refs.elementStatus.hidden = !message;
  refs.elementStatus.textContent = message || "";
}

function showFallbackActions(primaryHref, primaryLabel, secondaryHref, secondaryLabel) {
  refs.fallbackActions.hidden = false;
  refs.fallbackPrimary.href = primaryHref || "/dashboard";
  refs.fallbackPrimary.textContent = primaryLabel || "Go to dashboard";
  refs.fallbackSecondary.href = secondaryHref || "/mixing-mastering";
  refs.fallbackSecondary.textContent = secondaryLabel || "Back to request page";
}

function hideFallbackActions() {
  refs.fallbackActions.hidden = true;
}

function updateButtons() {
  refs.submitButton.disabled = !(state.checkoutUrl && !state.busy);
  refs.cancelDraftButton.disabled = state.busy;
}

// ─── Summary rendering ────────────────────────────────────────────────────────

function applyCheckoutCopy(checkout) {
  const baseAmountCents = Number(checkout.base_amount_cents || checkout.amount_cents || 0);
  const amountBeforeCreditsCents = Number(
    checkout.amount_before_referral_credits_cents || checkout.amount_cents || 0,
  );
  const amountCents = Number(checkout.amount_cents || 0);
  const subscriberDiscountAmountCents = Number(checkout.subscriber_discount_amount_cents || 0);
  const referralCreditAppliedCents = Number(checkout.referral_credit_applied_cents || 0);
  const friendDiscountCents = Number(checkout.referral_friend_discount_cents || 0);
  const hasSubscriberDiscount =
    subscriberDiscountAmountCents > 0 && baseAmountCents > amountBeforeCreditsCents;
  const hasReferralCredits = referralCreditAppliedCents > 0;
  const hasFriendDiscount = friendDiscountCents > 0;
  const checkoutLabel = getAudioCheckoutLabel(checkout);
  const requestNoun = getAudioRequestNoun(checkout);

  refs.pageHeading.textContent =
    checkout.category === "copyright"
      ? "Copyright payment"
      : checkoutLabel + " payment";

  refs.pageCopy.textContent =
    checkout.bundle_requested && checkout.category === "mixing"
      ? "Pay for this " + requestNoun + " here. Once it finalizes, we will send you straight into the linked discounted copyright flow."
      : "Draft saved. Pay now to lock your place—or resume from your dashboard before the 48-hour hold expires (then the draft may be removed).";

  refs.summaryAmount.textContent = formatAmount(amountCents, checkout.currency);

  if (refs.summaryAmountMeta) {
    const discountNotes = [];
    const stemsReturnAddonCents = Number(checkout.stems_return_addon_cents || 0);
    if (stemsReturnAddonCents > 0) {
      const stemCount = Math.round(stemsReturnAddonCents / 900);
      discountNotes.push(
        "Includes separate stems return: " +
        formatAmount(stemsReturnAddonCents, checkout.currency) +
        (stemCount > 0 ? ` (${stemCount} × $9/stem).` : "."),
      );
    }
    if (hasSubscriberDiscount) {
      discountNotes.push(
        (checkout.subscription_plan_name || "Subscriber") +
        " discount applied: saved " +
        formatAmount(subscriberDiscountAmountCents, checkout.currency) +
        " from " +
        formatAmount(baseAmountCents, checkout.currency) +
        ".",
      );
    }
    if (hasFriendDiscount) {
      discountNotes.push(
        "Referral discount on your first order: saved " +
        formatAmount(friendDiscountCents, checkout.currency) +
        " (15% off, without charging under $0.50).",
      );
    }
    if (hasReferralCredits) {
      discountNotes.push(
        "Referral credits applied: saved " +
        formatAmount(referralCreditAppliedCents, checkout.currency) +
        " from " +
        formatAmount(amountBeforeCreditsCents, checkout.currency) +
        ".",
      );
    }
    refs.summaryAmountMeta.hidden = discountNotes.length === 0;
    refs.summaryAmountMeta.textContent = discountNotes.join(" ");
  }

  refs.summaryService.textContent =
    checkout.category === "copyright"
      ? checkout.category_label || "Copyright Registration"
      : checkoutLabel;

  refs.summaryPlan.textContent = checkout.plan_code || "Custom";
  refs.summaryExpiry.textContent = formatExpiry(checkout.expires_at);

  refs.summaryNote.textContent =
    checkout.bundle_requested && checkout.category === "mixing"
      ? "Leaving this page keeps the draft alive until it expires. When payment succeeds, the saved bundle choice will carry you into the next discounted copyright step automatically."
      : hasReferralCredits
        ? "Referral credits are already applied here. Leaving this page does not cancel the request. Explicit cancel deletes the unpaid draft, refunds the reserved referral credits, and removes uploaded files immediately. Otherwise, you can resume payment from your dashboard until the hold expires."
        : hasFriendDiscount
        ? "Your 15% first-order referral discount is already applied here. Leaving this page does not cancel the request. Explicit cancel deletes the unpaid draft and uploaded files immediately. Otherwise, you can resume payment from your dashboard until the hold expires."
        : hasSubscriberDiscount
          ? "Your active subscription discount is already applied here. Leaving this page does not cancel the request. Explicit cancel deletes the unpaid draft and uploaded files immediately. Otherwise, you can resume payment from your dashboard until the hold expires."
          : "Leaving this page does not cancel the request. Explicit cancel deletes the unpaid draft and uploaded files immediately. Otherwise, you can resume payment from your dashboard until the hold expires.";

  refs.cardTitle.textContent = refs.summaryService.textContent + " payment";
  refs.cardCopy.textContent =
    hasReferralCredits && hasSubscriberDiscount
      ? "You will be taken to Stripe's secure checkout page. Your subscriber discount and referral credits are already reflected in the amount shown."
      : hasReferralCredits
        ? "You will be taken to Stripe's secure checkout page. Your referral credits are already applied, so the amount shown is the remaining balance."
        : hasFriendDiscount
        ? "You will be taken to Stripe's secure checkout page. Your 15% first-order referral discount is already applied to the amount shown."
        : hasSubscriberDiscount
          ? "You will be taken to Stripe's secure checkout page. Your subscriber discount is already applied to the amount shown."
          : "You will be taken to Stripe's secure checkout page to complete payment. Your draft is saved and you can return to it from your dashboard at any time.";
}

// ─── API calls ────────────────────────────────────────────────────────────────

async function fetchCheckoutSession() {
  const { data, error } = await supabase.functions.invoke("create-checkout-session", {
    body: { request_id: state.requestId },
  });

  if (error) {
    let errorBody = null;
    try {
      errorBody = await error.context?.json?.();
    } catch {
      /* ignore */
    }
    const rawMessage = String(errorBody?.error || error.message || "");
    const normalizedMessage = rawMessage.toLowerCase();
    let friendlyMessage;
    if (
      normalizedMessage.includes("failed to send a request to the edge function") ||
      normalizedMessage.includes("functionsfetcherror") ||
      normalizedMessage.includes("failed to fetch")
    ) {
      friendlyMessage =
        "The payment service is temporarily unavailable. Please refresh and try again, or contact support if the issue persists.";
    } else {
      friendlyMessage = rawMessage || "Unable to load payment session.";
    }
    const sessionError = new Error(friendlyMessage);
    if (errorBody?.expired) {
      sessionError.expired = true;
      sessionError.redirectUrl = errorBody.redirect_url || null;
    }
    throw sessionError;
  }

  if (!data?.payment_session?.url) {
    throw new Error("Stripe Checkout session could not be created.");
  }

  return data.payment_session;
}

async function verifyAndFinalizeCheckout(checkoutSessionId) {
  const timeoutMs = 30_000;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  let data, error;
  try {
    ({ data, error } = await supabase.functions.invoke("verify-checkout-session", {
      body: { request_id: state.requestId, checkout_session_id: checkoutSessionId },
    }));
  } catch (invokeError) {
    clearTimeout(timeoutId);
    if (invokeError?.name === "AbortError") {
      throw new Error("Payment verification timed out. Your payment may have gone through — check your dashboard or Stripe receipt before trying again.");
    }
    throw invokeError;
  }
  clearTimeout(timeoutId);

  if (error) {
    let errorBody = null;
    try {
      errorBody = await error.context?.json?.();
    } catch {
      /* ignore */
    }
    throw new Error(
      String(errorBody?.error || error.message || "Unable to confirm payment."),
    );
  }

  if (!data?.ok) {
    throw new Error("Payment could not be confirmed.");
  }

  return data;
}

// ─── Main flows ───────────────────────────────────────────────────────────────

async function handleReturnFromStripe(checkoutSessionId) {
  state.busy = true;
  updateButtons();
  setStatusPill("Confirming payment", "processing");
  setElementStatus("Confirming your payment with Stripe...");
  setBanner("Payment received — confirming your order now...", "info");
  cleanReturnParamsFromUrl();

  try {
    const result = await verifyAndFinalizeCheckout(checkoutSessionId);
    const redirectUrl = result.redirect_url || "/dashboard";
    setStatusPill("Payment confirmed", "ready");
    setElementStatus("Payment confirmed. Redirecting you now...");
    setBanner("Payment confirmed! Taking you to your dashboard...", "info");
    setTimeout(() => {
      window.location.href = redirectUrl;
    }, 1200);
  } catch (error) {
    state.busy = false;
    updateButtons();
    setStatusPill("Confirmation failed", "error");
    setElementStatus("");
    setBanner(
      error.message ||
        "Your payment may have gone through but we could not confirm it. Contact support with your Stripe receipt.",
      "error",
    );
    showFallbackActions(
      "/dashboard",
      "Go to dashboard",
      "/dashboard",
      "View your requests",
    );
  }
}

async function handleCancelledAtStripe() {
  setStatusPill("Payment cancelled", "idle");
  setElementStatus("");
  setBanner(
    "You left Stripe's checkout page before completing payment. Your draft is still saved — you can try again or cancel the draft below.",
    "info",
  );
  cleanReturnParamsFromUrl();
  state.busy = false;
  await loadCheckoutSession();
}

async function loadCheckoutSession() {
  state.busy = true;
  state.checkoutUrl = null;
  hideFallbackActions();
  updateButtons();
  setStatusPill("Loading", "loading");
  setElementStatus("Preparing your secure checkout...");

  try {
    const checkout = await fetchCheckoutSession();
    state.checkoutSession = checkout;
    state.checkoutUrl = checkout.url;
    applyCheckoutCopy(checkout);
    setStatusPill("Ready", "ready");
    setElementStatus("");
    setBanner("", "info");
  } catch (error) {
    state.checkoutUrl = null;
    setStatusPill(error.expired ? "Expired" : "Unavailable", "error");
    setElementStatus("");
    setBanner(error.message || "Unable to load the payment draft.", "error", {
      reportable: error.expired ? false : "auto",
      reportContext: { expired: Boolean(error.expired), request_id: state.requestId },
    });
    if (error.expired) {
      try {
        sessionStorage.removeItem("maxcren_pending_payment_request_id");
      } catch {
        /* ignore */
      }
    }
    const secondaryHref = error.redirectUrl || "/mixing-mastering";
    const secondaryLabel = error.expired ? "Start a new request" : "Back to request page";
    showFallbackActions("/dashboard", "Go to dashboard", secondaryHref, secondaryLabel);
  } finally {
    state.busy = false;
    updateButtons();
  }
}

async function handlePayWithStripe() {
  if (!state.checkoutUrl || state.busy) return;
  state.busy = true;
  updateButtons();
  setStatusPill("Redirecting", "processing");
  setElementStatus("Taking you to Stripe's secure checkout...");
  setBanner("Redirecting to Stripe Checkout...", "info");

  // Safety: reset busy if navigation was blocked (e.g. browser policy, beforeunload)
  const safetyTimer = setTimeout(() => {
    state.busy = false;
    updateButtons();
    setStatusPill("Ready", "ready");
    setElementStatus("");
    setBanner("Redirect was blocked. Please try again or disable any popup blocker.", "error");
  }, 8000);

  setTimeout(() => {
    window.location.href = state.checkoutUrl;
  }, 120);

  // Clear safety timer once the page starts unloading (navigation succeeded)
  window.addEventListener("pagehide", () => clearTimeout(safetyTimer), { once: true });
}

async function handleCancelDraft() {
  if (!state.checkoutSession || state.busy) return;

  const confirmed = window.confirm(
    "Cancel this unpaid draft? Uploaded files for this draft will be deleted immediately.",
  );
  if (!confirmed) return;

  state.busy = true;
  updateButtons();
  setStatusPill("Cancelling draft", "processing");
  setElementStatus("Deleting the unpaid draft and uploaded files...");
  setBanner("Deleting the unpaid draft and uploaded files...", "info");

  try {
    const { data, error } = await supabase.functions.invoke("cancel-service-payment-draft", {
      body: { request_id: state.checkoutSession.request_id },
    });

    if (error) throw error;

    window.location.href =
      data?.redirect_url ||
      state.checkoutSession?.cancel_redirect_url ||
      "/dashboard";
  } catch (error) {
    state.busy = false;
    updateButtons();
    setStatusPill("Cancel failed", "error");
    setElementStatus("The draft could not be cancelled right now.");
    setBanner(
      error.message || "Unable to cancel this draft right now. Please try again.",
      "error",
    );
  }
}

// ─── Initialisation ────────────────────────────────────────────────────────────

async function init() {
  state.requestId = getRequestIdFromSearch();

  if (!state.requestId) {
    setStatusPill("Unavailable", "error");
    setBanner(
      "Payment draft id is missing from the URL. Open payment from your dashboard (Pending payment) or unlock again from your free-preview page.",
      "error",
      { reportable: false },
    );
    setElementStatus("");
    showFallbackActions(
      "/dashboard",
      "Go to dashboard",
      "/mixing-mastering",
      "Back to request page",
    );
    updateButtons();
    return;
  }

  try {
    sessionStorage.setItem("maxcren_pending_payment_request_id", String(state.requestId));
  } catch {
    /* ignore */
  }

  await requireAuth("/auth");

  refs.cancelDraftButton.addEventListener("click", () => {
    handleCancelDraft().catch((error) => {
      setBanner(error.message || "Unable to cancel this draft.", "error");
    });
  });

  refs.submitButton.addEventListener("click", () => {
    handlePayWithStripe().catch((error) => {
      state.busy = false;
      updateButtons();
      setBanner(error.message || "Unable to start checkout. Please try again.", "error");
    });
  });

  const checkoutSessionId = getCheckoutSessionIdFromSearch();
  const wasCancelled = getCheckoutCancelledFromSearch();

  if (checkoutSessionId) {
    await handleReturnFromStripe(checkoutSessionId);
    return;
  }

  if (wasCancelled) {
    await handleCancelledAtStripe();
    return;
  }

  await loadCheckoutSession();
}

init().catch((error) => {
  setStatusPill("Unavailable", "error");
  setBanner(error.message || "Unable to initialize the payment page.", "error");
  setElementStatus("");
  showFallbackActions(
    "/dashboard",
    "Go to dashboard",
    "/mixing-mastering",
    "Back to request page",
  );
  updateButtons();
});
