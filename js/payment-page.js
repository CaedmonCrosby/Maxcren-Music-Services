import { formatLocalDateTime } from "./date-formatting.js";
import { renderFeedbackMessage } from "./error-reporting.js";
import { requireAuth, supabase } from "./supabase-client.js";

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
  refreshButton: document.getElementById("payment-refresh-btn"),
  elementStatus: document.getElementById("payment-element-status"),
  elementMount: document.getElementById("payment-element"),
  cardTitle: document.getElementById("payment-card-title"),
  cardCopy: document.getElementById("payment-card-copy"),
  leaveForLaterLink: document.getElementById("leave-for-later-link"),
  cancelDraftButton: document.getElementById("cancel-draft-btn"),
  submitButton: document.getElementById("submit-payment-btn"),
  fallbackActions: document.getElementById("payment-fallback-actions"),
  fallbackPrimary: document.getElementById("payment-fallback-primary"),
  fallbackSecondary: document.getElementById("payment-fallback-secondary"),
};

const state = {
  requestId: 0,
  session: null,
  checkout: null,
  stripe: null,
  elements: null,
  paymentElement: null,
  elementReady: false,
  busy: false,
  finalizing: false,
  returnParams: {
    redirectStatus: "",
    paymentIntentId: "",
  },
};

function getPaymentPagePath() {
  const pathname = window.location.pathname || "/payment";
  const normalizedPath = pathname === "/"
    ? "/payment"
    : pathname.replace(/\.html$/i, "");
  return normalizedPath || "/payment";
}

function getPublishableKey() {
  return String(window.STRIPE_PUBLISHABLE_KEY || "").trim();
}

function getRequestIdFromSearch() {
  const params = new URLSearchParams(window.location.search);
  return Number(params.get("request_id") || "0");
}

function formatAmount(amountCents, currency = "usd") {
  const amount = Number(amountCents || 0);
  const normalizedCurrency = String(currency || "usd").toUpperCase();

  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: normalizedCurrency,
    }).format(amount / 100);
  } catch {
    return `$${(amount / 100).toFixed(2)}`;
  }
}

function formatExpiry(value) {
  return formatLocalDateTime(value, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }, "Unknown");
}

function getAudioCheckoutLabel(checkout) {
  if (checkout?.category !== "mixing") {
    return checkout?.category_label || "Service";
  }

  const planCode = String(checkout?.plan_code || "").trim().toLowerCase();
  if (planCode === "master only") {
    return "Mastering";
  }

  if (planCode === "project bundle") {
    return "Project bundle";
  }

  return checkout?.category_label || "Mixing / mastering";
}

function getAudioRequestNoun(checkout) {
  const checkoutLabel = getAudioCheckoutLabel(checkout);

  if (checkoutLabel === "Mastering") {
    return "mastering request";
  }

  if (checkoutLabel === "Project bundle") {
    return "project bundle request";
  }

  return "mixing / mastering request";
}

function setBanner(message, tone = "info") {
  if (!refs.banner) {
    return;
  }

  if (!message) {
    refs.banner.hidden = true;
    refs.banner.replaceChildren();
    refs.banner.className = "banner info";
    return;
  }

  refs.banner.hidden = false;
  renderFeedbackMessage(refs.banner, message, {
    isError: tone === "error",
    source: "Payment page",
  });
  refs.banner.className = `banner ${tone}`;
}

function setStatusPill(message, tone = "idle") {
  if (!refs.statusPill) {
    return;
  }

  refs.statusPill.textContent = message;
  refs.statusPill.className = `status-pill ${tone}`;
}

function setElementStatus(message) {
  if (!refs.elementStatus) {
    return;
  }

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
  const canSubmit = Boolean(
    state.checkout?.client_secret
    && state.elementReady
    && !state.busy
    && !state.finalizing
    && state.checkout?.payment_status !== "processing"
    && state.checkout?.payment_status !== "succeeded"
  );

  refs.submitButton.disabled = !canSubmit;
  refs.cancelDraftButton.disabled = state.busy || state.finalizing;
  refs.refreshButton.disabled = state.busy || state.finalizing;
}

function destroyPaymentElement() {
  if (!state.paymentElement) {
    refs.elementMount.replaceChildren();
    state.elements = null;
    state.elementReady = false;
    updateButtons();
    return;
  }

  try {
    state.paymentElement.destroy();
  } catch {
    state.paymentElement.unmount?.();
  }

  refs.elementMount.replaceChildren();
  state.paymentElement = null;
  state.elements = null;
  state.elementReady = false;
  updateButtons();
}

