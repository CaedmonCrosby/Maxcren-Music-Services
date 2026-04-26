const ERROR_REPORT_EMAIL = "caedcros@gmail.com";

const NON_REPORTABLE_PATTERNS = [
  /enter\b/i,
  /please enter/i,
  /please write/i,
  /select\b/i,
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
  /already subscribed/i,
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
  /there are no notes to clear/i,
  /card was declined/i,
  /payment method/i,
  /insufficient funds/i,
  /cvc/i,
  /login failed/i,
  /signup failed/i,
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
];

function normalizeMessage(message) {
  return String(message || "").trim();
}

function isNonReportableMessage(message) {
  return NON_REPORTABLE_PATTERNS.some((pattern) => pattern.test(message));
}

function isReportableErrorMessage(message) {
  return REPORTABLE_PATTERNS.some((pattern) => pattern.test(message));
}

function getReportSubject(source) {
  const subjectSource = String(source || document.title || window.location.pathname || "Maxcren").trim();
  return `Maxcren error report: ${subjectSource}`;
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

function getReportBody(message, source, reportContext) {
  const contextLines = getReportContextLines(reportContext);
  const lines = [
    "Hi,",
    "",
    "I ran into an error on Maxcren.",
    "",
    `Message: ${message}`,
    `Page: ${window.location.href}`,
    `Source: ${String(source || document.title || "").trim() || "Not provided"}`,
    `Time: ${new Date().toISOString()}`,
    `Browser: ${navigator.userAgent}`,
    ...(contextLines.length ? ["", "Additional context:", ...contextLines] : []),
    "",
    "What I was doing:",
    "",
  ];

  return lines.join("\n");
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

  if (typeof isError === "boolean") {
    return isError;
  }

  return isReportableErrorMessage(normalizedMessage);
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

  const reportLink = document.createElement("a");
  reportLink.href = `mailto:${ERROR_REPORT_EMAIL}?subject=${encodeURIComponent(getReportSubject(source))}&body=${encodeURIComponent(getReportBody(normalizedMessage, source, reportContext))}`;
  reportLink.textContent = "Report error";
  reportLink.setAttribute("aria-label", "Report this error by email");
  reportLink.style.display = "inline-flex";
  reportLink.style.alignItems = "center";
  reportLink.style.marginTop = "0.7rem";
  reportLink.style.padding = "0.35rem 0.75rem";
  reportLink.style.border = "1px solid currentColor";
  reportLink.style.borderRadius = "999px";
  reportLink.style.fontSize = "0.85rem";
  reportLink.style.fontWeight = "600";
  reportLink.style.lineHeight = "1.2";
  reportLink.style.color = "inherit";
  reportLink.style.textDecoration = "none";
  element.appendChild(reportLink);
}