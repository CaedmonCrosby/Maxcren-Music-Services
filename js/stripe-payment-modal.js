import { lockBodyScroll, unlockBodyScroll, trapOverlayScroll } from "./scroll-lock.js";

const STYLE_ID = "stripe-payment-modal-styles";

let stripeClient = null;
let modalRefs = null;
let activePaymentModal = null;

function canDismissActivePaymentModal() {
  return Boolean(activePaymentModal) && !activePaymentModal.busy;
}

function showDismissBlockedMessage() {
  if (!activePaymentModal?.busy || !modalRefs) {
    return;
  }

  modalRefs.status.hidden = false;
  modalRefs.status.textContent = "Payment is processing. Closing is disabled until Stripe responds.";
}

function ensureStyles() {
  if (document.getElementById(STYLE_ID)) {
    return;
  }

  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    body.stripe-payment-modal-open {
      overflow: hidden;
    }

    .stripe-payment-overlay {
      position: fixed;
      inset: 0;
      z-index: 12000;
      display: grid;
      place-items: center;
      padding: 1.5rem;
      background: rgba(5, 8, 12, 0.82);
      backdrop-filter: blur(14px);
    }

    .stripe-payment-overlay[hidden] {
      display: none;
    }

    .stripe-payment-panel {
      width: min(560px, 100%);
      border: 1px solid rgba(255, 255, 255, 0.1);
      border-radius: 24px;
      background: linear-gradient(180deg, rgba(19, 21, 25, 0.98), rgba(10, 11, 14, 0.98));
      box-shadow: 0 28px 90px rgba(0, 0, 0, 0.5);
      color: #f4f4f4;
      overflow: hidden;
    }

    .stripe-payment-head {
      display: flex;
      justify-content: space-between;
      gap: 1rem;
      padding: 1.4rem 1.5rem 0;
      align-items: flex-start;
    }

    .stripe-payment-title {
      margin: 0;
      font-size: clamp(1.2rem, 2vw, 1.45rem);
      line-height: 1.2;
      color: #ffffff;
    }

    .stripe-payment-copy {
      margin: 0.45rem 0 0;
      color: rgba(255, 255, 255, 0.72);
      font-size: 0.95rem;
      line-height: 1.5;
    }

    .stripe-payment-close {
      border: 1px solid rgba(255, 255, 255, 0.14);
      background: rgba(255, 255, 255, 0.04);
      color: rgba(255, 255, 255, 0.82);
      width: 40px;
      height: 40px;
      border-radius: 999px;
      cursor: pointer;
      font-size: 1.1rem;
      line-height: 1;
      flex-shrink: 0;
    }

    .stripe-payment-body {
      padding: 1.15rem 1.5rem 1.5rem;
      display: grid;
      gap: 1rem;
    }

    .stripe-payment-summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      padding: 0.95rem 1rem;
      border-radius: 16px;
      background: rgba(255, 255, 255, 0.04);
      border: 1px solid rgba(255, 255, 255, 0.08);
    }

    .stripe-payment-summary span {
      color: rgba(255, 255, 255, 0.66);
      font-size: 0.88rem;
      text-transform: uppercase;
      letter-spacing: 0.08em;
    }

    .stripe-payment-summary strong {
      font-size: 1.05rem;
      color: #ffffff;
    }

    .stripe-payment-element-shell {
      position: relative;
      min-height: 76px;
      padding: 1rem;
      border-radius: 18px;
      background: rgba(255, 255, 255, 0.035);
      border: 1px solid rgba(255, 255, 255, 0.08);
    }

    .stripe-payment-status {
      margin: 0;
      color: rgba(255, 255, 255, 0.72);
      font-size: 0.92rem;
      line-height: 1.5;
    }

    .stripe-payment-status[hidden] {
      display: none;
    }

    .stripe-payment-error {
      padding: 0.85rem 1rem;
      border-radius: 14px;
      background: rgba(255, 107, 107, 0.12);
      border: 1px solid rgba(255, 107, 107, 0.35);
      color: #ffb3b3;
      font-size: 0.92rem;
      line-height: 1.45;
    }

    .stripe-payment-note {
      margin: 0;
      color: rgba(255, 255, 255, 0.64);
      font-size: 0.88rem;
      line-height: 1.5;
    }

    .stripe-payment-note strong {
      color: #ffffff;
    }

    .stripe-payment-actions {
      display: flex;
      gap: 0.85rem;
      flex-wrap: wrap;
    }

    .stripe-payment-actions button {
      flex: 1 1 180px;
      min-height: 50px;
      border-radius: 999px;
      border: none;
      font-size: 0.98rem;
      font-weight: 700;
      cursor: pointer;
      transition: transform 0.2s ease, box-shadow 0.2s ease, opacity 0.2s ease;
    }

    .stripe-payment-actions button:disabled,
    .stripe-payment-close:disabled {
      cursor: wait;
      opacity: 0.7;
      transform: none;
      box-shadow: none;
    }

    .stripe-payment-cancel {
      background: rgba(255, 255, 255, 0.06);
      border: 1px solid rgba(255, 255, 255, 0.12);
      color: rgba(255, 255, 255, 0.86);
    }

    .stripe-payment-confirm {
      background: linear-gradient(90deg, #00ff9d, #00d884);
      color: #04110a;
      box-shadow: 0 12px 32px rgba(0, 255, 157, 0.18);
    }

    .stripe-payment-confirm:hover:not(:disabled) {
      transform: translateY(-1px);
      box-shadow: 0 18px 38px rgba(0, 255, 157, 0.24);
    }

    @media (max-width: 640px) {
      .stripe-payment-overlay {
        padding: 0.85rem;
      }

      .stripe-payment-head,
      .stripe-payment-body {
        padding-left: 1rem;
        padding-right: 1rem;
      }

      .stripe-payment-summary {
        flex-direction: column;
        align-items: flex-start;
      }
    }
  `;

  document.head.appendChild(style);
}

function ensureModal() {
  if (modalRefs) {
    return modalRefs;
  }

  const overlay = document.createElement("div");
  overlay.className = "stripe-payment-overlay";
  overlay.hidden = true;
  overlay.setAttribute("aria-hidden", "true");
  overlay.innerHTML = `
    <div class="stripe-payment-panel" role="dialog" aria-modal="true" aria-labelledby="stripe-payment-title">
      <div class="stripe-payment-head">
        <div>
          <h2 class="stripe-payment-title" id="stripe-payment-title">Secure payment</h2>
          <p class="stripe-payment-copy" id="stripe-payment-copy">Enter your card details to finish submitting this request.</p>
        </div>
        <button type="button" class="stripe-payment-close" aria-label="Close payment form">×</button>
      </div>
      <div class="stripe-payment-body">
        <div class="stripe-payment-summary">
          <span>Amount due</span>
          <strong id="stripe-payment-amount">$0.00</strong>
        </div>
        <div class="stripe-payment-element-shell">
          <p class="stripe-payment-status" id="stripe-payment-status">Loading secure payment form...</p>
          <div id="stripe-payment-element"></div>
        </div>
        <div class="stripe-payment-error" id="stripe-payment-error" hidden></div>
        <p class="stripe-payment-note" id="stripe-payment-test-note" hidden><strong>Test mode:</strong> use card number 4242 4242 4242 4242 with any future date, CVC, and ZIP.</p>
        <p class="stripe-payment-note"><strong>Secure payment:</strong> your card details go directly to Stripe through Elements. Maxcren does not see raw card data.</p>
        <div class="stripe-payment-actions">
          <button type="button" class="stripe-payment-cancel">Cancel</button>
          <button type="button" class="stripe-payment-confirm">Pay now</button>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  modalRefs = {
    overlay,
    title: overlay.querySelector("#stripe-payment-title"),
    copy: overlay.querySelector("#stripe-payment-copy"),
    amount: overlay.querySelector("#stripe-payment-amount"),
    mount: overlay.querySelector("#stripe-payment-element"),
    status: overlay.querySelector("#stripe-payment-status"),
    error: overlay.querySelector("#stripe-payment-error"),
    testNote: overlay.querySelector("#stripe-payment-test-note"),
    closeButton: overlay.querySelector(".stripe-payment-close"),
    cancelButton: overlay.querySelector(".stripe-payment-cancel"),
    confirmButton: overlay.querySelector(".stripe-payment-confirm"),
  };

  const runCancel = async () => {
    if (!canDismissActivePaymentModal()) {
      return;
    }

    const cancelHandler = activePaymentModal.onCancel;
    closeStripePaymentModal();

    if (typeof cancelHandler === "function") {
      try {
        await cancelHandler();
      } catch (error) {
        window.alert(error instanceof Error ? error.message : "Unable to cancel this payment draft.");
      }
    }
  };

  modalRefs.closeButton.addEventListener("click", runCancel);
  modalRefs.cancelButton.addEventListener("click", runCancel);
  modalRefs.overlay.addEventListener("click", (event) => {
    if (event.target !== modalRefs.overlay) {
      return;
    }

    if (!canDismissActivePaymentModal()) {
      showDismissBlockedMessage();
      return;
    }

    void runCancel();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !activePaymentModal) {
      return;
    }

    event.preventDefault();

    if (!canDismissActivePaymentModal()) {
      showDismissBlockedMessage();
      return;
    }

    void runCancel();
  });

  modalRefs.confirmButton.addEventListener("click", async () => {
    if (!activePaymentModal || activePaymentModal.busy) {
      return;
    }

    const state = activePaymentModal;

    if (!state.elementReady || state.loadError) {
      modalRefs.error.hidden = false;
      modalRefs.error.textContent = state.loadError
        || "The secure payment form is still loading. Wait a moment and try again.";
      return;
    }

    state.busy = true;

    modalRefs.error.hidden = true;
    modalRefs.error.textContent = "";
    modalRefs.closeButton.disabled = true;
    modalRefs.cancelButton.disabled = true;
    modalRefs.confirmButton.disabled = true;
    modalRefs.confirmButton.textContent = "Processing payment...";
    modalRefs.status.hidden = false;
    modalRefs.status.textContent = "Payment is processing. Closing is disabled until Stripe responds.";

    try {
      const submitResult = await state.elements.submit();
      if (submitResult?.error) {
        throw submitResult.error;
      }

      const { error, paymentIntent } = await state.stripe.confirmPayment({
        elements: state.elements,
        confirmParams: {
          return_url: state.returnUrl,
          payment_method_data: state.billingDetails
            ? { billing_details: state.billingDetails }
            : undefined,
        },
        redirect: "if_required",
      });

      if (error) {
        throw error;
      }

      if (paymentIntent?.status === "succeeded") {
        window.location.href = state.successUrlBuilder(paymentIntent.id);
        return;
      }

      throw new Error("Stripe payment confirmation is still pending. Complete any additional authentication steps and try again.");
    } catch (error) {
      state.busy = false;
      modalRefs.error.hidden = false;
      modalRefs.error.textContent = error instanceof Error
        ? error.message
        : "Unable to process payment right now. Please try again.";
      modalRefs.closeButton.disabled = false;
      modalRefs.cancelButton.disabled = false;
      modalRefs.confirmButton.disabled = !state.elementReady || Boolean(state.loadError);
      modalRefs.confirmButton.textContent = state.confirmLabel;
      modalRefs.status.hidden = !state.loadError;
      modalRefs.status.textContent = state.loadError
        ? "Secure payment fields could not be loaded."
        : "Loading secure payment form...";
    }
  });

  return modalRefs;
}

