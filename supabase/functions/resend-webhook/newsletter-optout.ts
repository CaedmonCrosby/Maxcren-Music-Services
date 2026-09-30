// @ts-nocheck
/**
 * Newsletter opt-out sync: Resend → public.newsletter_subscriptions.
 *
 * Newsletter broadcasts are sent through Resend with the hosted unsubscribe
 * link {{{RESEND_UNSUBSCRIBE_URL}}}. When someone clicks it, Resend marks the
 * contact as unsubscribed and emits `contact.updated` with `unsubscribed: true`.
 * This module mirrors that opt-out into Supabase so our own records agree.
 *
 * Handled events (the caller has already verified the Svix signature):
 *   contact.updated         data.unsubscribed === true → mark row unsubscribed
 *   contact.topics.updated  only when RESEND_NEWSLETTER_TOPIC_ID is set and that
 *                           topic changed to "opt_out" → mark row unsubscribed
 *
 * The sync is one-way for opt-outs only. A contact switching back to
 * subscribed in Resend does NOT re-subscribe anyone here; people re-subscribe
 * themselves from the site footer or Account settings.
 */

function normalizeEmail(value) {
  return String(value ?? "").trim().toLowerCase();
}

function isPlausibleEmail(email) {
  return email.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// Escape LIKE wildcards so ilike() acts as a case-insensitive exact match.
function escapeLike(value) {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function isMissingColumnError(error) {
  const message = String(error?.message || "").toLowerCase();
  return message.includes("unsubscribed_at")
    || message.includes("unsubscribe_source")
    || (message.includes("column") && message.includes("does not exist"));
}

export function installNewsletterOptOut(admin, newsletterTopicId = "") {
  async function markUnsubscribed(rawEmail, reason, eventCreatedAt) {
    const email = normalizeEmail(rawEmail);
    if (!email || !isPlausibleEmail(email)) {
      return { ok: true, updated: 0, skipped: "no_valid_email" };
    }

    const now = new Date().toISOString();
    const at = eventCreatedAt && !Number.isNaN(Date.parse(eventCreatedAt))
      ? new Date(eventCreatedAt).toISOString()
      : now;

    const base = { subscribed: false, updated_at: now };
    const withAudit = { ...base, unsubscribed_at: at, unsubscribe_source: reason };

    const run = (values) => admin
      .from("newsletter_subscriptions")
      .update(values)
      .ilike("email", escapeLike(email))
      .eq("subscribed", true)
      .select("email");

    let { data, error } = await run(withAudit);
    if (error && isMissingColumnError(error)) {
      // Migration supabase/add_newsletter_unsubscribe_sync.sql not applied yet:
      // still honor the opt-out with the original columns.
      console.warn("resend-webhook: newsletter audit columns missing; updating subscribed only");
      ({ data, error } = await run(base));
    }

    if (error) {
      console.error("resend-webhook: newsletter opt-out update failed", error.message);
      throw error;
    }

    const updated = Array.isArray(data) ? data.length : 0;
    console.log("resend-webhook: newsletter opt-out", { reason, updated });
    return { ok: true, updated };
  }

  async function handleContactUpdated(data, eventCreatedAt) {
    if (data?.unsubscribed !== true) {
      return { ok: true, updated: 0, skipped: "not_unsubscribed" };
    }
    return markUnsubscribed(data?.email, "resend_unsubscribe", eventCreatedAt);
  }

  async function handleContactTopicsUpdated(data, eventCreatedAt) {
    if (!newsletterTopicId) {
      return { ok: true, updated: 0, skipped: "no_newsletter_topic_configured" };
    }
    const topics = Array.isArray(data?.topics) ? data.topics : [];
    const optedOut = topics.some((topic) =>
      String(topic?.id || "") === newsletterTopicId
      && String(topic?.subscription || "").toLowerCase() === "opt_out"
    );
    if (!optedOut) {
      return { ok: true, updated: 0, skipped: "newsletter_topic_not_opted_out" };
    }
    return markUnsubscribed(data?.email, "resend_topic_opt_out", eventCreatedAt);
  }

  return { handleContactUpdated, handleContactTopicsUpdated };
}
