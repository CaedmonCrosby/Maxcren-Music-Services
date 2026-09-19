const NON_REPORTABLE_PATTERNS = [
  /please enter/i,
  /please write/i,
  /required\b/i,
  /valid email address/i,
  /passwords? do not match/i,
  /email does not match/i,
  /invalid login credentials/i,
  /wrong password/i,
  /incorrect password/i,
  /password may be incorrect/i,
  /must be at least \d+/i,
  /too large/i,
  /you are already subscribed/i,
  /already registered/i,
  /requires an active pro subscription/i,
  /once your pro subscription is active/i,
  /start a subscription first/i,
  /start secure checkout/i,
  /payment authentication was not completed/i,
  /cancell?ed before activation/i,
  /session expired\.?.*sign in again/i,
  /account email first/i,
  /subscription is required/i,
  /authentication is required/i,
  /write a note before saving/i,
  /write something before saving/i,
  /write something above/i,
  /no notes yet/i,
  /there are no notes to clear/i,
  /select a package before/i,
  /check the full-song confirmation/i,
  /draft id is missing/i,
  /draft expired after 48 hours/i,
  /start a new request when you are ready/i,
  /left stripe's checkout page before completing/i,
  /hold window/i,
  /report resolved/i,
  /error report resolved/i,
  /notification resolved/i,
  /card was declined/i,
  /no payment method on file/i,
  /insufficient funds/i,
  /cvc check failed/i,
  /login failed\b/i,
  /signup failed\b/i,
  /email not confirmed/i,
  /confirm your email/i,
  /confirm your account/i,
  /verify your email/i,
  /verification email/i,
  /enter the 6-digit code/i,
  /authenticator code/i,
  /authenticator app/i,
  /send a code first/i,
  /turn email 2fa/i,
  /verify email code/i,
  /email verification 2fa/i,
  /enter your current password/i,
  /enter a new password/i,
  /confirmation do not match/i,
  /current password is incorrect/i,
  /password is incorrect/i,
  /that code is incorrect/i,
  /that code expired/i,
  /code is incorrect/i,
  /incorrect authenticator code/i,
  /could not be verified/i,
  /check the code/i,
  /invalid or already-used backup code/i,
  /enter a backup code/i,
  /choose a new password/i,
  /passkey setup was cancelled/i,
  /passkey verification was cancelled/i,
  /does not support passkeys/i,
  /page does not have focus/i,
  /not allowed at this time/i,
  /microsoft password manager/i,
  /operation is not allowed/i,
];

const REPORTABLE_PATTERNS = [
  /unable\b/i,
  /failed\b/i,
  /could not/i,
  /error\b/i,
  /not available/i,
  /not returned/i,
  /not configured/i,
  /rate-limit/i,
  /spam filtering/i,
  /edge function/i,
  /session does not match/i,
  /saved sign-in does not match/i,
  /temporarily rate-limited/i,
  /unexpected authentication/i,
  /expected challenge/i,
];

function normalizeMessage(message) {
  return String(message || "").trim();
}

export function isNonReportableMessage(message) {
  return NON_REPORTABLE_PATTERNS.some((pattern) => pattern.test(message));
}

function isReportableErrorMessage(message) {
  return REPORTABLE_PATTERNS.some((pattern) => pattern.test(message));
}

function getReportContextLines(reportContext) {
  if (!reportContext) {
    return [];
  }

  if (typeof reportContext === "string") {
    const normalizedContext = reportContext.trim();
    return normalizedContext ? [normalizedContext] : [];
  }

  if (typeof reportContext !== "object") {
    return [];
  }

  return Object.entries(reportContext)
    .filter(([, value]) => value !== undefined && value !== null && String(value).trim())
    .map(([key, value]) => `${key}: ${String(value).trim()}`);
}

export function shouldOfferErrorReport(message, { isError, reportable = "auto" } = {}) {
  const normalizedMessage = normalizeMessage(message);

  if (!normalizedMessage) {
    return false;
  }

  if (reportable === true) {
    return true;
  }

  if (reportable === false) {
    return false;
  }

  if (isNonReportableMessage(normalizedMessage)) {
    return false;
  }

  // Red styling is not enough. Only offer a report when the copy looks like
  // a real failure, or the caller opted in with reportable: true.
  if (isReportableErrorMessage(normalizedMessage)) {
    return true;
  }

  return false;
}