function getPublishableKey() {
  return String(window.STRIPE_PUBLISHABLE_KEY || "").trim();
}

export function getStripePaymentReadinessError() {
  const publishableKey = getPublishableKey();
  if (!publishableKey) {
    return "Missing STRIPE_PUBLISHABLE_KEY. Add it to env.js or your host runtime config before opening the payment form.";
  }

  if (typeof window.Stripe !== "function") {
    return "Stripe.js failed to load. Confirm https://js.stripe.com/v3 is allowed and available.";
  }

  return "";
}

export function assertStripePaymentReady() {
  const readinessError = getStripePaymentReadinessError();
  if (readinessError) {
    throw new Error(readinessError);
  }
}

function getStripeClient() {
  if (stripeClient) {
    return stripeClient;
  }

  assertStripePaymentReady();

  const publishableKey = getPublishableKey();
  stripeClient = window.Stripe(publishableKey);
  return stripeClient;
}

function formatAmount(amount, currency = "usd") {
  if (!Number.isFinite(amount)) {
    return "";
  }

  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: String(currency || "usd").toUpperCase(),
    }).format(amount / 100);
  } catch {
    return `$${(amount / 100).toFixed(2)}`;
  }
}

function destroyMountedElement() {
  if (!activePaymentModal?.paymentElement) {
    return;
  }

  try {
    activePaymentModal.paymentElement.destroy();
  } catch {
    activePaymentModal.paymentElement.unmount?.();
  }
}