function cleanReturnParamsFromUrl() {
  const params = new URLSearchParams(window.location.search);
  let changed = false;

  ["redirect_status", "payment_intent", "payment_intent_client_secret"].forEach((key) => {
    if (params.has(key)) {
      params.delete(key);
      changed = true;
    }
  });

  if (!changed) {
    return;
  }

  const nextSearch = params.toString();
  const nextUrl = `${getPaymentPagePath()}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash || ""}`;
  window.history.replaceState({}, "", nextUrl);
}

function getReturnUrl() {
  return `${window.location.origin}${getPaymentPagePath()}?request_id=${encodeURIComponent(state.requestId)}`;
}

function applyCheckoutCopy(checkout) {
  const baseAmountCents = Number(checkout.base_amount_cents || checkout.amount_cents || 0);
  const amountBeforeCreditsCents = Number(checkout.amount_before_referral_credits_cents || checkout.amount_cents || 0);
  const amountCents = Number(checkout.amount_cents || 0);
  const discountAmountCents = Number(checkout.discount_amount_cents || 0);
  const subscriberDiscountAmountCents = Number(checkout.subscriber_discount_amount_cents || 0);
  const referralCreditAppliedCents = Number(checkout.referral_credit_applied_cents || 0);
  const hasSubscriberDiscount = subscriberDiscountAmountCents > 0 && baseAmountCents > amountBeforeCreditsCents;
  const hasReferralCredits = referralCreditAppliedCents > 0;
  const checkoutLabel = getAudioCheckoutLabel(checkout);
  const requestNoun = getAudioRequestNoun(checkout);

  refs.pageHeading.textContent = checkout.category === "copyright"
    ? "Copyright payment"
    : `${checkoutLabel} payment`;

  refs.pageCopy.textContent = checkout.bundle_requested && checkout.category === "mixing"
    ? `Pay for this ${requestNoun} here. Once it finalizes, we will send you straight into the linked discounted copyright flow.`
    : "Your request draft is saved. Pay now, or leave this page and resume payment from your dashboard before the 24-hour hold expires.";

  refs.summaryAmount.textContent = formatAmount(amountCents, checkout.currency);
  if (refs.summaryAmountMeta) {
    const discountNotes = [];

    if (hasSubscriberDiscount) {
      discountNotes.push(`${checkout.subscription_plan_name || "Subscriber"} discount applied: saved ${formatAmount(subscriberDiscountAmountCents, checkout.currency)} from ${formatAmount(baseAmountCents, checkout.currency)}.`);
    }

    if (hasReferralCredits) {
      discountNotes.push(`Referral credits applied: saved ${formatAmount(referralCreditAppliedCents, checkout.currency)} from ${formatAmount(amountBeforeCreditsCents, checkout.currency)}.`);
    }

    if (discountNotes.length > 0) {
      refs.summaryAmountMeta.hidden = false;
      refs.summaryAmountMeta.textContent = discountNotes.join(' ');
    } else {
      refs.summaryAmountMeta.hidden = true;
      refs.summaryAmountMeta.textContent = "";
    }
  }
  refs.summaryService.textContent = checkout.category === "copyright"
    ? (checkout.category_label || "Copyright Registration")
    : checkoutLabel;
  refs.summaryPlan.textContent = checkout.plan_code || "Custom";
  refs.summaryExpiry.textContent = formatExpiry(checkout.expires_at);
  refs.summaryNote.textContent = checkout.bundle_requested && checkout.category === "mixing"
    ? "Leaving this page keeps the draft alive until it expires. When payment succeeds, the saved bundle choice will carry you into the next discounted copyright step automatically."
    : hasReferralCredits
      ? "Referral credits are already applied here. Leaving this page does not cancel the request. Explicit cancel deletes the unpaid draft, refunds the reserved referral credits, and removes uploaded files immediately. Otherwise, you can resume payment from your dashboard until the hold expires."
    : hasSubscriberDiscount
      ? "Your active subscription discount is already applied here. Leaving this page does not cancel the request. Explicit cancel deletes the unpaid draft and uploaded files immediately. Otherwise, you can resume payment from your dashboard until the hold expires."
      : "Leaving this page does not cancel the request. Explicit cancel deletes the unpaid draft and uploaded files immediately. Otherwise, you can resume payment from your dashboard until the hold expires.";

  refs.cardTitle.textContent = `${refs.summaryService.textContent} payment details`;
  refs.cardCopy.textContent = checkout.payment_status === "processing"
    ? "Stripe is still processing the most recent payment attempt. Refresh the status in a moment if this does not change automatically."
    : hasReferralCredits && hasSubscriberDiscount
      ? "Card entry stays on this page. Your subscriber discount and referral credits have already been applied, so the amount below is the final total unless the project scope changes."
    : hasReferralCredits
      ? "Card entry stays on this page. Your referral credits are already applied, so the amount below is the remaining balance unless the project scope changes."
    : hasSubscriberDiscount
      ? "Card entry stays on this page. Your subscriber discount has already been applied, so the amount below is the final discounted total unless the project scope changes."
      : "Card entry stays on this page. You can leave and come back later without losing the draft unless you explicitly cancel it.";

  refs.leaveForLaterLink.href = "/dashboard";
}

