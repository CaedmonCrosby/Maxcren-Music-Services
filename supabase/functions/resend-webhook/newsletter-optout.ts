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
 *   contact.updated         data.unsubscribed === true → turn off both lists
 *                           (subscribed = newsletter, articles = new articles)
 *   contact.topics.updated  "Newsletter" topic → opt_out: subscribed = false
 *                           "New articles" topic → opt_out: articles = false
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

export function installNewsletterOptOut(admin, { newsletterTopicId = "", articlesTopicId = "" } = {}) {
  // lists: which columns to turn off. Audit columns describe the newsletter
  // (subscribed) opt-out, so they are only written when subscribed goes false.
  async function markUnsubscribed(rawEmail, reason, eventCreatedAt, lists) {
    const email = normalizeEmail(rawEmail);
    if (!email || !isPlausibleEmail(email)) {
      return { ok: true, updated: 0, skipped: "no_valid_email" };
    }

    const now = new Date().toISOString();
    const at = eventCreatedAt && !Number.isNaN(Date.parse(eventCreatedAt))
      ? new Date(eventCreatedAt).toISOString()
      : now;

    const base = { updated_at: now };
    if (lists.includes("newsletter")) base.subscribed = false;
    if (lists.includes("articles")) base.articles = false;
    const withAudit = lists.includes("newsletter")
      ? { ...base, unsubscribed_at: at, unsubscribe_source: reason }
      : base;

    const onFilter = lists.map((list) => `${list === "newsletter" ? "subscribed" : "articles"}.eq.true`).join(",");
    const run = (values) => admin
      .from("newsletter_subscriptions")
      .update(values)
      .ilike("email", escapeLike(email))
      .or(onFilter)
      .select("email");

    let { data, error } = await run(withAudit);
    if (error && withAudit !== base && isMissingColumnError(error)) {
      // Migration supabase/add_newsletter_unsubscribe_sync.sql not applied yet:
      // still honor the opt-out with the original columns.
      console.warn("resend-webhook: newsletter audit columns missing; updating list columns only");
      ({ data, error } = await run(base));
    }

    if (error) {
      console.error("resend-webhook: newsletter opt-out update failed", error.message);
      throw error;
    }

    const updated = Array.isArray(data) ? data.length : 0;
    console.log("resend-webhook: list opt-out", { reason, lists, updated });
    return { ok: true, updated };
  }

  async function handleContactUpdated(data, eventCreatedAt) {
    if (data?.unsubscribed !== true) {
      return { ok: true, updated: 0, skipped: "not_unsubscribed" };
    }
    return markUnsubscribed(data?.email, "resend_unsubscribe", eventCreatedAt, ["newsletter", "articles"]);
  }

  async function handleContactTopicsUpdated(data, eventCreatedAt) {
    const topics = Array.isArray(data?.topics) ? data.topics : [];
    const optedOut = (topicId) => Boolean(topicId) && topics.some((topic) =>
      String(topic?.id || "") === topicId
      && String(topic?.subscription || "").toLowerCase() === "opt_out"
    );
    const lists = [];
    if (optedOut(newsletterTopicId)) lists.push("newsletter");
    if (optedOut(articlesTopicId)) lists.push("articles");
    if (!lists.length) {
      return { ok: true, updated: 0, skipped: "no_list_topic_opted_out" };
    }
    return markUnsubscribed(data?.email, "resend_topic_opt_out", eventCreatedAt, lists);
  }

  return { handleContactUpdated, handleContactTopicsUpdated };
}