export function renderFeedbackMessage(element, message, { isError, reportable = "auto", source = "", reportContext = null } = {}) {
  if (!element) {
    return;
  }

  const normalizedMessage = normalizeMessage(message);
  element.replaceChildren();

  if (!normalizedMessage) {
    return;
  }

  const messageText = document.createElement("span");
  messageText.textContent = normalizedMessage;
  messageText.style.whiteSpace = "pre-line";
  element.appendChild(messageText);

  if (!shouldOfferErrorReport(normalizedMessage, { isError, reportable })) {
    return;
  }

  element.appendChild(document.createElement("br"));

  const reportButton = document.createElement("button");
  reportButton.type = "button";
  reportButton.className = "error-report-trigger";
  reportButton.textContent = window.i18n?.t("error_reporting.report_button", "Report error") ?? "Report error";
  reportButton.setAttribute("aria-label", "Report this error");
  reportButton.style.display = "inline-flex";
  reportButton.style.alignItems = "center";
  reportButton.style.marginTop = "0.7rem";
  reportButton.style.padding = "0.35rem 0.75rem";
  reportButton.style.border = "1px solid currentColor";
  reportButton.style.borderRadius = "999px";
  reportButton.style.fontSize = "0.85rem";
  reportButton.style.fontWeight = "600";
  reportButton.style.lineHeight = "1.2";
  reportButton.style.color = "inherit";
  reportButton.style.background = "transparent";
  reportButton.style.cursor = "pointer";
  element.appendChild(reportButton);

  const inlineStatus = document.createElement("div");
  inlineStatus.className = "feedback-inline-status";
  element.appendChild(inlineStatus);

  reportButton.addEventListener("click", async () => {
    const submitFeedback = window.MaxcrenFeedback?.submitFeedback;
    if (typeof submitFeedback !== "function") {
      inlineStatus.textContent = "Unable to report right now.";
      inlineStatus.classList.add("error");
      return;
    }

    inlineStatus.classList.remove("error");
    inlineStatus.textContent = "Reporting...";
    reportButton.disabled = true;
    reportButton.textContent = window.i18n?.t("error_reporting.reporting", "Reporting...") ?? "Reporting...";

    if (isNonReportableMessage(normalizedMessage)) {
      reportButton.textContent = window.i18n?.t("error_reporting.reported", "Reported") ?? "Reported";
      inlineStatus.textContent = "That message is a form check, not a site error. Nothing was filed.";
      return;
    }

    try {
      const snapshot = reportContext && typeof reportContext === "object" && !Array.isArray(reportContext)
        ? reportContext
        : {};
      const button = String(
        snapshot.button
        || snapshot.last_click
        || document.body?.dataset?.lastUiAction
        || "",
      ).trim();
      await submitFeedback({
        kind: "issue",
        message: normalizedMessage,
        source: String(source || document.title || "Maxcren error report").trim() || "Maxcren error report",
        page: window.location.pathname,
        reportContext: {
          mode: "one_click_error_report",
          ...snapshot,
          button: button || snapshot.button,
          last_click: button || snapshot.last_click,
          context_lines: getReportContextLines(reportContext),
        },
      });

      reportButton.textContent = window.i18n?.t("error_reporting.reported", "Reported") ?? "Reported";
      inlineStatus.textContent = "Thanks. The issue was sent.";
    } catch (error) {
      reportButton.disabled = false;
      reportButton.textContent = window.i18n?.t("error_reporting.report_button", "Report error") ?? "Report error";
      inlineStatus.textContent = error?.message || "Unable to report right now.";
      inlineStatus.classList.add("error");
    }
  });
}

if (typeof window !== "undefined") {
  window.MaxcrenErrorReporting = {
    isNonReportableMessage,
    shouldOfferErrorReport,
  };
}
