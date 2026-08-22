export function installOpenTracking(admin, resendApiKey) {
  let trackingEnsured = false;

  function asString(value, max = 2000) {
    const s = String(value ?? "").trim();
    return s.length > max ? `${s.slice(0, max)}…` : s;
  }

  function extractEmailAddress(raw) {
    const s = String(raw || "").trim();
    const angle = s.match(/<([^>]+)>/);
    return (angle ? angle[1] : s).trim().toLowerCase();
  }

  function mergeOpenedBy(existing, recipients, at) {
    const list = Array.isArray(existing) ? [...existing] : [];
    const seen = new Set(
      list.map((item) => extractEmailAddress(item?.email)).filter(Boolean),
    );
    recipients.forEach((email) => {
      const key = extractEmailAddress(email);
      if (!key || seen.has(key)) return;
      seen.add(key);
      list.push({ email: key, at });
    });
    return list;
  }

  async function ensureResendOpenTracking() {
    if (trackingEnsured || !resendApiKey) return;
    trackingEnsured = true;
    const authHeaders = {
      Authorization: `Bearer ${resendApiKey}`,
      "Content-Type": "application/json",
    };
    try {
      const domainsRes = await fetch("https://api.resend.com/domains", {
        headers: { Authorization: `Bearer ${resendApiKey}` },
      });
      const domainsJson = await domainsRes.json().catch(() => ({}));
      const domains = Array.isArray(domainsJson?.data) ? domainsJson.data : [];
      for (const domain of domains) {
        const name = String(domain?.name || "").toLowerCase();
        if (!name.endsWith("maxcren.com")) continue;
        if (domain.open_tracking === true) continue;
        const patch = await fetch(`https://api.resend.com/domains/${domain.id}`, {
          method: "PATCH",
          headers: authHeaders,
          body: JSON.stringify({ open_tracking: true }),
        });
        if (!patch.ok) {
          console.warn("resend-webhook: could not enable open_tracking", name, await patch.text());
        }
      }

      const hooksRes = await fetch("https://api.resend.com/webhooks", {
        headers: { Authorization: `Bearer ${resendApiKey}` },
      });
      const hooksJson = await hooksRes.json().catch(() => ({}));
      const hooks = Array.isArray(hooksJson?.data) ? hooksJson.data : [];
      for (const hook of hooks) {
        const endpoint = String(hook.endpoint || hook.url || "");
        if (!endpoint.includes("resend-webhook")) continue;
        const events = Array.isArray(hook.events) ? [...hook.events] : [];
        if (events.includes("email.opened")) continue;
        events.push("email.opened");
        const patch = await fetch(`https://api.resend.com/webhooks/${hook.id}`, {
          method: "PATCH",
          headers: authHeaders,
          body: JSON.stringify({ events }),
        });
        if (!patch.ok) {
          console.warn("resend-webhook: could not subscribe email.opened", await patch.text());
        }
      }
    } catch (err) {
      console.warn("resend-webhook: ensure open tracking failed", err?.message || err);
    }
  }

  async function handleEmailOpened(data, eventCreatedAt) {
    const emailId = asString(data.email_id || data.id, 120);
    if (!emailId) return { ok: true, skipped: true };
    const openedAt = asString(data.created_at || eventCreatedAt, 80) || new Date().toISOString();
    const recipients = (Array.isArray(data.to) ? data.to : [data.to])
      .map((value) => extractEmailAddress(value))
      .filter(Boolean);
    const from = asString(data.from, 500);
    const subject = asString(data.subject, 500);

    const { data: rows, error: rowsErr } = await admin
      .from("inbox_messages")
      .select("id, opened_at, open_count, opened_by")
      .eq("resend_email_id", emailId);

    if (rowsErr) {
      console.warn("resend-webhook: inbox open lookup failed", rowsErr.message);
    }

    for (const row of rows || []) {
      const nextBy = mergeOpenedBy(row.opened_by, recipients, openedAt);
      const { error: updateErr } = await admin
        .from("inbox_messages")
        .update({
          opened_at: row.opened_at || openedAt,
          open_count: Number(row.open_count || 0) + 1,
          opened_by: nextBy,
        })
        .eq("id", row.id);
      if (updateErr) {
        console.warn("resend-webhook: inbox open update failed", updateErr.message);
      }
    }

    const { data: existing } = await admin
      .from("email_open_tracking")
      .select("resend_email_id, open_count, opened_by, first_opened_at")
      .eq("resend_email_id", emailId)
      .maybeSingle();

    if (existing?.resend_email_id) {
      const { error: trackErr } = await admin
        .from("email_open_tracking")
        .update({
          last_opened_at: openedAt,
          open_count: Number(existing.open_count || 0) + 1,
          opened_by: mergeOpenedBy(existing.opened_by, recipients, openedAt),
          to_address: recipients.join(", ") || existing.to_address || null,
          from_address: from || existing.from_address || null,
          subject: subject || existing.subject || null,
        })
        .eq("resend_email_id", emailId);
      if (trackErr) console.warn("resend-webhook: open tracking update failed", trackErr.message);
    } else {
      const { error: insertErr } = await admin.from("email_open_tracking").insert({
        resend_email_id: emailId,
        to_address: recipients.join(", ") || null,
        from_address: from || null,
        subject: subject || null,
        first_opened_at: openedAt,
        last_opened_at: openedAt,
        open_count: 1,
        opened_by: mergeOpenedBy([], recipients, openedAt),
      });
      if (insertErr && !/duplicate|unique/i.test(insertErr.message || "")) {
        console.warn("resend-webhook: open tracking insert failed", insertErr.message);
      }
    }

    return { ok: true, email_id: emailId, recipients };
  }

  return { ensureResendOpenTracking, handleEmailOpened };
}
