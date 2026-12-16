// Post-payment page. Google Ads matches the /order-confirmed path. A paid
// checkout adds ?session_id= so the song note can be tied to that order.
// The dashboard or copyright-form link stays in sessionStorage.

import { supabase } from "./supabase-client.js";

const NEXT_KEY = "maxcren_order_confirmed_next";
const MAX_AGE_MS = 30 * 60 * 1000;
const GOOGLE_ADS_CONVERSION_KEY_PREFIX = "maxcren_google_ads_conversion:";

function safeNext(value) {
  const next = String(value || "").trim();
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("\\") || next.includes("://")) {
    return "";
  }
  const path = next.split(/[?#]/)[0];
  if (path !== "/dashboard" && path !== "/copyright") return "";
  return next;
}

export function goToOrderConfirmed(nextUrl, checkoutSessionId) {
  try {
    sessionStorage.setItem(
      NEXT_KEY,
      JSON.stringify({ next: safeNext(nextUrl), at: Date.now() }),
    );
  } catch {
    /* The confirmation page still loads. The dashboard link is the fallback. */
  }
  const params = new URLSearchParams();
  const sessionId = String(checkoutSessionId || "").trim();
  if (/^cs_[A-Za-z0-9_]{8,200}$/.test(sessionId)) {
    params.set("session_id", sessionId);
  }
  const query = params.toString();
  window.location.replace(query ? `/order-confirmed?${query}` : "/order-confirmed");
}

function readHandoff() {
  try {
    const raw = sessionStorage.getItem(NEXT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.at !== "number" || Date.now() - parsed.at > MAX_AGE_MS) {
      sessionStorage.removeItem(NEXT_KEY);
      return null;
    }
    return { next: safeNext(parsed.next) };
  } catch {
    return null;
  }
}

function initOrderConfirmedPage() {
  fireGoogleAdsConversion();

  const handoff = readHandoff();
  const next = handoff?.next || "";
  const nextPath = next.split(/[?#]/)[0];
  const masterLink = document.getElementById("order-confirmed-master-link");
  if (masterLink) masterLink.href = "/dashboard?master=waiting#request-feed";
  const copyrightNote = document.getElementById("order-confirmed-copyright-next");
  if (copyrightNote && nextPath === "/copyright") copyrightNote.hidden = false;

  const paid = document.getElementById("order-confirmed-paid");
  const bundle = document.getElementById("order-confirmed-bundle");
  const primary = document.getElementById("order-confirmed-primary");
  const secondary = document.getElementById("order-confirmed-secondary");
  if (!paid || !bundle || !primary || !secondary) return;

  // Stay on /order-confirmed. Leaving immediately would drop the Google Ads visit.
  if (!handoff) return;

  if (nextPath === "/copyright") {
    paid.hidden = true;
    bundle.hidden = false;
    primary.href = next;
    primary.textContent = "Continue to copyright registration";
    secondary.hidden = false;
    return;
  }

  if (nextPath === "/dashboard") primary.href = next;
}

const NOTE_MAX = 2000;

function checkoutSessionIdFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const sessionId = String(params.get("session_id") || params.get("checkout_session_id") || "").trim();
  return /^cs_[A-Za-z0-9_]{8,200}$/.test(sessionId) ? sessionId : "";
}

function fireGoogleAdsConversion() {
  if (typeof window.gtag !== "function") return;

  const sessionId = checkoutSessionIdFromUrl();
  if (!sessionId) return;

  const storageKey = `${GOOGLE_ADS_CONVERSION_KEY_PREFIX}${sessionId}`;
  try {
    if (window.localStorage.getItem(storageKey) === "1") return;
    window.localStorage.setItem(storageKey, "1");
  } catch {
    return;
  }

  window.gtag("event", "conversion", {
    send_to: "AW-18603176511/CamtCI2ZzsIdEL_k16ZF",
    transaction_id: sessionId,
  });
}

function setNoteStatus(message, isError) {
  const status = document.getElementById("song-note-status");
  if (!status) return;
  status.textContent = message || "";
  status.classList.toggle("error", Boolean(isError && message));
}

async function submitSongNote(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const field = document.getElementById("song-note");
  const button = form.querySelector("button.send");
  const success = document.getElementById("song-note-success");
  const message = String(field?.value || "").trim();
  const sessionId = checkoutSessionIdFromUrl();

  if (!sessionId) {
    setNoteStatus("I can only attach this to a paid checkout. Open the page from the link after you pay, or email me.", true);
    return;
  }
  if (!message) {
    setNoteStatus("Write a note first, or skip this and email me later.", true);
    field?.focus();
    return;
  }
  if (message.length > NOTE_MAX) {
    setNoteStatus("Keep the note under 2,000 characters.", true);
    field?.focus();
    return;
  }
  if (!window.TURNSTILE_SITE_KEY) {
    setNoteStatus("The note form isn't available yet. Email me at caedmon@maxcren.com.", true);
    return;
  }
  const token = window.turnstile?.getResponse?.() || "";
  if (!token) {
    setNoteStatus("Finish the spam check, then send it again.", true);
    return;
  }

  if (button) button.disabled = true;
  setNoteStatus("Sending…", false);
  try {
    const { data, error } = await supabase.functions.invoke("submit-order-note", {
      body: {
        checkout_session_id: sessionId,
        message,
        turnstile_token: token,
      },
    });
    if (error) {
      let serverMessage = "";
      try {
        const body = await error.context?.json?.();
        serverMessage = String(body?.error || "");
      } catch {
        serverMessage = "";
      }
      throw new Error(serverMessage || "I couldn't send that. Try again, or email me.");
    }
    if (!data?.ok) {
      throw new Error(String(data?.error || "I couldn't send that. Try again, or email me."));
    }
    form.hidden = true;
    if (success) {
      success.hidden = false;
      success.tabIndex = -1;
      success.focus();
    }
    setNoteStatus("", false);
  } catch (error) {
    setNoteStatus(error?.message || "I couldn't send that. Try again, or email me.", true);
    window.turnstile?.reset?.();
    if (button) button.disabled = false;
  }
}

function mountTurnstile() {
  const slot = document.getElementById("turnstile-widget");
  const siteKey = String(window.TURNSTILE_SITE_KEY || "").trim();
  if (!slot || !siteKey || slot.dataset.ready === "1") return;
  slot.dataset.ready = "1";
  const script = document.createElement("script");
  script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
  script.async = true;
  script.onload = () => {
    window.turnstile?.render(slot, {
      sitekey: siteKey,
      theme: "dark",
    });
  };
  document.head.appendChild(script);
}

function initSongNoteForm() {
  const form = document.getElementById("song-note-form");
  if (!form) return;
  form.addEventListener("submit", submitSongNote);
  mountTurnstile();
}

initOrderConfirmedPage();
initSongNoteForm();