async function fetchPaymentSession() {
  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(() => reject(new Error("Payment session request timed out. Please refresh and try again.")), 10000)
  );
  const invokePromise = supabase.functions.invoke("get-service-payment-session", {
    body: {
      request_id: state.requestId,
    },
  });
  const { data, error } = await Promise.race([invokePromise, timeoutPromise]);

  if (error) {
    let errorBody = null;
    try { errorBody = await error.context?.json?.(); } catch { /* ignore */ }
    const rawMessage = String(errorBody?.error || error.message || "");
    const normalizedMessage = rawMessage.toLowerCase();
    let friendlyMessage;
    if (
      normalizedMessage.includes("failed to send a request to the edge function") ||
      normalizedMessage.includes("functionsfetcherror") ||
      normalizedMessage.includes("failed to fetch")
    ) {
      friendlyMessage = "The payment service is temporarily unavailable. Please refresh and try again, or contact support if the issue persists.";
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

  if (!data?.payment_session) {
    throw new Error("Payment session details were not returned.");
  }

  return data.payment_session;
}

async function finalizePayment(paymentIntentId) {
  if (!paymentIntentId || !state.checkout?.finalize_function || state.finalizing) {
    return;
  }

  state.finalizing = true;
  state.busy = true;
  updateButtons();
  setStatusPill("Finalizing payment", "processing");
  setElementStatus("Payment succeeded. Finalizing your request now...");
  setBanner("Payment received. Finalizing your request now...", "info");

  try {
    const { data, error } = await supabase.functions.invoke(state.checkout.finalize_function, {
      body: {
        request_id: state.checkout.request_id,
        payment_intent_id: paymentIntentId,
      },
    });

    if (error) {
      throw error;
    }

    if (!data?.ok) {
      throw new Error("The payment completed, but the request could not be finalized.");
    }

    cleanReturnParamsFromUrl();
    window.location.href = state.checkout.success_redirect_url || "/dashboard";
  } catch (error) {
    state.finalizing = false;
    state.busy = false;
    setStatusPill("Finalize failed", "error");
    setElementStatus("Payment succeeded, but request finalization failed. Use refresh and try again.");
    setBanner(error.message || "Payment succeeded, but finalization failed. Try refreshing the status or contact support with your Stripe receipt.", "error");
    updateButtons();
  }
}

async function mountPaymentElement(checkout) {
  destroyPaymentElement();

  if (checkout.payment_status === "succeeded" && checkout.payment_intent_id) {
    await finalizePayment(checkout.payment_intent_id);
    return;
  }

  if (checkout.payment_status === "processing") {
    setStatusPill("Processing payment", "processing");
    setElementStatus("Stripe is still processing the latest payment attempt. Refresh the status in a moment.");
    setBanner("Stripe is still processing the most recent payment attempt. Do not start a second payment attempt unless this status clears.", "info");
    updateButtons();
    return;
  }

  if (!checkout.client_secret) {
    throw new Error("Stripe payment details were not returned for this draft.");
  }

  if (!state.stripe) {
    state.stripe = window.Stripe(getPublishableKey());
  }

  state.elements = state.stripe.elements({
    clientSecret: checkout.client_secret,
    appearance: {
      theme: "night",
      variables: {
        colorPrimary: "#00ff9d",
        colorBackground: "#111214",
        colorText: "#f4f4f4",
        colorDanger: "#ff6e7c",
        borderRadius: "16px",
        fontFamily: "Inter, system-ui, sans-serif",
      },
    },
  });

  state.paymentElement = state.elements.create("payment", {
    layout: "tabs",
  });

  state.paymentElement.on("loaderstart", () => {
    state.elementReady = false;
    setStatusPill("Loading payment form", "loading");
    setElementStatus("Loading secure payment form...");
    updateButtons();
  });

  state.paymentElement.on("ready", () => {
    state.elementReady = true;
    setStatusPill("Ready for payment", "ready");
    setElementStatus("");
    updateButtons();
  });

  state.paymentElement.on("loaderror", (event) => {
    state.elementReady = false;
    setStatusPill("Payment form error", "error");
    setElementStatus("Stripe could not load the payment fields right now.");
    setBanner(event?.error?.message || "Stripe could not load the payment fields right now. Refresh the status and try again.", "error");
    updateButtons();
  });

  state.paymentElement.mount(refs.elementMount);
}

function deriveFallbackLinks(checkout) {
  const secondaryHref = checkout?.cancel_redirect_url || "/mixing-mastering";
  const secondaryLabel = checkout?.category === "copyright"
    ? "Back to copyright page"
    : "Back to audio services page";

  return {
    primaryHref: "/dashboard",
    primaryLabel: "Go to dashboard",
    secondaryHref,
    secondaryLabel,
  };
}

async function loadCheckoutSession({ refreshNotice = false } = {}) {
  state.busy = true;
  state.finalizing = false;
  hideFallbackActions();
  destroyPaymentElement();
  updateButtons();
  setStatusPill("Loading", "loading");
  setElementStatus("Loading secure payment form...");
  if (refreshNotice) {
    setBanner("Refreshing payment status...", "info");
  }

  try {
    const checkout = await fetchPaymentSession();
    state.checkout = checkout;
    applyCheckoutCopy(checkout);
    updateButtons();

    if (state.returnParams.redirectStatus && state.returnParams.redirectStatus !== "succeeded") {
      setBanner("Payment authentication was not completed. You can retry payment or leave this draft for later.", "error");
      cleanReturnParamsFromUrl();
      state.returnParams.redirectStatus = "";
      state.returnParams.paymentIntentId = "";
    }

    if (state.returnParams.redirectStatus === "succeeded" && state.returnParams.paymentIntentId) {
      const returnedIntentId = state.returnParams.paymentIntentId;
      cleanReturnParamsFromUrl();
      state.returnParams.redirectStatus = "";
      state.returnParams.paymentIntentId = "";
      await finalizePayment(returnedIntentId);
      return;
    }

    await mountPaymentElement(checkout);

    if (checkout.payment_last_error && checkout.payment_status !== "processing") {
      setBanner(checkout.payment_last_error, "error");
    } else if (refreshNotice) {
      setBanner("", "info");
    }
  } catch (error) {
    destroyPaymentElement();
    setStatusPill("Unavailable", "error");
    setElementStatus("");
    setBanner(error.message || "Unable to load the payment draft.", "error");
    const secondaryHref = error.redirectUrl || "/mixing-mastering";
    const secondaryLabel = error.expired ? "Start a new request" : "Back to request page";
    showFallbackActions("/dashboard", "Go to dashboard", secondaryHref, secondaryLabel);
  } finally {
    state.busy = false;
    updateButtons();
  }
}

async function handleSubmitPayment() {
  if (!state.elements || !state.stripe || !state.checkout || state.busy || state.finalizing) {
    return;
  }

  state.busy = true;
  updateButtons();
  setStatusPill("Confirming payment", "processing");
  setElementStatus("Confirming your payment details with Stripe...");
  setBanner("Confirming payment...", "info");

  try {
    const submitResult = await state.elements.submit();
    if (submitResult?.error) {
      throw submitResult.error;
    }

    const { error, paymentIntent } = await state.stripe.confirmPayment({
      elements: state.elements,
      confirmParams: {
        return_url: getReturnUrl(),
        payment_method_data: state.session?.user?.email
          ? {
              billing_details: {
                email: state.session.user.email,
              },
            }
          : undefined,
      },
      redirect: "if_required",
    });

    if (error) {
      throw error;
    }

    if (paymentIntent?.status === "succeeded") {
      await finalizePayment(paymentIntent.id);
      return;
    }

    if (paymentIntent?.status === "processing") {
      setStatusPill("Processing payment", "processing");
      setElementStatus("Stripe is processing your payment. Refresh the status in a moment.");
      setBanner("Stripe is processing the payment. Refresh the status in a moment if you are not redirected.", "info");
      return;
    }

    throw new Error("Stripe returned an unexpected payment state. Refresh the status and try again.");
  } catch (error) {
    state.busy = false;
    setStatusPill("Payment error", "error");
    setElementStatus("Payment could not be completed. Review the details below and try again.");
    setBanner(error.message || "Unable to process payment right now. Please try again.", "error");
    updateButtons();
  }
}

async function handleCancelDraft() {
  if (!state.checkout || state.busy || state.finalizing) {
    return;
  }

  const confirmed = window.confirm("Cancel this unpaid draft? Uploaded files for this draft will be deleted immediately.");
  if (!confirmed) {
    return;
  }

  state.busy = true;
  updateButtons();
  setStatusPill("Cancelling draft", "processing");
  setElementStatus("Deleting the unpaid draft and uploaded files...");
  setBanner("Deleting the unpaid draft and uploaded files...", "info");

  try {
    const { data, error } = await supabase.functions.invoke("cancel-service-payment-draft", {
      body: {
        request_id: state.checkout.request_id,
      },
    });

    if (error) {
      throw error;
    }

    window.location.href = data?.redirect_url || state.checkout.cancel_redirect_url || "/dashboard";
  } catch (error) {
    state.busy = false;
    setStatusPill("Cancel failed", "error");
    setElementStatus("The draft could not be cancelled right now.");
    setBanner(error.message || "Unable to cancel this draft right now. Please try again.", "error");
    updateButtons();
  }
}

async function init() {
  state.requestId = getRequestIdFromSearch();
  const VALID_REDIRECT_STATUSES = new Set(["succeeded", "requires_action", "requires_payment_method", "failed"]);
  const rawRedirectStatus = String(new URLSearchParams(window.location.search).get("redirect_status") || "").trim();
  state.returnParams.redirectStatus = VALID_REDIRECT_STATUSES.has(rawRedirectStatus) ? rawRedirectStatus : "";
  state.returnParams.paymentIntentId = String(new URLSearchParams(window.location.search).get("payment_intent") || "").trim();

  if (!state.requestId) {
    setStatusPill("Unavailable", "error");
    setBanner("Payment draft id is missing from the URL.", "error");
    setElementStatus("");
    showFallbackActions("/dashboard", "Go to dashboard", "/mixing-mastering", "Back to request page");
    updateButtons();
    return;
  }

  if (!getPublishableKey()) {
    setStatusPill("Unavailable", "error");
    setBanner("Missing STRIPE_PUBLISHABLE_KEY. Add it to env.js before opening the payment page.", "error");
    setElementStatus("");
    showFallbackActions("/dashboard", "Go to dashboard", "/mixing-mastering", "Back to request page");
    updateButtons();
    return;
  }

  if (typeof window.Stripe !== "function") {
    setStatusPill("Unavailable", "error");
    setBanner("Stripe.js failed to load. Confirm https://js.stripe.com/v3 is available.", "error");
    setElementStatus("");
    showFallbackActions("/dashboard", "Go to dashboard", "/mixing-mastering", "Back to request page");
    updateButtons();
    return;
  }

  state.session = await requireAuth("/auth");
  if (!state.session) {
    return;
  }

  refs.refreshButton.addEventListener("click", () => {
    loadCheckoutSession({ refreshNotice: true }).catch((error) => {
      setBanner(error.message || "Unable to refresh payment status.", "error");
    });
  });

  refs.submitButton.addEventListener("click", () => {
    handleSubmitPayment().catch((error) => {
      setBanner(error.message || "Unable to submit payment.", "error");
    });
  });

  refs.cancelDraftButton.addEventListener("click", () => {
    handleCancelDraft().catch((error) => {
      setBanner(error.message || "Unable to cancel the draft.", "error");
    });
  });

  await loadCheckoutSession();
}

init().catch((error) => {
  setStatusPill("Unavailable", "error");
  setBanner(error.message || "Unable to initialize the payment page.", "error");
  setElementStatus("");
  showFallbackActions("/dashboard", "Go to dashboard", "/mixing-mastering", "Back to request page");
  updateButtons();
});