function parseDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function shouldAppendTimeZone(options = {}) {
  return Boolean(options.timeStyle || options.hour || options.minute || options.second);
}

function normalizeDateTimeOptions(options = {}) {
  const normalized = { ...options };
  if (shouldAppendTimeZone(normalized) && !normalized.timeZoneName) {
    normalized.timeZoneName = "short";
  }
  return normalized;
}

export function formatLocalDate(value, options = {}, fallback = "-") {
  const date = parseDate(value);
  if (!date) return fallback;
  return date.toLocaleDateString(undefined, options);
}

export function formatLocalTime(value, options = {}, fallback = "") {
  const date = parseDate(value);
  if (!date) return fallback;

  const normalizedOptions = Object.keys(options).length
    ? normalizeDateTimeOptions(options)
    : normalizeDateTimeOptions({
        hour: "numeric",
        minute: "2-digit",
      });

  return date.toLocaleTimeString(undefined, normalizedOptions);
}

export function formatLocalDateTime(value, options = {}, fallback = "-") {
  const date = parseDate(value);
  if (!date) return fallback;

  const normalizedOptions = Object.keys(options).length
    ? normalizeDateTimeOptions(options)
    : normalizeDateTimeOptions({
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });

  return date.toLocaleString(undefined, normalizedOptions);
}

export function formatLocalDateParts(value, {
  dateOptions = {
    year: "numeric",
    month: "short",
    day: "numeric",
  },
  timeOptions = {
    hour: "numeric",
    minute: "2-digit",
  },
  emptyPrimary = "-",
  emptySecondary = "",
} = {}) {
  const date = parseDate(value);
  if (!date) {
    return { primary: emptyPrimary, secondary: emptySecondary };
  }

  return {
    primary: formatLocalDate(date, dateOptions, emptyPrimary),
    secondary: formatLocalTime(date, timeOptions, emptySecondary),
  };
}

export function getViewerTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  } catch {
    return "";
  }
}

if (typeof window !== "undefined") {
  window.MaxcrenDateFormatting = {
    formatLocalDate,
    formatLocalTime,
    formatLocalDateTime,
    formatLocalDateParts,
    getViewerTimeZone,
  };
}
