const fs = require("fs");
const path = require("path");

function load(names) {
  return names.map((n) => {
    const full = path.join("supabase", "functions", ...n.split("/"));
    return { name: n, content: fs.readFileSync(full, "utf8") };
  });
}

const sharedFrom = "_shared/from-email.ts";
const sharedDrafts = "_shared/service-payment-drafts.ts";
const sharedStripe = "_shared/stripe-subscriptions.ts";

const packs = {
  "submit-preview-request": {
    verify_jwt: true,
    files: load(["submit-preview-request/index.ts", sharedFrom]),
  },
  "cleanup-payment-drafts": {
    verify_jwt: true,
    files: load([
      "cleanup-payment-drafts/index.ts",
      sharedFrom,
      sharedDrafts,
      sharedStripe,
      "_shared/privileged-caller.ts",
    ]),
  },
  "create-service-request": {
    verify_jwt: true,
    files: load(["create-service-request/index.ts", sharedDrafts, sharedStripe]),
  },
  "notify-login-alert": {
    verify_jwt: true,
    files: load(["notify-login-alert/index.ts", sharedFrom]),
  },
  "notify-new-submission": {
    verify_jwt: true,
    files: load(["notify-new-submission/index.ts", sharedFrom]),
  },
  "notify-service-update": {
    verify_jwt: true,
    files: load([
      "notify-service-update/index.ts",
      "notify-service-update/from-email.ts",
      "_shared/referral-email.ts",
    ]),
  },
  "send-mix-guide": {
    verify_jwt: true,
    files: load(["send-mix-guide/index.ts", sharedFrom, "_shared/rate-limit.ts"]),
  },
  "send-password-reset-email": {
    verify_jwt: true,
    files: load(["send-password-reset-email/index.ts", sharedFrom]),
  },
  "send-payment-reminder": {
    verify_jwt: true,
    files: load(["send-payment-reminder/index.ts", sharedFrom]),
  },
  "create-checkout-session": {
    verify_jwt: true,
    files: load([
      "create-checkout-session/index.ts",
      sharedDrafts,
      sharedStripe,
      "_shared/referral-friend-discount.ts",
    ]),
  },
  "get-service-payment-session": {
    verify_jwt: true,
    files: load([
      "get-service-payment-session/index.ts",
      sharedDrafts,
      sharedStripe,
      "_shared/referral-friend-discount.ts",
    ]),
  },
  "approve-final-version": {
    verify_jwt: true,
    files: load([
      "approve-final-version/index.ts",
      sharedFrom,
      sharedDrafts,
      "_shared/referral-email.ts",
    ]),
  },
  "create-mixing-checkout": {
    verify_jwt: true,
    files: load([
      "create-mixing-checkout/index.ts",
      sharedDrafts,
      sharedStripe,
    ]),
  },
  "reply-inbox-email": {
    verify_jwt: true,
    files: load(["reply-inbox-email/index.ts"]),
  },
};

const outDir = "C:/Users/samak/.grok/edge-packs";
fs.mkdirSync(outDir, { recursive: true });

for (const [name, pack] of Object.entries(packs)) {
  const payload = {
    project_id: "dqrrtrndszmeyggxvxfj",
    name,
    entrypoint_path: `${name}/index.ts`,
    verify_jwt: pack.verify_jwt,
    files: pack.files,
  };
  const out = path.join(outDir, `${name}.json`);
  fs.writeFileSync(out, JSON.stringify(payload));
  console.log(
    name,
    "bytes",
    fs.statSync(out).size,
    "files",
    pack.files.map((f) => f.name).join(",")
  );
}