function closeStripePaymentModal() {
  destroyMountedElement();
  activePaymentModal = null;

  if (!modalRefs) {
    return;
  }

  modalRefs.mount.replaceChildren();
  modalRefs.status.hidden = true;
  modalRefs.status.textContent = "Loading secure payment form...";
  modalRefs.error.hidden = true;
  modalRefs.error.textContent = "";
  modalRefs.overlay.hidden = true;
  modalRefs.overlay.setAttribute("aria-hidden", "true");
  modalRefs.closeButton.disabled = false;
  modalRefs.cancelButton.disabled = false;
  modalRefs.confirmButton.disabled = false;
  modalRefs.confirmButton.textContent = "Pay now";
  document.body.classList.remove("stripe-payment-modal-open");
  unlockBodyScroll();
}

export function isStripePaymentModalOpen() {
  return Boolean(activePaymentModal);
}

export function openStripePaymentModal(options) {
  if (activePaymentModal) {
    throw new Error("A payment form is already open. Complete or cancel it before starting another payment.");
  }

  if (!options?.clientSecret) {
    throw new Error("Stripe client secret was not returned for this payment request.");
  }

  if (typeof options?.successUrlBuilder !== "function") {
    throw new Error("A payment success URL builder is required.");
  }

  if (!options?.returnUrl) {
    throw new Error("A Stripe payment return URL is required.");
  }

  ensureStyles();
  const refs = ensureModal();
  const stripe = getStripeClient();

  refs.title.textContent = options.title || "Secure payment";
  refs.copy.textContent = options.description || "Enter your card details to finish submitting this request.";
  refs.amount.textContent = options.amountLabel || formatAmount(options.amount, options.currency) || "$0.00";
  refs.testNote.hidden = !getPublishableKey().startsWith("pk_test_");
  refs.error.hidden = true;
  refs.error.textContent = "";
  refs.status.hidden = false;
  refs.status.textContent = "Loading secure payment form...";
  refs.confirmButton.textContent = options.confirmLabel || `Pay ${refs.amount.textContent}`;
  refs.cancelButton.textContent = options.cancelLabel || "Cancel";
  refs.confirmButton.disabled = true;
  refs.mount.replaceChildren();
  refs.overlay.hidden = false;
  refs.overlay.setAttribute("aria-hidden", "false");
  document.body.classList.add("stripe-payment-modal-open");
  lockBodyScroll();
  trapOverlayScroll(refs.overlay);

  const elements = stripe.elements({
    clientSecret: options.clientSecret,
    appearance: {
      theme: "night",
      variables: {
        colorPrimary: "#00ff9d",
        colorBackground: "#111214",
        colorText: "#f4f4f4",
        colorDanger: "#ff6b6b",
        borderRadius: "14px",
        fontFamily: "Manrope, Inter, system-ui, sans-serif",
      },
    },
  });

  const paymentElement = elements.create("payment", {
    layout: "tabs",
  });

  activePaymentModal = {
    stripe,
    elements,
    paymentElement,
    billingDetails: options.billingDetails || null,
    returnUrl: options.returnUrl,
    successUrlBuilder: options.successUrlBuilder,
    onCancel: options.onCancel,
    confirmLabel: refs.confirmButton.textContent,
    elementReady: false,
    loadError: "",
    busy: false,
  };

  paymentElement.on("loaderstart", () => {
    if (activePaymentModal?.paymentElement !== paymentElement) {
      return;
    }

    refs.status.hidden = false;
    refs.status.textContent = "Loading secure payment form...";
    refs.confirmButton.disabled = true;
  });

  paymentElement.on("ready", () => {
    if (activePaymentModal?.paymentElement !== paymentElement) {
      return;
    }

    activePaymentModal.elementReady = true;
    activePaymentModal.loadError = "";
    refs.status.hidden = true;
    refs.error.hidden = true;
    refs.error.textContent = "";
    refs.confirmButton.disabled = false;
    refs.confirmButton.textContent = activePaymentModal.confirmLabel;
  });

  paymentElement.on("loaderror", (event) => {
    if (activePaymentModal?.paymentElement !== paymentElement) {
      return;
    }

    const message = event?.error?.message
      || "Unable to load the secure payment fields right now. Refresh the page and try again.";

    activePaymentModal.elementReady = false;
    activePaymentModal.loadError = message;
    refs.status.hidden = false;
    refs.status.textContent = "Secure payment fields could not be loaded.";
    refs.error.hidden = false;
    refs.error.textContent = message;
    refs.confirmButton.disabled = true;
    refs.confirmButton.textContent = activePaymentModal.confirmLabel;
  });

  paymentElement.mount(refs.mount);
}
