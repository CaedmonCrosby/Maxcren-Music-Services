function toBase64Url(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(value) {
  const padded = String(value || "").replace(/-/g, "+").replace(/_/g, "/")
    + "==".slice(0, (4 - (String(value || "").length % 4)) % 4);
  const raw = atob(padded);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out.buffer;
}

function copyOptions(options) {
  const next = { ...options };
  if (next.challenge) next.challenge = fromBase64Url(next.challenge);
  if (next.user?.id && typeof next.user.id === "string") {
    next.user = { ...next.user, id: fromBase64Url(next.user.id) };
  }
  if (Array.isArray(next.excludeCredentials)) {
    next.excludeCredentials = next.excludeCredentials.map((cred) => ({
      ...cred,
      id: typeof cred.id === "string" ? fromBase64Url(cred.id) : cred.id,
    }));
  }
  if (Array.isArray(next.allowCredentials)) {
    next.allowCredentials = next.allowCredentials.map((cred) => ({
      ...cred,
      id: typeof cred.id === "string" ? fromBase64Url(cred.id) : cred.id,
    }));
  }
  return next;
}

function credentialToJSON(credential) {
  const response = credential.response;
  const json = {
    id: credential.id,
    rawId: toBase64Url(credential.rawId),
    type: credential.type,
    clientExtensionResults: credential.getClientExtensionResults?.() || {},
  };
  if (response.attestationObject) {
    json.response = {
      clientDataJSON: toBase64Url(response.clientDataJSON),
      attestationObject: toBase64Url(response.attestationObject),
      transports: response.getTransports?.() || [],
    };
  } else {
    json.response = {
      clientDataJSON: toBase64Url(response.clientDataJSON),
      authenticatorData: toBase64Url(response.authenticatorData),
      signature: toBase64Url(response.signature),
      userHandle: response.userHandle ? toBase64Url(response.userHandle) : null,
    };
  }
  return json;
}

export function passkeysAreSupported() {
  return typeof window !== "undefined"
    && window.isSecureContext
    && typeof window.PublicKeyCredential === "function";
}

export function isPasskeyUserCancel(error) {
  const raw = String(error?.message || error?.name || "");
  if (/page does not have focus|microsoft password manager|not allowed at this time|operation is not allowed/i.test(raw)) {
    return false;
  }
  return error?.name === "NotAllowedError" || /abort|cancell?ed/i.test(raw);
}

export function passkeyErrorMessage(error, fallback) {
  const raw = String(error?.message || "").trim();
  if (/page does not have focus/i.test(raw)) {
    return "The operation is not allowed at this time because the page does not have focus.";
  }
  if (/unexpected authentication response challenge/i.test(raw)) {
    return "Passkey verification failed. The sign-in challenge expired. Click Continue with passkey and try once more.";
  }
  return raw || fallback;
}

export async function createPasskeyCredential(options) {
  if (!passkeysAreSupported()) {
    throw new Error("This browser does not support passkeys.");
  }
  const credential = await navigator.credentials.create({
    publicKey: copyOptions(options),
  });
  if (!credential) throw new Error("Passkey setup was cancelled.");
  return credentialToJSON(credential);
}

export async function getPasskeyAssertion(options) {
  if (!passkeysAreSupported()) {
    throw new Error("This browser does not support passkeys.");
  }
  const credential = await navigator.credentials.get({
    publicKey: copyOptions(options),
  });
  if (!credential) throw new Error("Passkey verification was cancelled.");
  return credentialToJSON(credential);
}
