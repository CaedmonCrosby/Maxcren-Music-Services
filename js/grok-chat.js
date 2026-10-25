/**
 * Information-only chat for the copyright and mixing pages.
 * Questions go to the grok-chat Edge Function. The xAI key stays on the server.
 * This widget does not take orders, bookings, or payments.
 *
 *   MaxcrenChat.init({ context: "copyright" }); // or "mixing"
 */
(function initMaxcrenChat(global) {
  "use strict";

  if (global.MaxcrenChat) return;

  const STYLE_ID = "mx-grok-chat-style";
  const MAX_USER_MESSAGES = 10;
  const MAX_CHARS = 2000;

  function t(key, fallback, vars) {
    const i18n = global.i18n;
    if (i18n && typeof i18n.t === "function") return i18n.t(key, fallback, vars);
    const en = global.translations && global.translations.en;
    const text = (en && en[key]) || fallback || "";
    if (!vars) return text;
    return String(text).replace(/\{(\w+)\}/g, function replaceToken(_match, name) {
      return vars[name] == null ? "" : String(vars[name]);
    });
  }

  function inferContext() {
    const path = String(global.location && global.location.pathname || "").toLowerCase();
    if (path.indexOf("mixing-mastering") !== -1) return "mixing";
    if (path.indexOf("copyright") !== -1) return "copyright";
    return "";
  }

  function supabaseConfig() {
    const runtime = global.__SUPABASE_CONFIG__ || {};
    return {
      url: String(runtime.url || global.__SUPABASE_URL__ || global.SUPABASE_URL || "").replace(/\/$/, ""),
      anonKey: String(runtime.anonKey || global.__SUPABASE_ANON_KEY__ || global.SUPABASE_ANON_KEY || ""),
    };
  }

  function projectRef(url) {
    try {
      return new URL(url).hostname.split(".")[0] || "";
    } catch {
      return "";
    }
  }

  function tokenExpired(token) {
    try {
      const part = String(token || "").split(".")[1];
      if (!part) return true;
      const padded = part.replace(/-/g, "+").replace(/_/g, "/");
      const payload = JSON.parse(global.atob(padded));
      return typeof payload.exp !== "number" || payload.exp < Math.floor(Date.now() / 1000) + 30;
    } catch {
      return true;
    }
  }

  function accessToken(url) {
    try {
      const ref = projectRef(url);
      if (!ref) return "";
      const raw = global.localStorage.getItem("sb-" + ref + "-auth-token");
      if (!raw) return "";
      const parsed = JSON.parse(raw);
      const token = typeof parsed === "string"
        ? parsed
        : String((parsed && (parsed.access_token || (parsed.currentSession && parsed.currentSession.access_token))) || "");
      if (!token || tokenExpired(token)) return "";
      return token;
    } catch {
      return "";
    }
  }

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      ".mx-grok-chat{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:max(16px,env(safe-area-inset-bottom));z-index:10020;font-family:Inter,system-ui,sans-serif;color:#e0e0e0}",
      ".mx-grok-chat-launch{display:inline-flex;align-items:center;gap:.45rem;min-height:44px;padding:.45rem .95rem;border-radius:999px;border:1px solid #262626;background:#1a1a1a;color:#fff;font:600 .9rem/1 Inter,system-ui,sans-serif;cursor:pointer;box-shadow:0 12px 32px rgba(0,0,0,.45)}",
      ".mx-grok-chat-launch:hover{border-color:#a0a0a0}",
      ".mx-grok-chat-launch:focus-visible,.mx-grok-chat-close:focus-visible,.mx-grok-chat-send:focus-visible,.mx-grok-chat-input:focus-visible{outline:2px solid #ff2d55;outline-offset:2px}",
      ".mx-grok-chat-panel{position:absolute;right:0;bottom:calc(100% + 10px);width:min(340px,calc(100vw - 32px));max-height:min(520px,calc(100dvh - 96px));display:flex;flex-direction:column;background:#161616;border:1px solid #262626;border-radius:22px;box-shadow:0 18px 50px rgba(0,0,0,.45);overflow:hidden}",
      ".mx-grok-chat-panel[hidden]{display:none}",
      ".mx-grok-chat-head{display:flex;align-items:center;justify-content:space-between;gap:.75rem;padding:.9rem 1rem;border-bottom:1px solid #262626}",
      ".mx-grok-chat-head h2{margin:0;color:#fff;font-size:1rem;letter-spacing:-.02em;font-weight:650}",
      ".mx-grok-chat-close{background:transparent;color:#e0e0e0;border:1px solid #555;border-radius:999px;min-height:36px;padding:.3rem .8rem;font:600 .85rem/1 Inter,system-ui,sans-serif;cursor:pointer}",
      ".mx-grok-chat-intro,.mx-grok-chat-disclaimer,.mx-grok-chat-status{margin:0;padding:.65rem 1rem 0;color:#a0a0a0;font-size:.8rem;line-height:1.4}",
      ".mx-grok-chat-disclaimer{padding-top:.35rem}",
      ".mx-grok-chat-status:empty{display:none}",
      ".mx-grok-chat-log{flex:1;overflow:auto;overscroll-behavior:contain;padding:.85rem 1rem;display:flex;flex-direction:column;gap:.65rem;min-height:72px}",
      ".mx-grok-chat-log:empty::before{content:attr(data-empty);color:#a0a0a0;font-size:.9rem;line-height:1.45}",
      ".mx-grok-chat-bubble{max-width:100%;padding:.7rem .85rem;border-radius:16px;border:1px solid #262626;white-space:pre-wrap;word-break:break-word;font-size:.92rem;line-height:1.45}",
      ".mx-grok-chat-bubble-user{align-self:flex-end;background:#1a1a1a;color:#fff}",
      ".mx-grok-chat-bubble-assistant{align-self:flex-start;background:#111;color:#e0e0e0}",
      ".mx-grok-chat-form{display:flex;gap:.5rem;align-items:flex-end;padding:.85rem 1rem 1rem;border-top:1px solid #262626;background:#161616}",
      ".mx-grok-chat-input{flex:1 1 auto;min-width:0;width:100%;resize:none;box-sizing:border-box;min-height:48px;max-height:120px;border-radius:12px;border:1px solid #262626;background:#0f0f0f;color:#fff;padding:.65rem .75rem;font:1rem/1.4 Inter,system-ui,sans-serif}",
      ".mx-grok-chat-send{flex:0 0 auto;min-height:48px;padding:.45rem 1rem;border-radius:999px;border:1px solid #fff;background:#fff;color:#111;font:600 .9rem/1 Inter,system-ui,sans-serif;cursor:pointer}",
      ".mx-grok-chat-send:disabled,.mx-grok-chat-input:disabled{opacity:.55;cursor:not-allowed}",
      ".mx-grok-chat-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}",
      "@media (max-width:640px){.mx-grok-chat-panel{position:fixed;left:12px;right:12px;bottom:72px;width:auto;max-height:calc(100dvh - 96px)}}",
      "@media (prefers-reduced-motion:reduce){.mx-grok-chat-launch,.mx-grok-chat-panel{transition:none}}",
    ].join("");
    document.head.appendChild(style);
  }

  function storageKey(context) {
    return "maxcren-grok-chat:" + context;
  }

  function loadHistory(context) {
    try {
      const parsed = JSON.parse(global.sessionStorage.getItem(storageKey(context)) || "[]");
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(function keep(message) {
        return message && (message.role === "user" || message.role === "assistant") && typeof message.content === "string" && message.content.trim();
      }).slice(-20);
    } catch {
      return [];
    }
  }

  function saveHistory(context, messages) {
    try {
      global.sessionStorage.setItem(storageKey(context), JSON.stringify(messages.slice(-20)));
    } catch {
      // sessionStorage can be full or blocked. The thread still works for this page view.
    }
  }

  function waitText(retryAfter) {
    const total = Math.max(1, Math.ceil(Number(retryAfter) || 1));
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return t(
      "chat.rate_limit",
      "Too many questions. Please wait {minutes} minutes {seconds} seconds.",
      { minutes: minutes, seconds: seconds }
    );
  }

  let booted = false;

  function init(options) {
    const requested = options && options.context;
    const context = requested === "copyright" || requested === "mixing" ? requested : inferContext();
    if (!context || booted || !document.body) return;
    booted = true;
    ensureStyles();

    const history = loadHistory(context);
    let open = false;
    let busy = false;
    let capped = history.filter(function isUser(message) { return message.role === "user"; }).length >= MAX_USER_MESSAGES;
    let abortController = null;
    let unlockTimer = 0;
    let lockedUntil = 0;

    const root = document.createElement("div");
    root.className = "mx-grok-chat";
    root.dataset.context = context;

    const launch = document.createElement("button");
    launch.type = "button";
    launch.className = "mx-grok-chat-launch";
    launch.setAttribute("aria-expanded", "false");
    launch.setAttribute("aria-controls", "mx-grok-chat-panel");
    const launchIcon = document.createElement("span");
    launchIcon.setAttribute("aria-hidden", "true");
    launchIcon.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 16.5A7.5 7.5 0 1 1 12.2 20H8l-3 1.5.6-3z"/></svg>';
    const launchLabel = document.createElement("span");
    launchLabel.dataset.key = context === "copyright" ? "chat.button_copyright" : "chat.button_mixing";
    launchLabel.textContent = t(launchLabel.dataset.key, context === "copyright" ? "Ask about copyright" : "Ask about mixing");
    launch.append(launchIcon, launchLabel);

    const panel = document.createElement("section");
    panel.id = "mx-grok-chat-panel";
    panel.className = "mx-grok-chat-panel";
    panel.hidden = true;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-labelledby", "mx-grok-chat-title");

    const head = document.createElement("div");
    head.className = "mx-grok-chat-head";
    const title = document.createElement("h2");
    title.id = "mx-grok-chat-title";
    title.dataset.key = context === "copyright" ? "chat.title_copyright" : "chat.title_mixing";
    title.textContent = t(title.dataset.key, context === "copyright" ? "Copyright questions" : "Mixing and mastering questions");
    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.className = "mx-grok-chat-close";
    closeButton.dataset.key = "chat.close";
    closeButton.textContent = t("chat.close", "Close");
    head.append(title, closeButton);

    const intro = document.createElement("p");
    intro.className = "mx-grok-chat-intro";
    intro.dataset.key = context === "copyright" ? "chat.intro_copyright" : "chat.intro_mixing";
    intro.textContent = t(
      intro.dataset.key,
      context === "copyright"
        ? "Questions about U.S. copyright registration. This chat does not take orders or payments."
        : "Questions about mixing, mastering, and preparing session files. This chat does not take orders or payments."
    );

    const log = document.createElement("div");
    log.className = "mx-grok-chat-log notranslate";
    log.dataset.empty = t("chat.empty", "Ask a question about registering your music.");
    log.setAttribute("role", "log");
    log.setAttribute("aria-live", "polite");
    log.setAttribute("aria-relevant", "additions");

    const disclaimer = document.createElement("p");
    disclaimer.className = "mx-grok-chat-disclaimer";
    disclaimer.dataset.key = "chat.disclaimer";
    disclaimer.textContent = t("chat.disclaimer", "This is general information, not legal advice.");

    const status = document.createElement("p");
    status.className = "mx-grok-chat-status";
    status.setAttribute("role", "status");

    const form = document.createElement("form");
    form.className = "mx-grok-chat-form";
    const label = document.createElement("label");
    label.className = "mx-grok-chat-sr";
    label.htmlFor = "mx-grok-chat-input";
    label.dataset.key = "chat.placeholder";
    label.textContent = t("chat.placeholder", "Ask a question");
    const input = document.createElement("textarea");
    input.id = "mx-grok-chat-input";
    input.className = "mx-grok-chat-input";
    input.dataset.key = "chat.placeholder";
    input.rows = 2;
    input.maxLength = MAX_CHARS;
    input.required = true;
    input.autocomplete = "off";
    input.placeholder = t("chat.placeholder", "Ask a question");
    const send = document.createElement("button");
    send.type = "submit";
    send.className = "mx-grok-chat-send";
    send.dataset.key = "chat.send";
    send.textContent = t("chat.send", "Send");
    form.append(label, input, send);

    panel.append(head, intro, log);
    if (context === "copyright") panel.append(disclaimer);
    panel.append(status, form);
    root.append(launch, panel);
    document.body.appendChild(root);

    function userCount() {
      return history.filter(function isUser(message) { return message.role === "user"; }).length;
    }

    function bubble(role, content) {
      const node = document.createElement("div");
      node.className = "mx-grok-chat-bubble mx-grok-chat-bubble-" + (role === "user" ? "user" : "assistant");
      if (role === "user") node.textContent = content;
      else renderAnswer(node, content);
      return node;
    }

    function render() {
      log.replaceChildren();
      history.forEach(function add(message) {
        log.appendChild(bubble(message.role, message.content));
      });
      log.scrollTop = log.scrollHeight;
    }

    function setStatus(text) {
      status.textContent = text || "";
    }

    function inputLocked() {
      return capped || busy || Date.now() < lockedUntil;
    }

    function syncInput() {
      const locked = inputLocked();
      input.disabled = locked;
      send.disabled = locked;
    }

    function applyCap() {
      if (userCount() >= MAX_USER_MESSAGES) capped = true;
      if (!capped) return;
      setStatus(t(
        context === "copyright" ? "chat.message_cap_copyright" : "chat.message_cap_mixing",
        "That is enough questions for this visit. Use the form on this page."
      ));
      syncInput();
    }

    function setBusy(next) {
      busy = next;
      launch.setAttribute("aria-busy", next ? "true" : "false");
      syncInput();
    }

    function setOpen(next) {
      if (!next && abortController) abortController.abort();
      open = next;
      panel.hidden = !next;
      launch.setAttribute("aria-expanded", next ? "true" : "false");
      if (next) {
        render();
        if (!input.disabled) input.focus();
      } else if (document.activeElement && panel.contains(document.activeElement)) {
        launch.focus();
      }
    }

    function lockInput(seconds) {
      const delay = Math.max(1, Math.ceil(Number(seconds) || 1)) * 1000;
      lockedUntil = Date.now() + delay;
      syncInput();
      global.clearTimeout(unlockTimer);
      unlockTimer = global.setTimeout(function unlock() {
        lockedUntil = 0;
        syncInput();
      }, delay);
    }

    let truncated = false;
    function renderAnswer(node, text) {
      node.textContent = "";
      String(text).split(/(\*\*[^*]+\*\*)/).forEach(function part(chunk) {
        if (/^\*\*[^*]+\*\*$/.test(chunk)) {
          const b = document.createElement("strong");
          b.textContent = chunk.slice(2, -2);
          node.appendChild(b);
        } else if (chunk) {
          node.appendChild(document.createTextNode(chunk));
        }
      });
    }

    async function readSse(response, onDelta) {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let full = "";
      function take(final) {
        const lines = buffer.split(/\r?\n/);
        buffer = final ? "" : (lines.pop() || "");
        for (let i = 0; i < lines.length; i += 1) {
          const trimmed = lines[i].trim();
          if (trimmed.indexOf("data:") !== 0) continue;
          const data = trimmed.slice(5).trim();
          if (!data || data === "[DONE]") continue;
          let json;
          try {
            json = JSON.parse(data);
          } catch {
            continue;
          }
          const delta = json && json.choices && json.choices[0] && json.choices[0].delta && json.choices[0].delta.content;
          if (json && json.choices && json.choices[0] && json.choices[0].finish_reason === "length") truncated = true;
          if (typeof delta === "string" && delta) {
            full += delta;
            onDelta(delta);
          }
        }
      }
      while (true) {
        const step = await reader.read();
        if (step.done) {
          buffer += decoder.decode();
          take(true);
          break;
        }
        buffer += decoder.decode(step.value, { stream: true });
        take(false);
      }
      return full;
    }

    async function ask(text) {
      if (inputLocked()) return;
      const question = String(text || "").trim().slice(0, MAX_CHARS);
      if (!question) return;
      setStatus("");
      history.push({ role: "user", content: question });
      saveHistory(context, history);
      input.value = "";
      render();
      const pending = bubble("assistant", t("chat.thinking", "Thinking…"));
      log.appendChild(pending);
      log.scrollTop = log.scrollHeight;
      setBusy(true);

      const config = supabaseConfig();
      if (!config.url || !config.anonKey) {
        history.pop();
        saveHistory(context, history);
        pending.remove();
        setBusy(false);
        setStatus(t("chat.unavailable", "The assistant is unavailable right now. Use the form on this page."));
        return;
      }

      abortController = new AbortController();
      const token = accessToken(config.url);
      try {
        const response = await fetch(config.url + "/functions/v1/grok-chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: config.anonKey,
            Authorization: "Bearer " + (token || config.anonKey),
          },
          body: JSON.stringify({
            context: context,
            messages: history.map(function copy(message) {
              return { role: message.role, content: message.content };
            }),
          }),
          signal: abortController.signal,
        });

        if (!response.ok) {
          const data = await response.json().catch(function empty() { return {}; });
          history.pop();
          saveHistory(context, history);
          pending.remove();
          render();
          if (response.status === 429 || data.error === "rate_limit") {
            setStatus(waitText(data.retry_after));
            lockInput(data.retry_after);
          } else if (data.error === "message_cap") {
            capped = true;
            applyCap();
          } else if (response.status === 503 || response.status === 502 || data.error === "unavailable") {
            setStatus(t("chat.unavailable", "The assistant is unavailable right now. Use the form on this page."));
          } else {
            setStatus(t("chat.error", "The assistant could not answer just now. Please try again."));
          }
          return;
        }

        const type = response.headers.get("content-type") || "";
        let answer = "";
        truncated = false;
        if (type.indexOf("application/json") !== -1) {
          const data = await response.json();
          if (data && data.choices && data.choices[0] && data.choices[0].finish_reason === "length") truncated = true;
          answer = data && data.choices && data.choices[0] && data.choices[0].message
            ? String(data.choices[0].message.content || "")
            : "";
        } else {
          let started = false;
          answer = await readSse(response, function onDelta(delta) {
            if (!started) {
              started = true;
              pending.textContent = "";
            }
            pending.textContent += delta;
            log.scrollTop = log.scrollHeight;
          });
        }
        answer = String(answer || "").trim();
        if (!answer) {
          history.pop();
          saveHistory(context, history);
          pending.remove();
          render();
          setStatus(t("chat.error", "The assistant could not answer just now. Please try again."));
          return;
        }
        if (truncated) {
          const cut = Math.max(answer.lastIndexOf(". "), answer.lastIndexOf(".\n"), answer.lastIndexOf("? "), answer.lastIndexOf("! "));
          if (cut > 0) answer = answer.slice(0, cut + 1);
          answer += "\n\n" + t("chat.truncated", "That answer was getting long. Ask a follow-up for more, or use the form on this page.");
        }
        renderAnswer(pending, answer);
        log.scrollTop = log.scrollHeight;
        history.push({ role: "assistant", content: answer });
        saveHistory(context, history);
        applyCap();
      } catch (error) {
        const removed = history.pop();
        saveHistory(context, history);
        pending.remove();
        render();
        if (error && error.name === "AbortError") {
          if (removed && removed.role === "user" && !input.value) input.value = removed.content;
        } else {
          setStatus(t("chat.error", "The assistant could not answer just now. Please try again."));
        }
      } finally {
        abortController = null;
        setBusy(false);
        applyCap();
      }
    }

    launch.addEventListener("click", function toggle() {
      setOpen(!open);
    });
    closeButton.addEventListener("click", function close() {
      setOpen(false);
    });
    document.addEventListener("keydown", function onKey(event) {
      if (event.key === "Escape" && open) setOpen(false);
    });
    document.addEventListener("pointerdown", function onPointer(event) {
      if (!open || root.contains(event.target)) return;
      setOpen(false);
    });
    input.addEventListener("keydown", function onEnter(event) {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        if (typeof form.requestSubmit === "function") form.requestSubmit();
        else form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
      }
    });
    form.addEventListener("submit", function onSubmit(event) {
      event.preventDefault();
      ask(input.value);
    });

    render();
    applyCap();
    global.MaxcrenChat.open = function openChat() { setOpen(true); };
    global.MaxcrenChat.close = function closeChat() { setOpen(false); };
  }

  global.MaxcrenChat = { init: init };

  function boot() {
    const context = inferContext();
    if (context) init({ context: context });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})(window);
