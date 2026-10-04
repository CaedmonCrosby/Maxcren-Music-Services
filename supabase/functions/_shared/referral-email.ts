export const REFERRAL_ASK_TEXT = "Know another artist finishing a release? Send them your link. They get 15% off their first order, and you get a 20% credit on it. Only share it with people you'd genuinely recommend us to.";

function escapeHtml(value: unknown) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function buildReferralAskHtml(siteUrl: string) {
  const referralsUrl = `${String(siteUrl || "https://maxcren.com").replace(/\/$/, "")}/account-settings#referrals`;
  return `
    <div style="background:rgba(124,106,255,0.12);border:1px solid rgba(124,106,255,0.28);padding:14px 16px;border-radius:14px;margin:12px 0;">
      <p style="margin:0 0 6px;color:#e2e8f0;font-weight:600;">Know another artist finishing a release?</p>
      <p style="margin:0 0 12px;color:#94a3b8;font-size:0.9rem;line-height:1.5;">Send them your link. They get <strong style="color:#e2e8f0;">15% off</strong> their first order, and you get a <strong style="color:#e2e8f0;">20% credit</strong> on it. Only share it with people you'd genuinely recommend us to.</p>
      <a href="${escapeHtml(referralsUrl)}" style="display:inline-block;padding:9px 18px;border-radius:999px;background:#7c6aff;color:#ffffff;text-decoration:none;font-size:0.88rem;font-weight:700;">Get your referral link →</a>
    </div>
  `;
}
