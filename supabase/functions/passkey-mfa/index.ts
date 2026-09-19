// @ts-nocheck
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "https://esm.sh/@simplewebauthn/server@13.1.2";
import { clientIp, enforceRateLimit } from "./rate-limit.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const RP_ID = "maxcren.com";
const RP_NAME = "Maxcren Music Services";
const ALLOWED_ORIGINS = new Set([
  "https://maxcren.com",
  "https://www.maxcren.com",
]);

const admin = createClient(supabaseUrl, serviceRoleKey);

function corsHeadersFor(request) {
  const origin = String(request.headers.get("origin") || "");
  const allow = ALLOWED_ORIGINS.has(origin) ? origin : "https://maxcren.com";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

function json(body, status = 200, request) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeadersFor(request), "Content-Type": "application/json" },
  });
}

function jwtParts(token) {
  try {
    const part = String(token || "").split(".")[1] || "";
    const base64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(base64));
    return {
      sub: String(payload.sub || ""),
      sessionId: String(payload.session_id || payload.sessionId || payload.sub || ""),
    };
  } catch {
    return { sub: "", sessionId: "" };
  }
}

function bytesToB64url(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = "";
  for (let i = 0; i < arr.length; i += 1) bin += String.fromCharCode(arr[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function b64urlToBytes(value) {
  const padded = String(value || "").replace(/-/g, "+").replace(/_/g, "/") + "==".slice(0, (4 - (String(value || "").length % 4)) % 4);
  const raw = atob(padded);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

function expectedOrigin(request) {
  const origin = String(request.headers.get("origin") || "");
  return ALLOWED_ORIGINS.has(origin) ? origin : "https://maxcren.com";
}

function challengeFromCredential(credential) {
  try {
    const raw = credential?.response?.clientDataJSON;
    if (!raw) return "";
    const bytes = typeof raw === "string" ? b64urlToBytes(raw) : new Uint8Array(raw);
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    return String(parsed.challenge || "").trim();
  } catch {
    return "";
  }
}

async function findPasskeyChallenge(userId, kind, credential) {
  const fromClient = challengeFromCredential(credential);
  if (fromClient) {
    const { data } = await admin
      .from("passkey_mfa_challenges")
      .select("id, challenge, expires_at")
      .eq("user_id", userId)
      .eq("kind", kind)
      .eq("challenge", fromClient)
      .maybeSingle();
    if (data) return data;
    return null;
  }
  const { data: latest } = await admin
    .from("passkey_mfa_challenges")
    .select("id, challenge, expires_at")
    .eq("user_id", userId)
    .eq("kind", kind)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return latest || null;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeadersFor(request) });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405, request);
  if (!supabaseUrl || !serviceRoleKey) {
    return json({ error: "Passkey verification is not configured." }, 200, request);
  }

  const jwt = (request.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || "";
  if (!jwt) return json({ error: "Sign in first." }, 401, request);
  const claims = jwtParts(jwt);
  if (!claims.sub) return json({ error: "Invalid session." }, 401, request);

  const { data: userData, error: userErr } = await admin.auth.getUser(jwt);
  if (userErr || !userData?.user?.id) return json({ error: "Invalid or expired session." }, 401, request);
  const user = userData.user;
  const email = String(user.email || "").toLowerCase();
  const body = await request.json().catch(() => ({}));
  const action = String(body.action || "status").toLowerCase();

  const sourceIp = clientIp(request);
  const durableLimit = await enforceRateLimit(admin, "passkey-mfa", `${user.id}:${sourceIp}`, 40, 3600);
  if (!durableLimit.allowed) {
    return json({ error: "Too many passkey attempts. Wait a moment and try again." }, 429, request);
  }

  const { data: credentials } = await admin
    .from("passkey_mfa_credentials")
    .select("id, credential_id, public_key, counter, transports, friendly_name, created_at, last_used_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });
  const creds = credentials || [];

  if (action === "status") {
    const { data: approval } = await admin
      .from("passkey_mfa_approvals")
      .select("expires_at")
      .eq("user_id", user.id)
      .eq("session_id", claims.sessionId)
      .maybeSingle();
    return json({
      ok: true,
      enabled: creds.length > 0,
      count: creds.length,
      approved: Boolean(approval?.expires_at && new Date(approval.expires_at).getTime() > Date.now()),
      passkeys: creds.map((row) => ({
        id: row.id,
        friendly_name: row.friendly_name || "Passkey",
        created_at: row.created_at,
        last_used_at: row.last_used_at,
      })),
    }, 200, request);
  }

  if (action === "register-options") {
    const options = await generateRegistrationOptions({
      rpName: RP_NAME,
      rpID: RP_ID,
      userName: email || user.id,
      userDisplayName: email || "Maxcren account",
      userID: new TextEncoder().encode(user.id),
      attestationType: "none",
      authenticatorSelection: {
        authenticatorAttachment: "platform",
        residentKey: "preferred",
        userVerification: "required",
      },
      excludeCredentials: creds.map((row) => ({
        id: row.credential_id,
        transports: Array.isArray(row.transports) ? row.transports : [],
      })),
    });
    await admin.from("passkey_mfa_challenges").delete().eq("user_id", user.id).eq("kind", "register").lt("expires_at", new Date().toISOString());
    const { error: insertErr } = await admin.from("passkey_mfa_challenges").insert({
      user_id: user.id,
      kind: "register",
      challenge: options.challenge,
      expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    });
    if (insertErr) return json({ error: insertErr.message || "Could not start passkey setup." }, 200, request);
    options.hints = ["client-device"];
    return json({ ok: true, options }, 200, request);
  }

  if (action === "register-verify") {
    const challenge = await findPasskeyChallenge(user.id, "register", body.credential);
    if (!challenge) return json({ error: "Passkey setup expired. Click Add a passkey and try once more." }, 200, request);
    if (new Date(challenge.expires_at).getTime() < Date.now()) {
      return json({ error: "Passkey setup expired. Start again." }, 200, request);
    }
    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response: body.credential,
        expectedChallenge: challenge.challenge,
        expectedOrigin: expectedOrigin(request),
        expectedRPID: RP_ID,
      });
    } catch (err) {
      const raw = String(err?.message || "");
      if (/unexpected authentication response challenge/i.test(raw)) {
        return json({ error: "Passkey setup expired. Click Add a passkey and try once more." }, 200, request);
      }
      return json({ error: err?.message || "That passkey could not be registered." }, 200, request);
    }
    if (!verification?.verified || !verification.registrationInfo?.credential) {
      return json({ error: "That passkey could not be registered." }, 200, request);
    }
    const cred = verification.registrationInfo.credential;
    const credentialId = typeof cred.id === "string" ? cred.id : bytesToB64url(cred.id);
    const publicKey = bytesToB64url(cred.publicKey);
    const transports = Array.isArray(body.credential?.response?.transports) && body.credential.response.transports.length
      ? body.credential.response.transports
      : ["internal"];
    const friendlyName = String(body.friendly_name || "").trim().slice(0, 80) || "Passkey";
    const { error: saveErr } = await admin.from("passkey_mfa_credentials").insert({
      user_id: user.id,
      credential_id: credentialId,
      public_key: publicKey,
      counter: Number(cred.counter || 0),
      transports,
      friendly_name: friendlyName,
    });
    await admin.from("passkey_mfa_challenges").delete().eq("id", challenge.id);
    if (saveErr) {
      if (/duplicate|unique/i.test(saveErr.message || "")) {
        return json({ error: "That passkey is already registered on this account." }, 200, request);
      }
      return json({ error: saveErr.message || "Could not save the passkey." }, 200, request);
    }
    await admin.from("passkey_mfa_approvals").upsert({
      user_id: user.id,
      session_id: claims.sessionId,
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    });
    return json({ ok: true, registered: true }, 200, request);
  }

  if (action === "auth-options") {
    if (!creds.length) return json({ error: "No passkey is registered on this account." }, 200, request);
    const options = await generateAuthenticationOptions({
      rpID: RP_ID,
      userVerification: "required",
      allowCredentials: creds.map((row) => ({
        id: row.credential_id,
        transports: ["internal"],
      })),
    });
    options.hints = ["client-device"];
    await admin.from("passkey_mfa_challenges").delete().eq("user_id", user.id).eq("kind", "auth").lt("expires_at", new Date().toISOString());
    const { error: insertErr } = await admin.from("passkey_mfa_challenges").insert({
      user_id: user.id,
      kind: "auth",
      challenge: options.challenge,
      expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    });
    if (insertErr) return json({ error: insertErr.message || "Could not start passkey verification." }, 200, request);
    return json({ ok: true, options }, 200, request);
  }

  if (action === "auth-verify") {
    const challenge = await findPasskeyChallenge(user.id, "auth", body.credential);
    if (!challenge) return json({ error: "Passkey verification failed. The sign-in challenge expired. Click Continue with passkey and try once more." }, 200, request);
    if (new Date(challenge.expires_at).getTime() < Date.now()) {
      return json({ error: "Passkey verification expired. Try again." }, 200, request);
    }
    const credentialId = String(body.credential?.id || body.credential?.rawId || "");
    const stored = creds.find((row) => row.credential_id === credentialId);
    if (!stored) return json({ error: "That passkey is not registered on this account." }, 200, request);
    let verification;
    try {
      verification = await verifyAuthenticationResponse({
        response: body.credential,
        expectedChallenge: challenge.challenge,
        expectedOrigin: expectedOrigin(request),
        expectedRPID: RP_ID,
        credential: {
          id: stored.credential_id,
          publicKey: b64urlToBytes(stored.public_key),
          counter: Number(stored.counter || 0),
          transports: Array.isArray(stored.transports) ? stored.transports : [],
        },
      });
    } catch (err) {
      const raw = String(err?.message || "");
      if (/unexpected authentication response challenge/i.test(raw)) {
        return json({ error: "Passkey verification failed. The sign-in challenge expired. Click Continue with passkey and try once more." }, 200, request);
      }
      return json({ error: err?.message || "That passkey could not be verified." }, 200, request);
    }
    if (!verification?.verified) {
      return json({ error: "That passkey could not be verified." }, 200, request);
    }
    const nextCounter = Number(verification.authenticationInfo?.newCounter ?? stored.counter);
    await admin.from("passkey_mfa_credentials").update({
      counter: nextCounter,
      last_used_at: new Date().toISOString(),
    }).eq("id", stored.id);
    await admin.from("passkey_mfa_challenges").delete().eq("id", challenge.id);
    await admin.from("passkey_mfa_approvals").upsert({
      user_id: user.id,
      session_id: claims.sessionId,
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    });
    return json({ ok: true, verified: true }, 200, request);
  }

  if (action === "delete") {
    const id = String(body.id || "").trim();
    if (!id) return json({ error: "Choose a passkey to remove." }, 200, request);
    const { error: delErr } = await admin.from("passkey_mfa_credentials").delete().eq("user_id", user.id).eq("id", id);
    if (delErr) return json({ error: delErr.message || "Could not remove that passkey." }, 200, request);
    const { count } = await admin
      .from("passkey_mfa_credentials")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id);
    if (!Number(count || 0)) {
      await admin.from("passkey_mfa_approvals").delete().eq("user_id", user.id);
    }
    return json({ ok: true, deleted: true }, 200, request);
  }

  return json({ error: "Unknown action." }, 200, request);
});
