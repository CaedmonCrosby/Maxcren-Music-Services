// Auto-shaped for key-based i18n: EN only on critical path.
// Non-EN packs live in /js/i18n/packs/{lang}.js and load on demand.
(function () {
  const en = {
  "hero_h1": "Maxcren Music Services",
  "payment.return_dashboard": "Return to dashboard",
  "payment.eyebrow": "Dedicated payment page",
  "payment.heading": "Secure checkout",
  "payment.summary_copy": "We keep unpaid drafts for 48 hours so you can leave and come back from your dashboard without rebuilding the request.",
  "payment.amount_due": "Amount due",
  "payment.label_service": "Service",
  "payment.label_plan": "Plan",
  "payment.label_expires": "Draft expires",
  "payment.summary_note": "Leaving this page does not cancel the request. Explicit cancel deletes the unpaid draft and uploaded files immediately. Otherwise, you can resume payment from your dashboard until the 48-hour hold expires.",
  "payment.element_loading": "Preparing your secure checkout...",
  "payment.note_strong": "Secure payment:",
  "payment.note_text": "Stripe takes the card details — we never see them. We’ll be here with your confirmation when you’re done.",
  "payment.handoff": "Stripe handles the portal. See you on the other side — with a receipt, not a cliffhanger.",
  "payment.btn_cancel_draft": "Cancel draft",
  "payment.btn_submit_payment": "Pay with Stripe",
  "payment.btn_go_dashboard": "Go to dashboard",
  "payment.btn_back_request": "Back to request page"
};
  window.translations = window.translations || {};
  window.translations.en = Object.assign({}, window.translations.en || {}, en);
  window.__I18N_PAGE = "payment.js";
})();
